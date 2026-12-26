'use strict';
// OB-AI-029. Synthetic-only runner. Resume from a validated prefix by writing to a new file.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const {withModel} = require('./runner.cjs');
const {keys} = require('./dm_cases.cjs');
const {data} = require('./target_data.cjs');
const {deck, unpack, valid} = require('./target_method.cjs');
const {digest, sha, evaluate, display} = require('./target_score.cjs');

function header(model,jobs) {
  assert(Object.hasOwn(sha,model));
  return {version:1,model:sha[model],recipe:digest(jobs)};
}
function prefix(raw,model,jobs) {
  assert(raw.endsWith('\n'),'仅可恢复完整行');
  const [first,...rows] = raw.trimEnd().split('\n').map(s=>JSON.parse(s));
  assert.deepEqual(first,header(model,jobs));
  assert(rows.length < jobs.length);
  for (const [i,row] of rows.entries()) {
    keys(row,'id scores tokens us');
    assert(row.id===jobs[i].id && Number.isSafeInteger(row.us) && row.us>0);
    assert(Number.isInteger(row.tokens) && row.tokens>0 && row.tokens<2048);
    valid(row.scores,jobs[i].options.length);
  }
  return rows;
}
function local(file) {
  assert(file.endsWith('.jsonl') && fs.statSync(file).size < 2*1024*1024, '请传入本机小型 JSONL');
  return fs.readFileSync(file,'utf8');
}
async function record(model,jobs,file,prior) {
  const h=header(model,jobs);
  assert(file.endsWith('.jsonl') && !fs.existsSync(file),'选择新的 .jsonl 文件');
  const rows=prior ? prefix(local(prior),model,jobs) : [];
  await withModel(async ({sha:actual, generate})=>{
    assert.equal(actual,sha[model],'模型不同');
    const fd=fs.openSync(file,'wx');
    const save=row=>fs.writeFileSync(fd,JSON.stringify(row)+'\n');
    try {
      save(h);
      rows.forEach(save);
      for (let i=rows.length; i<jobs.length; ++i) {
        const j=jobs[i];
        const start=process.hrtime.bigint();
        const answer=await generate(j.input);
        const us=Number((process.hrtime.bigint()-start)/1000n);
        const {tokens,scores}=unpack(j,answer);
        save({id:j.id,scores,tokens,us});
        if ((i+1)%100===0 || i+1===jobs.length) console.log(model,i+1,'/',jobs.length);
      }
    } finally {fs.closeSync(fd);}
  });
}
module.exports={header,prefix,record};

if (require.main===module) (async()=>{
  const args=process.argv.slice(2);
  const [cmd,model,file,prior]=args;
  assert(Object.hasOwn(sha,model));
  const sets=data();
  const jobs=deck(sets);
  assert.equal(digest(jobs),require('./target_seal.cjs').recipe);
  if (cmd==='record' && [3,4].includes(args.length)) return record(model,jobs,file,prior);
  if (cmd==='score' && args.length===3) return display(evaluate(sets,local(file),model));
  throw Error('用法见 TARGET.md');
})().catch(e=>{console.error(e.name,e.code||e.message.split('\n')[0].slice(0,120));process.exitCode=1;});
