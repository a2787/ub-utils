'use strict';
// This module is included only when the builder verifies all local model assets.
function parseDraft(left,right,lines) {
  const text=s=>s.trim();
  const goals=[left,right].map(text);
  const visible=s=>s.replace(/[\s\p{C}]/gu,'').length;
  if(goals.some(g=>!visible(g)||g.length>80)||goals[0]===goals[1])
    throw Error('请写两个不同的阅读目的，每个不超过 80 字。');
  const source=lines.split(/\r\n?|\n/).map(text).filter(Boolean);
  if(source.length<4||source.length>18) throw Error('请填 4 到 18 条发言，空行不计。');
  const items=source.map((s,i)=>{
    const parts=s.split('||').map(text);
    if(s.length>180 || parts.length>2 || parts.some(x=>!visible(x)))
      throw Error('请检查第 '+(i+1)+' 条。每条不超过 180 字，分隔符两边都要写文字。');
    return parts.length===1?[parts[0],'']:[parts[1],parts[0]];
  });
  return {goals,items};
}

function local(engine,tokenizer,parse) {
  return ({$,list,math,say,focus,active,show,current})=>{
    const model=engine(tokenizer,{});
    let opening,version=0,running=false,releaseOnIdle=false;
    async function disposeModel() {
      const current=opening;
      opening=null;
      releaseOnIdle=false;
      if(!current) return;
      try {await (await current).release();}
      catch {say('state','如无法重新加载模型，请关闭页面后重新打开。');}
    }
    const inputs=['intentA','intentB','lines'];
    function bytes(id) {
      const src=$(id).textContent.trim();
      if(Uint8Array.fromBase64) return Uint8Array.fromBase64(src);
      const s=atob(src),result=new Uint8Array(s.length);
      for(let i=0;i<s.length;++i) result[i]=s.charCodeAt(i);
      return result;
    }
    async function open() {
      const url=URL.createObjectURL(new Blob([bytes('glue')],{type:'text/javascript'}));
      try {
        ort.env.logLevel='error';
        Object.assign(ort.env.wasm,{numThreads:1,proxy:false,wasmPaths:{mjs:url},wasmBinary:bytes('wasm')});
        return await ort.InferenceSession.create(bytes('model'),{executionProviders:['wasm']});
      } finally {
        URL.revokeObjectURL(url);
      }
    }
    async function encode(session,ids) {
      const make=values=>new ort.Tensor('int64',BigInt64Array.from(values,BigInt),[1,ids.length]);
      const feeds={input_ids:make(ids),token_type_ids:make(ids.map(()=>0)),attention_mask:make(ids.map(()=>1))};
      let layers;
      try {
        layers=await session.run(feeds);
        return model.embedding(layers.last_hidden_state,ids.length);
      } finally {
        for(const v of [...Object.values(layers||{}),...Object.values(feeds)]) v.dispose();
      }
    }
    function change(message='') {
      ++version;
      say('state',message||(running?'文字已改动，上次计算作废。':''));
    }
    function set(topic=null) {
      change();
      $('intentA').value=topic?.goals[0]||'';
      $('intentB').value=topic?.goals[1]||'';
      $('lines').value=topic?topic.items.map(([s,p])=>p?p+(p.endsWith('|')?' ||':'||')+s:s).join('\n'):'';
    }
    function display(editing) {
      $('editor').hidden=!editing;
      $('spread').hidden=editing;
      $('about').hidden=editing;
      if(editing) {
        $('write').hidden=true;
        focus('editTitle');
      } else focus('want');
    }
    function leave() {
      set();
      show(current());
      display(false);
    }
    function edit() {
      const draft=active().topic;
      set(draft);
      // Drop the previous result and selections as soon as editing begins.
      show(current());
      display(true);
    }
    async function run() {
      if(running) return;
      const latest=++version;
      let topic;
      try {topic=parse(...inputs.map(id=>$(id).value));}
      catch(e) {say('state',e.message);return;}
      $('run').disabled=running=true;
      say('state','正在加载本机模型…');
      try {
        const ids=math.inputs(topic).map(model.tokens);
        if(!opening) opening=open().catch(e=>{opening=null;throw e;});
        const session=await opening, vectors=[];
        for(const row of ids) {
          if(latest!==version) return;
          say('state','本机计算中　'+(vectors.length+1)+' / '+ids.length);
          vectors.push(await encode(session,row));
        }
        if(latest!==version) return;
        const scores=math.validate(math.semantic(vectors),topic.items.length);
        set();
        show(current(),{topic,scores});
        display(false);
      } catch {
        if(latest===version) say('state','本机计算未完成。请尝试缩短文字或用支持 WebAssembly 的浏览器重新打开，合成题仍可用。');
      } finally {
        if(releaseOnIdle) await disposeModel();
        $('run').disabled=running=false;
        if(!$('editor').hidden && latest!==version && $('state').textContent)
          say('state','上次计算已取消，可以重新排列。');
      }
    }
    for(const id of inputs) $(id).oninput=()=>change();
    $('write').onclick=$('edit').onclick=edit;
    $('leave').onclick=$('discard').onclick=leave;
    $('clear').onclick=()=>{set();focus('intentA');};
    $('copy').onclick=()=>{set(list[current()].topic);focus('intentA');};
    $('run').onclick=run;
    addEventListener('pagehide',()=>{
      set();
      show(current());
      $('editor').hidden=true;
      $('spread').hidden=$('about').hidden=false;
      if(running) releaseOnIdle=true;
      else void disposeModel();
    });
  };
}
module.exports={parseDraft,local};
