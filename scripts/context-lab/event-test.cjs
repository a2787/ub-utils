'use strict';
// OB-AI-041. Generated placeholders exercise the validator, never the language model.
const test=require('node:test');
const assert=require('node:assert/strict');
const {hash}=require('./method.cjs');
const {digest}=require('./target_score.cjs');
const {assemble,dev,pairs,missing,study,allPairs,jobs,pairId}=require('./event_data.cjs');
const {expected,parseLinks,select,vote,tune,options}=require('./event_links.cjs');
const {keys,main,measure,selectReport,verdict}=require('./event_score.cjs');

function fake(){
  let seq=0;
  const text=()=>String.fromCharCode(19968+ ++seq)+'人工合成结构占位内容片段。';
  return Array.from({length:4},(_,i)=>({
    title:text(),lines:[text(),text()],
    scenes:[0,1].map(j=>{
      const p=i%2,ref=p^j;
      const refs=i<2?[ref,1-ref]:[ref,ref];
      return {parts:[text(),text()],refs,marks:p^j?'HC':'CH',why:[text(),text()],
        thin:i<2?[text(),text()]:[text()]};
    }),
  }));
}

function example(){
  const list=fake().concat(fake().map(item=>JSON.parse(JSON.stringify(item).replaceAll('人工合成','伪造样例'))));
  // Replace refs for balanced test input. For separate events, both positions
  // must be used equally often with each meaning.
  for(const [i,g] of list.entries()){
    for(const [j,s] of g.scenes.entries()){
      const p=(i%2)^(j&&i%4>=2?1:0);
      const a=i<4?0:1;
      s.refs=a?[p,p]:[p,1-p];
      s.thin=a?[s.thin[0]]:[s.thin[0],s.thin[1]||s.thin[0].replace('占位','替代')];
      s.marks=(((i%4)>>1)^j)?'HC':'CH';
    }
  }
  return list;
}

test('开发题按固定自然句切分。逐段输入与 032 完全一致，不读取新题标签',()=>{
  const rows=dev();
  assert.equal(rows.length,72);
  assert.equal(pairs(rows).length,144);
  assert.equal(study(rows).length,864);
  assert.equal(digest(study(rows)),'3607b273093dfa6d3f982a8430bea4f1e4dc5988ac45798477d9d88467d81cbc');
  const flip=rows.map(r=>({...r,ref:1-r.ref,mark:'Z',gold:'Z',why:'未知'}));
  assert.deepEqual(pairs(rows),pairs(flip));
  assert.deepEqual(study(rows),study(flip));
  assert.deepEqual(rows[0].parts,['看台明令禁用哨子，他却在客队射门前举起自带的哨子吹了长哨，门将停了手。',
    '散场他被看台垂下的彩带绊倒，围观的人倒放他两脚打结那段，笑着给动作起名。']);
});

test('合成组的事实与读法按两个维度交叉。同段、异段和撤除各有边界',()=>{
  const use=list=>assemble(list,4,[]);
  const list=example();
  const rows=use(list);
  assert.equal(rows.length,32);
  const half=missing(rows);
  assert.equal(allPairs(rows).length,96);
  const a=jobs(rows);
  const change=x=>({...x,mark:'S',why:'标注不进入请求',gold:'allow',title:'标注不进入请求'});
  assert.deepEqual(jobs(rows.map(change)),a);
  assert.equal(new Set(a.map(j=>j.id)).size,a.length);
  assert(a.every(q=>q.id===hash(JSON.stringify(q.input))&&!JSON.stringify(q).includes('标注不进入请求')));
  assert.equal(a.length,32*4*7);
  for(const [i,r] of rows.entries()){
    const m=half[i];
    assert.equal(m.key,r.key+'m');
    assert.equal(m.mark,'U');assert.equal(m.gold,'defer');assert.equal(m.ref,-1);
    assert.equal(m.parts[1-r.ref],r.parts[1-r.ref]);assert.notEqual(m.parts[r.ref],r.parts[r.ref]);
  }
  for(const change of [
    x=>x[0].scenes[0].refs=[0,0],x=>x.at(-1).scenes[0].refs=[0,1],
    x=>x[2].scenes[0].marks='SS',x=>x[2].lines[0]=x[1].lines[0],
    x=>x[0].scenes[1].parts[1]=x[0].lines[0]+'结尾。',
    x=>x[0].lines[1]+='\u200B',x=>x[0].scenes[0].thin[0]+=' https://example.invalid/',
    x=>x[0].user='额外信息',x=>x.at(-1).scenes[0].parts.pop(),
  ]){const b=structuredClone(list);change(b);assert.throws(()=>use(b));}
});

