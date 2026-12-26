"""OB-AI-029. Independent BGE scoring for attribution only. Synthetic inputs."""
import argparse
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess
from time import perf_counter_ns

os.environ.update(OPENBLAS_NUM_THREADS="1", TOKENIZERS_PARALLELISM="false")
import numpy as np
from encoder import Encoder, MODEL


def manifest():
    args = ["node", str(Path(__file__).with_name("target_links.cjs")), "manifest"]
    raw = subprocess.run(args, capture_output=True, encoding="utf8", check=True, timeout=45)
    items = json.loads(raw.stdout)
    seen = set()
    for item in items:
        if set(item) != {"id", "text", "parts"} or item["id"] in seen:
            raise ValueError("duplicate or unneeded material")
        if not isinstance(item["parts"], list) or not 1 <= len(item["parts"]) <= 3:
            raise ValueError("invalid facts")
        body = [item["text"], *item["parts"]]
        if not all(isinstance(s, str) and 0 < len(s) <= 55 for s in body):
            raise ValueError("unexpected text")
        payload = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
        if sha256(payload.encode()).hexdigest() != item["id"]:
            raise ValueError("bad identity")
        seen.add(item["id"])
    if len(seen) != 216:
        raise ValueError("bad size")
    return items


def normalize(matrix):
    x = np.asarray(matrix, dtype=np.float64)
    if x.ndim != 2 or len(x) < 3 or not np.isfinite(x).all():
        raise ValueError("invalid hidden states")
    norms = np.linalg.norm(x, axis=1, keepdims=True)
    if not np.all(norms > 0):
        raise ValueError("degenerate hidden states")
    return x / norms


def embed(engine, text):
    ids = engine.tok.encode(text).ids
    if not 3 <= len(ids) <= 512:
        raise ValueError("invalid sequence")
    tokens = np.asarray([ids], np.int64)
    feed = {"input_ids": tokens, "attention_mask": np.ones_like(tokens),
            "token_type_ids": np.zeros_like(tokens)}
    hidden, = engine.ort.run(["last_hidden_state"], feed)
    if hidden.shape != (1, len(ids), 512):
        raise ValueError("invalid tensor")
    return normalize(hidden[0])


def similarity(query, part):
    # No query-side [CLS] or [SEP] contribution to token matching.
    return (float(query[0] @ part[0]),
            float((query[1:-1] @ part[1:-1].T).max(axis=1).mean()))


def record(engine, row):
    start = perf_counter_ns()
    q = embed(engine, row["text"])
    scores = [similarity(q, embed(engine, part)) for part in row["parts"]]
    return {"id": row["id"], "whole": [v[0] for v in scores],
            "token": [v[1] for v in scores], "us": (perf_counter_ns() - start) // 1000}


def main(output):
    if output.exists() or output.suffix != ".jsonl":
        raise ValueError("choose a new .jsonl")
    items = manifest()
    engine = Encoder()
    lines = [{"version": 1, "model": MODEL}] + [record(engine, r) for r in items]
    with output.open("x", encoding="utf-8", newline="\n") as file:
        for row in lines:
            file.write(json.dumps(row, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    main(**vars(parser.parse_args()))
