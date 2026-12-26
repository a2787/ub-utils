'use strict';
// OB-AI-036/038. 人工合成，仅使用隔离的本地文件和已锁定的实验记录。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {createHash}=require('node:crypto');
const {launchChromium}=require('./runtime.cjs');
const {render,collection}=require('../scripts/context-lab/timeline_replay.cjs');
const note='PASS OB-AI-036/038';
async function open(browser,file,html,fn){
  const url=file?pathToFileURL(path.resolve(file)).href:null;
  const errors=[];
  const p=await browser.newPage({offline:true,serviceWorkers:'block',acceptDownloads:false});
  p.setDefaultTimeout(12000);
  p.on('request',r=>{
    if(!(url&&r.url()===url)&&!r.url().startsWith('blob:')) errors.push('request');
  });
  p.on('console',m=>{if(m.type()==='error') errors.push('console');});
  for(const evt of ['pageerror','crash','download','filechooser','popup','websocket','worker'])
    p.on(evt,()=>errors.push(evt));
  await p.route('**/*',r=>url&&r.request().url()===url?r.continue():r.abort());
  await p.routeWebSocket('**/*',s=>{errors.push('ws');return s.close();});
  try {
    if(file) await p.goto(url,{timeout:60000});
    else await p.setContent(html);
    await p.locator('#tape button').first().waitFor();
    assert.deepEqual(await p.evaluate(()=>{
      const ids=[...document.querySelectorAll('[id]')].map(n=>n.id);
      return ids.filter((x,i)=>ids.indexOf(x)!==i);
    }),[],'控件与内嵌资源不得同名');
    await fn(p);
    assert.deepEqual(errors,[]);
    if(file) assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
  } finally {await p.close();}
}
async function fit(p,width){
  await p.setViewportSize({width,height:840});
  const overflow=await p.evaluate(()=>{
    const out=[];
    if(document.documentElement.scrollWidth>innerWidth)out.push('document');
    for(const el of document.querySelectorAll('button,h1,h2,h3,select,input,textarea,article,summary,.playerBar,#readTitle,.table,aside')){
      if(!el.getClientRects().length)continue;
      const r=el.getBoundingClientRect();
      if(r.x< -1||r.right>innerWidth+1 ||
          !el.matches('select,input,textarea,.table')&&el.scrollWidth>el.clientWidth+2)out.push(el.id||el.tagName);
    }
    return out;
  });
  assert.deepEqual(overflow,[],'溢出 '+width+': '+overflow);
}
async function fixed(p,state){
  const replace=p.locator('#replace'),reveal=p.locator('#reveal');
  assert(await replace.isHidden(),'首屏不应提示能否抽换');
  await p.locator('#rotate').click();
  assert(await replace.isHidden());
  await reveal.click();
  assert(await replace.isVisible());
  await replace.click();
  await reveal.click();
  assert(await replace.isHidden());
  assert.match(await p.locator('#change').innerText(),/还原/);
  await reveal.click();
  assert.equal(await replace.innerText(),'还原关键一幕');
  await p.locator('#uncertain').click();
  assert(await replace.isHidden()&&await p.locator('#answers').isHidden());
  assert.equal(await replace.getAttribute('aria-pressed'),'false');
  await reveal.click();
  assert(await replace.isHidden(),'泛指揭示后也不能抽换');
  await p.locator('#worked').click();
  assert(await replace.isHidden());
  const r=await p.evaluate(state=>{
    const $=id=>document.getElementById(id);
    const check=(ok,name)=>{if(!ok)throw Error(name);};
    const select=(k,v)=>{
      $(k).value=String(v);$(k).dispatchEvent(new Event('change'));
    };
    const time=['6 秒前','3 秒前','现在'];
    const clicks=()=>[...$('tape').querySelectorAll('button')];
    check(!$('editor')&&$('write').hidden&&!window.ort,'公开包不应有模型');
    check($('scene').options.length===48,'题数');
    let checks=0,observations=0;
    for(const [i,clip] of state.list.entries()){
      select('scene',i);
      check($('line').options.length===4,'条数');
      const initial=()=>clicks().map(b=>b.querySelector('b').textContent);
      const orderAtStart=initial(),hint=$('change').textContent;
      check(hint.includes('看对照')&&hint.includes('抽换'),'说明何时可试抽换');
      for(const [j,text] of clip.lines.entries()){
        select('line',j);
        check($('answers').hidden&&$('quote').textContent===text,'初始无解答');
        check($('replace').hidden&&$('change').textContent===hint,'揭示前提示一致');
        check(initial().every((s,k)=>s===orderAtStart[k]),'同组起始顺序不提示句子身份');
        const phases=j===3?[0]:[0,1];
        for(const missing of phases){
          if(missing)$('replace').click();
          check($('replace').getAttribute('aria-pressed')===String(!!missing),'抽换');
          const step=clip.views[j===3?6:2*j+missing];
          const parts=clip.scenes.slice(0,3);
          if(missing)parts[j]=clip.scenes[3];
          if(!missing){
            clicks()[0].click();
            check(clicks()[0].getAttribute('aria-pressed')==='true','可选');
            check($('replace').hidden,'试选不揭示');
            $('reveal').click();
          }
          const liked=missing?null:clicks()[0].querySelector('b').textContent;
          for(let k=0;k<3;k++){
            check($('replace').hidden===(j===3),'揭示后抽换范围');
            const visible=clicks().map(el=>el.querySelector('b').textContent);
            const pos=visible.map(s=>parts.indexOf(s));
            check(pos.slice().sort().join('')==='012','候选');
            check($('readTitle').textContent.includes(missing||j===3?'未指定':time[pos.indexOf(j)]),'指向');
            check($('why').textContent.endsWith(clip.why[j]),'依据');
            const vote=clicks().find(b=>b.getAttribute('aria-pressed')==='true');
            check(liked?vote.querySelector('b').textContent===liked:!vote,'换序保留原选项，抽换取消');
            const scores=Array.from($('scores').querySelectorAll('tbody td:nth-child(3)'),n=>Math.round(Number(n.textContent)*1e5));
            check(scores.length===3&&scores.every((v,s)=>v===step.scores[pos[s]]),'独立顺序');
            for(const m of ['2b','4b']){
              select('recording',m);
              const out=$('findings');
              const visibleSlot=t=>Number(out.querySelector('[data-method="'+t+'"]').dataset.slot);
              const options=step.readings[m];
              const order=o=>o[0]===o[1]&&o[1]===o[2]?pos.indexOf(o[0]):-1;
              check(visibleSlot('original')===order(options[0])&&visibleSlot('detail')===order(options[1]),'三遍一致');
              check(visibleSlot('recent')===2,'最近');
              const high=Math.max(...scores), winner=scores.indexOf(high);
              const valid=winner===scores.lastIndexOf(high);
              const gap=high-Math.max(...scores.filter((_,s)=>s!==winner));
              check(visibleSlot('raw')===(valid?winner:-1),'强选');
              check(visibleSlot('meaning')===(valid&&high>=56000&&gap>=6000?winner:-1),'双阈值');
              for(const id of ['original','detail','original0','detail0']){
                const ref=state.summaries[i>=24?1:0][m].table[id];
                const row=$('stats').querySelector('[data-method="'+id+'"]');
                const cells=Array.from(row.querySelectorAll('td'),c=>Number(c.textContent));
                check(cells.join('/')===[ref.right,ref.wrong,ref.skip,ref.missing,ref.unknown,ref.both].join('/'),'汇总');
              }
              ++checks;
            }
            ++observations;
            $('rotate').click();
          }
        }
        if(j!==3){
          $('replace').click();
          check(!clicks().some(b=>b.querySelector('b').textContent===clip.scenes[3]),'还原');
        }
        $('reveal').click();
        check($('answers').hidden&&$('replace').hidden&&$('change').textContent===hint&&$('why').textContent===''&&!$('findings').children.length,'收起');
      }
    }
    return {checks,observations};
  },state);
  assert.deepEqual(r,{checks:2016,observations:1008});
  await p.locator('#miss').press('Enter');
  assert.equal(await p.locator('#scene').inputValue(),'22');
  await p.locator('#noMatch').press('Space');
  await p.locator('#reveal').press('Enter');
  assert(await p.locator('#answers').isVisible());
  assert.equal(await p.locator('#noMatch').getAttribute('aria-pressed'),'true');
  for(const id of ['details','totals'])await p.locator('#'+id+' summary').press('Enter');
  for(const w of [320,365,390,650,651,768,851,1110,1280])await fit(p,w);
  await p.locator('#uncertain').click();
  assert.equal(await p.locator('#line').inputValue(),'3');
  await p.locator('#worked').click();
  assert.equal(await p.locator('#scene').inputValue(),'15');
  await p.locator('#prev').click();await p.locator('#next').click();
  assert.equal(await p.locator('#scene').inputValue(),'15');
  console.log(note,'固定回放，48 组，1008 个排列，2016 次模型对照，9 种宽度');
}
async function suite(browser,file,state=collection()){
  const html=render(state);
  if(file) assert.equal(fs.readFileSync(file,'utf8')===html,true,'回放文件和来源不一致');
  return open(browser,file,html,p=>fixed(p,state));
}
async function live(p,state){
  const click=id=>p.locator('#'+id).click();
  const write=(id,value)=>p.locator('#'+id).fill(value);
  const show=async()=>{
    await click('calculate');
    await p.waitForFunction(()=>!document.getElementById('calculate').disabled,null,{timeout:85000});
    assert(await p.locator('#personal').isVisible(),'未完成本机编码');
    await click('reveal');
  };
  const m=await p.evaluate(async state=>{
    const $=id=>document.getElementById(id),select=(key,v)=>{
      $(key).value=String(v);$(key).dispatchEvent(new Event('change'));
    };
    const check=(x,msg)=>{if(!x)throw Error(msg);};
    const until=async(id,ms=60000)=>{
      const start=Date.now();
      while($(id).disabled){
        if(Date.now()-start>ms)throw Error('计算超时');
        await new Promise(resolve=>setTimeout(resolve,15));
      }
    };
    const summary={changed:0,max:0,calls:0,individual:0,drafts:0};
    for(const [i,row] of state.list.entries()){
      for(let j=0;j<4;++j){
        select('scene',i);select('line',j);$('write').click();
        check($('utterance').value===row.lines[j],'弹幕填写');
        check(row.scenes.every((s,n)=>$(n===3?'instead':'time'+n).value===s),'场景填写');
        $('calculate').click();
        await until('calculate');
        check(!$('personal').hidden&&$('state').textContent.length<120,'本机例句推断失败');
        check($('replace').hidden&&!$('change').textContent.includes('抽换'),'自拟不提示关键一幕');
        $('reveal').click();
        check($('replace').hidden,'自拟揭示后不显示关键一幕');
        ++summary.drafts;
        for(const alternate of j===3?[false]:[false,true]){
          if(alternate)select('slot',j);
          const source=row.views[j===3?6:2*j+Number(alternate)].scores;
          const scores=Array.from($('scores').querySelectorAll('tbody td:nth-child(3)'),c=>Math.round(Number(c.textContent)*1e5));
          check(scores.length===3,'分数不可见');
          for(let k=0;k<3;k++){
            const diff=Math.abs(scores[k]-source[k]);
            summary.max=Math.max(summary.max,diff);
            summary.changed+=Number(diff>0);
            ++summary.individual;
          }
          const top=Math.max(...source),best=source.indexOf(top);
          const gap=top-Math.max(...source.filter((_,s)=>s!==best));
          const wanted=top>=56000&&gap>=6000?best:-1;
          check(Number($('findings').querySelector('[data-method=meaning]').dataset.slot)===wanted,'双阈值不一致');
          check($('totals').hidden&&$('modelLabel').hidden&&$('findings').childElementCount===4,'不得显示合成答案');
          ++summary.calls;
        }
        $('leave').click();
      }
    }
    return summary;
  },state);
  assert.equal(m.drafts,192);
  assert.equal(m.calls,336);
  assert.equal(m.individual,1008);
  assert(m.max<=2);
  console.log(note,'本机 WASM 对照固定分数，双阈值指向一致',JSON.stringify(m));
  await click('write');await click('clear');await click('calculate');
  assert.match(await p.locator('#state').textContent(),/弹幕/);
  const marker='</script><strong id="bad">示例</strong>';
  await write('utterance',marker);
  await write('time0','第一段文字');
  await write('time1','第二段文字');
  await write('time2','第三段文字');
  for(const w of [320,390,680,768,1280]) await fit(p,w);
  await show();
  assert.equal(await p.locator('#bad').count(),0);
  assert.equal(await p.locator('#quote').textContent(),marker);
  assert(await p.locator('#swapLabel').isHidden());
  assert(await p.locator('#totals').isHidden());
  await click('rotate');await click('edit');
  assert.equal(await p.locator('#utterance').inputValue(),marker);
  await write('instead','这是另一场景');
  await show();
  await p.selectOption('#slot','1');
  assert.equal(await p.locator('#tape b').nth(1).textContent(),'这是另一场景');
  await click('rotate');
  assert.equal(await p.locator('#slot').inputValue(),'0');
  await p.selectOption('#slot','-1');
  assert.equal(await p.locator('#tape b').first().textContent(),'第二段文字');
  await click('leave');
  assert(!(await p.locator('body').innerText()).includes(marker));
  await click('write');
  await p.evaluate(()=>{
    const $=id=>document.getElementById(id);
    $('calculate').click();$('clear').click();
  });
  await p.waitForFunction(()=>!document.getElementById('calculate').disabled);
  assert.equal(await p.locator('#utterance').inputValue(),'');
  assert(await p.locator('#reader').isHidden());
  await click('discard');
  await click('write');
  await p.evaluate(()=>{
    document.getElementById('calculate').click();
    window.dispatchEvent(new Event('pagehide'));
  });
  await p.waitForFunction(()=>!document.getElementById('calculate').disabled);
  assert(await p.locator('#personal').isHidden());
  assert.equal(await p.locator('#time2').inputValue(),'');
  await click('write');
  await show();
  await click('leave');
  console.log(note,'自拟隔离、替换、清空、取消、隐藏、重开和窄屏');
}
module.exports={suite,open,fixed,live};
if(require.main===module)(async()=>{
  const a=process.argv.slice(2);
  const mode=a[0]==='--local';
  if(mode){
    assert(a.length===3&&/\.html$/i.test(a[1])&&/^[a-f0-9]{64}$/.test(a[2]));
    const h=createHash('sha256');
    for await(const chunk of fs.createReadStream(a[1]))h.update(chunk);
    assert.equal(h.digest('hex'),a[2]);
  } else assert(!a.length||a.length===1&&/\.html$/i.test(a[0]));
  const state=collection();
  const b=await launchChromium({headless:true});
  try {
    if(mode)await open(b,a[1],null,p=>live(p,state));
    else await suite(b,a[0],state);
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
