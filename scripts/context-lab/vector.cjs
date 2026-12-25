'use strict';
// OB-AI-022 人工合成语料。只重算封存分数，不加载模型。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {hash} = require('./method.cjs');
const {dataset, validate, flatten, splits} = require('./corpus.cjs');
const {fresh} = require('./attribution-run.cjs');
const {score, compare} = require('./metrics.cjs');

const heads = ['text', 'nearest', 'background', 'joint', 'fusion', 'rotated'];
const pins = {
  'encoder.py': '7447b95a2ebf316d2e8b7940fac4e3ad0272417be27f88795923514554d3b8bb',
  'semantic.py': 'e0aaa45c699aa37f61b3f533715ab8e3e39ee623939fb16b02ab89597bf1922e',
  'transfer.zh.jsonl': 'bbbcd561d22cffe30f2e233c10b1ccd4de6ae942038857fc377d3d98a4929e3d',
  'cross.zh.jsonl': '534c1b850d946f1cc93a77593e46288f4ca753ecd79fbf4a5550d2f26d0fe2cf',
  'runs/zh-transfer.json': '43a3ff04c1311d83534fc739dba2d78b88cc3c21ee0b2af1807e53a1f92fd820'
};

function read(name) {
  return fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
}

function checked(name) {
  const raw = read(name);
  assert.equal(hash(raw), pins[name], name + ' 摘要不符');
  return raw;
}

function corpus() {
  checked('encoder.py');
  checked('semantic.py');
  const train = [...dataset(), ...fresh('attribution'), ...fresh('frame')];
  const groups = checked('transfer.zh.jsonl').trimEnd().split('\n').map(line => JSON.parse(line));
  assert.equal(train.length, 116);
  assert.equal(groups.length, 48);
  assert(groups.every(g => g.split === 'transfer'));
  const all = [...train, ...groups];
  validate(all, [...splits, 'attribution', 'frame', 'transfer']);
  // OB-AI-023 每组有两句，独立检查隔离，不加入训练或评分。
  const normalize = s => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');
  const seen = new Set(all.map(g => normalize(g.text)));
  const ids = new Set(all.map(g => g.id));
  for (const line of checked('cross.zh.jsonl').trimEnd().split('\n')) {
    const {id, texts} = JSON.parse(line);
    assert(!ids.has(id) && texts.length === 2, '交叉题组冲突');
    ids.add(id);
    for (const text of texts) {
      const key = normalize(text);
      assert(key && !seen.has(key), '交叉题正文重复');
      seen.add(key);
    }
  }
  return {groups, training: flatten(train), transfer: flatten(groups)};
}

function validateRows(rows, packed, width) {
  assert(Array.isArray(packed) && packed.length === rows.length, '录制条数不符');
  rows.forEach(({key}, i) => {
    const row = packed[i];
    assert(Array.isArray(row) && row.length === width + 1 && row[0] === key, '样本关联、顺序或头数错误');
    for (const v of row.slice(1)) {
      assert(Array.isArray(v) && v.length === 3 && v.every(Number.isFinite), '需要三个有限分数');
    }
    if (i % 4) assert.deepEqual(row[1], packed[i - i % 4][1], '同组正文输出不一致');
  });
}

function recording(training, transfer) {
  const name = 'runs/zh-transfer.json';
  const raw = read(name);
  const run = JSON.parse(raw);
  assert.deepEqual(Object.keys(run).sort(), ['heads', 'schema', 'stats', 'training', 'transfer']);
  assert.equal(run.schema, 1);
  assert.deepEqual(run.heads, heads, '预测头次序错误');
  assert.deepEqual(Object.keys(run.stats).sort(), ['testCalls', 'testMs', 'testTokens', 'trainMs']);
  assert(Object.values(run.stats).every(x => Number.isSafeInteger(x) && x > 0), '耗时或计数错误');
  validateRows(training, run.training, 5);
  validateRows(transfer, run.transfer, 6);
  assert.equal(hash(raw), pins[name], '录制摘要不符');
  return run;
}

