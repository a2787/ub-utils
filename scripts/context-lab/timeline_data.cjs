'use strict';
// Only artificial scene descriptions. Never read site data or use time as a label.
const assert=require('node:assert/strict');
const {hash}=require('./method.cjs');
const {read,keys}=require('./dm_cases.cjs');
const {field,fingerprint}=require('./reading_data.cjs');
const rank=require('./reading_math.cjs');
const {characters,clean}=rank();
const pairKey=(text,part)=>fingerprint([text,part]);
function past(){
  const prag=require('./prag_data.cjs');
  return [...prag.prior(),...Object.values(prag.data()).flat().map(x=>x.text)];
}
function validate(list,old=past(),n=24){
  const seen=new Set(old.map(clean));
  function keep(s,limit,min){
    field(s,limit,min);
    assert(!seen.has(clean(s)),'旧题或本套中已有整句 '+s);
    seen.add(clean(s));
  }
  assert(Array.isArray(list)&&list.length===n,'条目数不符');
  for(const row of list){
    keys(row,'title scenes lines why');
    const {title,scenes,lines,why}=row;
    keep(title,20,2);
    for(const xs of [scenes,lines,why]) assert(Array.isArray(xs)&&xs.length===4);
    for(const s of scenes) keep(s,55,8);
    for(const text of lines){
      keep(text,24,3);
      assert(!scenes.some(s=>clean(s).includes(clean(text))),'画面中直接包含弹幕');
    }
    for(const w of why) field(w,90,8);
    assert(lines.slice(0,3).some((text,i)=>scenes.slice(0,3).some((part,j)=>
      j!==i && characters(text,part)>characters(text,scenes[i]))),'本组缺少字面误导 '+title);
  }
  return list;
}
// A question has three different visible descriptions. Missing cases replace
// exactly one in situ. Every sentence is encoded in isolation.
function scenarios({scenes,lines}){
  const rows=[];
  for(const [j,text] of lines.entries()){
    if(j===3) rows.push({text,j,kind:'unknown',ref:-1,parts:scenes.slice(0,3)});
    else {
      rows.push({text,j,kind:'full',ref:j,parts:scenes.slice(0,3)});
      rows.push({text,j,kind:'missing',ref:-1,parts:scenes.slice(0,3).map((s,i)=>i===j?scenes[3]:s)});
    }
  }
  return rows;
}
function manifest(list){
  const byId=new Map();
  for(const row of list) for(const {parts,text} of scenarios(row)) for(const part of parts){
    const id=pairKey(text,part);
    byId.set(id,{id,text,part});
  }
  assert.equal(byId.size,15*list.length,'配对数不符');
  return [...byId.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
}
function data(){
  for(const [file,h] of Object.entries(require('./timeline_lock.cjs')))
    assert.equal(hash(read(file)),h,'方法变更 '+file);
  const raw=read('timeline.zh.jsonl');
  assert.equal(hash(raw),require('./timeline_seal.cjs').corpus,'固定题库变更');
  return validate(raw.trimEnd().split('\n').map(s=>JSON.parse(s)));
}
module.exports={validate,pairKey,past,scenarios,data,manifest};
if(require.main===module){
  assert.deepEqual(process.argv.slice(2),['manifest']);
  console.log(JSON.stringify(manifest(data())));
}
