'use strict';
// Local only. The recorder sees a fixed digest-ordered list, never the answer key.
// The Windows interactive runner verifies each peer before sending the request.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {header,prefix}=require('./target_run.cjs');
const {sha,digest}=require('./target_score.cjs');
const {deck}=require('./scene_method.cjs');
const {unpack}=require('./target_method.cjs');
const {data}=require('./scene_data.cjs');
const {evaluate}=require('./scene_score.cjs');
const {recording}=require('./timeline_score.cjs');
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
if(require.main===module) (async()=>{
  const a=process.argv.slice(2),[cmd,model,file,previous]=a;
  assert(Object.hasOwn(sha,model));
  const sets=data(),jobs=deck(sets);
  assert.equal(digest(jobs),require('./scene_seal.cjs').recipe);
  if(cmd==='record'&&[3,4].includes(a.length)) return record(model,jobs,file,previous);
  if(cmd==='score'&&a.length===4){
    const result=evaluate(sets,readFile(file),{prior:recording(),fresh:readFile(previous)},model);
    console.log(JSON.stringify(result,null,2));return;
  }
  throw Error('用法见 TIMELINE.md');
})().catch(e=>{console.error('未完成',e.name,e.code||e.message.split('\n')[0].slice(0,120));process.exitCode=1;});
