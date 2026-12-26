'use strict';
// OB-AI-029. Secondary attribution comparisons. No per-phrase rules or blocked terms.
const assert = require('node:assert/strict');
const {interpret, hash} = require('./method.cjs');
const {keys, read} = require('./dm_cases.cjs');
const {clean} = require('./arena.cjs');
const {layout,deck} = require('./target_method.cjs');
const {split,data} = require('./target_data.cjs');
const {score,compare} = require('./metrics.cjs');
const {parse,entire,grounding,decide} = require('./target_score.cjs');
const expected = '69a0b846f4f116b5e6aabf9546ea6754d02264f3211a13a1bd69b31b8040749a';
function key({text,work}) {
  const parts=split(work);
  return {id:hash(JSON.stringify([text,...parts])),text,parts};
}
function manifest(suites) {
  const items=Object.values(suites).flat().map(key);
  assert.equal(new Set(items.map(r=>r.id)).size,items.length);
  return items.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
function overlap(s,t) {
  const x=new Set(clean(s)), y=new Set(clean(t));
  return Array.from(x).filter(c=>y.has(c)).length / new Set([...x,...y]).size;
}
function index(v) {
  assert(Array.isArray(v) && v.length && Array.from(v).every(x=>Number.isFinite(x)&&Math.abs(x)<=1+1e-10));
  const top=Math.max(...v), i=v.indexOf(top);
  return i===v.lastIndexOf(top)?i:-1;
}
function links(suites,raw) {
  const [header,...values]=raw.trimEnd().split('\n').map(s=>JSON.parse(s));
  assert.deepEqual(header,{version:1, model:expected});
  const items=manifest(suites);
  assert.equal(items.length,values.length);
  const map=new Map();
  let us=0;
  for(const [i,row] of values.entries()) {
    const {text,parts,id}=items[i];
    keys(row,'id us whole token');
    assert(row.id===id && row.whole.length===parts.length && row.token.length===parts.length);
    assert(Number.isSafeInteger(row.us) && row.us>0);
    map.set(id,{whole:index(row.whole),token:index(row.token),character:index(parts.map(s=>overlap(text,s))), us:row.us});
    us+=row.us;
  }
  assert(Number.isSafeInteger(us));
  return {map,us};
}
function analyze(rows,cross,saved,map,name) {
  const selections = new Map(), complete = new Map();
  let calls=0, total=0;
  const detail=rows.map(r=>{
    const picked=map.get(key(r).id), ref=picked[name];
    const q=layout(r);
    const {actions}=decide(r,saved,cross);
    const result=ref===-1 ? null : saved.get(q.each[ref].id);
    const routed=result?interpret(result.scores).decision:'defer';
    const us=(name==='character'?0:picked.us)+(result?.us||0);
    calls+=Number(Boolean(result));
    total+=us;
    selections.set(r.key,routed);
    complete.set(r.key,actions.full);
    return {key:r.key,pointers:[ref],ref,actions:{routed,given:actions.given},us};
  });
  const {accuracy,falsePositiveRate,recall,unsafeDefer,confusion,groupAccuracy}=score(rows,selections);
  const axes=cross?{sameText:entire(rows,selections,'k'),sameWork:entire(rows,selections,'j'),groupAccuracy}:{};
  return {accuracy,falsePositiveRate,recall,unsafeDefer,confusion,...axes,calls,total,
    comparedToFull:compare(rows,complete,selections),grounding:grounding(rows,detail),detail};
}
function results(suites,raw,scored,model) {
  const {map,us}=links(suites,raw);
  const {saved}=parse(scored,deck(suites),model);
  const out={model,us};
  for(const [name,rows] of Object.entries(suites)) {
    out[name]=Object.fromEntries(['whole','token','character'].map(m=>[m,analyze(rows,name==='grid',saved,map,m)]));
  }
  return out;
}
function replay() {
  const suites=data();
  const {recordings}=require('./target_seal.cjs');
  const saved=name=>{
    const raw=read('runs/target-'+name+'.jsonl');
    assert.equal(hash(raw),recordings[name]);
    return raw;
  };
  const raw=saved('links');
  return ['2b','4b'].map(m=>results(suites,raw,saved(m),m));
}
module.exports = {expected,key,manifest,overlap,index,links,analyze,results,replay};
if(require.main===module) {
  const args=process.argv.slice(2);
  if(args.length===1 && args[0]==='manifest') console.log(JSON.stringify(manifest(data())));
  else if(args.length===1 && args[0]==='--json') console.log(JSON.stringify(replay()));
  else if(args.length===3 && args[0]==='score' && ['2b','4b'].includes(args[1])) {
    const file=require('node:fs');
    const input=file.readFileSync(args[2],'utf8');
    console.log(JSON.stringify(results(data(),input,read('runs/target-'+args[1]+'.jsonl'),args[1])));
  } else throw Error('请参照 TARGET.md');
}
