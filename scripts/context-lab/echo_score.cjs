'use strict';
// OB-AI-039. Pair inference operates only on the visible lines of the current scene.
// Keep every line available to the reader. No hidden text or punitive output.
const assert=require('node:assert/strict');
const {hash}=require('./method.cjs');
const {read,keys}=require('./dm_cases.cjs');
const {compare,model}=require('./reading_score.cjs');
const {characters}=require('./reading_math.cjs')();
const {idOf,manifest,pairs,all,data}=require('./echo_data.cjs');
const nli='27c39e884c14b03cf46cfc5485971b6db70ff330220d93dfe729c63fde43af0e';
const header={version:1,semantic:model,nli};
const methods=['exact','char','cos','forward','mutual','witness'];
const triple=(v,check)=>Array.isArray(v)&&v.length===3&&Array.from(v).every(check);
const integer=x=>Math.round(x*100000);
function parse(rows,raw){
  assert(typeof raw==='string'&&raw.endsWith('\n')&&raw.length<1200000);
  const [first,...values]=raw.replace(/\r\n/g,'\n').slice(0,-1).split('\n').map(x=>JSON.parse(x));
  assert.deepEqual(first,header);
  const probes=manifest(rows);
  assert.equal(values.length,probes.length);
  const scores=new Map(),us=[0,0,0];
  for(const [i,v] of values.entries()){
    keys(v,'id cos fwd rev us');
    assert.equal(v.id,probes[i].id,'顺序或输入不同');
    assert(Number.isFinite(v.cos)&&Math.abs(v.cos)<=1);
    for(const x of [v.fwd,v.rev]) assert(triple(x,t=>Number.isFinite(t)&&Math.abs(t)<1e5));
    assert(triple(v.us,t=>Number.isSafeInteger(t)&&t>0));
    v.us.forEach((t,j)=>{us[j]+=t;});
    scores.set(v.id,v);
  }
  assert(us.every(Number.isSafeInteger));
  return {scores,us};
}
const margin=([yes,neutral,no])=>yes-Math.max(neutral,no);
const relation=x=>margin(x)>0?'yes':x[2]>Math.max(x[0],x[1])?'no':'maybe';
function evidence(lines,scores,a,b){
  const key=idOf(lines[Math.min(a,b)],lines[Math.max(a,b)]);
  const v=scores.get(key);
  assert(v,'没有此配对的推断');
  const [f,r]=a<b?[v.fwd,v.rev]:[v.rev,v.fwd];
  return {a,b,char:integer(characters(lines[a],lines[b])),cos:integer(v.cos),
    ab:relation(f),ba:relation(r),forward:margin(f),mutual:Math.min(margin(f),margin(r))};
}
function vetoes(ids,rel,a,b){
  const conflict=(x,y)=>(x==='yes'&&y==='no')||(y==='yes'&&x==='no');
  return ids.filter(i=>i!==a&&i!==b&&
    (conflict(rel(a,i),rel(b,i))||conflict(rel(i,a),rel(i,b))));
}
// Accept a connected component only if it is complete. Never infer a missing edge.
function complete(ids,edges){
  const adj=new Map(ids.map(i=>[i,new Set()]));
  for(const [a,b] of edges){adj.get(a).add(b);adj.get(b).add(a);}
  const group=new Map(),done=new Set();
  for(const i of ids){
    if(done.has(i)) continue;
    const part=new Set([i]);
    for(const v of part) for(const k of adj.get(v)) part.add(k);
    const ok=[...part].every(v=>adj.get(v).size===part.size-1);
    for(const v of part){
      done.add(v);
      group.set(v,ok?i:v);
    }
  }
  return (a,b)=>group.get(a)===group.get(b);
}
function decide(lines,scores,ids){
  const options=pairs(ids).map(([a,b])=>evidence(lines,scores,a,b));
  const graph=new Map(ids.map(a=>[a,new Map()]));
  for(const {a,b,ab,ba} of options){graph.get(a).set(b,ab);graph.get(b).set(a,ba);}
  const rel=(i,j)=>graph.get(i).get(j);
  for(const v of options){
    const {a,b,ab,ba}=v,same=ab==='yes'&&ba==='yes';
    v.veto=same?vetoes(ids,rel,a,b):[];
    v.links=[lines[a]===lines[b],v.char>=50000,v.cos>=80000,ab==='yes',same,same&&!v.veto.length];
  }
  const groups=methods.map((_,i)=>complete(ids,options.filter(v=>v.links[i]).map(v=>[v.a,v.b])));
  for(const v of options) v.grouped=groups.map(g=>g(v.a,v.b));
  return {ids,pairs:options};
}
const shared=role=>role==='core'||role==='echo';
function group(row,scores){
  const {lines,roles}=row;
  // Join synthetic reference labels only after all inference is complete.
  const view=ids=>{
    const screen=decide(lines,scores,ids);
    for(const v of screen.pairs) v.ref=shared(roles[v.a])&&shared(roles[v.b]);
    return screen;
  };
  const missing=all.filter(i=>shared(roles[i])).map(i=>view(all.filter(j=>i===j||!shared(roles[j]))));
  return {...row,views:{full:view(all),reverse:view([...all].reverse()),missing}};
}
function count(row,i,field='grouped'){
  const {roles,views:{full,reverse,missing}}=row;
  const s={hit:0,wrong:0,oppose:0,more:0,other:0,different:0,empty:0,flip:0};
  const selected=v=>v[field][i];
  for(const v of full.pairs){
    const inv=reverse.pairs.find(p=>v.a===p.b&&v.b===p.a);
    if(selected(v)!==selected(inv)) ++s.flip;
    if(!selected(v)) continue;
    if(v.ref) ++s.hit;
    else{
      ++s.wrong;
      const out=[roles[v.a],roles[v.b]].filter(x=>!shared(x));
      ++s[out.length===1?out[0]:'different'];
    }
  }
  s.empty=missing.filter(r=>r.pairs.some(selected)).length;
  s.full=Number(s.hit===3&&!s.wrong);
  s.joint=Number(s.full&&!s.empty);
  return s;
}
function best(group,key){
  const xs=group.views.full.pairs;
  const hi=Math.max(...xs.map(v=>v[key]));
  const wins=xs.filter(v=>v[key]===hi);
  return {tie:Number(wins.length>1),hit:Number(wins.length===1&&wins[0].ref)};
}
const add=rows=>Object.fromEntries(Object.keys(rows[0]).map(k=>[k,rows.reduce((a,v)=>a+v[k],0)]));
function gate(v,mutual,cos,forward){
  const checks={joint:v.joint>=18,vsSemantic:cos.low>0,vsSingle:forward.low>0,
    vsMutual:v.joint>mutual.joint&&v.hit>=mutual.hit,
    protected:v.oppose===0&&v.more===0&&v.other===0&&v.different<=1,
    noRepeats:v.empty<=1,reverse:v.flip===0};
  return {checks,pass:Object.values(checks).every(Boolean)};
}
function report(list){
  assert.equal(list.length,36);
  const by=field=>methods.map((_,i)=>list.map(r=>count(r,i,field)));
  const per=by('grouped');
  const summary=per.map(add),direct=by('links').map(add);
  const top=Object.fromEntries(['char','cos','forward','mutual'].map(k=>[k,add(list.map(r=>best(r,k)))]));
  const mutual=summary[4],witness=summary[5];
  const deltas=Object.fromEntries([1,2,3,4].map(i=>[methods[i],
    compare(per[5].map((r,j)=>r.joint-per[i][j].joint))]));
  const changes={lost:0,gained:0,prevented:0,introduced:0,vetoRight:0,vetoWrong:0};
  for(const {views:{full}} of list) for(const v of full.pairs){
    if(v.veto.length) ++changes[v.ref?'vetoRight':'vetoWrong'];
    if(v.grouped[4]!==v.grouped[5])
      ++changes[v.ref?(v.grouped[4]?'lost':'gained'):(v.grouped[4]?'prevented':'introduced')];
  }
  assert.equal(witness.hit-mutual.hit,changes.gained-changes.lost);
  assert.equal(witness.wrong-mutual.wrong,changes.introduced-changes.prevented);
  return {methods,summary,direct,top,deltas,changes,...gate(witness,mutual,deltas.cos,deltas.forward)};
}
function evaluate(rows,raw){
  const {scores,us}=parse(rows,raw);
  const list=rows.map(row=>group(row,scores));
  return {list,stats:{us,pairs:scores.size,...report(list)}};
}
function recording(){
  const raw=read('runs/echo.jsonl');
  assert.equal(hash(raw),require('./echo_seal.cjs').recording,'录制变化');
  return raw;
}
const replay=()=>evaluate(data(),recording());
module.exports={methods,header,parse,evidence,relation,vetoes,complete,decide,group,count,best,gate,report,evaluate,recording,replay};
if(require.main===module){
  const fs=require('node:fs');
  const args=process.argv.slice(2);
  assert(!args.length||args.length===2&&args[0]==='score'&&args[1].endsWith('.jsonl')&&
    fs.statSync(args[1]).size<1200000);
  const {stats}=args.length?evaluate(data(),fs.readFileSync(args[1],'utf8')):replay();
  console.log(JSON.stringify(stats,null,2));
}
