'use strict';
// OB-AI-030：文字、模型响应和执行器均为人工合成。仅测试内存接口。
const test = require('node:test');
const assert = require('node:assert/strict');
const {authorize, infer, host} = require('./studio_host.cjs');

const text = '这只鸟真有趣';
const scenes = [['纸船','木鸟','石桥'], ['木鸟','石桥','纸船']];
const payload = {text, scenes};

test('authorize 保留片段顺序，允许跨场景重复和长度上限', () => {
  const long = '桥'.repeat(95);
  const message = '鸟'.repeat(80);
  assert.deepEqual(authorize({text:message, scenes:[[long], ['舟',long,'🐦']]}), [
    {text:message, work:long+'。'}, {text:message, work:'舟。'+long+'。🐦。'},
  ]);
});

test('authorize 拒绝额外字段、越界、同侧重复、分隔符和不可见字符', () => {
  const invalid = [
    null, [], {text}, {...payload, model:'other'}, {text, scenes:[['甲']]},
    {text, scenes:[['甲'],['乙'],['丙']]},
    ...[null, 1, '', '？', ' 鸟', '鸟\n桥', '鸟\u200b桥', '鸟\ud800', '鸟'.repeat(81)]
      .map(value => ({text:value, scenes})),
    ...['甲', [], ['甲','乙','丙','丁'], ['甲','甲'], ['甲。乙'], ['甲\u2028乙'], ['甲'.repeat(96)]]
      .map(parts => ({text, scenes:[['甲'],parts]})),
  ];
  for (const value of invalid) assert.throws(() => authorize(value), {message:'input'});
});

// 从实际选项构造归一化对数概率，最高分排在前面，不能依赖数组下标解码。
function reply(input, winner) {
  const options = input.grammar.match(/[A-Z]/g);
  assert.ok(options.includes(winner));
  const top_logprobs = options.map(token => ({
    token, logprob:Math.log(token === winner ? 0.8 : 0.2 / (options.length - 1)),
  })).sort((a,b) => b.logprob - a.logprob);
  return {usage:{total_tokens:32}, choices:[{
    message:{content:winner}, logprobs:{content:[{top_logprobs}]},
  }]};
}

function generate(input) {
  const {作品说明:parts, 主题:work} = JSON.parse(input.messages[1].content);
  if (parts) {
    // 同一组轮换，前两次都指木鸟，第三次改指石桥。
    return reply(input, {纸船:'B', 木鸟:'A', 石桥:'A'}[parts.A]);
  }
  return reply(input, {'纸船。':'N', '木鸟。':'H', '石桥。':'U',
    '纸船。木鸟。石桥。':'N', '木鸟。石桥。纸船。':'H'}[work] ?? 'U');
}

test('infer 共享相同请求，换序后还原原下标，分歧时仍提供逐片手选结果', async () => {
  const calls = new Set(), progress = [];
  const result = await infer(authorize(payload), input => {
    calls.add(JSON.stringify(input));
    return generate(input);
  }, new AbortController().signal, (done,total) => progress.push([done,total]));
  // 单句 1 + 全文 2 + 单片 3 + 两侧共享一个换序定位请求后共 3。
  assert.equal(calls.size, 9);
  assert.deepEqual(progress, Array.from({length:10}, (_,i) => [i,9]));
  assert.deepEqual(result, [
    {pointers:[1,1], ref:1, routed:'block', each:['allow','block','defer'], full:'allow', line:'defer'},
    {pointers:[0,1], ref:-1, routed:'defer', each:['block','defer','allow'], full:'block', line:'defer'},
  ]);
});

test('infer 单片两侧相同，X 不自动选中唯一片段，全文与单片共用判断', async () => {
  const items = authorize({text, scenes:[['纸船'],['纸船']]});
  let calls = 0;
  const result = await infer(items, input => {
    calls++;
    return input.grammar.includes('"X"') ? reply(input,'X') : generate(input);
  }, new AbortController().signal);
  assert.equal(calls, 3);
  const side = {pointers:[-1], ref:-1, routed:'defer', each:['allow'], full:'allow', line:'defer'};
  assert.deepEqual(result, [side,side]);
});

test('host 将无效响应归为 model，坏请求不计完成进度，下一次可重试', async () => {
  const progress = [];
  let fault, completed;
  const app = host((items,signal,report) => infer(items, input => {
    const response = generate(input);
    if (fault && (!fault.pointOnly || input.grammar.includes('"X"'))) fault.apply(response);
    else completed++;
    return response;
  }, signal, report), (id,done) => progress.push([id,done]));
  const faults = [
    {apply(r) { r.usage.total_tokens = 2048; }},
    {apply(r) { r.choices[0].message.content = '未知'; }},
    {pointOnly:true, apply(r) { r.choices[0].logprobs.content[0].top_logprobs.pop(); }},
  ];
  for (const [index,issue] of faults.entries()) {
    fault = issue;
    completed = 0;
    const id = index + 1;
    assert.deepEqual(await app.run(id,payload), {error:'model'});
    assert.deepEqual(progress.at(-1), [id,completed]);
  }
  fault = null;
  assert.equal((await app.run(4,payload)).result.length, 2);
});

