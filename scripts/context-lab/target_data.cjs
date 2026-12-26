'use strict';
// OB-AI-029. All texts are synthetic. The generator never forwards ids or annotations.
const assert = require('node:assert/strict');
const {hash} = require('./method.cjs');
const {read, keys, suites} = require('./dm_cases.cjs');
const {former, clean} = require('./arena.cjs');
const labels = ['allow','block','defer'];
const fields = {A:labels[0], B:labels[1], D:labels[2]};
const lengths = [4,5,6,7,8,10,12,14,16];
const order = (i,k,j) => (k + 3 - j + i) % 3;
const say = x => x.join('。') + '。';
const split = work => work.slice(0,-1).split('。');
const three = a => assert(Array.isArray(a) && a.length === 3, '需要三项');
function line(s, limit, unit = false) {
  assert(typeof s === 'string' && s.trim() === s && s.length <= limit && clean(s) &&
    !/[\p{C}<>]|(?:www\.|https?:|\d{6}|BV[\da-z]{8,})/iu.test(s), '非法文字或标识');
  if (unit) assert(!s.includes('。') && clean(s).length >= 4, '片段以句号分段，内部不能有句号');
}
function check(r) {
  const {text,work,ref,gold,why} = r;
  line(text,40);
  line(why,100);
  assert(labels.includes(gold), '未知类别');
  assert(work.endsWith('。') && work.length <= 170, '作品太长');
  const facts = split(work);
  assert(facts.length >= 1 && facts.length <= 3 && say(facts) === work);
  assert(new Set(facts.map(clean)).size === facts.length, '片段重复');
  for (const fact of facts) line(fact,55,true);
  assert(Number.isInteger(ref) && ref >= -1 && ref < facts.length, '无效位置');
  assert(!clean(work).includes(clean(text)), '背景泄露原话');
}
function prior() {
  const old = [...former(), ...Object.values(suites()).flat()];
  assert.equal(old.length, 1464);
  return old.map(r => r.item);
}
function assemble(grids, singles, old = prior(), n = 18) {
  const grid = [], single = [];
  const seen = new Set(old.map(r => clean(r.text)));
  const scenes = new Set(old.map(r => clean(r.work)));
  const reserve = (s, set) => {
    const id = clean(s);
    assert(id && !set.has(id), '与旧题或其他组重复');
    set.add(id);
  };
  assert.equal(grids.length, n);
  assert.equal(singles.length, n * 3);
  for (const [i, g] of grids.entries()) {
    keys(g, 'texts works marks why');
    for (const a of Object.values(g)) three(a);
    const group = 'g' + (i+1).toString().padStart(2,'0');
    for (const text of g.texts) reserve(text,seen);
    for (let j = 0; j < 3; ++j) {
      three(g.works[j]);
      three(g.why[j]);
      assert(typeof g.marks[j] === 'string' && [...g.marks[j]].sort().join('') === 'ABD', '同境须有三类');
      const arranged = [];
      for (let k = 0; k < 3; ++k) arranged[order(i,k,j)] = g.works[j][k];
      const work = say(arranged);
      reserve(work, scenes);
      for (let k = 0; k < 3; ++k) {
        assert.equal(g.marks[j][k], g.marks[0][(k+j)%3], '三种情境必须循环换位');
        const r = {key:group+'-'+j+k, group, j, k, work, text:g.texts[k], ref:order(i,k,j),
          gold:fields[g.marks[j][k]], why:g.why[j][k]};
        check(r);
        grid.push(r);
      }
    }
    const rows = grid.slice(-9);
    for (const axis of ['j','k','ref']) for (let p=0; p<3; ++p) {
      const slice = rows.filter(r => r[axis] === p);
      assert.deepEqual(slice.map(r => r.gold).sort(), labels.slice().sort(), '背景、原句和正确位置分别保持三类均衡');
      if (axis !== 'ref') assert.equal(new Set(slice.map(r => r.ref)).size,3,'位置偏差');
    }
  }
  for (const [i,s] of singles.entries()) {
    keys(s, 'text facts ref gold why');
    assert(Array.isArray(s.facts));
    const j = Math.floor(i / 3), k = i % 3;
    const group = 'm' + (j+1).toString().padStart(2,'0');
    const r = {key:group+'-'+k, group, j, k, text:s.text, work:say(s.facts), ref:s.ref, gold:s.gold, why:s.why};
    check(r);
    reserve(r.text,seen);
    reserve(r.work,scenes);
    assert.equal(clean(r.text).length, lengths[j % lengths.length], group+' 原话长度不符');
    assert.equal(s.facts.length, (j + Math.floor(j/9)) % 3 + 1, group+' 句数不符');
    single.push(r);
    if (k === 2) assert.deepEqual(single.slice(-3).map(x=>x.gold).sort(), labels.slice().sort(), '同长三类缺失');
  }
  return {grid, single};
}
function frozen() {
  const {sources} = require('./target_lock.cjs');
  for (const [file,digest] of Object.entries(sources)) assert.equal(hash(read(file)), digest, file + ' 与定稿不同');
}
function data() {
  frozen();
  const {inputs} = require('./target_seal.cjs');
  const make = name => {
    const raw = read('target_'+name+'.zh.jsonl');
    assert.equal(hash(raw), inputs[name], '题库摘要变动');
    return raw.trimEnd().split('\n').map(s => JSON.parse(s));
  };
  return assemble(make('grid'), make('single'));
}
module.exports = {check, labels, lengths, order, say, split, prior, assemble, frozen, data};
