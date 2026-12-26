'use strict';

// OB-AI-023 人工合成夹具。仅测试 Node 接口，不载入模型、浏览器或私人试句。
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const engine = require('./portable-model.cjs');
const {checkHeads, pack} = require('./portable.cjs');


const tokenizer = {
  model: {
    vocab: {'[UNK]': 0, a: 4, ab: 5, '##b': 6, '##c': 7, '甲': 8, '乙': 9,
      '丙': 10, '，': 11, '!': 12, '𠀀': 13, '##d': 14},
    continuing_subword_prefix: '##', unk_token: '[UNK]', max_input_chars_per_word: 3
  },
  added_tokens: ['[CLS]', '[SEP]', '[MASK]'].map((content,i) => ({content,id:i+1,special:true}))
};
const {tokens, parts} = engine(tokenizer, {});
const item = {text:'甲', work:'乙', kind:'comment'};
const vector = (...start) => Float32Array.from([...start, ...Array(512-start.length).fill(0)]);
const matrix = () => Array.from({length:512}, () => [0,0,0]);

test('两份本机页只接受正确的首词元浮点向量，不能把分错的维度展平使用',()=>{
  const {embedding}=engine(tokenizer,{});
  const tensor={dims:[1,4,512],type:'float32',data:new Float32Array(2048).fill(2)};
  const vec=embedding(tensor,4);
  assert.equal(vec.length,512);
  assert(vec.every(x=>x===2));
  assert.notEqual(vec.buffer,tensor.data.buffer,'先复制再释放张量');
  for (const bad of [undefined,{}, {...tensor,dims:[1,4,128],data:new Float32Array(512).fill(1)},
    {...tensor,dims:[4,512]}, {...tensor,dims:[2,2,512]}, {...tensor,dims:[1,3,512]},
    {...tensor,type:'float64'}, {...tensor,data:new Float64Array(2048).fill(2)},
    {...tensor,data:new Float32Array(2047)}, {...tensor,data:new Float32Array(2048)},
    {...tensor,data:new Float32Array(2048).fill(NaN)}, {...tensor,data:new Float32Array(2048).fill(Infinity)}])
    assert.throws(()=>embedding(bad,4),/编码/);
});

test('WordPiece 优先最长前缀，坏尾片与超长整词各只产生一个 UNK', () => {
  assert.deepEqual(tokens('abc abx abcd a'), [1,5,7,0,0,4,2]);
  assert.deepEqual(tokens('a\u0000\u200bb\t甲𠀀，乙![MASK]ab'), [1,5,8,13,11,9,12,3,5,2]);
  assert.deepEqual(tokens(' \n'), [1,2]);
  assert.deepEqual(tokens('a\ue000b a\u{f0900}b'), [1,5,5,2]);
});

test('含 CLS、SEP 恰好 512 个词元可用，超限拒绝而不截断', () => {
  assert.deepEqual(tokens('甲'.repeat(510)), [1,...Array(510).fill(8),2]);
  assert.throws(() => tokens('甲'.repeat(511)), {name:'RangeError',message:/512/});
});

test('同句换上文改变最近语境，换主题保留直接回复关系', () => {
  const reply = {...item,parent:'丙'};
  assert.deepEqual(parts(reply), {
    t:'甲', w:'乙', p:'丙', r:'丙', c:'主题：乙\n上文：丙',
    j:'主题：乙\n上文：丙\n评论：甲', u:'丙\n甲'
  });
  assert.equal(parts({...reply,work:'甲'}).u, '丙\n甲');
  assert.equal(parts(item).r, '乙');
  assert.equal(parts(item).u, '乙\n甲');
  assert.equal(parts({...item,kind:'post'}).j, '主题：乙\n帖子：甲');
  const dm = {...item,kind:'danmaku'};
  assert.equal(parts(dm).j, '主题：乙\n弹幕：甲');
  assert.deepEqual(parts({...dm,near:['丙']}), parts(dm));
});

