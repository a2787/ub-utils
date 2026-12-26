'use strict';
// 与 encoder.py 和 semantic.py 共享同一套输入、线性头和顺序。独立于用户脚本。
// 完全本机，每个试句用自己的词元和注意力掩码，避免同批输入互相影响。
function engine(tokenizer, heads) {
  const {vocab,continuing_subword_prefix:prefix,unk_token:unk,max_input_chars_per_word:limit}=tokenizer.model;
  const special = new Map(tokenizer.added_tokens.filter(t=>t.special).map(t=>[t.content,t.id]));
  const split = new RegExp('('+[...special.keys()].map(k=>k.replace(/[.*+?^$|(){}[\]\\]/g,'\\$&')).join('|')+')','g');
  function chinese(c) {
    const n=c.codePointAt(0);
    return (n>=0x4e00&&n<=0x9fff) || (n>=0x3400&&n<=0x4dbf)
      || (n>=0x20000&&n<=0x2a6df) || (n>=0x2a700&&n<=0x2b73f)
      || (n>=0x2b740&&n<=0x2b81f) || (n>=0x2b820&&n<=0x2ceaf)
      || (n>=0xf900&&n<=0xfaff) || (n>=0x2f800&&n<=0x2fa1f);
  }
  function tokens(text) {
    const ids = [special.get('[CLS]')];
    let word=[];
    function flush() {
      const seq=[];
      for(let i=0;i<word.length;) {
        let id=-1,j=word.length;
        if(j<=limit) for(;j>i;j--) {
          const part=(i?prefix:'')+word.slice(i,j).join('');
          if(Object.hasOwn(vocab,part)) { id=vocab[part];break; }
        }
        if(id<0) {seq.splice(0,seq.length,vocab[unk]);break;}
        seq.push(id);i=j;
      }
      ids.push(...seq);
      word=[];
    }
    for (const span of text.split(split)) {
      if(special.has(span)) {ids.push(special.get(span));continue;}
      for (const c of span) {
        if(/[\t\n\r\p{Zs}]/u.test(c)) {flush();continue;}
        if(/[\u0000\uFFFD\p{Cc}\p{Cf}\p{Co}\p{Cs}]/u.test(c)) continue;
        if(/\s/u.test(c)) {flush();continue;}
        if(chinese(c)||/[!-/:-@\x5b-\x60{-~\p{P}]/u.test(c)) {flush();word.push(c);flush();}
        else word.push(c);
      }
      flush();
    }
    ids.push(special.get('[SEP]'));
    if(ids.length>512) throw RangeError('请缩短正文或背景，合计超过 512 个词元。');
    return ids;
  }
  const unit=x=>{
    const d=Math.max(1e-6,Math.sqrt(x.reduce((s,v)=>s+v*v,0)));
    return x.map(v=>v/d);
  };
  const diff=(x,y)=>unit(x.map((v,i)=>v-y[i]));
  function parts({text,work='',parent='',kind}) {
    const c=(work?'主题：'+work:'')+(parent?'\n上文：'+parent:'');
    const labels={comment:'评论',danmaku:'弹幕',post:'帖子'};
    const label=typeof kind==='string'&&Object.hasOwn(labels,kind)&&labels[kind];
    if(!label || ![work,parent,text].every(v=>typeof v==='string') || !text.trim() || (parent && kind!=='comment')) throw Error('请输入有效的原句和对应类型。');
    return {t:text,w:work,p:parent,r:parent||work,c,j:c+'\n'+label+'：'+text,u:(parent||work)+'\n'+text};
  }
  function classify(e) {
    const x={...e,a:diff(e.j,e.t),b:diff(e.j,e.c),d:diff(e.u,e.t),o:unit(e.t.map((v,i)=>v*e.r[i]))};
    const results={};
    for(const [name,[offset,beta]] of Object.entries(heads)) {
      const v=offset.slice();
      for(const [key,coeff] of Object.entries(beta)) {
        for(let i=0;i<512;i++) for(let j=0;j<3;j++) v[j]+=x[key][i]*coeff[i][j];
      }
      const logits=v.map(d=>Math.round(d*1e8)/1e8);
      if(!logits.every(Number.isFinite)) throw Error('模型计算出错，请重试。');
      results[name]={action:['allow','block','defer'][logits.indexOf(Math.max(...logits))],logits};
    }
    return results;
  }
  async function infer(items, encode) {
    const cache=new Map(),out=[];
    for(const item of items) {
      const x={};
      for(const [key,s] of Object.entries(parts(item))) {
        if(!cache.has(s)) {
          const v=s?Array.from(await encode(tokens(s))):Array(512).fill(0);
          if(v.length!==512||!v.every(Number.isFinite)) throw Error('编码失败。');
          cache.set(s,unit(v));
        }
        x[key]=cache.get(s);
      }
      out.push(classify(x));
    }
    return out;
  }
  function embedding(tensor,n) {
    if(!Number.isInteger(n) || n<1 || n>512 || tensor?.type!=='float32' ||
      !Array.isArray(tensor.dims) || tensor.dims.length!==3 || tensor.dims[0]!==1 ||
      tensor.dims[1]!==n || tensor.dims[2]!==512 || !(tensor.data instanceof Float32Array) ||
      tensor.data.length!==n*512) throw Error('本机编码维度异常。');
    const v=tensor.data.slice(0,512);
    if(!v.every(Number.isFinite) || Math.hypot(...v)<1e-6) throw Error('本机编码无效。');
    return v;
  }
  return {parts,tokens,infer,classify,embedding};
}

module.exports=engine;
