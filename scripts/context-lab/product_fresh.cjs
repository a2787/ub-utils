'use strict';
// OB-AI-043. Isolated local synthetic study only. The recorder never sees labels.
// Interruptions resume only from a verified prefix, never from a selected best run.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {hash}=require('./method.cjs');
const {withModel}=require('./runner.cjs');
const {script,models}=require('./product_variants.cjs');
const {deck,collect,stamp,userStamp,report}=require('./product_dm.cjs');
const {compare}=require('./product_result.cjs');
const {launchChromium}=require('../../test/runtime.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,f),'utf8').replace(/\r\n/g,'\n');
const revisions=['original','candidate'];
const peers=['4b','instruct'];
const text=x=>x.normalize('NFKC').replace(/[\s\p{P}\p{C}\p{Z}]/gu,'').toLowerCase();
function check(rows){
  assert(Array.isArray(rows)&&rows.length===16);
  const known=new Set(deck.flatMap(row=>row.slice(0,2)).map(text));
  let first=0;
  for(const row of rows){
    assert(Array.isArray(row)&&row.length===4);
    for(const s of row.slice(0,2)){
      assert(typeof s==='string' && s===s.trim() && s.length<=80 && text(s).length>0 && !/[\p{C}\p{Zl}\p{Zp}]/u.test(s));
      assert(!known.has(text(s)) && !s.includes('小严') && !s.includes('刚才哪一页'),'复用了提示或材料');
      known.add(text(s));
    }
    const [mark,early]=row.slice(2);
    assert(['R','K','U'].includes(mark)&&['R','K','U'].includes(early));
    first+=Number(early==='R');
  }
  assert(first>=3&&first<=8);
  for (const [m,n] of [['R',6],['K',6],['U',4]]) assert.equal(rows.filter(r=>r[2]===m).length,n);
  return rows;
}
function qualified(){
  const lock=require('./product_lock.cjs');
  for(const [key,d] of Object.entries(lock)) assert.equal(hash(read(key)),d,'开发条件已改动 '+key);
  const key=require('./product_seal.cjs'), raw=read('pair.zh.json');
  assert.equal(hash(raw),key.corpus);
  return {rows:check(JSON.parse(raw)),key};
}
async function verifyInput(rows,browser,key){
  const captures={};
  for (const k of revisions) {
    const signals=await collect(script(k),null,browser,rows.map(x=>x.slice(0,2)));
    assert.equal(signals.length,rows.length);
    assert(signals.every(r=>r.messages[0].content.length<=1600));
    const req=stamp(signals);
    if(key)assert.equal(req,key.requests[k]);
    captures[k]=signals;
  }
  const raw=v=>v.map(r=>r.messages[1].content);
  assert.deepEqual(raw(captures.original),raw(captures.candidate));
  assert.notEqual(stamp(captures.original),stamp(captures.candidate));
  if(key)assert.equal(userStamp(captures.original),key.user);
  return captures;
}
function prefix(raw,m,rows){
  assert(Object.hasOwn(models,m));
  if(!raw)return [];
  assert(raw.endsWith('\n'),'中断残行，需人工核对');
  const saved=raw.trimEnd().split('\n').map(s=>JSON.parse(s));
  assert(saved.length<=rows.length);
  return saved.map(({sha,row},i)=>{
    assert.equal(sha,models[m]);
    assert(row.requestHash===rows[i].requestHash && row.requestHash===hash(JSON.stringify(rows[i].messages)));
    assert(Number.isSafeInteger(row.ms)&&row.ms>=0&&Number.isSafeInteger(row.tokens)&&row.tokens>0);
    assert(typeof row.reply==='string'&&row.reply.length<=10000);
    return row;
  });
}
async function record(rev,m,file,previous) {
  const {rows,key}=qualified();
  assert(revisions.includes(rev)&&peers.includes(m)&&file.endsWith('.json')&&!fs.existsSync(file));
  const journal=file+'.partial.jsonl';
  assert(!fs.existsSync(journal),'请使用新文件名');
  const signals=await collect(script(rev),null,null,rows.map(r=>r.slice(0,2)));
  assert.equal(stamp(signals),key.requests[rev]);
  assert.equal(userStamp(signals),key.user);
  const saved=previous?prefix(fs.readFileSync(previous,'utf8').replace(/\r\n/g,'\n'),m,signals):[];
  const data=await withModel(async({sha,generate})=>{
    assert.equal(sha,models[m]);
    const answers=[];
    const fd=fs.openSync(journal,'wx');
    try {
      for (const {requestHash,messages} of signals) {
        let row=saved[answers.length];
        if(!row){
          const t=process.hrtime.bigint();
          const r=await generate({messages,max_tokens:512});
          const ms=Math.ceil(Number(process.hrtime.bigint()-t)/1e6);
          assert.equal(r.choices?.length,1);
          const reply=r.choices[0].message.content;
          row={requestHash,reply,ms,tokens:r.usage.total_tokens};
        }
        fs.writeFileSync(fd,JSON.stringify({sha,row})+'\n');
        answers.push(row);
        console.log(answers.length,'/',signals.length);
      }
    } finally {fs.closeSync(fd);}
    return {modelHash:sha,answers};
  },{productFixture:true});
  assert.deepEqual(prefix(fs.readFileSync(journal,'utf8'),m,signals),data.answers);
  fs.writeFileSync(file,JSON.stringify(data,null,2)+'\n',{flag:'wx'});
}
async function verify(browser,installed){
  const {rows,key}=qualified();
  await verifyInput(rows,browser,key);
  const matrix={};
  for(const k of revisions){
    matrix[k]=[];
    for(const m of peers){
      const name='pair-fresh-'+k+'-'+m;
      const raw=read('runs/'+name+'.json');
      assert.equal(hash(raw),key.results[name]);
      const data=JSON.parse(raw);
      assert.equal(data.modelHash,models[m]);
      assert.equal(stamp(data.answers),key.requests[k]);
      const detail=await collect(script(k),data,browser,rows);
      if(k==='candidate' && installed)assert.deepEqual(await collect(installed,data,browser,rows),detail);
      matrix[k].push(detail);
      console.log('PASS',name,report(detail));
    }
  }
  const verdict=compare(matrix);
  assert.equal(hash(JSON.stringify({matrix,verdict})),key.verdict,'结果已改变');
  return {matrix,verdict};
}
async function opened(fn){
  const b=await launchChromium({headless:true,args:['--disable-background-networking','--disable-gpu']});
  try{return await fn(b)}finally{await b.close()}
}
module.exports={check,prefix,qualified,verifyInput,record,verify};
if(require.main===module)(async()=>{
  const args=process.argv.slice(2);
  if(args.length===1&&args[0]==='replay'){
    const {verdict}=await opened(b=>verify(b));
    console.log(JSON.stringify(verdict,null,2));
  }else if(args[0]==='record'&&[4,5].includes(args.length))await record(...args.slice(1));
  else throw Error('参数无效');
})().catch(e=>{console.error(e.name,e.code||'请核对封存和本机环境，录制中断后保留原文件');process.exitCode=1;});
