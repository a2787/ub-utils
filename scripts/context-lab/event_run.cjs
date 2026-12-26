'use strict';
// Local only. The recorder sees a fixed digest-ordered list, never the answer key.
// The Windows interactive runner verifies each peer before sending the request.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {header,prefix}=require('./target_run.cjs');
const {digest}=require('./target_score.cjs');
const {unpack}=require('./prag_method.cjs');
const {dev,study,jobs:deck,suite,check}=require('./event_data.cjs');
const {verify,defaultDir}=require('./studio_host.cjs');
const {run,quiet}=require('./studio_runner.cjs');
function readFile(file){
  assert(file.endsWith('.jsonl') && fs.statSync(file).size<5*1024*1024);
  return fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
}
async function record(model,jobs,file,previous) {
  quiet();
  assert(file.endsWith('.jsonl')&&!fs.existsSync(file),'只写新文件');
  const rows=previous?prefix(readFile(previous),model,jobs):[];
  const control=new AbortController(),signal=control.signal;
  const cancel=()=>control.abort();
  process.once('SIGINT',cancel);process.once('SIGTERM',cancel);
  try {
    const assets=await verify(defaultDir,model,signal);
    await run(assets,signal,async generate=>{
      const out=fs.openSync(file,'wx');
      const save=r=>fs.writeFileSync(out,JSON.stringify(r)+'\n');
      try {
        save(header(model,jobs));
        rows.forEach(save);
        for(let i=rows.length;i<jobs.length;i++){
          const j=jobs[i],start=process.hrtime.bigint();
          const output=await generate(j.input);
          const us=Number((process.hrtime.bigint()-start)/1000n);
          const {tokens,scores}=unpack(j,output);
          save({id:j.id,tokens,scores,us});
          if((i+1)%100===0||i+1===jobs.length) console.log(model,i+1,'/',jobs.length);
        }
      } finally {fs.closeSync(out);}
    });
  } finally {
    process.off('SIGINT',cancel);process.off('SIGTERM',cancel);
  }
}
module.exports={readFile,record};
if(require.main===module)(async()=>{
  const a=process.argv.slice(2),[mode,file,previous]=a;
  assert(['dev','fresh'].includes(mode)&&[2,3].includes(a.length));
  check();
  const jobs=mode==='dev'?study(dev()):deck(suite());
  if(mode==='dev')assert.equal(digest(jobs),'3607b273093dfa6d3f982a8430bea4f1e4dc5988ac45798477d9d88467d81cbc');
  return record('4b',jobs,file,previous);
})().catch(e=>{
  console.error(e.name,e.code||'本机录制未完成，请确认输入、摘要和输出路径。');
  process.exitCode=1;
});
