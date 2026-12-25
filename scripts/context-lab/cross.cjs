'use strict';
// OB-AI-023. 同一个人同一句话换背景，以及同一背景换句话。所有内容均为人工合成。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {dataset, prompts, validate, splits} = require('./corpus.cjs');
const {fresh} = require('./attribution-run.cjs');
const {request,decode,interpret,classify,hash,query} = require('./method.cjs');
const {withModel} = require('./runner.cjs');
const {score,compare} = require('./metrics.cjs');
const {header} = require('./experiment.cjs');
const checksum = '534c1b850d946f1cc93a77593e46288f4ca753ecd79fbf4a5550d2f26d0fe2cf';
const source = file=>fs.readFileSync(path.join(__dirname,file),'utf8').replace(/\r\n/g,'\n');
const normalized = t=>t.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');

function cross() {
  const transfer = source('transfer.zh.jsonl');
  assert.equal(hash(transfer),'bbbcd561d22cffe30f2e233c10b1ccd4de6ae942038857fc377d3d98a4929e3d');
  const pool = [...dataset(),...fresh('attribution'),...fresh('frame'),...transfer.trim().split('\n').map(s=>JSON.parse(s))];
  validate(pool,[...splits,'attribution','frame','transfer']);
  const raw = source('cross.zh.jsonl');
  assert.equal(hash(raw),checksum);
  const groups = raw.trim().split('\n').map(s=>JSON.parse(s)), rows=[];
  const seen = new Set(pool.map(g=>normalized(g.text)));
  assert.equal(groups.length,30);
  for (const [i,g] of groups.entries()) {
    assert.equal(g.id,'x'+String(i+1).padStart(2,'0'));
    for (const a of [g.texts,g.frames,g.gold,g.why,...g.gold,...g.why]) assert.equal(a.length,2);
    for (const txt of g.texts) {
      const t=normalized(txt);
      assert(t && !seen.has(t));
      seen.add(t);
    }
    for (const j of [0,1]) {
      assert.deepEqual(g.gold[j].slice().sort(),['allow','block']);
      assert.notEqual(g.gold[0][j],g.gold[1][j]);
      for (const [k,text] of g.texts.entries()) {
        const item = {kind:g.kind, text, work:g.frames[j].work, parent:g.frames[j].parent || '', near:[]};
        query(item,'context');
        assert(g.why[j][k].trim());
        rows.push({key:g.id+'-'+j+k,group:g.id,kind:g.kind,item,gold:g.gold[j][k]});
      }
    }
  }
  const unique = new Set(rows.map(r=>query(r.item,'context')));
  assert.equal(unique.size,rows.length);
  return {groups,rows};
}

function checkHeader(modelHash) {
  return {...header('cross',modelHash),dataHash:checksum};
}

async function record(file) {
  assert(file && !fs.existsSync(file),'请指定新文件');
  const {rows}=cross();
  const plan = prompts(rows);
  return withModel(async ({sha,generate})=>{
    const stream=fs.openSync(file,'wx');
    try {
      fs.writeSync(stream,JSON.stringify(checkHeader(sha))+'\n');
      let done=0;
      for (const [queryHash,text] of plan) {
        const t=Date.now(), answer=await generate(request(text));
        const row={queryHash,ms:Date.now()-t,tokens:answer.usage.total_tokens,scores:decode(answer)};
        fs.writeSync(stream,JSON.stringify(row)+'\n');
        if (++done%20===0 || done===plan.size) console.log('交叉组 '+done+'/'+plan.size);
      }
    } finally {fs.closeSync(stream);}
  });
}

const names = ['text','nearest','background','joint','fusion'];
const order = ['allow','block','defer'];
function stats(s) {
  for (const k of ['trainMs','testMs','testCalls','testTokens']) assert(Number.isSafeInteger(s[k]) && s[k]>0);
}

function vector(data, rows) {
  assert.equal(data.dataHash,checksum);
  assert.equal(data.schema,1);
  assert.deepEqual(data.heads,names);
  stats(data.stats);
  assert.equal(data.results.length, rows.length);
  const actions = {}, interaction={};
  for (const name of names) {actions[name]=new Map();interaction[name]=[];}
  data.results.forEach(([key,...vals],i)=>{
    assert.equal(key,rows[i].key);
    assert.equal(vals.length,names.length);
    const offset=i%4;
    if (offset>=2) assert.deepEqual(vals[0],data.results[i-2][1]);
    if (offset%2===1) assert.deepEqual(vals[2],data.results[i-1][3]);
    vals.forEach((v,j)=>{
      assert(Array.isArray(v) && v.length===3 && v.every(Number.isFinite));
      actions[names[j]].set(key,order[v.indexOf(Math.max(...v))]);
      interaction[names[j]].push(v[1]-v[0]);
    });
  });
  return {actions,interaction,costs:data.stats};
}

