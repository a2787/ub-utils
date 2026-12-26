'use strict';
// OB-AI-041. The retriever sees one phrase and one passage at a time, never other
// phrases, author labels, other cases, neighboring scores, or a preferred class.
const assert=require('node:assert/strict');
const {pairId,character,pairs}=require('./event_data.cjs');
const {keys}=require('./dm_cases.cjs');
const expected={
  version:1,model:'27cd75a405b9c1b46b59abfd88aaa209e6fed2a1972cde9b70e7659537c5e65b',
  bge:require('./target_links.cjs').expected,
  instruction:'733861b0db463c96f89f8158e3189e797f0476566d144108486de9b75b9ae06e'
};
const axes=['character','bge','rerank'];
const pos=n=>Number.isSafeInteger(n)&&n>0;
function parseLinks(raw,rows){
  const pairsList=pairs(rows), map=new Map();
  const [h,...saved]=raw.trimEnd().split('\n').map(x=>JSON.parse(x));
  assert.deepEqual(h,expected);
  assert.equal(saved.length,pairsList.length);
  const total={count:saved.length,bgeUs:0,us:0,tokens:0};
  for(const [i,r] of saved.entries()){
    keys(r,'id cos bgeUs logits us tokens');
    assert.equal(pairsList[i].id,r.id);
    assert(Number.isFinite(r.cos)&&Math.abs(r.cos)<=1.0001);
    assert(Array.isArray(r.logits)&&r.logits.length===2&&r.logits.every(x=>Number.isFinite(x)&&Math.abs(x)<=10000));
    for(const k of ['bgeUs','us','tokens']){
      assert(pos(r[k]));
      total[k]+=r[k];
      assert(pos(total[k]));
    }
    assert(r.tokens<=384);
    map.set(r.id,r);
  }
  return {map,total};
}
function values(text,part,map){
  const p=map.get(pairId(text,part));
  assert(p);
  const {cos,logits,us,bgeUs,tokens}=p;
  return {character:character(text,part),bge:Math.round(cos*100000),
    rerank:Math.round((logits[0]-logits[1])*10000),us,bgeUs,tokens};
}
function project(rows,map){
  return rows.map(row=>{
    assert.equal(row.parts.length,2);
    return {...row,scores:row.parts.map(part=>values(row.text,part,map))};
  });
}

// Scores use integers, to make ties and the cutoff grid comparable across platforms.
const grid={
  character:[[0,1000,2000,3000,4000,5000,6000,7000,8000],[0,1000,2000,3000,4000,5000,6000,7000,8000]],
  bge:[[0,30000,32500,35000,37500,40000,42500,45000,47500,50000,52500,55000,57500,60000,62500],
    [0,1000,2000,3000,4000,5000,6000,7000,8000,9000,10000,12000,14000,16000,18000,20000]],
  rerank:[[-12,-8,-7,-6,-5,-4,-3,-2,-1,0,1,2,3].map(x=>x*10000),
    [0,0.5,1,1.5,2,2.5,3,3.5,4,5,6,7,8].map(x=>x*10000)]
};
function select(scores,method,cut=null){
  const [a,b]=scores.map(p=>p[method]);
  assert(Number.isSafeInteger(a)&&Number.isSafeInteger(b)&&scores.length===2);
  if(a===b||cut&&(Math.max(a,b)<cut.floor||Math.abs(a-b)<cut.gap))return -1;
  return a>b?0:1;
}
function vote(picks){
  assert.equal(picks.length,3);
  for(const k of [0,1])if(picks.filter(p=>p===k).length>=2)return k;
  return -1;
}
function options(scores,cuts){
  const raw=axes.map(m=>select(scores,m));
  const safe=axes.map(m=>select(scores,m,cuts[m]));
  return Object.fromEntries([...axes.map((m,j)=>[m,raw[j]]),['vote',vote(raw)],
    ...axes.map((m,j)=>[m+'Gate',safe[j]]),['voteGate',vote(safe)]]);
}
// The two non-target facts come from the two versions of the same topic.
// They are paired once per phrase for calibration, not used for the test set.
function calibration(rows){
  const without=[];
  for(const row of rows.filter(x=>x.j===0)){
    const same=rows.find(r=>r.group===row.group&&r.j===1&&r.k===row.k);
    assert(same&&same.text===row.text);
    const scores=[row,same].map(x=>x.scores[1-x.ref]);
    without.push({group:row.group,scores,ref:-1});
  }
  assert.equal(without.length*2,rows.length);
  return rows.concat(without);
}
function count(rows,method,cut){
  const out={right:0,wrong:0,skip:0,missing:0,absent:0};
  for(const row of rows){
    const got=select(row.scores,method,cut);
    if(row.ref<0){out.absent++;if(got!==-1)out.missing++;}
    else if(got===-1)out.skip++;
    else if(got===row.ref)out.right++;
    else out.wrong++;
  }
  return out;
}
function fit(rows,method){
  assert(rows.length>0);
  const [floors,gaps]=grid[method];
  const results=[];
  for(const floor of floors) for(const gap of gaps){
    const p={floor,gap},c=count(rows,method,p);
    if(c.absent&&c.missing*10<=c.absent&&c.wrong*20<=rows.length-c.absent)results.push({...p,...c});
  }
  assert(results.length);
  // Maximize coverage subject to both error limits. Ties choose fewer unsupported
  // matches, fewer wrong locations, then a wider gap and a higher minimum.
  results.sort((a,b)=>b.right-a.right||a.missing-b.missing||a.wrong-b.wrong||b.gap-a.gap||b.floor-a.floor);
  return results[0];
}
function tune(development){
  const pool=calibration(development);
  const groups=[...new Set(pool.map(r=>r.group))];
  const cuts={}, held={};
  for(const m of axes){
    cuts[m]=fit(pool,m);
    const sum={right:0,wrong:0,skip:0,missing:0,absent:0};
    for(const g of groups){
      const cut=fit(pool.filter(r=>r.group!==g),m);
      const s=count(pool.filter(r=>r.group===g),m,cut);
      for(const k of Object.keys(sum))sum[k]+=s[k];
    }
    held[m]=sum;
  }
  return {cuts,held};
}
module.exports={expected,parseLinks,values,project,grid,axes,select,vote,options,calibration,count,fit,tune};
