'use strict';
// 人工合成，对照组件测试使用伪造分值。不得用于实际构建。
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {createHash}=require('node:crypto');
const {parseDraft,local}=require('./timeline_local.cjs');
const {project,render}=require('./timeline_replay.cjs');
const math=require('./timeline_math.cjs')(require('./reading_math.cjs'));
const {manifest}=require('./timeline_data.cjs');
const {expected:model}=require('./target_links.cjs');
const {deck}=require('./scene_method.cjs');
function artificial(){
  const sets={};
  for(const id of ['prior','fresh']) sets[id]=Array.from({length:24},(_,i)=>({
    title:'人工合成题 '+id+' / '+i,
    lines:['漂浮吧松果','哪来的雪','该收摊了吧','好难说啊'].map(t=>t+id+i),
    scenes:['第一幕，只有松果。','第二幕，突然开始下雪。','第三幕，摊主准备推车。','第四幕，下起很大的雨。'],
    why:['第一条解释','第二条解释','第三条解释','暂时解释不清']
  }));
  const choices=deck(sets),results={};
  for(const key of ['2b','4b']){
    const list=choices.map(({id},i)=>[id,{scores:Array.from({length:4},(_,k)=>k===(i+(key==='2b'?1:0))%4?-1:-8),us:2+i}]);
    results[key]=new Map(list);
  }
  const fixed={};
  for(const [name,batch] of Object.entries(sets)){
    fixed[name]=[{version:1,model},...manifest(batch).map(({id},i)=>({id,score:(i%29)/30,us:800}))]
      .map(s=>JSON.stringify(s)).join('\n')+'\n';
  }
  return {sets,results,fixed};
}
test('自拟三段和替换都单独验证。不把纯标点、空白、不可见控制或重复画面发去计算',()=>{
  const s=['唱词','摊子','蝴蝶'],v=parseDraft(' 还好啊 ',s,' 流水 ');
  assert.deepEqual(v,{text:'还好啊',scenes:[...s,'流水']});
  assert.equal(parseDraft('反问',s,'   ').scenes.length,3);
  for(const x of ['','  ','。','\u200d好','问'.repeat(81)]) assert.throws(()=>parseDraft(x,s,''));
  for(const z of [[],[...s,s[2]],[s[0],s[1],'唱词。'],[s[1],'……','!'],['长'.repeat(96),...s.slice(1)]])
    assert.throws(()=>parseDraft('提问',z,''));
  for(const o of [s[0],'。','问'.repeat(96)]) assert.throws(()=>parseDraft('提问',s,o));
});
test('合成表只投影顺序和可见文字。公用页没有本机模型、脚本泄露、可执行文字或外连',()=>{
  const {sets,results,fixed}=artificial();
  const state=project(sets,results,fixed);
  assert.equal(state.list.length,48);
  assert.equal(state.summaries.length,2);
  for(const row of state.list){
    assert.equal(row.views.length,7);
    for(const view of row.views){
      assert.equal(view.scores.length,3);
      for(const name of ['4b','2b']) assert.deepEqual(view.readings[name].map(v=>v.length),[3,3]);
    }
  }
  state.list[0].title='</script><script>throw 1</script>';
  const html=render(state);
  // packModel needs the same DOM plus three octet stream elements.
  const ids=Array.from(html.split('<script>')[0].matchAll(/\bid="([^"]+)"/g),m=>m[1]);
  assert(ids.includes('tape'));
  assert.equal(new Set([...ids,'model','glue','wasm']).size,ids.length+3,'与本机权重或运行时同名');
  for(const tag of ['script','style']){
    const found=Array.from(html.matchAll(new RegExp('<'+tag+'>([^]*?)</'+tag+'>','g')));
    assert.equal(found.length,1);
    const h=createHash('sha256').update(found[0][1]).digest('base64');
    assert(html.includes("'sha256-"+h+"'"));
  }
  assert(!/ort\.|wasm|<textarea|<script>throw 1|https?:|localStorage|sessionStorage|fetch\(|\.innerHTML/i.test(html));
  assert(html.includes("connect-src 'none'"));
  assert(html.includes("default-src 'none'"));
  results['2b'].clear();
  assert.throws(()=>project(sets,results,fixed));
});
function fake(){
  const events={},nodes={},calls=[],shown=[];
  const $=id=>nodes[id]||={textContent:'',hidden:false,value:''};
  const edit=require('node:vm').runInNewContext('('+local+')',{addEventListener:(k,v)=>{events[k]=v;}});
  let closed=0;
  const live=edit({
    encode:(rows,current,notify)=>new Promise((resolve,reject)=>{
      notify(1,rows.length);
      calls.push({rows,current,finish:()=>resolve(rows.map((s,k)=>Array.from({length:512},(_,i)=>Number(i===k)))),reject});
    }),
    async release(){++closed;}
  },parseDraft);
  live({$,math,current:()=>({text:'人工合成内容',scenes:['青色','红色','黄色','白色']}),
    show:row=>shown.push(row),reset:()=>{shown.length=0;},focus:()=>{}});
  const click=k=>$(k).onclick();
  const set=(k,s)=>{$(k).value=s;$(k).oninput();};
  return {events,$,calls,shown,click,set,closed:()=>closed};
}
test('自拟页只收当次模型结果，清空、改写、返回和关闭均使旧计算失效',async()=>{
  for(const cmd of ['finish','reject','change','clear','discard','close']){
    const {events,$,shown,calls,click,set,closed}=fake();
    click('write');
    assert.equal($('time2').value,'黄色');
    const done=click('calculate');
    assert.equal(calls.length,1);
    await click('calculate');
    assert.equal(calls.length,1);
    assert.equal(calls[0].rows.length,5);
    assert.equal($('calculate').disabled,true);
    if(cmd==='change') set('time1','新的');
    if(cmd==='clear'||cmd==='discard') click(cmd);
    if(cmd==='close') events.pagehide();
    if(!['finish','reject'].includes(cmd))assert(!calls[0].current());
    if(cmd==='reject') calls[0].reject(Error('私人输入不可见')); else calls[0].finish();
    await done;
    assert.equal($('calculate').disabled,false);
    assert.equal(shown.length,Number(cmd==='finish'));
    assert(!$('state').textContent.includes('私人输入'));
    if(cmd==='finish'){
      assert.deepEqual(Array.from(shown[0].scores),[0,0,0,0]);
      assert.equal($('editor').hidden,true);
      assert.equal($('reader').hidden,false);
    }
    assert.equal(closed(),Number(cmd==='close'));
    if(!['reject','change'].includes(cmd)) for(const k of ['utterance','time0','time1','time2','instead'])assert.equal($(k).value,'');
  }
});

test('新旧两批独立封存。逐次将位置转回原文，只有三次都选定才算有据',()=>{
  const {list,summaries}=require('./timeline_replay.cjs').collection();
  const pinned=[
    ["2b","prior","original",28,3,11,3,25,107],
    ["2b","prior","detail",0,0,0,0,0,66],
    ["2b","fresh","original",16,5,15,0,13,117],
    ["2b","fresh","detail",0,0,0,0,0,67],
    ["4b","prior","original",48,5,26,0,35,86],
    ["4b","prior","detail",42,1,9,0,39,113],
    ["4b","fresh","original",34,7,21,1,28,100],
    ["4b","fresh","detail",26,1,12,0,21,125],
  ];
  const totals=[];
  for(const id of ['2b','4b']){
    const r=require('./scene_score.cjs').replay(id);
    assert.equal(r.total.count,2016);
    for(const [j,part] of ['prior','fresh'].entries()){
      const t=summaries[j][id];
      assert.deepEqual(t.table,r[part].table);
      assert.equal(t.pass,r[part].pass);
      assert.equal(t.table.original.right+t.table.original.skip+t.table.original.wrong,72);
      for(const [order,method] of ['original','detail'].entries()){
        const recorded=t.table[method];
        let right=0,wrong=0,missing=0,unknown=0,both=0,changed=0;
        for(const {views} of list.slice(j*24,j*24+24)){
          assert.equal(views.length,7);
          const got=views.map(({readings})=>{
            const a=readings[id][order];
            if(a.every(k=>k===a[0])) return a[0];
            ++changed;return -1;
          });
          for(let i=0;i<3;i++){
            const choice=got[2*i],other=got[2*i+1];
            if(choice===i){++right;if(other===-1)++both;}
            else if(choice!==-1)++wrong;
            if(other!==-1)++missing;
          }
          if(got[6]!==-1)++unknown;
        }
        assert.deepEqual([right,wrong,missing,unknown,both,changed],
          [recorded.right,recorded.wrong,recorded.missing,recorded.unknown,recorded.both,t.shifts[method]]);
        totals.push([id,part,method,right,wrong,missing,unknown,both,changed]);
      }
    }
    assert.equal(r.advance,r.fresh.pass);
  }
  assert.deepEqual(totals,pinned);
});
