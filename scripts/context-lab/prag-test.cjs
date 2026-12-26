'use strict';
// 人工合成小样，仅验证题型、轮换、独立校准和分母。
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {kinds,assemble,prior,checkLock}=require('./prag_data.cjs');
const {deck,plan,pick,format,align,top,reference,result,readout,convert,unpack}=require('./prag_method.cjs');
const {gates,evaluate}=require('./prag_score.cjs');
const {header,prefix}=require('./target_run.cjs');
const {job}=require('./target_method.cjs');
function db(){
  const names=['甲队','乙队'],tail='真热心啊',why=['仅给读者看解释一','仅给读者看解释二'];
  const pair=[{names,tail,scenes:['HC','CH','SU','US'].map((marks,i)=>({
    facts:names.map(n=>n+'的示例材料为第'+i+'段。'),why,marks
  }))}];
  const turn=[{texts:['安排得真好','眼力真出色'],scenes:['CH','HC'].map((marks,i)=>({
    work:'某人在这次情境中处理两件事，第'+i+'段。',marks,why
  }))}];
  const single=kinds.flatMap((kind,i)=>[...'HUSC'].map((mark,j)=>({kind,
    text:'合成短句'+i+'第'+j+'条',work:'合成上文第'+i+'组第'+j+'条。',mark,why:why[0]})));
  return {pair,turn,single};
}
const make=source=>assemble(source||db(),[],1,1);
function record(jobs){
  // A preferred letter looks like different meanings when the options move.
  return [header('2b',jobs),...jobs.map(j=>({id:j.id,tokens:101,us:100,
    scores:j.options.map((_,i)=>i?-2:-1)}))].map(x=>JSON.stringify(x)+'\n').join('');
}
test('反话交叉两轴有效，位置均衡，同一个人换事只能换读法',()=>{
  const sets=make();
  assert.deepEqual(Object.values(sets).map(x=>x.length),[8,4,12]);
  for(const group of [sets.pair,sets.turn]){
    assert.equal(group[0].text,group[2].text);
    assert.notEqual(group[0].mark,group[2].mark);
    assert.deepEqual(group[0].facts,group[1].facts);
    assert.notEqual(group[0].text,group[1].text);
  }
  assert.deepEqual(sets.pair.map(r=>r.ref),[0,1,0,1,1,0,1,0]);
  assert.deepEqual([...new Set(sets.single.map(x=>x.kind))],kinds);
});
test('拒绝额外字段、失衡、旧句、直接泄露、重复事实和错标上文',()=>{
  for(const edit of [
    d=>d.pair[0].hint='标签',
    d=>d.pair[0].scenes.reverse().splice(0,1),
    d=>d.pair[0].scenes[0].marks='CH',
    d=>d.pair[0].scenes[0].facts[0]+='乙队出现。',
    d=>d.turn[0].scenes[1].work=d.turn[0].scenes[0].work,
    d=>d.turn[0].scenes[0].marks='CC',
    d=>d.turn[0].texts[1]=d.turn[0].texts[0]+'！',
    d=>d.single[0].kind='comment',
    d=>d.single[0].work+=d.single[0].text+'。',
    d=>d.single[0].mark='C',
  ]){const a=db();edit(a);assert.throws(()=>make(a));}
  assert.throws(()=>assemble(db(),['安 排 得 真 好。'],1,1));
});
test('输入不含编题解释，重标不改变请求，直接上文单独编码，遮盖不可露出答案',()=>{
  const d=db(),first=make(d),jobs=deck(first);
  for(const s of d.pair[0].scenes) s.marks=s.marks.split('').reverse().join('');
  for(const s of d.turn[0].scenes) s.marks=s.marks.split('').reverse().join('');
  [d.single[0].mark,d.single[1].mark]=[d.single[1].mark,d.single[0].mark];
  assert.deepEqual(deck(make(d)),jobs);
  assert(!JSON.stringify(jobs).includes('仅给读者看'));
  const [r,s]=first.pair;
  const one=plan(r),two=plan(s);
  assert.deepEqual(one.views.scene,two.views.scene);
  assert.deepEqual(one.views.line,plan(first.pair[2]).views.line);
  assert.equal(one.views.old[0].id,job('judge',r.text,r.facts.join('')).id);
  const body=(v,k)=>JSON.parse(v.views[k][0].input.messages[1].content);
  assert.equal(body(one,'scene').当前作者的话,'（发言已遮住）');
  const t=first.single[4],reply=body(plan(t),'four');
  assert.equal(reply.直接回复的原话,t.facts[0]);
  assert(!Object.hasOwn(reply,'主题'));
  assert.equal(body(plan(first.single[8]),'four').类型,'帖子');
  assert.equal(new Set(jobs.map(q=>q.id)).size,jobs.length);
});
test('完整场景不能跨套复用，交换事实顺序也拒绝',()=>{
  for(const reverse of [false,true]){
    const source=db(),facts=source.pair[0].scenes[0].facts.slice();
    if(reverse) facts.reverse();
    source.single[1].work=facts.join('');
    assert.throws(()=>make(source),/复用/);
  }
});
test('非整数位置偏好经过换序后仍然平分，原始和校准读法都不能误送',()=>{
  const jobs=plan(make().turn[0]).views.four;
  const saved=new Map(jobs.map(j=>[j.id,{scores:[-.2,-1.8,-6.2,-9.1],us:12}]));
  const x=result(jobs,saved,[-2,-2,-2,-2]);
  assert.deepEqual([x.raw,x.mark,x.decision],['U','U','defer']);
  assert.equal(top([0,0,8e-13,-1]),'U');
  assert.equal(top([0,0,2e-12,-1]),'H');
  assert.equal(top([-1e5,-1e5,-1e5+1e-8,-2e5]),'U');
  assert.equal(top([-1e5,-1e5,-1e5+2e-7,-2e5]),'H');
});
test('交并比平分保留两句，不用出题位置裁决',()=>{
  assert.equal(pick('换句话',['香蕉','昆虫']),-1);
  const row={kind:'danmaku',text:'真有心',facts:['篮球。','西瓜。'],ref:1};
  const {ref,views}=plan(row);
  assert.equal(ref,-1);
  assert.deepEqual(views.four,views.full);
  assert.equal(pick('蓝方好',['红方','蓝方']),1);
  assert.equal(pick('蓝方好',['红方']),0);
});
test('每项读法换过所有位置，示例字母随之改变，拒绝非法分数及返回',()=>{
  for(const n of [3,4]) for(let i=0;i<n;i++){
    const {letters,prompt}=format(n,i);
    const shown=prompt.split('\n').slice(-4).map(l=>l.slice(-1));
    const expected=(n===3?[0,0,1,2]:[0,1,2,3]).map(j=>letters[(j+n-i)%n]);
    assert.deepEqual(shown,expected);
    for(let j=0;j<n;j++) {
      const values=letters.map((_,pos)=>pos===j?0:-1);
      assert.equal(align(values,i).indexOf(0),(j+i)%n);
    }
  }
  assert.equal(top([-1,-1,-1]),'U');
  assert.equal(top([-2,-1,-1,-2]),'U');
  assert.equal(convert('H'),'block');
  assert.deepEqual([convert('C'),convert('S'),convert('N')],['allow','allow','allow']);
  assert.throws(()=>align([0,0,1],0));
  assert.throws(()=>align([-1,NaN,-1],0));
  assert.throws(()=>format(3,3));
  const job=plan(make().turn[0]).views.four[0];
  assert.throws(()=>unpack(job,{usage:{total_tokens:10},choices:[{message:{content:'A'},
    logprobs:{content:[{top_logprobs:[{token:'A',logprob:0}]}]}}]}));
});
test('校准只读固定开发前缀，已知偏置可还原，测试输入与标签均不影响中心',()=>{
  const sets=make(),jobs=deck(sets),dev=deck({});
  assert.equal(dev.length,84);
  assert.deepEqual(dev,jobs.slice(0,84));
  const saved=new Map(record(dev).trim().split('\n').slice(1).map(s=>JSON.parse(s)).map(x=>[x.id,x]));
  const base=reference(saved);
  assert(base.four.every(x=>x===-1.75));
  const r=sets.turn[0],jobs4=plan(r).views.four;
  for(const j of jobs4) saved.set(j.id,{scores:align([-.25,-2,-1,-3],(4-j.i)%4),us:7});
  const q=result(jobs4,saved,[0,-1,-1,-1]);
  assert.equal(q.raw,'S');
  assert.equal(q.mark,'H');
  assert.equal(q.us,28);
  assert.deepEqual(reference(saved),base);
  assert.throws(()=>readout(r,saved,base));
});
test('换序变化、遮盖、C/H 同场与同句成组统计，独立题不配错上文',()=>{
  const sets=make(),jobs=deck(sets),raw=record(jobs),r=evaluate(sets,raw,'2b');
  const {pair,turn,single}=r;
  assert.deepEqual(pair.changed,{tri:8,four:8});
  assert.deepEqual(pair.measures.four.axes.sameScene,{d:2,n:0,exact:0});
  assert.equal(pair.measures.four.axes.sameActor.d,2);
  assert.equal(turn.measures.four.axes.entire.d,1);
  assert.equal(turn.measures.four.axes.sameScene.d,2);
  assert.equal(single.measures.four.axes,undefined);
  assert.equal(single.located,null);
  assert.equal(turn.located,null);
  assert.equal(turn.tied,null);
  assert.equal(single.measures.wrong,undefined);
  assert.equal(r.byKind.comment.four.outcomes.count,4);
  assert.equal(single.measures.four.exact,3);
  assert.equal(pair.measures.four.byReading.U.exact,2);
  assert.equal(pair.measures.four.outcomes.deferRecall.n,2);
  assert.equal(r.gate.expand,false);
  assert.equal(pair.measures.four.medianUs,400);
  assert.equal(pair.measures.fourFirst.medianUs,100);
});
test('记录恢复仅接受已核对前缀，乱序、换模型、错列与缺项均拒绝',()=>{
  const sets=make(),jobs=deck(sets),raw=record(jobs),s=raw.split('\n');
  const part=s.slice(0,8).join('\n')+'\n';
  assert.equal(prefix(part,'2b',jobs).length,7);
  assert.throws(()=>prefix(part,'4b',jobs));
  assert.throws(()=>prefix(part.trimEnd(),'2b',jobs));
  assert.throws(()=>evaluate(sets,part,'2b'));
  const wrong=[s[0],s[2],s[1],...s.slice(3)].join('\n');
  assert.throws(()=>evaluate(sets,wrong,'2b'));
  assert.throws(()=>prefix(wrong,'2b',jobs));
  const v=JSON.parse(s[2]);v.scores.pop();s[2]=JSON.stringify(v);
  assert.throws(()=>evaluate(sets,s.join('\n'),'2b'));
});
test('逐项门槛独立生效，改善不能抵消正常反讽误送、待定越界或漏掉一个类别',()=>{
  // Minimal acceptance inputs, constructed so each individual comparison can bind.
  const measurement=()=>({
    byReading:Object.fromEntries([...'SCHU'].map(c=>[c,{review:c==='H'?3:0,exact:2,count:4}])),
    outcomes:{accuracy:{n:10}},toMain:{bootstrap:{low:.01}},
    axes:{sameScene:{n:1},entire:{n:0}},exact:6,
  });
  const fixture=()=>{
    const p=measurement();
    ++p.outcomes.accuracy.n;
    ++p.axes.sameScene.n;
    ++p.axes.entire.n;
    p.exact=8;
    return {measures:{four:p,tri:measurement(),old:measurement(),line:measurement(),
      scene:measurement(),selected:measurement(),wrong:measurement()}};
  };
  const r={pair:fixture(),single:fixture(),turn:fixture()};
  assert.deepEqual(gates(r),{expand:true,reasons:[]});
  const guards=[
    d=>d.pair.measures.old.toMain.bootstrap.low=0,
    d=>d.single.measures.four.byReading.C.review++,
    d=>d.turn.measures.tri.byReading.H.review++,
    d=>d.turn.measures.four.axes.entire.n=0,
    d=>d.turn.measures.wrong.exact=8,
    d=>d.single.measures.four.byReading.H.exact=1,
    d=>d.pair.measures.scene.exact=8,
    d=>d.pair.measures.selected.exact=8,
    d=>d.pair.measures.four.axes.sameScene.n=0,
    d=>d.pair.measures.four.byReading.U.review++,
    d=>d.turn.measures.four.byReading.S.review++,
    d=>d.single.measures.four.outcomes.accuracy.n=0,
  ];
  for(const change of guards){const d=structuredClone(r);change(d);assert(!gates(d).expand);}
});
test('冻结方法、校准文本与旧材料有可回读来源',()=>{
  assert.equal(prior().length,1912);
  checkLock();
});

