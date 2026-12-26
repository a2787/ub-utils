"""Artificial model-free tests for the OB-AI-041 local entry."""
import copy
import json
import unittest
from pathlib import Path
from unittest.mock import patch

import event_rank as lab


def pair(index):
    label = f"合成{index}"
    text = f"虚构的第{index}段，不含真实用户发言。"
    key = lab.digest(json.dumps([label, text], ensure_ascii=False, separators=(",", ":")))
    return dict(text=label, part=text, id=key)


class Tests(unittest.TestCase):
    def test_rows(self):
        good = sorted(map(pair, range(3)), key=lambda x: x["id"])
        self.assertEqual(lab.validate(good, 3), good)
        for change in ({"id": "bad"}, {"gold": "R"}, {"ref": 1}, {"text": " "}, {"text": "句\n子"},
                       {"part": "\u0001文字"}, {"text": "⛅" * 41}, {"part": "<script>"}, {"id": None}):
            bad = copy.deepcopy(good)
            bad[0].update(change)
            with self.assertRaises(ValueError):
                lab.validate(bad, 3)
        for rows in [good[::-1], good + good[0:1], [good[0], good[0], good[1]], {}, None]:
            with self.assertRaises(ValueError):
                lab.validate(rows, 3)

    def test_model_input(self):
        row = pair(7)
        self.assertEqual(lab.question(row), lab.question({**row, "id": "odd", "label": "U"}))
        for k in ["part", "text"]:
            self.assertIn(row[k], lab.question(row))
        self.assertNotIn(row["id"], lab.question(row))
        self.assertNotIn("odd", lab.question(row))
        self.assertNotIn("U", lab.question(row).split("<Document>:")[-1])

    def test_pin_and_non_executable_template(self):
        # Constants and a real file never belong to this fixture. All paths are synthetic.
        from io import BytesIO

        class File:
            def __init__(self, content):
                self.content = content

            def open(self, mode):
                return BytesIO(self.content.encode())

            def read_text(self, **kwargs):
                return self.content

        class Root:
            def __init__(self, value):
                self.file = File(value)

            def __truediv__(self, name):
                return self.file

            def is_dir(self):
                return True

        safe = 'prefix = "aaaa"\nsuffix = "bbbb"'
        with patch.object(lab, 'PIN', {'README.md': lab.digest(safe)}):
            self.assertEqual(lab.assets(Root(safe)), ("aaaa", "bbbb"))
            with self.assertRaisesRegex(ValueError, "digest mismatch"):
                lab.assets(Root(safe + "."))
        text = 'prefix = "aaaa" + "bbbb"\nsuffix = "safe"'
        with patch.object(lab, 'PIN', {'README.md': lab.digest(text)}):
            with self.assertRaises(ValueError):
                lab.assets(Root(text))

    def test_prevent_overwrite(self):
        out = Path(__file__).resolve()
        with patch.object(lab, "source", side_effect=AssertionError("unexpected run")):
            for name in [out, out.with_name("unknown.ext")]:
                with self.assertRaises(ValueError):
                    lab.main("dev", out.parent, name)


if __name__ == "__main__":
    unittest.main()
