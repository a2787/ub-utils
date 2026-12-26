'use strict';

// Shipped as a self-contained local experiment. Does not connect to the userscript.
function mount(engine, samples, coefficients, tokenizer) {
  const $ = id=>document.getElementById(id);
  const model=engine(tokenizer,coefficients);
  const labels={block:'建议复核',allow:'倾向保留',defer:'暂缓判断'};
  const titles={fusion:'分路组合',text:'只读原句',background:'只读背景',joint:'前后拼接'};
  const input = ['text','kind','workA','parentA','workB','parentB'];
  let session,revision=0,running=false,init;
  const paint=(id,text)=>{$(id).textContent=text;};
  const message=text=>paint('status',text);
  const write=(node,tag,text,className)=>{
    const el=document.createElement(tag);
    el.textContent=text;
    if(className)el.className=className;
    node.append(el);
    return el;
  };
  function decode(id) {
    const block=$(id).textContent.trim();
    if(typeof Uint8Array.fromBase64==='function')return Uint8Array.fromBase64(block);
    const raw=atob(block), bytes=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
    return bytes;
  }
  async function open() {
    // Both files are embedded; the WASM glue is imported via a short-lived blob URL.
    const url=URL.createObjectURL(new Blob([decode('glue')],{type:'text/javascript'}));
    try {
      ort.env.logLevel='error';
      ort.env.wasm.numThreads=1;
      ort.env.wasm.proxy=false;
      ort.env.wasm.wasmPaths={mjs:url};
      ort.env.wasm.wasmBinary=decode('wasm');
      const modelBytes=decode('model');
      return await ort.InferenceSession.create(modelBytes,{executionProviders:['wasm']});
    } finally {URL.revokeObjectURL(url);}
  }
  async function encode(ids) {
    const value=(x)=>new ort.Tensor('int64',BigInt64Array.from(x,BigInt),[1,ids.length]);
    const feeds={input_ids:value(ids),token_type_ids:value(ids.map(()=>0)),attention_mask:value(ids.map(()=>1))};
    let layers;
    try {
      layers=await session.run(feeds);
      return model.embedding(layers.last_hidden_state,ids.length);
    } finally {
      Object.values(layers||{}).forEach(x=>x.dispose());
      Object.values(feeds).forEach(x=>x.dispose());
    }
  }
  function edit() {
    revision++;
    $('result').hidden=true;
    $('out').replaceChildren();
    for(const k of ['A','B'])$('box'+k).hidden=$('kind').value!=='comment';
    for(const b of $('samples').children)b.setAttribute('aria-pressed','false');
    message(running?'输入已变，本轮不再显示。':'改动内容后，点击下方按钮重新判断。');
  }
  function sample(n) {
    const s=samples[n];
    $('text').value=s.text;
    $('kind').value=s.kind;
    for (const [i,k] of ['A','B'].entries()) {
      $('work'+k).value=s.frames[i].work;
      $('parent'+k).value=s.frames[i].parent||'';
    }
    edit();
    $('samples').children[n].setAttribute('aria-pressed','true');
    message('合成示例 · 可以改原句，也可以只替换一段背景。');
  }
  function read(s) {
    const kind=$('kind').value;
    const text=$('text').value.trim(), work=$('work'+s).value.trim();
    const parent=kind==='comment'?$('parent'+s).value.trim():'';
    if(!text)throw RangeError('先写一句想比较的话。');
    if(!work&&!parent)throw RangeError('请给语境 '+s+' 填入背景或直接上文。');
    if([text,work,parent].some(x=>x.length>240))throw RangeError('每栏最多 240 字，请稍作精简。');
    return {text,kind,work,parent};
  }
  function present(result,ms) {
    const [a,b]=result;
    const changed=k=>a[k].action!==b[k].action;
    paint('summary',changed('fusion')?'换了背景，模型改了判断。':'两边的判断相同。');
    paint('note',changed('background') && changed('fusion')?
      '遮住原句，背景本身就会改变结果。先核对指向，暂时别把这次变化当成读懂了反话。':
      changed('fusion')?'本次遮住原句时两边判得一样，加入原句后才出现差别。再试试调换发言指向的人。':
      '模型可能没有理解对象或语气，也可能两边本来就该作相同处理。试试让例子中的人明确接受或拒绝。');
    const body=$('out');
    body.replaceChildren();
    for(const [key,title] of Object.entries(titles)) {
      const tr=write(body,'tr','',key==='fusion'?'main-result':'');
      write(tr,'th',title).scope='row';
      for(const side of result) {
        const label=side[key].action;
        const cell=write(tr,'td','');
        write(cell,'span',labels[label],label);
      }
    }
    $('result').hidden=false;
    message('本机完成 · '+(ms/1000).toFixed(2)+' 秒 · 未发送内容。');
  }
  async function run() {
    if(running)return;
    const version=revision;
    running=true;
    $('run').disabled=true;
    $('result').hidden=true;
    try {
      const a=read('A'),b=read('B');
      const t=performance.now();
      if(!session) {
        message('初次载入中文模型，稍候几秒…');
        await new Promise(resolve=>setTimeout(resolve,30));
        if(version!==revision)return;
        const loading=init ||= open();
        const loaded=await loading;
        if(loading!==init) {await loaded.release();return;}
        session=loaded;
      }
      if(version!==revision)return;
      message('分别核对原句和两段语境…');
      await new Promise(resolve=>setTimeout(resolve,16));
      const values=await model.infer([a,b],async ids=>{
        if(version!==revision)throw Error('stale');
        return encode(ids);
      });
      if(version===revision)present(values,performance.now()-t);
    } catch(e) {
      if(!session)init=undefined;
      if(version===revision) {
        message(e instanceof RangeError?e.message:'模型未能完成判断。请在桌面版 Chrome 或 Edge 打开完整文件，确认有足够可用内存。');
      }
    } finally {
      if(version!==revision)message('已放弃旧结果。可以重新试判。');
      running=false;
      $('run').disabled=false;
    }
  }
  for(const [i,s] of samples.entries())write($('samples'),'button',s.name).onclick=()=>sample(i);
  for(const k of input)$(k).addEventListener('input',edit);
  $('clear').onclick=()=>{
    for(const k of input)if(k!=='kind')$(k).value='';
    edit();
    $('out').replaceChildren();
    message('已清空。关闭本页即可释放模型。');
    $('text').focus();
  };
  $('swap').onclick=()=>{
    for(const key of ['work','parent']) {
      const a=$(key+'A'),b=$(key+'B');
      [a.value,b.value]=[b.value,a.value];
    }
    edit();
  };
  $('run').onclick=run;
  window.addEventListener('pagehide',()=>{
    revision++;
    $('result').hidden=true;
    $('out').replaceChildren();
    for(const k of input)if(k!=='kind')$(k).value='';
    if(session)session.release().catch(()=>{message('请重新打开本页。');});
    session=undefined;init=undefined;
  });
  sample(0);
}
module.exports=mount;
