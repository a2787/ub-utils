'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { score } = require('./blind-score.cjs');

// 人工合成，独立于真实题集、预测文件和盲读页面。
const oracle = new Map();
const deck = {
  schema: 1,
  set: 'a'.repeat(64),
  forms: [...'ABCD'].map((id, f) => ({
    id,
    items: Array.from({ length: 62 }, (_, i) => {
      const key = (f * 62 + i).toString(16).padStart(16, '0');
      oracle.set(key, {
        split: i < 38 ? 'paired' : 'ordinary',
        gold: ['allow', 'block', 'block', 'defer', 'defer'][i % 5],
        direct: 'block', both: 'allow', bothSafe: 'defer',
      });
      return { key, kind: 'comment', text: 'PRIVATE_INPUT', work: '', parent: '', near: [] };
    }),
  })),
};

function answer(i, judgment = 'allow', preference = 'keep', f = 0) {
  return { key: deck.forms[f].items[i].key, judgment, preference };
}
function receipt(answers, form = 'A') {
  return { schema: 1, set: deck.set, form, answers };
}
const run = (...receipts) => score(deck, oracle, receipts);
const first = receipt([
  answer(0), answer(1, 'allow', 'hide'), answer(2, 'block', 'unsure'),
  answer(3, 'block', 'hide'), answer(4, 'defer'), answer(38, 'block'),
]);
const second = receipt([
  answer(39), answer(4, 'defer'), answer(3, 'defer', 'hide'),
  answer(2, 'block', 'unsure'), answer(1, 'block'), answer(0, 'allow', 'hide'),
]);

test('部分回执按分卷和分布统计，四路对照均以公共判断为准', () => {
  const { form, reports, interRater } = run(first);
  assert.equal(form, 'A');
  assert.equal(interRater, null);
  assert.equal(reports.length, 1);
  const [{ submitted, missing, paired, ordinary }] = reports;
  assert.deepEqual([submitted, missing, paired.submitted, paired.missing, ordinary.submitted, ordinary.missing],
    [6, 56, 5, 33, 1, 23]);
  assert.deepEqual(paired.judgment, { allow: 2, block: 2, defer: 1 });
  assert.deepEqual(paired.preference, { keep: 2, hide: 2, unsure: 1 });
  assert.deepEqual(paired.cross, {
    allow: { keep: 1, hide: 1, unsure: 0 },
    block: { keep: 0, hide: 1, unsure: 1 },
    defer: { keep: 1, hide: 0, unsure: 0 },
  });
  assert.equal(paired.allowAndHide, 1);
  const { gold, direct, both, bothSafe } = paired.comparisons;
  assert.deepEqual(gold, {
    agreement: { n: 3, d: 5, value: 0.6 },
    falseReferral: { n: 1, d: 2, value: 0.5 },
    recall: { n: 1, d: 2, value: 0.5 },
    deferredReferral: { n: 0, d: 1, value: 0 },
  });
  assert.deepEqual(direct, {
    agreement: { n: 2, d: 5, value: 0.4 },
    falseReferral: { n: 2, d: 2, value: 1 },
    recall: { n: 2, d: 2, value: 1 },
    deferredReferral: { n: 1, d: 1, value: 1 },
  });
  assert.equal(both.agreement.n, 2);
  assert.equal(bothSafe.agreement.n, 1);
  assert.deepEqual(ordinary.comparisons.direct.falseReferral, { n: 0, d: 0, value: null });
  assert.equal(ordinary.comparisons.direct.recall.n, 1);
});

