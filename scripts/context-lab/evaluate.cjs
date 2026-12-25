'use strict';
// Recompute metrics from sealed logits. Keep the paired and ordinary denominators separate.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {questions,scoreDirect,source,parse}=require('./challenge.cjs');
const {training,manifest,labels,plan,channels}=require('./representation.cjs');
const {hash}=require('./method.cjs');
const {score,compare}=require('./metrics.cjs');
const {evaluate}=require('./cross.cjs');
const pins={
  "challenge": "f8855071a7e782033abbaf439ff84fc22c50c394088798e2a15f1689472e0a8f",
  "method": "00734ee279c00a72a1eeeec2f6c14463665c2314aebdb7e50fbe834c826ac6b4",
  "a": "ca99a64d76dcf3dea751fa6659bbfbbf13a2745ef6dd955039a435ae42f761c7",
  "b": "66b15974e1a3ffd1d5cf1b1a09a61c8de25c5ef06baadf127b48e6724d2e87b9"
};
const recorded={direct:'eea42ca6b5e474e8312a10250e37d35e549acd230e41dd9d40b8f6258401710f',fit:'25080b07e64169e258b6c1f3342092a594ece6a867e6c271aa097713719fd719'};
const keys=(obj,names)=>assert.deepEqual(Object.keys(obj).sort(),names.split(' ').sort());
function sealed(name,pin){
  const raw=source(name);
  assert.equal(hash(raw),pin,'封存内容变化 '+name);
  return raw;
}
function readers(data){
  const input=data.rows;
  const maps=['a','b'].map(n=>{
    const rows=parse(sealed('runs/blind-'+n+'.jsonl',pins[n]));
    const sorted=input.map(r=>[hash('shuffle-reader25.'+n+r.uid),r.uid]).sort(([a],[b])=>a<b?-1:a===b?0:1);
    assert.equal(rows.length,sorted.length);
    return new Map(rows.map((r,i)=>{
      keys(r,'uid label');assert.equal(r.uid,sorted[i][1]);assert(labels.includes(r.label));
      return [r.uid,r.label];
    }));
  });
  const bySplit={};
  for(const key of ['ordinary','paired']){
    const rows=data[key], [a,b]=maps.map(m=>new Map(rows.map(r=>[r.key,m.get(r.uid)])));
    const disputed=rows.filter(r=>a.get(r.key)!==r.gold||b.get(r.key)!==r.gold);
    bySplit[key]={a:score(rows,a),b:score(rows,b),same:rows.filter(r=>a.get(r.key)===b.get(r.key)).length,
      both:rows.length-disputed.length,disputed:disputed.map(r=>[r.key,r.gold,a.get(r.key),b.get(r.key)])};
  }
  return bySplit;
}

