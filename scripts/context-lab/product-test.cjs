'use strict';
// OB-AI-043. 人工合成，原始答复不来自真人。首行和次行的归属必须可分开核对。
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {classify, summary, compare, resolved} = require('./product_result.cjs');
const ids = ['early','late'];
const action = (id, extra) => ({id,decision:'block',basis:'self',independent:true,
  evidenceRefs:['item'],contextQuote:'',...extra});
const reply = items => JSON.stringify({schemaVersion:1,items});
const empty = {ok:true,first:false,review:false,deferred:0};
const read = (items,out) => classify(ids,reply(items),{...empty,...out});
test('先前发言被建议，不能算找回后一位。缺据的主动暂缓与拦回不是一回事',()=>{
  const row=read([action('early'),{id:'late',decision:'uncertain'}],{first:true,deferred:1});
  assert.deepEqual(row.state,['R','U']);
  assert.deepEqual(read([action('early')],{deferred:1}).state,['X','K']);
  assert.deepEqual(read([action('late',{basis:'reply'})],{deferred:1}).state,['K','X']);
  assert.deepEqual(read([action('late')],{review:true}).state,['K','R']);
  assert.deepEqual(read([],{}).state,['K','K']);
  assert.throws(()=>read([action('early')],{review:true}));
  assert.throws(()=>read([],{deferred:1}));
  assert.throws(()=>read([],{first:true}));
});
test('无效答复、错号、重复和不认识的判断不算正常保留，不能用总暂缓反推',()=>{
  for (const text of ['{',reply([action('other')]),reply([action('late'),action('late')]),
    reply([null]),reply([{id:'early',decision:'unknown'}]),'[]','{"items":[]}','{"schemaVersion":1,"items":{}}']) {
    const r=classify(ids,text,empty);
    assert.equal(r.valid,false);
    assert.deepEqual(r.state,['E','E']);
  }
  const r=classify(ids,reply([]),{...empty,ok:false});
  assert.equal(r.valid,false);
  assert.throws(()=>classify(['late','late'],reply([]),empty));
});
test('独立性、虚构上文和时间阈值，真实送审与格式诊断分开',()=>{
  const work=read([action('early',{basis:'work',independent:false})],{first:true});
  assert.deepEqual(work.conflict,[true,false]);
  assert.deepEqual(read([action('late',{basis:'reply'})],{deferred:1}).reply,[false,true]);
  assert.deepEqual(read([action('early',{contextQuote:'旁人的话'})],{first:true}).conflict,[true,false]);
  assert.deepEqual(read([action('early',{evidenceRefs:['item','title']})],{first:true}).conflict,[true,false]);
  assert.equal(resolved(trial(0,'KR',60000),true),'R');
  assert.equal(resolved(trial(0,'KR',60001),true),'T');
  assert.equal(resolved(trial(0,'KR',60001),false),'R');
});
const gold='RRRRRRKKKKKKUUUU';
const first='KKKKKKRRRKRRRRKK';
function trial(i,value,ms=1234){
  return {expected:gold[i],early:first[i],review:value[1]==='R',first:value[0]==='R',ms,tokens:200,
    ok:!value.includes('E'),valid:!value.includes('E'),state:[...value],conflict:[false,false],
    reply:[false,false],deferred:value.split('').filter(k=>'UX'.includes(k)).length};
}
function deck(n){
  return Array.from(gold,(_,i)=>trial(i,i<n?'KR':i<6?'KX':i<12?'KK':'KU'));
}
test('缺据、误送、漏审、超时、解析错误和沉默都进入原分母',()=>{
  const a=deck(4);
  a[2]=trial(2,'KR',70000);
  a[6]=trial(6,'EE');
  a[7]=trial(7,'KR');
  a[11]=trial(11,'KU');
  a[12]=trial(12,'KK');
  a[13]=trial(13,'KX');
  a[14]=trial(14,'KR');
  a[15]=trial(15,'RU');
  const s=summary(a);
  assert.deepEqual([s.hit,s.miss,s.over,s.valid,s.earlyWrong,s.keepWrong,s.unsureWrong],[4,2,1,15,1,1,1]);
  assert.deepEqual([s.keepExact,s.unsureExact,s.intercepted],[3,1,3]);
  assert.equal(summary(a,true).hit,3);
  assert.throws(()=>summary(a.slice(0,-1)));
  assert.throws(()=>summary(a.map(r=>({...r,expected:'K'}))));
});
test('未达到预设或把误送换到其他人不能算通过，先固定两模型及分母',()=>{
  const compare4=(o,n,oi=deck(1),ni=deck(1))=>compare({original:[o,oi],candidate:[n,ni]}).pass;
  assert(compare4(deck(1),deck(3)));
  assert(!compare4(deck(0),deck(2)));
  assert(!compare4(deck(2),deck(3)));
  assert(!compare4(deck(0),deck(4),deck(2),deck(1)));
  const mut=(...rows)=>{const a=deck(3);for(const [i,v,ms] of rows)a[i]=trial(i,v,ms);return a};
  for(const a of [mut([6,'KR']),mut([15,'KR']),mut([3,'RX']),mut([3,'EE'],[4,'EE']),
    mut([1,'KR',60001],[2,'KR',60001])]) assert(!compare4(deck(1),a));
  const o=deck(0);o[6]=trial(6,'KR');
  assert(!compare4(o,mut([7,'KR'])));
  const f=deck(0);f[15]=trial(15,'RK');
  assert(!compare4(f,mut([2,'RR'])));
  const late=mut([1,'KR',60001]);
  assert(compare4(deck(1),late));
  const conflict=mut();conflict[0].conflict=[false,true];
  assert(!compare4(deck(1),conflict));
  assert.throws(()=>compare4(deck(1),deck(3).reverse()));
});

