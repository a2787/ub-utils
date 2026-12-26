'use strict';
// OB-AI-036. Paired contrasts retain whole clips and both sides of each substitution.
const assert=require('node:assert/strict');
const {read,keys}=require('./dm_cases.cjs');
const {hash}=require('./method.cjs');
const {expected}=require('./target_links.cjs');
const {data,pairKey,manifest,scenarios}=require('./timeline_data.cjs');
const {read:match,value}=require('./timeline_math.cjs')(require('./reading_math.cjs'));
function parse(list,raw){
  const [header,...rows]=raw.trimEnd().split('\n').map(s=>JSON.parse(s));
  assert.deepEqual(header,{version:1,model:expected});
  const pairs=manifest(list),values=new Map();
  let us=0;
  assert.equal(rows.length,pairs.length);
  for(const [i,row] of rows.entries()){
    keys(row,'id score us');
    assert.equal(row.id,pairs[i].id,'顺序错误');
    assert(Number.isSafeInteger(row.us)&&row.us>0);
    us+=row.us;
    values.set(row.id,value(row.score));
  }
  assert(Number.isSafeInteger(us));
  return {values,us};
}
const rotate=(a,n)=>a.slice(n).concat(a.slice(0,n));
const index=(ref,n)=>ref<0?-1:(ref+3-n)%3;
function cases(clip,values){
  return scenarios(clip).map(item=>{
    const {parts,text,ref}=item;
    const scores=parts.map(s=>values.get(pairKey(text,s)));
    const steps=[0,1,2].map(i=>{
      const {choices}=match(text,rotate(parts,i),rotate(scores,i));
      return {ref:index(ref,i),choices};
    });
    for(const [name,original] of Object.entries(steps[0].choices)) if(name!=='recent'){
      for(const [i,row] of steps.entries()) assert.equal(row.choices[name],index(original,i),'换序改变了选择');
    }
    return {...item,scores,steps};
  });
}
// Keep three rotations as integers until reporting. Each trial counts once.
function counts(rows,name){
  const m={right:0,wrong:0,skip:0,missing:0,unknown:0,both:0,bySlot:[0,0,0]};
  for(const row of rows) for(const [i,step] of row.steps.entries()){
    const pick=step.choices[name];
    if(row.kind!=='full'){
      if(pick!==-1) ++m[row.kind];
    } else if(pick===step.ref){
      ++m.right;
      ++m.bySlot[step.ref];
      const partner=rows.find(r=>r.kind==='missing'&&r.j===row.j);
      if(partner.steps[i].choices[name]===-1) ++m.both;
    } else ++m[pick===-1?'skip':'wrong'];
  }
  assert.equal(m.right+m.skip+m.wrong,9);
  return m;
}
function contrast(a,b){
  const deltas=a.map((x,i)=>x.both-b[i].both);
  const reps=10000,seed=20261226,n=a.length;
  let state=seed;
  const draw=()=>{
    state^=state<<13;state^=state>>>17;state^=state<<5;
    return Math.floor((state>>>0)/4294967296*n);
  };
  const draws=Array.from({length:reps},()=>{
    let sum=0;
    for(let i=0;i<n;++i) sum+=deltas[draw()];
    return sum/(9*n);
  }).sort((x,y)=>x-y);
  const delta=deltas.reduce((x,y)=>x+y,0)/(9*n);
  return {delta,lo:draws[249],hi:draws[9749],groups:n,reps,seed};
}
function aggregate(total){
  const result={};
  for(const key of ['right','wrong','skip','missing','unknown','both'])
    result[key]=total.reduce((s,row)=>s+row[key],0)/3;
  result.bySlot=[0,1,2].map(i=>total.reduce((s,row)=>s+row.bySlot[i],0));
  return result;
}
function evaluate(list,raw){
  assert.equal(list.length,24);
  const {us,values}=parse(list,raw);
  const clips=list.map(x=>cases(x,values));
  const names=Object.keys(clips[0][0].steps[0].choices);
  const totals=Object.fromEntries(names.map(name=>[name,clips.map(c=>counts(c,name))]));
  const table=Object.fromEntries(names.map(name=>[name,aggregate(totals[name])]));
  const {right,wrong,missing,unknown,bySlot}=table.meaning;
  const vsLetters=contrast(totals.meaning,totals.letters);
  const vsLevel=contrast(totals.meaning,totals.level);
  const checks={right:right>=36,wrong:wrong<=4,missing:missing<=7,unknown:unknown<=2,
    bySlot:new Set(bySlot).size===1,letters:vsLetters.lo>0,level:vsLevel.lo>0};
  return {table,vsLetters,vsLevel,checks,pass:Object.values(checks).every(Boolean),us};
}
function recording(){
  const raw=read('runs/timeline.jsonl');
  assert.equal(hash(raw),require('./timeline_seal.cjs').recording,'录制变更');
  return raw;
}
module.exports={parse,rotate,index,cases,counts,contrast,aggregate,evaluate,recording};
if(require.main===module){
  const args=process.argv.slice(2);
  assert(args.length<=1,'timeline_score.cjs [录制.jsonl]');
  const raw=args.length?require('node:fs').readFileSync(args[0],'utf8'):recording();
  console.log(JSON.stringify(evaluate(data(),raw),null,2));
}
