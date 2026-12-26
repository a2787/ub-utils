'use strict';
// OB-AI-039. 人工合成。原始注解按编题顺序写，页面编号按文本摘要排。
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {order}=require('./echo_data.cjs');
const {read}=require('./dm_cases.cjs');
const {project,render}=require('./echo_replay.cjs');
const {createHash}=require('node:crypto');
const screen=()=>({ids:[],pairs:[]});
function example(){
  const fake=()=>({full:screen(),reverse:screen(),missing:Array.from({length:3},screen)});
  const list=read('echo.zh.jsonl').trim().split('\n').map(s=>({...order(JSON.parse(s)),views:fake()}));
  const summary=Array.from({length:6},()=>({joint:0,hit:0,wrong:0,empty:0,private:'not-for-replay'}));
  return {list,stats:{summary}};
}
test('注解使用页面实际编号，反序与拿走两句不改变编号',()=>{
  const x=example(),{clips}=project(x);
  let positions=0,finals=0;
  for(const [j,row] of x.list.entries()){
    const clip=clips[j];
    assert.deepEqual(clip.roles,row.roles);
    assert.deepEqual(clip.lines,row.lines);
    assert.equal(clip.title,row.title);
    assert(!/前面?三[句条]|末句/.test(clip.why));
    if(/前面?三[句条]/.test(row.why)){
      const numbers=row.roles.flatMap((role,k)=>role==='core'||role==='echo'?[k+1]:[]);
      assert(clip.why.includes(numbers.join('、')+' 号'));
      ++positions;
    }
    if(row.why.includes('末句')){
      assert(clip.why.includes((row.roles.indexOf('other')+1)+' 号'));
      ++finals;
    }
  }
  assert.deepEqual([positions,finals],[34,19]);
});
test('投影不含原始分数、计时和其他字段，单一内联脚本与样式有可核对的摘要',()=>{
  const v=example();
  v.list[0].lines[0]='</script><script>\u2028\u2029';
  v.list[0].hidden='not-for-replay';
  v.list[0].views.full.pairs.push({a:0,b:4,forward:'not-for-replay',mutual:'not-for-replay'});
  const state=project(v);
  const html=render(state);
  assert(!/not-for-replay|<\/script><script>|\r|\u2028|\u2029|https?:|\.innerHTML|localStorage|sessionStorage|fetch\(/i.test(html));
  assert(html.includes("connect-src 'none'"));
  for(const tag of ['style','script']){
    const parts=Array.from(html.matchAll(new RegExp('<'+tag+'>([^]*?)</'+tag+'>','gi')));
    assert.equal(parts.length,1);
    const digest=createHash('sha256').update(parts[0][1]).digest('base64');
    assert(html.includes("'sha256-"+digest+"'"));
  }
});

test('实录先核对每个方向，再核实成组与少了两句后出现的异议误并',()=>{
  const {list,stats}=require('./echo_score.cjs').replay();
  const {clips,summary}=project({list,stats});
  const expected=[
    ["exact",0,0,0,0,0,0,0,0,0,0,0,0,0,0],
    ["char",22,97,65,0,4,25,16,0,7,2,39,0,0,0],
    ["cos",66,209,98,0,9,24,13,7,1,3,54,0,0,0],
    ["forward",35,45,41,88,6,6,3,1,1,1,35,26,0,0],
    ["mutual",24,23,21,0,8,9,5,0,4,0,19,0,0,0],
    ["witness",22,21,20,0,9,7,5,0,2,0,18,0,0,0],
  ];
  const counts=[];
  for(const [i,name] of stats.methods.entries()){
    const a=stats.direct[i],b=stats.summary[i];
    counts.push([name,a.hit,a.wrong,a.empty,a.flip,b.hit,b.wrong,b.oppose,b.more,b.other,b.different,b.empty,b.flip,b.full,b.joint]);
    const full=clips.flatMap(x=>x.views.full.pairs);
    const absent=clips.flatMap(x=>x.views.missing);
    assert.equal(full.length,540);
    assert.equal(absent.length,108);
    assert.equal(full.filter(p=>p.ref).length,108);
    assert.equal(full.filter(p=>p.links[i]&&p.ref).length,a.hit);
    assert.equal(full.filter(p=>p.links[i]&&!p.ref).length,a.wrong);
    const hit=full.filter(p=>p.grouped[i]&&p.ref).length;
    const wrong=full.filter(p=>p.grouped[i]&&!p.ref).length;
    const empty=absent.filter(x=>x.pairs.some(p=>p.grouped[i])).length;
    const joint=clips.filter(({views:v})=>v.full.pairs.every(p=>p.grouped[i]===p.ref)&&
      v.missing.every(m=>m.pairs.every(p=>!p.grouped[i]))).length;
    assert.deepEqual(summary[i],{hit,wrong,empty,joint});
  }
  assert.deepEqual(counts,expected);
  assert.deepEqual(stats.changes,{lost:1,gained:2,prevented:2,introduced:0,vetoRight:2,vetoWrong:2});
  assert.equal(stats.top.mutual.hit,19);
  assert.equal(stats.pass,false);
});
