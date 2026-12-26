'use strict';
// OB-AI-039. 人工合成。仅检查本地回放，断开网络，不保存选择。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {launchChromium}=require('./runtime.cjs');
const {observe}=require('./context-studio.cjs');
const {render,project}=require('../scripts/context-lab/echo_replay.cjs');
const {replay}=require('../scripts/context-lab/echo_score.cjs');
async function suite(browser,file,state=project(replay())){
  const url=file?pathToFileURL(path.resolve(file)).href:null;
  const html=render(state);
  if(file) assert.equal(fs.readFileSync(file,'utf8')===html,true,'与回放来源不一致');
  const p=await browser.newPage({offline:true,serviceWorkers:'block',acceptDownloads:false});
  const checked=observe(p,url),sockets=[];
  await p.route('**/*',r=>url&&r.request().url()===url?r.continue():r.abort());
  await p.routeWebSocket('**/*',ws=>{sockets.push('socket');return ws.close();});
  try {
    if(url) await p.goto(url); else await p.setContent(html);
    await p.locator('#lines button').first().waitFor();
    assert.equal(await p.locator('#method').inputValue(),'5');
    assert.equal(await p.locator('a,form,input,iframe,img,textarea').count(),0);
    const outcomes=await p.evaluate(({clips,summary})=>{
      const $=id=>document.getElementById(id),text=id=>$(id).textContent;
      const choose=(id,i)=>{$(id).value=String(i);$(id).dispatchEvent(new Event('change'));};
      const check=(value,reason)=>{if(!value)throw Error(reason);};
      const label={yes:'能推出',no:'有矛盾',maybe:'中立，推不出'};
      let views=0,pairs=0,checks=0;
      summary.forEach(({joint,hit,wrong,empty},i)=>{
        const t=$('scores').children[i].textContent;
        for(const value of ['联合通过 '+joint+' / 36','找对复述 '+hit+' / 108','误并 '+wrong+' / 432','无复述却误并 '+empty+' / 108'])
          check(t.includes(value),'汇总');
      });
      for(const [i,clip] of clips.entries()){
        choose('case',i);
        check(!$('answer').open&&!$('help').open&&!text('reference')&&$('clear').disabled,'换题清空');
        check(text('title')===clip.title&&text('scene')===clip.scene,'题面');
        const {full,reverse,missing}=clip.views;
        $('answer').open=true;
        check(text('why')===clip.why&&!/前面?三[句条]|末句/.test(text('why')),'说明编号');
        for(const [j,line] of clip.lines.entries()){
          const t=$('roles').children[j].textContent;
          check(t.startsWith((j+1)+' 号')&&t.endsWith(line),'答案与页面顺序一致');
        }
        for(const [k,screen] of [full,reverse,...missing].entries()){
          choose('view',k);
          const {ids, pairs:items}=screen;
          check([...$('lines').children].map(el=>el.id).join(',')===ids.map(j=>'line'+j).join(','),'顺序');
          for(const [j,line] of clip.lines.entries()){
            if(ids.includes(j))check($('line'+j).lastChild.textContent===line,'原句');
            else check(text('aside').includes(line),'移出句仍可查看');
          }
          ++views;
          for(const pair of items){
            $('clear').click();
            $('line'+pair.b).click();
            $('line'+pair.a).click();
            const heading=(pair.a+1)+' 号 和 '+(pair.b+1)+' 号';
            check(text('reference')===heading+(pair.ref?'，参考为同义。':'，参考应分开。'),'参考');
            const detail=text('result');
            for(const value of [(pair.char/1e5).toFixed(5),(pair.cos/1e5).toFixed(5),clip.lines[pair.a],clip.lines[pair.b],
              (pair.a+1)+' 号 → '+(pair.b+1)+' 号　'+label[pair.ab],
              (pair.b+1)+' 号 → '+(pair.a+1)+' 号　'+label[pair.ba]])
              check(detail.includes(value),'解释缺失');
            const ref=pair.veto.map(j=>j+1).join('、');
            check(pair.veto.length?detail.includes('再看 '+ref+' 号'):!detail.includes('再看 '),'参考第三句');
            for(const [m,value] of pair.grouped.entries()){
              const end=value?'同组':'分开';
              check($('methods').children[m].textContent.endsWith(end),'六路并列');
              ++checks;
            }
            ++pairs;
          }
          for(let m=0;m<6;m++){
            choose('method',m);
            const end=items.at(-1).grouped[m]?'同组':'分开';
            check($('result').firstChild.textContent.endsWith(end),'切换方法');
            const wrong=items.filter(v=>v.ref!==v.grouped[m]);
            check($('errors').querySelectorAll('button').length===wrong.length,'错例数量');
            check($('scores').children[m].classList.contains('active'),'统计标识');
            const all=items.some(p=>p.grouped[m]);
            check(text('groups').includes('没有两句同组')===!all,'同组提示');
          }
          const diffs=items.filter(v=>new Set(v.grouped).size>1);
          check($('different').disabled===!diffs.length,'只允许有效分歧');
        }
      }
      return {views,pairs,checks};
    },state);
    assert.deepEqual(outcomes,{views:180,pairs:1728,checks:10368});
    await p.locator('#next').press('Enter');
    assert.equal(await p.locator('#case').inputValue(),'0');
    await p.locator('#prev').press('Space');
    assert.equal(await p.locator('#case').inputValue(),'35');
    for(const i of [2,3,4])await p.locator('#line'+i).press('Enter');
    const pressed=()=>p.locator('#lines [aria-pressed=true]').evaluateAll(arr=>arr.map(x=>x.id));
    assert.deepEqual(await pressed(),['line3','line4']);
    await p.locator('#line3').press('Enter');
    assert.deepEqual(await pressed(),['line4']);
    await p.locator('#clear').press('Enter');
    assert.deepEqual(await pressed(),[]);
    await p.locator('#method').selectOption('0');
    await p.locator('#answer summary').press('Space');
    await p.locator('#errors button').first().press('Enter');
    assert.equal((await pressed()).length,2);
    assert(await p.locator('#result').evaluate(el=>el===document.activeElement));
    await p.locator('#help summary').press('Enter');
    for(const width of [320,360,390,400,401,560,561,768,860,861,955,1180,1440]){
      await p.setViewportSize({width,height:880});
      const bad=await p.evaluate(()=>{
        const out=[];
        if(document.documentElement.scrollWidth>innerWidth)out.push('root');
        for(const x of document.querySelectorAll('h1,h2,h3,p,label,button,select,summary,article,#methods span,section')){
          const r=x.getBoundingClientRect();
          if(!r.width)continue;
          if(r.left< -1||r.right>innerWidth+1||x.scrollWidth>x.clientWidth+2||
             (x.matches('button,summary,select')&&r.height<43))out.push(x.id||x.tagName);
        }
        return out;
      });
      assert.deepEqual(bad,[],'溢出 '+width+' '+bad);
    }
    await p.locator('#view').selectOption('2');
    assert.equal(await p.locator('#aside p').count(),2);
    await p.locator('#reset').press('Enter');
    assert.equal(await p.locator('#view').inputValue(),'0');
    if(file) assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
    assert.deepEqual(sockets,[]);
    checked();
  }finally{await p.close();}
  console.log('PASS OB-AI-039 36 组，180 种视图，1728 个句对视图，10368 次分组核对，13 种宽度');
}
module.exports={suite};
if(require.main===module)(async()=>{
  const a=process.argv.slice(2);
  assert(!a.length||a.length===1&&/\.html$/i.test(a[0]));
  const browser=await launchChromium({headless:true});
  try{await suite(browser,a[0]);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