const allowedMargins=[0,.05,.10,.15,.20,.25,.30,.40,.50,.60,.80,1,2,5];
const grid=[.001,.003,.01,.03,.1,.3,1].flatMap(r=>[1,4,16].map(w=>[r,w]));
function outputs(rows,values,margin){
  assert.equal(values.length,rows.length);
  const plain=new Map(),safe=new Map();
  for(const [i,row] of rows.entries()){
    const v=values[i];
    assert(Array.isArray(v)&&v.length===3&&v.every(Number.isFinite),'预测分数有误');
    const action=labels[v.indexOf(Math.max(...v))];
    plain.set(row.key,action);
    safe.set(row.key, action==='block' && v[1]-Math.max(v[0],v[2])<margin ? 'defer':action);
  }
  return {plain,safe};
}
const loss=m=>{
  const {allow,block,defer}=m.confusion;
  return 5*allow.block+allow.defer+2*block.allow+block.defer+defer.allow+3*defer.block;
};
function selection(rows,head){
  const s=head.settings;
  keys(s,'params hits margin loss grid');
  assert.equal(s.grid.length,grid.length);
  const [optimal]=s.grid.map((pair,i)=>{
    assert(Array.isArray(pair)&&pair.length===2&&pair.every(n=>Number.isSafeInteger(n)&&n>=0));
    assert(pair[0]<=rows.length && pair[1]<=5*rows.length);
    return {i,hits:pair[0],loss:pair[1]};
  }).sort((a,b)=>b.hits-a.hits||a.loss-b.loss||a.i-b.i);
  assert.deepEqual(s.params,grid[optimal.i]);
  const base=score(rows,outputs(rows,head.development,0).plain);
  assert.equal(base.accuracy.n,s.hits);
  assert.equal(loss(base),s.loss);
  assert.deepEqual([s.hits,s.loss],s.grid[optimal.i]);
  const margins=allowedMargins.map(m=>{
    const report=score(rows,outputs(rows,head.development,m).safe);
    return {m,report};
  }).filter(e=>e.report.falsePositiveRate.value<=.05 && e.report.unsafeDefer.value<=.05)
    .sort((a,b)=>b.report.recall.n-a.report.recall.n||loss(a.report)-loss(b.report)||a.m-b.m);
  assert(margins.length && margins[0].m===s.margin,'开发边界与录制不一致');
  return {params:s.params,margin:s.margin,plain:base,safe:margins[0].report};
}

