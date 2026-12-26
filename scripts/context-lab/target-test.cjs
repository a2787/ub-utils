'use strict';
// OB-AI-029. Test data, scores and labels in this file are artificial.
const assert = require('node:assert/strict');
const {test} = require('node:test');
const corpus = require('./target_data.cjs');
const {hash,request} = require('./method.cjs');
const {deck,layout,best,choose,together,unpack} = require('./target_method.cjs');
const {digest,parse,decide,acceptance,evaluate} = require('./target_score.cjs');
const fast = require('./target_links.cjs');
const {prefix,header} = require('./target_run.cjs');

function fixture() {
  const grid = [{
    texts:['小胡子没用','白围巾滚吧','红靴子真菜'],
    works:['甲','乙','丙'].map(a=>['小胡子','白围巾','红靴子'].map(b=>a+b+'在表演')),
    marks:['ABD','BDA','DAB'],
    why:['甲','乙','丙'].map(s=>[s+'一',s+'二',s+'三']),
  }];
  const single = ['好球漂亮','教练蠢货','他真行啊'].map((text,i)=>({
    text, facts:['运动场上有'+i+'名运动员'],ref:i===2?-1:0,gold:corpus.labels[i],why:'短句'+i,
  }));
  return {grid,single};
}
function make({grid,single} = fixture(), old = []) {
  return corpus.assemble(grid,single,old,1);
}
function mock(sets) {
  const jobs=deck(sets);
  const records=jobs.map(j=>({id:j.id,scores:j.options.map((_,k)=>k===1?0:-1),us:7,tokens:10}));
  const serial=entries=>entries.map(r=>JSON.stringify(r)).join('\n')+'\n';
  const h=header('2b',jobs);
  const raw=serial([h,...records]);
  const features=fast.manifest(sets).map(({id,parts})=>({id,whole:parts.map((_,i)=>-i/4),
    token:parts.map((_,i)=>i/4),us:10}));
  const link=serial([{version:1,model:fast.expected},...features]);
  return {jobs,records,h,raw,serial,link,features};
}
test('三行三列和位置的条件分布一致，单条题按长度配平',()=>{
  const {grid,single}=make();
  assert.equal(grid.length,9);
  assert.equal(single.length,3);
  for (const key of ['j','k','ref']) for(let k=0;k<3;k++) {
    const rows=grid.filter(r=>r[key]===k);
    assert.deepEqual(rows.map(r=>r.gold).sort(),['allow','block','defer']);
  }
  for (const r of grid) assert.equal(corpus.split(r.work)[r.ref][0], '甲乙丙'[r.j]);
  assert.equal(single[2].ref,-1);
});
test('拒绝同文跨组、泄题、位置越界、背景分段错误、长度偏差与标签捷径',()=>{
  for(const alter of [
    x=>x.grid[0].texts[2]='白围 巾滚吧！',
    x=>x.grid[0].marks[1]='ADB',
    x=>x.grid[0].works[0][1]='这人说小胡子没用。',
    x=>x.grid[0].works[1][0]='这人说小胡子没用',
    x=>x.grid[0].why[0][1]='',
    x=>x.single[2].text+='？啊',
    x=>x.single[2].ref=1,
    x=>x.single[2].gold='allow',
    x=>x.single[0].facts=['昨天有人在唱歌','旁边有人围观'],
  ]) {
    const f=fixture();alter(f);assert.throws(()=>make(f));
  }
  assert.throws(()=>make(fixture(),[{text:'小胡子没用!!',work:''}]), /重复/);
  assert.throws(()=>make(fixture(),[{text:'从未用过',work:'运动场上有1名运动员'}]),/重复/);
});
test('录制只取文本场景，不能接触位置与参考判断，原办法字节一致',()=>{
  const suites=make(), jobs=deck(suites), blind={};
  for (const [name,rows] of Object.entries(suites)) {
    blind[name]=rows.toReversed().map(({text,work})=>({text,work,why:'无效',gold:'B',ref:-1}));
  }
  assert.deepEqual(deck(blind),jobs);
  for (const j of jobs) {
    assert.equal(hash(JSON.stringify(j.input)),j.id);
    assert(!/gold|ref|why|group|无效|甲一|g01-/.test(JSON.stringify(j.input)));
    if (j.type==='old') assert.deepEqual(j.input,request(j.input.messages[1].content));
  }
  const a=layout(suites.grid[1]);
  assert.deepEqual(a.point.map(p=>Object.values(JSON.parse(p.input.messages[1].content).作品说明)),
    [['甲小胡子在表演','甲白围巾在表演','甲红靴子在表演'],['甲白围巾在表演','甲红靴子在表演','甲小胡子在表演']]);
  assert.equal(layout(suites.single[0]).point.length,1);
  assert.equal(layout(suites.single[0]).full.id,layout(suites.single[0]).each[0].id);
});
test('对齐轮换编号，无候选、分歧或最高并列时不强选',()=>{
  assert.deepEqual([best([0,-1,-1,-1]),best([-1,-1,0,-1],1)],[0,0]);
  assert.equal(best([0,-1,-2],1),1);
  assert.equal(best([0,-1,0]),-1);
  assert.equal(best([-1,0],0),-1);
  assert.equal(together([1,0]),-1);
  assert.equal(together([2,2]),2);
  for(const invalid of [[0,NaN], [0,,0], [1,-2],[-1],[0,-1,-1,-1,-1]]) assert.throws(()=>best(invalid));
  const a=layout(make().grid[0]);
  const p=k=>({scores:[0,1,2,3].map(i=>i===k?0:-1)});
  const calls=[];
  const byId=new Map([[a.point[0].id,p(0)],[a.point[1].id,p(2)],[a.each[0].id,{scores:[0,-1,-2]}]]);
  const get=id=>{calls.push(id);return byId.get(id);};
  assert.deepEqual(choose(a,get),{pointers:[0,0],ref:0,routed:'block'});
  assert.deepEqual(calls,[a.point[0].id,a.point[1].id,a.each[0].id]);
  byId.set(a.point[1].id,p(1));calls.length=0;
  assert.deepEqual(choose(a,get),{pointers:[0,2],ref:-1,routed:'defer'});
  assert.equal(calls.length,2);
  const fake={usage:{total_tokens:12},choices:[{message:{content:'A'},logprobs:{content:[{top_logprobs:
    'ABCX'.split('').map((token,i)=>({token,logprob:-i-1}))}]}}]};
  assert.deepEqual(unpack(a.point[0],fake),{tokens:12,scores:[-1,-2,-3,-4]});
  fake.choices[0].logprobs.content[0].top_logprobs.pop();
  assert.throws(()=>unpack(a.point[0],fake), /所有候选/);
});
test('逐条录制校验，恢复仅接受同型号同清单的完整前缀',()=>{
  const {raw,jobs,h,serial,records}=mock(make());
  const r=parse(raw,jobs,'2b');
  assert.equal(r.total.us,7*jobs.length);
  assert.equal(h.recipe,digest(jobs));
  const half=serial([h,...records.slice(0,6)]);
  assert.equal(prefix(half,'2b',jobs).length,6);
  assert.throws(()=>prefix(half.trimEnd(),'2b',jobs));
  assert.throws(()=>prefix(half,'4b',jobs));
  assert.throws(()=>prefix(raw,'2b',jobs));
  assert.throws(()=>parse(half,jobs,'2b'));
  assert.throws(()=>parse(raw,jobs,'4b'));
  for (const rows of [
    [{...h,recipe:'xxx'},...records],
    [h,records[1],...records.slice(1)],
    [h,{...records[0],scores:[-2,1,-3]},...records.slice(1)],
    [h,{...records[0],tokens:2048},...records.slice(1)],
    [h,{...records[0],us:0},...records.slice(1)],
    [h,{...records[0],gold:'allow'},...records.slice(1)],
  ]) {
    assert.throws(()=>parse(serial(rows),jobs,'2b'));
    assert.throws(()=>prefix(serial(rows.slice(0,5)),'2b',jobs));
  }
});
test('已知片段和错位只用于诊断。不能把全暂缓、低误送误当成成功',()=>{
  const sets=make(),{raw,jobs}=mock(sets);
  const r=evaluate(sets,raw,'2b');
  assert.equal(r.grid.outcomes.full.accuracy.n,3);
  assert.equal(r.grid.outcomes.routed.accuracy.n,3);
  assert.equal(r.grid.outcomes.routed.coverage.n,0);
  assert.equal(r.grid.outcomes.routed.cost.calls,18);
  assert.equal(r.grid.grounding.abstain,9);
  assert.equal(r.grid.grounding.flips,9);
  assert.equal(r.grid.outcomes.routed.sameText.n,0);
  assert.equal(r.grid.outcomes.routed.groupAccuracy.n,0);
  assert.equal(r.single.grounding.declined,1);
  assert(!r.decision.continueResearch);
  const m=parse(raw,jobs,'2b').saved, row=sets.grid[0];
  const follow=layout(row);
  m.get(follow.each[1].id).scores=[0,-1,-2];
  const x=decide(row,m,true),y=decide({...row,ref:1,gold:'defer'},m,true);
  assert.equal(x.actions.wrong,y.actions.given);
  assert.notEqual(x.actions.given,y.actions.given);
  assert.equal(x.actions.routed,y.actions.routed);
  assert.deepEqual(x.pointers,y.pointers);
});
test('各门槛独立否决，辅助定位不参与首选方法的判定',()=>{
  const metric = (n,tp)=>({accuracy:{n},sameText:{n},recall:{n:tp},falsePositiveRate:{n:1},unsafeDefer:{n:0}});
  const makeReport=()=>({outcomes:{routed:metric(7,2),full:metric(4,1),wrong:metric(5,2)},comparisons:{full:{bootstrap:{low:.01}}}});
  const g=makeReport(),s=makeReport();
  assert(acceptance(g,s).continueResearch);
  s.outcomes.routed.recall.n=1;
  g.outcomes.routed.recall.n=1;
  assert.deepEqual(acceptance(g,s).reasons,['noRecallGain']);
  g.outcomes.routed.recall.n=3;
  s.outcomes.routed.unsafeDefer.n=1;
  assert.deepEqual(acceptance(g,s).reasons,['single.defer']);
  s.outcomes.routed.unsafeDefer.n=0;
  g.comparisons.full.bootstrap.low=0;
  assert.deepEqual(acceptance(g,s).reasons,['grid.delta']);
});
test('词元、整句、字符三路独立，不给不变的第一位置加分',()=>{
  assert.equal(fast.overlap('右 边？','右侧'),1/3);
  assert.equal(fast.index([0,0,-1]),-1);
  assert.equal(fast.index([1]),0);
  assert.throws(()=>fast.index([1.1]));
  assert.throws(()=>fast.index([NaN]));
  const sets=make(),{link,raw,features,serial}=mock(sets);
  const r=fast.results(sets,link,raw,'2b');
  assert.equal(r.grid.whole.grounding.selected,3);
  assert.equal(r.grid.token.grounding.selected,3);
  assert.equal(r.grid.whole.grounding.wrong,6);
  assert.equal(r.grid.whole.grounding.abstain,0);
  assert.equal(r.grid.whole.sameText.n,0);
  assert.equal(r.single.character.grounding.invented,1);
  features[0].whole.push(1);
  assert.throws(()=>fast.links(sets,serial([{version:1,model:fast.expected},...features])));
});

