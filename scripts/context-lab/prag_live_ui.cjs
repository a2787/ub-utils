'use strict';
// Separate readings for a single utterance and two independent, user-provided scenes.
module.exports=function mount(samples,flavor,channel) {
  const $=id=>document.getElementById(id);
  const say=(id,text)=>{$(id).textContent=text;};
  const make=(tag,text)=>{
    const el=document.createElement(tag);
    if(text!==undefined) el.textContent=text;
    return el;
  };
  const names=['只读弹幕','场景甲','场景乙'];
  const kinds={S:'真心称赞',C:'反话批评',H:'借机取笑',U:'依据不足'};
  const note={
    busy:'上一次还在收尾，稍后再试。',
    python:'找不到 Python 3，请核对安装说明。',
    guard:'无法安全启动或维持隔离进程，请检查运行环境。',
    assets:'本机程序不全或校验失败，请按 STUDIO.md 核对文件。',
    weights:'本机权重校验失败，请按 STUDIO.md 核对版本。',
    debug:'请先关闭调试记录。',
    input:'请去掉不可见字符并检查每条事实的长度。',
    closed:'窗口连接已断开，请重新打开试验台。',
    model:'模型没有返回完整读法。请检查程序和内存，或试着缩短文字。',
    cleanup:'无法确认模型已经退出。已禁止新任务，请关闭窗口并核对本机进程。'
  };
  const fields=['utterance','first','second'].map($);
  const settled='准备就绪。第一次加载模型可能需要一点时间。';
  let active=null,serial=0,next=0,locked=false;
  function status(s,error=false){
    $('status').classList.toggle('error',error);
    say('status',s);
  }
  function controls(){
    $('run').disabled=locked||!!active;
    $('meter').hidden=$('cancel').hidden=!active;
    $('cancel').disabled=!!active?.cancel;
  }
  function erase(){
    $('read').hidden=true;
    $('orders').open=false;
    for(const key of ['insight','caution','results','traces']) $(key).replaceChildren();
    if(active){
      if(!active.cancel){
        active.cancel=true;
        controls();
        status('正在停止，请稍候…');
        window.__obCancel(channel,active.id).catch(()=>{});
      }
    }else if(!locked) status(settled);
  }
  function replace(row){
    erase();
    fields.forEach((f,i)=>{f.value=row[i];});
  }
  function example(){
    replace(samples[next]);
    next=(next+1)%samples.length;
  }
  const known=s=>typeof s==='string'&&Object.hasOwn(kinds,s);
  function valid(rows){
    return Array.isArray(rows)&&rows.length===3&&Array.from(rows).every(
      r=>known(r?.raw)&&known(r.mark)&&Array.isArray(r.each)&&r.each.length===4&&Array.from(r.each).every(known)
    );
  }
  function paint(rows){
    const [bare,a,b]=rows.map(x=>x.mark);
    const different=rows.filter(r=>new Set(r.each).size>1).length;
    const moved=rows.filter(r=>r.mark!==r.raw).length;
    let title;
    if(a===b) title=a==='U'?'两幕都缺少把握。':'场景变了，模型的读法没变。';
    else if(a==='U'||b==='U') title='模型只在场景'+(a==='U'?'乙':'甲')+'给出了具体读法。';
    else title='从「'+kinds[a]+'」变成了「'+kinds[b]+'」。';
    if(bare!==a&&bare!==b) title+='两幕都不同于只读弹幕。';
    say('insight',title);
    say('caution','三份输入中，'+different+' 份换序后选法不一，'+moved+' 份校准后改变了初选。'+
      '即便每次相同，模型仍可能误读。你了解的事实比分数更重要。');
    for(const [i,r] of rows.entries()){
      const card=make('article');
      card.dataset.mark=r.mark;
      const stable=new Set(r.each).size===1;
      card.append(make('h3',names[i]),make('strong',kinds[r.mark]),make('p',
        (stable?'四次初选相同':'四次初选有分歧')+' · '+(r.raw===r.mark?'校准未改变读法':'校准改变了读法')));
      $('results').append(card);
      const box=make('div');
      const title=make('h3',names[i]);
      const dl=make('dl');
      for(const [j,k] of r.each.entries()){
        dl.append(make('dt',kinds['SCHU'[j]]+' 在首位'),make('dd',kinds[k]));
      }
      dl.append(make('dt','换序平均'),make('dd',kinds[r.raw]),make('dt','校准后'),make('dd',kinds[r.mark]));
      box.append(title,dl);
      $('traces').append(box);
    }
    $('read').hidden=false;
    $('read').focus({preventScroll:true});
    $('read').scrollIntoView({block:'nearest'});
  }
  function payload(){
    const [text,...contexts]=fields.map(f=>f.value.trim());
    const scenes=contexts.map(s=>s.split(/[。\r\n]+/).map(part=>part.trim()).filter(Boolean));
    if(!text||text.length>80||scenes.some(parts=>!parts.length||parts.length>3||
      new Set(parts).size!==parts.length||parts.some(f=>f.length>95))) return null;
    return {text,scenes};
  }
  window.studioStep=(id,n,total)=>{
    if(active?.id!==id||active.cancel) return;
    const bar=$('meter');
    bar.max=total;
    bar.value=n;
    status('本机对照中 · '+n+' / '+total+'　改写即停止');
  };
  for(const f of fields) f.addEventListener('input',erase);
  $('sample').onclick=example;
  $('clear').onclick=()=>{
    replace(['','','']);
    fields[0].focus();
  };
  $('swap').onclick=()=>replace([fields[0].value,fields[2].value,fields[1].value]);
  $('cancel').onclick=erase;
  $('run').onclick=async()=>{
    if(active||locked) return;
    erase();
    const draft=payload();
    if(!draft){
      status('请检查弹幕和两个场景的长度。每个场景内的事实不能重复。',true);
      return;
    }
    const task={id:++serial,cancel:false};
    active=task;
    $('meter').removeAttribute('value');
    controls();
    status('正在核对本机资源并启动临时模型…');
    let reply;
    try {reply=await window.__obCompare(channel,task.id,draft);}
    catch {reply={error:'closed'};}
    if(active!==task) return;
    active=null;
    locked=reply?.error==='cleanup';
    controls();
    if(locked) status(note.cleanup,true);
    else if(task.cancel||reply?.error==='cancelled') status('已停止，没有保留上次结果。');
    else if(reply?.error||!valid(reply?.result)){
      status(Object.hasOwn(note,reply?.error)?note[reply.error]:note.model,true);
    }else{
      paint(reply.result);
      status('已完成，本机模型已退出。下方显示校准后的读法。');
    }
  };
  say('edition','Qwen3.5 · '+flavor.toUpperCase());
  example();
  controls();
};
