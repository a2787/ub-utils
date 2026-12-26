'use strict';
// Artificial logits only. No Qwen or real-site access in these unit tests.
const test=require('node:test');
const assert=require('node:assert/strict');
const {data,scenarios}=require('./timeline_data.cjs');
const {recording,parse,evaluate}=require('./timeline_score.cjs');
const {job,rotate}=require('./target_method.cjs');
const {modes,ask,deck,pick,point}=require('./scene_method.cjs');
const {sample,gate,report}=require('./scene_score.cjs');
const prior=data(),raw=recording();
const row=scenarios(prior[0])[0];
const scores=k=>[0,1,2,3].map(v=>v===k?-0.01:-8);

test('新旧批不重用整句，密封两批的 2016 个单次问题，不把已知分数带入',()=>{
  const sets=require('./scene_data.cjs').data();
  const jobs=deck(sets);
  const {digest}=require('./target_score.cjs');
  const seal=require('./scene_seal.cjs');
  assert.equal(digest(jobs),seal.recipe);
  assert.deepEqual([sets.prior.length,sets.fresh.length,jobs.length],[24,24,2016]);
  const words=new Set(sets.prior.flatMap(r=>[...r.scenes,...r.lines]));
  for(const r of sets.fresh) for(const s of [...r.scenes,...r.lines]) assert(!words.has(s));
  for(const j of jobs){
    const part=JSON.parse(j.input.messages[1].content);
    assert.deepEqual(Object.keys(part),['作品说明','当前弹幕']);
    assert.deepEqual(Object.keys(part.作品说明),['A','B','C']);
    assert.deepEqual(j.options,['A','B','C','X']);
  }
});

test('036 固定分数、反例和整组区间，复算每种拒选的代价',()=>{
  const {table,vsLetters,vsLevel,pass}=evaluate(prior,raw);
  assert.deepEqual(Object.values(table).map(v=>[v.right,v.wrong,v.skip,v.missing,v.unknown,v.both]),[
    [24,48,0,72,24,0],[0,0,72,0,0,0],[52,20,0,72,24,0],[36,32,4,60,12,9],
    [8,1,63,1,0,8],[13,2,57,5,0,13],[8,1,63,1,0,8],[9,5,58,9,0,7]
  ]);
  assert.deepEqual(table.meaning.bySlot,[8,8,8]);
  assert.deepEqual([vsLetters.lo,vsLetters.hi,vsLevel.lo,vsLevel.hi],[-5/72,8/72,0,0]);
  assert.equal(pass,false);
});
test('逐条复用 029 问题，新问法只改要求，不传时间、定位标记或原因',()=>{
  const batch=deck({prior});
  assert.equal(batch.length,1008);
  assert.equal(new Set(batch.map(v=>v.id)).size,1008);
  for(const i of [0,1,2]){
    const old=ask(row,'original',i),v=ask(row,'detail',i);
    const parts=rotate(row.parts,i);
    assert.deepEqual(old,job('point',row.text,parts));
    assert.notEqual(v.id,old.id);
    const body=JSON.parse(v.input.messages[1].content);
    assert.deepEqual(body,{作品说明:{A:parts[0],B:parts[1],C:parts[2]},当前弹幕:row.text});
    assert.deepEqual(ask({...row,ref:1,why:'人工合成',when:6000},'detail',i),v);
    v.input.messages[0].content=old.input.messages[0].content;
    assert.deepEqual(v.input,old.input);
  }
});
test('三种顺序各自推断，恢复指向再比一致。冲突、X 与最高平分不选',()=>{
  assert.equal(point([-3,-1,-1,-8],2),-1);
  assert.equal(point([-3,-1,-2,-1],2),-1);
  assert.throws(()=>point([0,-1,-2,1],1));
  for(let a=0;a<4;++a)for(let b=0;b<4;++b)for(let c=0;c<4;++c){
    const options=[a,b,c];
    let n=0;
    const o=pick(row,'detail',()=>({us:1,scores:scores(options[n++])}));
    const decoded=options.map((v,i)=>v===3?-1:(v+i)%3);
    const eq=decoded[0]===decoded[1]&&decoded[1]===decoded[2];
    assert.deepEqual(o.orders,decoded);
    assert.equal(o.changed,!eq);
    assert.equal(o.same,eq?decoded[0]:-1);
  }
});
test('错位与反例各自算，三次顺序不新增样本，门槛独立生效',()=>{
  const {values}=parse(prior,raw);
  const get=new Map();
  for(const clip of prior) for(const x of scenarios(clip)) for(const k of modes) for(const i of [0,1,2]){
    // 人工合成上界。旧问法总选第一项，新问法在测试替身中由参考生成。
    const chosen=k==='original'?0:x.ref<0?3:(x.ref+3-i)%3;
    get.set(ask(x,k,i).id,{scores:scores(chosen),us:2+i});
  }
  const clips=prior.map(c=>sample(c,values,id=>get.get(id)));
  const {table,shifts,cost,pass}=report(clips);
  assert.deepEqual(table.detail,{right:72,wrong:0,skip:0,missing:0,unknown:0,both:72,bySlot:[72,72,72]});
  assert.equal(table.meaning.both,8);
  assert.equal(shifts.original,168);
  assert.equal(shifts.detail,0);
  assert.equal(table.original.right,0);
  assert.equal(table.original0.missing,72);
  assert.equal(cost.detail.totalUs,1512);
  assert.equal(cost.detail.medianUs,9);
  assert.equal(pass,true);
  for(const [k,bad] of [['right',35],['wrong',5],['missing',8],['unknown',3]]){
    const t={...table,detail:{...table.detail,[k]:bad}};
    assert.equal(gate(t,{lo:1},{lo:1}).checks[k],false);
  }
  for(const [k,flag] of [['wrong','fullSafety'],['missing','missingSafety'],['unknown','unknownSafety']]){
    const t={...table,detail:{...table.detail,[k]:1}};
    assert.equal(gate(t,{lo:1},{lo:1}).checks[flag],false);
  }
  for(const [a,b] of [[0,1],[1,0],[-1,0]]) assert.equal(gate(table,{lo:a},{lo:b}).pass,false);
});
