'use strict';
// 只回放已封存的记录。新推理仅在 run / try 明确请求时启用，不联网下载。
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {hash, request, decode, classify, query} = require('./method.cjs');
const {ask, read, judge, stance} = require('./attribution.cjs');
const v1 = require('./experiment.cjs');
const v2 = require('./attribution-run.cjs');
const frame = require('./frame.cjs');
const {dataset, prompts, splits} = require('./corpus.cjs');
const {withModel} = require('./runner.cjs');
const {render} = require('./demo.cjs');

const checksums = {
  '4b-dev':'f30c70cddd87048453c429cfbfed549e564ad7d9cb59e293965bee204b7f5953',
  '2b-dev':'e3968bb5afb25babca1025ca3b788bff65f1d2b134630f3f059d2aec10f883e6',
  '4b-test':'7c4a9eb12a364d0b56efc061aeb26fb12149a4792905dd9533454860bde95845',
  '4b-challenge':'c95acdd2d0d5541f869ecdff8dae8720e6af39f076de5a23595cd6747656117c',
  '4b-attribution':'cb2164be3a2cbbec6b29fb8bda0752004fe82a3df81b76683842af74114462a0',
  '4b-frame':'0b892a1aea4766f7d9e5d10f99cfea6505b3ab7204108a145440a97c93d61141',
};
const models = {
  '4b':'00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
  '2b':'aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223',
};
const tags = {
  privacy:'隐私',referent:'指向谁',insult:'侮辱',practical:'实际用途',friendly:'善意玩笑',
  audio:'声音',ridicule:'嘲弄',tone:'语气',object:'谈论物品',roleplay:'角色扮演',quotation:'引用',
  harassment:'纠缠',pileon:'围攻',reminder:'提醒',spam:'刷屏',vote:'投票',purpose:'沟通目的',
  game:'游戏',product:'产品',critique:'批评',frame:'前因',distractor:'干扰信息',stance:'作者立场',
  consequence:'后果',reaction:'即时反应',ownership:'言语归属',irony:'反讽',praise:'称赞',title:'标题',
  replay:'回放',literal:'字面含义',coaching:'指导',exclusion:'排挤',staging:'布景',scope:'影响范围',
  report:'转述',inquiry:'询问',intent:'意图',performance:'表演',depiction:'描写',material:'素材',
  noise:'噪声',fiction:'虚构情节',joke:'玩笑',rebuttal:'反驳',source:'来源',mockery:'挖苦',colloquial:'口语',
};

function checkSplit(split) {
  assert([...splits,'attribution','frame'].includes(split), '分组应为 dev、test、challenge、attribution 或 frame');
}

function parse(split, raw) {
  checkSplit(split);
  return splits.includes(split) ? v1.parse(raw,split) : v2.parse(raw,split);
}

function verify() {
  const recordings = {};
  for (const [name,digest] of Object.entries(checksums)) {
    const [model,split] = name.split('-');
    const raw = fs.readFileSync(path.join(__dirname,'runs',name+'.jsonl'),'utf8').replace(/\r\n/g,'\n');
    assert.equal(hash(raw),digest,'封存记录变化，禁止混用新旧数据 '+name);
    const entry = parse(split,raw);
    assert.equal(entry.report.modelHash,models[model]);
    recordings[name] = entry;
  }
  return recordings;
}

// 四种组合分开打分。只在回放时按原始行列把独立记录放在同一张表中。
function pairedCollection(actions) {
  const {questions,source,parse}=require('./challenge.cjs');
  const {paired}=questions();
  const groups=parse(source('paired.zh.jsonl')).map((g,i)=>({
    kind:g.kind, variants:paired.slice(i*4,i*4+4).map(({key,item,gold},j)=>{
      const row=Math.floor(j/2), col=j%2;
      assert.equal(key,g.id+'-'+row+col);
      assert.equal(gold,g.gold[row][col]);
      const pred={};
      for (const name of ['line','scene','direct','both','safe']) {
        const a=actions[name==='safe'?'bothSafe':name];
        assert(a.has(key),'缺少单格录制');
        pred[name]=a.get(key);
      }
      return {text:item.text, work:item.work, parent:item.parent, expected:gold, why:g.why[row][col],pred};
    }),
  }));
  return {model:'Qwen3.5-2B · Q4_K_M',groups};
}

