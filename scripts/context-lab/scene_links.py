"""OB-AI-038. Same encoder and scoring as 036, new frozen pairs only."""
import argparse
from hashlib import sha256
import json
from pathlib import Path
import subprocess

from timeline_record import score, Encoder, MODEL


def inputs():
    result = subprocess.run(
        ["node", str(Path(__file__).with_name("scene_data.cjs")), "manifest"],
        capture_output=True, encoding="utf-8", timeout=60, check=True,
    )
    rows = json.loads(result.stdout)
    if not isinstance(rows, list) or len(rows) != 360:
        raise ValueError("expected 360 new pairs")
    last = ""
    for v in rows:
        if set(v) != {"text", "part", "id"}:
            raise ValueError("unexpected fields")
        x = [v["text"], v["part"]]
        if not all(isinstance(s, str) and 0 < len(s) <= n for s, n in zip(x, [24, 55])):
            raise ValueError("invalid length")
        encoded = json.dumps(x, ensure_ascii=False, separators=(",", ":")).encode()
        if sha256(encoded).hexdigest() != v["id"] or last >= v["id"]:
            raise ValueError("pair mismatch")
        last = v["id"]
    return rows


def main(output):
    if output.exists() or output.suffix != ".jsonl":
        raise ValueError("choose a new .jsonl")
    pairs = inputs()
    encoder = Encoder()
    rows = [{"version": 1, "model": MODEL}] + [score(encoder, v) for v in pairs]
    with output.open("x", encoding="utf-8", newline="\n") as f:
        for row in rows:
            f.write(json.dumps(row, separators=(",", ":"), allow_nan=False) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    main(**vars(parser.parse_args()))
