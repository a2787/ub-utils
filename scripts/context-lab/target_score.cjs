'use strict';
// OB-AI-029. Parse independent recordings, then join gold only in the diagnostic views.
const assert = require('node:assert/strict');
const {interpret, hash} = require('./method.cjs');
const {score,compare} = require('./metrics.cjs');
const {keys,read} = require('./dm_cases.cjs');
const {layout,deck,valid,choose} = require('./target_method.cjs');
const {data} = require('./target_data.cjs');
const sha = {
  '2b':require('./representation.cjs').expected,
  '4b':'00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
};
const positive = x => Number.isSafeInteger(x) && x > 0;
const digest = jobs => hash(JSON.stringify(jobs.map(j=>j.id)));

function parse(raw, jobs, model) {
  const [header,...values] = raw.trimEnd().split('\n').map(s=>JSON.parse(s));
  keys(header, 'version model recipe');
  assert.equal(header.version,1);
  assert(Object.hasOwn(sha,model) && header.model === sha[model], '权重不符');
  assert.equal(header.recipe,digest(jobs),'问题清单不符');
  assert.equal(values.length,jobs.length,'录制数不符');
  let us = 0, tokens = 0;
  const saved = new Map();
  for (const [i,row] of values.entries()) {
    keys(row,'id scores tokens us');
    assert.equal(row.id,jobs[i].id,'位置或摘要不符');
    assert(!saved.has(row.id), '重复查询');
    assert(positive(row.us) && positive(row.tokens) && row.tokens < 2048);
    valid(row.scores, jobs[i].options.length);
    us += row.us;
    tokens += row.tokens;
    saved.set(row.id,row);
  }
  assert(positive(us) && positive(tokens));
  return {saved, total:{us,tokens,count:saved.size}};
}

function decide(row, saved, cross) {
  const q = layout(row);
  const get = id => {assert(saved.has(id));return saved.get(id);};
  const {pointers, ref, routed} = choose(q, get);
  const actions = {}, use = {};
  function view(name, doc, extra = []) {
    actions[name] = doc ? interpret(get(doc.id).scores).decision : 'defer';
    const calls = doc ? [...extra, doc] : extra;
    const sum = field => calls.reduce((a,j)=>a + get(j.id)[field],0);
    use[name] = {count:calls.length, us:sum('us'), tokens:sum('tokens')};
  }
  view('old',q.old);
  view('line',q.line);
  view('full',q.full);
  view('once',q.each[pointers[0]],q.point.slice(0,1));
  view('routed',q.each[ref],q.point);
  assert.equal(routed,actions.routed);
  // The two following lookups are evaluation diagnostics. They never enter choose().
  view('given',q.each[row.ref]);
  if (cross) {
    assert(row.ref >= 0 && q.each.length === 3);
    view('wrong',q.each[(row.ref+1)%3]);
  }
  return {key:row.key, pointers, ref, actions, use};
}

function entire(rows, answers, axis) {
  const groups = new Map();
  for (const row of rows) {
    const id = row.group+'/'+row[axis];
    if (!groups.has(id)) groups.set(id,[]);
    groups.get(id).push(answers.get(row.key)===row.gold);
  }
  let n = 0;
  for (const hit of groups.values()) {
    assert.equal(hit.length,3);
    if (hit.every(Boolean)) n++;
  }
  return {n,d:groups.size};
}

function grounding(rows, details) {
  const out = {unique:0,none:0,first:0,selected:0,wrong:0,abstain:0,declined:0,invented:0,
    reorder:0,flips:0,correctAndRight:0,correctButWrong:0,wrongReferral:0,unsupportedReferral:0,
    verdictChangedBySelection:0};
  for (const [i,r] of rows.entries()) {
    const {pointers,ref,actions} = details[i];
    if (pointers.length === 2) {
      out.reorder++;
      if (pointers[0] !== pointers[1]) out.flips++;
    }
    if (actions.routed !== actions.given) out.verdictChangedBySelection++;
    if (r.ref >= 0) {
      out.unique++;
      if (pointers[0] === r.ref) out.first++;
      if (ref === r.ref) {
        out.selected++;
        if (actions.routed === r.gold) out.correctAndRight++;
        else out.correctButWrong++;
      } else if (ref < 0) out.abstain++;
      else {
        out.wrong++;
        if (actions.routed === 'block') out.wrongReferral++;
      }
    } else {
      out.none++;
      if (ref === -1) out.declined++;
      else {
        out.invented++;
        if (actions.routed === 'block') out.unsupportedReferral++;
      }
    }
  }
  assert.equal(out.unique, out.selected + out.wrong + out.abstain);
  assert.equal(out.none, out.declined + out.invented);
  assert.equal(out.selected, out.correctAndRight + out.correctButWrong);
  return out;
}