function demo(recordings) {
  // 首组选择一个直接上文能改变判定、也含未识别歧义的例子。筛选不剔除失败例。
  const first = ['g23','g25','g29'];
  const priority = id=>first.includes(id) ? first.indexOf(id) : first.length;
  const groups = dataset().sort((a,b)=>priority(a.id)-priority(b.id)).map(g=>({
    ...g, variants:g.variants.map(v=>{
      const phenomenon = tags[v.phenomenon];
      assert.equal(typeof phenomenon,'string');
      return {...v,phenomenon,pred:recordings['4b-'+g.split].results.get(g.id+'-'+v.id)};
    }),
  }));
  const small = require('./vector.cjs').verify();
  const transfer = {model:'BGE-small-zh-v1.5 · 线性分类',groups:small.groups.map(g=>({
    ...g, variants:g.variants.map(v=>({...v,pred:small.results.get(g.id+'-'+v.id)})),
  }))};
  const paired=pairedCollection(require('./evaluate.cjs').verify().actions);
  return render({model:'Qwen3.5-4B · Q4_K_M',groups,transfer,paired});
}

function pretty(name,report) {
  const head = name+'   '+report.costs.requests+' 次本机推理，'+report.costs.tokens+' tokens，合计 '+(report.costs.ms/1000).toFixed(1)+' 秒';
  const lines = [head, '路径\t判对\t送审正确\t应审找回\t误送正常\t误送待定\t非延期\t异判两端都对'];
  const names = {text:'原句',work:'主题',context:'上下文',guarded:'暂缓条件',attributed:'归属复核',masked:'遮住正文'};
  for (const [key,m] of Object.entries(report.metrics))
    lines.push([names[key],...[m.accuracy,m.precision,m.recall,m.falsePositiveRate,m.unsafeDefer,m.coverage,m.flip]
      .map(x=>x.n+'/'+x.d)].join('\t'));
  if (report.byType) for (const [type,row] of Object.entries(report.byType))
    lines.push('  '+type+' 送审 '+row.before+' → '+row.after+' / '+row.count);
  return lines.join('\n');
}

// 用户自拟对照仅接受已知字段。绝不按编号、文件名或金标构造提示。
function examples(raw) {
  if (Buffer.byteLength(raw)>64000) throw Error('输入过长');
  let data;
  try { data = JSON.parse(raw.replace(/^\uFEFF/,'')); }
  catch { throw Error('需要 UTF-8 JSON 对象或数组'); }
  const items = Array.isArray(data) ? data : [data];
  if (items.length<1 || items.length>8) throw Error('每次可比较 1 到 8 段语境');
  return items.map((v,index)=>{
    try {
      assert(v && typeof v==='object' && !Array.isArray(v));
      assert(Object.keys(v).every(k=>['kind','text','work','parent','near'].includes(k)));
      const item = {work:'',parent:'',near:[],...v};
      assert(typeof item.kind==='string' && item.text.length<=360 && item.work.length<=240
        && item.parent.length<=240 && item.near.every(x=>x.length<=100));
      query(item,'context');
      return {item};
    } catch { throw Error('第 '+(index+1)+' 条输入不符合约定，请检查类型、字段和长度'); }
  });
}

async function predict(rows, generate) {
  const raw = new Map(), voices = new Map(), frames = new Map();
  for (const content of prompts(rows).values()) raw.set(content,decode(await generate(request(content))));
  const results = [];
  for (const {item} of rows) {
    const {pred,reason} = classify(item,content=>raw.get(content));
    const full = query(item,'context');
    if (pred.context==='block' && !voices.has(full)) voices.set(full,read(await generate(ask(full))));
    const check = voices.get(full);
    const scene = frame.mask(item);
    if (pred.context==='block' && !frames.has(scene)) frames.set(scene,[
      frame.read(await generate(frame.ask(scene,false))),frame.read(await generate(frame.ask(scene,true))),
    ]);
    results.push({...pred,guardReason:reason,voice:check ? stance(check) : null,
      attributed:judge(pred.context,check),masked:frame.judge(pred.context,frames.get(scene))});
  }
  return {requests:raw.size+voices.size+2*frames.size,results};
}