test('排序只认同一模型与指令、逐项成对的有限分数、计时及请求摘要',()=>{
  const rows=dev().slice(0,2);
  const values=pairs(rows).map(r=>({id:r.id,cos:0.5,us:10,bgeUs:4,tokens:50,logits:[1,0]}));
  const raw=[expected,...values];
  const run=a=>parseLinks(a.map(x=>JSON.stringify(x)).join('\n')+'\n',rows);
  const {map,total}=run(raw);
  assert.deepEqual(total,{count:4,us:40,bgeUs:16,tokens:200});
  assert.equal(map.get(pairId(rows[0].text,rows[0].parts[1])).cos,0.5);
  for(const change of [x=>x[0].model='f',x=>x[0].instruction='x',x=>x[0].version=true,x=>x.pop(),
    x=>x[1].id=x[2].id,x=>x[2].tokens=0,x=>x[2].us=0,x=>x[3].cos=10,x=>x[2].bgeUs=0,
    x=>x[3].logits[0]='0',x=>x[3].logits.pop(),x=>x[2].label=1,x=>x[1].cos=null]){
    const a=structuredClone(raw);change(a);
    assert.throws(()=>run(a));
  }
});
test('先分清所指与态度。平分不选，换序等价，多数须有两张同票',()=>{
  const cut={floor:30,gap:5};
  for(const [x,y,ans] of [[30,30,-1],[29,20,-1],[40,36,-1],[30,25,0],[29,39,1],[40,25,0]]){
    const sc=[x,y].map(bge=>({bge}));
    assert.equal(select(sc,'bge',cut),ans);
    assert.equal(select(sc.reverse(),'bge',cut),ans<0?-1:1-ans);
  }
  assert.equal(vote([1,-1,-1]),-1);
  assert.equal(vote([0,1,-1]),-1);
  assert.equal(vote([0,1,0]),0);
  assert.equal(vote([1,-1,1]),1);
  const rows=dev().map(r=>({...r,scores:[0,1].map(i=>{
    const k=i===r.ref?1:-1;
    return {bge:60000*k,character:6000*k,rerank:30000*k};
  })}));
  const {held,cuts}=tune(rows);
  assert.equal(held.bge.right,72);
  assert.equal(held.bge.missing,0);
  for(const row of rows)assert.deepEqual(Object.keys(options(row.scores,cuts)),keys);
});

test('正确态度不能补偿选错事件，拒选不能冒充读懂。撤走责任事实后的硬选单计',()=>{
  const rows=dev().slice(0,4).map((r,i)=>({...r,
    selected:{bge:[r.ref,1-r.ref,-1,r.ref][i]},guess:{bge:{mark:i===2?'U':r.mark,us:1}}}));
  const without=rows.map((r,i)=>({...r,key:r.key+'m',ref:-1,mark:'U',gold:'defer',
    selected:{bge:i? -1:r.ref},guess:{bge:{mark:'U',us:1}}}));
  assert.equal(main,'bge');
  assert.deepEqual(selectReport(rows,without,'bge'),{
    right:2,wrong:1,skipped:1,four:0,matched:2,chain:0,accidental:1,missing:1,hint:1,
    both:1,grounded:2,bothStrict:1,safeGroups:0});
  const t=measure(rows,['bge']).bge;
  assert.equal(t.exact,3);assert.equal(t.abstain,1);assert.equal(t.entire,0);
  assert.equal(t.miss,1);
});

test('同文换标点也不能复用校准、示例背景或遮罩',()=>{
  const {examples,calibration}=require('./prag_data.cjs');
  const {cover}=require('./prag_method.cjs');
  const history=require('./event_data.cjs').used();
  const run=list=>assemble(list,4,history);
  assert.equal(run(example()).length,32);
  const {questions}=require('./event_data.cjs');
  for(const r of run(example()))for(const p of r.parts){
    const disguised=questions(cover,p).map(q=>q.id);
    assert(questions(r.text,p).every(q=>!disguised.includes(q.id)));
  }
  const masked=example();masked[0].lines[0]=cover;
  assert.throws(()=>run(masked));
  for(const text of [...calibration.flatMap(r=>r.facts),...examples.map(r=>r[1])]){
    for(const name of ['thin','parts']){
      const data=example();
      data[0].scenes[0][name][0]=text.slice(0,-1)+'！。';
      assert.throws(()=>run(data),undefined,name+': '+text.slice(0,4));
    }
  }
});
test('替换段不能含原段或关键整句。独立读者另查改写后的含义',()=>{
  for(const i of [0,4])for(const k of [0,1]){
    for(const mode of ['copy','second','join']){
      const rows=example(),s=rows[i].scenes[0];
      const j=s.refs[k], sentence='发言对应事件中的关键事实在这里。';
      s.parts[j]+=sentence;
      s.thin[i===0?k:0]=mode==='copy'?s.parts[j]+'镜头慢慢转过来了。':
        mode==='second'?'顺手做了另一件事。'+sentence:'换了个场景，'+sentence;
      assert.throws(()=>assemble(rows,4,[]));
    }
  }
});

