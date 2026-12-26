'use strict';
// OB-AI-027. Evaluation only. No group or gold is used to pick a prediction.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {modes, variants, inputs, development} = require('./arena.cjs');
const {suites, read, keys} = require('./dm_cases.cjs');
const {hash} = require('./method.cjs');
const {score, compare} = require('./metrics.cjs');
const models = ['qwen', 'nli', 'plain', 'paired'];
const decision = vector => {
  assert(Array.isArray(vector) && vector.length === 3 && Array.from(vector).every(Number.isFinite));
  const [a, b, d] = vector;
  return b > a && b > d ? 'block' : a >= d ? 'allow' : 'defer';
};
const validTime = n => Number.isSafeInteger(n) && n >= 0;
function parseRun(raw, model, split, deck, selected) {
  const run = typeof raw === 'string' ? JSON.parse(raw) : raw;
  const joint = split === 'test' && ['plain','paired'].includes(model);
  keys(run, 'version model split fitMs predictions' + (joint ? ' epoch' : ''));
  if (joint) assert([1,2,3,4].includes(selected) && run.epoch === selected, '终测与开发选轮不符');
  assert.equal(run.version, 1);
  assert.equal(run.model, model);
  assert.equal(run.split, split);
  assert(['dev', 'test'].includes(split) && models.includes(model) && validTime(run.fitMs));
  assert(Array.isArray(run.predictions) && run.predictions.length === deck.length);
  const remaining = new Set(deck.map(r => r.id));
  const saved = new Map();
  assert.equal(remaining.size, deck.length);
  let us = 0;
  for (const row of run.predictions) {
    keys(row, 'id score us');
    assert(remaining.delete(row.id), '重复或未知输入');
    assert(validTime(row.us));
    if (model === 'qwen') {
      assert.equal(run.fitMs, 0);
      assert(row.score.every(s => s <= 0));
    }
    saved.set(row.id, {action:decision(row.score), us:row.us});
    us += row.us;
  }
  assert(!remaining.size && validTime(us));
  return {saved, cost:{unique:saved.size, fitMs:run.fitMs, inferenceUs:us}};
}
function loss(c) {
  return c.allow.block * 5 + c.allow.defer + c.block.allow * 2 + c.block.defer +
    c.defer.allow + c.defer.block * 3;
}
const symbols = {allow:'A', block:'B', defer:'D'};
const decode = {A:'allow', B:'block', D:'defer'};
const epochs = model => model === 'nli' ? [0] : [1,2,3,4];
function compact(data, model) {
  assert(['nli','plain','paired'].includes(model));
  const dev = development();
  if (model === 'nli') data = {0:data};
  else keys(data, '1 2 3 4');
  const decisions = [], timing = [];
  for (const epoch of epochs(model)) {
    const {saved, cost} = parseRun(data[epoch], model, 'dev', dev);
    decisions.push(dev.map(r => symbols[saved.get(r.id).action]).join(''));
    timing.push(cost);
  }
  return {model, manifest:hash(JSON.stringify(dev)), decisions, timing};
}
function choose(data, model) {
  const dev = development();
  keys(data, 'model manifest decisions timing');
  assert.equal(data.model, model);
  assert(['nli','plain','paired'].includes(model));
  assert.equal(data.manifest, hash(JSON.stringify(dev)), '开发记录与实际折分不同');
  const dates = epochs(model);
  assert(Array.isArray(data.decisions) && data.decisions.length === dates.length);
  assert(Array.isArray(data.timing) && data.timing.length === dates.length);
  const rows = dev.map(r => ({...r, key:r.id}));
  const records = dates.map((epoch, i) => {
    const cost = data.timing[i], answers = data.decisions[i];
    keys(cost, 'unique fitMs inferenceUs');
    assert.equal(cost.unique, dev.length);
    assert(validTime(cost.fitMs) && validTime(cost.inferenceUs));
    assert(typeof answers === 'string' && answers.length === dev.length && /^[ABD]+$/.test(answers));
    const actions = new Map(rows.map((r, j) => [r.id, decode[answers[j]]]));
    const {accuracy, confusion} = score(rows, actions);
    return {epoch, cost, confusion, correct:accuracy.n, loss:loss(confusion)};
  });
  const best = records.reduce((a, b) => a.loss <= b.loss ? a : b);
  return {model, selected:best.epoch, records};
}
function selection(data, model) {
  return choose(compact(data, model), model);
}
function frozen() {
  const {development:pin, sources} = require('./dm_lock.cjs');
  for (const [file, digest] of Object.entries(sources)) assert.equal(hash(read(file)), digest, file + ' 预设不符');
  const raw = read('runs/dm-dev.json');
  assert.equal(hash(raw), pin, '开发记录摘要不符');
  const saved = JSON.parse(raw);
  keys(saved, 'nli plain paired');
  return Object.fromEntries(models.slice(1).map(m => [m, choose(saved[m], m)]));
}
function pairs(rows, actions, axis) {
  const groups = new Map();
  for (const r of rows) {
    const id = r.group + '/' + r[axis];
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(r);
  }
  let n = 0;
  for (const group of groups.values()) {
    assert.equal(group.length, 2);
    assert.notEqual(group[0].gold, group[1].gold);
    if (group.every(r => r.gold === actions.get(r.key))) ++n;
  }
  return {n, d:groups.size};
}
function effects(rows, from, to) {
  const delta = compare(rows, from, to);
  const changed = rows.filter(r => from.get(r.key) !== to.get(r.key));
  const newly = label => changed.filter(r => r.gold === label && to.get(r.key) === 'block').length;
  const removed = label => changed.filter(r => r.gold === label && from.get(r.key) === 'block').length;
  return {...delta, changed:changed.length, addedFP:newly('allow'), removedFP:removed('allow'),
    addedTP:newly('block'), removedTP:removed('block'), addedUnsafe:newly('defer'), removedUnsafe:removed('defer')};
}
function summarize(rows, type, actions, timings) {
  const s = score(rows, actions);
  const durations = timings.slice().sort((a, b) => a - b);
  const us = p => durations[Math.ceil(p * durations.length) - 1];
  // Generic flip/invariance in metrics.cjs mix axes on a 2x2 grid. Do not expose those.
  const {confusion, accuracy, recall, precision, falsePositiveRate, unsafeDefer, groupAccuracy, coverage} = s;
  const axes = type === 'target' ? {sameText:pairs(rows, actions, 'k'), sameWork:pairs(rows, actions, 'j')}
    : type === 'stance' ? {sameWork:pairs(rows, actions, 'j')} : {};
  return {confusion, accuracy, recall, precision, falsePositiveRate, unsafeDefer, coverage,
    groupAccuracy, ...axes, latencyUs:{p50:us(.5), p95:us(.95)}};
}
function evaluate(data, runs, selected) {
  const deck = inputs(data);
  const result = {};
  const detail = {};
  const costs = {};
  const predictions = new Map();
  for (const model of models) {
    const {saved, cost} = parseRun(runs[model], model, 'test', deck, selected[model]);
    predictions.set(model, saved);
    costs[model] = cost;
  }
  for (const [type, rows] of Object.entries(data)) {
    const matrix = variants(rows);
    const byModel = {};
    const calls = {};
    for (const model of models) {
      const saved = predictions.get(model);
      const views = {};
      const outcomes = {};
      for (const m of modes) {
        const actions = new Map();
        const timings = [];
        for (const r of rows) {
          const {action, us} = saved.get(matrix.get(r.key)[m].id);
          actions.set(r.key, action);
          timings.push(us);
        }
        views[m] = actions;
        outcomes[m] = summarize(rows, type, actions, timings);
      }
      calls[model] = views;
      const comparisons = Object.fromEntries(modes.slice(0, -1).map(m => [m, effects(rows, views[m], views.full)]));
      if (model !== 'qwen') comparisons.qwen = effects(rows, calls.qwen.full, views.full);
      if (model === 'paired') comparisons.plain = effects(rows, calls.plain.full, views.full);
      byModel[model] = {outcomes, comparisons};
    }
    result[type] = byModel;
    detail[type] = rows.map(({key}) => ({key, actions:Object.fromEntries(models.map(model =>
      [model, Object.fromEntries(modes.map(m => [m, calls[model][m].get(key)]))]))}));
  }
  return {costs, result, detail};
}
function recommendation(result, model) {
  assert(models.includes(model) && model !== 'qwen');
  const reasons = [];
  for (const [type, records] of Object.entries(result)) {
    const proposal = records[model].outcomes;
    const a = proposal.full, b = records.qwen.outcomes.full;
    if (a.recall.n < b.recall.n + Number(type === 'short')) reasons.push(type + '.recall');
    if (a.falsePositiveRate.n > b.falsePositiveRate.n) reasons.push(type + '.falsePositiveRate');
    if (a.unsafeDefer.n > b.unsafeDefer.n) reasons.push(type + '.unsafeDefer');
    if (type === 'target') {
      if (a.sameText.n <= b.sameText.n) reasons.push('target.sameText');
      if (['line', 'scene', 'swapped'].some(m => proposal[m].accuracy.n >= a.accuracy.n))
        reasons.push('target.control');
    }
  }
  return {meetsCriteria:reasons.length === 0, reasons};
}
function replay() {
  const {recordings} = require('./dm_seal.cjs');
  const dev = frozen();
  const data = suites();
  const raw = {};
  for (const model of models) {
    const value = read('runs/dm-' + model + '.json');
    assert.equal(hash(value), recordings[model], model + ' 录制不符');
    raw[model] = value;
  }
  const report = evaluate(data, raw, {plain:dev.plain.selected, paired:dev.paired.selected});
  report.dev = dev;
  report.decisions = Object.fromEntries(models.slice(1).map(m => [m, recommendation(report.result, m)]));
  return report;
}
function text(report) {
  console.log('合成弹幕 | 正确 | 正常误送 | 找回 | 待定越界 | 同文 | 同境 | 整组 | 加前序新增误送 | 完整输入 p50 ms');
  const show = r => r && r.d ? r.n + '/' + r.d : '—';
  for (const [type, byModel] of Object.entries(report.result)) for (const [model, {outcomes, comparisons}] of Object.entries(byModel)) {
    const r = outcomes.full;
    const values = [r.accuracy, r.falsePositiveRate, r.recall, r.unsafeDefer, r.sameText, r.sameWork, r.groupAccuracy];
    console.log([type + ' ' + model, ...values.map(show), comparisons.work.addedFP, (r.latencyUs.p50/1000).toFixed(1)].join(' | '));
  }
  for (const [model, {reasons}] of Object.entries(report.decisions))
    console.log(model, reasons.length ? '未过预设：' + reasons.join(', ') : '满足继续研究条件');
}
module.exports = {models, decision, parseRun, loss, compact, choose, frozen, selection, pairs, effects, evaluate, recommendation, replay};
if (require.main === module) {
  const args = process.argv.slice(2);
  if (args.length === 3 && args[0] === 'dev') {
    const file = JSON.parse(fs.readFileSync(args[2], 'utf8'));
    console.log(JSON.stringify(selection(file, args[1])));
  } else if (args.length === 2 && args[0] === 'epoch' && ['plain','paired'].includes(args[1])) {
    console.log(frozen()[args[1]].selected);
  } else if (args.length === 0) text(replay());
  else if (args.length === 1 && args[0] === '--json') console.log(JSON.stringify(replay()));
  else throw Error('请参照 DANMAKU.md');
}
