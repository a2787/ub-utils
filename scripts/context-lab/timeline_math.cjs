'use strict';
// OB-AI-036. Same decision for sealed recordings and private, in-browser drafts.
// Indices refer to visible slots only. No title, gold, time or sibling utterances.
module.exports=function alignment(ranking) {
  const {characters}=ranking();
  const scale=100000;
  const pins={meaning:[56000,6000],letters:[10000,1000],level:[56000,0],lead:[0,15000]};
  function value(s){
    if(!Number.isFinite(s)||Math.abs(s)>1.000001) throw Error('相似度无效');
    return Math.min(scale,Math.max(-scale,Math.round(s*scale)));
  }
  function cosine(a,b) {
    const valid=v=>Array.isArray(v)&&v.length===512&&Array.from(v).every(Number.isFinite);
    if(!valid(a)||!valid(b)) throw Error('向量无效');
    let total=0,l=0,r=0;
    for(let i=0;i<a.length;++i){total+=a[i]*b[i];l+=a[i]**2;r+=b[i]**2;}
    return value(total/(Math.sqrt(l)*Math.sqrt(r)));
  }
  function first(scores){
    if(!Array.isArray(scores) || scores.length<2 || scores.length>3 ||
      !Array.from(scores).every(v=>Number.isSafeInteger(v)&&Math.abs(v)<=scale)) throw Error('需要两至三个有效分数');
    const [top,second]=scores.slice().sort((a,b)=>b-a);
    return {i:top===second?-1:scores.indexOf(top),top,gap:top-second};
  }
  function choose({i,top,gap},[floor,margin]){
    return top>=floor && gap>=margin ? i : -1;
  }
  function read(text,parts,scores){
    if(!Array.isArray(parts)||parts.length!==scores.length) throw Error('分数和片段不对应');
    const overlaps=Array.from(parts,s=>value(characters(text,s)));
    const a=first(scores),b=first(overlaps);
    return {overlaps,a,b,choices:{
      recent:parts.length-1,none:-1,raw:a.i,literal:b.i,
      level:choose(a,pins.level),lead:choose(a,pins.lead),
      meaning:choose(a,pins.meaning),letters:choose(b,pins.letters),
    }};
  }
  return {pins,value,cosine,first,choose,read};
};
