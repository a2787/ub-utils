'use strict';
// OB-AI-039. 人工合成，指定输出只为验证计数与隔离，不是模型成绩。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {validate,manifest}=require('./echo_data.cjs');
const {header,parse,evaluate,gate,best,count,group}=require('./echo_score.cjs');
function fake(n=36){
  const rows=Array.from({length:n},(_,i)=>({
    title:'合成场景'+i,scene:'人工生成六句用于验证'+i,why:'以下全部为人工合成的验证材料。',
    lines:['杯子不够用','杯子太少了','还差些杯子','杯子够用的','杯子不够用，缺三个','盘子不够用'].map(x=>x+i),
  }));
  return rows;
}
const shared=x=>x==='core'||x==='echo';
const encode=lines=>lines.map(v=>JSON.stringify(v)).join('\n')+'\n';
function mock(rows){
  const by=new Map();
  for(const g of rows) g.lines.forEach((text,i)=>by.set(text,g.roles[i]));
  return [header,...manifest(rows).map(({id,left,right})=>{
    const a=by.get(left),b=by.get(right);
    const both=shared(a)&&shared(b);
    const f=(x,y)=>both||x==='more'&&shared(y)?[2,1,0]:[1,2,0];
    return {id,cos:both?0.800001:0.79999,fwd:f(a,b),rev:f(b,a),us:[2,4,6]};
  })];
}
test('封存记录、审阅用说明和离线录制依赖相互独立',()=>{
  require('./echo_data.cjs').checkLock();
  const {read}=require('./dm_cases.cjs');
  assert(read('dm_nli.py').includes(header.nli));
  assert(read('encoder.py').includes(header.semantic));
});
test('独立编写的 36 组，540 个无标注输入，原组三种复述参考与六句比较分母固定',()=>{
  const {data}=require('./echo_data.cjs');
  const rows=data();
  const {recipe}=require('./echo_seal.cjs');
  const probes=manifest(rows);
  assert.equal(rows.length,36);
  assert.equal(probes.length,540);
  assert.equal(recipe,'130fb487eb36c6d04dd099497fa28c725c2a9c107b8a25c891904935fe1d7dea');
  for(const g of rows){
    assert.equal(g.roles.filter(x=>shared(x)).length,3);
    assert.deepEqual(g.roles.slice().sort(),['core','echo','echo','more','oppose','other']);
  }
  assert.equal(new Set(rows.flatMap(g=>g.lines)).size,216);
  assert(probes.every(({id,left,right},i)=>!i||id>probes[i-1].id&&left!==right));
});
test('未向模型提供答案和说明。排序与题目角色无关，清单保持逐对独立',()=>{
  const sample=fake(1),a=validate(sample,[],1);
  const p=manifest(a);
  assert.equal(p.length,15);
  for(const v of p) assert.deepEqual(Object.keys(v),['id','left','right']);
  const raw=sample[0];
  [raw.lines[3],raw.lines[4]]=[raw.lines[4],raw.lines[3]];
  raw.why='即使编题者换了说明和两个角色也不影响请求。';
  assert.deepEqual(manifest(validate(sample,[],1)),p);
  assert.throws(()=>validate(sample,['杯子太少了０！'],1));
  for(const edit of [v=>v.extra=1,v=>v.lines.pop(),v=>v.lines[4]=v.lines[2],
      v=>v.lines[4]='甲'.repeat(29),v=>v.lines[4]='第一段\u2028第二段',
      v=>v.lines.splice(3,3,'完全没提','与否无关','当然不行')]){
    const x=fake(1);
    edit(x[0]);
    assert.throws(()=>validate(x,[],1));
  }
});
test('变动模型、清单、输出向量、时长、条数、顺序均拒绝，兼容 CRLF',()=>{
  const rows=validate(fake(1),[],1),values=mock(rows);
  const raw=encode(values);
  assert.deepEqual(parse(rows,raw).us,[30,60,90]);
  assert.deepEqual(parse(rows,raw),parse(rows,raw.replace(/\n/g,'\r\n')));
  assert.throws(()=>parse(rows,raw.trim()));
  for(const edit of [a=>a[0].semantic='x',a=>a[0].nli='x',a=>a.pop(),a=>a[1].id=a[2].id,
      a=>a[2].cos=1.01,a=>a[3].cos=null,a=>a[4].fwd.pop(),a=>a[5].rev[1]=null,
      a=>a[6].us[1]=1.1,a=>a[7].us[2]=0,a=>a[8].text='私有',a=>a.reverse()]){
    const x=structuredClone(values);
    edit(x);
    assert.throws(()=>parse(rows,encode(x)));
  }
});
test('强判断、单向与拒并都不能从错误分母得到满分',()=>{
  const rows=validate(fake(),[]);
  const {stats,list}=evaluate(rows,encode(mock(rows)));
  const {summary,direct,top,pass}=stats;
  assert.equal(stats.pairs,540);
  assert.deepEqual(stats.us,[1080,2160,3240]);
  assert.equal(summary[0].hit,0);
  assert.equal(summary[0].wrong,0);
  assert.equal(summary[0].joint,0);
  assert.equal(direct[3].hit,108);
  assert(direct[3].more>0&&direct[3].more<108);
  assert.equal(direct[3].flip,108);
  assert.equal(direct[3].empty,direct[3].more);
  assert.equal(summary[3].empty,direct[3].more);
  for(const i of [2,4,5]){
    assert.deepEqual(summary[i],{hit:108,wrong:0,oppose:0,more:0,other:0,different:0,empty:0,flip:0,full:36,joint:36});
    assert.deepEqual(direct[i],summary[i]);
  }
  assert.deepEqual(top.cos,{hit:0,tie:36});
  assert.deepEqual(best(list[0],'mutual'),{hit:0,tie:1});
  assert(!pass,'对照同分不能判成提升');
  const single=structuredClone(list[0]);
  single.views.missing[0].pairs[0].grouped[5]=true;
  const r=count(single,5);
  assert.equal(r.empty,1);
  assert.equal(r.full,1);
  assert.equal(r.joint,0);
});
test('异议、补充、换对象误并和其他误并互斥，合计为全部非复述配对',()=>{
  const row=validate(fake(1),[],1)[0], values=mock([row]);
  for(const v of values.slice(1)) v.fwd=v.rev=[1,0,0];
  const c=count(group(row,parse([row],encode(values)).scores),5);
  assert.deepEqual(c,{hit:3,wrong:12,oppose:3,more:3,other:3,different:3,empty:3,flip:0,full:0,joint:0});
});
test('必须同时达到绝对、相对和计数条件',()=>{
  const v={joint:18,hit:65,oppose:0,more:0,other:0,different:1,empty:1,flip:0};
  const m={joint:17,hit:65},a={low:0.001};
  assert.equal(gate(v,m,a,a).pass,true);
  for(const change of [{joint:17},{hit:64},{oppose:1},{more:1},{other:1},{different:2},{empty:2},{flip:1}])
    assert(!gate({...v,...change},m,a,a).pass);
  for(const args of [[{low:0},a],[a,{low:-0.05}]])assert(!gate(v,m,...args).pass);
  assert(!gate(v,{...m,joint:18},a,a).pass);
});
