"""OB-AI-027. A local Chinese paired-input classifier for individual danmaku.

The encoder sees only (scene, utterance) via the BERT pair interface. Groups and
target labels are used by the loss or fold splitter, never the forward method.
No third-party model code, online services, checkpoints or external datasets.
"""
import argparse
from collections import defaultdict
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import random
import subprocess
from time import perf_counter_ns

# Limit resources to this process. All model loading is from checked local bytes.
os.environ.update(HF_HUB_OFFLINE="1", TOKENIZERS_PARALLELISM="false",
                  OMP_NUM_THREADS="2", MKL_NUM_THREADS="2")
import torch
from torch import nn
from torch.nn import functional as F

# BAAI/bge-small-zh-v1.5 @ 7999e1d3359715c523056ef9478215996d62a620
ASSETS = {
    "config.json": "3853a7979202c348751b753e36f579c41d8da7d36af617d3d907e1fc9b441f2a",
    "tokenizer.json": "48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26",
    "model.safetensors": "354763b9b1357bc9c44f62c6be2276321081ed2567773608c0d0785b61d5a026",
}
TRAIN = "b9e83c1781b0301d1e5377aabcd00983110cc08feed28f5a6a3530c79a81e6d8"
LABELS = ["allow", "block", "defer"]
SEED = 20261226
BATCH = 12
EPOCHS = 4


def validate(data, split):
    if (type(data.get("version")) is not int or data["version"] != 1 or
            data["labels"] != LABELS or split not in ("dev", "test")):
        raise ValueError("unsupported manifest")
    train, evaluation = data["training"], data["evaluation"]
    raw = json.dumps(train, ensure_ascii=False, separators=(",", ":")).encode()
    if sha256(raw).hexdigest() != TRAIN:
        raise ValueError("development split changed")
    if not isinstance(evaluation, list) or bool(evaluation) != (split == "test"):
        raise ValueError("incorrect split")
    seen = {row["id"] for row in train}
    for r in evaluation:
        if set(r) != {"text", "work", "near", "id"} or r["id"] in seen:
            raise ValueError("duplicate or unexpected fields")
        seen.add(r["id"])
    return train, evaluation


def manifest(split):
    proc = subprocess.run(
        ["node", str(Path(__file__).with_name("arena.cjs")), "manifest", split],
        capture_output=True, check=True, encoding="utf8", timeout=60)
    return validate(json.loads(proc.stdout), split)


def assets(directory):
    result = {}
    for name, digest in ASSETS.items():
        data = (directory / name).read_bytes()
        if sha256(data).hexdigest() != digest:
            raise ValueError("wrong model asset " + name)
        result[name] = data
    return result


def load_weights(data):
    from safetensors.torch import load
    from tokenizers import Tokenizer
    from transformers import BertConfig, BertModel
    tokenizer = Tokenizer.from_buffer(data["tokenizer.json"])
    tokenizer.no_truncation()
    tokenizer.no_padding()
    weights = load(data["model.safetensors"])
    # Non-trainable buffer in older checkpoints. Verify its exact semantics.
    if not torch.equal(weights.pop("embeddings.position_ids"), torch.arange(512)[None, :]):
        raise ValueError("wrong position ids")
    config = BertConfig.from_dict(json.loads(data["config.json"]))
    config._attn_implementation = "eager"
    return tokenizer, weights, config, BertModel


def input_pair(row):
    scene = "作品：" + row["work"] if row["work"] else ""
    if row["near"]:
        scene += " 邻近弹幕：" + " ｜ ".join(row["near"])
    return scene or "无背景", row["text"]


def encode(tokenizer, row):
    encoded = tokenizer.encode(*input_pair(row))
    if len(encoded.ids) > 512:
        raise ValueError("untruncated input too long")
    if not any(encoded.type_ids):
        raise ValueError("expected paired token types")
    return encoded


def batch_tensors(records):
    width = max(len(record.ids) for record in records)
    ids = torch.zeros((len(records), width), dtype=torch.long)
    types = torch.zeros_like(ids)
    mask = torch.zeros_like(ids)
    for i, rec in enumerate(records):
        n = len(rec.ids)
        ids[i, :n] = torch.tensor(rec.ids)
        types[i, :n] = torch.tensor(rec.type_ids)
        mask[i, :n] = 1
    return dict(input_ids=ids, token_type_ids=types, attention_mask=mask)


def batches(rows, epoch):
    # Keep entire families together, without pairing across families.
    grouped = defaultdict(list)
    for i, row in enumerate(rows):
        grouped[row["group"]].append(i)
    families = list(grouped.values())
    random.Random(SEED + epoch).shuffle(families)
    batch = []
    for family in families:
        if len(family) > BATCH:
            raise ValueError("family too large")
        if len(batch) + len(family) > BATCH:
            yield batch
            batch = []
        batch.extend(family)
    if batch:
        yield batch


def comparable(a, b):
    if a["group"] != b["group"] or a["gold"] == b["gold"]:
        return False
    same_line = a["text"] == b["text"]
    same_context = a["work"] and a["work"] == b["work"] and a["near"] == b["near"]
    return bool(same_line or same_context)


