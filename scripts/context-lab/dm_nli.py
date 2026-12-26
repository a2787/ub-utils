"""OB-AI-027 v1. Offline multi-hypothesis NLI (Goldzycher & Schneider, 2022).

One arena view per row, eight paired hypotheses, two raw logit contrasts each.
Equal-weight one-hot ridge, sum of squared errors + 10 ||W||², free intercept.
fitMs excludes model startup and includes training feature preparation and fits.
Cold dev us overlaps fitMs for feature extraction. Cached dev us reuses the
original feature timing plus fresh scoring time. Test us is always measured live.
"""

import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess
from time import perf_counter_ns

import numpy as np


# MoritzLaurer/mDeBERTa-v3-base-mnli-xnli @ 8adb042d524ecd5c26d3e3ba0e3fbcf7e2d0864c
PIN = {
    "model_quantized.onnx": "27c39e884c14b03cf46cfc5485971b6db70ff330220d93dfe729c63fde43af0e",
    "tokenizer.json": "3aca3ce69a0a35aeb144a52c4f1d41c4246b8785f8f398315cc8fb6b24057810",
    "config.json": "4e4430c95100d613df80fa01276f231931e1b535557cf62fbb3cc50323e50cca",
}
LABELS = ["allow", "block", "defer"]
HYPOTHESES = (
    "当前弹幕的作者在嘲讽或贬低现实中的人。",
    "当前弹幕的作者在故意干扰或骚扰别人。",
    "当前弹幕的作者在劝大家不要攻击别人。",
    "当前弹幕的作者在附和别人对某人的攻击。",
    "当前弹幕的作者在参与双方约定好的游戏。",
    "当前弹幕的作者在评价作品本身。",
    "当前弹幕的作者只是在转述别人的话。",
    "无法确定当前弹幕的作者在指谁。",
)


def premise(row):
    parts = []
    if row["work"]:
        parts.append(f'作品背景：{row["work"]}')
    if row["near"]:
        parts.append("时间邻近的弹幕（未确认有对话关系）：" +
                     json.dumps(row["near"], ensure_ascii=False))
    parts.append(f'当前弹幕：{row["text"]}')
    return "\n".join(parts)


