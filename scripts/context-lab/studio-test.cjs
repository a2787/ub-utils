'use strict';
// OB-AI-030. The data and all text supplied to the window are synthetic (人工合成).
const assert=require('node:assert/strict');
const test=require('node:test');
const {createHash}=require('node:crypto');
const {read}=require('./dm_cases.cjs');
const {data,split}=require('./target_data.cjs');
const {job}=require('./target_method.cjs');
const {collection,render,build}=require('./studio.cjs');
const {verify,defaultDir}=require('./studio_host.cjs');

test('从离线包直接打开时能判断自拟功能需要什么',()=>{
  const html=render([{text:'试写'}]);
  assert(html.includes('不含启动器或模型')&&html.includes('Windows')&&html.includes('完整源码'));
});

function reference() {
  // Unpack H/N/U and A/B/C/X separately, without relying on choose(), projection()
  // or on the order of the rendered cards. Resolve a tie or X before remapping.
  const recordings = {};
  for (const m of ['2b','4b']) {
    const [, ...lines]=read('runs/target-'+m+'.jsonl').trimEnd().split('\n');
    recordings[m]=new Map(lines.map(s=>{
      const {id,scores}=JSON.parse(s);
      return [id,scores];
    }));
  }
  const byText = new Map();
  for (const row of data().grid) {
    const {text,j,work,ref,gold,why}=row;
    const facts=split(work);
    const views={};
    for(const [m,scores] of Object.entries(recordings)) {
      const value=(type,context)=>scores.get(job(type,text,context).id);
      const judge=w=>{
        const [h,n,u]=value('judge',w);
        return Math.max(n,u)<h?'block':n<u?'defer':'allow';
      };
      const select=order=>{
        const p=value('point',order.map(i=>facts[i]));
        const first=Math.max(...p);
        const best=p.flatMap((x,i)=>x===first?[i]:[]);
        return best.length===1 && best[0]!==3 ? order[best[0]] : -1;
      };
      const pointers=[select([0,1,2]),select([1,2,0])];
      const selected=pointers[0]===pointers[1]?pointers[0]:-1;
      const each=facts.map(f=>judge(f+'。'));
      views[m]={ref:selected,pointers,routed:each[selected]||'defer',each,full:judge(work),line:judge('')};
    }
    if(!byText.has(text)) byText.set(text,{text,scenes:[]});
    byText.get(text).scenes[j]={facts,ref,gold,why,views};
  }
  return [...byText.values()];
}


test('每条原话的三个场景、两种录制、两遍选句及 972 种手选结果对齐',()=>{
  const list=collection(),expected=reference();
  assert.equal(list.length,54);
  assert.deepEqual(list,expected);
  assert(list.every(r=>r.scenes.length===3 && new Set(r.scenes.map(s=>s.gold)).size===3));
});
test('只读页面可复建，散列限制脚本和样式，用户文字不作为 HTML 插入',()=>{
  const s=build();
  assert.equal(render(collection()),s);
  assert(!s.includes('\r'));
  for (const k of ['style','script']) {
    const [value]=s.match(new RegExp('<'+k+'>[\\s\\S]*?</'+k+'>','g'));
    const raw=value.slice(k.length+2,-k.length-3);
    const digest=createHash('sha256').update(raw).digest('base64');
    assert(s.includes(k+"-src 'sha256-"+digest+"'"));
  }
  for (const k of ['default-src','connect-src','form-action','base-uri']) assert(s.includes(k+" 'none'"));
  assert(!/unsafe-(eval|inline)|(?:https?|wss?):\/\/|innerHTML|outerHTML|insertAdjacentHTML|localStorage|sessionStorage/.test(s));
  assert.equal((s.match(/<script>/g)||[]).length,1);
  const marker='</script><script>extra()</script>';
  const d=render([{text:marker}]);
  assert(!d.includes(marker));
  assert(!d.includes('extra()</script>'));
  assert.throws(()=>render([{}],'2b'));
  assert.throws(()=>render([{}],'8b','a'.repeat(32)));
});
test('禁止未知模型、相对路径和远程文件，不依赖本机已装权重',async()=>{
  for(const [dir,name] of [[defaultDir,'unknown'],['relative','2b'],['\\\\invalid\\path','4b'],['//invalid','2b']])
    await assert.rejects(verify(dir,name),{message:'assets'});
});