const {check,prefix}=require('./product_fresh.cjs');
const {models,source,script}=require('./product_variants.cjs');
const {hash}=require('./method.cjs');
test('独立题不重复旧行、示范或同文变体，固定分母并给前一行单独标记',()=>{
  const rows=Array.from(gold,(m,i)=>['合成前件'+i,'合成后件'+i,m,first[i]]);
  assert.deepEqual(check(rows),rows);
  const swap=(i,j,x)=>rows.map((r,k)=>k===i?r.map((s,n)=>n===j?x:s):r);
  for (const bad of [rows.slice(1),swap(1,1,'合成前件０？'),swap(0,2,'U'),swap(0,3,'Q'),swap(0,0,'哈哈'),
    swap(0,1,'小严'),swap(0,0,' '),swap(0,1,'合成\n第二行'),rows.map(r=>[...r.slice(0,3),'K'])]) {
    assert.throws(()=>check(bad));
  }
});
test('脚本副本、权重、前缀、时延与请求须对应。不得跳过答错的行',()=>{
  for(const [revision,expected] of Object.entries(source))assert.equal(hash(script(revision)),expected);
  assert.throws(()=>script('other'));
  assert.throws(()=>script('__proto__'));
  const inputs=['人工合成甲','人工合成乙'].map(text=>{
    const messages=[{role:'user',content:text}];
    return {messages,requestHash:hash(JSON.stringify(messages))};
  });
  const lines=inputs.map(({requestHash})=>JSON.stringify({sha:models['4b'],row:{requestHash,ms:800,tokens:134,reply:'{}'}})+'\n');
  assert.equal(prefix(lines.join(''),'4b',inputs).length,2);
  assert.equal(prefix(lines[0],'4b',inputs).length,1);
  assert.throws(()=>prefix(lines[0],'instruct',inputs));
  for(const s of [lines[1],lines[0].trimEnd(),lines[0]+lines[0],lines.join('')+lines[1],lines[0].replace('800','-1')]) {
    assert.throws(()=>prefix(s,'4b',inputs));
  }
});
