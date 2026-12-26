'use strict';
// OB-AI-030. Only synthetic material (人工合成). No existing browser profile or remote text.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {launchChromium}=require('./runtime.cjs');
const {collection,attach,render}=require('../scripts/context-lab/studio.cjs');
const {local,defaultDir,flavors}=require('../scripts/context-lab/studio_host.cjs');
const note='PASS OB-AI-030';
function observe(page, localFile=null) {
  const issues=[];
  page.setDefaultTimeout(10000);
  page.on('console', msg=>{if(msg.type()==='error') issues.push('console');});
  for (const event of ['pageerror','websocket','download','popup','crash','filechooser','worker'])
    page.on(event,()=>issues.push(event));
  page.on('request', r=>{if(!localFile || r.url()!==localFile) issues.push('request');});
  return ()=>assert.deepEqual(issues,[]);
}
async function fit(p,width) {
  await p.setViewportSize({width,height:854});
  const ok=await p.evaluate(()=>{
    const root=document.documentElement;
    return root.scrollWidth<=innerWidth && [...document.querySelectorAll(
      'main button,select,.fact,.card,#text,.reference,.verdict,textarea,input,.trace,footer'
    )].filter(b=>b.getClientRects().length).every(b=>{
      const r=b.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth+1 && (b.matches('select,input,textarea')||b.scrollWidth<=b.clientWidth+2);
    });
  });
  assert(ok,'布局溢出 '+width);
}
async function examine(browser,list,file) {
  const url=file?pathToFileURL(path.resolve(file)).href:null;
  const html=render(list);
  if(file) assert(fs.readFileSync(file,'utf8')===html,'回放不匹配');
  const p=await browser.newPage({offline:true,serviceWorkers:'block',acceptDownloads:false});
  const clean=observe(p,url);
  await p.route('**/*',r=>url && r.request().url()===url?r.continue():r.abort());
  try {
    if(file) await p.goto(url); else await p.setContent(html);
    await p.locator('#text').waitFor();
    const counts=await p.evaluate(rows=>{
      const $=id=>document.getElementById(id);
      const hit=id=>$(id).click();
      const text=id=>$(id).textContent;
      const check=(cond,key)=>{if(!cond) throw Error('显示不符 '+key);};
      const read=(root,selector)=>root.querySelector(selector+' [data-decision]').dataset.decision;
      const num=i=>i<0?'未定位':'第 '+(i+1)+' 句';
      check(!window.__obCompare && !window.__obCancel && $('modes').hidden && $('editor').hidden,'离线模式');
      check(!document.querySelector('a,iframe,form,object,img,link,audio,video,script[src]'),'离线资源');
      hit('prev');
      check(text('text')===rows.at(-1).text,'循环到末句');
      hit('next');
      let sides=0, tries=0;
      for(const [i,row] of rows.entries()) {
        check(text('text')===row.text && $('simple').hidden && $('gold').hidden,'隐藏判断 '+i);
        check(!document.querySelector('article button,.reference,.selected,.verdict'),'先独立读');
        hit('reveal');
        hit('gold');
        for(const [k,model] of [['two','2b'],['four','4b']]) {
          hit(k);
          for(const [id,ab] of [['ab',[0,1]],['bc',[1,2]],['ac',[0,2]]]) {
            hit(id);
            const cards=[...document.querySelectorAll('article')];
            check(cards.length===2,'两卡');
            for(const [side,j] of ab.entries()) {
              const scene=row.scenes[j], v=scene.views[model], card=cards[side];
              const label=s=>card.querySelector(s).textContent;
              check(card.dataset.scene==='ABC'[j] && text('source').includes(model.toUpperCase()),'场景与模型');
              check(!card.querySelector('.experiment:not([hidden])'),'清除试选');
              check(read(document,'#simple')===v.line,'单句');
              check(read(card,'.full')===v.full && read(card,'.routed')===v.routed,'判断');
              check(label('.trace').includes('原序选 '+num(v.pointers[0])+'　/　换序选 '+num(v.pointers[1])),'顺序');
              check(read(card,'.reference')===scene.gold && label('.reason')===scene.why && label('.why').includes(num(scene.ref)),'编题依据');
              const facts=[...card.querySelectorAll('button.fact')];
              check(facts.length===3,'三句话');
              facts.forEach((btn,n)=>{
                check(btn.querySelector('.phrase').textContent===scene.facts[n]+'。','原始文字');
                check(btn.classList.contains('selected')===(v.ref===n),'模型所选');
                btn.click();
                check(read(card,'.experiment')===v.each[n] && btn.getAttribute('aria-pressed')==='true','改选');
                check(read(card,'.routed')===v.routed && read(card,'.reference')===scene.gold,'试选不改变模型和参考');
                tries++;
              });
              card.querySelector('button.return').click();
              check(card.querySelector('.experiment').hidden && !card.querySelector('[aria-pressed="true"]'),'撤回');
              sides++;
            }
          }
        }
        hit('next');
      }
      return {sides,tries};
    },list);
    assert.deepEqual(counts,{sides:648,tries:1944});
    await p.selectOption('#case','17');
    await p.locator('#reveal').click();
    await p.locator('#gold').click();
    await p.locator('article .fact').first().press('Enter');
    assert(await p.locator('.experiment').first().isVisible());
    await p.locator('#help summary').click();
    for (const w of [320,390,710,711,768,940,1280]) await fit(p,w);
    await p.locator('#reveal').click();
    assert.equal(await p.locator('.reference,.experiment,.verdict').count(),0);
    clean();
    console.log(note, '54 句 × 3 种配对 × 2 个模型，648 侧判断和 1944 次手选，7 种宽度');
  } finally {await p.close();}
}
async function within(promise,ms=10000) {
  let timer;
  try {
    await Promise.race([promise,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('未观察到取消')),ms);
    })]);
  } finally {clearTimeout(timer);}
}
function gate() {
  let resolve;
  const wait=new Promise(r=>{resolve=r;});
  return {wait,resolve};
}
async function editor(browser, list) {
  let count=0, task;
  const execute=async (items, signal, notify)=>{
    ++count;
    if(count===2) throw Error('仅供合成测试，不能显示');
    if(count===1) {
      assert.equal(items[0].work,'工匠演示。修好的木鸟。');
      assert.equal(items[1].work,'乐团排练。');
      await notify(0,2);
      await notify(2,2);
      return [
        {pointers:[0,1],ref:-1,routed:'defer',line:'allow',full:'block',each:['allow','defer']},
        {pointers:[-1],ref:-1,routed:'defer',line:'allow',full:'allow',each:['allow']},
      ];
    }
    const release=gate(),cancelled=gate();
    task={release,cancelled};
    signal.addEventListener('abort',()=>cancelled.resolve(),{once:true});
    await notify(1,3);
    await release.wait;
    await notify(3,3);
    return list[0].scenes.slice(0,2).map(s=>s.views['2b']);
  };
  let clean;
  const app=await attach(browser,list,'2b',execute,{viewport:{width:1100,height:840},beforeLoad:p=>{clean=observe(p);}});
  const p=app.page;
  const click=id=>p.locator('#'+id).click();
  const fill=(id,s)=>p.locator('#'+id).fill(s);
  const value=id=>p.locator('#'+id).inputValue();
  const until=s=>p.waitForFunction(s=>document.getElementById('status').textContent.includes(s),s);
  const ready=()=>p.waitForFunction(()=>!document.getElementById('run').disabled);
  const start=async()=>{
    await click('run');
    await until('1 / 3');
    assert(await p.locator('#run').isDisabled());
  };
  try {
    assert.equal(p.url(),'about:blank');
    assert.deepEqual(await p.evaluate(()=>window.__obCompare('invalid',1,{})),{error:'closed'});
    assert.equal(await p.evaluate(()=>window.__obCancel('invalid',1)),false);
    await click('four');
    await click('bc');
    await click('edit');
    assert.equal(await value('utterance'),list[0].text);
    assert.equal(await value('first'),list[0].scenes[1].facts.join('\n'));
    assert((await p.locator('#privacy').textContent()).includes('2B'));
    assert.match(await p.locator('#origin').textContent(),/本机 2B.*4B 录制/);
    assert.match(await p.locator('#fromA').textContent(),/原场景 B/);
    assert.match(await p.locator('#fromB').textContent(),/原场景 C/);
    await click('swap');
    assert.match(await p.locator('#fromA').textContent(),/原场景 C/);
    assert.match(await p.locator('#fromB').textContent(),/原场景 B/);
    await fill('second','已修改背景');
    assert.doesNotMatch(await p.locator('#fromB').textContent(),/原场景/);
    await click('clear');
    await click('run');
    await until('每个场景');
    assert.equal(count,0);
    const marker='试句</script><em>仅文字</em>';
    await fill('utterance',marker);
    await fill('first','乐团排练。');
    await fill('second','工匠演示\n修好的木鸟。');
    await click('swap');
    assert.equal(count,0);
    await click('run');
    await until('已完成');
    assert.equal(count,1);
    assert.equal(await p.locator('#text').textContent(),marker);
    assert.equal(await p.locator('em,.reference,.picked').count(),0);
    const notes=await p.locator('.trace').allTextContents();
    assert(notes[0].includes('两次不一致') && notes[1].includes('找不到唯一对应'));
    await p.locator('button.fact').first().click();
    assert.equal(await p.locator('.experiment .verdict').first().textContent(),'保留');
    for (const w of [320,390,768,1024]) await fit(p,w);
    await fill('utterance','另一句台词');
    assert.equal(await p.locator('#text').textContent(),'');
    assert.equal(await p.locator('article').count(),0);
    await click('run');
    await until('未能完成');
    assert(!(await p.locator('body').textContent()).includes('仅供合成测试'));
    await fill('utterance','看\u200b不见的文字');
    await click('run');
    await until('请使用可见文字');
    assert.equal(count,2);
    await fill('utterance','木鸟会飞');
    for(const which of ['cancel','input','swap','replay','clear']) {
      await start();
      if(which==='input') await fill('second','飞得很高。');
      else await click(which);
      await within(task.cancelled.wait);
      assert(await p.locator('#run').isDisabled());
      if(which==='replay') {
        for(const name of ['utterance','first','second']) assert.equal(await value(name),'');
        await click('edit');
      }
      task.release.resolve();
      await ready();
      assert.equal(await p.locator('article').count(),0);
      assert(await p.locator('#result').isHidden());
    }
    for(const name of ['utterance','first','second']) assert.equal(await value(name),'');
    await click('replay');
    await click('edit');
    await start();
    await p.close();
    await within(task.cancelled.wait);
    task.release.resolve();
    assert.equal(await app.done,true);
    assert.equal(count,8);
    clean();
    console.log(note,'隔离窗口、切换、换序、无指向、改选、错误、清空、5 种中止、关闭与迟到响应');
  } finally {
    task?.release.resolve();
    await app.close();
  }
}
async function comparison(browser,list) {
  // Synthetic perturbations of an actual recorded row, including matching text
  // with different facts. Do not compare a 4B replay to a local 2B inference.
  const rows=list[0].scenes, recorded=rows.slice(0,2).map(s=>s.views['2b']);
  let simulated=recorded;
  let clean;
  const app=await attach(browser,list,'2b',async()=>simulated,{beforeLoad:p=>{clean=observe(p);}});
  const p=app.page;
  const click=id=>p.locator('#'+id).click();
  const read=async()=>{
    await click('run');
    await p.waitForFunction(()=>document.getElementById('status').textContent.includes('已完成'));
    return p.locator('#finding').textContent();
  };
  try {
    await click('four');
    await click('edit');
    assert.match(await read(),/与 2B 录制逐项相同/);
    const other=v=>v==='allow'?'defer':'allow';
    simulated=recorded.map(v=>({...v,line:other(v.line)}));
    const flipped=await read();
    assert.match(flipped,/与 2B 录制不同的项目：只读弹幕。/);
    await click('swap');
    simulated=structuredClone(recorded).reverse();
    assert.match(await read(),/逐项相同/);
    simulated[0].full=other(simulated[0].full);
    simulated[1].pointers[1]=-1;
    simulated[1].ref=-1;
    simulated[1].routed=other(simulated[1].routed);
    simulated[1].each[0]=other(simulated[1].each[0]);
    const changed=await read();
    for (const part of ['试写 1 完整背景','试写 2 定位','试写 2 定位后','试写 2 第 1 句'])
      assert(changed.includes(part));
    await fit(p,320);
    await p.locator('#first').fill('背景已有变化');
    assert.doesNotMatch(await read(),/与 2B 录制/);
    await p.locator('#first').fill(rows[1].facts.join('。'));
    await p.locator('#utterance').fill('弹幕已有变化');
    assert.doesNotMatch(await read(),/与 2B 录制/);
    clean();
    console.log(note,'同版录制逐项对照、顺序互换、改变输入即取消对照');
  } finally {await app.close();}
}
async function suite(browser,file) {
  const list=collection();
  await examine(browser,list,file);
  await editor(browser,list);
  await comparison(browser,list);
}
// Strictly opt in. Each run starts its own real, CPU-only model on synthetic inputs.
// Completion is checked in the page. Stop during the next run by closing that page.
async function live(browser,flavor) {
  assert(Object.hasOwn(flavors,flavor));
  const list=collection();
  let count=0,cancelled=0,finished=0,answer,clean;
  const runs=[];
  function verified() {
    assert.equal(runs.length,count);
    return released(runs.at(-1));
  }
  const execute=async (items,signal,notify)=>{
    ++count;
    signal.addEventListener('abort',()=>{++cancelled;},{once:true});
    try {
      answer=await local(items,signal,notify,{dir:defaultDir,flavor,observe:(pid,port)=>runs.push({pid,port})});
      return answer;
    } finally {++finished;}
  };
  const app=await attach(browser,list,flavor,execute,{viewport:{width:1100,height:900},beforeLoad:p=>{clean=observe(p);}});
  const p=app.page;
  const waitFor=async s=>{
    await p.waitForFunction(s=>{
      const status=document.getElementById('status');
      return status.textContent.includes(s)||status.classList.contains('error');
    },s,{timeout:180000});
    assert.equal(await p.locator('#status.error').count(),0,'本机模型未完成');
  };
  try {
    await p.locator('#edit').click();
    assert.equal(count,0);
    await p.locator('#run').click();
    await waitFor('已完成');
    assert.deepEqual([count,finished,cancelled],[1,1,0]);
    await verified();
    assert.equal(answer.length,2);
    const ui=await p.locator('article').evaluateAll(cards=>cards.map(c=>{
      const verdict=k=>c.querySelector(k+' .verdict').dataset.decision;
      const buttons=[...c.querySelectorAll('button.fact')];
      const ref=buttons.findIndex(b=>b.classList.contains('selected'));
      const each=buttons.map(b=>{b.click();return verdict('.experiment');});
      return {ref,each,full:verdict('.full'),routed:verdict('.routed')};
    }));
    assert.deepEqual(ui,answer.map(({ref,each,full,routed})=>({ref,each,full,routed})));
    assert.equal(await p.locator('#simple .verdict').getAttribute('data-decision'),answer[0].line);
    const expected=list[0].scenes.slice(0,2).map(s=>s.views[flavor]);
    // Reordering the calls can affect a cached prefix. Keep differences visible.
    const agreements=answer.filter((a,i)=>JSON.stringify(a)===JSON.stringify(expected[i])).length;
    const report=await p.locator('#finding').textContent();
    assert(report.includes(agreements===2?'逐项相同':'不同的项目'));
    assert.equal(report.includes('只读弹幕'),answer[0].line!==expected[0].line);
    console.log(note,flavor,'首次推理与界面逐项一致，和固定录制完全相同的场景',agreements,'/ 2');
    await p.locator('#run').click();
    await waitFor('本机对照中');
    await p.locator('#cancel').click();
    await waitFor('已停止');
    assert.deepEqual([count,finished,cancelled],[2,2,1]);
    await verified();
    await p.locator('#run').click();
    await waitFor('本机对照中');
    await p.close();
    assert.equal(await app.done,true);
    assert.deepEqual([count,finished,cancelled],[3,3,2]);
    await verified();
    clean();
    console.log(note,flavor,'正常结束、推理中取消和关闭三次释放完毕');
  } finally {await app.close();}
}

async function released({pid,port}) {
  assert(Number.isInteger(pid) && pid>0 && Number.isInteger(port) && port>0);
  // Observe a stable release. The abrupt-parent tests retry this whole
  // observation, while ordinary close and cancellation must succeed immediately.
  for(let i=0;i<3;i++) {
    if(i) await require('node:timers/promises').setTimeout(125);
    assert.throws(()=>process.kill(pid,0),{code:'ESRCH'});
    await new Promise((resolve,reject)=>{
      const s=require('node:net').createServer();
      s.once('error',reject);
      s.listen({host:'127.0.0.1',port,exclusive:true},()=>s.close(resolve));
    });
  }
}
module.exports={suite,examine,editor,live,released,observe,gate,within,fit};
if(require.main===module) (async()=>{
  const args=process.argv.slice(2);
  assert(args.length===0 || args.length===1 && /\.html$/i.test(args[0]) ||
    args.length===2 && args[0]==='--local' && Object.hasOwn(flavors,args[1]));
  const browser=await launchChromium({headless:true});
  try {
    if(args[0]==='--local') await live(browser,args[1]);
    else await suite(browser,args[0]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
