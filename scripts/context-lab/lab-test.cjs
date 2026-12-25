'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const lab = require('./index.cjs');
const {dataset, validate} = require('./corpus.cjs');
const {fresh} = require('./attribution-run.cjs');
const frame = require('./frame.cjs');

// 人工合成语料的真实封存推理。只在内存中变造副本。
const baseline = {
  // 样本数、总请求、额外复核、完整语境判对数
  '4b-dev':[128,175,0,84],
  '2b-dev':[128,175,0,74],
  '4b-test':[72,97,0,47],
  '4b-challenge':[40,56,0,21],
  '4b-attribution':[96,121,25,48],
  '4b-frame':[128,158,30,73],
};

// 不继承模型配置。只准读取实验目录，禁止创建录制或拉起模型进程。
function cli(args, input='') {
  const result = spawnSync(process.execPath, [
    Number(process.versions.node.split('.')[0]) >= 23 ? '--permission' : '--experimental-permission',
    '--allow-fs-read='+__dirname,path.join(__dirname,'index.cjs'),...args,
  ], {input, encoding:'utf8', env:{}, cwd:__dirname, windowsHide:true, timeout:15000});
  assert.ifError(result.error);
  return result;
}

test('replay 校验六份封存并重算分母、正确数和复核开销', () => {
  const {status,stdout,stderr} = cli(['replay','--json']);
  assert.equal(status,0,stderr);
  const reports = JSON.parse(stdout);
  assert.deepEqual(Object.keys(reports).sort(),Object.keys(baseline).sort());
  for (const [name,r] of Object.entries(reports)) {
    const {n,d} = r.metrics.context.accuracy;
    assert.equal(r.split,name.split('-')[1]);
    assert.deepEqual([d,r.costs.requests,r.costs.additional ?? 0,n],baseline[name],name);
  }
});

function lines(name) {
  return fs.readFileSync(path.join(__dirname,'runs',name+'.jsonl'),'utf8').trimEnd().split(/\r?\n/);
}

for (const name of Object.keys(baseline)) {
  test(name+' 拒绝缺行、等长重复、未知请求及协议变造', () => {
    const [header,first,second,...rest] = lines(name);
    const parse = (...prefix) => lab.parse(name.split('-')[1],[...prefix,...rest].join('\n'));
    assert.throws(()=>parse(header,first),/未完成|缺失请求/);
    assert.throws(()=>parse(header,first,first),/重复的请求指纹/);
    const fake = JSON.stringify({...JSON.parse(first),queryHash:'0'.repeat(64)});
    assert.throws(()=>parse(header,fake,second),/未知或重复/);
    const changed = JSON.stringify({...JSON.parse(header),protocol:'0'.repeat(64)});
    assert.throws(()=>parse(changed,first,second),/不匹配|协议不一致/);
  });
}

test('封存摘要能发现仍可计分的耗时篡改', t => {
  const name = '4b-dev';
  const [header,first,...rest] = lines(name);
  const event = JSON.parse(first);
  event.ms++;
  const raw = [header,JSON.stringify(event),...rest,''].join('\n');
  assert.equal(lab.parse('dev',raw).results.size,128);
  const read = fs.readFileSync;
  const target = path.join(__dirname,'runs',name+'.jsonl');
  t.mock.method(fs,'readFileSync',(file,...args)=>file===target ? raw : read(file,...args));
  assert.throws(()=>lab.verify(),/封存记录变化.*4b-dev/);
});

for (const split of ['attribution','frame']) {
  test(split+' 仅送审项须有复核，且须绑定正确场景或完整标签', () => {
    const [header,...body] = lines('4b-'+split);
    const events = body.map(line=>JSON.parse(line));
    const yes = events.find(e=>e.check), no = events.find(e=>!e.check);
    const parse = ()=>lab.parse(split,[header,...events.map(e=>JSON.stringify(e))].join('\n'));
    const check = yes.check;
    yes.check = null;
    assert.throws(parse,/缺少独立复核/);
    yes.check = no.check = check;
    assert.throws(parse,/非送审项/);
    no.check = null;
    if (split==='frame') {
      check.sceneHash = '0'.repeat(64);
      assert.throws(parse,{code:'ERR_ASSERTION',actual:check.sceneHash});
    } else {
      check.scores.pop();
      assert.throws(parse,/完整 E\/R\/U/);
    }
  });
}

