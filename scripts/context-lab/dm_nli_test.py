"""OB-AI-027 structure regression. All inputs and logits are synthetic."""

import json
from pathlib import Path
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import numpy as np

import dm_nli as nli


def synthetic(i):
    return dict(id=f"{i:064x}", text="…" if i == 0 else "甲" * i,
                work="练习" if i else "", near=["丙", "丁"] if i else [])


class NliTest(unittest.TestCase):
    def setUp(self):
        self.train = [dict(synthetic(i), gold=nli.LABELS[i % 3],
                           group=str(i // 2), fold=i // 2) for i in range(10)]
        self.data = dict(version=1, labels=nli.LABELS, training=self.train, evaluation=[])
        self.node = self.enterContext(patch.object(nli.subprocess, "run"))
        self.node.side_effect = lambda *a, **kw: SimpleNamespace(
            stdout=json.dumps(self.data, ensure_ascii=False))
        self.tokenizer = Mock()
        self.tokenizer.encode.side_effect = lambda p, h: SimpleNamespace(
            ids=[1, p.count("甲"), 2] + [3] * (len(h) % 3))
        self.session = Mock()
        self.session.run.side_effect = lambda names, inputs: [
            np.column_stack((inputs["input_ids"][:, 1], np.ones(8), np.full(8, 3)))]
        self.encoder = self.tokenizer, self.session

    def simulate(self, split):
        with patch.object(nli, "load_encoder", return_value=self.encoder), \
                patch.object(Path, "exists", return_value=False), \
                patch.object(nli, "write_new") as write:
            nli.run(Path("fixture"), split, Path("unused"))
        self.node.assert_called_with(
            ["node", str(Path(nli.__file__).with_name("arena.cjs")), "manifest", split],
            capture_output=True, encoding="utf-8", check=True)
        result = write.call_args.args[1]
        self.assertEqual(set(result), {"version", "model", "split", "fitMs", "predictions"})
        self.assertEqual((result["version"], result["model"], result["split"]), (1, "nli", split))
        self.assertIs(type(result["fitMs"]), int)
        self.assertGreaterEqual(result["fitMs"], 0)
        for record in result["predictions"]:
            self.assertEqual(set(record), {"id", "score", "us"})
            self.assertIs(type(record["us"]), int)
            self.assertGreaterEqual(record["us"], 0)
            self.assertEqual(len(record["score"]), 3)
            self.assertTrue(np.isfinite(record["score"]).all())
        return result["predictions"]

    def test_one_row_one_batch_and_no_metadata(self):
        row = self.train[4]
        vector = nli.features(self.encoder, row)
        np.testing.assert_array_equal(vector, [3, 2] * 8)
        self.session.run.assert_called_once()
        names, inputs = self.session.run.call_args.args
        self.assertEqual(names, ["logits"])
        self.assertEqual(set(inputs), {"input_ids", "attention_mask"})
        ids = inputs["input_ids"]
        self.assertEqual(ids.shape[0], 8)
        self.assertEqual(ids.dtype, np.int64)
        np.testing.assert_array_equal(inputs["attention_mask"], ids != 0)
        self.assertEqual(nli.premise(row), nli.premise(synthetic(4)))
        self.assertIn("未确认有对话关系", nli.premise(row))
        self.assertEqual(nli.premise(self.train[0]), "当前弹幕：…")

    def test_token_limit_and_bad_logits(self):
        self.tokenizer.encode.side_effect = None
        self.tokenizer.encode.return_value.ids = [1] * 513
        with self.assertRaisesRegex(ValueError, "512"):
            nli.features(self.encoder, synthetic(0))
        self.session.run.assert_not_called()
        self.tokenizer.encode.return_value.ids = [1] * 512
        nli.features(self.encoder, synthetic(0))
        self.session.run.side_effect = None
        self.session.run.return_value = [np.full((8, 3), np.nan)]
        with self.assertRaisesRegex(ValueError, "logits"):
            nli.features(self.encoder, synthetic(0))

    def test_fold_isolation_and_ridge(self):
        dev = self.simulate("dev")
        self.assertEqual([p["id"] for p in dev], [r["id"] for r in self.train])
        self.assertEqual(self.session.run.call_count, 10)
        # Independent scalar solution: eight identical nonconstant columns.
        x = np.arange(2., 10.)
        y = np.eye(3)[np.arange(2, 10) % 3]
        z = (x - x.mean()) / x.std()
        slope = (z @ y) / (8 + 10 / 8)
        expected = y.mean(axis=0) - x.mean() / x.std() * slope
        np.testing.assert_allclose(dev[0]["score"], expected)
        self.train[1].update(text="甲" * 100, gold="defer")
        np.testing.assert_array_equal(self.simulate("dev")[0]["score"], dev[0]["score"])

    def test_synthetic_evaluation_only(self):
        self.data["evaluation"] = [synthetic(11), synthetic(12)]
        with patch.object(nli, "fit", wraps=nli.fit) as fit:
            predictions = self.simulate("test")
        fit.assert_called_once()
        self.assertEqual(fit.call_args.args[0].shape, (10, 16))
        self.assertEqual([p["id"] for p in predictions],
                         [r["id"] for r in self.data["evaluation"]])
        self.assertEqual(self.session.run.call_count, 12)
        self.data["evaluation"] *= 2
        with self.assertRaisesRegex(ValueError, "duplicate"):
            nli.manifest("test")

    def test_group_cannot_cross_folds(self):
        self.train[1]["fold"] = 1
        with self.assertRaisesRegex(ValueError, "group"):
            nli.manifest("dev")

    def test_cache_is_bound_to_training_recipe_and_content(self):
        cache = Mock()
        cache.exists.return_value = False
        with patch.object(nli, "write_new") as write:
            first, _ = nli.training_features(self.encoder, self.train, cache)
        obj = write.call_args.args[1]
        cache.exists.return_value = True
        cache.read_text.side_effect = lambda **kw: json.dumps(obj)
        second, _ = nli.training_features(None, self.train, cache)
        np.testing.assert_array_equal(first, second)
        with patch.object(nli, "HYPOTHESES", nli.HYPOTHESES[::-1]), self.assertRaises(ValueError):
            nli.training_features(None, self.train, cache)
        with self.assertRaises(ValueError):
            nli.training_features(None, self.train[::-1], cache)
        obj["features"][0][0] += 1
        with self.assertRaises(ValueError):
            nli.training_features(None, self.train, cache)

    def test_untrusted_assets_and_exclusive_write(self):
        with patch.object(Path, "read_bytes", return_value=b"synthetic"), \
                self.assertRaisesRegex(ValueError, "SHA-256"):
            nli.load_encoder(Path("fixture"))
        path = Mock()
        path.open.side_effect = FileExistsError
        with self.assertRaises(FileExistsError):
            nli.write_new(path, {})
        path.open.assert_called_once_with("x", encoding="utf-8")


if __name__ == "__main__":
    unittest.main()
