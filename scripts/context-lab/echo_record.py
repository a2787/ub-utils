"""OB-AI-039. Record isolated synthetic pairs using pinned local encoders."""
import argparse
import gc
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from time import perf_counter_ns
import unicodedata

import numpy as np


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def valid_text(s):
    return (isinstance(s, str) and 1 <= len(s) <= 28 and s.strip() == s
            and all(unicodedata.category(c)[0] != "C" and c not in "\u2028\u2029" for c in s)
            and len(s.encode("utf-16-le")) <= 56)


def pair_object(fields):
    row = dict(fields)
    if len(fields) != 3 or set(row) != {"id", "left", "right"}:
        raise ValueError("unexpected or repeated pair fields")
    return row


def manifest():
    result = subprocess.run(
        ["node", str(Path(__file__).with_name("echo_data.cjs")), "manifest"],
        capture_output=True, encoding="utf-8", check=True, timeout=45)
    rows = json.loads(result.stdout, object_pairs_hook=pair_object)
    if not isinstance(rows, list) or len(rows) != 36 * 15:
        raise ValueError("expected 540 pairs")
    prior = ""
    for row in rows:
        if not isinstance(row, dict) or not all(valid_text(row[k]) for k in ("left", "right")):
            raise ValueError("invalid pair text")
        digest = sha256(compact([row["left"], row["right"]]).encode("utf-8")).hexdigest()
        if row["id"] != digest or digest <= prior:
            raise ValueError("invalid, duplicate or unordered pair id")
        prior = digest
    return rows


def elapsed(start):
    return max(1, (perf_counter_ns() - start) // 1000)


def semantic(engine, row):
    start = perf_counter_ns()
    # single returns a normalized first-token vector. Recompute both for every pair.
    a, b = engine.single(row["left"]), engine.single(row["right"])
    for v in (a, b):
        if v.shape != (512,) or not np.isfinite(v).all() or not np.isclose(np.linalg.norm(v), 1):
            raise ValueError("invalid BGE vector")
    cosine = float(np.clip(a @ b, -1, 1))
    return cosine, elapsed(start)


def infer(engine, premise, hypothesis):
    tokenizer, session = engine
    start = perf_counter_ns()
    tokens = tokenizer.encode(premise, hypothesis).ids
    if not 1 <= len(tokens) <= 512:
        raise ValueError("invalid NLI token count")
    ids = np.asarray([tokens], dtype=np.int64)
    logits, = session.run(["logits"], {"input_ids": ids, "attention_mask": np.ones_like(ids)})
    if logits.shape != (1, 3) or not np.isfinite(logits).all():
        raise ValueError("invalid NLI logits")
    return logits[0].tolist(), elapsed(start)


def main(directory, output):
    if output.suffix != ".jsonl" or not output.parent.is_dir() or not directory.is_dir():
        raise ValueError("expected a local model directory and a new .jsonl path")
    if output.exists() or output.is_symlink():
        raise FileExistsError("output already exists")
    rows = manifest()
    import encoder
    import dm_nli

    header = dict(version=1, semantic=encoder.MODEL, nli=dm_nli.PIN["model_quantized.onnx"])
    lines = [compact(header)]
    bge = encoder.Encoder()
    scores = [semantic(bge, row) for row in rows]
    del bge
    gc.collect()
    nli = dm_nli.load_encoder(directory)
    for row, (cos, bge_us) in zip(rows, scores):
        left, right = row["left"], row["right"]
        fwd, fwd_us = infer(nli, left, right)
        rev, rev_us = infer(nli, right, left)
        lines.append(compact(dict(id=row["id"], cos=cos, fwd=fwd, rev=rev,
                                  us=[bge_us, fwd_us, rev_us])))
    with output.open("x", encoding="utf-8", newline="\n") as stream:
        stream.write("\n".join(lines) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("directory", type=Path)
    parser.add_argument("output", type=Path)
    main(**vars(parser.parse_args()))