test('拒绝空白正文、未知类型及非评论的直接上文', () => {
  for (const change of [{text:' \t'}, {kind:'other'}, {kind:'post',parent:'丙'},
    {kind:'danmaku',parent:'丙'}]) {
    assert.throws(() => parts({...item,...change}), /类型/);
  }
});

test('继承自 Object 的属性名也不能作为发言类型', () => {
  for (const kind of ['constructor','toString','__proto__',['comment']])
    assert.throws(() => parts({...item,kind}));
  for (const key of ['work','text','parent']) assert.throws(() => parts({...item,[key]:{}}));
});

test('infer 每批按非空字符串去重，保持顺序，空上文使用零向量，跨批重新编码', async () => {
  const r = matrix(), p = matrix();
  r[0] = [1,-1,0];
  p[0] = [0,0,5];
  const {infer} = engine(tokenizer, {nearest:[[0,0,0],{r,p}]});
  const other = {...item,work:'丙'};
  const seen = [];
  const encode = async ids => {
    seen.push(ids);
    return vector(ids[1] === 9 ? 3 : -2);
  };
  const results = await infer([item,other,item], encode);
  const expected = ['甲','乙','主题：乙','主题：乙\n评论：甲','乙\n甲',
    '丙','主题：丙','主题：丙\n评论：甲','丙\n甲'];
  const sorted = list => list.map(ids => ids.join(',')).sort();
  assert.deepEqual(sorted(seen), sorted(expected.map(tokens)));
  assert.deepEqual(results.map(x => x.nearest.action), ['allow','block','allow']);
  assert.deepEqual(results[0].nearest.logits, [1,-1,0]);
  seen.length = 0;
  await infer([item], encode);
  assert.equal(seen.length, 5);
});

test('infer 拒绝错误维度和非有限数，并传播编码器异常', async () => {
  const {infer} = engine(tokenizer, {});
  for (const bad of [new Float32Array(511), new Float32Array(513), vector(NaN), vector(Infinity)]) {
    await assert.rejects(infer([item], async () => bad), /编码失败/);
  }
  const failure = new Error('stale');
  await assert.rejects(infer([item], async () => { throw failure; }), e => e === failure);
});

test('各栏都合规但拼接后超过 512，整批拒绝', async () => {
  const {infer} = engine(tokenizer, {});
  const long = {kind:'comment',text:'甲'.repeat(200),work:'乙'.repeat(200),parent:'丙'.repeat(200)};
  await assert.rejects(infer([item,long], async () => vector()), RangeError);
});

test('线性层按归一化差向量、逐元积和末维权重累加，不修改偏置', () => {
  const a = matrix(), b = matrix(), d = matrix(), o = matrix(), t = matrix();
  a[0] = [2,0,0];
  b[1] = [0,3,0];
  d[0] = [0,0,4];
  o[0] = [0,0,5];
  t[511] = [1,0,0];
  const bias = [1,2,3];
  const {classify} = engine(tokenizer, {fusion:[bias,{a,b,d,o,t}]});
  // infer 在归一化前通过 Array.from 把编码器返回的 Float32Array 转为普通数组。
  const e = {t:[...vector(1)], j:[...vector(0,1)], c:[...vector()], u:[...vector()], r:[...vector(2)]};
  e.t[511] = e.j[511] = e.u[511] = e.c[511] = 1;
  // a=(-1,1)/√2, b=(0,1), d=(-1,0), o=(1,0)，末维只由 t 直接贡献。
  assert.deepEqual(classify(e).fusion, {action:'block',logits:[0.58578644,5,4]});
  e.u = e.t.slice();
  assert.deepEqual(classify(e).fusion, {action:'defer',logits:[0.58578644,5,8]});
  assert.deepEqual(bias, [1,2,3]);
  e.t[511] = NaN;
  assert.throws(() => classify(e), /模型计算出错/);
});

function heads() {
  const keys = {text:'t',nearest:'r',background:'wpc',joint:'j',fusion:'wpcrjuabdo'};
  return Object.fromEntries(Object.entries(keys).map(([name,features]) =>
    [name, [[0,0,0], Object.fromEntries([...features].map(key => [key,matrix()]))]]));
}