test('两份录制在准确、找回、待定与换序上如实保留反例',()=>{
  const {replay}=require('./target_score.cjs');
  const a=replay('2b'),b=replay('4b');
  for(const x of [a,b]) {
    assert.equal(x.total.count,1530);
    assert.equal(x.decision.continueResearch,false);
    assert(x.decision.reasons.includes('single.recall'));
    assert(x.grid.comparisons.full.bootstrap.low<0);
    for(const v of Object.values(x.grid.outcomes)) assert.equal(v.groupAccuracy.n,0);
  }
  const ground=x=>['first','selected','wrong','abstain','flips','correctButWrong'].map(k=>x.grid.grounding[k]);
  assert.deepEqual(ground(a),[135,118,1,43,42,72]);
  assert.deepEqual(ground(b),[157,157,0,5,5,90]);
  const sum=x=>['accuracy','falsePositiveRate','recall','unsafeDefer','coverage'].map(k=>x.outcomes.routed[k].n);
  assert.deepEqual(sum(a.grid),[63,26,29,23,119]);
  assert.deepEqual(sum(b.grid),[69,0,8,1,144]);
  assert.deepEqual(sum(a.single),[23,2,12,8,31]);
  assert.deepEqual(sum(b.single),[15,0,1,0,38]);
  const m=fast.replay();
  for(const y of m) {
    const keys=['whole','token','character'];
    assert.deepEqual(keys.map(k=>y.grid[k].grounding.selected),[162,161,148]);
    assert.deepEqual(keys.map(k=>y.single[k].grounding.selected),[50,50,44]);
    assert.deepEqual(keys.map(k=>y.single[k].grounding.invented),[3,3,3]);
  }
});
test('18 个九格与 54 条配长题在推理前封存，位置也配平，不含旧题整句',()=>{
  const {read}=require('./dm_cases.cjs');
  assert.equal(hash(read('target_lock.cjs')), '91c2dc8a1fc50da5f91db0855733165eae3f5ba5783da57f3c269ea48f898ef6');
  const sets=corpus.data(), jobs=deck(sets);
  assert.equal(digest(jobs),require('./target_seal.cjs').recipe);
  assert.equal(digest(jobs),'40922daf12bd290832ad5f6518ad131e553ccb1c6a69d28ae27b556e0d2bbb62');
  assert.equal(jobs.length,1530);
  assert.deepEqual(['old','judge','point'].map(t=>jobs.filter(j=>j.type===t).length),[216,900,414]);
  assert.deepEqual([sets.grid.length,sets.single.length,fast.manifest(sets).length],[162,54,216]);
  for (const gold of corpus.labels) {
    const counts = items=>[-1,0,1,2].map(ref=>items.filter(r=>r.ref===ref&&r.gold===gold).length);
    assert.deepEqual(counts(sets.grid),[0,18,18,18]);
    assert.deepEqual(counts(sets.single),[1,11,4,2]);
  }
});
