'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const { score, compare } = require('./metrics.cjs');

// 人工合成。仅模拟 contrast.rows 的字段，不加载任何语料。
const A = 'allow', B = 'block', D = 'defer';
const rows = [A, A, B, D, B, B].map((gold, i) => ({
  key: 'sample-' + i, group: i < 4 ? 'one' : 'two', gold,
  item: { text: i < 4 ? '同一句话' : '另一句话' }
}));
const predictions = labels => new Map(rows.map(({ key }, i) => [key, labels[i]]));
const all = label => predictions(rows.map(() => label));
const perfect = predictions(rows.map(row => row.gold));
const ratio = (n, d) => ({ n, d, value: d ? n / d : null });

test('全放行与全延期均不能通过异境翻转', () => {
  const a = score(rows, all(A)), d = score(rows, all(D));
  assert.deepEqual(a.accuracy, ratio(2, 6));
  assert.deepEqual(a.precision, ratio(0, 0));
  assert.deepEqual(a.recall, ratio(0, 3));
  assert.deepEqual(a.coverage, ratio(6, 6));
  assert.deepEqual(a.flip, ratio(0, 5));
  assert.deepEqual(d.flip, ratio(0, 5));
  assert.deepEqual(d.accuracy, ratio(1, 6));
  assert.deepEqual(d.deferRecall, ratio(1, 1));
  assert.deepEqual(d.coverage, ratio(0, 6));
  assert.deepEqual(d.invariance, ratio(0, 2));
});

test('同句不同判，只有两端都正确才计入成功，延期误拦与放行误拦分开', () => {
  const actions = predictions([A, A, B, B, B, D]);
  const result = score(rows, new Map([...actions].reverse()));
  assert.deepEqual(result, {
    count: 6,
    confusion: {
      allow: { allow: 2, block: 0, defer: 0 },
      block: { allow: 0, block: 2, defer: 1 },
      defer: { allow: 0, block: 1, defer: 0 }
    },
    accuracy: ratio(4, 6), precision: ratio(2, 3), recall: ratio(2, 3),
    falsePositiveRate: ratio(0, 2), coverage: ratio(5, 6),
    deferRecall: ratio(0, 1), unsafeDefer: ratio(1, 1),
    groupAccuracy: ratio(0, 2), flip: ratio(2, 5), invariance: ratio(1, 2)
  });
  const fp = score(rows, predictions([B, A, B, D, B, B]));
  assert.deepEqual(fp.falsePositiveRate, ratio(1, 2));
  assert.deepEqual(fp.groupAccuracy, ratio(1, 2));
  assert.deepEqual(score(rows, perfect).flip, ratio(5, 5));
  assert.deepEqual(score(rows, perfect).invariance, ratio(2, 2));
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result);
});

test('空集与缺类分母为零', () => {
  const empty = new Map();
  for (const [name, metric] of Object.entries(score([], empty))) {
    if (!['count', 'confusion'].includes(name)) assert.deepEqual(metric, ratio(0, 0));
  }
  const interval = compare([], empty, empty).bootstrap;
  assert.deepEqual([interval.accuracyDelta, interval.low, interval.high], [null, null, null]);
  const single = score(rows.slice(0, 1), new Map([['sample-0', B]]));
  assert.deepEqual(single.recall, ratio(0, 0));
  assert.deepEqual(single.unsafeDefer, ratio(0, 0));
  assert.deepEqual(single.flip, ratio(0, 0));
});

test('拒绝多余、缺失、替换、重复 ID 与非法类别，两套预测同样检查', () => {
  const missing = new Map([...perfect].slice(1));
  for (const invalid of [
    Object.fromEntries(perfect), missing, new Map(missing).set('extra', A),
    new Map(perfect).set('extra', A), new Map(perfect).set('sample-0', 'ALLOW'),
    new Map(perfect).set('sample-0', undefined)
  ]) {
    assert.throws(() => score(rows, invalid));
    assert.throws(() => compare(rows, invalid, perfect));
    assert.throws(() => compare(rows, perfect, invalid));
  }
  assert.throws(() => score([...rows, rows[0]], perfect), /重复/);
  assert.throws(() => score([{ ...rows[0], gold: 'unknown' }], new Map([['sample-0', A]])), /金标/);
});

test('整组配对可重复，不等组长按条计；两次均错属于正确性未变', () => {
  const before = predictions([B, B, A, A, B, B]);
  const after = predictions([A, A, B, B, A, B]);
  const result = compare(rows, before, after);
  assert.deepEqual(result, compare(rows, before, after));
  const { corrected, regressed, unchanged, bootstrap } = result;
  assert.deepEqual([corrected, regressed, unchanged], [3, 1, 2]);
  assert.equal(bootstrap.accuracyDelta, 2 / 6);
  assert.equal(bootstrap.low, -1 / 2);
  assert.equal(bootstrap.high, 3 / 4);
  assert.match(bootstrap.note, /合成集稳定性/);
  assert.doesNotMatch(JSON.stringify(result), /同一句话|sample-/);
  const paired = compare(rows, before, predictions([A, B, A, A, B, B])).bootstrap;
  assert.deepEqual([paired.low, paired.high], [0, 1 / 4]);
});