function deferred() {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return {promise, resolve};
}

test('infer 生成期间取消，丢弃迟到响应且不启动下一次生成', async () => {
  const controller = new AbortController();
  const started = deferred(), pending = deferred(), progress = [];
  let calls = 0;
  const task = infer(authorize(payload), input => {
    calls++;
    started.resolve(input);
    return pending.promise;
  }, controller.signal, done => progress.push(done));
  const input = await started.promise;
  controller.abort();
  pending.resolve(generate(input));
  await assert.rejects(task, {message:'cancelled'});
  assert.equal(calls, 1);
  assert.deepEqual(progress, [0]);
});

test('已接受的序号不可重放，旧通知和迟到取消也不能串入新任务',async()=>{
  const seen=[];
  let first;
  const h=host((_,signal,progress)=>{first??=progress;return true;},(...args)=>seen.push(args));
  assert.deepEqual(await h.run(3,payload),{result:true});
  first(2,3);
  assert.deepEqual(await h.run(3,payload),{error:'closed'});
  assert.deepEqual(await h.run(2,payload),{error:'closed'});
  const next=h.run(4,payload);
  assert.equal(h.cancel(3),false);
  assert.deepEqual(await next,{result:true});
  assert.deepEqual(seen,[]);
});
test('页面未返回进度时关窗立即解除等待，迟到回调只能作废',async()=>{
  const began=deferred(),never=deferred();
  const h=host((_,signal,report)=>report(0,1),()=>{began.resolve();return never.promise;});
  const pending=h.run(1,payload);
  await began.promise;
  try {
    const untilEnd=await Promise.race([h.close(),new Promise(r=>setTimeout(()=>r(false),250))]);
    assert.equal(untilEnd,true);
    assert.deepEqual(await pending,{error:'cancelled'});
  } finally {never.resolve();}
});
test('持续无应答的进度回调限时停止，不能跳过检测继续跑',{timeout:600},async()=>{
  const h=host((_,signal,report)=>report(0,1),()=>new Promise(()=>{}),80);
  assert.deepEqual(await h.run(1,payload),{error:'model'});
  assert.equal(await h.close(),true);
});
test('host 拒绝非法任务，启动前同步取消不进入执行器', async () => {
  let calls = 0;
  const app = host(() => { calls++; }, () => {});
  for (const id of [0, -1, 1.5, '1', Number.MAX_SAFE_INTEGER+1])
    assert.deepEqual(await app.run(id,payload), {error:'closed'});
  assert.deepEqual(await app.run(1,{}), {error:'input'});
  const task = app.run(1,payload);
  assert.equal(app.cancel(1), true);
  assert.deepEqual(await task, {error:'cancelled'});
  assert.equal(calls, 0);
});

test('host 忽略乱序取消，取消后等旧执行器退出，关窗后拒绝迟到通知和新任务', async () => {
  const first = deferred(), second = deferred(), progress = [];
  const slots = [first,second];
  const app = host((items,signal,report) => {
    const end = deferred();
    slots.shift().resolve({signal,report,end});
    return end.promise;
  }, (...args) => progress.push(args));
  const a = app.run(1,payload);
  const old = await first.promise;
  old.report(0,3);
  assert.equal(app.cancel(2), false);
  assert.equal(old.signal.aborted, false);
  assert.deepEqual(await app.run(2,payload), {error:'busy'});
  assert.equal(app.cancel(1), true);
  assert.equal(old.signal.aborted, true);
  old.report(1,3);
  assert.deepEqual(await app.run(2,payload), {error:'busy'});
  old.end.resolve('迟到');
  assert.deepEqual(await a, {error:'cancelled'});

  const b = app.run(2,payload);
  const current = await second.promise;
  assert.equal(app.cancel(1), false);
  old.report(2,3);
  current.report(0,4);
  let closed = false;
  const closing = app.close().then(() => { closed = true; });
  assert.equal(current.signal.aborted, true);
  assert.deepEqual(await app.run(3,payload), {error:'closed'});
  assert.equal(closed, false);
  current.report(1,4);
  current.end.resolve('迟到');
  assert.deepEqual(await b, {error:'cancelled'});
  await closing;
  current.report(2,4);
  assert.deepEqual(progress, [[1,0,3],[2,0,4]]);
  assert.deepEqual(await app.run(3,payload), {error:'closed'});
});
