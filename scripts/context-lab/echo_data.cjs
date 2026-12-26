'use strict';
// OB-AI-039. 人工合成的同一幕弹幕。场景边界与参考归属由编题者给出。
// Pair ids, direction and presentation order never depend on annotations.
const assert=require('node:assert/strict');
const {read,keys}=require('./dm_cases.cjs');
const {hash}=require('./method.cjs');
const {field,fingerprint}=require('./reading_data.cjs');
const {clean,characters}=require('./reading_math.cjs')();
const {past}=require('./timeline_data.cjs');
const {data:scenes}=require('./scene_data.cjs');
const roles=['core','echo','echo','oppose','more','other'];
const lt=(a,b)=>a<b?-1:a>b?1:0;
const idOf=(a,b)=>fingerprint([a,b]);

function prior(){
  const rows=Object.values(scenes()).flat();
  return past().concat(rows.flatMap(v=>[v.title,...v.scenes,...v.lines]));
}
function order({title,scene,lines,why}){
  const sorted=lines.map((text,i)=>({text,role:roles[i],id:idOf(title,text)}));
  sorted.sort((a,b)=>lt(a.id,b.id));
  return {title,scene,why,lines:sorted.map(v=>v.text),roles:sorted.map(v=>v.role)};
}
function validate(rows,old=prior(),count=36){
  assert(Array.isArray(rows)&&rows.length===count,'题数');
  const seen=new Set(old.map(clean));
  const keep=(text,max,min)=>{
    field(text,max,min);
    assert(!/[\u2028\u2029]/.test(text));
    assert(!seen.has(clean(text)),'重复题或发言 '+text);
    seen.add(clean(text));
  };
  for(const row of rows){
    keys(row,'title scene lines why');
    const {title,scene,lines,why}=row;
    keep(title,20,2);
    keep(scene,78,6);
    field(why,120,10);
    assert(!/[\u2028\u2029]/.test(why));
    assert(Array.isArray(lines)&&lines.length===6,'六条弹幕');
    for(const line of lines) keep(line,28,3);
    assert(lines.filter(line=>[...clean(line)].length<=14).length>=3,'短句不足 '+title);
    const sim=lines.slice(1).map(text=>characters(lines[0],text));
    assert(Math.min(...sim.slice(0,2))<Math.max(...sim.slice(2)),'缺少字面干扰 '+title);
  }
  return rows.map(order);
}
function pairs(ids){
  return ids.flatMap((a,i)=>ids.slice(i+1).map(b=>[a,b]));
}
const all=[0,1,2,3,4,5];
function manifest(rows){
  const probes=[];
  for(const {lines} of rows) for(const [a,b] of pairs(all)){
    const left=lines[a],right=lines[b];
    probes.push({id:idOf(left,right),left,right});
  }
  assert.equal(new Set(probes.map(v=>v.id)).size,15*rows.length,'重复配对');
  return probes.sort((a,b)=>lt(a.id,b.id));
}
function checkLock(){
  for(const [file,h] of Object.entries(require('./echo_lock.cjs')))
    assert.equal(hash(read(file)),h,'方法变更 '+file);
}
function data(){
  checkLock();
  const {corpus,recipe}=require('./echo_seal.cjs');
  const text=read('echo.zh.jsonl');
  assert.equal(hash(text),corpus,'材料变更');
  const rows=validate(text.trimEnd().split('\n').map(s=>JSON.parse(s)));
  assert.equal(fingerprint(manifest(rows)),recipe,'输入清单变更');
  return rows;
}
module.exports={validate,order,prior,idOf,manifest,pairs,all,checkLock,data};
if(require.main===module){
  assert.deepEqual(process.argv.slice(2),['manifest']);
  console.log(JSON.stringify(manifest(data())));
}
