'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const engine = require('./portable-model.cjs');
const inline = String(require('./embed_browser.cjs'));

// 人工合成的两个符号、占位字节和张量，无模型、页面或真实情境。
function fixture(schedule = setTimeout) {
  const state = {opened:0, released:0, live:0, disposed:0, runs:0, urls:0, busy:false};
  const tokenizer = {
    model:{vocab:{甲:3,乙:4}, unk_token:'?', continuing_subword_prefix:'##', max_input_chars_per_word:100},
    added_tokens:['[CLS]','[SEP]'].map((content,id) => ({content,id,special:true}))
  };
  class Tensor {
    constructor(type,data,dims) {
      if (state.fail === 'construct' && state.live === 1) throw Error('construct');
      Object.assign(this,{type,data,dims});
      state.live++;
    }
    dispose() {
      assert.ok(!this.done);
      this.done = true;
      state.live--;
      state.disposed++;
      if (state.fail === 'dispose' && state.live === 4) throw Error('dispose');
    }
  }
  const ort = {env:{wasm:{}},Tensor,InferenceSession:{async create(bytes,options) {
    assert.deepEqual([...bytes],[1]);
    assert.deepEqual(options.executionProviders,['wasm']);
    assert.equal(state.urls,1);
    assert.equal(state.opened,state.released);
    if (state.fail === 'create') throw Error('create');
    state.opened++;
    await state.openHook?.();
    return {
      async run({input_ids:ids,token_type_ids:types,attention_mask:mask}) {
        assert.equal(state.busy,false);
        state.busy = true;
        state.runs++;
        try {
          await state.runHook?.();
          if (state.fail === 'run') throw Error('run');
          const n = ids.data.length;
          assert.deepEqual(ids.dims,[1,n]);
          assert.ok(types.data.every(x => x === 0n) && mask.data.every(x => x === 1n));
          const data = new Float32Array(512*n);
          if (state.fail !== 'embedding') data.set([Number(ids.data[1]),4]);
          data[512] = 99;
          const output = new Tensor('float32',data,[1,n,512]);
          return {last_hidden_state:output,alias:output,extra:new Tensor()};
        } finally { state.busy = false; }
      },
      async release() {
        assert.equal(state.live,0);
        assert.equal(state.busy,false);
        await state.releaseHook?.();
        state.released++;
        if (state.fail === 'release') throw Error('release');
      }
    };
  }}};
  const document = {getElementById(id) {
    assert.ok(['glue','wasm','model'].includes(id));
    return {textContent:' AQ== '};
  }};
  const URL = {createObjectURL(){state.urls++;return 'blob:mock';},revokeObjectURL(){state.urls--;}};
  const embed = Function('document','ort','URL','setTimeout','return ('+inline+')')(document,ort,URL,schedule);
  return Object.assign(state,embed(engine,tokenizer));
}

test('内联、顺序、归一化、进度和调用层长度约定',async () => {
  const s = fixture(), progress = [];
  const v = await s.encode(['甲','乙'.repeat(96)],undefined,(...args) => progress.push(args));
  assert.deepEqual(progress,[[1,2],[2,2]]);
  assert.ok(Array.isArray(v[0]) && v[0].length === 512);
  assert.deepEqual(v[0].slice(0,2),[0.6,0.8]);
  assert.ok(Math.abs(Math.hypot(...v[1])-1)<1e-12);
  assert.equal(s.disposed,10);
  for (const bad of [[],Array(51).fill('甲'),[null]]) await assert.rejects(s.encode(bad));
  assert.equal(await s.encode(Array(50).fill('甲'),()=>false),null);
  await s.release();
  assert.equal(s.released,1);
});

test('外部取消不报迟到进度，末次回调取消也不返回结果',async () => {
  const s = fixture();
  let active = true;
  s.runHook = () => {active = false;};
  assert.equal(await s.encode(['甲','乙'],()=>active,assert.fail),null);
  assert.equal(s.runs,1);
  assert.equal(s.live,0);
  s.runHook = undefined;
  active = true;
  assert.equal(await s.encode(['甲'],()=>active,()=>{active=false;}),null);
  await s.release();
});

test('句间定时器冻结时 pagehide 仍能释放',async () => {
  const s = fixture(() => undefined);
  let closing;
  const batch = s.encode(['甲','乙'],undefined,() => queueMicrotask(() => {closing=s.release();}));
  assert.equal(await batch,null);
  await closing;
  assert.equal(s.runs,1);
  assert.equal(s.released,1);
});

test('重入只交付最新批次',async () => {
  const s = fixture();
  let next;
  const first = s.encode(['甲','甲'],undefined,()=>{next=s.encode(['乙']);});
  assert.equal(await first,null);
  assert.equal((await next).length,1);
  assert.equal(s.runs,2);
  assert.equal(s.opened,1);
  await s.release();
});

for (const hook of ['openHook','runHook']) test(hook+' 中释放、重复释放、释放中重新打开',async () => {
  const s = fixture();
  let closing, reopened;
  s[hook] = () => {
    s[hook] = undefined;
    closing = Promise.all([s.release(),s.release()]);
  };
  s.releaseHook = () => {
    s.releaseHook = undefined;
    reopened = s.encode(['乙']);
  };
  assert.equal(await s.encode(['甲'],undefined,assert.fail),null);
  await closing;
  assert.equal((await reopened).length,1);
  assert.equal(s.opened,2);
  assert.equal(s.released,1);
  await s.release();
  assert.equal(s.released,2);
  assert.equal(s.urls,0);
});

for (const fail of ['create','construct','run','embedding','dispose','release']) {
  test(fail+' 失败后清理并重试',async () => {
    const s = fixture();
    s.fail = fail;
    if (fail === 'release') await s.encode(['甲']);
    await assert.rejects(fail === 'release' ? s.release() : s.encode(['甲']),
      fail === 'embedding' ? /编码无效/ : new RegExp(fail));
    assert.equal(s.live,0);
    assert.equal(s.urls,0);
    assert.equal(s.opened,s.released);
    s.fail = undefined;
    assert.equal((await s.encode(['乙'])).length,1);
    await s.release();
  });
}