test('错序回执只按共同键比较，行列分别对应第一、第二份', () => {
  const result = run(first, second);
  assert.deepEqual(result.reports, [run(first).reports[0], run(second).reports[0]]);
  const { paired, ordinary } = result.interRater;
  assert.equal(paired.overlap, 5);
  assert.deepEqual(paired.judgment, {
    raw: { n: 3, d: 5, value: 0.6 },
    confusion: {
      allow: { allow: 1, block: 1, defer: 0 },
      block: { allow: 0, block: 1, defer: 1 },
      defer: { allow: 0, block: 0, defer: 1 },
    },
    kappa: 7 / 17, // (15 - 8) / (25 - 8)
  });
  assert.deepEqual(paired.preference, {
    raw: { n: 3, d: 5, value: 0.6 },
    confusion: {
      keep: { keep: 1, hide: 1, unsure: 0 },
      hide: { keep: 1, hide: 1, unsure: 0 },
      unsure: { keep: 0, hide: 0, unsure: 1 },
    },
    kappa: 6 / 16,
  });
  assert.equal(ordinary.overlap, 0);
  for (const metric of [ordinary.judgment, ordinary.preference]) {
    assert.deepEqual(metric.raw, { n: 0, d: 0, value: null });
    assert.equal(metric.kappa, null);
  }
  assert.deepEqual(run(first, receipt([...second.answers].reverse())), result);
});

test('完全相同的回执可比较，单类退化与负一致性分开处理', () => {
  const { paired, ordinary } = run(first, structuredClone(first)).interRater;
  assert.equal(paired.judgment.kappa, 1);
  assert.equal(ordinary.preference.kappa, null);
  assert.deepEqual(ordinary.judgment.raw, { n: 1, d: 1, value: 1 });
  assert.equal(ordinary.judgment.kappa, null);
  const flipped = run(receipt([answer(40), answer(41, 'block')]),
    receipt([answer(41), answer(40, 'block')])).interRater.ordinary;
  assert.equal(flipped.judgment.kappa, -1);
  assert.equal(flipped.preference.kappa, null);
});

test('四卷全答，结果可序列化、无题键或原文，输入不变', () => {
  const before = structuredClone({ deck, oracle, first, second });
  const result = run(first, second);
  assert.deepEqual({ deck, oracle, first, second }, before);
  const json = JSON.stringify(result);
  assert.deepEqual(JSON.parse(json), result);
  assert.doesNotMatch(json, /PRIVATE_INPUT|answers|00000000000000|[a]{64}/);
  deck.forms.forEach(({ id, items }) => {
    const full = receipt(items.map(({ key }) => ({ key, judgment: 'allow', preference: 'keep' })), id);
    assert.equal(run(full).reports[0].missing, 0);
  });
});

test('拒绝份数错误、错卷、无交集、跨卷和未知键、重复或空答', () => {
  const one = receipt([answer(0)]);
  for (const invalid of [
    null, one, [], [first, first, first], [null], [first, null], [one, receipt([answer(1)])],
    [one, receipt([answer(0, 'allow', 'keep', 1)], 'B')], [receipt([answer(0)], 'B')],
    [receipt([answer(0)], 'E')], [receipt([{ ...answer(0), key: 'f'.repeat(16) }])],
    [receipt([answer(0), answer(0, 'block')])], [receipt([])], [receipt({})],
    [receipt([null])], [receipt(Array(63).fill(answer(0)))],
  ]) assert.throws(() => score(deck, oracle, invalid));
});

test('回执和每条作答严格限定字段与类型，错误不回显输入', () => {
  const one = receipt([answer(0)]);
  const invalid = [
    { ...one, schema: '1' }, { ...one, schema: 2 }, { ...one, set: 'b'.repeat(64) },
    { ...one, form: ['A'] }, { ...one, extra: 'PRIVATE_INPUT' },
    ...[{ judgment: 'keep' }, { judgment: ['allow'] }, { preference: 'defer' },
      { preference: null }, { preference: '' }, { judgment: 'PRIVATE_INPUT' },
      { text: 'PRIVATE_INPUT' }, { ['__proto__']: {} }].map(change => receipt([{ ...answer(0), ...change }])),
  ];
  for (const record of [one, answer(0)]) {
    for (const field of Object.keys(record)) {
      const { [field]: omitted, ...partial } = record;
      invalid.push(record === one ? partial : receipt([partial]));
    }
  }
  for (const input of invalid) {
    assert.throws(() => run(one, input), error => error instanceof Error &&
      !/PRIVATE_INPUT|00000000000000|[a]{64}/.test(error.message));
  }
});
