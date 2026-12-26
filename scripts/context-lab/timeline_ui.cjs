'use strict';
// The reference is separate from the scores. User trials never receive a "correct" answer.
module.exports=function mount({list,summaries},ranking,alignment,local){
  const math=alignment(ranking), $=id=>document.getElementById(id);
  const showText=(id,s)=>{$(id).textContent=s;};
  const make=(tag,s,cls)=>{
    const el=document.createElement(tag);
    if(s!==undefined) el.textContent=s;
    if(cls) el.className=cls;
    return el;
  };
  const focus=id=>$(id).focus();
  const label=(s,i)=>new Option(s,String(i));
  const mark=(el,value)=>el.setAttribute('aria-pressed',String(value));
  const time=['6 秒前','3 秒前','现在'];
  const stamp=i=>i===-1?'看不出来':time[i];
  const n2=x=>String(x).padStart(2,'0');
  const axis=[0,1,2];
  const batch=i=>i>=24?1:0;
  const shift=(a,r)=>a.slice(r).concat(a.slice(0,r));
  const difference=x=>x<0?'-'+(-x*100).toFixed(1):(x*100).toFixed(1);
  const describe=q=>difference(q.delta)+' 个百分点，区间 ['+difference(q.lo)+'，'+difference(q.hi)+']';
  let current=15,which=1,offset=0,removed=-1,opinion=null,revealed=false,personal=null;
  const offsetOf=i=>i<0?-1:(i+3-offset)%3;
  const internal=i=>(i+offset)%3;
  const selected=()=>list[current];
  const utterance=()=>personal||{text:selected().lines[which],scenes:selected().scenes};
  const when=()=>personal?null:selected().views[which===3?6:2*which+Number(removed>=0)];
  const slots=()=>shift(axis,offset).map(i=>i===removed?3:i);
  const positions=()=>{
    const {text,scenes}=utterance(),visible=slots(),parts=visible.map(i=>scenes[i]);
    const values=personal?visible.map(i=>personal.scores[i]):shift(when().scores,offset);
    return {text,parts,values,...math.read(text,parts,values)};
  };
  function addTable(parent,cols,id){
    const tr=make('tr');
    if(id) tr.dataset.method=id;
    for(const [k,item] of cols.entries()){
      const td=make(k===0?'th':'td',item);
      if(k===0) td.scope='row';
      tr.append(td);
    }
    parent.append(tr);
  }
  function report(){
    const part=batch(current),name=$('recording').value,summary=summaries[part],q=summary[name];
    const stats=$('stats');
    stats.replaceChildren();
    const methods=[
      ['最近一段','recent'],['相同用字第一','literal'],['语义第一','raw'],
      ['单字双阈值','letters'],['语义双阈值','meaning'],
      ['原问法 · 一遍','original0'],['原问法 · 一致','original'],
      ['问关键细节 · 一遍','detail0'],['问关键细节 · 一致','detail'],
    ];
    for(const [label,id] of methods){
      const r=summary.reference[id]||q.table[id];
      addTable(stats,[label,r.right,r.wrong,r.skip,r.missing,r.unknown,r.both],id);
    }
    showText('statsTitle',part?'新题 24 组的结果':'旧题 24 组的结果');
    showText('scale','找对、选错和不选合计 72 条。同样的 72 条抽换依据后再看是否硬选。另有 24 条泛指。两边都对要求先找对，换掉后不再选。单遍列出原来的第一种排列。一致要求三种顺序都指向同一幕。');
    const message=part?(q.pass?'达到下一轮盲读的预设条件。':'未达到下一轮盲读的预设条件。'):'本批已用于回看之前的错误。请到新题看独立检验。';
    const cost=q.cost.detail.medianUs/1e6;
    showText('condition',message+'以“两边都对”比较，问关键细节并要求一致，相对原问法一致的变化为 '+
      describe(q.vsOriginal)+'，相对语义双阈值为 '+describe(q.vsMeaning)+'。按题组计算 95% 区间。'+
      '问关键细节时，168 题中 '+q.shifts.detail+' 题在换序后改变了选择。本机串行三遍中位用时约 '+cost.toFixed(1)+' 秒，不含启动。');
  }
  function compare(){
    const target=personal||which===3||removed>=0?-1:offsetOf(which);
    const model=$('recording').value, screen=positions();
    const {choices,values,overlaps}=screen;
    const cards=$('findings'),help=$('explanation');
    cards.replaceChildren();help.replaceChildren();
    $('totals').hidden=$('modelLabel').hidden=Boolean(personal);
    if(personal){
      showText('readTitle','只比较你写下的文字');
      showText('why','这段没有标准答案。可以换掉一幕，再看语义最像的那段是否仍说得通。');
      showText('statsTitle','');
      $('stats').replaceChildren();
      showText('scale','');showText('condition','');
    }else{
      const status=opinion===null?'':opinion===target?'　·　和你一样':'　·　与你的选择不同';
      showText('readTitle',(target===-1?'编题时未指定唯一画面':'编题时指向 '+time[target])+status);
      showText('why',(removed>=0?'关键画面已被换掉。':'')+selected().why[which]);
      report();
    }
    function card(title,method,i,explain){
      const box=make('article');
      box.dataset.method=method;
      box.dataset.slot=i;
      const titleRow=make('h3',title);
      const result=make('strong',stamp(i));
      if(!personal&&i!==target) box.className=i<0?'pass':'mismatch';
      if(i===-1) result.className='no';
      box.append(titleRow,result,make('p',explain));
      cards.append(box);
    }
    if(!personal){
      const [old,detail]=when().readings[model];
      for(const [title,method,row] of [['问关键细节','detail',detail],['原问法','original',old]]){
        const same=new Set(row).size===1;
        const matched=same?offsetOf(row[0]):-1;
        card(title,method,matched,!same?'三次换序的选择不同，暂停定位。':matched===-1?'三遍都没找到唯一画面。':'三遍都选到这一幕。');
        const trace=shift(row,offset).map(v=>stamp(offsetOf(v))).join(' ／ ');
        help.append(make('p',title+'　'+trace));
      }
      help.prepend(make('p','按当前排列、左移一格、再左移一格，分别问同一件事。下面都已还原为当前时间，用来核对换序后是否改选。模型没有收到时间或参考读法。'));
      help.append(make('p','原问法要找到唯一对象或行为。新问法还要求解释提醒、笑点或比喻中的关键细节。只展示当时的选项，没有推断过程或作者动机。'));
    }
    const reason=screen.a.i<0?'第一名并列。':screen.a.top<math.pins.meaning[0]?'第一名低于下限。':
      screen.a.gap<math.pins.meaning[1]?'前两名太接近。':'最高分和分差均达到门槛。';
    card('语义双阈值','meaning',choices.meaning,reason);
    card('最相似的一幕','raw',choices.raw,'按语义取第一名，平分不选。');
    card('相同用字最多','literal',choices.literal,'按共同单字占比，平分不选。');
    card('只看时间','recent',2,'无论文字内容，都选最新一幕。');
    const matrix=$('scores').querySelector('tbody');
    matrix.replaceChildren();
    for(const [i,t] of time.entries()) addTable(matrix,[t,(overlaps[i]/100000).toFixed(5),(values[i]/100000).toFixed(5)]);
  }
  function vote(){
    for(const el of $('tape').children) mark(el,opinion===Number(el.dataset.slot));
    mark($('noMatch'),opinion===-1);
    showText('vote',opinion===null?'可以先猜，也可以直接看。':'你选了「'+stamp(opinion)+'」');
    if(revealed) compare();
  }
  function pick(v){
    opinion=opinion===v?null:v;
    vote();
  }
  function updateReplacement(){
    $('replace').hidden=!revealed||!!personal||which===3;
    mark($('replace'),removed>=0);
    showText('replace',removed>=0?'还原关键一幕':'换掉关键一幕');
    let hint=removed>=0?'已替换一幕，其他两幕没变。':'换序时，时间变了，画面不变。';
    if(!personal&&!revealed) hint=removed>=0?'已替换一幕。点「看对照」可还原。':'点「看对照」后，有关键画面的句子可以试着抽换一幕。';
    showText('change',hint);
  }
  function reveal(on){
    revealed=on;
    updateReplacement();
    $('reveal').setAttribute('aria-expanded',String(on));
    $('answers').hidden=!on;
    showText('reveal',on?'收起对照 ↑':'看对照 ↓');
    if(on) compare();
    else {
      for(const id of ['why','readTitle','findings','explanation','stats','scale','condition']) $(id).replaceChildren();
      $('scores').querySelector('tbody').replaceChildren();
      $('totals').open=$('details').open=false;
    }
  }
  function draw(keep=false){
    const {text,parts}=positions(),privateMode=!!personal;
    $('navigation').hidden=$('sentences').hidden=privateMode;
    $('write').hidden=!local||privateMode;
    $('personal').hidden=!privateMode;
    $('swapLabel').hidden=!privateMode||personal.scenes.length!==4;
    $('slot').value=String(offsetOf(removed));
    showText('sceneInfo',privateMode?'自拟弹幕　/　只看三段文字':
      (batch(current)?'新题':'旧题')+'　'+n2(current%24+1)+' / 24　·　'+selected().title);
    const tape=$('tape');
    tape.replaceChildren();
    for(const [i,part] of parts.entries()){
      const button=make('button');
      button.dataset.slot=i;
      button.append(make('span',time[i]),make('b',part));
      button.onclick=()=>pick(i);
      tape.append(button);
    }
    showText('quote',text);
    if(keep) updateReplacement();
    else reveal(false);
    vote();
  }
  function switchLine(k){
    which=k;
    removed=-1;opinion=null;
    // Keep the starting order independent of the line's reference.
    offset=(current*5+2)%3;
    $('line').value=String(which);
    draw();
  }
  function choose(i,k=-1){
    personal=null;
    current=(list.length+i)%list.length;
    $('scene').value=String(current);
    // Changing message order must not disclose its corresponding frame.
    const options=selected().lines.map((s,i)=>label(s,i)).sort((a,b)=>a.text<b.text?-1:a.text>b.text?1:0);
    $('line').replaceChildren(...options);
    switchLine(k<0?Number(options[0].value):k);
  }
  function reset(){
    choose(current,which);
  }
  function replace(i){
    removed=i;
    opinion=null;
    draw(revealed);
  }
  $('prev').onclick=()=>choose(current-1);
  $('next').onclick=()=>choose(current+1);
  $('line').onchange=()=>switchLine(Number($('line').value));
  $('scene').onchange=()=>choose(Number($('scene').value));
  $('noMatch').onclick=()=>pick(-1);
  $('recording').onchange=()=>{if(revealed)compare();};
  $('replace').onclick=()=>{if(!$('replace').hidden) replace(removed>=0?-1:which);};
  $('slot').onchange=()=>{
    const i=Number($('slot').value);
    replace(i<0?-1:internal(i));
  };
  $('rotate').onclick=()=>{
    offset=(offset+1)%3;
    if(opinion!==null&&opinion!==-1) opinion=(opinion+2)%3;
    draw(revealed);
  };
  $('reveal').onclick=()=>reveal(!revealed);
  $('miss').onclick=()=>choose(22,1);
  $('worked').onclick=()=>choose(15,1);
  $('uncertain').onclick=()=>choose(current,3);
  for(const [i,row] of list.entries()){
    $('scene').append(label((batch(i)?'新题 ':'旧题 ')+n2(i%24+1)+'　'+row.title,i));
  }
  choose(current,which);
  if(local){
    showText('edition','回放与本机试写');
    showText('scope','自拟文字只在这页进行 BGE 计算，不会上传和保存。语言模型选项只来自合成题录制。试选不会影响任何名单。');
    local({$,math,reset,current:utterance,focus,show:input=>{
      personal=input;
      offset=0;removed=-1;opinion=null;
      draw();
    }});
  }
};
