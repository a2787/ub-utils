'use strict';
// OB-AI-024. Only synthetic content. One query never includes another test item.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {query,hash,request,decode,interpret}=require('./method.cjs');
const {header}=require('./experiment.cjs');
const {withModel}=require('./runner.cjs');
const {cross,evaluate}=require('./cross.cjs');
const {views,decide,methodHash}=require('./residual.cjs');
const {score,compare}=require('./metrics.cjs');

const pins={
  flip:'f376ed30eecf1f0b00a97100a528de8e3df58bc0973da36f0733c05e1f26c6d7',
  free:'36a2f7c12122593e4068d957bfcecc990d4083d4daf7583e290b313874d78dcb',
  'reader-a':'ab97263050e30cf8b0317ce0122f89c48f325da27cf40b171ad81d84ecd94ca0',
  'reader-b':'d7250fcca5a647fafef498a9d30feae03c796b9f2fe0b85943de0c1cee387f1f',
};
const labels=['allow','block','defer'];
const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
const read=name=>fs.readFileSync(path.join(__dirname,name),'utf8').replace(/\r\n/g,'\n');
function sealed(name,key) {
  const s=read(name);
  assert.equal(hash(s),pins[key],name+' 摘要不符');
  return s.trimEnd().split('\n').map(l=>JSON.parse(l));
}

function questions() {
  assert.equal(methodHash,'c0420d659c3d8ba191cdf5f7f34e1ef2a887a54886752965876b0dea89fde6a0');
  const seen = new Set(cross().rows.map(r=>clean(r.item.text)));
  for (const name of ['contrast','attribution','frame','transfer']) {
    for(const line of read(name+'.zh.jsonl').trim().split('\n')) seen.add(clean(JSON.parse(line).text));
  }
  const reserve=text=>{
    const s=clean(text);
    assert(s && !seen.has(s),'正文跨组重复');
    seen.add(s);
  };
  const flip=[],free=[];
  const make=(key,group,item,gold,why)=>{
    query(item,'context');
    assert(labels.includes(gold) && typeof why==='string' && why.trim());
    // Same serialization as the shuffled blind-reading deck.
    const uid=hash('OB24-A'+JSON.stringify(item)).slice(0,10);
    return {key,group,item,gold,kind:item.kind,uid};
  };
  const groups=sealed('flip.zh.jsonl','flip');
  for(const [i,g] of groups.entries()) {
    assert.equal(g.id,'y'+String(i+1).padStart(2,'0'));
    for(const a of [g.frames,g.texts,g.gold,...g.gold,g.why,...g.why]) assert.equal(a.length,2);
    g.texts.forEach(reserve);
    for (const j of [0,1]) {
      assert.deepEqual(g.gold[j].slice().sort(),['allow','block']);
      assert.notEqual(g.gold[0][j],g.gold[1][j]);
      for(const [k,text] of g.texts.entries()) {
        const item={kind:g.kind,text,work:g.frames[j].work,parent:g.frames[j].parent||'',near:[]};
        flip.push(make(g.id+'-'+j+k,g.id,item,g.gold[j][k],g.why[j][k]));
      }
    }
  }
  for(const [i,r] of sealed('free.zh.jsonl','free').entries()) {
    assert.equal(r.id,'u'+String(i+1).padStart(2,'0'));
    const {kind,text,work,parent,near}=r;
    reserve(text);
    free.push(make(r.id,r.id,{kind,text,work,parent,near},r.expected,r.why));
  }
  assert.equal(flip.length,128);
  assert.equal(free.length,96);
  const rows=[...flip,...free];
  assert.equal(new Set(rows.map(r=>r.uid)).size,rows.length);
  return {groups,flip,free,rows};
}

function tasks(rows) {
  const unique=new Map();
  for(const {item} of rows) for(const value of Object.values(views(item))) unique.set(hash(value),value);
  return new Map([...unique].sort(([a],[b])=>a.localeCompare(b)));
}

function metadata(modelHash) {
  return {...header('standalone',modelHash),dataHash:hash(pins.flip+pins.free),residual:methodHash};
}
async function record(file) {
  assert(file && !fs.existsSync(file),'需要新文件');
  const all=tasks(questions().rows);
  await withModel(async({generate,sha})=>{
    const fd=fs.openSync(file,'wx');
    let done=0;
    try {
      fs.writeSync(fd,JSON.stringify(metadata(sha))+'\n');
      for(const [queryHash,s] of all) {
        const start=Date.now(),a=await generate(request(s));
        fs.writeSync(fd,JSON.stringify({queryHash,ms:Date.now()-start,tokens:a.usage.total_tokens,scores:decode(a)})+'\n');
        if(++done%40===0||done===all.size)console.log(done+'/'+all.size);
      }
    }finally{fs.closeSync(fd);}
  });
}

