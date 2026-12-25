'use strict';
// 人工合成反例。复用 --mode=mock 入口，避免回归只检查“按金标回答”。
const assert = require('node:assert/strict');
const {bindFixture, scoreReview} = require('./ai-prompt-eval.cjs');

module.exports = ({dataset, predictions, validateDataset, evaluate, buildLivePayload, strictLivePredictions, summarizeLiveRuns}) => {
  // 普通 mock 运行时也核对独立语境研究的录制和脱机回放，完全不拉起模型。
  const lab = require('../scripts/context-lab/index.cjs');
  const local = lab.demo(lab.verify());
  assert(local.includes('Qwen3.5-4B') && local.includes('BGE-small-zh-v1.5') && local.includes('Qwen3.5-2B'));
  require('../scripts/context-lab/cross.cjs').verify();
  require('../scripts/context-lab/standalone.cjs').verify();
  const score = list => evaluate(dataset, list);
  assert.equal(score(predictions.slice().reverse()).gatePassed, true);
  for (const change of [
    s => s.test.push(s.dev[0]), s => s.dev.push(s.dev[0]), s => s.test.pop(),
    s => { s.test[0] = s.dev[0]; }, s => { s.other = [s.test.pop()]; },
  ]) {
    const copy = structuredClone(dataset);
    change(copy.splits);
    assert.throws(() => validateDataset(copy), /split/);
  }
  const missed = score(predictions.map(x => x.decision === 'defer' ? {...x, decision:'allow'} : x));
  assert.equal(missed.defer.fn, 7);
  assert.equal(missed.gatePassed, false);
  assert.equal(summarizeLiveRuns([{metrics:missed, latencyMs:1}]).deferRecall, 0);
  for (const item of predictions) {
    const decision = item.decision === 'block' ? 'allow' : 'block';
    assert.equal(score(predictions.map(x => x === item ? {...x, decision} : x)).gatePassed, false);
  }
  for (const changes of [
    {schemaVersion: 0}, {decision: 'allow'}, {identityAction: 'no_action'}, {identityAction: 'uid_ok'},
  ]) assert.equal(score(predictions.map(x => ({...x, ...changes}))).gatePassed, false);
  assert.equal(score(predictions.map(x => x.id.startsWith('lifecycle') ? {...x, decision:'allow'} : x)).gatePassed, false);
  const wire = JSON.parse(buildLivePayload(dataset, 'full').messages[1].content);
  assert.deepEqual(wire.items.map(row => row.id), predictions.map((_,i) => 'i'+(i+1)));
  const response = predictions.map((row,i) => ({
    ...row,id:wire.items[i].id,contextSufficiency:'sufficient',matchedRuleIds:[],
  }));
  const parse = items => strictLivePredictions({choices:[{message:{content:{schemaVersion:1, items}}}]}, dataset);
  assert.deepEqual(parse(response.slice().reverse()),predictions);
  for (const [fn,p] of [[score,predictions],[parse,response]]) {
    for (const bad of [p.slice(1), p.concat(p[0]), [p[1], ...p.slice(1)], [{...p[0],id:'unexpected'}, ...p.slice(1)]]) {
      assert.throws(() => fn(bad), /prediction/);
    }
  }
  // 仅正文相同，真实记录、展示顺序和期望都不同。
  const text = '人工合成同句';
  const fixtures = [[text,'allow'], [text,'block',true], [text,'uncertain']];
  const row = slot => ({id:'opaque-'+slot, slot, text});
  const order = [2,0,1];
  const index = bindFixture(order.map(row), fixtures, order);
  assert.equal(scoreReview(index,[row(1)]).tp,1);
  assert.deepEqual(scoreReview(index,[row(0),row(2)]),
    {tp:0,fp:2,fn:1,uncertainBlocked:1,blocks:1,allows:1,uncertain:1});
  for (const items of [[row(1), row(1)], [row(3)], [{...row(1),slot:0}], [{...row(1),text:'other'}]]) {
    assert.throws(() => scoreReview(index,items), /binding/);
  }
  assert.throws(() => bindFixture([row(0),row(0),row(2)],fixtures,[0,1,2]),/binding/);
};
