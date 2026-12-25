"""OB-AI-025. Learn a regularized classifier on frozen, local, final-token vectors.
No text or test label enters this program. Groups are used for training/folds only.
"""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from time import perf_counter

import numpy as np

HERE = Path(__file__).resolve().parent
RECIPE = "f7d595bb12118d0ce78ce145ce3a9033784d4395846377a84db97deeff162e5a"
MODES = (("both",), ("line", "scene"), ("both", "line", "scene"))
COST = np.array([[0, 5, 1], [2, 0, 1], [1, 3, 0]], dtype=float)
GRID = [(r, weight) for r in (.001, .003, .01, .03, .1, .3, 1.) for weight in (1., 4., 16.)]


def digest(data):
    return sha256(data).hexdigest()


def need(condition, message):
    if not condition:
        raise ValueError(message)


def manifest(evaluation):
    obj = subprocess.run(["node", "representation.cjs", "recipe", "evaluation" if evaluation
                          else "development"], capture_output=True, cwd=HERE, check=True, timeout=60)
    data = json.loads(obj.stdout)
    dev = {k: v for k, v in data.items() if k != "eval"}
    text = json.dumps(dev, ensure_ascii=False, separators=(",", ":"))
    need(digest(text.encode()) == RECIPE, "训练清单变动")
    if evaluation:
        need(all(len(r) == 5 for r in data["eval"]), "测试不得提供金标")
    return data


def timing(row):
    need(all(type(row[k]) is int and row[k] >= 0 for k in ("ms", "n")) and 0 < row["n"] < 512,
         "无效开销或输入过长")
    return row["ms"], row["n"]


def read(path, data, slot):
    rows = data["eval" if slot == 2 else "fit"]
    axes = MODES[slot]
    needed = {r[2 + MODES[2].index(k)] for r in rows for k in axes}
    out, ms, tokens = {}, 0, 0
    with path.open("r", encoding="utf-8") as f:
        header = json.loads(next(f))
        need(isinstance(header, dict) and type(header.get("size")) is int and type(header.get("dim")) is int
             and header == dict(model=data["model"], dim=data["dim"], size=len(needed), modes=list(axes)),
             "模型、维数或样本数不一致")
        first = min(needed)
        for key in sorted(needed):
            row = json.loads(next(f))
            need(set(row) == {"id", "ms", "n", "v"} and row["id"] == key, "向量输入错配")
            need(isinstance(row["v"], list) and all(type(v) in (int, float) for v in row["v"]), "向量类型错误")
            x = np.array(row["v"], dtype=np.float64)
            need(x.shape == (data["dim"],) and np.isfinite(x).all()
                 and abs(x @ x - 1) < .0003, "向量无效")
            out[key] = x
            dur, n = timing(row)
            ms += dur
            tokens += n
            if key == first:
                first_n = n
        last = json.loads(next(f))
        repeat_ms, repeat_n = timing(last)
        need(set(last) == {"repeat", "ms", "n"} and type(last["repeat"]) in (float, int)
             and .99999 < last["repeat"] <= 1.0003
             and first_n == repeat_n and not f.read(1), "重复请求不稳定或数据未封口")
    return out, dict(requests=len(needed), ms=ms, tokens=tokens, repeatMs=repeat_ms,
                     repeatTokens=repeat_n, similarity=last["repeat"])


def splits(group):
    # No related variants on the other side of validation.
    order = sorted(set(group), key=lambda s: digest(("OB25:" + s).encode()))
    index = {g: i % 5 for i, g in enumerate(order)}
    return np.array([index[g] for g in group])


def basis(x, group, y):
    center = x.mean(axis=0)
    centered = x - center
    scale = np.sqrt(np.sum(centered**2) / len(x))
    need(np.isfinite(scale) and scale > 1e-6, "无变化特征")
    # Fixed training RMS so that no example uses test-batch statistics.
    a = centered / scale
    prior = y.mean(axis=0)
    same = np.equal.outer(group, group)
    projector = same / same.sum(axis=1, keepdims=True)
    return center, scale, a, prior, projector, a @ a.T, y - prior


def fit(state, reg, weight):
    center, scale, a, prior, projector, k, targets = state
    # Kernel ridge, with additional loss on differences within a family.
    gram = k + reg * (1 - 1 / weight) * projector
    gram.flat[::len(k)+1] += reg / weight
    alpha = np.linalg.solve(gram, targets)
    return center, scale, prior, alpha