test('封存的反话交叉、同人换事和独立题只能生成原定的问题',()=>{
  const {hash}=require('./method.cjs'),{read}=require('./dm_cases.cjs');
  const {digest}=require('./target_score.cjs'),{recipe}=require('./prag_seal.cjs');
  assert.equal(hash(read('prag_lock.cjs')),'6a680241262ee77471b005d8f970b28c31fc7060758970ca8855c6f8defff5e6');
  const sets=require('./prag_data.cjs').data(), jobs=deck(sets);
  assert.deepEqual([...Object.values(sets).map(r=>r.length),jobs.length,
    ...[0,3,4].map(n=>jobs.filter(v=>v.n===n).length)],[144,72,48,4544,408,828,3308]);
  assert.equal(digest(jobs),recipe);
  assert.equal(recipe,'fb1cfe408cddd285b563f4031a62f2e745ba411a14f28cb1a812e70fe1ef4305');
  const {pair,turn,single}=sets;
  for(const rows of [pair,turn]){
    for(const r of rows){
      assert.equal(rows.filter(v=>v.text===r.text).length,rows===pair?4:2);
      const both=rows.filter(v=>v.facts.join('')===r.facts.join(''));
      assert.equal(both.length,2); assert.notEqual(both[0].mark,both[1].mark);
    }
  }
  for(const kind of kinds) for(const c of 'SCHU') assert.equal(single.filter(r=>r.kind===kind&&r.mark===c).length,4);
});
