'use strict';
// OB-AI-031. Shared by Node, frozen scores and local ONNX. No user state or labels.
function ranking() {
  const instruction='为这个句子生成表示以用于检索相关文章：';
  const utterance=([body,parent])=>parent?parent+'\n'+body:body;
  const inputs=({goals,items})=>[...goals.map(g=>instruction+g),...items.map(utterance)];
  const clean=s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
  function characters(left,right) {
    const a=new Set(clean(left)),b=new Set(clean(right));
    let common=0;
    for (const c of a) if(b.has(c)) ++common;
    return common/Math.max(1,a.size+b.size-common);
  }
  function unit(vector) {
    if(!vector || vector.length!==512) throw Error('shape');
    const x=Array.from(vector), d=Math.sqrt(x.reduce((n,v)=>n+v*v,0));
    if(!x.every(Number.isFinite)||!Number.isFinite(d)||d<1e-6) throw Error('invalid');
    return x.map(v=>v/d);
  }
  function similarity(x,y) {
    const value=x.reduce((d,v,i)=>d+v*y[i],0);
    if(!Number.isFinite(value) || Math.abs(value)>1+1e-6) throw Error('invalid');
    return Math.min(1,Math.max(-1,value));
  }
  function matrix(goals,docs,match) {
    const row=a=>docs.map(b=>Math.round(1e5*match(a,b)));
    return {goals:goals.map(row),peers:docs.map(row)};
  }
  const literal=t=>matrix(t.goals,t.items.map(utterance),characters);
  function semantic(vectors) {
    const v=vectors.map(unit);
    return matrix(v.slice(0,2),v.slice(2),similarity);
  }
  function validate(m,n) {
    const line=x=>Array.isArray(x) && x.length===n &&
      Array.from(x).every(v=>Number.isSafeInteger(v) && Math.abs(v)<=100000);
    if(!m || Object.keys(m).sort().join()!=='goals,peers' ||
      !Array.isArray(m.goals) || m.goals.length!==2 || !Array.from(m.goals).every(line) ||
      !Array.isArray(m.peers) || m.peers.length!==n || !Array.from(m.peers).every(line)) throw Error('matrix');
    for(let i=0;i<n;++i) for(let j=0;j<=i;++j) {
      if(m.peers[i][j]!==m.peers[j][i] || i===j && m.peers[i][j]!==100000) throw Error('peers');
    }
    return m;
  }
  function rank(m,goal,more=[],less=[],order='adapt') {
    const n=m.peers.length, all=[...more,...less];
    if(![0,1].includes(goal) || !['adapt','direct','index'].includes(order) ||
      all.some(i=>!Number.isInteger(i)||i<0||i>=n) || new Set(all).size!==all.length) throw Error('selection');
    const ids=Array.from({length:n},(_,i)=>i).filter(i=>!all.includes(i));
    // Multiply every score by 5 * |P| * |N| (using 1 for an empty set).
    // Exact integer comparisons preserve original order on ties in both runtimes.
    const p=more.length||1, q=less.length||1;
    const result=ids.map(i=>{
      const sum=arr=>arr.reduce((v,j)=>v+m.peers[i][j],0);
      const base=m.goals[goal][i]*5*p*q;
      const up=3*q*sum(more),down=3*p*sum(less);
      const value=order==='index'?0:order==='direct'?base:base+up-down;
      return {i,base,up,down,value};
    });
    return result.sort((a,b)=>b.value-a.value||a.i-b.i);
  }
  const indices=(...args)=>rank(...args).map(r=>r.i);
  return {instruction,utterance,inputs,clean,characters,literal,semantic,validate,rank,indices};
}
module.exports=ranking;
