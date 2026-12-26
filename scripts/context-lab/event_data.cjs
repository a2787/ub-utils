'use strict';
// OB-AI-041. Fixed, human-readable cuts on 032, already scored development material.
// The segmentation is supplied externally. No claim that it is found from video.
const assert=require('node:assert/strict');
const {hash}=require('./method.cjs');
const {data,decisions}=require('./prag_data.cjs');
const {keys,read}=require('./dm_cases.cjs');
const {digest}=require('./target_score.cjs');
const {field}=require('./reading_data.cjs');
const {clean}=require('./arena.cjs');
const {question,cover}=require('./prag_method.cjs');
const {overlap}=require('./target_links.cjs');
const refSecond=new Set(['t03','t05','t07','t09','t11','t13','t15','t17']);
const twoFirst=new Set(['t01:1','t04:0','t10:0','t12:0','t16:0']);
function dev(){
  const turn=data().turn;
  assert.equal(turn.length,72);
  return turn.map(({group,j,k,key,text,mark,facts,why,gold})=>{
    const split=facts[0].split('。');
    assert.equal(split.pop(),'');
    const n=twoFirst.has(group+':'+j)?2:1;
    const parts=[split.slice(0,n),split.slice(n)].map(a=>a.join('。')+'。');
    assert.equal(parts.join(''),facts[0]);
    assert(parts.every(x=>x.length>=10&&x.length<=95));
    const ref=j&&refSecond.has(group)?1-k:k;
    return {group,j,k,key,text,mark,gold,why,parts,ref};
  });
}
const pairId=(text,part)=>hash(JSON.stringify([text,part]));
const distinct=map=>[...map.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
function unique(map,item){
  if(map.has(item.id))assert.deepEqual(map.get(item.id),item);
  else map.set(item.id,item);
}
function pairs(rows){
  const all=new Map();
  for(const {text,parts} of rows) for(const part of parts)
    unique(all,{text,part,id:pairId(text,part)});
  return distinct(all);
}
function questions(text,part){
  return [0,1,2,3].map(i=>question('danmaku',text,part,4,i));
}
function study(rows){
  const all=new Map();
  for(const {text,parts} of rows) for(const part of parts){
    for(const line of [text,cover]) for(const q of questions(line,part))unique(all,q);
  }
  return distinct(all).sort((a,b)=>a.i-b.i);
}
function character(text,part){return Math.round(100000*overlap(text,part));}
function used(){
  const scenes=Object.values(require('./scene_data.cjs').data()).flat();
  const prag=require('./prag_data.cjs');
  return [cover,...prag.prior(),...prag.calibration.flatMap(r=>r.facts),...prag.examples.map(r=>r[1]),
    ...Object.values(prag.data()).flat().flatMap(r=>[r.text,...r.facts]),
    ...scenes.flatMap(c=>[...c.lines,...c.scenes]),...dev().flatMap(r=>r.parts)];
}
function reserve(seen,s,max,min){
  field(s,max,min);
  const normalized=clean(s);
  assert(!/[\s\p{Default_Ignorable_Code_Point}]/u.test(s)&&normalized&&!seen.has(normalized),'重复或非自然文字');
  seen.add(normalized);
}
function take(a,n){
  assert(Array.isArray(a)&&a.length===n&&Array.from(a).every(v=>v!=null),'材料长度');
  return a;
}
function literal(s,t){return clean(s).includes(clean(t));}

// 12 groups with two separate referents, 12 with opposing attitudes in the same
// selected passage. Both layers reverse the supplied attitude when the facts change.
function assemble(items,n=12,earlier=used()){
  assert(Number.isSafeInteger(n)&&n>0&&n%2===0);
  const seen=new Set([clean(cover),...earlier.map(clean)]), rows=[];
  for(const [i,item] of take(items,n*2).entries()){
    const together=i>=n;
    const layer=together?'joint':'apart', group=(together?'j':'a')+String(i%n+1).padStart(2,'0');
    keys(item,'title lines scenes');
    reserve(seen,item.title,20,2);
    for(const text of take(item.lines,2))reserve(seen,text,24,4);
    const scenes=take(item.scenes,2);
    assert.deepEqual(scenes.map(s=>s.marks).sort(),['CH','HC']);
    for(const [j,scene] of scenes.entries()){
      keys(scene,'parts refs marks why thin');
      const {parts,refs,marks,why,thin}=scene;
      take(refs,2);
      assert(refs.every(x=>x===0||x===1)&&((refs[0]===refs[1])===together));
      take(why,2).forEach(s=>field(s,110,6));
      // No part of the original evidence remains in place of the missing event.
      // The alternate text identifies its topic, not the key reason or outcome.
      take(thin,together?1:2);
      for(const p of [...take(parts,2),...thin]){
        reserve(seen,p,100,12);
        assert(p.endsWith('。')&&!item.lines.some(t=>literal(p,t)),'分段或答案泄露');
      }
      for(const [k,text] of item.lines.entries()){
        const ref=refs[k],mark=marks[k],key=group+'-'+j+k;
        const replaced=parts.slice();
        replaced[ref]=thin[together?0:k];
        const cut=clean(replaced[ref]);
        const sentences=parts[ref].split(/[。！？!?]/u).map(clean).filter(s=>s.length>=4);
        assert(!cut.includes(clean(parts[ref]))&&sentences.every(s=>!cut.includes(s)),'替换仍含原证据');
        rows.push({layer,group,title:item.title,j,k,key,text,parts,ref,mark,gold:decisions[mark],why:why[k],replaced});
      }
    }
  }
  for(const layer of ['apart','joint']){
    const selected=rows.filter(x=>x.layer===layer);
    for(const mark of ['C','H']){
      for(const ref of [0,1])assert.equal(selected.filter(r=>r.mark===mark&&r.ref===ref).length,n,'参考与位置未平衡');
      assert.equal(selected.filter(r=>r.mark===mark&&r.j===0&&r.k===0).length,n/2,'起始读法未平衡');
    }
    assert.equal(selected.filter(r=>r.j===0&&r.k===0&&r.ref===0).length,n/2,'起始位置未平衡');
  }
  return rows;
}
function missing(rows){
  return rows.map(({parts,replaced,ref,key,...rest})=>{
    assert.equal(parts[1-ref],replaced[1-ref]);
    assert.notEqual(parts[ref],replaced[ref]);
    return {...rest,parts:replaced,key:key+'m',ref:-1,mark:'U',gold:decisions.U};
  });
}
function allPairs(rows){return pairs([...rows,...missing(rows)]);}
function jobs(rows){
  // All methods use the same set of answers. Deduplicate before submitting calls.
  const map=new Map();
  function add(text,work){
    for(const job of questions(text,work))unique(map,job);
  }
  for(const {text,parts} of rows){
    for(const p of parts){
      add(text,p);
      add(cover,p);
    }
    add(text,parts.join(''));
    add(cover,parts.join(''));
    add(text,'');
  }
  for(const {text,parts} of missing(rows)){
    // Reuse the surviving passage's answer. Do not reveal which passage was replaced.
    for(const p of parts)add(text,p);
    add(text,parts.join(''));
  }
  return distinct(map).sort((a,b)=>a.i-b.i);
}
function suite(){
  const raw=read('events.zh.jsonl');
  const seal=require('./event_seal.cjs');
  assert.equal(hash(raw),seal.corpus,'独立材料已变');
  const rows=assemble(raw.trimEnd().split('\n').map(s=>JSON.parse(s)));
  assert.equal(digest(jobs(rows)),seal.recipe);
  assert.equal(digest(allPairs(rows)),seal.pairs);
  return rows;
}
function check(sealed=require('./event_lock.cjs')){
  // Hash the pre-registered plan separately from dated replication notes.
  const required=[
    'event_data.cjs','event_score.cjs','event_links.cjs','event_rank.py',
    'event_run.cjs','prag_score.cjs','prag_data.cjs','prag_method.cjs',
    'prag_seal.cjs','target_run.cjs','target_score.cjs','target_links.cjs',
    'metrics.cjs','method.cjs','dm_cases.cjs','reading_data.cjs',
    'arena.cjs','scene_data.cjs','encoder.py','timeline_record.py',
    'studio_runner.cjs','studio_assets.cjs','studio_host.cjs','EVENTS.md',
    'target_method.cjs','target_data.cjs','runner.cjs','reading_math.cjs',
    'timeline_data.cjs','event-test.cjs','event_rank_test.py','prag_turn.zh.jsonl',
  ];
  assert.deepEqual(Object.keys(sealed).sort(),required.sort(),'封存清单不全');
  for(const [file,h] of Object.entries(sealed)){
    const src=read(file);
    const body=file==='EVENTS.md'?src.split('\n## 复现与结果\n')[0].trimEnd()+'\n':src;
    assert.equal(hash(body),h,'与锁定版本不同 '+file);
  }
}
module.exports={used,dev,pairs,pairId,questions,study,character,assemble,missing,allPairs,jobs,suite,check};
if(require.main===module){
  const [mode]=process.argv.slice(2);
  assert(process.argv.length===3&&['dev','fresh'].includes(mode));
  check();
  console.log(JSON.stringify(mode==='dev'?pairs(dev()):allPairs(suite())));
}
