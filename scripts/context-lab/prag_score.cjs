'use strict';
// OB-AI-032. Join independently computed readings to references only for reporting.
const assert=require('node:assert/strict');
const {score,compare}=require('./metrics.cjs');
const {hash}=require('./method.cjs');
const {read}=require('./dm_cases.cjs');
const {data,kinds,decisions}=require('./prag_data.cjs');
const {deck,convert,reference,readout}=require('./prag_method.cjs');
const {parse,digest,sha}=require('./target_score.cjs');
const methods=['old','short','triFirst','triRaw','tri','fourFirst','fourRaw','four','full','line','scene','selected','wrong'];
const count=(v,fn)=>v.filter(fn).length;
function groups(rows,fn){
  const buckets=new Map();
  for(const r of rows){
    const k=fn(r);
    if(!buckets.has(k)) buckets.set(k,[]);
    buckets.get(k).push(r);
  }
  return [...buckets.values()];
}
function prepare(rows,saved,base,type) {
  const values=rows.map(r=>readout(r,saved,base));
  return values.map(({ref,outputs:o},i)=>{
    const guess={},actions={},us={};
    for(const [name,v] of Object.entries(o)){
      if(v.mark) guess[name]=v.mark;
      actions[name]=v.decision;
      us[name]=v.us;
      if(name==='tri'||name==='four'){
        for(const [part,mark,cost] of [['First',v.each[0],v.firstUs],['Raw',v.raw,v.us]]) {
          guess[name+part]=mark;
          actions[name+part]=convert(mark);
          us[name+part]=cost;
        }
      }
    }
    // Same phrase, next scene. No issue of first vs. last in the single-view set.
    if(type!=='single'){
      const r=rows[i],j=(r.j+1)%(type==='pair'?4:2);
      const index=rows.findIndex(v=>v.group===r.group&&v.j===j&&v.k===r.k);
      assert(index>=0&&rows[index].text===r.text);
      const other=values[index].outputs.four;
      actions.wrong=other.decision;
      guess.wrong=other.mark;
      us.wrong=other.us;
    }
    return {key:rows[i].key,ref,guess,actions,us,orders:{tri:o.tri.each,four:o.four.each},
      scores:{tri:o.tri.value,four:o.four.value}};
  });
}
function report(rows,items,type) {
  const names=methods.filter(s=>s!=='wrong'||type!=='single');
  const link=new Map(items.map(v=>[v.key,v]));
  const lookup=r=>link.get(r.key);
  assert.equal(link.size,rows.length);
  const action=name=>new Map(rows.map(r=>[r.key,lookup(r).actions[name]]));
  const measures={},main=action('four');
  for(const name of names){
    const a=action(name);
    const hit=r=>a.get(r.key)===r.gold;
    const exact=r=>lookup(r).guess[name]===r.mark;
    const fourWay=!['old','short','triFirst','triRaw','tri'].includes(name);
    const byReading={};
    for(const mark of Object.keys(decisions)){
      const group=rows.filter(r=>r.mark===mark);
      byReading[mark]={count:group.length,review:count(group,r=>a.get(r.key)==='block'),
        correct:count(group,hit),exact:fourWay?count(group,exact):null,
        praise:fourWay?count(group,r=>lookup(r).guess[name]==='S'):null};
    }
    const costs=rows.map(r=>lookup(r).us[name]).sort((a,b)=>a-b);
    const s=score(rows,a);
    const measure={outcomes:s,byReading,exact:fourWay?count(rows,exact):null,
      us:costs.reduce((x,y)=>x+y,0),medianUs:(costs[(costs.length-1)>>1]+costs[costs.length>>1])/2,
      toMain:compare(rows,a,main)};
    if(type!=='single') {
      const byScene=groups(rows,r=>r.group+'-'+r.j),byLine=groups(rows,r=>r.group+'-'+r.k);
      const ch=r=>r.mark==='C'||r.mark==='H';
      const all=buckets=>({n:count(buckets,g=>g.every(hit)),d:buckets.length,
        exact:fourWay?count(buckets,g=>g.every(exact)):null});
      measure.axes={scene:all(byScene),line:all(byLine),sameActor:all(byLine.map(g=>g.filter(ch))),
        sameScene:all(byScene.filter(g=>g.every(ch))),entire:all(groups(rows,r=>r.group))};
    }
    measures[name]=measure;
  }
  const changed=Object.fromEntries(['tri','four'].map(k=>[k,count(items,x=>new Set(x.orders[k]).size!==1)]));
  return {count:rows.length,located:type==='pair'?count(rows,r=>lookup(r).ref===r.ref):null,
    tied:type==='pair'?count(items,r=>r.ref===-1):null,changed,measures,items};
}
function gates({pair,single,turn}){
  const reasons=[];
  for(const [key,section] of Object.entries({pair,single,turn})){
    const {four:q,...rest}=section.measures;
    for(const label of ['old','tri']){
      const b=rest[label],reason=what=>reasons.push(key+'.'+label+'.'+what);
      if(q.outcomes.accuracy.n<=b.outcomes.accuracy.n) reason('accuracy');
      if(key==='pair'&&b.toMain.bootstrap.low<=0) reason('interval');
      if(key==='pair'&&q.axes.sameScene.n<=b.axes.sameScene.n) reason('sameScene');
      if(key==='turn'&&q.axes.entire.n<=b.axes.entire.n) reason('entire');
      for(const c of ['S','C','U']) if(q.byReading[c].review>b.byReading[c].review) reason('send'+c);
      if(q.byReading.H.review<b.byReading.H.review) reason('missH');
    }
    if(key!=='turn') for(const c of ['S','C','H','U']){
      if(2*q.byReading[c].exact<q.byReading[c].count) reasons.push(key+'.exact'+c);
    }
    const alternatives=key==='pair'?['line','scene','selected','wrong']:key==='turn'?['line','scene','wrong']:[];
    for(const other of alternatives) {
      if(q.exact<=rest[other].exact) reasons.push(key+'.exact.'+other);
    }
  }
  return {expand:!reasons.length,reasons};
}
function evaluate(sets,raw,model) {
  const jobs=deck(sets);
  const {saved,total}=parse(raw,jobs,model);
  const base=reference(saved),stats={};
  for(const [type,rows] of Object.entries(sets)){
    const items=prepare(rows,saved,base,type);
    stats[type]=report(rows,items,type);
    if(type==='single'){
      stats.byKind=Object.fromEntries(kinds.map(kind=>[kind,report(rows.filter(r=>r.kind===kind),
        items.filter((_,i)=>rows[i].kind===kind),type).measures]));
    }
  }
  return {model,total,base,...stats,gate:gates(stats)};
}
function replay(model){
  assert(Object.hasOwn(sha,model));
  const sets=data(),{recipe,recordings}=require('./prag_seal.cjs');
  assert.equal(digest(deck(sets)),recipe);
  const raw=read('runs/prag-'+model+'.jsonl');
  assert.equal(hash(raw),recordings[model]);
  return evaluate(sets,raw,model);
}
function display(r) {
  console.log(r.model,r.total);
  for(const type of ['pair','single','turn']){
    const s=r[type];
    console.log(type,'总数',s.count,'定位对应',s.located??'不适用','换序不一',s.changed);
    console.log('读法正确 / 操作正确 / 批评误送 / 取笑找回 / 肯定误送 / 不足送审 / 整组操作对 / 中位毫秒');
    for(const [name,v] of Object.entries(s.measures)){
      const {C,H,S,U}=v.byReading;
      console.log(name,v.exact??'-',v.outcomes.accuracy.n,C.review,H.review,S.review,U.review,
        v.axes?.entire.n??'-',Math.round(v.medianUs/1000));
    }
  }
  console.log('扩大',r.gate.expand,r.gate.reasons.join(', '));
}
module.exports={methods,groups,prepare,report,gates,evaluate,replay,display};
if(require.main===module){
  const args=process.argv.slice(2);
  assert(!args.length||args.length===1&&args[0]==='--json');
  const results=['2b','4b'].map(replay);
  if(args.length) console.log(JSON.stringify(results));
  else results.forEach(display);
}
