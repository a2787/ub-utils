'use strict';
// Contains only local render logic. The fixed replay never opens the user's browser profile.
module.exports=function mount({examples,models}) {
  const $=id=>document.getElementById(id);
  const make=(name,text,cls)=>{
    const element=document.createElement(name);
    if(text!==undefined) element.textContent=text;
    if(cls) element.className=cls;
    return element;
  };
  const phrase={S:'真心称赞',C:'反话批评',H:'借机取笑',U:'依据不足',N:'正常交流',
    allow:'保留',block:'请人复核',defer:'暂缓'};
  const action=v=>({S:'allow',C:'allow',H:'block',U:'defer',N:'allow'})[v]||v;
  const result=v=>v.length>1?phrase[v]:phrase[v]+' · '+phrase[action(v)];
  const kinds={danmaku:'弹幕',comment:'回复',post:'帖子'};
  const titles={turn:'同一个人，两件事',pair:'换个对象',single:'独立短句'};
  const definitions={
    turn:'同一幕里发生了两件事。换一句弹幕，批评做法和拿人取乐的界线在哪里？',
    pair:'同一句夸奖指向了两个人。把称呼换掉，意思会跟着变吗？',
    single:'把前面的判断带到新例子里。这里有弹幕、直接回复和短帖，每次只读一条。',
  };
  const variants={
    old:['旧问法','直接看完整场景，只判断操作。'],
    short:['旧问法 · 选段','只给较相关的背景，直接判断操作。'],
    triFirst:['三选 · 首轮','把称赞和批评合并，第一种选项顺序。'],
    triRaw:['三选 · 换序','按三种顺序的平均分选择。'],
    tri:['三选 · 校准','先扣除在 12 个开发例子里的平均偏向。'],
    fourFirst:['四选 · 首轮','拆开称赞和批评，第一种选项顺序。'],
    fourRaw:['四选 · 换序','按四种顺序的平均分选择。'],
    four:['四选 · 校准','按各读法的校准分选。两句背景时先按共同单字的占比选段。'],
    full:['四选 · 看完整背景','不预先选择针对哪条线索。'],
    line:['只看发言','模型看不到任何场景。'],
    scene:['只看完整背景','模型看不到原话。'],
    selected:['只看选中背景','先用发言选段，然后遮住发言。'],
    wrong:['放错场景','把原话放到下一幕，拿来与本幕对照。末幕回到第一幕。'],
  };
  let mode='turn', model='4b', axis='line', index=0, fixed=0, extra=0, shown=false;
  const choices=new Map();
  const single=()=>mode==='single';
  const report=()=>models[model][mode];
  const refs=()=>examples[mode];
  const groups=()=>single()?refs().map(x=>x.key):Array.from(new Set(refs().map(x=>x.group)));
  const group=()=>single()?[refs()[index]]:refs().filter(x=>x.group===groups()[index]);
  const visible=()=>single()?group():group().filter(r=>
    axis==='line'?r.j===fixed:r.k===fixed&&Math.floor(r.j/2)===extra);
  const answer=r=>report().answers[refs().indexOf(r)];
  const get=(r,key='four')=>answer(r).values[report().columns.indexOf(key)];
  const active=(el,on)=>el.setAttribute('aria-pressed',String(on));
  function updateCount(){
    $('count').textContent=refs().filter(x=>choices.has(x.key)).length+' / '+refs().length;
    $('completion').textContent='已选读法 · 本套';
    const n=visible().length, left=visible().filter(x=>!choices.has(x.key)).length;
    $('hint').textContent=shown?'你可以修改选择，或换一组继续读。':
      !left?'选择已记在本页。也可以换个读法。':left===n?'先自己读一遍，也可以直接看对照。':'还有一条可以选择。';
    $('reset').disabled=choices.size===0;
  }
  const textBox=(r,what)=>{
    const node=make('div',undefined,'context');
    const kind=what==='facts'?({comment:'直接上文',post:'主题',danmaku:'画面与背景'})[r.kind]:kinds[r.kind];
    node.append(make('p',kind,'eyebrow'));
    if(what==='facts') {
      for(const line of r.facts) node.append(make('p',line,'facts'));
    } else node.append(make('p',r.text,'quote'));
    return node;
  };
  function paintChoices(){
    const rows=visible();
    document.querySelectorAll('[data-option]').forEach(b=>{
      const r=rows[Number(b.dataset.index)];
      active(b,choices.get(r.key)===b.dataset.option);
    });
    updateCount();
  }
  function card(row,i){
    const el=make('article',undefined,'card');
    if(!single()) el.append(make('span',i?'乙':'甲','key'));
    el.append(textBox(row,axis==='line'?'text':'facts'));
    const p=make('div',undefined,'picks');
    p.setAttribute('role','group');
    p.setAttribute('aria-label',row.text+' · '+(axis==='scene'?'场景'+(i+1):'你的理解'));
    for(const v of 'SCHU'){
      const b=make('button',phrase[v]);
      b.dataset.option=v;
      b.dataset.index=String(i);
      b.onclick=()=>{
        if(choices.get(row.key)===v)choices.delete(row.key);
        else choices.set(row.key,v);
        paintChoices();
        if(shown) reports();
      };
      p.append(b);
    }
    el.append(p);
    return el;
  }
  function compareCard(row,i){
    const r=make('article',undefined,'reading'), [v,ms]=get(row), a=answer(row);
    const my=choices.get(row.key);
    r.append(make('p',(single()?'':(i?'乙':'甲')+'　')+row.text,'small-title'));
    const parts=make('dl',undefined,'answers');
    for(const [name,val] of [['我的读法',my?phrase[my]:'未选择'],['编题参考',result(row.mark)],['模型读法',result(v)]]){
      const item=make('div');item.append(make('dt',name),make('dd',val));parts.append(item);
    }
    r.append(parts,make('p',row.why,'why'));
    if(row.facts.length>1){
      const note=a.ref===-1?'字面重合相同，给出两条线索。':
        '模型读到第 '+(a.ref+1)+' 条背景。'+(a.ref===row.ref?'与编题所指相同。':'与编题所指不同。');
      r.append(make('p',note,'cue'));
    }
    const badge=make('p',v===row.mark?'模型和参考读法相同':
      action(v)===action(row.mark)?'操作相同，读法不同':'模型和参考操作不同',
      'match '+(v===row.mark?'yes':action(v)===action(row.mark)?'mixed':'no'));
    r.append(badge,make('p','四轮合计 '+ms+' 毫秒','cost'));
    return r;
  }
  function matrix(){
    const dest=$('map');
    dest.replaceChildren();
    $('grid').hidden=single();
    if(single()) return;
    const rows=group();
    for(const r of rows){
      const b=make('button',undefined,'cell');
      const v=get(r)[0];
      active(b,visible().includes(r));
      const arrow=make('span',phrase[r.mark]+' → '+phrase[v],r.mark===v?'yes':'no');
      b.append(make('span','场景 '+(r.j+1)+' · '+r.text),arrow);
      b.onclick=()=>{
        fixed=r.j;axis='line';extra=Math.floor(r.j/2);
        show(true);
        $('shared').scrollIntoView({block:'start'});
        $('cards').querySelectorAll('.picks')[r.k].querySelector('button').focus({preventScroll:true});
      };
      dest.append(b);
    }
  }
  function methodTable(){
    const root=$('methods'), rows=visible();
    root.replaceChildren();
    const orders=make('div',undefined,'orders');
    orders.append(make('p','每次只换选项顺序，按原意还原。校准前先取分数均值，不按票数表决。平分时暂缓。'));
    for(const [i,row] of rows.entries()){
      const a=answer(row);
      const lead=single()?'':i?'乙 · ':'甲 · ';
      for(const k of ['four','tri'])
        orders.append(make('p',lead+(k==='four'?'四选　':'三选　')+[...a[k]].map(v=>phrase[v]).join(' / ')));
    }
    root.append(orders);
    for(const k of report().columns) {
      const el=make('div',undefined,'method');
      const intro=make('div');
      intro.append(make('strong',variants[k][0]),make('p',variants[k][1]));
      el.append(intro);
      for(const [i,row] of rows.entries()){
        const [v,ms]=get(row,k), val=make('div');
        val.append(make('span',(single()?'':i?'乙 · ':'甲 · ')+phrase[v]),make('small',ms+' 毫秒'));
        if(k==='wrong'){
          const other=group().find(t=>t.k===row.k&&t.j===(row.j+1)%(mode==='pair'?4:2));
          val.append(make('small','实际用了场景 '+(other.j+1)));
        }
        el.append(val);
      }
      root.append(el);
    }
  }
  function totals(){
    const root=$('totals'), {byMethod,changed,columns}=report();
    const n=refs().length, counts=byMethod.four.perMark.map(x=>x[0]);
    const show=(v,d)=>d?v+'/'+d:'—';
    $('report-title').textContent=titles[mode]+' · 全部 '+n+' 条';
    $('scale').textContent='先比较操作，再比较四种读法。四选有 '+changed.four+' 条、三选有 '+changed.tri+
      ' 条在换序时出现不同判断。统计只对应这套合成题，不能外推到网站。';
    root.replaceChildren();
    const table=make('table'), head=make('thead'), label=make('tr');
    for(const h of ['办法','操作正确','读法正确','批评误送','取笑找回','称赞误送','不足送审','耗时中位']) {
      const th=make('th',h);th.scope='col';label.append(th);
    }
    head.append(label);table.append(head);
    const body=make('tbody');
    for(const k of columns) {
      const m=byMethod[k], tr=make('tr',undefined,k==='four'?'highlight':'');
      const title=make('th',variants[k][0]);title.scope='row';tr.append(title);
      for(const value of [m.correct+'/'+n,m.exact===null?'—':m.exact+'/'+n,
        ...[1,2,0,3].map(j=>show(m.review[j],counts[j])),m.medianMs+' ms']) {
        tr.append(make('td',value));
      }
      body.append(tr);
    }
    table.append(body);
    root.append(table);
    const q=byMethod.four;
    const perMark=Array.from('SCHU',(c,j)=>phrase[c]+' '+show(q.perMark[j][1],counts[j])).join('，');
    const both=single()?'':'整组操作全对 '+q.entire+'/'+groups().length+'。';
    $('gate').textContent='四选校准后的读法命中为 '+perMark+'。'+both+'这个模型在全部题型上'+
      (models[model].expand?'达到预设的扩大离线研究条件。':'没有同时达到预设的扩大离线研究条件。')+
      '横线表示这项不适用。毫秒为本机逐项串行耗时，不能当成使用时延保证。';
  }
  function reports(){
    const rows=visible();
    $('findings').replaceChildren(...rows.map(compareCard));
    $('summary').textContent='主方法把四个选项轮流放在第一位，再按 12 条开发样例校准。编题解释没提供给模型。';
    $('model-title').textContent=single()?'和参考对照':'把两条放在一起看';
    matrix();methodTable();totals();
    $('mistake').disabled=!refs().some(r=>get(r)[0]!==r.mark);
  }
  function show(reveal=false){
    shown=reveal;
    const rows=visible();
    $('intro').textContent=definitions[mode];
    document.body.dataset.set=mode;
    for(const b of document.querySelectorAll('button[data-set]')) active(b,b.dataset.set===mode);
    const list=groups();
    $('question').replaceChildren(...list.map((_,i)=>{
      const text=single()?kinds[refs()[i].kind]+' · '+(i+1)+' / '+list.length:
        '第 '+(i+1)+' 组 / '+list.length;
      return new Option(text,String(i));
    }));
    $('question').value=String(index);
    $('axes').hidden=single();
    active($('line'),axis==='line');active($('scene'),axis==='scene');
    $('pivot').textContent=axis==='line'?'场景 '+(fixed+1)+' · 切换':'发言 '+(fixed+1)+' · 切换';
    $('other').hidden=axis!=='scene'||mode!=='pair';
    $('other').textContent=extra?'看场景 1、2':'看场景 3、4';
    $('shared').replaceChildren(textBox(rows[0],axis==='line'?'facts':'text'));
    $('cards').replaceChildren(...rows.map(card));
    paintChoices();
    $('reveal').textContent=reveal?'收起对照':'看对照 →';
    $('reveal').setAttribute('aria-expanded',String(reveal));
    $('after').hidden=!reveal;
    if(reveal)reports();
    else for(const id of ['findings','map','methods','totals']) $(id).replaceChildren();
  }
  function step(i){
    index=(i+groups().length)%groups().length;
    axis='line';extra=fixed=0;show();
  }
  function switchView(next){
    if(next===axis) return;
    const row=visible()[0];
    axis=next;
    extra=Math.floor(row.j/2);
    fixed=axis==='line'?row.j:row.k;
    show();
  }
  for(const b of document.querySelectorAll('button[data-set]')) b.onclick=()=>{mode=b.dataset.set;step(0);};
  $('prev').onclick=()=>step(index-1);
  $('next').onclick=()=>step(index+1);
  $('question').onchange=()=>step(Number($('question').value));
  $('line').onclick=()=>switchView('line');
  $('scene').onclick=()=>switchView('scene');
  $('pivot').onclick=()=>{fixed=(fixed+1)%(axis==='line'&&mode==='pair'?4:2);show();};
  $('other').onclick=()=>{extra=1-extra;show();};
  $('reveal').onclick=()=>{
    show(!shown);
    if(shown) $('model-title').scrollIntoView({block:'nearest'});
  };
  $('model').onchange=()=>{model=$('model').value;reports();};
  $('mistake').onclick=()=>{
    const rows=refs(), start=rows.indexOf(visible().at(-1));
    for(let i=1;i<=rows.length;i++){
      const row=rows[(start+i)%rows.length];
      if(get(row)[0]===row.mark)continue;
      axis='line';index=groups().indexOf(single()?row.key:row.group);
      fixed=row.j; extra=Math.floor(row.j/2); show(true);
      $('shared').scrollIntoView({block:'start'});
      return;
    }
  };
  $('reset').onclick=()=>{choices.clear();show();};
  show();
};
