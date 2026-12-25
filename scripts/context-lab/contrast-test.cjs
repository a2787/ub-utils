'use strict';
// 人工合成。覆盖交叉集、独立输入、离线 UI 的可验证边界。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {cross,language,vector,evaluate,verify}=require('./cross.cjs');
const lab=require('./standalone.cjs');
const {views,decide}=require('./residual.cjs');
const {hash}=require('./method.cjs');
const read=name=>fs.readFileSync(path.join(__dirname,'runs',name),'utf8');

test('交叉组每行、每列均有保留和送审，原句或背景一侧无法答对完整配对',()=>{
  const {groups,results,report}=verify();
  assert.equal(groups.length,30);
  assert.equal(results.size,120);
  const v=report.bge.metrics,q=report.qwen.metrics;
  assert.deepEqual([v.text.accuracy.n,v.fusion.accuracy.n,q.text.accuracy.n,q.context.accuracy.n],[60,65,53,59]);
  assert.deepEqual([v.background.sameContext,q.text.sameText,v.text.sameText,q.context.sameText,q.context.sameContext],[0,0,0,5,2]);
  assert.deepEqual([v.fusion.groupAccuracy.n,q.context.groupAccuracy.n],[0,0]);
  assert.equal(q.context.interaction.rankOK,25);
  assert.equal(q.context.interaction.rankTie,0);
  assert.equal(q.text.interaction.rankTie,30);
  assert(v.fusion.vsHalf.low<=0);
  assert.equal(report.qwen.costs.requests,220);
});

test('人工合成理想和反向输入区分两种判对率与交互方向，不偷看另三格预测',()=>{
  const {rows}=cross();
  const good=new Map(rows.map(r=>[r.key,r.gold]));
  const bad=new Map(rows.map(r=>[r.key,r.gold==='allow'?'block':'allow']));
  const r=evaluate(rows,{actions:{good,bad},interaction:{good:rows.map(t=>t.gold==='block'?1:-1),bad:rows.map(t=>t.gold==='block'?-1:1)}});
  assert.equal(r.metrics.good.groupAccuracy.n,30);
  assert.equal(r.metrics.good.sameText,60);
  assert.equal(r.metrics.good.sameContext,60);
  assert.equal(r.metrics.good.interaction.rankOK,30);
  assert.equal(r.metrics.bad.interaction.rankOK,0);
  assert.equal(r.metrics.bad.groupAccuracy.n,0);
});

test('交叉录制必须恰好覆盖所有输入，不能错配分数或混入别组',()=>{
  const {rows}=cross();
  const [head,one,two,...rest]=read('4b-cross.jsonl').trim().split(/\r?\n/);
  for(const fake of [[head,one,...rest],[head,two,two,...rest],
    [head.replace('"cross"','"bad"'),one,two,...rest],[head,one,two,...rest,one]]) {
    assert.throws(()=>language(fake.join('\n'),rows));
  }
  for(const mutate of [d=>d.results.reverse(),d=>d.results[1][1][0]+=1,
    d=>d.results[1][3][0]+=1,d=>d.results[2][4][2]=NaN,d=>d.stats.testCalls=0]) {
    const data=JSON.parse(read('zh-cross.json'));
    mutate(data);
    assert.throws(()=>vector(data,rows));
  }
});

test('新组与旧题隔离，独立复判按匿名输入匹配，保留分歧',()=>{
  const q=lab.questions(),v=lab.blind(q);
  assert.equal(q.rows.length,224);
  assert.equal(lab.tasks(q.rows).size,544);
  assert.deepEqual([v.flip.bothAgree,v.free.bothAgree,v.free.same],[128,86,92]);
  assert.equal(v.free.disputed.length,10);
  const all=structuredClone(q);all.rows[4].uid=all.rows[5].uid;
  assert.throws(()=>lab.blind(all));
});

test('遮罩先于评分且不泄露标签，两个阈值含等号均不送审',()=>{
  const base={kind:'comment',text:'当前甲',parent:'上句乙',work:'主题丙',near:[],gold:'伪标签',id:'测试编号'};
  const t=views(base);
  assert(!JSON.stringify(t).match(/伪标签|测试编号/));
  assert(!t.text.match(/上句乙|主题丙/));
  assert(!t.background.includes('当前甲'));
  assert.equal(t.background,views({...base,text:'当前丁'}).background);
  const sample=(s,u=-4)=>decide(base,key=>key===hash(t.full)?[-2,-2-s,u]:[-1,-1,-2]).pred;
  assert.equal(sample(.75).residual,'allow');
  assert.equal(sample(.751).residual,'block');
  assert.equal(sample(1.25).conservative,'allow');
  assert.equal(sample(1.251).conservative,'block');
  assert.equal(sample(0,0).residual,'defer');
  assert.throws(()=>decide(base,()=>[1,2,-3]));
});

test('单条录制检查三个视图、独立请求/合并成本、缺项和篡改',()=>{
  const q=lab.questions(), {runs}=lab.verify();
  assert.equal(Object.keys(runs).length,2);
  for (const [name,{report,result}] of Object.entries(runs)) {
    assert.equal(result.size,224);
    assert.equal(report.costs.requests,544);
    assert.equal(report.flip.fullOnly.requests,128);
    assert.equal(report.free.fullOnly.requests,96);
    assert.equal(report.flip.metrics.text.sameText,0);
    assert.equal(report.flip.metrics.background.sameContext,0);
    const raw=read(name+'.jsonl').trim().split(/\r?\n/);
    for(const mutate of [a=>a.pop(),a=>a[1]=a[2],a=>a[0]=a[0].replace(/standalone/,'cross'),
      a=>a[2]=JSON.stringify({...JSON.parse(a[2]),tokens:-1}),a=>a[3]=JSON.stringify({...JSON.parse(a[3]),scores:[0]})]){
      const copy=raw.slice();mutate(copy);
      assert.throws(()=>lab.parse(copy.join('\n'),q));
    }
  }
});