def cv(x, group, y):
    partition = splits(group)
    predicted = np.zeros((len(GRID), len(x), 3))
    for i in range(5):
        train, val = partition != i, partition == i
        state = basis(x[train], group[train], y[train])
        center, scale, a, prior = state[:4]
        cross = ((x[val] - center) / scale) @ a.T
        for j, pair in enumerate(GRID):
            alpha = fit(state, *pair)[-1]
            predicted[j, val] = prior + cross @ alpha
    need(np.isfinite(predicted).all(), "折外输出无效")
    return predicted


def select(predicted, y):
    gold = np.argmax(y, axis=1)
    base = predicted.argmax(axis=2)
    hits = (base == gold).sum(axis=1)
    # Ties are resolved by lower loss and then the order in GRID.
    losses = COST[gold, base].sum(axis=1)
    j = min(range(len(GRID)), key=lambda i: (-int(hits[i]), losses[i], i))
    logits = predicted[j]
    actions = logits.argmax(axis=1)
    advantage = logits[:, 1] - np.maximum(logits[:, 0], logits[:, 2])
    margins = []
    for m in (0., .05, .10, .15, .20, .25, .30, .40, .50, .60, .80, 1., 2., 5.):
        decision = np.where((actions == 1) & (advantage < m), 2, actions)
        bad = ((gold == 0) & (decision == 1)).sum()
        unsure = ((gold == 2) & (decision == 1)).sum()
        found = ((gold == 1) & (decision == 1)).sum()
        if bad <= .05 * (gold == 0).sum() and unsure <= .05 * (gold == 2).sum():
            margins.append((-int(found), COST[gold, decision].sum(), m))
    need(margins, "无可行门槛")
    margin = min(margins)[2]
    return dict(params=list(GRID[j]), margin=margin, hits=int(hits[j]), loss=int(losses[j]),
                grid=[[int(h), int(v)] for h, v in zip(hits, losses)]), logits


def estimate(train, test, group, y):
    settings, hold = select(cv(train, group, y), y)
    state = basis(train, group, y)
    center, scale, prior, alpha = fit(state, *settings["params"])
    beta = state[2].T @ alpha / scale
    value = lambda x: np.round(prior + (x - center) @ beta, 8)
    if test is None:
        prediction = []
    else:
        prediction = value(test)
        need(np.isfinite(prediction).all(), "测试输出非有限")
        single = np.array([value(r) for r in test])
        need(np.array_equal(single, prediction), "单条与批量预测不一致")
        prediction = prediction.tolist()
    # Export the very values used by select. Rounding here can cross a margin.
    return dict(settings=settings, development=hold.tolist(), evaluation=prediction)


def results(fit_file, sides, test):
    data = manifest(test is not None)
    rows = data["fit"]
    group = np.array([r[1] for r in rows])
    y = np.eye(3)[[r[5] for r in rows]]
    train, stats = read(fit_file, data, 0)
    logs = {"fit": stats}
    if sides:
        other, logs["sides"] = read(sides, data, 1)
        need(all(train[k] @ other[k] > .99999 for k in train.keys() & other.keys()), "输入相同而向量不同")
        train.update(other)
    if test:
        targets, logs["eval"] = read(test, data, 2)
    start = perf_counter()
    heads = {}
    for j, name in enumerate(MODES[2] if sides else MODES[0]):
        x = np.stack([train[r[2+j]] for r in rows])
        val = np.stack([targets[r[2+j]] for r in data["eval"]]) if test else None
        heads[name] = estimate(x, val, group, y)
    return dict(schema=1, recipe=RECIPE, costs=logs, fitMs=round((perf_counter()-start)*1000),
                heads=heads, keys=[r[0] for r in data.get("eval", [])])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("vectors", type=Path)
    parser.add_argument("out", type=Path)
    parser.add_argument("--sides", type=Path)
    parser.add_argument("--test", type=Path)
    args = parser.parse_args()
    need(args.out.suffix == ".json" and not args.out.exists(), "请指定新的 .json 文件")
    need(not args.test or args.sides, "测试需要同时报告两个单侧对照")
    results_obj = results(args.vectors, args.sides, args.test)
    text = json.dumps(results_obj, separators=(",", ":"), allow_nan=False) + "\n"
    with args.out.open("x", encoding="utf-8", newline="\n") as f:
        f.write(text)
    print(digest(text.encode()), results_obj["costs"], results_obj["fitMs"])
    for name, head in results_obj["heads"].items():
        settings = head["settings"]
        print(name, {k: v for k, v in settings.items() if k != "grid"})


if __name__ == "__main__":
    try:
        main()
    except (ValueError, ArithmeticError, KeyError, TypeError, StopIteration, OSError,
            subprocess.CalledProcessError, subprocess.TimeoutExpired) as exc:
        raise SystemExit("复现实验未完成，请检查模型版本、输入完整性和输出路径。") from exc
