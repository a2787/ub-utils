'use strict';
// OB-AI-027. Report the two written tests independently of the stricter frozen summary.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {models, recommendation, replay, frozen, evaluate} = require('./dm_score.cjs');
const {suites} = require('./dm_cases.cjs');
const {clean} = require('./arena.cjs');

function audit(result, model) {
  const combined = recommendation(result, model);
  const relative = [];
  for (const part of ['target', 'stance', 'short']) {
    const full = name => result[part][name].outcomes.full;
    const a = full(model), b = full('qwen');
    if (part === 'short' ? a.recall.n <= b.recall.n : a.recall.n < b.recall.n) relative.push(part + '.recall');
    for (const measure of ['falsePositiveRate', 'unsafeDefer']) {
      if (a[measure].n > b[measure].n) relative.push(part + '.' + measure);
    }
    if (part === 'target' && a.sameText.n <= b.sameText.n) relative.push('target.sameText');
  }
  const view = result.target[model].outcomes;
  const failedControls = ['line','scene','swapped'].filter(m => view[m].accuracy.n >= view.full.accuracy.n);
  assert.deepEqual(combined.reasons.filter(r => r !== 'target.control'), relative);
  assert.equal(combined.meetsCriteria, !relative.length && !failedControls.length);
  return {relative, failedControls, combined};
}

function lengthCounts(rows) {
  return Object.fromEntries(['allow', 'block', 'defer'].map(gold => {
    const lengths = rows.filter(r => r.gold === gold).map(r => clean(r.item.text).length);
    const small = lengths.filter(n => n <= 8).length;
    return [gold, {upToEight:small, longer:lengths.length - small}];
  }));
}

function summary({result, costs}) {
  const tests = Object.fromEntries(models.slice(1).map(m => [m, audit(result,m)]));
  return {tests, lengths:lengthCounts(suites().short), costs, result};
}

function rerun(files) {
  assert.equal(files.length, models.length, '需要依次传入 qwen、nli、plain、paired 四份本地 JSON');
  const dev = frozen();
  const runs = Object.fromEntries(models.map((name,i) => {
    assert(files[i].endsWith('.json') && fs.statSync(files[i]).size <= 1048576);
    return [name, fs.readFileSync(files[i], 'utf8')];
  }));
  return evaluate(suites(), runs, {plain:dev.plain.selected, paired:dev.paired.selected});
}
module.exports = {audit, lengthCounts, summary, rerun};
if (require.main === module) {
  const args = process.argv.slice(2);
  console.log(JSON.stringify(summary(args.length ? rerun(args) : replay())));
}
