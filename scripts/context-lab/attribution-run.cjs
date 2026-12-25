'use strict';
// OB-AI-020 只给第一轮拟送审的发言追加一次独立归属题，不把上一问的输出交给模型。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {dataset, validate, flatten, splits} = require('./corpus.cjs');
const {header} = require('./experiment.cjs');
const {hash, query, request, decode, interpret} = require('./method.cjs');
const {method, ask, read, judge, stance} = require('./attribution.cjs');
const {score, compare} = require('./metrics.cjs');
const {withModel} = require('./runner.cjs');
const frame = require('./frame.cjs');
const frameHash = '5a06b4ef7ae4987dc373d3fb7b0728e0638579e3703f1bd0eed2d27400419fd7';
const dataHash = '6827fd580346cc189f4cca87e340f3ffa982d1293aee9183a834aeffa1450ef7';

function fresh(split='attribution') {
  assert(split==='attribution' || split==='frame');
  const raw = fs.readFileSync(path.join(__dirname,split+'.zh.jsonl'),'utf8').replace(/\r\n/g,'\n');
  assert.equal(hash(raw),split==='frame' ? frameHash : dataHash,'归属评测语料已改变');
  const groups = raw.trimEnd().split('\n').map(line=>JSON.parse(line));
  assert.equal(groups.length,split==='frame' ? 32 : 24);
  assert(groups.every(g=>g.split===split));
  const prior = split==='frame' ? fresh('attribution') : [];
  validate([...dataset(),...prior,...groups],[...splits,'attribution',split]);
  return groups;
}

function plan(split) {
  const drafts = new Map();
  for (const {item} of flatten(fresh(split))) {
    const content = query(item,'context');
    drafts.set(hash(content),{content,scene:frame.mask(item)});
  }
  return new Map([...drafts].sort(([a],[b])=>a.localeCompare(b)));
}

function meta(modelHash,split) {
  if (split==='frame') return {...header(split,modelHash),dataHash:frameHash,frameHash:frame.method};
  return {...header(split,modelHash),dataHash,attributionHash:method};
}

function parse(raw,split='attribution') {
  const lines = raw.trimEnd().split(/\r?\n/);
  const first = JSON.parse(lines.shift());
  assert.match(first.modelHash,/^[0-9a-f]{64}$/);
  assert.deepEqual(first,meta(first.modelHash,split),'归属评测协议不一致');
  const expected = plan(split), decisions = new Map();
  const costs = {requests:0,additional:0,tokens:0,ms:0,additionalMs:0,additionalTokens:0};
  function verify(sample) {
    assert.deepEqual(Object.keys(sample).sort(),['ms','scores','tokens']);
    assert(Number.isSafeInteger(sample.ms) && sample.ms >= 0);
    assert(Number.isSafeInteger(sample.tokens) && sample.tokens > 0);
    costs.requests++;
    costs.tokens += sample.tokens;
    costs.ms += sample.ms;
  }
  for (const line of lines) {
    const event = JSON.parse(line);
    assert.deepEqual(Object.keys(event).sort(),['base','check','queryHash']);
    const {base,check,queryHash} = event;
    const task=expected.get(queryHash);
    assert(expected.delete(queryHash),'未知或重复的请求指纹');
    verify(base);
    const context = interpret(base.scores).decision;
    if (context === 'block') {
      assert(check,'缺少独立复核');
      if (split==='frame') {
        assert.deepEqual(Object.keys(check).sort(),['pair','sceneHash']);
        assert.equal(check.sceneHash,hash(task.scene));
        assert(Array.isArray(check.pair) && check.pair.length===2);
      }
      for (const sample of split==='frame' ? check.pair : [check]) {
        verify(sample);
        costs.additional++;
        costs.additionalMs += sample.ms;
        costs.additionalTokens += sample.tokens;
      }
    } else assert.equal(check,null,'非送审项不应二次推理');
    if (split==='frame') {
      const pair = check?.pair.map(row=>row.scores);
      decisions.set(queryHash,{context,masked:frame.judge(context,pair),contrast:check ? frame.contrast(pair) : null});
    } else decisions.set(queryHash,{context,attributed:judge(context,check?.scores),voice:check ? stance(check.scores) : null});
  }
  assert.equal(expected.size,0,'归属评测缺失请求');
  const groups = fresh(split), rows = flatten(groups);
  const mode = split==='frame' ? 'masked' : 'attributed';
  const types = new Map(groups.flatMap(g=>g.variants.map(v=>[g.id+'-'+v.id,v.phenomenon])));
  const before = new Map(), after = new Map(), results = new Map(), byType = {};
  for (const {key,item} of rows) {
    const pred = decisions.get(hash(query(item,'context')));
    results.set(key,pred);
    before.set(key,pred.context);
    after.set(key,pred[mode]);
    const type = types.get(key);
    assert(['endorse','quote','oppose','unclear','perform','own','benign'].includes(type));
    const row = byType[type] ||= {count:0,before:0,after:0};
    row.count++;
    if (pred.context==='block') row.before++;
    if (pred[mode]==='block') row.after++;
  }
  return {report:{...first,costs,byType,metrics:{context:score(rows,before),[mode]:score(rows,after)},
    changes:{[mode+'VsContext']:compare(rows,before,after)}},results};
}

async function record(destination, progress=()=>{}, split='attribution') {
  const prompts = plan(split);
  if (!destination || fs.existsSync(destination)) throw Error('需指定一个不存在的输出文件');
  return withModel(async ({sha,generate})=>{
    const fd = fs.openSync(destination,'wx');
    try {
      const write = value=>fs.writeSync(fd,JSON.stringify(value)+'\n');
      async function classify(input, decoder) {
        const start = Date.now();
        const response = await generate(input);
        return {scores:decoder(response),ms:Date.now()-start,tokens:response.usage.total_tokens};
      }
      write(meta(sha,split));
      let n = 0;
      for (const [queryHash,{content,scene}] of prompts) {
        const base = await classify(request(content),decode);
        let check = null;
        if (interpret(base.scores).decision==='block') {
          check = split==='frame' ? {sceneHash:hash(scene),pair:[
            await classify(frame.ask(scene,false),frame.read),await classify(frame.ask(scene,true),frame.read),
          ]} : await classify(ask(content),read);
        }
        write({queryHash,base,check});
        if (++n % 12 === 0 || n===prompts.size) progress(n,prompts.size);
      }
    } finally {fs.closeSync(fd);}
    return parse(fs.readFileSync(destination,'utf8'),split).report;
  });
}
module.exports = {fresh, parse, record};
