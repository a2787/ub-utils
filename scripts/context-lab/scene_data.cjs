'use strict';
// The entire previous timeline suite is for diagnosis only, never pooled with new material.
const assert=require('node:assert/strict');
const {hash}=require('./method.cjs');
const {read}=require('./dm_cases.cjs');
const {data:previous,validate,past,manifest}=require('./timeline_data.cjs');
function prepare(fresh){
  const prior=previous();
  const old=past().concat(prior.flatMap(r=>[r.title,...r.lines,...r.scenes]));
  return {prior,fresh:validate(fresh,old)};
}
function data(){
  for(const [file,h] of Object.entries(require('./scene_lock.cjs')))
    assert.equal(hash(read(file)),h,'协议变更 '+file);
  const text=read('scene.zh.jsonl');
  assert.equal(hash(text),require('./scene_seal.cjs').corpus,'合成材料已变');
  return prepare(text.trimEnd().split('\n').map(s=>JSON.parse(s)));
}
module.exports={prepare,data};
if(require.main===module){
  assert.deepEqual(process.argv.slice(2),['manifest']);
  console.log(JSON.stringify(manifest(data().fresh)));
}