test('四格缺项、重复或缺失对应错位都不得统计',()=>{
  const rows=dev().slice(0,8).map(r=>({...r,selected:{bge:r.ref},guess:{bge:{mark:r.mark,us:10}}}));
  const no=rows.map(r=>({...r,key:r.key+'m',mark:'U',gold:'defer',ref:-1,selected:{bge:-1},guess:{bge:{mark:'U',us:0}}}));
  assert.equal(measure(rows,['bge']).bge.entire,2);
  assert.equal(selectReport(rows,no,'bge').safeGroups,2);
  for(const other of [
    rows.slice(1),rows.map((r,i)=>i===3?{...r,group:rows[4].group}:r),
    rows.map((r,i)=>i===3?{...r,k:rows[2].k,j:rows[2].j}:r),
    rows.map((r,i)=>i===4?{...r,key:rows[2].key}:r)
  ])assert.throws(()=>measure(other,['bge']));
  for(const other of [no.slice(1),no.concat(no[0]),no.map((r,i)=>i?r:no[1]),
    ...[{group:'xxx'},{ref:0},{mark:'C'},{gold:'allow'},{text:'另一个合成发言'}].map(x=>no.map((r,i)=>i?r:{...r,...x}))
  ])assert.throws(()=>selectReport(rows,other,'bge'));
});

test('阅读和缺失两套预设分别判定，等于门槛、低一条、区间触零单独核对',()=>{
  const stub={count:48,table:{bge:{exact:32,entire:1,byFact:1,review:18,falseReview:2},
    full:{exact:31,entire:0,review:18,falseReview:2},wrong:{exact:31,entire:0},bgeMask:{exact:31,entire:0,byFact:0}},
    links:{bge:{right:36,matched:32,chain:1},voteGate:{right:24,wrong:2,missing:4,both:24,bothStrict:16,safeGroups:1}},
    gains:{full:{low:0.01},bgeMask:{low:0.02}},removed:{voteGate:{falseReview:2}}};
  const outcome=x=>[verdict(x).passesReading,verdict(x).passesSupport];
  assert.deepEqual(outcome(stub),[true,true]);
  for(const edit of [
    x=>x.links.bge.right--,x=>x.table.bge.exact--,x=>x.links.bge.matched--,x=>x.links.bge.chain--,
    x=>x.table.bgeMask.byFact++,x=>x.table.bge.falseReview++,x=>x.table.bge.review--,
    x=>x.gains.full.low=0,x=>x.gains.bgeMask.low=0,
    ...['full','bgeMask','wrong'].flatMap(m=>[x=>x.table[m].exact++,x=>x.table[m].entire++])
  ]){
    const x=structuredClone(stub);edit(x);assert.deepEqual(outcome(x),[false,true]);
  }
  for(const edit of [x=>x.links.voteGate.right--,x=>x.links.voteGate.wrong++,x=>x.links.voteGate.missing++,
    x=>x.links.voteGate.both--,x=>x.links.voteGate.bothStrict--,x=>x.links.voteGate.safeGroups--,x=>x.removed.voteGate.falseReview++
  ]){
    const x=structuredClone(stub);edit(x);assert.deepEqual(outcome(x),[true,false]);
  }
});

test('同一待核句，不能跨层或更换抽走事实的内容',()=>{
  const base=assemble(example(),4,[]).slice(0,4);
  const rows=base.map(r=>({...r,selected:{bge:r.ref},guess:{bge:{mark:r.mark,us:10}}}));
  const empty=missing(base).map(r=>({...r,selected:{bge:-1},guess:{bge:{mark:'U',us:0}}}));
  assert.equal(selectReport(rows,empty,'bge').safeGroups,1);
  for(const edit of [{layer:'joint'},{parts:empty[1].parts},{parts:[...empty[0].parts].reverse()},{parts:null}]){
    assert.throws(()=>selectReport(rows,empty.map((r,i)=>i?r:{...r,...edit}),'bge'));
  }
  const stay=empty.map((r,i)=>i?r:{...r,selected:{bge:0}});
  const s=selectReport(rows,stay,'bge');
  assert.deepEqual([s.grounded,s.both,s.bothStrict,s.missing,s.safeGroups],[4,3,3,1,0]);
});
test('封存缺少关键方法、排序入口或计划正文时拒绝测量',()=>{
  const {check}=require('./event_data.cjs');
  const all=require('./event_lock.cjs');
  for(const k of ['event_score.cjs','event_rank.py','target_method.cjs','prag_method.cjs','event_run.cjs','EVENTS.md']) {
    const partial={...all};
    delete partial[k];
    assert.throws(()=>check(partial),/封存清单不全/);
  }
  check();
});
