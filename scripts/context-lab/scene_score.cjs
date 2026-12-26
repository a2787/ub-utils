'use strict';
// Preserve the original order for scoring. Hide the expected index from all calls.
const assert=require('node:assert/strict');
const {hash}=require('./method.cjs');
const {read}=require('./dm_cases.cjs');
const {data}=require('./scene_data.cjs');
const {modes,pick,deck}=require('./scene_method.cjs');
const {scenarios}=require('./timeline_data.cjs');
const {parse,sha,digest}=require('./target_score.cjs');
const {cases,counts,aggregate,contrast,index,parse:load,recording}=require('./timeline_score.cjs');

function sample(clip,values,get){
  const base=cases(clip,values);
  return scenarios(clip).map((row,i)=>{
    const o=Object.fromEntries(modes.map(k=>[k,pick(row,k,get)]));
    const steps=base[i].steps.map(({ref,choices},slot)=>{
      const out={meaning:choices.meaning};
      for(const k of modes){
        const {same,orders}=o[k];
        out[k]=index(same,slot);
        // Repeat each single order in its original coordinates to use the same
        // denominator. These are alternative views, never additional samples.
        for(const [j,v] of orders.entries()) out[k+j]=index(v,slot);
      }
      return {ref,choices:out};
    });
    return {...row,o,steps};
  });
}
function gate(t,vsOriginal,vsMeaning){
  const q=t.detail,s=t.original;
  const checks={right:q.right>=36,wrong:q.wrong<=4,missing:q.missing<=7,unknown:q.unknown<=2,
    vsOriginal:vsOriginal.lo>0,vsMeaning:vsMeaning.lo>0,
    fullSafety:q.wrong<=s.wrong,missingSafety:q.missing<=s.missing,unknownSafety:q.unknown<=s.unknown};
  return {checks,pass:Object.values(checks).every(Boolean)};
}
function report(clips){
  assert.equal(clips.length,24);
  const names=Object.keys(clips[0][0].steps[0].choices);
  const cost={},shifts={};
  for(const k of modes){
    const all=clips.flat().map(r=>r.o[k]);
    shifts[k]=all.filter(v=>v.changed).length;
    const median=rows=>{
      const times=rows.sort((a,b)=>a-b);
      return (times[83]+times[84])/2;
    };
    cost[k]={medianUs:median(all.map(v=>v.us.reduce((a,b)=>a+b,0))),
      firstUs:median(all.map(v=>v.us[0])),totalUs:all.flatMap(v=>v.us).reduce((a,b)=>a+b,0)};
  }
  const groups=Object.fromEntries(names.map(k=>[k,clips.map(c=>counts(c,k))]));
  const table=Object.fromEntries(names.map(k=>[k,aggregate(groups[k])]));
  const vsOriginal=contrast(groups.detail,groups.original);
  const vsMeaning=contrast(groups.detail,groups.meaning);
  return {table,shifts,cost,vsOriginal,vsMeaning,...gate(table,vsOriginal,vsMeaning)};
}
function evaluate(sets,raw,semantic,model){
  const jobs=deck(sets);
  const {saved,total}=parse(raw,jobs,model);
  const result={model,total};
  for(const name of ['prior','fresh']){
    const rows=sets[name];
    const {values,us}=load(rows,semantic[name]);
    const clips=rows.map(c=>sample(c,values,id=>saved.get(id)));
    result[name]={...report(clips),semanticUs:us};
  }
  result.advance=result.fresh.pass;
  return result;
}
function source(name){
  const h=require('./scene_seal.cjs').recordings[name];
  const raw=read('runs/scene-'+name+'.jsonl');
  assert.equal(hash(raw),h,'录制变化 '+name);
  return raw;
}
function replay(model){
  assert(Object.hasOwn(sha,model));
  const sets=data();
  assert.equal(digest(deck(sets)),require('./scene_seal.cjs').recipe);
  return evaluate(sets,source(model),{prior:recording(),fresh:source('links')},model);
}
module.exports={sample,gate,report,evaluate,source,replay};
if(require.main===module){
  const args=process.argv.slice(2);
  assert(!args.length || args.length===1&&Object.hasOwn(sha,args[0]));
  console.log(JSON.stringify((args.length?args:['2b','4b']).map(replay),null,2));
}