test('跨题组拒绝组号复用、规范化同文和混用录制', () => {
  const groups = [...dataset(),...fresh('attribution'),...fresh('frame')];
  const allowed = ['dev','test','challenge','attribution','frame'];
  validate(groups,allowed);
  const a = {...groups[0],text:'Ａ b，示例'};
  const b = groups.at(-1);
  assert.throws(()=>validate([a,{...b,id:a.id}],allowed),/组号重复/);
  assert.throws(()=>validate([a,{...b,text:'ab示例！'}],allowed),/正文跨组/);
  assert.throws(()=>lab.parse('test',lines('4b-dev').join('\n')),/不匹配/);
});

// 下列输入与模型响应均为人工合成。
const sample = {kind:'comment',text:'正文标记',work:'主题标记',parent:'直接上文'};
const dm = {kind:'danmaku',text:sample.text,work:sample.work,near:['邻近甲','邻近乙']};

test('遮罩只保留类型、主题和直接上文，换序两问均不含正文与邻近弹幕', () => {
  for (const [item,expected] of [
    [sample,{类型:'评论',主题:sample.work,直接回复的原话:sample.parent}],
    [dm,{类型:'弹幕',主题:dm.work}],
  ]) {
    const scene = frame.mask(lab.examples(JSON.stringify(item))[0].item);
    assert.deepEqual(JSON.parse(scene),expected);
    for (const swap of [false,true]) {
      const req = frame.ask(scene,swap);
      assert.equal(req.messages[1].content,scene);
      assert.doesNotMatch(JSON.stringify(req),/正文标记|邻近甲|邻近乙/);
    }
  }
});

test('try 限制批量、长度、字段和关系类型，错误不回显原文', () => {
  const valid = JSON.stringify(Array(8).fill(sample));
  assert.equal(lab.examples('\uFEFF'+valid).length,8);
  for (const bad of [{gold:'block'},{kind:'post'},{near:['甲']},{text:' '},
    {text:'字'.repeat(361)},{parent:'字'.repeat(241)},{...dm, parent:'',near:['甲','乙','丙']}]) {
    assert.throws(()=>lab.examples(JSON.stringify([sample,{...sample,...bad}])),
      e=>/^第 2 条输入/.test(e.message) && !/正文标记|主题标记|直接上文/.test(e.message));
  }
  for (const batch of [[],Array(9).fill(sample)])
    assert.throws(()=>lab.examples(JSON.stringify(batch)),/1 到 8/);
  assert.throws(()=>lab.examples('字'.repeat(22000)),/输入过长/);
});

test('try 在语法或字段出错时先拒绝输入，不启动推理、不输出结果', () => {
  for (const [input,reason] of [
    ['{"text":"正文标记"',/UTF-8 JSON/],
    [JSON.stringify({...sample,id:'题号标记'}),/第 1 条输入/],
  ]) {
    const {status,stdout,stderr} = cli(['try'],input);
    assert.equal(status,1);
    assert.equal(stdout,'');
    assert.match(stderr,reason);
    assert.doesNotMatch(stderr,/正文标记|题号标记|直接上文|OB_LLAMA_SERVER/);
  }
});

test('无模型环境时 try 和两类 run 在打开输出前失败', () => {
  for (const args of [['try'],...['dev','attribution','frame'].map(s=>['run',s,'unused.jsonl'])]) {
    const {status,stdout,stderr} = cli(args,JSON.stringify(sample));
    assert.equal(status,1);
    assert.equal(stdout,'');
    assert.match(stderr,/OB_LLAMA_SERVER/);
    assert.doesNotMatch(stderr,/正文标记|直接上文|已完成/);
  }
});

test('推理中途失败或缺少标签时不返回部分预测', async () => {
  const rows = lab.examples(JSON.stringify(sample));
  let calls = 0;
  await assert.rejects(lab.predict(rows,async ()=>{
    if (++calls===2) throw Error('模拟中断');
    const top_logprobs = ['N','H','U'].map((token,i)=>({token,logprob:-i}));
    return {choices:[{message:{content:'N'},logprobs:{content:[{top_logprobs}]}}]};
  }),/模拟中断/);
  assert.equal(calls,2);
  await assert.rejects(lab.predict(rows,async ()=>({choices:[{message:{content:'H'}}]})),/完整 H\/N\/U/);
});