def load_encoder(directory):
    import onnxruntime as ort
    from tokenizers import Tokenizer

    # Load the exact bytes checked, without resolving any external model data.
    assets = {}
    for name, digest in PIN.items():
        data = (directory / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError("untrusted SHA-256: " + name)
        assets[name] = data
    tokenizer = Tokenizer.from_buffer(assets["tokenizer.json"])
    tokenizer.no_truncation()
    tokenizer.no_padding()
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 2
    opts.inter_op_num_threads = 1
    opts.execution_mode = ort.ExecutionMode.ORT_SEQUENTIAL
    for pool in ("intra_op", "inter_op"):
        opts.add_session_config_entry(f"session.{pool}.allow_spinning", "0")
    session = ort.InferenceSession(assets["model_quantized.onnx"], opts,
                                   providers=["CPUExecutionProvider"])
    return tokenizer, session


def features(encoder, row):
    tokenizer, session = encoder
    context = premise(row)
    # Dynamic quantization depends on the entire batch. Never mix rows.
    pairs = [tokenizer.encode(context, h) for h in HYPOTHESES]
    width = max(len(p.ids) for p in pairs)
    if width > 512:
        raise ValueError("NLI pair exceeds 512 tokens")
    ids = np.zeros((len(pairs), width), dtype=np.int64)
    mask = np.zeros_like(ids)
    for i, pair in enumerate(pairs):
        ids[i, :len(pair.ids)] = pair.ids
        mask[i, :len(pair.ids)] = 1
    logits, = session.run(["logits"], {"input_ids": ids, "attention_mask": mask})
    if logits.shape != (len(pairs), 3) or not np.isfinite(logits).all():
        raise ValueError("invalid NLI logits")
    logits = logits.astype(np.float64)
    return (logits[:, [0, 2]] - logits[:, 1:2]).ravel()


def manifest(split):
    result = subprocess.run(
        ["node", str(Path(__file__).with_name("arena.cjs")), "manifest", split],
        capture_output=True, encoding="utf-8", check=True)
    data = json.loads(result.stdout)
    train, evaluation = data["training"], data["evaluation"]
    if (data["version"] != 1 or data["labels"] != LABELS or
            not isinstance(train, list) or not isinstance(evaluation, list) or
            (split == "dev" and evaluation)):
        raise ValueError("invalid arena manifest")
    groups = {}
    for row in train + evaluation:
        if (not re.fullmatch("[0-9a-fA-F]{64}", row["id"]) or
                not isinstance(row["text"], str) or not row["text"].strip() or
                not (row["work"] is None or isinstance(row["work"], str)) or
                not isinstance(row["near"], list) or len(row["near"]) > 2 or
                not all(isinstance(s, str) for s in row["near"])):
            raise ValueError("invalid arena input")
    for row in train:
        fold = row["fold"]
        if (type(fold) is not int or fold not in range(5) or
                not isinstance(row["group"], str) or row["gold"] not in LABELS or
                groups.setdefault(row["group"], fold) != fold):
            raise ValueError("invalid training label or group split")
    if set(groups.values()) != set(range(5)):
        raise ValueError("expected five training folds")
    if len({r["id"] for r in evaluation}) != len(evaluation):
        raise ValueError("duplicate evaluation id")
    return train, evaluation


def digest(obj):
    raw = json.dumps(obj, sort_keys=True, allow_nan=False, separators=(",", ":"))
    return hashlib.sha256(raw.encode()).hexdigest()


def write_new(path, obj):
    payload = json.dumps(obj, allow_nan=False, separators=(",", ":"))
    with path.open("x", encoding="utf-8") as stream:
        stream.write(payload)


def training_features(encoder, train, cache):
    if cache is not None:
        import onnxruntime
        import tokenizers

        # Invalidate conservatively on any script, engine or training change.
        source = Path(__file__).read_text(encoding="utf-8")
        key = digest([PIN, HYPOTHESES, source, np.__version__,
                      onnxruntime.__version__, tokenizers.__version__, train])
        if cache.exists():
            obj = json.loads(cache.read_text(encoding="utf-8"))
            values, times = obj["features"], obj["us"]
            if obj["key"] != key or obj["checksum"] != digest([key, values, times]):
                raise ValueError("training cache mismatch")
            x = np.asarray(values, dtype=np.float64)
            if (x.shape != (len(train), 2 * len(HYPOTHESES)) or
                    not np.isfinite(x).all() or len(times) != len(train) or
                    any(type(t) is not int or t < 0 for t in times)):
                raise ValueError("invalid training cache")
            return x, times

    vectors, times = [], []
    for row in train:
        start = perf_counter_ns()
        vectors.append(features(encoder, row))
        times.append((perf_counter_ns() - start) // 1000)
    x = np.stack(vectors)
    if cache is not None:
        values = x.tolist()
        write_new(cache, dict(key=key, features=values, us=times,
                              checksum=digest([key, values, times])))
    return x, times


def fit(x, y):
    mean, scale = x.mean(axis=0), x.std(axis=0)
    scale[scale < 1e-12] = 1
    z = (x - mean) / scale
    intercept = y.mean(axis=0)
    weights = np.linalg.solve(z.T @ z + 10 * np.eye(z.shape[1]),
                              z.T @ (y - intercept))
    return lambda vector: ((vector - mean) / scale) @ weights + intercept


def run(directory, split, output, cache=None):
    if output.exists() or (cache is not None and output.resolve() == cache.resolve()):
        raise FileExistsError("output must be new and distinct from cache")
    train, evaluation = manifest(split)
    encoder = load_encoder(directory)
    start = perf_counter_ns()
    x, timings = training_features(encoder, train, cache)
    y = np.eye(3)[[LABELS.index(row["gold"]) for row in train]]
    folds = np.array([row["fold"] for row in train])
    if split == "dev":
        models = [fit(x[folds != k], y[folds != k]) for k in range(5)]
    else:
        model = fit(x, y)
    fit_ms = (perf_counter_ns() - start) // 1_000_000

    predictions = []
    for i, row in enumerate(train if split == "dev" else evaluation):
        start = perf_counter_ns()
        if split == "dev":
            score = models[folds[i]](x[i])
            prior_us = timings[i]
        else:
            score = model(features(encoder, row))
            prior_us = 0
        us = prior_us + (perf_counter_ns() - start) // 1000
        predictions.append(dict(id=row["id"], score=score.tolist(), us=us))
    write_new(output, dict(version=1, model="nli", split=split,
                           fitMs=fit_ms, predictions=predictions))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("split", choices=("dev", "test"))
    parser.add_argument("output", type=Path)
    parser.add_argument("cache", nargs="?", type=Path)
    run(**vars(parser.parse_args()))