function decisions(packed, names, budget) {
  return Object.fromEntries(names.map((name, j) => {
    const entries = packed.map(row => {
      const [a, b, d] = row[j + 1];
      const action = budget ? (a >= d ? 'allow' : 'defer')
        : a >= b && a >= d ? 'allow' : b >= d ? 'block' : 'defer';
      return {key: row[0], action, rank: b - 0.35 * a};
    });
    if (budget) {
      // 稳定排序保留录制顺序，不按组、载体或折分配名额。
      const ranked = entries.slice().sort((x, y) => y.rank - x.rank);
      for (const entry of ranked.slice(0, entries.length / 4)) entry.action = 'block';
    }
    return [name, new Map(entries.map(e => [e.key, e.action]))];
  }));
}

function scores(rows, actions) {
  return Object.fromEntries(Object.entries(actions).map(([name, map]) => [
    name, score(rows, new Map(rows.map(({key}) => [key, map.get(key)])))
  ]));
}

function evaluate(rows, actions) {
  const overall = scores(rows, actions);
  const kinds = new Set(rows.map(r => r.kind));
  const byKind = Object.fromEntries([...kinds].map(kind =>
    [kind, scores(rows.filter(r => r.kind === kind), actions)]));
  const vs = Object.fromEntries(heads.filter(h => h !== 'fusion').map(h =>
    [h, compare(rows, actions[h], actions.fusion)]));
  const {fusion, text} = overall;
  const meetsCriteria = fusion.falsePositiveRate.n <= text.falsePositiveRate.n &&
    fusion.recall.n > text.recall.n && fusion.flip.n > text.flip.n;
  const errors = rows.filter(r => actions.fusion.get(r.key) !== r.gold)
    .map(({key, kind, gold}) => ({key, kind, gold, predicted: actions.fusion.get(key)}));
  return {overall, byKind, fusionVs: vs, meetsCriteria, errors};
}

function verify() {
  const {groups, training, transfer} = corpus();
  const run = recording(training, transfer);
  const report = {stats: run.stats, outOfFold: {}, transfer: {}};
  const results = new Map();
  for (const mode of ['independent', 'budget']) {
    const budget = mode === 'budget';
    report.outOfFold[mode] = scores(training, decisions(run.training, heads.slice(0, 5), budget));
    const actions = decisions(run.transfer, heads, budget);
    report.transfer[mode] = evaluate(transfer, actions);
    if (!budget) for (const {key} of transfer) {
      results.set(key, Object.fromEntries(heads.map(h => [h, actions[h].get(key)])));
    }
  }
  return {report, groups, results};
}

function summary({stats, outOfFold, transfer}) {
  console.log('OB-AI-022 人工合成 · 录制训练 %d ms，终测 %d ms，编码 %d 次，%d tokens',
    stats.trainMs, stats.testMs, stats.testCalls, stats.testTokens);
  for (const [mode, test] of Object.entries(transfer)) {
    console.log(mode === 'budget' ? '等量送审 1/4（主判据）' : '独立最高分');
    console.log('方法 折外判对/464 终测判对/192 找回 正常误送 越过待定 异判对 同判对');
    for (const [name, s] of Object.entries(test.overall)) {
      console.log(name, outOfFold[mode][name]?.accuracy.n ?? '-', s.accuracy.n,
        s.recall.n, s.falsePositiveRate.n, s.unsafeDefer.n, s.flip.n, s.invariance.n);
    }
    console.log('组合相对正文达到三项条件', test.meetsCriteria ? '是' : '否');
    const {accuracyDelta, low, high} = test.fusionVs.background.bootstrap;
    const pct = x => (100 * x).toFixed(2);
    console.log('组合减背景的判对率差 %s 个百分点，整组重抽 95%% 区间 [%s, %s]',
      pct(accuracyDelta), pct(low), pct(high));
  }
  console.log('仅反映合成集。--json 含各载体、混淆矩阵、配对对照、组合错例与完整折外指标。');
}

if (require.main === module) {
  try {
    const args = process.argv.slice(2);
    if (args.length && (args.length !== 1 || args[0] !== '--json')) throw Error('用法：node vector.cjs [--json]');
    const {report} = verify();
    if (args.length) console.log(JSON.stringify(report, null, 2));
    else summary(report);
  } catch (err) {
    console.error('封存重算失败', err instanceof SyntaxError ? 'JSON 格式错误' : err.message);
    process.exitCode = 1;
  }
}

module.exports = {verify};