function language(raw, rows) {
  const lines = raw.trimEnd().split(/\r?\n/), desc = JSON.parse(lines.shift());
  assert.match(desc.modelHash,/^[0-9a-f]{64}$/);
  assert.deepEqual(desc,checkHeader(desc.modelHash));
  const plan = prompts(rows);
  let ms=0, tokens=0;
  const scores = new Map();
  for (const s of lines) {
    const row=JSON.parse(s);
    assert.deepEqual(Object.keys(row).sort(),['ms','queryHash','scores','tokens']);
    const input=plan.get(row.queryHash);
    assert(input && plan.delete(row.queryHash),'请求重复或不属于该批');
    interpret(row.scores);
    assert(Number.isSafeInteger(row.ms) && row.ms>=0 && Number.isSafeInteger(row.tokens) && row.tokens>0);
    scores.set(input,row.scores);
    tokens+=row.tokens;
    ms+=row.ms;
  }
  assert.equal(plan.size,0,'尚有未录制的请求');
  const actions = {text:new Map(), work:new Map(), context:new Map(), guarded:new Map()};
  const interaction = {text:[],work:[],context:[]};
  for (const {key,item} of rows) {
    const {pred}=classify(item,s=>scores.get(s));
    for (const k of Object.keys(actions)) actions[k].set(key,pred[k]);
    for (const k of Object.keys(interaction))
      interaction[k].push(interpret(scores.get(query(item,k))).contrast);
  }
  return {actions,interaction,costs:{model:desc.modelHash,requests:lines.length,ms,tokens}};
}

function evaluate(rows, run) {
  const metrics={};
  for (const [name,actions] of Object.entries(run.actions)) {
    const m=score(rows,actions);
    const delta=compare(rows,new Map(rows.map(r=>[r.key,'allow'])),actions).bootstrap;
    const v=run.interaction[name];
    let sameText=0,sameContext=0,rankOK=0,rankTie=0;
    for(let i=0;i<rows.length;i+=4) {
      const ok = j=>actions.get(rows[i+j].key)===rows[i+j].gold;
      sameText+=Number(ok(0)&&ok(2))+Number(ok(1)&&ok(3));
      sameContext+=Number(ok(0)&&ok(1))+Number(ok(2)&&ok(3));
      if (v) {
        const sign=rows[i].gold==='block'?1:-1;
        const d=sign*((v[i]-v[i+1])-(v[i+2]-v[i+3]));
        if (Math.abs(d)<1e-9) rankTie++;
        else if (d>0) rankOK++;
      }
    }
    metrics[name]={...m,sameText,sameContext,pairs:rows.length/2,vsHalf:delta,
      interaction:v?{rankOK,rankTie,groups:rows.length/4}:null};
  }
  return {metrics,costs:run.costs};
}

function sealed(name,digest) {
  const text=source('runs/'+name);
  assert.equal(hash(text),digest);
  return text;
}

function verify() {
  const {groups,rows}=cross();
  const bge=vector(JSON.parse(sealed('zh-cross.json','f70e12589ee48f907501df500684965b997dba0385bd3186d25401d9c1ff1723')),rows);
  const lm=language(sealed('4b-cross.jsonl','5ec971323daa4d8dff8166af0bcc46908c0ae0789ef61527c002104f206992cc'),rows);
  assert.equal(lm.costs.model,'00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4');
  const report={bge:evaluate(rows,bge),qwen:evaluate(rows,lm)};
  const results=new Map(rows.map(r=>[r.key,{fusion:bge.actions.fusion.get(r.key),joint:bge.actions.joint.get(r.key),
    context:lm.actions.context.get(r.key),guarded:lm.actions.guarded.get(r.key)}]));
  return {report,groups,results};
}

function display(report) {
  for (const [method,{metrics,costs}] of Object.entries(report)) {
    console.log(method,costs);
    console.log('方式\t判对\t找回\t误送\t同句两端正确\t同背景两端正确\t全对组\t配对方向/同分\t相对一半的整组区间');
    const pct = n=>(n*100).toFixed(1);
    for(const [name,m] of Object.entries(metrics)) {
      const r=m.interaction;
      console.log([name,m.accuracy.n,m.recall.n,m.falsePositiveRate.n,m.sameText,m.sameContext,m.groupAccuracy.n,
        r?r.rankOK+'/'+r.rankTie:'—',[pct(m.vsHalf.low),pct(m.vsHalf.high)].join('…')].join('\t'));
    }
  }
}
module.exports = {cross,record,language,vector,evaluate,verify};
if (require.main===module) (async()=>{
  const args=process.argv.slice(2);
  if(args.length===2 && args[0]==='record') return record(args[1]);
  if(args.length===2 && args[0]==='score') {
    const {rows}=cross();
    return display({local:evaluate(rows,language(fs.readFileSync(args[1],'utf8'),rows))});
  }
  assert(!args.length || args.length===1 && args[0]==='--json','用法  cross.cjs [--json] | record|score <文件.jsonl>');
  const {report}=verify();
  if(args.length) console.log(JSON.stringify(report,null,2));else display(report);
})().catch(e=>{console.error('交叉检验未完成', e.code || e.message.split('\n')[0]);process.exitCode=1;});
