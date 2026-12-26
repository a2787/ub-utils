"""OB-AI-029. Synthetic vectors and short strings only. No model access."""
from unittest import TestCase, main
from unittest.mock import patch
from types import SimpleNamespace
from hashlib import sha256
import json

import numpy as np
import target_links as t


def item(i):
    body = ["合成" + str(i), "左边", "右边"]
    text = json.dumps(body, ensure_ascii=False, separators=(",", ":"))
    return dict(id=sha256(text.encode()).hexdigest(), text=body[0], parts=body[1:])


class Checks(TestCase):
    def test_hidden(self):
        for matrix in ([[1.0], [1.0]], np.eye(2, 3), [[1], [0], [1]], [[1], [2], [float("nan")]]):
            with self.assertRaises(ValueError):
                t.normalize(matrix)
        np.testing.assert_allclose(t.normalize([[3, 4], [3, 4], [6, 8]]),
                                   [[.6, .8], [.6, .8], [.6, .8]])

    def test_specials_and_direction(self):
        q = t.normalize([[1, 0], [1, 0], [0, 1], [0, 1]])
        p = t.normalize([[0, 1], [1, 0], [0, 1]])
        self.assertEqual(t.similarity(q, p), (0., .5))
        self.assertEqual(t.similarity(p, q), (0., 1.))
        self.assertEqual(t.similarity(p, p), (1., 1.))

    def test_query_and_facts_are_encoded_separately(self):
        with patch.object(t, "embed", return_value=np.eye(3)) as embed:
            r = t.record(None, item(0))
        self.assertEqual([c.args[1] for c in embed.call_args_list], ["合成0", "左边", "右边"])
        self.assertEqual(r["whole"], [1., 1.])
        self.assertEqual(r["token"], [1., 1.])
        self.assertEqual(set(r), {"id", "us", "whole", "token"})

    def test_reject_leakage_collision_and_reorder(self):
        with patch.object(t.subprocess, "run") as proc:
            rows = [item(i) for i in range(216)]
            def read(a):
                proc.return_value = SimpleNamespace(stdout=json.dumps(a))
                return t.manifest()
            self.assertEqual(read(rows), rows)
            for bad in (rows[:-1], rows[:-1]+rows[:1], [dict(rows[0], ref=0)]+rows[1:],
                        [dict(rows[0], parts=rows[0]["parts"][::-1])]+rows[1:]):
                with self.assertRaises(ValueError):
                    read(bad)


if __name__ == "__main__":
    main()
