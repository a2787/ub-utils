'use strict';
// OB-AI-031. 人工合成，不读取平台或用户反馈。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {kinds,validate,manifest,order}=require('./reading_data.cjs');
const m=require('./reading_math.cjs')();
const {model,parse,score,group,report,compare}=require('./reading_score.cjs');

function demo() {
  return kinds.map((kind,k)=>({
    kind,title:'合成练习'+k,goals:['找出本次做法'+k,'寻找作者经历'+k],
    items:[...'AAAABBBBXXOO'].map((tag,i)=>['内容'+k+'组'+i,k===1?'这是上文'+i:'',tag]),
  }));
}
test('新话题按六组一类封存，模型只读 252 段文字，旧 1680 条不入题',()=>{
  const {collection,fingerprint}=require('./reading_data.cjs');
  const rows=collection(),list=manifest(rows);
  assert.equal(rows.length,18);
  assert.equal(list.flatMap(t=>t.strings).length,252);
  assert.equal(fingerprint(list),'a6fd08e9ddc76dea160eb072bdf60d2bd63df8a29e68d83f57c7ea8e59854b5d');
  for(const t of rows) assert(t.topic.items.every(x=>x.length===2));
  assert.equal(rows.flatMap(({topic})=>topic.items.filter(([,v])=>v)).length,54);
});
const ref=[...'AAAABBBBXXOO'];
const identical=()=>Array.from({length:12},()=>Array(12).fill(100000));
function matrix() {
  const goals=['A','B'].map(t=>ref.map(v=>v===t?90000:v==='X'?80000:60000));
  return {goals,peers:identical()};
}
test('同一组按可见文本重排，换标和倒序都不能改动编码输入',()=>{
  const d=demo(),list=validate(d,[],1),asked=manifest(list);
  for(const t of d) t.items=t.items.reverse().map(([s,p,k])=>[s,p,k==='A'?'B':k==='B'?'A':k]);
  assert.deepEqual(manifest(validate(d,[],1)),asked);
  assert(asked[0].strings[0].startsWith(m.instruction));
  assert(asked[1].strings.slice(2).every(s=>s.includes('\n')));
  assert(asked[0].strings.slice(2).every(s=>!s.includes('\n')));
  assert.deepEqual(Object.keys(asked[0]),['id','strings']);
  assert.throws(()=>validate(d,[d[0].items[0][0]],1));
  d[2].items[0][1]='伪上文';
  assert.throws(()=>validate(d,[],1));
});
test('两种相反阅读目的，举例及原序的各自分母和可选条目',()=>{
  const x=matrix();
  assert.equal(score(x,ref,'direct',false).hits,8);
  assert.equal(score(x,ref,'direct',false).bothDirections,16);
  const result=score(x,ref,'adapt',true);
  assert.deepEqual([result.hits,result.top,result.pairs,result.bothDirections,result.shared],[128,128,144,144,32]);
  assert.equal(score(x,ref,'index',true).bothDirections,0);
  assert.equal(score(x,ref,'index',false).meanHits,2);
  const row=order(demo()[1]);
  const seq=m.indices(m.literal(row.topic),0,[0,1],[4,5]);
  assert.equal(seq.length,8);
  assert(!seq.some(i=>[0,1,4,5].includes(i)));
});
test('多看与少看的均值只改变未选部分，相等时沿用原序',()=>{
  const x=matrix();
  x.goals[0].fill(0);
  x.peers[3][0]=x.peers[0][3]=0;
  x.peers[2][1]=x.peers[1][2]=0;
  assert.deepEqual(m.indices(x,0,[0],[1]).slice(0,2),[2,4]);
  assert.deepEqual(m.indices(x,0,[1],[0]).slice(0,2),[3,4]);
  assert.equal(m.indices(x,0,[0],[1]).at(-1),3);
  assert.deepEqual(m.indices(x,0,[1],[0],'direct').slice(0,2),[2,3]);
  assert.equal(m.indices(x,0,[0,1],[])[0],4);
  assert.throws(()=>m.rank(x,0,[0],[0]));
  assert.throws(()=>m.rank(x,0,[12]));
  assert.throws(()=>m.rank(x,2));
  assert.equal(m.characters('古 字','字。画！'),1/3);
});
test('向量、量化和记录必须有界、完整、一一对应',()=>{
  const v=k=>Array.from({length:512},(_,i)=>Number(i===k));
  const x=m.semantic([v(0),v(1),v(1),v(0)]);
  assert.deepEqual(m.validate(x,2).goals,[[0,100000],[100000,0]]);
  assert.throws(()=>m.semantic([v(0),[NaN]]));
  assert.throws(()=>m.semantic([v(512)]));
  const items=validate(demo(),[],1);
  const recorded=items.map(({id})=>({id,scores:matrix(),us:1}));
  const raw=()=>[{model,version:1},...recorded].map(r=>JSON.stringify(r)).join('\n')+'\n';
  assert.equal(parse(items,raw()).length,3);
  const g=report(items.map((r,i)=>group(r,recorded[i])));
  assert(!g.expand && g.reasons.includes('correction'));
  recorded.reverse();
  assert.throws(()=>parse(items,raw()));
  recorded.reverse();
  recorded[0].scores.peers[0][9]=-350;
  assert.throws(()=>parse(items,raw()));
});
test('十八话题封存回放分母固定，改善方向与举例净增益分开报告',()=>{
  const {records}=require('./reading.cjs');
  const deck=records();
  for(const r of deck) {
    assert.deepEqual(Object.keys(r),['topic','scores']);
    assert.deepEqual(Object.keys(r.topic),['kind','title','goals','items']);
    assert(r.topic.items.every(t=>t.length===2));
  }
  const r=require('./reading_score.cjs').replay(),s=r.all;
  assert.equal(r.expand,false);
  assert.deepEqual(r.reasons,['correction','drop.帖子']);
  const take=x=>[x.hits,x.top,x.both,x.pairs,x.shared];
  assert.deepEqual(take(s.first.word),[106,144,156,288,34]);
  assert.deepEqual(take(s.first.meaning),[119,144,170,288,40]);
  assert.deepEqual(take(s.remaining.meaning),[1824,2304,1530,2592,718]);
  assert.deepEqual(take(s.remaining.meaningExamples),[1845,2304,1882,2592,651]);
  assert(s.delta.first.low>0&&s.delta.correction.low<0&&s.delta.correction.high>0);
  const choose=(k,a,b,method)=>m.indices(deck[k].scores,0,[a-1],[b-1],method).slice(0,4).map(x=>x+1);
  assert.deepEqual(choose(0,8,3,'direct'),[10,7,9,1]);
  assert.deepEqual(choose(0,8,3,'adapt'),[10,7,11,1]);
  assert.deepEqual(choose(5,2,8,'direct'),[10,12,6,3]);
  assert.deepEqual(choose(5,2,8,'adapt'),[9,12,3,11]);
});
test('重抽按整话题成对，恒定差值区间不膨胀',()=>{
  const a=compare(Array(18).fill(-.25));
  assert.equal(a.low,-.25);
  assert.equal(a.high,-.25);
  assert.equal(a.worse,18);
  assert.equal(a.draws,10000);
});
