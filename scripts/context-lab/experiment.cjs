'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {request, decode, classify, interpret, hash, modes} = require('./method.cjs');
const {dataHash, dataset, flatten, prompts, splits} = require('./corpus.cjs');
const {score, compare} = require('./metrics.cjs');
const {withModel, options, generation} = require('./runner.cjs');
const methodHash = hash(fs.readFileSync(path.join(__dirname,'method.cjs'),'utf8').replace(/\r\n/g,'\n'));
const protocol = hash(JSON.stringify({options, generation, request:request('')}));
const routes = [...modes,'guarded'];

function subset(split) {
  assert(splits.includes(split), '分组应为 dev、test 或 challenge');
  return flatten(dataset().filter(g=>g.split===split));
}

function header(split, modelHash) {
  return {schema:1, split, dataHash, methodHash, protocol, modelHash};
}

function parse(raw, split) {
  const lines = raw.trimEnd().split(/\r?\n/);
  const first = JSON.parse(lines.shift());
  assert.match(first.modelHash,/^[0-9a-f]{64}$/);
  assert.deepEqual(first,header(split,first.modelHash),'模型记录的分组、语料或方法不匹配');
  const rows = subset(split);
  const expected = prompts(rows), scores = new Map(), durations = [];
  let tokens = 0;
  for (const line of lines) {
    const row = JSON.parse(line);
    assert.deepEqual(Object.keys(row).sort(),['ms','queryHash','scores','tokens']);
    const {queryHash,ms,scores:values,tokens:used} = row;
    const content = expected.get(queryHash);
    assert(content && expected.delete(queryHash),'未知或重复的请求指纹');
    interpret(values);
    assert(Number.isSafeInteger(ms) && ms>=0 && Number.isSafeInteger(used) && used>0,'耗时或 token 数无效');
    scores.set(content,values);
    durations.push(ms);
    tokens += used;
  }
  assert.equal(expected.size,0,'有请求未完成');
  const actions = Object.fromEntries(routes.map(k=>[k,new Map()]));
  const results = new Map(), reasons = {};
  for (const {key,item} of rows) {
    const {pred, reason} = classify(item, q=>scores.get(q));
    results.set(key,pred);
    for (const k of routes) actions[k].set(key,pred[k]);
    reasons[reason] = (reasons[reason]||0)+1;
  }
  durations.sort((a,b)=>a-b);
  const costs = {requests:durations.length,tokens,ms:durations.reduce((a,b)=>a+b,0),
    p50:durations[Math.ceil(durations.length*.5)-1], p95:durations[Math.ceil(durations.length*.95)-1]};
  const report = {...first, costs, reasons,
    metrics:Object.fromEntries(routes.map(k=>[k,score(rows,actions[k])])),
    changes:{
      contextVsText:compare(rows,actions.text,actions.context),
      guardedVsText:compare(rows,actions.text,actions.guarded),
      guardedVsContext:compare(rows,actions.context,actions.guarded),
    },
  };
  return {report,results};
}

async function record(split, destination, progress=()=>{}) {
  const plan = prompts(subset(split));
  if (!destination || fs.existsSync(destination)) throw Error('需指定一个不存在的输出文件');
  return withModel(async ({sha,generate})=>{
    const fd = fs.openSync(destination,'wx');
    try {
      const write = value=>fs.writeSync(fd,JSON.stringify(value)+'\n');
      write(header(split,sha));
      let n = 0;
      for (const [queryHash,content] of plan) {
        const start = Date.now();
        const response = await generate(request(content));
        write({queryHash, scores:decode(response), ms:Date.now()-start, tokens:response.usage.total_tokens});
        if (++n % 20 === 0 || n===plan.size) progress(n,plan.size);
      }
    } finally { fs.closeSync(fd); }
    return parse(fs.readFileSync(destination,'utf8'),split).report;
  });
}

module.exports = {routes,header,parse,record};
