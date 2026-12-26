'use strict';
// OB-AI-036. Artificial labels A/B/C below stand in for vectors, not recorded results.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const math=require('./timeline_math.cjs')(require('./reading_math.cjs'));
const {manifest,pairKey,scenarios,validate}=require('./timeline_data.cjs');
const {parse,aggregate,counts,cases,evaluate,contrast}=require('./timeline_score.cjs');
const {calibration}=require('./timeline_dev.cjs');
const {expected:model}=require('./target_links.cjs');
const seq=n=>Array.from({length:n},(_,i)=>i);
const unit=i=>seq(512).map(x=>Number(x===i));
const fake=index=>({
  title:'组号'+index,
  scenes:['甲乙丙丁戊己庚辛','壬癸一二三四五六','红橙黄绿青蓝紫白','春夏秋冬早中晚夜'].map(s=>s+index),
  lines:['红橙甲字','壬癸丁字','黄绿戊字','假设未明'].map(s=>s+index),
  why:['甲乙丙丁戊己庚辛','一二三四五六七八','红橙黄绿青蓝紫白','春夏秋冬早中晚夜']
});
function mock(n=24){
  const list=validate(seq(n).map(fake),[],n), rows=manifest(list);
  const right=new Set(list.flatMap(({scenes,lines})=>lines.slice(0,3).map((s,i)=>pairKey(s,scenes[i]))));
  const raw=[{version:1,model},...rows.map(({id})=>({id,score:right.has(id)?0.56:0.5,us:1}))]
    .map(r=>JSON.stringify(r)).join('\n')+'\n';
  return {list,raw};
}
test('锁定 24 组人工合成场景，360 对输入不带标注、时间和相邻问题',()=>{
  const rows=require('./timeline_data.cjs').data();
  assert.equal(rows.length,24);
  assert.equal(rows.flatMap(scenarios).length,168);
  const input=manifest(rows);
  assert.equal(input.length,360);
  for(const [i,r] of input.entries()){
    assert.deepEqual(Object.keys(r).sort(),['id','part','text']);
    assert(i===0||input[i-1].id<r.id);
    assert.equal(r.id,require('node:crypto').createHash('sha256').update(JSON.stringify([r.text,r.part])).digest('hex'));
  }
});
test('029 开发集只移除一次，成本和 4 组参数固定',()=>{
  const t=calibration();
  assert.deepEqual(Object.values(t).map(x=>[x.ok,x.wrong,x.points]),
    [[131,1,127],[97,2,89],[133,2,125],[114,4,98]]);
});
test('相似度、领先与平分独立验证，刚好达到门槛才能选',()=>{
  const run=v=>math.choose(math.first(v),math.pins.meaning);
  assert.equal(run([56000,50000,49000]),0);
  assert.equal(run([55999,0,0]),-1);
  assert.equal(run([56000,50001,0]),-1);
  assert.equal(run([99999,99999]),-1);
  assert.equal(run([0,70000]),1);
  for(const v of [[],[70000],[1,2,3,4],[0,NaN],[100001,0],Array(3)]) assert.throws(()=>run(v));
  assert.equal(math.cosine(unit(0),unit(1)),0);
  assert.equal(math.cosine(unit(0),unit(0)),100000);
  assert.equal(math.cosine(unit(2).map(v=>v*-3),unit(2)),-100000);
  for(const v of [[],unit(-1),[NaN,...unit(0).slice(1)]]) assert.throws(()=>math.cosine(unit(0),v));
});
test('三段始终可见，抽换只动一个时间点。不把泛指和同句移位计作独立新证据',()=>{
  const {list,raw}=mock(),row=list[0];
  const q=scenarios(row);
  assert.equal(q.length,7);
  assert.equal(q.at(-1).kind,'unknown');
  for(let j=0;j<3;++j){
    const a=q[2*j],b=q[2*j+1];
    assert.equal(a.text,b.text);
    assert.equal(a.ref,j);
    assert.equal(b.ref,-1);
    assert.deepEqual(b.parts,a.parts.map((s,i)=>i===j?row.scenes[3]:s));
  }
  const calls=manifest(list);
  assert.equal(calls.length,360);
  for(const r of calls) assert.deepEqual(Object.keys(r).sort(),['id','part','text']);
  const {values}=parse(list,raw);
  const steps=cases(row,values);
  assert.equal(counts(steps,'meaning').both,9);
  const {table,checks,pass,vsLevel}=evaluate(list,raw);
  assert.deepEqual(table.meaning,{right:72,wrong:0,skip:0,missing:0,unknown:0,both:72,bySlot:[72,72,72]});
  assert.deepEqual(table.recent,{right:24,wrong:48,skip:0,missing:72,unknown:24,both:0,bySlot:[0,0,72]});
  assert.equal(table.none.skip,72);
  assert.equal(vsLevel.delta,0);
  assert.equal(checks.level,false);
  assert.equal(pass,false);
});
test('错配、额外答案、畸形数据与越界摘要均不能回放',()=>{
  const {list,raw}=mock(1);
  const [header,...rows]=raw.trim().split('\n').map(JSON.parse);
  assert.throws(()=>validate(list,[list[0].lines[0]],1));
  assert.throws(()=>validate([{...list[0],ref:1}],[],1));
  for(const patch of [{score:1.1},{score:null},{us:1.2},{id:rows[1].id},{why:'x'}]){
    const bad=[header,{...rows[0],...patch},...rows.slice(1)].map(v=>JSON.stringify(v)).join('\n');
    assert.throws(()=>parse(list,bad));
  }
  assert.throws(()=>parse(list,raw.trim().split('\n').slice(0,-1).join('\n')));
  assert.throws(()=>parse(list,raw.replace(model,'bad')));
});
test('不放大换序样本量，按场景配对计算双端差的区间',()=>{
  const a=[{both:9},{both:0}],b=[{both:0},{both:9}];
  const {delta,lo,hi,groups}=contrast(a,b);
  assert.deepEqual([delta,lo,hi,groups],[0,-1,1,2]);
  const {list,raw}=mock(1);
  const top=cases(list[0],parse(list,raw).values);
  assert.equal(aggregate([counts(top,'recent')]).right,1);
});
