"""OB-AI-036. Only isolated, sorted synthetic pairs. No network or calibration."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess
from time import perf_counter_ns

from target_links import embed
from encoder import Encoder, MODEL


def manifest():
    result = subprocess.run(
        ["node", str(Path(__file__).with_name("timeline_data.cjs")), "manifest"],
        capture_output=True, encoding="utf-8", timeout=45, check=True,
    )
    rows = json.loads(result.stdout)
    if not isinstance(rows, list) or len(rows) != 360:
        raise ValueError("expected 360 pairs")
    prior = ""
    for row in rows:
        if set(row) != {"id", "text", "part"}:
            raise ValueError("unexpected fields")
        x = [row["text"], row["part"]]
        if not all(isinstance(s, str) and 1 <= len(s) <= n for s, n in zip(x, (24, 55))):
            raise ValueError("invalid pair")
        body = json.dumps(x, ensure_ascii=False, separators=(",", ":"))
        if sha256(body.encode()).hexdigest() != row["id"] or row["id"] <= prior:
            raise ValueError("unmatched or unordered pair")
        prior = row["id"]
    return rows


def score(engine, item):
    started = perf_counter_ns()
    a, b = [embed(engine, item[key])[0] for key in ("text", "part")]
    return {"id": item["id"], "score": float(a @ b),
            "us": (perf_counter_ns() - started) // 1000}


def main(output):
    if output.exists() or output.suffix != ".jsonl":
        raise ValueError("choose a new .jsonl")
    rows = manifest()
    engine = Encoder()
    lines = [{"version": 1, "model": MODEL}] + [score(engine, r) for r in rows]
    with output.open("x", encoding="utf-8", newline="\n") as file:
        for row in lines:
            file.write(json.dumps(row, allow_nan=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    main(**vars(parser.parse_args()))
