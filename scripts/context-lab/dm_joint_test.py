"""OB-AI-027. Synthetic inputs only. No model files are required."""
from copy import deepcopy
import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import patch

import dm_joint as dm
import torch


def sample(**changes):
    row = dict(group="x", text="合成甲", work="背景一", near=["之前的另一人"],
               id="not-a-feature", gold="allow", fold=0)
    row.update(changes)
    return row


class LossTests(unittest.TestCase):
    def test_change_only_one_axis(self):
        a = sample()
        self.assertTrue(dm.comparable(a, sample(work="背景二", gold="block")))
        self.assertTrue(dm.comparable(a, sample(text="合成乙", gold="defer")))
        self.assertFalse(dm.comparable(a, sample(work="背景二", text="乙", gold="block")))
        self.assertFalse(dm.comparable(a, sample(near=[], text="乙", gold="block")))
        self.assertFalse(dm.comparable(a, sample(work="背景二", gold="allow")))
        self.assertFalse(dm.comparable(a, sample(group="y", gold="block")))

    def test_gradients_reward_the_right_direction(self):
        rows = [sample(), sample(text="拒绝后仍故意打扰", gold="block")]
        scores = torch.zeros((2, 3), requires_grad=True)
        loss = dm.separation(scores, rows)
        self.assertAlmostEqual(loss.item(), dm.math.log(2))
        loss.backward()
        self.assertEqual(scores.grad.tolist(), [[-.5, .5, 0.], [.5, -.5, 0.]])
        self.assertGreater(loss.item(), dm.separation(-scores.grad, rows).item())
        self.assertEqual(0., dm.separation(scores, [rows[0], rows[0]]).item())

    def test_groups_intact_no_duplicates_or_missing(self):
        rows = [sample(group=str(i // 4), fold=(i // 4) % 5) for i in range(63)]
        batches = list(dm.batches(rows, 1))
        self.assertEqual(batches, list(dm.batches(rows, 1)))
        self.assertNotEqual(batches, list(dm.batches(rows, 2)))
        self.assertEqual(sorted(i for b in batches for i in b), list(range(len(rows))))
        for group in set(r["group"] for r in rows):
            self.assertEqual(1, sum(any(rows[i]["group"] == group for i in b) for b in batches))
        train, held = dm.fold(rows, [], 2)
        self.assertTrue(all(r["fold"] == 2 for r in held))
        self.assertEqual(len(held) + len(train), len(rows))
        with self.assertRaises(ValueError):
            dm.fold(rows + [sample(group="0", fold=2)], [], 2)

    def test_epoch_only_from_pinned_development_record(self):
        with patch.object(dm.subprocess, "run") as node:
            node.return_value = SimpleNamespace(stdout="3")
            self.assertEqual(dm.selected_epoch("paired"), 3)
            self.assertEqual(node.call_args.args[0][-2:], ["epoch", "paired"])
            for raw in ("true", "0", "3.0", "5", "null"):
                node.return_value = SimpleNamespace(stdout=raw)
                with self.assertRaises(ValueError):
                    dm.selected_epoch("plain")

    def test_model_sees_only_text(self):
        row = sample()
        self.assertEqual(dm.input_pair(row), dm.input_pair(sample(
            group="hidden", fold=2, id="changed", gold="block")))
        self.assertEqual(dm.input_pair(sample(work="", near=[])), ("无背景", row["text"]))
        self.assertNotIn("not-a-feature", " ".join(dm.input_pair(row)))

    def test_no_truncation_or_padding_leak(self):
        def fake(length, side=1):
            rec = SimpleNamespace(ids=[3] * length, type_ids=[0] + [side] * (length - 1))
            return SimpleNamespace(encode=lambda *args: rec)
        records = [dm.encode(fake(n), sample()) for n in (2, 512)]
        out = dm.batch_tensors(records)
        self.assertEqual(514, out["attention_mask"].sum().item())
        self.assertEqual(0, out["input_ids"][0, 2:].sum().item())
        self.assertEqual([0, 1, 0], out["token_type_ids"][0, :3].tolist())
        for n, side in [(513, 1), (4, 0)]:
            with self.assertRaises(ValueError):
                dm.encode(fake(n, side), sample())

    def test_split_and_weight_pins(self):
        dev = [sample()]
        row = dict(id="new", text="测试", work="作品", near=[])
        data = dict(version=1, labels=dm.LABELS, training=dev, evaluation=[row])
        raw = json.dumps(dev, ensure_ascii=False, separators=(",", ":")).encode()
        with patch.object(dm, "TRAIN", dm.sha256(raw).hexdigest()):
            self.assertEqual(dm.validate(data, "test"), (dev, [row]))
            for key, bad in [("training", [sample(gold="defer")]),
                             ("evaluation", [row, row]), ("evaluation", []),
                             ("evaluation", [dict(row, gold="block")])]:
                obj = deepcopy(data)
                obj[key] = bad
                with self.assertRaises(ValueError):
                    dm.validate(obj, "test")
            with self.assertRaises(ValueError):
                dm.validate(data, "dev")
        with patch.object(Path, "read_bytes", return_value=b"wrong"):
            with self.assertRaises(ValueError):
                dm.assets(Path("unused"))


if __name__ == "__main__":
    unittest.main()
