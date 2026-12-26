"""OB-AI-041. Only local pinned tensors and tokenizer. No remote code or automatic downloads."""
import argparse
import ast
import gc
import hashlib
import json
import math
import os
from pathlib import Path
import re
import subprocess
from time import perf_counter_ns

HERE = Path(__file__).resolve().parent
PIN = {
    "config.json": "d479c427a9ca5295218063d4f9aca4f297ab4ac27487cca7af42c84643d51ef0",
    "README.md": "5bba8c734f6dd3ae48317b4139317e45a7fce48fc55e15670b23a0dd15492ab6",
    "tokenizer.json": "aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4",
    "model.safetensors": "27cd75a405b9c1b46b59abfd88aaa209e6fed2a1972cde9b70e7659537c5e65b"
}
TASK = "Find the event a short Chinese live comment is reacting to. A detail, consequence or metaphor in the comment should make sense in this event, even when praise is ironic. A shared person or subject is not enough."
BGE = "69a0b846f4f116b5e6aabf9546ea6754d02264f3211a13a1bd69b31b8040749a"


def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()


def validate(rows, count):
    if not isinstance(rows, list) or len(rows) != count:
        raise ValueError("pairs")
    prior = ""
    for row in rows:
        if not isinstance(row, dict) or set(row) != {"text", "part", "id"}:
            raise ValueError("fields")
        values = [row["text"], row["part"]]
        for s, n in zip(values, (40, 120)):
            if not isinstance(s, str) or not 1 <= len(s.encode("utf-16-le")) <= 2 * n or s != s.strip():
                raise ValueError("content")
            if re.search(r"[\x00-\x1f<>]|\s", s):
                raise ValueError("non-text input")
        key = digest(json.dumps(values, ensure_ascii=False, separators=(",", ":")))
        if key != row["id"] or key <= prior:
            raise ValueError("identity")
        prior = key
    return rows


def source(mode):
    done = subprocess.run(["node", str(HERE / "event_data.cjs"), mode], capture_output=True,
                          check=True, encoding="utf-8", timeout=90)
    return validate(json.loads(done.stdout), {"dev": 144, "fresh": 288}[mode])


def assets(base):
    if not base.is_dir():
        raise ValueError("expected local directory")
    for name, expected in PIN.items():
        h = hashlib.sha256()
        with (base / name).open("rb") as f:
            for block in iter(lambda: f.read(2**20), b""):
                h.update(block)
        if h.hexdigest() != expected:
            raise ValueError("digest mismatch " + name)
    card = (base / "README.md").read_text(encoding="utf-8")

    # Two literal strings in the published model card. Never execute the card.
    def template(key):
        value = re.search("^" + key + r' = (".*")$', card, flags=re.MULTILINE)
        if value is None:
            raise ValueError("template")
        s = ast.literal_eval(value.group(1))
        if not isinstance(s, str) or not 1 < len(s) <= 350:
            raise ValueError("template")
        return s

    return template("prefix"), template("suffix")


def elapsed(start):
    return max(1, (perf_counter_ns() - start) // 1000)


def semantic(rows):
    from encoder import Encoder, MODEL
    from timeline_record import score
    if MODEL != BGE:
        raise ValueError("BGE")
    model = Encoder()
    return [score(model, item) for item in rows]


def question(item):
    return f"<Instruct>: {TASK}\n<Query>: {item['text']}\n<Document>: {item['part']}"


def rank(rows, root):
    # All three inputs below have been verified locally, including the tokenizer.
    head, tail = assets(root)
    os.environ.update(HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1", HF_HUB_DISABLE_TELEMETRY="1")
    import torch
    from tokenizers import Tokenizer
    from transformers import GenerationConfig, Qwen3Config, Qwen3ForCausalLM
    torch.set_num_threads(3)
    torch.set_num_interop_threads(1)
    config = Qwen3Config.from_dict(json.loads((root / "config.json").read_text(encoding="utf-8")))
    tok = Tokenizer.from_file(str(root / "tokenizer.json"))
    tok.no_padding()
    tok.no_truncation()

    def ids(s):
        return tok.encode(s, add_special_tokens=False).ids

    left, right = ids(head), ids(tail)
    yes, no = ids("yes"), ids("no")
    if len(yes) != 1 or len(no) != 1 or yes == no:
        raise ValueError("labels")
    with torch.inference_mode():
        model = Qwen3ForCausalLM.from_pretrained(str(root / "model.safetensors"), config=config,
                  local_files_only=True, use_safetensors=True, dtype=torch.float32,
                  generation_config=GenerationConfig.from_model_config(config),
                  attn_implementation="eager").eval()
        results = []
        for i, row in enumerate(rows):
            then = perf_counter_ns()
            seq = left + ids(question(row)) + right
            if not 1 < len(seq) <= 384:
                raise ValueError("token count")
            x = torch.tensor([seq], dtype=torch.long)
            out = model(input_ids=x, attention_mask=torch.ones_like(x), logits_to_keep=1, use_cache=False)
            z = out.logits[0, -1, yes + no].tolist()
            if len(z) != 2 or not all(map(math.isfinite, z)):
                raise ValueError("nonfinite logits")
            results.append(dict(logits=z, us=elapsed(then), tokens=len(seq)))
            if (i+1) % 24 == 0:
                print("ranked", i+1, "/", len(rows), flush=True)
        return results


def main(mode, root, output):
    if output.exists() or output.is_symlink() or output.suffix != ".jsonl" or not output.parent.is_dir():
        raise ValueError("choose a new .jsonl")
    os.environ.update(OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="3", MKL_NUM_THREADS="3",
                      TOKENIZERS_PARALLELISM="false")
    rows = source(mode)
    secondary = semantic(rows)
    gc.collect()
    scores = rank(rows, root)
    if len(secondary) != len(scores) or len(rows) != len(scores):
        raise ValueError("length mismatch")
    report = [dict(version=1, model=PIN["model.safetensors"], bge=BGE, instruction=digest(TASK))]
    for ref, a, b in zip(rows, secondary, scores):
        if a["id"] != ref["id"]:
            raise ValueError("pair mismatch")
        report.append(dict(id=ref["id"], cos=a["score"], bgeUs=a["us"], **b))
    with output.open("x", encoding="utf-8", newline="\n") as f:
        for item in report:
            f.write(json.dumps(item, allow_nan=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("mode", choices=["dev", "fresh"])
    parser.add_argument("root", type=Path)
    parser.add_argument("output", type=Path)
    main(**vars(parser.parse_args()))