def separation(logits, rows):
    # A changed meaning should increase the logit difference for the correct
    # interpretation relative to its paired alternative, including uncertainty.
    margins = []
    for i, a in enumerate(rows):
        for j, b in enumerate(rows[:i]):
            if comparable(a, b):
                left, right = LABELS.index(a["gold"]), LABELS.index(b["gold"])
                delta = logits[i] - logits[j]
                margins.append(delta[left] - delta[right])
    return F.softplus(-torch.stack(margins)).mean() if margins else logits.new_zeros(())


class Joint(nn.Module):
    def __init__(self, weights, config, constructor):
        super().__init__()
        self.encoder = constructor(config)
        self.encoder.load_state_dict(weights, strict=True)
        self.encoder.embeddings.requires_grad_(False)
        self.encoder.encoder.layer[0].requires_grad_(False)
        self.encoder.pooler.requires_grad_(False)
        self.head = nn.Sequential(nn.Dropout(.1), nn.Linear(config.hidden_size, 3))

    def forward(self, token_batch):
        outputs = self.encoder(**token_batch)
        return self.head(outputs.last_hidden_state[:, 0])


def setup(base, rows):
    torch.manual_seed(SEED)
    tokenizer, *params = base
    model = Joint(*params)
    opt = torch.optim.AdamW([
        dict(params=[p for p in model.encoder.parameters() if p.requires_grad], lr=3e-5),
        dict(params=model.head.parameters(), lr=6e-4),
    ], weight_decay=.01, foreach=False)
    records = [encode(tokenizer, r) for r in rows]
    gold = torch.tensor([LABELS.index(r["gold"]) for r in rows])
    class_weights = torch.bincount(gold, minlength=3).float().rsqrt()
    if not torch.isfinite(class_weights).all():
        raise ValueError("missing class in training")
    return model, opt, records, gold, class_weights


def train_epoch(state, rows, epoch, paired):
    model, opt, records, gold, weights = state
    model.train()
    for indices in batches(rows, epoch):
        opt.zero_grad(set_to_none=True)
        logits = model(batch_tensors([records[i] for i in indices]))
        loss = F.cross_entropy(logits, gold[indices], weight=weights)
        if paired:
            loss = loss + .5 * separation(logits, [rows[i] for i in indices])
        loss.backward()
        nn.utils.clip_grad_norm_(model.parameters(), 1., error_if_nonfinite=True)
        opt.step()


@torch.inference_mode()
def predict(model, tokenizer, rows):
    model.eval()
    output = []
    for row in rows:
        start = perf_counter_ns()
        score = model(batch_tensors([encode(tokenizer, row)]))[0].tolist()
        us = (perf_counter_ns() - start) // 1000
        if not all(math.isfinite(x) for x in score):
            raise ValueError("nonfinite score")
        output.append(dict(id=row["id"], score=score, us=us))
    return output


def fold(train, evaluation, k):
    if k is None:
        return train, evaluation
    fitting = [r for r in train if r["fold"] != k]
    held = [r for r in train if r["fold"] == k]
    if not held or {r["group"] for r in fitting} & {r["group"] for r in held}:
        raise ValueError("bad held-out groups")
    return fitting, held


def selected_epoch(mode):
    proc = subprocess.run(
        ["node", str(Path(__file__).with_name("dm_score.cjs")), "epoch", mode],
        capture_output=True, check=True, encoding="utf8", timeout=60)
    epoch = json.loads(proc.stdout)
    if type(epoch) is not int or epoch not in range(1, EPOCHS + 1):
        raise ValueError("invalid development-selected epoch")
    return epoch


def run(directory, split, mode, output):
    if output.exists() or not output.name.endswith(".json"):
        raise ValueError("choose a new .json")
    epoch = selected_epoch(mode) if split == "test" else None
    train, evaluation = manifest(split)
    base = load_weights(assets(directory))
    results = {}
    for k in (range(5) if split == "dev" else (None,)):
        fitting, held = fold(train, evaluation, k)
        start = perf_counter_ns()
        state = setup(base, fitting)
        elapsed = perf_counter_ns() - start
        for i in range(1, (epoch or EPOCHS) + 1):
            start = perf_counter_ns()
            train_epoch(state, fitting, i, mode == "paired")
            elapsed += perf_counter_ns() - start
            if i != epoch and split == "test":
                continue
            record = results.setdefault(i, dict(version=1, model=mode, split=split,
                                                fitMs=0, predictions=[]))
            record["fitMs"] += elapsed // 1_000_000
            record["predictions"].extend(predict(state[0], base[0], held))
            print(mode, "fold", k, "epoch", i, "train ms", elapsed // 1_000_000, flush=True)
        del state
    obj = results if split == "dev" else dict(results[epoch], epoch=epoch)
    with output.open("x", encoding="utf-8", newline="\n") as file:
        file.write(json.dumps(obj, allow_nan=False, separators=(",", ":")) + "\n")


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("directory", type=Path)
    p.add_argument("split", choices=("dev", "test"))
    p.add_argument("mode", choices=("plain", "paired"))
    p.add_argument("output", type=Path)
    args = p.parse_args()
    torch.set_num_threads(2)
    torch.set_num_interop_threads(1)
    torch.use_deterministic_algorithms(True)
    run(**vars(args))
