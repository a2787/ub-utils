"""OB-AI-031. Local BGE for artificial topics. Only integer similarities leave memory."""
import argparse
import json
import os
from pathlib import Path
import subprocess
from time import perf_counter_ns

os.environ.update(OPENBLAS_NUM_THREADS="1", TOKENIZERS_PARALLELISM="false", OMP_NUM_THREADS="2")

import numpy as np
from encoder import Encoder, MODEL


def matrices(vectors):
    if len(vectors) != 14:
        raise ValueError("size")
    x = np.stack(vectors).astype(np.float64)
    if x.shape != (14, 512) or not np.isfinite(x).all():
        raise ValueError("shape")
    norms = np.linalg.norm(x, axis=1, keepdims=True)
    if np.any(norms < 1e-6):
        raise ValueError("norm")
    u = x / norms
    dots = (u @ u[2:].T).clip(-1.0, 1.0)
    rounded = np.floor(1e5 * dots + .5).astype(np.int64)
    if not (np.array_equal(rounded[2:], rounded[2:].T) and np.all(np.diag(rounded[2:]) == 100000)):
        raise ValueError("precision")
    return {"goals": rounded[:2].tolist(), "peers": rounded[2:].tolist()}


def record(engine, request):
    strings = request["strings"]
    if len(strings) != 14 or not all(isinstance(t, str) and 0 < len(t) <= 200 for t in strings):
        raise ValueError("invalid input")
    start = perf_counter_ns()
    matrix = matrices([engine.single(t) for t in strings])
    return {"id": request["id"], "us": (perf_counter_ns() - start) // 1000, "scores": matrix}


def main(destination):
    if destination.suffix != ".jsonl" or destination.exists():
        raise ValueError("new .jsonl path required")
    args = ["node", str(Path(__file__).with_name("reading_data.cjs")), "manifest"]
    inputs = json.loads(subprocess.run(args, check=True, stdout=subprocess.PIPE).stdout)
    if len(inputs) != 18:
        raise ValueError("bad manifest")
    model = Encoder()
    rows = [{"version": 1, "model": MODEL}, *[record(model, item) for item in inputs]]
    with destination.open("x", encoding="utf-8", newline="\n") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("destination", type=Path)
    main(**vars(parser.parse_args()))