test('系数校验覆盖头集合、特征顺序、维度、有限性与幅值', () => {
  const good = heads();
  assert.equal(checkHeads(good), good);
  for (const corrupt of [
    h => { delete h.nearest; },
    h => { const {w,p,c} = h.background[1]; h.background[1] = {p,w,c}; },
    h => h.text[1].t.pop(),
    h => h.joint[1].j[511].pop(),
    h => { h.fusion[1].o[511][2] = Infinity; },
    h => { h.text[0][0] = -1e4; }
  ]) {
    const bad = heads();
    corrupt(bad);
    assert.throws(() => checkHeads(bad), {code:'ERR_ASSERTION'});
  }
});

test('背景层必须分别提供 w、p、c，拼成单键 wpc 会使 classify 读到缺失特征', () => {
  const bad = heads();
  bad.background[1] = {wpc:matrix()};
  assert.throws(() => checkHeads(bad));
});


// 人工合成延迟：后退缓存中的页面可能在模型启动期间进入 pagehide。
test('打开模型期间离开页面，迟到的会话须释放，返回后可以重新运行', async () => {
  const vm=require('node:vm');
  const mount=require('./portable-ui.cjs');
  let finish,opens=0,closes=0,pagehide;
  const nodes={};
  const get=id=>nodes[id]||=(Object.assign({children:[],value:'',textContent:'',hidden:true},{
    addEventListener(){},focus(){},append(el){this.children.push(el);},setAttribute(){},replaceChildren(){this.children=[];},
  }));
  const session={release:async()=>{closes++;}};
  const context={
    document:{getElementById:get,createElement:()=>get('node-'+Object.keys(nodes).length)},
    window:{addEventListener:(name,f)=>{if(name==='pagehide')pagehide=f;}},
    performance:{now:()=>1},Blob,URL,Uint8Array,atob,setTimeout:fn=>queueMicrotask(fn),
    ort:{env:{wasm:{}},InferenceSession:{create:()=>{
      if(opens++)return Promise.resolve(session);
      return new Promise(resolve=>{finish=resolve;});
    }}},
  };
  const sample={kind:'comment',text:'甲',name:'样例',frames:[{work:'乙'},{work:'丙'}]};
  const result=Object.fromEntries(['fusion','background','joint','text'].map(k=>[k,{action:'defer'}]));
  const start=vm.runInNewContext('('+mount.toString()+')',context);
  start(()=>({infer:async()=>[result,result]}),[sample],{},tokenizer);
  const old=get('run').onclick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(opens,1);
  pagehide();
  finish(session);
  await old;
  assert.equal(closes,1,'迟到的会话资源泄漏');
  assert.equal(get('text').value,'');
  assert.equal(get('result').hidden,true);
  assert.equal(get('run').disabled,false);
  get('samples').children[0].onclick();
  await get('run').onclick();
  assert.equal(opens,2);
  assert.equal(get('result').hidden,false);
  pagehide();
  assert.equal(closes,2);
});

test('打包在读取模型前拒绝已有目标、错误扩展名和摘要不匹配的运行时', t => {
  const reads = [];
  t.mock.method(fs, 'existsSync', file => file === 'taken.html');
  t.mock.method(fs, 'readFileSync', file => {
    reads.push(file);
    return Buffer.from('synthetic runtime');
  });
  const open = t.mock.method(fs, 'openSync', () => assert.fail('禁止创建文件'));
  for (const dest of ['taken.html','new.txt']) {
    assert.throws(() => pack('fixture','heads.json',dest), /HTML 路径/);
  }
  assert.deepEqual(reads, []);
  assert.throws(() => pack('fixture','heads.json','new.html'), /ort\.wasm\.min\.js 摘要不符/);
  assert.deepEqual(reads, [path.join('fixture','ortweb','ort.wasm.min.js')]);
  assert.equal(open.mock.callCount(), 0);
});
