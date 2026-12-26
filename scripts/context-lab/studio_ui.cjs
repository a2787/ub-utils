'use strict';
// All material, including user-provided text, is inserted only as text nodes.
module.exports=function mount(rows,live,channel) {
  'use strict';
  const $=id=>document.getElementById(id);
  const el=(tag,css,text)=>{
    const node=document.createElement(tag);
    if(css) node.className=css;
    if(text!==undefined) node.textContent=text;
    return node;
  };
  const press=(node,isOn)=>node.setAttribute('aria-pressed',String(isOn));
  const expanded=(id,isOn)=>$(id).setAttribute('aria-expanded',String(isOn));
  const pad=n=>String(n).padStart(2,'0');
  const meaning={block:'请人看',allow:'保留',defer:'待定'};
  const verdict=(v,kind='verdict')=>{
    const badge=el('strong',kind+' '+v,meaning[v]);
    badge.dataset.decision=v;
    return badge;
  };
  const pairs={ab:[0,1],bc:[1,2],ac:[0,2]};
  let index=0, pair='ab', model=live||'2b', shown=false, key=false, editing=false;
  let job=0, active=null, sample=null, manual=[null,null], stopping=false, locked=false;
  const menu=$('case');
  for (const [i,r] of rows.entries()) {
    const op=el('option','','第 '+pad(i+1)+' 句　'+r.text);
    op.value=String(i);
    menu.append(op);
  }
  const names=['A','B','C'], num=i=>i<0?'未定位':'第 '+(i+1)+' 句';
  const tag=(s,v,klass)=>{
    const part=el('div','opinion '+klass);
    part.append(el('span','',s),verdict(v));
    return part;
  };
  function panel(scene,i,side,view) {
    const card=el('article','card');
    card.dataset.scene=names[i];
    const top=el('div','cap');
    top.append(el('h3','',editing?'试写 '+(i+1):'场景 '+names[i]));
    if(shown) top.append(el('span','loc',view.ref<0?'没有稳定指向':'选中'+num(view.ref)));
    card.append(top);
    const list=el('ol','facts');
    const trace=el('p','trace');
    const manualBox=el('div','experiment');
    function choose(j) {
      manual[side]=manual[side]===j?null:j;
      refresh();
    }
    for(const [j,fact] of scene.facts.entries()) {
      const li=el('li'), btn=el(shown?'button':'div','fact');
      const seq=el('span','seq',String(j+1));
      const copy=el('span','phrase',fact+'。');
      btn.append(seq,copy);
      if(shown) {
        btn.type='button';
        if(view.ref===j) {
          btn.classList.add('selected');
          btn.append(el('span','picked','模型'));
        }
        btn.addEventListener('click',()=>choose(j));
      }
      li.append(btn);
      list.append(li);
    }
    function refresh() {
      const j=manual[side];
      const buttons=list.querySelectorAll('button');
      buttons.forEach((b,k)=>press(b,j===k));
      manualBox.replaceChildren();
      manualBox.hidden=j===null;
      if(j!==null) {
        const reset=el('button','return','撤回试选');
        reset.addEventListener('click',()=>{
          choose(j);
          buttons[j].focus({preventScroll:true});
        });
        manualBox.append(el('span','','只给你选的第 '+(j+1)+' 句'),verdict(view.each[j]),reset);
      }
    }
    card.append(list);
    if(shown) {
      const [a,b]=view.pointers;
      trace.textContent=b===undefined?'仅一句背景 · '+num(a):'原序选 '+num(a)+'　/　换序选 '+num(b);
      if(view.ref<0) {
        trace.classList.add('warn');
        trace.textContent+='　'+(b!==undefined && a!==b?'两次不一致':'找不到唯一对应');
      }
      const result=el('div','summary');
      result.append(tag('读完整背景',view.full,'full'),tag(view.ref<0?'定位后暂缓':'只读定位句',view.routed,'routed'));
      card.append(trace,result,manualBox);
      refresh();
      if(key && !editing) {
        const box=el('div','reference');
        const why=el('div','why');
        why.append(el('span','','出题依据 · '+num(scene.ref)),verdict(scene.gold));
        const delta=view.ref<0?'模型未选定一句':view.ref!==scene.ref?'模型选择不同':
          view.routed!==scene.gold?'选句相同，判断不同':'选句和判断都相同';
        box.append(why,el('p','reason',scene.why),el('p','delta',delta));
        card.append(box);
      }
    }
    return card;
  }
  function compare(row,views) {
    const recorded=rows[index];
    if(!editing || row.text!==recorded.text) return '';
    const same=(a,b)=>a.length===b.length && a.every((x,j)=>x===b[j]);
    const expected=row.scenes.map(({facts})=>recorded.scenes.find(s=>same(s.facts,facts))?.views[live]);
    if(!expected.every(Boolean)) return '';
    const delta=[];
    if(views[0].line!==expected[0].line) delta.push('只读弹幕');
    for(const [i,v] of views.entries()) {
      const ref=expected[i], prefix='试写 '+(i+1)+' ';
      if(!same(v.pointers,ref.pointers) || v.ref!==ref.ref) delta.push(prefix+'定位');
      if(v.full!==ref.full) delta.push(prefix+'完整背景');
      if(v.routed!==ref.routed) delta.push(prefix+'定位后');
      v.each.forEach((d,n)=>{if(d!==ref.each[n]) delta.push(prefix+num(n));});
    }
    return ' 与 '+live.toUpperCase()+' 录制'+(delta.length?'不同的项目：'+delta.join('、')+'。':'逐项相同。');
  }
  function draw() {
    $('examples').hidden=editing;
    $('editor').hidden=!editing;
    press($('edit'),editing);
    press($('replay'),!editing);
    $('guide').textContent=editing?'写一句话，给它两种背景。只在点击对照后启动本机模型。':
      '同一句弹幕，换个场景，还合适吗？先读一遍，再和模型对照。';
    menu.value=String(index);
    for(const v of Object.keys(pairs)) press($(v),pair===v);
    press($('two'),model==='2b');
    press($('four'),model==='4b');
    const visible=!editing || sample!==null;
    const panes=$('panes');
    panes.replaceChildren();
    $('result').hidden=!visible;
    $('simple').replaceChildren();
    $('text').textContent='';
    $('finding').textContent='';
    if(!visible) return;
    const row=editing?sample:rows[index], selected=editing?[0,1]:pairs[pair];
    const caption=editing?'自拟弹幕 · 本机 Qwen3.5-'+live.toUpperCase():
      '例句 '+pad(index+1)+' / '+rows.length+'　·　Qwen3.5-'+model.toUpperCase()+' 录制';
    $('source').textContent=caption;
    $('text').textContent=row.text;
    $('reveal').hidden=editing;
    $('reveal').textContent=shown?'收起模型结果':'看模型选了哪句';
    expanded('reveal',shown);
    $('gold').hidden=editing || !shown;
    $('gold').textContent=key?'收起出题依据':'看出题依据';
    expanded('gold',key);
    $('simple').hidden=!shown;
    const views=selected.map(i=>editing?row.scenes[i].answer:row.scenes[i].views[model]);
    if(shown) $('simple').append(el('span','','只读弹幕'),verdict(views[0].line));
    $('hint').textContent=shown?'点背景中的任一句，试试只给它这一句。':'这条弹幕指向哪里？两边各找一句依据。';
    selected.forEach((i,side)=>panes.append(panel(row.scenes[i],i,side,views[side])));
    if(shown) {
      const [a,b]=views;
      const diff=(field)=>a[field]===b[field]?'两边都判为「'+meaning[a[field]]+'」':'两边的判断不同';
      $('finding').textContent='模型原始判断 · 读完整背景时，'+diff('full')+'。'+
        (views.some(v=>v.ref<0)?'有场景没能确定指向，先留给人判断。':'只读定位句时，'+diff('routed')+'。')+compare(row,views);
    }
  }
  const reset=()=>{manual=[null,null];};
  function move(i) {
    index=(i+rows.length)%rows.length;
    shown=key=false;
    reset();
    draw();
  }
  $('next').onclick=()=>move(index+1);
  $('prev').onclick=()=>move(index-1);
  menu.onchange=()=>move(Number(menu.value));
  for(const id of Object.keys(pairs)) $(id).onclick=()=>{pair=id;reset();draw();};
  for(const [id,v] of [['two','2b'],['four','4b']]) $(id).onclick=()=>{model=v;reset();draw();};
  $('reveal').onclick=()=>{shown=!shown;key=false;reset();draw();};
  $('gold').onclick=()=>{key=!key;draw();};
  if(!live) {
    $('access').textContent='这是固定题回放，离线包不含启动器或模型。要自拟场景，请在 Windows 上另备完整源码和本机资源，再打开 scripts/context-lab/Open-Studio.cmd。';
    draw();
    return;
  }

  const inputs=[$('utterance'),$('first'),$('second')];
  $('modes').hidden=false;
  $('privacy').textContent='本机试写 · '+live.toUpperCase();
  $('access').textContent='自己写使用本机 Qwen3.5-'+live.toUpperCase()+'。模型只读当前输入，完成后停止。回到例句会清空试写内容。输入与当前例句相同时会对照同款录制，重复计算也可能产生不同判断。';
  const status=(s,fail=false)=>{
    $('status').classList.toggle('error',fail);
    $('status').textContent=s;
  };
  const idle='仅使用本机 '+live.toUpperCase()+'。回到例句会清空试写内容。';
  let sources=[null,null];
  function provenance() {
    $('origin').textContent='本次使用本机 '+live.toUpperCase()+'。'+
      (model!==live?'刚才选择的是 '+model.toUpperCase()+' 录制。':'')+
      (sources.some(v=>v!==null)?'背景来自例句 '+pad(index+1)+'。':'');
    for(const [i,k] of ['fromA','fromB'].entries()) {
      $(k).textContent='试写 '+(i+1)+(sources[i]===null?'':' · 原场景 '+names[sources[i]]);
    }
  }
  function busy(b) {
    $('run').disabled=b || locked;
    $('progress').hidden=!b;
    $('cancel').hidden=!b;
    $('cancel').disabled=stopping;
    if(!b) $('progress').firstElementChild.value=0;
  }
  function invalidate() {
    sample=null;
    reset();
    key=false;
    if(active!==null && !stopping) {
      stopping=true;
      busy(true);
      status('正在停止，并核对本机进程是否已退出。');
      void window.__obCancel(channel,active).catch(()=>{});
    } else if(!stopping && !locked) status(idle);
  }
  function mode(on) {
    if(editing===on) return;
    invalidate();
    editing=on;
    shown=false;
    if(on) {
      const r=rows[index];
      const [a,b]=pairs[pair];
      sources=[a,b];
      provenance();
      inputs[0].value=r.text;
      inputs[1].value=r.scenes[a].facts.join('\n');
      inputs[2].value=r.scenes[b].facts.join('\n');
    } else {
      for(const field of inputs) field.value='';
    }
    draw();
    if(on) inputs[0].focus({preventScroll:true});
  }
  $('edit').onclick=()=>mode(true);
  $('replay').onclick=()=>mode(false);
  inputs.forEach((field,i)=>{
    field.oninput=()=>{
      if(i>0) sources[i-1]=null;
      provenance();
      invalidate();
      draw();
    };
  });
  $('swap').onclick=()=>{
    invalidate();
    const [,a,b]=inputs;
    [a.value,b.value]=[b.value,a.value];
    sources.reverse();
    provenance();
    draw();
  };
  $('clear').onclick=()=>{
    invalidate();
    sources=[null,null];
    provenance();
    for(const field of inputs) field.value='';
    draw();
    inputs[0].focus({preventScroll:true});
  };
  $('cancel').onclick=()=>{invalidate();draw();};
  window.studioStep=(id,n,total)=>{
    if(!editing || active!==id || stopping) return;
    const gauge=$('progress').firstElementChild;
    gauge.max=total;
    gauge.value=n;
    status('本机对照中 · '+n+' / '+total+'　修改文字可停止');
  };
  $('run').onclick=async()=>{
    if(!editing || locked || active!==null) return;
    invalidate();
    draw();
    const text=inputs[0].value.trim();
    const scenes=inputs.slice(1).map(t=>t.value.split(/[。\r\n]+/).map(s=>s.trim()).filter(Boolean));
    if(!text || text.length>80 || scenes.some(v=>!v.length || v.length>3 ||
      v.some(x=>x.length>95) || new Set(v).size!==v.length)) {
      status('请写一条弹幕和两个场景，每个场景含 1～3 条不同背景。请检查长度和分隔符。',true);
      return;
    }
    const id=++job;
    active=id;
    busy(true);
    status('正在核对本机文件并加载模型…');
    let answer;
    try {answer=await window.__obCompare(channel,id,{text,scenes});}
    catch {answer={error:'closed'};}
    if(active!==id) return;
    active=null;
    if(answer.error==='cleanup') {
      locked=true;
      stopping=false;
      busy(false);
      status('无法确认本次模型已退出。已停止接受新任务，请关闭试验台并检查本机进程。',true);
      return;
    }
    const stopped=stopping || answer.error==='cancelled';
    stopping=false;
    busy(false);
    if(stopped || !editing) {
      status('已停止，没有保留上次结果。');
      return;
    }
    if(answer.error) {
      status(({
        busy:'上一次还在收尾，稍后再试。',
        debug:'请关闭调试记录后再试。',
        python:'找不到可用的本机 Python 3，请核对 STUDIO.md。',
        weights:'权重校验失败，请核对 STUDIO.md 的文件和版本。',
        assets:'未找到完整的本机资源或校验失败，请按 STUDIO.md 核对路径与文件。',
        guard:'无法安全启动或维持隔离进程。请核对 Windows x64、Python 和本机资源。',
        input:'请使用可见文字，去掉隐藏字符、重复条目或过长的句子。',
        closed:'窗口连接已断开，请重新打开本机试验台。',
        model:'未能完成本机对照。请检查权重、程序版本和可用内存，或缩短文字后再试。'
      })[answer.error]||'没有可用结果。',true);
      return;
    }
    sample={text,scenes:scenes.map((facts,i)=>({facts,answer:answer.result[i]}))};
    shown=true;
    status('已完成，本机模型已退出。下方可改选句子，不用重新计算。');
    draw();
    $('result').scrollIntoView({block:'nearest'});
  };
  draw();
};