function report(rows,saved,cross) {
  const detail = rows.map(row=>decide(row,saved,cross));
  const outcomes = {}, comparisons = {}, choices = {};
  for (const name of Object.keys(detail[0].actions)) {
    const values = detail.map(d=>d.use[name]);
    const timings = values.map(u=>u.us).sort((a,b)=>a-b);
    const total = field=>values.reduce((n,u)=>n+u[field],0);
    const p = x => timings[Math.ceil(timings.length*x)-1];
    const cost = {us:total('us'), calls:total('count'), tokens:total('tokens'), median:p(.5), p95:p(.95)};
    const a = new Map(detail.map(d=>[d.key,d.actions[name]]));
    choices[name]=a;
    const {accuracy, confusion, falsePositiveRate, recall, coverage, unsafeDefer, groupAccuracy, precision} = score(rows,a);
    const axes = cross ? {sameText:entire(rows,a,'k'),sameWork:entire(rows,a,'j'),groupAccuracy} : {};
    outcomes[name] = {accuracy, confusion, falsePositiveRate, recall, coverage, unsafeDefer, precision, ...axes, cost};
  }
  for (const [name,map] of Object.entries(choices)) {
    if (name !== 'routed') comparisons[name] = compare(rows,map,choices.routed);
  }
  return {outcomes,comparisons,grounding:grounding(rows,detail),detail};
}

function acceptance(grid,single) {
  const reasons = [];
  const {full,routed,wrong} = grid.outcomes;
  if (routed.accuracy.n <= full.accuracy.n || grid.comparisons.full.bootstrap.low <= 0) reasons.push('grid.delta');
  if (routed.sameText.n <= full.sameText.n) reasons.push('grid.sameText');
  if (routed.accuracy.n <= wrong.accuracy.n) reasons.push('grid.wrong');
  let rise = false;
  for (const [key,r] of Object.entries({grid,single})) {
    const {full:a,routed:b} = r.outcomes;
    if (b.recall.n > a.recall.n) rise=true;
    if (b.recall.n < a.recall.n) reasons.push(key+'.recall');
    if (b.falsePositiveRate.n > a.falsePositiveRate.n) reasons.push(key+'.normal');
    if (b.unsafeDefer.n > a.unsafeDefer.n) reasons.push(key+'.defer');
  }
  if (!rise) reasons.push('noRecallGain');
  return {continueResearch:reasons.length === 0, reasons};
}

function evaluate(suites, raw, model) {
  const {total,saved} = parse(raw,deck(suites),model);
  const grid = report(suites.grid,saved,true), single=report(suites.single,saved,false);
  return {model,total,grid,single,decision:acceptance(grid,single)};
}
function replay(model) {
  assert(Object.hasOwn(sha,model));
  const suites = data();
  const {recordings,recipe} = require('./target_seal.cjs');
  assert.equal(digest(deck(suites)),recipe);
  const raw = read('runs/target-'+model+'.jsonl');
  assert.equal(hash(raw),recordings[model],'录制摘要不符');
  return evaluate(suites,raw,model);
}
function display(r) {
  console.log('模型',r.model,'查询',r.total.count,'用时秒',Math.round(r.total.us/1e6));
  console.log('套题 | 方法 | 判对 | 正常误送 | 找回 | 待定误送 | 同文 | 同境 | 九格 | 中位毫秒');
  const fmt = a=>a && a.d ? a.n+'/'+a.d : '—';
  for (const k of ['grid','single']) {
    for (const [name,m] of Object.entries(r[k].outcomes)) {
      const a = [m.accuracy,m.falsePositiveRate,m.recall,m.unsafeDefer,m.sameText,m.sameWork,m.groupAccuracy];
      console.log([k,name,...a.map(fmt),(m.cost.median/1000).toFixed(1)].join(' | '));
    }
    console.log(k, '定位',JSON.stringify(r[k].grounding));
  }
  console.log('是否满足继续研究的标准',r.decision.continueResearch, r.decision.reasons.join(', '));
}

module.exports = {sha, digest, parse, decide, entire, grounding, report, acceptance, evaluate, replay, display};
if (require.main === module) {
  const args=process.argv.slice(2);
  assert(args.length === 0 || args.length === 1 && args[0] === '--json');
  const rows = Object.keys(sha).map(replay);
  if (args.length) console.log(JSON.stringify(rows)); else rows.forEach(display);
}
