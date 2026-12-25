"""Export our linear coefficients and/or score the independent 2 x 2 benchmark."""
import argparse
import json
from pathlib import Path
from time import perf_counter

from encoder import HERE, checked, sha
from semantic import AXES, train_local, features, predict

CROSS = "534c1b850d946f1cc93a77593e46288f4ca753ecd79fbf4a5550d2f26d0fe2cf"


def inputs():
    data = checked(HERE / "cross.zh.jsonl", CROSS, source=True)
    for line in data.splitlines():
        g = json.loads(line)
        for i, frame in enumerate(g["frames"]):
            for j, text in enumerate(g["texts"]):
                yield (f'{g["id"]}-{i}{j}', {"kind": g["kind"], "text": text,
                                            "work": frame["work"], "parent": frame.get("parent", "")})


def write(path, value):
    data = json.dumps(value, separators=(",", ":"), allow_nan=False) + "\n"
    with path.open("x", encoding="utf-8", newline="\n") as fp:
        fp.write(data)
    print(path.name, sha(data.encode()))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--heads", type=Path)
    parser.add_argument("--cross", type=Path)
    args = parser.parse_args()
    outputs = [f for f in (args.heads, args.cross) if f]
    if not outputs or len(set(outputs)) != len(outputs) or any(
            f.exists() or f.suffix != ".json" for f in outputs):
        parser.error("需要新的 .json 输出路径")
    enc, _, _, heads, train_ms = train_local()
    if args.heads:
        write(args.heads, {name: [offset.tolist(), {k: v.tolist() for k, v in beta.items()}]
                           for name, (offset, beta) in heads.items()})
    if args.cross:
        n, tokens = enc.count, enc.tokens
        keys, items = zip(*inputs())
        start = perf_counter()
        scores = predict(heads, features(enc.embed(items, AXES)))
        test_ms = round(1000 * (perf_counter() - start))
        stats = {"trainMs": train_ms, "testMs": test_ms, "testCalls": enc.count - n,
                 "testTokens": enc.tokens - tokens}
        write(args.cross, {"schema": 1, "dataHash": CROSS, "stats": stats, "heads": list(scores),
                           "results": [[key, *[v[i].tolist() for v in scores.values()]]
                                       for i, key in enumerate(keys)]})
        print(stats)


if __name__ == "__main__":
    main()