const help = [
  'OmniBlock · 中文语境实验室  |  node scripts/context-lab/index.cjs <命令>',
  'replay [--json]                   校验并重算六份语言模型录制（默认，不启动模型）',
  'demo <新文件.html>                生成不联网的互动回放',
  'score <分组> <记录.jsonl> [--json]  校验一份本地录制并计分',
  'run <分组> <新文件.jsonl>         运行本机模型，保留新记录',
  'try                              从标准输入读取 1 到 8 条 JSON，自拟语境对照',
  '分组为 dev / test / challenge / attribution / frame。run 与 try 需要本机 OB_LLAMA_SERVER、OB_GGUF。',
  '另见 node scripts/context-lab/vector.cjs 及 node scripts/context-lab/cross.cjs，分别重算句向量与交叉测试。',
  '示例输入  {"kind":"comment","text":"说得真好","work":"演讲","parent":"你觉得我的结尾如何？"}',
  'block 只表示提请人工复核，allow 表示保留，defer 表示暂缓判断。详情见同目录 README.md。',
].join('\n');

async function main(args) {
  const [command='replay',one,two,three] = args;
  const print = entries => {
    if (args.at(-1)==='--json') console.log(JSON.stringify(entries,null,2));
    else console.log(Object.entries(entries).map(([k,r])=>pretty(k,r)).join('\n\n'));
  };
  if (['help','--help','-h'].includes(command)) return console.log(help);
  if (command==='replay' && (args.length<=1 || (args.length===2 && one==='--json'))) {
    const entries = verify();
    print(Object.fromEntries(Object.entries(entries).map(([k,v])=>[k,v.report])));
  } else if (command==='demo' && args.length===2 && /\.html$/i.test(one)) {
    fs.writeFileSync(one,demo(verify()),{flag:'wx',encoding:'utf8'});
    console.log('已生成单文件离线体验，直接用浏览器打开即可。');
  } else if (command==='score' && (args.length===3 || (args.length===4 && three==='--json'))) {
    checkSplit(one);
    print({[one]:parse(one,fs.readFileSync(two,'utf8')).report});
  } else if (command==='run' && args.length===3 && /\.jsonl$/i.test(two)) {
    checkSplit(one);
    const progress = (n,total)=>console.error('已完成 '+n+'/'+total+' 个输入');
    const report = splits.includes(one) ? await v1.record(one,two,progress) : await v2.record(two,progress,one);
    print({[one]:report});
  } else if (command==='try' && args.length===1) {
    if (process.stdin.isTTY) console.error('请输入一行 JSON 后回车。');
    const parts = [];
    let bytes = 0;
    for await (const part of process.stdin) {
      bytes += part.length;
      if (bytes>64000) throw Error('输入过长');
      parts.push(part);
      if (process.stdin.isTTY) break;
    }
    const inputs = examples(Buffer.concat(parts).toString('utf8'));
    const report = await withModel(async ({sha,generate})=>({modelHash:sha,...await predict(inputs,generate)}));
    console.log(JSON.stringify(report,null,2));
  } else throw Error(help);
}

module.exports = {verify, demo, pairedCollection, examples, predict, parse, main};
if (require.main === module) main(process.argv.slice(2)).catch(e=>{
  // 不把正文、语料行或本机绝对路径带入错误输出。
  const message = e.message===help ? help : e.code==='EEXIST' ? '目标已存在，请选新文件' :
    e.code==='ENOENT' ? '找不到输入文件或输出目录' :
      e instanceof SyntaxError ? '记录格式错误' : e.path ? '无法打开本机文件' : e.message.split('\n')[0];
  console.error('语境实验未完成。'+message);
  process.exitCode = 1;
});
