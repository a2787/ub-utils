"""OB-AI-025. 人工合成小矩阵和内存录制，不读真实向量、不写文件。"""
from hashlib import sha256
from io import StringIO
import json
import unittest
from unittest.mock import Mock, patch

import numpy as np
import fit


def fixture():
    # Unequal family sizes, including singletons, with three separable classes.
    groups = np.repeat(list("abcdefghij"), [1, 2, 3, 1, 2] * 2)
    y = np.eye(3)[np.arange(len(groups)) % 3]
    x = y[:, :2] + np.arange(len(y))[:, None] * [.002, -.003]
    return x, groups, y


class FitTest(unittest.TestCase):
    def test_primal_ridge_with_family_contrasts(self):
        x, groups, y = fixture()
        state = fit.basis(x, groups, y)
        center, scale, a, prior = state[:4]
        np.testing.assert_allclose(center, x.mean(0))
        np.testing.assert_allclose(prior, y.mean(0))
        self.assertAlmostEqual(scale, np.linalg.norm(x - center) / len(x)**.5)
        np.testing.assert_allclose(a, (x - center) / scale)

        # Independent primal solution: append within-family residuals to
        # least squares, then two ridge rows. No kernel or projector.
        def residuals(values):
            return np.array([v - values[groups == g].mean(0) for v, g in zip(values, groups)])

        for reg, weight in [(.001, 1), (.03, 4), (1., 16)]:
            factor = np.sqrt(weight - 1)
            design = np.vstack([a, factor * residuals(a), np.sqrt(reg) * np.eye(2)])
            target = np.vstack([y - prior, factor * residuals(y), np.zeros((2, 3))])
            beta = np.linalg.lstsq(design, target, rcond=None)[0]
            alpha = fit.fit(state, reg, weight)[-1]
            np.testing.assert_allclose(a.T @ alpha, beta, atol=1e-10, rtol=1e-10)

    def test_salted_folds_and_out_of_fold_isolation(self):
        x, groups, y = fixture()
        order = sorted(set(groups), key=lambda g: sha256(("OB25:" + g).encode()).digest())
        folds = fit.splits(groups)
        np.testing.assert_array_equal(folds, [order.index(g) % 5 for g in groups])
        np.testing.assert_array_equal(fit.splits(groups[::-1]), folds[::-1])
        original = fit.cv(x, groups, y)
        self.assertEqual(original.shape, (21, len(x), 3))
        held = folds == 0
        changed = y.copy()
        changed[held] = np.roll(y[held], 1, axis=1)
        np.testing.assert_array_equal(fit.cv(x, groups, changed)[:, held], original[:, held])
        # Alter only a peer in this fold. Its features cannot affect the
        # center, scale, or prediction of another held-out example.
        i, j = np.flatnonzero(held)[:2]
        x[i] += 100
        np.testing.assert_allclose(fit.cv(x, groups, y)[:, j], original[:, j], atol=1e-12)

    def test_batch_and_test_set_do_not_choose_parameters(self):
        x, groups, y = fixture()
        dev = fit.estimate(x, None, groups, y)
        one = fit.estimate(x, x[:1], groups, y)
        batch = fit.estimate(x, np.vstack([x[1] * 100, x[0], x[0]]), groups, y)
        for key in ("settings", "development"):
            self.assertEqual(dev[key], one[key])
            self.assertEqual(dev[key], batch[key])
        self.assertEqual(dev["evaluation"], [])
        self.assertEqual(batch["evaluation"][1:], one["evaluation"] * 2)
        self.assertEqual(np.argmax(one["evaluation"][0]), 0)
        with self.assertRaisesRegex(ValueError, "无变化"):
            fit.basis(np.ones_like(x), groups, y)
        with self.assertRaisesRegex(ValueError, "非有限"):
            fit.estimate(x, np.array([[np.nan, 0]]), groups, y)

    def test_development_export_keeps_threshold_precision(self):
        x, groups, y = fixture()
        scores = np.tile(y, (len(fit.GRID), 1, 1))
        scores[:, 0] = [0, .049999999, 0]
        with patch.object(fit, "cv", return_value=scores):
            dev = fit.estimate(x, None, groups, y)
        self.assertEqual(dev["settings"]["margin"], .05)
        recorded = json.loads(json.dumps(dev))["development"]
        self.assertEqual(recorded[0][1], .049999999)
        self.assertEqual(fit.select(np.tile(recorded, (len(fit.GRID), 1, 1)), y)[0], dev["settings"])

    def test_cost_ties_and_separate_five_percent_caps(self):
        y = np.eye(3)[[0] * 20 + [2] * 20 + [1]]
        scores = np.tile(y, (len(fit.GRID), 1, 1))
        # At .10 exactly one of each protected class still goes to review.
        # A higher margin loses the only positive. Grid entry zero sends
        # four normal cases instead of two normal and two uncertain cases.
        scores[:, [0, 20, 40]] = [0, .10, 0]
        scores[:, 1] = [0, .04, 0]
        scores[:, 21] = [0, .05, 0]
        scores[0, 20:22] = y[20:22]
        scores[0, 2:4] = [0, .04, 0]
        settings, _ = fit.select(scores, y)
        self.assertEqual(settings["grid"][:2], [[37, 20], [37, 16]])
        self.assertEqual(settings["params"], [.001, 4])
        self.assertEqual(settings["margin"], .10)
        for start in (0, 20):
            unsafe = np.tile(y, (len(fit.GRID), 1, 1))
            unsafe[:, start:start+2] = [0, 5, 0]
            with self.assertRaisesRegex(ValueError, "无可行"):
                fit.select(unsafe, y)

    def test_capture_contract_in_memory(self):
        data = dict(model="synthetic", dim=2, fit=[["k", "g", "a", "b", "c", 0]])
        header = dict(model="synthetic", dim=2, size=1, modes=["both"])
        row = dict(id="a", ms=2, n=511, v=[1, 0])
        end = dict(repeat=1., ms=3, n=511)

        def read(*records):
            path = Mock()
            path.open.return_value = StringIO("".join(json.dumps(r) + "\n" for r in records))
            return fit.read(path, data, 0)

        vectors, stats = read(header, row, end)
        np.testing.assert_array_equal(vectors["a"], [1, 0])
        self.assertEqual((stats["ms"], stats["repeatMs"]), (2, 3))
        for change in [dict(v=[True, 0]), dict(v=[0, 0]), dict(v=[np.nan, 0]),
                       dict(v=[1]), dict(id="b"), dict(n=512), dict(ms=-1), dict(gold=1)]:
            with self.subTest(change=change), self.assertRaises(ValueError):
                read(header, {**row, **change}, end)
        for records in [({**header, "model":"other"}, row, end), (header, row, end, row),
                        (header, row, {**end, "repeat":True}), ({**header, "size":True}, row, end),
                        (header, row, {**end, "repeat":.99999}), (header, row, {**end, "n":510})]:
            with self.assertRaises(ValueError):
                read(*records)


if __name__ == "__main__":
    unittest.main()
