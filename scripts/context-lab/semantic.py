"""Linear heads on frozen Chinese sentence vectors. All inference is local."""
import json
from pathlib import Path
import sys
from time import perf_counter

import numpy as np

from encoder import Encoder, LABELS, rows, folds, sha, parts

# keys, training loss weight on within-family differences, regularization
HEADS = {
    "text": ("t", 4., 10.),
    "nearest": ("r", 1., 1.),
    "background": ("wpc", 1., .3),
    "joint": ("j", 4., 3.),
    "fusion": ("wpcrjuabdo", 1., .3),
}
AXES = "twpcrju"
TRANSFER = {"transfer": "bbbcd561d22cffe30f2e233c10b1ccd4de6ae942038857fc377d3d98a4929e3d"}


def features(e):
    def unit(x):
        return x / np.maximum(1e-6, np.linalg.norm(x, axis=1, keepdims=True))
    return {**e, "a": unit(e["j"] - e["t"]), "b": unit(e["j"] - e["c"]),
            "d": unit(e["u"] - e["t"]), "o": unit(e["t"] * e["r"])}


def fit(x, train):
    """Regress one-hot labels. Training only uses the selected family ids."""
    y = np.eye(len(LABELS))[[r[3] for r in train]]
    prior = y.mean(axis=0)
    family = np.array([r[0] for r in train])
    same = family[:, None] == family
    if not (same.sum(axis=1) == 4).all() or len(family) != next(iter(x.values())).shape[0]:
        raise ValueError("训练分组无效")
    heads = {}
    means = {k: a.mean(axis=0) for k, a in x.items()}
    centered = {k: a - means[k] for k, a in x.items()}
    kernels = {k: v @ v.T for k, v in centered.items()}
    for name, (keys, weight, reg) in HEADS.items():
        gram = sum(kernels[k] for k in keys) / len(keys)
        # Inverse of I + (weight - 1) * (I - family-mean projector).
        gram += reg * (1. - 1. / weight) * same / 4.
        gram.flat[::len(y) + 1] += reg / weight
        alpha = np.linalg.solve(gram, y - prior) / len(keys)
        beta = {k: centered[k].T @ alpha for k in keys}
        offset = prior - sum(means[k] @ beta[k] for k in keys)
        heads[name] = (offset, beta)
    return heads


def predict(heads, x):
    """No test-set centering, labels, sibling access or per-batch normalization."""
    result = {}
    for name, (offset, beta) in heads.items():
        logits = offset + sum(x[k] @ b for k, b in beta.items())
        if not np.isfinite(logits).all():
            raise ValueError("非有限输出")
        result[name] = logits.round(8)
    return result


def cross_validate(x, train):
    z = folds(train)
    pred = {name: np.zeros((len(z), 3)) for name in HEADS}
    for fold in range(5):
        tr = [r for i, r in enumerate(train) if z[i] != fold]
        heads = fit({k: v[z != fold] for k, v in x.items()}, tr)
        fold_logits = predict(heads, {k: v[z == fold] for k, v in x.items()})
        for k, v in fold_logits.items():
            pred[k][z == fold] = v
    return pred


def rotate(items):
    # Same medium, next question family, same variant position. Keep only the original text.
    rotated = [{} for _ in items]
    for kind in sorted({s["kind"] for s in items}):
        pos = [i for i, s in enumerate(items) if s["kind"] == kind]
        if len(pos) < 8 or len(pos) % 4:
            raise ValueError("无法轮换背景")
        for i, j in zip(pos, pos[4:] + pos[:4]):
            rotated[i] = {**items[j], "text": items[i]["text"]}
    return rotated


def pack(data, result):
    return [[r[1], *[result[k][i].tolist() for k in result]] for i, r in enumerate(data)]


def train_local():
    start = perf_counter()
    data = rows()
    enc = Encoder()
    x = features(enc.embed([r[2] for r in data], AXES))
    heads = fit(x, data)
    return enc, data, x, heads, round(1000 * (perf_counter() - start))


def output(pred):
    return [{k: {"action": LABELS[int(np.argmax(v[i]))],
                 "reviewScore": round(float(v[i][1] - .35 * v[i][0]), 6)}
             for k, v in pred.items()} for i in range(len(pred["text"]))]


def example(raw):
    if len(raw) > 64000:
        raise ValueError("输入过长")
    obj = json.loads(raw.decode("utf-8-sig"))
    items = obj if isinstance(obj, list) else [obj]
    if not 1 <= len(items) <= 8:
        raise ValueError("只接受 1 到 8 条输入")
    for item in items:
        parts(item)
    return items


def record():
    enc, train, x, heads, train_ms = train_local()
    cv = cross_validate(x, train)
    test = rows(TRANSFER)
    items = [r[2] for r in test]
    start = perf_counter()
    n, tokens = enc.count, enc.tokens
    pred = predict(heads, features(enc.embed(items, AXES)))
    stats = {"trainMs": train_ms, "testMs": round(1000*(perf_counter() - start)),
             "testCalls": enc.count - n, "testTokens": enc.tokens - tokens}
    wrong = predict(heads, features(enc.embed(rotate(items), AXES)))
    if not np.array_equal(wrong["text"], pred["text"]):
        raise ValueError("只看原句受到背景影响")
    for i in range(0, len(items), 4):
        single = predict(heads, features(enc.embed(items[i:i + 1], AXES)))
        if not all(np.array_equal(single[k][0], pred[k][i]) for k in HEADS):
            raise ValueError("批量预测和单条不一致")
    pred["rotated"] = wrong["fusion"]
    return {"schema": 1, "heads": list(pred), "stats": stats, "training": pack(train, cv),
            "transfer": pack(test, pred)}


def main(argv):
    if argv == ["try"]:
        items = example(sys.stdin.buffer.read(64001))
        enc, _, _, heads, _ = train_local()
        results = output(predict(heads, features(enc.embed(items, AXES))))
        print(json.dumps(results, indent=2))
    elif len(argv) == 2 and argv[0] == "record":
        path = Path(argv[1])
        if path.exists() or path.suffix != ".json":
            raise ValueError("请指定未使用的 .json 文件")
        value = record()
        data = json.dumps(value, separators=(",", ":")) + "\n"
        with path.open("x", encoding="utf-8", newline="\n") as fp:
            fp.write(data)
        print(sha(data.encode()), value["stats"])
    else:
        raise ValueError("命令为 try 或 record <新文件.json>")


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except (ValueError, OSError, RuntimeError, RecursionError, KeyError) as exc:
        # Never print model paths, user content, or malformed input.
        sys.exit("未生成判断，请检查 OB_BGE_DIR、输入格式、模型摘要及输出路径。")
