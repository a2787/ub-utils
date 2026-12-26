"""OB-AI-039. In-memory protocol tests with artificial identifiers only."""
from hashlib import sha256
from itertools import combinations, count
import json
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, mock_open, patch
import weakref

import numpy as np

import echo_record as record


def pair(left, right):
    body = f'[{json.dumps(left, ensure_ascii=False)},{json.dumps(right, ensure_ascii=False)}]'
    return dict(id=sha256(body.encode()).hexdigest(), left=left, right=right)


# Artificial tokens, no study items or real manifest.
ROWS = sorted((pair(a, b) for i in range(36)
               for a, b in combinations([f'甲"\\{i}😀{j}' for j in range(6)], 2)),
              key=lambda r: r["id"])


class RecorderTest(unittest.TestCase):
    def setUp(self):
        self.directory = Mock()
        self.output = Mock(suffix=".jsonl")
        self.output.exists.return_value = self.output.is_symlink.return_value = False
        self.output.open = mock_open()
        self.node = Mock(return_value=SimpleNamespace(stdout=json.dumps(ROWS)))
        self.bge = Mock(MODEL="a" * 64)
        self.nli = Mock(PIN={"model_quantized.onnx": "b" * 64})
        for p in (patch.object(record.subprocess, "run", self.node),
                  patch.dict(sys.modules, encoder=self.bge, dm_nli=self.nli)):
            p.start()
            self.addCleanup(p.stop)

    def test_record(self):
        calls, directions = [], []
        vectors = np.eye(2, 512)

        class FakeBGE:
            def single(self, text):
                calls.append(text)
                return vectors[int(text[-1]) % 2]

        engine = FakeBGE()
        ref = weakref.ref(engine)
        self.bge.Encoder = [engine].pop
        del engine

        def encode(a, b):
            directions.append((a, b))
            return SimpleNamespace(ids=[int(a[-1]), int(b[-1])])

        def run(names, feed):
            self.assertEqual(names, ["logits"])
            self.assertEqual(set(feed), {"input_ids", "attention_mask"})
            for array in feed.values():
                self.assertEqual((array.shape, array.dtype), ((1, 2), np.int64))
            self.assertEqual(feed["attention_mask"].tolist(), [[1, 1]])
            x, y = feed["input_ids"][0]
            return [np.array([[x, -2.5, y]], dtype=np.float32)]

        def load(directory):
            self.assertIs(directory, self.directory)
            self.assertIsNone(ref())
            self.assertEqual(calls, [r[k] for r in ROWS for k in ("left", "right")])
            return SimpleNamespace(encode=encode), SimpleNamespace(run=run)

        self.nli.load_encoder.side_effect = load
        ticks = count(0, 3000)
        with patch.object(record, "perf_counter_ns", lambda: next(ticks)):
            record.main(self.directory, self.output)
        self.node.assert_called_once_with(
            ["node", str(Path(record.__file__).with_name("echo_data.cjs")), "manifest"],
            capture_output=True, encoding="utf-8", check=True, timeout=45)
        self.nli.load_encoder.assert_called_once_with(self.directory)
        self.output.open.assert_called_once_with("x", encoding="utf-8", newline="\n")
        write = self.output.open().write
        write.assert_called_once()
        raw, = write.call_args.args
        self.assertNotIn("\r", raw)
        self.assertNotIn(" ", raw)
        self.assertTrue(raw.endswith("\n"))
        header, *lines = map(json.loads, raw.splitlines())
        self.assertEqual(header, dict(version=1, semantic="a" * 64, nli="b" * 64))
        self.assertEqual((len(lines), len(directions)), (540, 1080))
        for i, (row, line) in enumerate(zip(ROWS, lines)):
            a, b = row["left"], row["right"]
            self.assertEqual(directions[2*i:2*i+2], [(a, b), (b, a)])
            x, y = int(a[-1]), int(b[-1])
            self.assertEqual(line, dict(id=row["id"], cos=float(x % 2 == y % 2),
                                        fwd=[x, -2.5, y], rev=[y, -2.5, x], us=[3, 3, 3]))

    def test_manifest_rejected_before_loading(self):
        first, second, *rest = ROWS
        for bad in (None, ROWS[:-1], ROWS + [first], [second, first, *rest],
                    [first, first, *rest], [None, second, *rest],
                    [dict(first, extra=1), second, *rest],
                    [dict(first, left=first["right"], right=first["left"]), second, *rest],
                    [dict(first, id=first["id"].upper()), second, *rest]):
            self.node.return_value.stdout = json.dumps(bad)
            with self.assertRaises(ValueError):
                record.main(self.directory, self.output)
        self.node.return_value.stdout = json.dumps(ROWS).replace('{"id":', '{"id":0,"id":', 1)
        with self.assertRaises(ValueError):
            record.main(self.directory, self.output)
        self.bge.Encoder.assert_not_called()
        self.nli.load_encoder.assert_not_called()
        self.output.open.assert_not_called()

    def test_text(self):
        for s in ("😀" * 14, "甲" * 28, "甲 乙"):
            self.assertTrue(record.valid_text(s))
        for s in (None, 1, "", " ", " 甲", "甲\u3000", "\ufeff甲", "甲\n乙", "甲\r乙",
                  "甲\x00乙", "甲\x7f乙", "甲\x85乙", "甲\u2028乙", "甲\u2029乙",
                  "\ud800", "甲\u200b乙", "甲\u202e乙", "😀" * 14 + "甲", "甲" * 29):
            self.assertFalse(record.valid_text(s))

    def test_preflight(self):
        for obj, key, bad in ((self.output, "suffix", ".json"),
                              (self.output.exists, "return_value", True),
                              (self.output.is_symlink, "return_value", True),
                              (self.output.parent.is_dir, "return_value", False),
                              (self.directory.is_dir, "return_value", False)):
            with patch.object(obj, key, bad), self.assertRaises((ValueError, FileExistsError)):
                record.main(self.directory, self.output)
        self.node.assert_not_called()
        self.output.open.assert_not_called()

    def test_token_limit(self):
        tok, session = Mock(), Mock()
        session.run.return_value = [np.zeros((1, 3))]
        for n in (0, 513):
            tok.encode.return_value.ids = [1] * n
            with self.assertRaises(ValueError):
                record.infer((tok, session), "a", "b")
        session.run.assert_not_called()
        tok.encode.return_value.ids = [1] * 512
        with patch.object(record, "perf_counter_ns", return_value=0):
            self.assertEqual(record.infer((tok, session), "a", "b"), ([0., 0., 0.], 1))

    def test_invalid_vectors(self):
        for v in (np.ones(511), np.zeros(512), np.full(512, np.nan), np.full(512, np.inf)):
            self.bge.Encoder.return_value.single.return_value = v
            with self.assertRaises(ValueError):
                record.main(self.directory, self.output)
        self.nli.load_encoder.assert_not_called()
        self.output.open.assert_not_called()

    def test_invalid_logits_no_partial_output(self):
        tok, session = Mock(), Mock()
        tok.encode.return_value.ids = [1]
        self.nli.load_encoder.return_value = (tok, session)
        with patch.object(record, "semantic", return_value=(0., 1)):
            for bad in (np.zeros(3), np.zeros((2, 3)), np.zeros((1, 4)),
                        np.array([[0., np.nan, 1.]]), np.array([[0., 1., -np.inf]])):
                session.run.side_effect = [[np.zeros((1, 3))], [bad]]
                with self.assertRaises(ValueError):
                    record.main(self.directory, self.output)
        self.output.open.assert_not_called()

    def test_late_collision(self):
        self.output.open.side_effect = FileExistsError
        with patch.object(record, "semantic", return_value=(0., 1)), \
                patch.object(record, "infer", return_value=([0., 0., 0.], 1)), \
                self.assertRaises(FileExistsError):
            record.main(self.directory, self.output)
        self.output.open.assert_called_once_with("x", encoding="utf-8", newline="\n")


if __name__ == "__main__":
    unittest.main()
