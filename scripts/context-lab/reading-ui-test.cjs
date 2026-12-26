'use strict';
// 人工合成，仅测试本机文本解析和回放构建。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {render}=require('./reading.cjs');
const {parseDraft}=require('./reading_local.cjs');
const {literal,inputs}=require('./reading_math.cjs')();

test('空行跳过，保留重复发言、有效上文和回车分隔',()=>{
  const v=parseDraft(' 一起猜 ','学演奏','好琴！\r\n \n 上弦了？ || 刚刚调好！\r有点早\r好琴！');
  assert.deepEqual(v.goals,['一起猜','学演奏']);
  assert.deepEqual(v.items,[['好琴！',''],['刚刚调好！','上弦了？'],['有点早',''],['好琴！','']]);
  assert.equal(inputs(v)[3],'上弦了？\n刚刚调好！');
  assert.equal(parseDraft('甲'.repeat(80),'乙',Array(18).fill('乐'.repeat(180)).join('\n')).items.length,18);
});
test('过长、缺一目的、孤立分隔符、不可见发言与多层对话拒绝整次输入',()=>{
  for(const s of ['甲','甲||','||乙','甲||乙||丙','甲'.repeat(181),'\u200c']) {
    assert.throws(()=>parseDraft('先看步骤','一起鼓掌',s==='甲'?'甲\n乙\n丙':'甲\n乙\n丙\n'+s));
  }
  for(const s of ['  ','乙','\u200b','甲'.repeat(81)]) assert.throws(()=>parseDraft(s,'乙','甲\n乙\n丙\n丁'));
  assert.throws(()=>parseDraft('甲','乙','甲\n'.repeat(19)));
});
// No runtime or model. Exercise actual controls and releases with synthetic tensors.
function fake() {
  const vm=require('node:vm'), {local}=require('./reading_local.cjs');
  const nodes={}, events={}, steps=[], sessions=[];
  const $=id=>nodes[id]||={textContent:'',value:'',hidden:false};
  const ready=()=>new Promise(resolve=>setImmediate(resolve));
  let open=null,mode='valid',visible,draft;
  const ort={env:{wasm:{}},InferenceSession:{create:()=>{
    const session={closed:0, release:async()=>{++session.closed;},run:async()=>{
      const answer={last_hidden_state:{type:'float32',dims:[1,4,512],data:new Float32Array(2048).fill(1),dispose(){}}};
      if(mode==='bad') Object.assign(answer.last_hidden_state,{dims:[1,4,128],data:new Float32Array(512).fill(1)});
      if(mode==='wait') await new Promise(resolve=>steps.push(resolve));
      return answer;
    }};
    sessions.push(session);
    return new Promise(resolve=>{open=()=>resolve(session);});
  }},Tensor:class {dispose(){}}};
  const engine=require('./portable-model.cjs');
  const model=engine({model:{vocab:{}},added_tokens:[]},{});
  const init=vm.runInNewContext('('+local+')',{ort,Float32Array,Uint8Array,URL,Blob,atob,
    addEventListener:(id,fn)=>{events[id]=fn;}});
  const edit=init(()=>({...model,tokens:()=>[1,2,3,4]}),{},parseDraft);
  const base={items:[['甲',''],['乙',''],['丙',''],['丁','']],goals:['练习','鼓掌']};
  const show=(i,e)=>{visible=e?.topic??base;draft=e;};
  show(0);
  edit({$,math:require('./reading_math.cjs')(),list:[{topic:base}],say:(id,v)=>{$(id).textContent=v;},
    focus(){},active:()=>({topic:visible}),show,current:()=>0});
  const click=id=>$(id).onclick();
  click('write');
  return {$,click,ready,events,sessions,result:()=>draft,open:()=>open(),
    set:v=>{mode=v;},resume:()=>steps.shift()()};
}
test('本机试读的带上文边界输入在修改和再提交时保持原意',async()=>{
  const a=fake();
  const lines=['前'.repeat(176)+'||后','前'.repeat(177)+'||后','甲'.repeat(175)+'| ||乙','甲|||乙'].join('\n');
  const v=parseDraft('练习','鼓掌',lines);
  a.$('lines').value=lines;
  const running=a.click('run');
  a.open();
  await running;
  assert.deepEqual(a.result()?.topic,v);
  a.click('edit');
  assert.deepEqual(parseDraft('练习','鼓掌',a.$('lines').value),v);
  await a.click('run');
  assert.deepEqual(a.result()?.topic,v);
});
test('本机试读拒绝意外维度，允许下一次正常计算',async()=>{
  const a=fake();
  a.set('bad');
  const r=a.click('run');
  a.open();
  await r;
  assert(!a.result());
  assert.match(a.$('state').textContent,/未完成/);
  a.set('valid');
  await a.click('run');
  assert(a.result());
});
test('离页时丢弃私人草稿，加载中、推理中和空闲会话均只释放一次',async()=>{
  for(const phase of ['load','wait','idle']) {
    const a=fake();
    a.set(phase);
    a.$('intentA').value='自拟合成目的';
    const r=a.click('run');
    if(phase!=='load') {a.open(); await a.ready();}
    if(phase==='idle') {await r;assert(a.result());}
    a.events.pagehide();
    assert(!a.result());
    assert.equal(a.$('intentA').value,'');
    assert.equal(a.$('lines').value,'');
    if(phase==='load') a.open();
    if(phase==='wait') a.resume();
    await r;
    await a.ready();
    assert.equal(a.sessions[0].closed,1,phase);
    assert(!a.result());
    a.click('write');
    a.set('valid');
    const again=a.click('run');
    assert.equal(a.sessions.length,2);
    a.open();
    await again;
    assert(a.result());
    a.events.pagehide();
    await a.ready();
    assert.equal(a.sessions[1].closed,1);
  }
});

test('回放只带文字和整数表，隔离脚本边界，策略摘要覆盖正文',()=>{
  const topic={kind:'弹幕',title:'合成标题',...parseDraft('甲','乙','</script> <script> \u2028恶意\n丙\n丁\n戊')};
  const scores=literal(topic);
  const html=render([{topic,scores}]);
  for(const tag of ['script','style']) {
    const list=Array.from(html.matchAll(new RegExp('<'+tag+'>([^]*?)</'+tag+'>','g')));
    assert.equal(list.length,1);
    const h=crypto.createHash('sha256').update(list[0][1]).digest('base64');
    assert(html.includes("'sha256-"+h+"'"));
  }
  assert(!/ort\.|wasm|<textarea|<\/script> <script>|https?:|localStorage|sessionStorage|fetch\(|\.innerHTML/i.test(html));
  assert(html.includes("connect-src 'none'"));
  assert(html.includes("default-src 'none'"));
  assert.throws(()=>render([{topic:{...topic,items:topic.items.map(d=>[...d,'A'])},scores}]));
  scores.peers[0][1]++;
  assert.throws(()=>render([{topic,scores}]));
});
