'use strict';
// OB-AI-033. 只打开由合成材料构建、按字节核实过的本地回放。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {launchChromium}=require('./runtime.cjs');
const {portal,files,verify}=require('../scripts/context-lab/kit.cjs');
const lab='PASS OB-AI-033';
const ready=['#form','#stage','#next','#text','#first .entry','.card','#tape button','#lines button'];
const asFile=p=>pathToFileURL(path.resolve(p)).href;
const localExample=['kit','Model.html','Order.html','Timeline.html'];
async function layout(p,privateMode){
  const expected=privateMode?12:9;
  assert.equal(await p.locator('main a').count(),expected);
  assert.equal(await p.locator('script,img,iframe').count(),0);
  assert.equal(await p.locator('#mine').count(),Number(privateMode));
  assert.equal(await p.locator('a[href$=".cmd"]').count(),0);
  await p.locator('#case1').focus();
  const shown=async id=>{
    for(const x of ['first','second','third']) assert.equal(await p.locator('#'+x).isVisible(),x===id);
  };
  await shown('first');
  await p.keyboard.press('ArrowRight');await shown('second');
  await p.keyboard.press('ArrowRight');await shown('third');
  if(privateMode)await p.locator('#mine summary').press('Enter');
  for(const width of [320,360,375,390,560,561,768,775,776,820,950,956,1080,1280,1440]){
    await p.setViewportSize({width,height:890});
    const failures=await p.evaluate(()=>{
      const out=[];
      if(document.documentElement.scrollWidth>innerWidth)out.push('document');
      for(const el of document.querySelectorAll('h1,h2,h3,p,blockquote,a,header,footer,fieldset,legend,label,small,summary,details,code')){
        if(!el.getClientRects().length||getComputedStyle(el).visibility==='hidden')continue;
        const r=el.getBoundingClientRect();
        if(r.left< -1||r.right>innerWidth+1||el.scrollWidth>el.clientWidth+2)out.push(el.tagName);
        if(el.matches('a,label,summary')&&(r.height<43||r.width<43))out.push('touch '+el.tagName);
      }
      const areas=[...document.querySelectorAll('label')].map(el=>el.getBoundingClientRect());
      if(areas[0].top!==areas[2].top)out.push('tabs');
      return out;
    });
    assert.deepEqual(failures,[],'入口溢出 '+width+' '+JSON.stringify(failures));
  }
  await p.locator('label[for="case1"]').click();await shown('first');
}
async function exercise(browser,html,privateMode=false,paths=null){
  const p=await browser.newPage({offline:true,serviceWorkers:'block',acceptDownloads:false,
    viewport:{width:1240,height:900},locale:'zh-CN'});
  const issues=[],seen=[];
  p.setDefaultTimeout(13000);
  const wanted=paths?asFile(paths.file):null;
  const targets=paths?files.map(f=>asFile(path.join(paths.dir,f))):[];
  const allowed=new Set([wanted,...targets]);
  const permit=r=>paths&&r.isNavigationRequest()&&r.frame()===p.mainFrame()&&allowed.has(r.url());
  p.on('request',r=>{if(permit(r))seen.push(r.url());else issues.push('request');});
  p.on('console',m=>{if(m.type()==='error')issues.push('console');});
  for(const evt of ['crash','pageerror','websocket','download','popup','worker','filechooser'])
    p.on(evt,()=>issues.push(evt));
  await p.route('**/*',r=>permit(r.request())?r.continue():r.abort());
  await p.routeWebSocket('**/*',s=>{issues.push('ws');return s.close();});
  try{
    if(paths){
      assert.equal(fs.readFileSync(paths.file,'utf8')===html,true,'入口文件不一致');
      await p.goto(wanted);
    }else await p.setContent(html);
    await p.locator('h1').waitFor();
    await layout(p,privateMode);
    if(paths){
      const links=await p.locator('main a').evaluateAll(els=>els.map(el=>el.href));
      assert.deepEqual(links.slice(0,2),[targets[0],targets[5]]);
      assert.deepEqual([...new Set(links.slice(0,9))].sort(),targets.slice().sort());
      if(privateMode)assert.deepEqual(links.slice(9),paths.personal);
      for(const [i,target] of targets.entries()){
        const index=links.indexOf(target);
        await p.locator('main a').nth(index).press('Enter');
        await p.waitForURL(target);
        await p.locator(ready[i]).first().waitFor();
        assert.equal(await p.locator('a,area,base,iframe,form').count(),0,'回放含非预期跳转 '+files[i]);
        const values=await p.evaluate(()=>[localStorage.length,sessionStorage.length]);
        assert.deepEqual(values,[0,0]);
        await p.goBack();
        await p.waitForURL(wanted);
        await p.locator('h1').waitFor();
      }
      for(const u of allowed)assert(seen.includes(u));
    }
    assert.deepEqual(issues,[]);
  }finally{await p.close();}
}
async function suite(browser){
  const sha='e'.repeat(40); // 人工合成源码标识，仅做内存布局检查。
  await exercise(browser,portal(sha));
  await exercise(browser,portal(sha,localExample),true);
  console.log(lab,'两种入口各 15 种宽度，纯 CSS 切换，键盘与鼠标');
}
async function distribution(browser,dir,home){
  const info=verify(dir,path.resolve(dir)+'.zip');
  const file=path.join(dir,'index.html');
  await exercise(browser,portal(info.source),false,{file,dir});
  if(home){
    const [to,...values]=home;
    const d=path.dirname(path.resolve(to));
    assert.equal(path.resolve(d,values[0]),path.resolve(dir));
    const personal=values.slice(1).reverse().map(f=>asFile(path.join(d,f)));
    for(const f of values.slice(1))assert(fs.lstatSync(path.join(d,f)).isFile());
    await exercise(browser,portal(info.source,values),true,{file:to,dir,personal});
  }
  console.log(lab,'离线导航、逐页后退、无外连、无持久存储，单页测试开始');
  for(const [i,n] of ['blind','replay','danmaku','studio','reading','prag','timeline','echo'].entries()){
    await require('./context-'+n+'.cjs').suite(browser,path.join(dir,files[i]));
  }
  console.log(lab,'八个离线文件均按原始回归套件验收',info);
}
module.exports={suite,exercise,layout,distribution};
if(require.main===module)(async()=>{
  const args=process.argv.slice(2);
  assert([0,1,6].includes(args.length),'context-kit.cjs [回放目录 [本机入口 目录名 分类页 排序页 时间线页]]');
  const b=await launchChromium({headless:true});
  try{
    if(args.length) await distribution(b,args[0],args.length===6?args.slice(1):null);
    else await suite(b);
  }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
