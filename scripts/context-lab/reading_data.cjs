'use strict';
// Only synthetic topics. Do not import files supplied by readers or actual browsing data.
const assert=require('node:assert/strict');
const {read,keys}=require('./dm_cases.cjs');
const {hash}=require('./method.cjs');
const {prior,data}=require('./target_data.cjs');
const {clean,inputs}=require('./reading_math.cjs')();
const kinds=['弹幕','评论','帖子'];
const field=(s,max,min=1)=>{
  assert(typeof s==='string' && s.trim()===s && s.length<=max && clean(s).length>=min &&
    !/[\p{C}<>]|https?:|www\.|[0-9]{6}|BV[\da-z]{8,}/iu.test(s),'无效合成文字');
};
const fingerprint=x=>hash(JSON.stringify(x));
function order(t) {
  const paired=t.items.map(([body,parent,mark])=>({
    key:fingerprint([t.title,body,parent]),visible:[body,parent],mark,
  })).sort((a,b)=>a.key<b.key?-1:a.key>b.key?1:0);
  const topic={kind:t.kind,title:t.title,goals:t.goals,items:paired.map(r=>r.visible)};
  return {topic,id:fingerprint(inputs(topic)),ref:paired.map(r=>r.mark)};
}
function validate(list,priorTexts=[],n=6) {
  const titles=new Set(),goals=new Set(),seen=new Set(priorTexts.map(clean));
  const keep=(s,group,max,min)=>{
    field(s,max,min);
    assert(!group.has(clean(s)),'本题组或此前题目出现过整句');
    group.add(clean(s));
  };
  assert.equal(list.length,3*n);
  for(const [i,t] of list.entries()) {
    keys(t,'kind title goals items');
    assert.equal(t.kind,kinds[Math.floor(i/n)]);
    keep(t.title,titles,30,3);
    assert(Array.isArray(t.goals)&&t.goals.length===2);
    for(const g of t.goals) keep(g,goals,60,5);
    assert(Array.isArray(t.items)&&t.items.length===12);
    const marks=[];
    for(const v of t.items) {
      assert(Array.isArray(v)&&v.length===3);
      const [body,parent,mark]=v;
      keep(body,seen,t.kind==='弹幕'?35:115,2);
      if(parent!=='') {assert.equal(t.kind,'评论');field(parent,75);}
      assert(['A','B','X','O'].includes(mark));
      marks.push(mark);
    }
    assert.equal(marks.sort().join(''),'AAAABBBBOOXX','每个目的 4 条独占，2 条共同，2 条无关');
    if(t.kind==='弹幕') assert(t.items.filter(([s])=>[...clean(s)].length<=14).length>=6);
  }
  return list.map(order);
}
function formerText() {
  const previous=prior().map(v=>v.text);
  const current=Object.values(data()).flat().map(v=>v.text);
  assert.equal(previous.length+current.length,1680);
  return previous.concat(current);
}
function collection() {
  const {methods,corpus}=require('./reading_seal.cjs');
  for(const [file,h] of Object.entries(methods)) assert.equal(hash(read(file)),h,'与冻结方法不同 '+file);
  const s=read('reading.zh.jsonl');
  assert.equal(hash(s),corpus,'合成语料摘要不符');
  return validate(s.trimEnd().split('\n').map(l=>JSON.parse(l)),formerText());
}
function manifest(topics) {
  return topics.map(({id,topic})=>({id,strings:inputs(topic)}));
}
module.exports={kinds,field,order,validate,formerText,collection,manifest,fingerprint};
if(require.main===module && process.argv[2]==='manifest') console.log(JSON.stringify(manifest(collection())));
