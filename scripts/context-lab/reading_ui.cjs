'use strict';
// A single view shared by the sealed replay and the isolated, private WASM page.
function mount(ranking,list,custom) {
  const math=ranking(), $=id=>document.getElementById(id);
  const say=(id,value)=>{$(id).textContent=value;};
  const el=(parent,tag,cls,value)=>{
    const s=document.createElement(tag);
    if(cls) s.className=cls;
    if(value!==undefined) s.textContent=value;
    parent.append(s);
    return s;
  };
  const number=n=>String(n).padStart(2,'0');
  const mark=i=>'#'+number(i+1);
  const pressed=(id,flag)=>$(id).setAttribute('aria-pressed',String(flag));
  const buttons=['index','direct','adapt'];
  const title=['A','B'];
  let current=0,chosen=0,order='adapt',picks=[],edited=null;
  const active=()=>edited||list[current];
  const focus=id=>{$(id).focus();$(id).scrollIntoView({block:'nearest'});};
  function content(row,i) {
    const [v,p]=active().topic.items[i];
    if(p) el(row,'div','parent','上文　'+p);
    el(row,'div','body',v);
  }
  function button(box,cls,label,detail,click) {
    const b=el(box,'button',cls,label);
    b.setAttribute('aria-label',label+' · '+detail);
    b.addEventListener('click',click);
    return b;
  }
  function arrange(i,sign,location,keyboard) {
    if(picks.some(v=>v.i===i)) return;
    picks.push({i,sign});
    order='adapt';
    draw();
    const entries=document.querySelectorAll('.entry');
    const next=entries[Math.min(location,entries.length-1)];
    const el=next?next.querySelector(sign>0?'.plus':'.minus'):$('undo');
    if(keyboard) el.focus({preventScroll:true});
    const r=el.getBoundingClientRect();
    if(r.top<0||r.bottom>innerHeight) el.scrollIntoView({block:'nearest'});
  }
  function restore(i) {
    picks=picks.filter(p=>p.i!==i);
    draw();
    if(picks.length) $('undo').focus({preventScroll:true});
    else $('head').focus({preventScroll:true});
  }
  function card(p) {
    const node=el($('tray'),'div','picked');
    node.dataset.i=p.i;
    const line=el(node,'div','bodyLine');
    el(line,'span',p.sign>0?'plus':'minus',(p.sign>0?'想多看':'想少看')+'　'+mark(p.i));
    button(line,'remove','放回',mark(p.i),()=>restore(p.i));
    content(node,p.i);
  }
  function numbers() {
    const table=$('numbers').querySelector('table');
    const s=active().scores;
    const cap=table.caption;
    table.replaceChildren(cap);
    const heading=el(el(table,'thead'),'tr');
    el(heading,'th','','原序');
    s.peers.forEach((_,j)=>{el(heading,'th','',mark(j)).scope='col';});
    const body=el(table,'tbody');
    [...s.goals,...s.peers].forEach((values,i)=>{
      const row=el(body,'tr');
      el(row,'th','',i<2?'目的'+title[i]:mark(i-2)).scope='row';
      values.forEach(v=>el(row,'td','',v));
    });
  }
  function draw() {
    const {topic,scores}=active();
    $('pick').hidden=!!edited;
    $('custom').hidden=!edited;
    $('write').hidden=!custom||!!edited;
    $('topic').value=String(current);
    say('number',number(current+1)+' / '+list.length);
    ['a','b'].forEach((id,k)=>{
      $(id).querySelector('span').textContent=topic.goals[k];
      pressed(id,k===chosen);
    });
    buttons.forEach(id=>pressed(id,id===order));
    const more=picks.filter(p=>p.sign>0).map(p=>p.i);
    const less=picks.filter(p=>p.sign<0).map(p=>p.i);
    const top=g=>math.indices(scores,g,more,less,'direct').slice(0,4);
    const base=top(chosen), other=top(1-chosen);
    const diff=base.filter(i=>!other.includes(i)).length;
    const scope=picks.length?'只比剩下的发言，':'';
    say('difference',!base.length?'没有剩余发言可比较。':base.length<4?'剩余不足四条，可比较排列顺序。':
      scope+(diff?'只按目的排，A 和 B 的前四条有 '+diff+' 条不同。':
      '只按目的排，两边进前四的是同一批发言。'));
    const ids=math.indices(scores,chosen,more,less,order);
    const compare=math.indices(scores,chosen,more,less,order==='adapt'&&picks.length?'direct':'index');
    for(const id of ['tray','first','rest']) $(id).replaceChildren();
    picks.slice().reverse().forEach(card);
    $('reset').disabled=$('undo').disabled=!picks.length;
    say('marked',picks.length);
    const note=order==='index'?'原序对照，切换目的不会改变原序。':
      order==='adapt'&&picks.length?'箭头对比只按目的的名次。':'箭头对比原序。';
    say('guide',(order==='index'?'':('目的 '+title[chosen]+' · '))+
      (picks.length?'还有 '+ids.length+' 条，'+picks.length+' 条作例子。':
        order==='adapt'?'尚未举例，先按目的排列。':'共 '+ids.length+' 条。')+note);
    say('tip',picks.length?'多看 '+more.length+' 条，少看 '+less.length+' 条。换目的或话题会清空例子。':
      '选一条想多看或想少看的发言，观察其余内容怎么排。换目的或话题会清空例子。');
    say('more',ids.length>4?'其余 '+(ids.length-4)+' 条':'');
    $('more').hidden=ids.length<=4;
    $('empty').hidden=!!ids.length;
    ids.forEach((i,k)=>{
      const node=el($(k<4?'first':'rest'),'article','entry');
      node.dataset.i=i;
      el(node,'div','rank',number(k+1));
      const row=el(node,'div');
      content(row,i);
      const foot=el(row,'div','ctrl');
      const where=el(foot,'div','where');
      el(where,'span','','原序 '+mark(i));
      const d=compare.indexOf(i)-k;
      if(order!=='index'&&d) {
        const badge=el(where,'span',d>0?'up':'down',(d>0?'↑ ':'↓ ')+Math.abs(d));
        badge.title=(d>0?'上升':'下降')+Math.abs(d)+' 位';
      }
      const box=el(foot,'div','tools');
      for(const sign of [1,-1]) button(box,sign>0?'plus':'minus',sign>0?'想多看':'想少看',mark(i),
        e=>arrange(i,sign,k,e.detail===0));
    });
  }
  function reset() {
    picks=[];
    order='adapt';
    draw();
  }
  function show(i,entry=null) {
    current=(i+list.length)%list.length;
    edited=entry;
    chosen=0;
    $('numbers').open=false;
    numbers();
    reset();
  }
  $('edition').textContent=custom?'本机试读':'离线试读';
  say('privacy','固定题为 18 组合成文字，使用预先计算的相似度。'+
    (custom?'自拟题用随页附带的模型在本机计算。':'这份文件没有附带模型。')+
    '页面不联网、不保存选择、不读账号，也不会改变安装版的行为。');
  for(const [i,{topic}] of list.entries()) {
    const option=el($('topic'),'option','',topic.kind+' · '+topic.title);
    option.value=i;
  }
  $('topic').onchange=()=>show(Number($('topic').value));
  $('prev').onclick=()=>show(current-1);
  $('next').onclick=()=>show(current+1);
  for(const [k,id] of ['a','b'].entries()) $(id).onclick=()=>{
    if(chosen!==k) {chosen=k;picks=[];draw();}
  };
  for(const id of buttons) $(id).onclick=()=>{order=id;draw();};
  $('undo').onclick=()=>{if(picks.length) restore(picks.at(-1).i);};
  $('reset').onclick=()=>{reset();$('head').focus({preventScroll:true});};
  $('back').onclick=()=>focus('want');
  if(custom) custom({$,list,math,say,focus,active,show,current:()=>current});
  show(0);
}
module.exports=mount;
