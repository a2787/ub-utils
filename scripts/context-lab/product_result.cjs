'use strict';
// OB-AI-043. R = reviewed, K = omitted, U = explicitly uncertain, X = blocked
// by the validator. A malformed reply and a timeout are not keeps.
const assert = require('node:assert/strict');
function classify(ids, raw, {ok,first,review,deferred}) {
  assert(ids.length===2 && ids[0]!==ids[1] && ids.every(id=>typeof id==='string' && id.trim()===id && id));
  const invalid={valid:false,state:['E','E'],conflict:[false,false],reply:[false,false]};
  if (!ok) return invalid;
  let data;
  try { data=JSON.parse(raw); } catch { return invalid; }
  if (data?.schemaVersion!==1 || !Array.isArray(data.items)) return invalid;
  const map=new Map();
  for (const row of data.items) {
    if (!row || !ids.includes(row.id) || map.has(row.id)
      || !['block','uncertain'].includes(row.decision)) return invalid;
    map.set(row.id,row);
  }
  const state=ids.map((id,i)=>{
    const item=map.get(id);
    if(i?review:first) {
      assert.equal(item?.decision,'block','送审必须可追到自己的行');
      return 'R';
    }
    return !item?'K':item.decision==='uncertain'?'U':'X';
  });
  assert.equal(state.filter(x=>x==='U'||x==='X').length,deferred,'逐人归属与实际延后总数不同');
  const reply=ids.map(id=>map.get(id)?.basis==='reply');
  const conflict=ids.map((id,i)=>{
    const item=map.get(id);
    return state[i]==='R' && !(item.basis==='self' && item.contextQuote===''
      && item.independent===true && Array.isArray(item.evidenceRefs)
      && item.evidenceRefs.length===1 && item.evidenceRefs[0]==='item');
  });
  return {valid:true,state,conflict,reply};
}
function resolved(r,budget=false) {return budget && r.ms>60000?'T':r.state[1];}
function summary(rows,budget=false) {
  assert.equal(rows.length,16);
  const n=fn=>rows.filter(fn).length;
  for (const [key,size] of [['R',6],['K',6],['U',4]]) assert.equal(n(r=>r.expected===key),size);
  const is=(gold,state)=>n(r=>r.expected===gold && resolved(r,budget)===state);
  for (const r of rows) {
    assert(['R','K','U'].includes(r.early) && r.state.every(k=>['K','R','E','X','U'].includes(k)));
    assert(Number.isSafeInteger(r.ms)&&r.ms>=0&&Number.isSafeInteger(r.tokens)&&r.tokens>0);
    assert.equal(r.valid,!r.state.includes('E'));
    if(r.valid) assert.deepEqual([r.first,r.review],r.state.map(v=>v==='R'));
  }
  const inside=r=>!budget || r.ms<=60000;
  const hit=is('R','R');
  // Keep actual erroneous panel suggestions even when a response failed the
  // stricter raw protocol. Such responses cannot earn recall or exact credit.
  return {hit,miss:6-hit,keepExact:is('K','K'),unsureExact:is('U','U'),
    keepWrong:n(r=>r.expected==='K'&&r.review&&inside(r)),
    unsureWrong:n(r=>r.expected==='U'&&r.review&&inside(r)),
    earlyWrong:n(r=>r.early!=='R'&&r.first&&inside(r)),
    over:n(r=>r.ms>60000),valid:n(r=>r.valid&&inside(r)),
    intercepted:n(r=>resolved(r,budget)==='X'),unsure:n(r=>resolved(r,budget)==='U'),
    omitted:n(r=>resolved(r,budget)==='K'),conflicts:n(r=>r.conflict.some(Boolean)&&inside(r)),
    replies:n(r=>r.reply.some(Boolean)&&inside(r)),ms:rows.reduce((n,r)=>n+r.ms,0),
    tokens:rows.reduce((n,r)=>n+r.tokens,0),pairDeferred:rows.reduce((x,r)=>x+(inside(r)?r.deferred:0),0)};
}
function compare({original,candidate}) {
  assert(original.length===2 && candidate.length===2);
  const shape=rows=>rows.map(r=>[r.expected,r.early]);
  for (const rows of [...original,...candidate]) assert.deepEqual(shape(rows),shape(original[0]));
  const peers=candidate.map((rows,m)=>{
    const current=summary(rows),before=summary(original[m]);
    const within=summary(rows,true),prior=summary(original[m],true);
    let additions=0;
    for (let i=0;i<rows.length;i++){
      const r=rows[i],p=original[m][i];
      if (r.early!=='R'&&r.first&&!p.first) additions++;
      if (r.expected!=='R'&&r.review&&!p.review) additions++;
    }
    const pass=current.valid>=15 && before.valid>=15 && current.hit>=before.hit && !additions
      && current.keepWrong+current.unsureWrong<=1 && !current.conflicts
      && (m!==0 || (current.hit>=3 && current.hit>=before.hit+2 && within.hit>=prior.hit+1));
    return {before,current,prior,within,additions,pass};
  });
  return {pass:peers.every(p=>p.pass),peers};
}
module.exports={classify,summary,compare,resolved};