const models={
  '4b-standalone':'00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
  'instruct-standalone':'3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597',
};
const records={'4b-standalone':'78b2704798acdfe63b893689c6de52f08be6b78d38c9d874aaa2d60bb732fc55','instruct-standalone':'f07701b97299f2004c9186753c94f078e6a7cb87b4a5542b1312080fb78774a1'};
function predictions(rows,reader) {
  return new Map(rows.map(r=>[r.key,reader.get(r.uid)]));
}
function blind(set) {
  const ordered=set.rows.map(r=>r.uid).sort();
  const maps=['reader-a','reader-b'].map(name=>{
    const src=sealed('runs/'+name+'.jsonl',name);
    assert.deepEqual(src.map(r=>r.uid),ordered,'复判与原始输入顺序不符');
    return new Map(src.map(v=>{
      assert.deepEqual(Object.keys(v).sort(),['label','uid']);
      assert(labels.includes(v.label));
      return [v.uid,v.label];
    }));
  });
  const report={};
  for(const split of ['flip','free']) {
    const rows=set[split];
    const [a,b]=maps.map(m=>predictions(rows,m));
    const consistent=rows.filter(r=>a.get(r.key)===b.get(r.key));
    const different=rows.filter(r=>a.get(r.key)!==r.gold||b.get(r.key)!==r.gold);
    report[split]={size:rows.length,a:score(rows,a),b:score(rows,b),
      same:consistent.length,bothAgree:rows.length-different.length,
      disputed:different.map(r=>({key:r.key,original:r.gold,a:a.get(r.key),b:b.get(r.key)}))};
  }
  return report;
}

function parse(raw,set=questions()) {
  const lines=raw.trimEnd().split(/\r?\n/),head=JSON.parse(lines.shift());
  assert.match(head.modelHash,/^[0-9a-f]{64}$/);
  assert.deepEqual(head,metadata(head.modelHash));
  const plan=tasks(set.rows),scores=new Map();
  const durations=new Map();
  for(const line of lines) {
    const row=JSON.parse(line);
    assert.deepEqual(Object.keys(row).sort(),['ms','queryHash','scores','tokens']);
    assert(plan.delete(row.queryHash),'输入缺失或重复');
    assert(Number.isSafeInteger(row.ms)&&row.ms>=0&&Number.isSafeInteger(row.tokens)&&row.tokens>0);
    interpret(row.scores);
    scores.set(row.queryHash,row.scores);
    durations.set(row.queryHash,[row.ms,row.tokens]);
  }
  assert.equal(plan.size,0,'记录不完整');
  const costs=ids=>{
    let ms=0,tokens=0;
    for(const key of ids.keys()){const [t,n]=durations.get(key);ms+=t;tokens+=n;}
    return {requests:ids.size,ms,tokens};
  };
  const report={modelHash:head.modelHash,costs:costs(scores)};
  const result=new Map();
  for(const split of ['flip','free']) {
    const rows=set[split],actions={},interaction={residual:[]};
    for(const row of rows) {
      const {pred,evidence}=decide(row.item,h=>scores.get(h));
      result.set(row.key,pred);
      interaction.residual.push(evidence);
      for(const [key,v] of Object.entries(pred)) (actions[key]||=new Map()).set(row.key,v);
    }
    const comp={};
    for(const k of ['residual','conservative','text','background'])comp[k]=compare(rows,actions.full,actions[k]);
    const metrics=split==='flip' ? evaluate(rows,{actions,interaction}).metrics :
      Object.fromEntries(Object.entries(actions).map(([k,m])=>[k,score(rows,m)]));
    const fullOnly=new Set(rows.map(r=>hash(views(r.item).full)));
    const baseline=metrics.full;
    const criteria={};
    for(const k of ['residual','conservative']) {
      const m=metrics[k];
      criteria[k]=m.falsePositiveRate.n<=baseline.falsePositiveRate.n && m.unsafeDefer.n<=baseline.unsafeDefer.n &&
        m.recall.n>baseline.recall.n;
    }
    report[split]={metrics,comp,criteria,costs:costs(tasks(rows)),fullOnly:costs(fullOnly)};
  }
  return {report,result};
}

function verify() {
  const set=questions(),readers=blind(set),runs={};
  for(const [name,id] of Object.entries(models)) {
    const raw=read('runs/'+name+'.jsonl');
    assert.equal(hash(raw),records[name],'封存摘要不符 '+name);
    const r=parse(raw,set);
    assert.equal(r.report.modelHash,id);
    runs[name]=r;
  }
  return {readers,runs};
}

function print(report) {
  console.log(report.modelHash,report.costs);
  for(const key of ['flip','free']) {
    const split=report[key];
    console.log(key,split.costs,'其中原始',split.fullOnly);
    console.log('方法\t判对\t找回\t误送正常\t越过待定\t延期\t同句对\t同背景对\t全对组');
    for(const [name,m] of Object.entries(split.metrics))
      console.log([name,m.accuracy.n,m.recall.n,m.falsePositiveRate.n,m.unsafeDefer.n,
        m.count-m.coverage.n,m.sameText??'-',m.sameContext??'-',key==='flip'?m.groupAccuracy.n:'-'].join('\t'));
  }
}

module.exports={questions,tasks,record,parse,blind,verify};
if(require.main===module)(async()=>{
  const args=process.argv.slice(2);
  if(args.length===2&&args[0]==='record')return record(args[1]);
  if(args.length===2&&args[0]==='score')return print(parse(fs.readFileSync(args[1],'utf8')).report);
  assert(!args.length||args.length===1&&args[0]==='--json','用法  standalone.cjs [--json] | record|score <文件.jsonl>');
  const {runs,readers}=verify();
  if(args.length)console.log(JSON.stringify({readers,runs:Object.fromEntries(Object.entries(runs).map(([name,r])=>[name,r.report]))},null,2));
  else {
    for(const [split,r] of Object.entries(readers))console.log(split,'两次复判均同意原标注',r.bothAgree+'/'+r.size);
    for(const r of Object.values(runs))print(r.report);
  }
})().catch(e=>{console.error('单条检验未完成',e.code||e.message.split('\n')[0]);process.exitCode=1;});
