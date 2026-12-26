'use strict';
// Only in the private BGE build. No commands, storage, remote API or judgment endpoint.
function parseDraft(text,segments,other){
  const valid=(s,n)=>typeof s==='string'&&s.length<=n&&/[\p{L}\p{N}\p{S}]/u.test(s)&&
    !/[\p{Cc}\p{Cs}\p{Cf}\p{Zl}\p{Zp}]/u.test(s);
  text=text.trim();
  const scenes=segments.map(s=>s.trim());
  if(!valid(text,80)) throw Error('请写一句能看清的弹幕，最多 80 字。');
  if(scenes.length!==3||!scenes.every(s=>valid(s,95))) throw Error('请补全三段画面说明，每段最多 95 字。');
  if(other.trim()){
    if(!valid(other.trim(),95)) throw Error('替换片段最多 95 字，请检查文字。');
    scenes.push(other.trim());
  }
  const keys=scenes.map(s=>s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,''));
  if(new Set(keys).size!==keys.length) throw Error('几段说明请写得各不相同。');
  return {text,scenes};
}
function local(model,parse){
  return ({$,math,reset,current,show,focus})=>{
    const fields=['utterance','time0','time1','time2','instead'];
    let tick=0,running=false;
    const status=message=>{$('state').textContent=message;};
    function change(){
      ++tick;
      status(running?'已改动。上一轮计算将作废。':'');
    }
    function fill(input){
      change();
      const values=input?[input.text,...input.scenes]:[];
      fields.forEach((k,i)=>{$(k).value=values[i]||'';});
    }
    function toggle(editing){
      $('reader').hidden=editing;
      $('intro').hidden=editing;
      $('editor').hidden=!editing;
    }
    function edit(){
      fill(current());
      reset();
      toggle(true);
      focus('utterance');
    }
    function leave(move=true){
      fill(null);
      reset();
      toggle(false);
      if(move) focus('write');
    }
    async function run(){
      if(running) return;
      let draft;
      try {
        draft=parse($('utterance').value,fields.slice(1,4).map(k=>$(k).value),$('instead').value);
      } catch(e){status(e.message);return;}
      const version=++tick,isFresh=()=>version===tick;
      $('calculate').disabled=running=true;
      status('正在加载本机组件…');
      try {
        const vectors=await model.encode([draft.text,...draft.scenes],isFresh,
          (n,total)=>{if(isFresh())status('正在对照文字　'+n+' / '+total);});
        if(!isFresh()||vectors===null) return;
        const scores=vectors.slice(1).map(v=>math.cosine(vectors[0],v));
        fill(null);
        show({...draft,scores});
        toggle(false);
        focus('quote');
      } catch {
        if(isFresh())status('本机模型没有完成。可缩短文字后重试，或返回固定回放。');
      } finally {
        $('calculate').disabled=running=false;
        if(!isFresh()&&!$('editor').hidden) status('上一轮计算已取消，可以重新对照。');
      }
    }
    for(const field of fields) $(field).oninput=change;
    $('write').hidden=false;
    $('write').onclick=$('edit').onclick=edit;
    $('discard').onclick=() =>leave();
    $('leave').onclick=() =>leave();
    $('clear').onclick=()=>{fill(null);focus('utterance');};
    $('calculate').onclick=run;
    addEventListener('pagehide',()=>{
      leave(false);
      void model.release().catch(()=>status('如无法重新加载，请关闭页面后再打开。'));
    });
  };
}
module.exports={parseDraft,local};
