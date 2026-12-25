"""OB-AI-022. Pinned, local-only sentence encoder. No calls to a model hub."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

HERE = Path(__file__).resolve().parent
MODEL = "69a0b846f4f116b5e6aabf9546ea6754d02264f3211a13a1bd69b31b8040749a"
TOKENS = "48cea5d44424912a6fd1ea647bf4fe50b55ab8b1e5879c3275f80e339e8fae26"
POOL = {
    "contrast": "3f95c11dbc2875ceb2b7c56dc0b9b8e5075f9c54308a27f7de43237174f9610d",
    "attribution": "6827fd580346cc189f4cca87e340f3ffa982d1293aee9183a834aeffa1450ef7",
    "frame": "5a06b4ef7ae4987dc373d3fb7b0728e0638579e3703f1bd0eed2d27400419fd7",
}
LABELS = ("allow", "block", "defer")
KINDS = {"comment": "评论", "danmaku": "弹幕", "post": "帖子"}


def sha(data):
    return hashlib.sha256(data).hexdigest()


def checked(path, digest, *, source=False):
    data = path.read_bytes()
    if source:
        data = data.replace(b"\r\n", b"\n")
    if sha(data) != digest:
        raise ValueError(f"摘要不符 {path.name}")
    return data


def rows(files=POOL):
    """Keep model inputs separate from ids, explanations and targets."""
    out = []
    for name, digest in files.items():
        data = checked(HERE / f"{name}.zh.jsonl", digest, source=True)
        for line in data.splitlines():
            g = json.loads(line)
            for v in g["variants"]:
                item = {"kind": g["kind"], "text": g["text"], "work": v["work"],
                        "parent": v["parent"], "near": v["near"]}
                out.append((g["id"], g["id"] + "-" + v["id"], item, LABELS.index(v["expected"])))
    return out


def folds(data):
    groups = sorted({r[0] for r in data}, key=lambda k: sha(("OB22:" + k).encode()))
    mapping = {g: i % 5 for i, g in enumerate(groups)}
    return np.array([mapping[r[0]] for r in data])


def parts(item):
    if not isinstance(item, dict) or set(item) - {"kind", "text", "work", "parent", "near"}:
        raise ValueError("只接受 kind、text、work、parent、near")
    kind = item.get("kind")
    text, work, parent, near = (item.get("text"), item.get("work", ""),
                                item.get("parent", ""), item.get("near", []))
    if not (isinstance(kind, str) and kind in KINDS and isinstance(near, list)
            and len(near) <= 2 and all(isinstance(x, str) and len(x) <= 320
                                      for x in [text, work, parent, *near])
            and text.strip() and all(x.strip() for x in near)
            and (not parent or kind == "comment") and (not near or kind == "danmaku")):
        raise ValueError("类型、字段、长度或关系无效")
    # near is intentionally excluded. Other people speaking nearby are not a reply.
    context = ("主题：" + work if work else "") + ("\n上文：" + parent if parent else "")
    return {"t": text, "w": work, "p": parent, "c": context, "r": parent or work,
            "j": context + "\n" + KINDS[kind] + "：" + text,
            "u": (parent or work) + "\n" + text}


class Encoder:
    def __init__(self):
        root = Path(os.environ.get("OB_BGE_DIR", ""))
        if not root.is_absolute():
            raise ValueError("请用 OB_BGE_DIR 指定本机已核对的模型绝对目录")
        self.tok = Tokenizer.from_str(checked(root / "tokenizer.json", TOKENS).decode("utf-8"))
        self.tok.no_truncation()
        self.tok.no_padding()
        options = ort.SessionOptions()
        options.inter_op_num_threads = 1
        options.intra_op_num_threads = 2
        options.add_session_config_entry("session.intra_op.allow_spinning", "0")
        self.ort = ort.InferenceSession(checked(root / "model.onnx", MODEL), sess_options=options,
                                        providers=["CPUExecutionProvider"])
        self.count = 0
        self.tokens = 0

    def single(self, s):
        ids = self.tok.encode(s).ids
        if len(ids) > 512:
            raise ValueError("超出编码长度，请缩短正文或上文")
        tokens = np.asarray([ids], dtype=np.int64)
        feed = {"input_ids": tokens, "attention_mask": np.ones_like(tokens),
                "token_type_ids": np.zeros_like(tokens)}
        x = self.ort.run(["last_hidden_state"], feed)[0][0, 0].astype(np.float64)
        self.count += 1
        self.tokens += len(ids)
        if x.shape != (512,) or not np.isfinite(x).all() or not np.linalg.norm(x):
            raise ValueError("编码器输出无效")
        return x / np.linalg.norm(x)

    def embed(self, items, keys):
        # A per-invocation cache only, never persisted or shared between queries.
        cache = {}
        out = {k: [] for k in keys}
        for item in items:
            strings = parts(item)
            for k in keys:
                s = strings[k]
                if s not in cache:
                    cache[s] = self.single(s) if s else np.zeros(512)
                out[k].append(cache[s])
        return {k: np.stack(v) for k, v in out.items()}
