'use strict';
// OB-AI-031. Human preferences are not observed. This scores hypothetical goals only.
const assert=require('node:assert/strict');
const {hash}=require('./method.cjs');
const {read,keys}=require('./dm_cases.cjs');
const {kinds,collection}=require('./reading_data.cjs');
const {validate,literal,indices}=require('./reading_math.cjs')();
const model='69a0b846f4f116b5e6aabf9546ea6754d02264f3211a13a1bd69b31b8040749a';
const average=a=>a.reduce((x,y)=>x+y,0)/a.length;
function score(m,ref,order,feedback) {
  const find=tag=>ref.flatMap((v,i)=>tag===v?[i]:[]);
  const a=find('A'),b=find('B');
  const combinations=feedback?a.flatMap(i=>b.map(j=>[i,j])):[[-1,-1]];
  const result={pairs:0,bothDirections:0,top:0,hits:0,shared:0,perGoal:[0,0]};
  for(const [pos,neg] of combinations) {
    const ranks=[0,1].map(goal=>{
      const plus=goal?neg:pos, minus=goal?pos:neg;
      const row=indices(m,goal,feedback?[plus]:[],feedback?[minus]:[],order);
      assert(!row.includes(pos)&&!row.includes(neg));
      assert.equal(row.length,feedback?10:12);
      for(const i of row.slice(0,4)) {
        ++result.top;
        if(ref[i]==='X') ++result.shared;
        if(ref[i]==='X'||ref[i]==='AB'[goal]) {
          ++result.hits;
          ++result.perGoal[goal];
        }
      }
      return row;
    });
    for(const i of a) if(i!==pos) for(const j of b) if(j!==neg) {
      ++result.pairs;
      if(ranks[0].indexOf(i)<ranks[0].indexOf(j) && ranks[1].indexOf(j)<ranks[1].indexOf(i))
        ++result.bothDirections;
    }
  }
  assert.equal(result.pairs,feedback?144:16);
  return {...result,meanHits:4*result.hits/result.top,rate:result.bothDirections/result.pairs};
}
function compare(values) {
  // 18 independent clusters, paired by topic, 10000 bootstrap samples.
  const seed=20261226, draws=10000, distribution=[];
  let x=seed;
  const next=()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};
  for(let k=0;k<draws;++k) {
    let total=0;
    for(let i=0;i<values.length;++i) total+=values[Math.floor(next()*values.length)];
    distribution.push(total/values.length);
  }
  distribution.sort((a,b)=>a-b);
  return {mean:average(values),low:distribution[249],high:distribution[9749],draws,seed,
    improved:values.filter(x=>x>0).length,worse:values.filter(x=>x<0).length};
}
function parse(rows,raw) {
  const [header,...lines]=raw.trimEnd().split('\n').map(s=>JSON.parse(s));
  assert.deepEqual(header,{version:1,model});
  assert.equal(lines.length,rows.length);
  return lines.map((r,i)=>{
    keys(r,'id scores us');
    assert.equal(r.id,rows[i].id);
    assert(Number.isSafeInteger(r.us)&&r.us>0);
    validate(r.scores,12);
    return r;
  });
}
function group(row,record) {
  const {ref,topic}=row;
  const base=literal(topic), m=record.scores;
  const test=(matrix,order,feedback)=>score(matrix,ref,order,feedback);
  return {kind:topic.kind,title:topic.title,us:record.us,first:{
      original:test(m,'index',false),word:test(base,'direct',false),meaning:test(m,'direct',false),
    },remaining:{
      original:test(m,'index',true),word:test(base,'direct',true),meaning:test(m,'direct',true),
      wordExamples:test(base,'adapt',true),meaningExamples:test(m,'adapt',true),
    }};
}
function summarize(groups) {
  const total=f=>groups.reduce((v,r)=>v+f(r),0);
  const view=k=>Object.fromEntries(Object.keys(groups[0][k]).map(name=>{
    const sums=field=>total(r=>r[k][name][field]);
    const hits=sums('hits'),top=sums('top'),shared=sums('shared');
    const both=sums('bothDirections'),pairs=sums('pairs');
    return [name,{hits,top,shared,meanHits:4*hits/top,both,pairs,rate:both/pairs}];
  }));
  const first=view('first'),remaining=view('remaining');
  const diff=(k,b,a)=>compare(groups.map(g=>g[k][b].meanHits-g[k][a].meanHits));
  const delta={first:diff('first','meaning','word'),correction:diff('remaining','meaningExamples','meaning')};
  return {count:groups.length,us:total(r=>r.us),first,remaining,delta};
}
function report(groups) {
  const all=summarize(groups);
  const categories=Object.fromEntries(kinds.map(k=>[k,summarize(groups.filter(g=>g.kind===k))]));
  const reasons=[];
  if(all.delta.first.low<=0) reasons.push('first');
  if(all.delta.correction.low<=0) reasons.push('correction');
  if(all.remaining.meaningExamples.rate<=all.remaining.meaning.rate) reasons.push('direction');
  for(const [k,r] of Object.entries(categories)) {
    if(r.delta.correction.mean<0) reasons.push('drop.'+k);
  }
  return {all,categories,reasons,expand:!reasons.length,groups};
}
function sealed() {
  const raw=read('runs/reading.jsonl');
  assert.equal(hash(raw),require('./reading_seal.cjs').recording);
  return raw;
}
function replay(raw=sealed()) {
  const rows=collection(), recorded=parse(rows,raw);
  return report(rows.map((r,i)=>group(r,recorded[i])));
}
module.exports={model,score,compare,parse,group,summarize,report,sealed,replay};
if(require.main===module) {
  const args=process.argv.slice(2);
  assert(args.length===0 || args.length===1&&args[0]==='--json' ||
    args.length===2 && args[0]==='score' && args[1].endsWith('.jsonl'));
  const r=replay(args.length===2?require('node:fs').readFileSync(args[1],'utf8'):undefined);
  if(args.length) console.log(JSON.stringify(r));
  else {
    for(const [label,v] of Object.entries({全部:r.all,...r.categories})) {
      console.log(label,v.count,'个话题 · 每四条中命中的平均数 / 双向成功对数');
      for(const part of ['first','remaining']) for(const [k,x] of Object.entries(v[part])) {
        console.log(part,k,x.meanHits.toFixed(3),x.both+'/'+x.pairs);
      }
      console.log('配对差',v.delta);
    }
    console.log('扩大离线研究',r.expand,r.reasons.join(' '));
  }
}
