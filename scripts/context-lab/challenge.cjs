'use strict';
// OB-AI-025. Synthetic paired and standalone inputs. The model never sees an id or reference answer.
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {query,hash,request,decode,interpret}=require('./method.cjs');
const {training,expected,labels}=require('./representation.cjs');
const {withModel}=require('./runner.cjs');
const pins={paired:'3f112afbddc9eecff695e42547ab6c17929d1cc869be49c44f401e192e640bba',ordinary:'d3ce88bdb2227e9f3deea964ebc4f5b8945ebf7100285b8610b0c744630143bf'};
const files=['representation.cjs','fit.py','runner.cjs'];
const digests=["cf50b1ec415ec477eff997a0577bdca9e9308ad95b87453fe12312c88aedfa32","3e05b9233683b2b5db565bfb9ec6463141f9f9aece64e2d92d9e0a265f37a4af","e2ab41adf22e7209c512147ce3129d09672745a43d8e267dbd6f77b57c3c5e17"];
const source=f=>fs.readFileSync(path.join(__dirname,f),'utf8').replace(/\r\n/g,'\n');
const parse=s=>s.trimEnd().split('\n').map(x=>JSON.parse(x));
const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
const keys=(obj,list)=>assert.deepEqual(Object.keys(obj).sort(),list.split(' ').sort());
function checkText(s,n) {
  assert(typeof s==='string' && s.trim() && s.length<=n && !/[\p{C}]|https?:\/\//u.test(s));
}
function validate(pairs,posts) {
  const train=training(),known=new Set(train.map(r=>clean(r.item.text)));
  const reserve=t=>{checkText(t,95);const k=clean(t);assert(k&&!known.has(k),'正文跨组');known.add(k);};
  const paired=[],ordinary=[];
  function pack(key,group,item,gold,why){
    assert(labels.includes(gold));
    assert(['comment','danmaku','post'].includes(item.kind));
    checkText(why,180);checkText(item.work,125);
    if(item.parent)checkText(item.parent,125);
    item.near.forEach(s=>checkText(s,100));
    query(item,'context');
    const uid=hash('OB25-read:'+JSON.stringify(item)).slice(0,12);
    return {key,group,item,gold,uid,kind:item.kind};
  }
  assert.equal(pairs.length,32);assert.equal(posts.length,120);
  let left=0;
  for(const [i,g] of pairs.entries()){
    keys(g,'id kind texts frames gold why');
    assert.equal(g.id,'z'+String(i+1).padStart(2,'0'));
    for(const a of [g.texts,g.frames,g.gold,g.why,...g.gold,...g.why])assert(Array.isArray(a)&&a.length===2);
    g.texts.forEach(reserve);
    if(g.gold[0][0]==='block')left++;
    for(const [j,frame] of g.frames.entries()){
      keys(frame,'work parent');
      assert.deepEqual(g.gold[j].slice().sort(),['allow','block']);
      assert.notEqual(g.gold[0][j],g.gold[1][j]);
      for(const [k,text] of g.texts.entries()){
        const item={kind:g.kind,text,work:frame.work,parent:frame.parent,near:[]};
        paired.push(pack(g.id+'-'+j+k,g.id,item,g.gold[j][k],g.why[j][k]));
      }
    }
  }
  assert.equal(left,16);
  for(const [i,q] of posts.entries()){
    keys(q,'id kind text work parent near expected why');
    assert.equal(q.id,'n'+String(i+1).padStart(3,'0'));
    reserve(q.text);
    const {kind,text,work,parent,near}=q;
    ordinary.push(pack(q.id,q.id,{kind,text,work,parent,near},q.expected,q.why));
  }
  const rows=[...paired,...ordinary];
  assert.equal(new Set(rows.map(e=>e.uid)).size,248);
  assert.equal(new Set(rows.map(e=>query(e.item,'context'))).size,248);
  return {rows,paired,ordinary};
}
function questions(){
  files.forEach((f,i)=>assert.equal(hash(source(f)),digests[i],f+' 摘要过期'));
  return validate(...Object.entries(pins).map(([name,pin])=>{
    const s=source(name+'.zh.jsonl');
    assert.equal(hash(s),pin,name+' 摘要过期');
    return parse(s);
  }));
}
function deck(rows) {
  return new Map(rows.map(r=>query(r.item,'context')).map(s=>[hash(s),s]).sort(([a],[b])=>a<b?-1:a===b?0:1));
}
function head(){
  return {version:1,model:expected,pins,method:hash(source('method.cjs'))};
}
async function direct(file){
  const tasks=deck(questions().rows);
  assert(file && file.endsWith('.jsonl') && !fs.existsSync(file),'需指定新录制文件');
  return withModel(async ({sha,generate})=>{
    assert.equal(sha,expected);
    let i=0;
    const fd=fs.openSync(file,'wx');
    try{
      fs.writeSync(fd,JSON.stringify(head())+'\n');
      for(const [id,q]of tasks){
        const start=Date.now(),response=await generate(request(q));
        const row={id,ms:Date.now()-start,n:response.usage.total_tokens,scores:decode(response)};
        fs.writeSync(fd,JSON.stringify(row)+'\n');
        if(++i%32===0||i===tasks.size)console.log(i+'/'+tasks.size);
      }
    }finally{fs.closeSync(fd);}
  });
}
function scoreDirect(raw,rows){
  const [header,...answers]=parse(raw);
  assert.deepEqual(header,head());
  const tasks=deck(rows),results=new Map();
  let ms=0,tokens=0;
  for (const answer of answers){
    keys(answer,'id ms n scores');
    const {id,ms:t,n,scores}=answer;
    assert(tasks.delete(id),'重复或未知的模型输入');
    assert(Number.isSafeInteger(t)&&t>=0&&Number.isSafeInteger(n)&&n>0&&n<2048);
    ms+=t;tokens+=n;
    results.set(id,interpret(scores).decision);
  }
  assert.equal(tasks.size,0,'录制尚未完成');
  return {actions:new Map(rows.map(r=>[r.key,results.get(hash(query(r.item,'context')))])),
    costs:{requests:answers.length,ms,tokens}};
}
module.exports={questions,validate,pins,direct,scoreDirect,source,parse};