function validateFit(trainingRows,rows,data){
  keys(data,'schema recipe costs fitMs heads keys');
  assert.equal(data.recipe,hash(JSON.stringify(manifest(false))));
  assert.equal(data.schema,1);
  assert.deepEqual(data.keys,rows.map(r=>r.key));
  assert(Number.isSafeInteger(data.fitMs)&&data.fitMs>=0);
  keys(data.costs,'fit sides eval');
  for(const [name,items,modes] of [['fit',trainingRows,['both']],['sides',trainingRows,['line','scene']],['eval',rows,channels]]){
    const s=data.costs[name];
    keys(s,'requests ms tokens repeatMs repeatTokens similarity');
    assert.equal(s.requests,plan(items,modes).size);
    for(const k of ['ms','tokens','repeatMs','repeatTokens'])assert(Number.isSafeInteger(s[k])&&s[k]>0);
    assert(Number.isFinite(s.similarity)&&s.similarity>.99999&&s.similarity<=1.0003);
  }
  keys(data.heads,'both line scene');
  const dev={},actions={};
  for(const name of channels){
    const h=data.heads[name];
    keys(h,'development evaluation settings');
    dev[name]=selection(trainingRows,h);
    const {plain,safe}=outputs(rows,h.evaluation,h.settings.margin);
    actions[name]=plain;
    actions[name+'Safe']=safe;
  }
  // Equivalent single-sided inputs must yield the same scores wherever they occur.
  for(let i=0;i<rows.length;i+=4) {
    if(!rows[i].key.startsWith('z'))break;
    for(const j of [0,1]){
      assert.deepEqual(data.heads.line.evaluation[i+j],data.heads.line.evaluation[i+j+2]);
      assert.deepEqual(data.heads.scene.evaluation[i+j*2],data.heads.scene.evaluation[i+j*2+1]);
    }
  }
  return {dev,actions};
}
function subset(rows,actions){
  return Object.fromEntries(Object.entries(actions).map(([name,all])=>[name,new Map(rows.map(r=>[r.key,all.get(r.key)]))]));
}
function results(rows,predictions,paired=false){
  const actions=subset(rows,predictions);
  const scores=Object.fromEntries(Object.entries(actions).map(([k,map])=>[k,score(rows,map)]));
  const metrics=paired?evaluate(rows,{actions,interaction:{}}).metrics:scores;
  const comparisons={};
  for(const k of ['both','bothSafe']){
    comparisons[k]=Object.fromEntries(['line','scene','direct','keep'].map(base=>[base,compare(rows,actions[base],actions[k])]));
  }
  const errors=rows.filter(r=>actions.both.get(r.key)!==r.gold).map(r=>[r.key,r.gold,actions.both.get(r.key)]);
  const byKind={};
  for(const kind of ['comment','danmaku','post']){
    const filtered=rows.filter(r=>r.kind===kind);
    byKind[kind]=Object.fromEntries(Object.entries(subset(filtered,actions)).map(([k,v])=>[k,score(filtered,v)]));
  }
  return {metrics,comparisons,byKind,errors};
}
function criteria(paired,ordinary){
  const out={};
  for(const k of ['both','bothSafe']){
    const a=paired[k],b=ordinary[k],ref=ordinary.direct,control=paired.direct;
    const checks={
      moreRecall:b.recall.n>ref.recall.n, normalProtected:b.falsePositiveRate.n<=ref.falsePositiveRate.n,
      uncertainProtected:b.unsafeDefer.n<=ref.unsafeDefer.n,aboveChance:a.accuracy.value>.5&&a.vsHalf.low>0,
      bothDirections:a.sameText>control.sameText&&a.sameContext>control.sameContext,complete:a.groupAccuracy.n>0,
      beatsUnilateral:[paired,ordinary].every(split=>split[k].accuracy.n>Math.max(split.scene.accuracy.n,split.line.accuracy.n)),
    };
    out[k]={checks,advance:Object.values(checks).every(Boolean)};
  }
  return out;
}
function summarize(fit,raw){
  sealed('challenge.cjs',pins.challenge);
  sealed('method.cjs',pins.method);
  const data=questions(),direct=scoreDirect(raw,data.rows);
  const {dev,actions}=validateFit(training(),data.rows,fit);
  actions.direct=direct.actions;
  actions.keep=new Map(data.rows.map(r=>[r.key,'allow']));
  const paired=results(data.paired,actions,true),ordinary=results(data.ordinary,actions);
  const report={readers:readers(data),dev,costs:{...fit.costs,fitMs:fit.fitMs,direct:direct.costs},
    paired,ordinary,criteria:criteria(paired.metrics,ordinary.metrics)};
  return {report,actions};
}
function verify(){
  return summarize(JSON.parse(sealed('runs/2b-fit.json',recorded.fit)),sealed('runs/2b-direct.jsonl',recorded.direct));
}
function print(r){
  console.log('训练参数和折外正确数');
  for (const [k,s] of Object.entries(r.dev))console.log(k,s.params,s.margin,s.plain.accuracy.n,s.safe.accuracy.n);
  console.log(r.costs);
  for(const k of ['paired','ordinary']){
    const a=r.readers[k];
    console.log(k,'两次复评均同意原标注',a.both+'/'+a.a.count,'两次一致',a.same);
    console.log('方法\t总数\t判对\t找回\t误送\t越界\t延期\t同句对\t同境对\t整组');
    for(const [name,m] of Object.entries(r[k].metrics))
      console.log([name,m.count,m.accuracy.n,m.recall.n,m.falsePositiveRate.n,m.unsafeDefer.n,m.count-m.coverage.n,
        m.sameText??'-',m.sameContext??'-',k==='paired'?m.groupAccuracy.n:'-'].join('\t'));
  }
  console.log('达到继续研究条件',r.criteria);
}
module.exports={verify,summarize,readers,results,selection,outputs,validateFit,criteria};
if(require.main===module)try{
  const args=process.argv.slice(2),json=args.at(-1)==='--json';
  if(json)args.pop();
  assert(!args.length || (args[0]==='score'&&args.length===3),'使用 evaluate.cjs [score <分类.json> <直接.jsonl>] [--json]');
  const {report}=args.length?summarize(JSON.parse(fs.readFileSync(args[1],'utf8')),fs.readFileSync(args[2],'utf8')):verify();
  if(json)console.log(JSON.stringify(report,null,2));else print(report);
}catch(e){console.error('评测未完成',e.code||e.message.split('\n')[0]);process.exitCode=1;}
