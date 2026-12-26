'use strict';
// OB-AI-041. Compare calibrated readings of an actual phrase and a masked one.
// The full annotation and reference never enter the prompt, ranking or cutoffs.
const assert=require('node:assert/strict');
const {read}=require('./dm_cases.cjs');
const {hash}=require('./method.cjs');
const {parse}=require('./target_score.cjs');
const {result,cover}=require('./prag_method.cjs');
const {decisions}=require('./prag_data.cjs');
const {compare}=require('./metrics.cjs');
const {parseLinks,project,options,tune}=require('./event_links.cjs');
const {dev,study,jobs,questions,suite,check,missing}=require('./event_data.cjs');
const model='4b';
const keys=['character','bge','rerank','vote','characterGate','bgeGate','rerankGate','voteGate'];
const main='bge',conservative='voteGate';
const sum=(rows,f)=>rows.reduce((s,r)=>s+Number(f(r)),0);
function by(items,f) {
  const buckets=new Map();
  for(const r of items){
    const k=f(r);
    if(!buckets.has(k))buckets.set(k,[]);
    buckets.get(k).push(r);
  }
  return [...buckets.values()];
}
function validateGroups(rows){
  assert(rows.length>0&&new Set(rows.map(r=>r.key)).size===rows.length,'缺失或重复条目');
  for(const group of by(rows,r=>r.group)){
    assert.deepEqual(group.map(r=>String(r.j)+r.k).sort(),['00','01','10','11'],'四格不完整');
  }
}
function measure(rows,methods){
  validateGroups(rows);
  const groups=by(rows,r=>r.group);
  const phrases=by(rows,r=>r.group+'-'+r.k);
  const facts=by(rows,r=>r.group+'-'+r.j);
  const table={};
  for(const m of methods){
    const guess=r=>r.guess[m].mark;
    const hit=r=>guess(r)===r.mark;
    const ok=r=>decisions[guess(r)]===r.gold;
    const all=(sets,f)=>sum(sets,a=>a.every(f));
    const error=r=>guess(r)==='H'&&r.mark!=='H';
    const times=rows.map(r=>r.guess[m].us).sort((a,b)=>a-b);
    const mid=Math.floor(times.length/2);
    table[m]={exact:sum(rows,hit),action:sum(rows,ok),review:sum(rows,r=>guess(r)==='H'&&r.mark==='H'),
      falseReview:sum(rows,error),miss:sum(rows,r=>r.mark==='H'&&guess(r)!=='H'),
      abstain:sum(rows,r=>guess(r)==='U'),praise:sum(rows,r=>guess(r)==='S'),
      entire:all(groups,hit),entireAction:all(groups,ok),byPhrase:all(phrases,hit),byFact:all(facts,hit),
      us:sum(rows,r=>r.guess[m].us),medianUs:(times[mid]+times[Math.floor((times.length-1)/2)])/2};
  }
  return table;
}
function selectReport(rows,missing,method){
  validateGroups(rows);
  const answered=rows.filter(r=>r.selected[method]>=0);
  const right=rows.filter(r=>r.selected[method]===r.ref);
  const wrong=answered.length-right.length;
  const skipped=rows.length-answered.length;
  const correct=r=>r.selected[method]===r.ref;
  const exact=r=>r.guess[method].mark===r.mark;
  const result={right:right.length,wrong,skipped,
    four:sum(by(rows,r=>r.group),g=>g.every(correct)),matched:sum(right,exact),
    chain:sum(by(rows,r=>r.group),g=>g.every(r=>correct(r)&&exact(r))),
    accidental:sum(answered,r=>!correct(r)&&exact(r))};
  if(!missing)return result;
  assert.equal(missing.length,rows.length);
  const lookup=new Map(missing.map(v=>[v.key,v]));
  assert.equal(lookup.size,rows.length);
  const counterpart=r=>lookup.get(r.key+'m');
  for(const r of rows){
    const m=counterpart(r);
    assert(m&&m.group===r.group&&m.j===r.j&&m.k===r.k&&m.text===r.text);
    assert.equal(m.layer,r.layer,'缺失题所属层不同');
    if(r.layer!==undefined) {
      assert(['apart','joint'].includes(r.layer)&&Array.isArray(r.replaced)&&r.replaced.length===2);
      assert.deepEqual(m.parts,r.replaced,'缺失题抽换内容已改变');
    }
    assert(m.ref===-1&&m.mark==='U'&&m.gold===decisions.U);
  }
  const noPick=r=>counterpart(r).selected[method]===-1;
  const silent=r=>counterpart(r).guess[method].mark==='U';
  const both=r=>correct(r)&&noPick(r);
  const grounded=r=>correct(r)&&exact(r)&&silent(r);
  return {...result,
    missing:sum(rows,r=>!noPick(r)),hint:sum(rows,r=>counterpart(r).selected[method]===r.ref),
    both:sum(rows,both),grounded:sum(rows,grounded),
    bothStrict:sum(rows,r=>both(r)&&exact(r)),
    safeGroups:sum(by(rows,r=>r.group),g=>g.every(r=>both(r)&&exact(r)))};
}
function gap(rows,a,b){
  // Compare exact readings. A literal S is not counted as having understood C.
  const view=rows.map(({key,group})=>({key,group,gold:'allow'}));
  const map=m=>new Map(rows.map(r=>[r.key,r.guess[m].mark===r.mark?'allow':'block']));
  const {corrected,regressed,bootstrap:{accuracyDelta:delta,low,high}}=compare(view,map(b),map(a));
  return {corrected,regressed,delta,low,high};
}
function readOne(text,part,saved,base){
  const {mark,each,raw,us}=result(questions(text,part),saved,base);
  return {mark,each,raw,us};
}
const skip=()=>({mark:'U',us:0});
function onRow(row,cuts,saved,base,legacy){
  const {text,parts,ref}=row;
  const read=(line,scene)=>readOne(line,scene,saved,base);
  const pick=options(row.scores,cuts);
  assert.deepEqual(Object.keys(pick),keys);
  const complete=ref!==-1;
  const part=parts.map(v=>read(text,v));
  const guess={};
  const masked=complete?parts.map(v=>read(cover,v)):null;
  if(legacy){
    assert.equal(row.key,legacy.key);
    for(const m of ['four','line','scene']){
      guess[m==='four'?'full':m]={mark:legacy.guess[m],us:legacy.us[m]};
    }
  }else{
    guess.full=read(text,parts.join(''));
    if(complete){
      guess.scene=read(cover,parts.join(''));
      guess.line=read(text,'');
    }
  }
  if(complete){
    guess.given=part[ref];
    guess.wrong=part[1-ref];
    guess.givenMask=masked[ref];
  }
  const cost=sum(row.scores,r=>r.bgeUs),rank=sum(row.scores,r=>r.us);
  for(const [method,i] of Object.entries(pick)){
    const extra=method.startsWith('bge')?cost:method.startsWith('rerank')?rank:method.startsWith('vote')?cost+rank:0;
    const answer=i<0?skip():part[i];
    guess[method]={...answer,us:answer.us+extra};
    if(complete){
      const neutral=i<0?skip():masked[i];
      guess[method+'Mask']={...neutral,us:neutral.us+extra};
    }
  }
  return {...row,part,masked,selected:pick,guess};
}
function report(rows,held=null){
  const table=measure(rows,Object.keys(rows[0].guess));
  const links=Object.fromEntries(keys.map(k=>[k,selectReport(rows,held,k)]));
  const gains=Object.fromEntries(['full',main+'Mask','wrong','line','scene','given','givenMask','character','rerank','vote'].map(k=>[k,gap(rows,main,k)]));
  const count=rows.length;
  assert(count>0&&count%4===0);
  return {count,table,links,gains,...(held?{removed:measure(held,Object.keys(held[0].guess))}:{})};
}
function verdict(summary){
  const {table,links,gains,count,removed}=summary;
  const checks={};
  const p=table[main],l=links[main];
  const safe=links[conservative];
  // Reading and missing-evidence gates are independent. No production action follows.
  for(const k of ['full',main+'Mask','wrong']){
    checks[k]=p.exact>table[k].exact&&p.entire>table[k].entire;
  }
  checks.gain=gains.full.low>0&&gains[main+'Mask'].low>0;
  checks.coverage=l.right*4>=count*3&&p.exact*3>=count*2;
  checks.track=l.matched*3>=count*2&&l.chain>0&&p.byFact>table[main+'Mask'].byFact;
  checks.tradeoff=p.review>=table.full.review&&p.falseReview<=table.full.falseReview;
  const integrity={right:safe.right*2>=count,wrong:safe.wrong*20<=count,
    absent:safe.missing*10<=count,paired:safe.both*2>=count,
    review:removed[conservative].falseReview*20<=count,
    complete:safe.bothStrict*3>=count&&safe.safeGroups>0};
  const passes=o=>Object.values(o).every(Boolean);
  return {reading:checks,support:integrity,passesReading:passes(checks),passesSupport:passes(integrity)};
}
function original(){
  const {base,turn}=require('./prag_score.cjs').replay(model);
  return {base:base.four,prev:new Map(turn.items.map(r=>[r.key,r]))};
}
function development(anchors,links,raw){
  const old=dev();
  const {map,total}=parseLinks(links,old);
  const rows=project(old,map);
  const {cuts,held}=tune(rows);
  const parsed=parse(raw,study(old),model);
  const items=rows.map(r=>onRow(r,cuts,parsed.saved,anchors.base,anchors.prev.get(r.key)));
  return {cuts,held,rank:total,judge:parsed.total,items,summary:report(items)};
}
function evaluate(anchors,cuts,links,raw){
  const source=suite();
  const alternate=missing(source);
  const {map,total}=parseLinks(links,[...source,...alternate]);
  const parsed=parse(raw,jobs(source),model);
  const calc=group=>project(group,map).map(r=>onRow(r,cuts,parsed.saved,anchors.base));
  const items=calc(source),absent=calc(alternate),parts={};
  for(const layer of ['apart','joint']){
    const sub=group=>group.filter(x=>x.layer===layer);
    assert.equal(sub(items).length,48);
    const s=report(sub(items),sub(absent));
    parts[layer]={...s,check:verdict(s)};
  }
  const advance=Object.values(parts).every(s=>s.check.passesReading&&s.check.passesSupport);
  return {items,absent,rank:total,judge:parsed.total,parts,advance};
}
function recording(name){
  const pin=require('./event_seal.cjs').recordings[name];
  const raw=read('runs/event-'+name+'.jsonl');
  assert.equal(hash(raw),pin,'录制发生变化 '+name);
  return raw;
}
function replay(devOnly=false){
  check();
  const anchors=original();
  const d=development(anchors,recording('dev-links'),recording('dev-4b'));
  if(devOnly)return {dev:d};
  return {dev:d,fresh:evaluate(anchors,d.cuts,recording('links'),recording('4b'))};
}
module.exports={keys,model,main,conservative,measure,selectReport,gap,readOne,onRow,report,verdict,original,development,evaluate,recording,replay};
if(require.main===module){
  const args=process.argv.slice(2);
  assert(args.length===0||args.length===1&&['--dev','--all'].includes(args[0]));
  const all=args[0]==='--all';
  console.log(JSON.stringify(replay(args[0]==='--dev'),(k,v)=>all||!['items','absent'].includes(k)||!Array.isArray(v)?v:undefined,2));
}
