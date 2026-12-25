'use strict';
const {launchChromium}=require('./runtime.cjs');
const assert=require('node:assert/strict'), {pathToFileURL}=require('node:url'),path=require('node:path'),fs=require('node:fs');
const model=require('../scripts/context-lab/vector.cjs').verify();
const names={block:'建议复核',allow:'倾向保留',defer:'暂缓判断'};
(async()=>{
 // 只读测试者按本仓库 portable.cjs 生成并明确指定摘要的本地副本。
 const [file,sha,mode]=process.argv.slice(2);
 assert(file && /\.html$/i.test(file) && !/^(https?:|file:|\\\\|\/\/)/i.test(file) &&
   /^[a-f0-9]{64}$/.test(sha) && (mode===undefined||mode==='--all') && process.argv.length<=5,
   '用法  node test/context-local-page.cjs <生成的页面.html> <文件的 SHA-256 小写> [--all]');
 assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex'),sha);
 const browser=await launchChromium({headless:true,args:['--disable-background-networking','--disable-gpu']});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:975},deviceScaleFactor:1,serviceWorkers:'block'});
  const errors=[],requests=[];
  page.on('pageerror',e=>{errors.push(e.message.slice(0,120));console.log('pageerror',e.message.slice(0,160));}).on('console',e=>{if(e.type()==='error'){errors.push(e.text().slice(0,150));console.log(e.text().slice(0,160));}});
  await page.route(/^https?:/,r=>{requests.push(r.request().resourceType());return r.abort()});
  await page.routeWebSocket('**/*',r=>{requests.push('ws');return r.close();});
  await page.goto(pathToFileURL(path.resolve(file)).href,{timeout:60000});
  const overflow=async()=>page.evaluate(()=>document.documentElement.scrollWidth>window.innerWidth);
  await page.waitForFunction(()=>document.getElementById('text')?.value.length>0,null,{timeout:4500});
  const run=async(quiet=false)=>{
    await page.locator('#run').click();
    await page.waitForFunction(()=>!document.getElementById('run').disabled,null,{timeout:60000});
    const status=await page.locator('#status').innerText();
    if(!status.includes('本机完成'))throw Error(status);
    assert(await page.locator('#result').isVisible());
    if(!quiet)console.log(status);
    return page.locator('#out tr').evaluateAll(list=>list.map(tr=>[...tr.querySelectorAll('td')].map(t=>t.innerText)));
  };
  const expected=(id,a,b)=>['fusion','text','background','joint'].map(head=>[a,b].map(v=>names[model.results.get(id+'-'+v)[head]]));
  let first=await run();
  assert.deepEqual(first,expected('f02','a','d'));
  await page.locator('#swap').click();
  assert(!await page.locator('#result').isVisible());
  assert.deepEqual(await run(),first.map(r=>r.slice().reverse()));
  for (const [i,id,a,b] of [[1,'f10','b','c'],[2,'f27','b','c'],[3,'f18','b','d']]) {
    await page.locator('#samples button').nth(i).click();
    assert.deepEqual(await run(),expected(id,a,b));
    assert.equal(await page.locator('#parentA').isVisible(),i===1);
    assert(!await overflow());
  }
  await page.locator('#samples button').nth(1).click();
  await page.locator('#text').fill('好一句话。<img src=x> [MASK] ABC');
  await page.locator('#workA').fill('开会');
  await page.locator('#parentA').fill('你觉得刚才的提案怎么样？');
  await page.locator('#workB').fill('开会');
  await page.locator('#parentB').fill('你觉得刚才的提案怎么样？');
  const other=await run();
  assert(other.every(([a,b])=>a===b));assert.equal(await page.locator('img').count(),0);
  await page.locator('#samples button').nth(2).click();
  await run();
  for (const width of [1024,768,390,320]) {
    await page.setViewportSize({width,height:882});
    assert(!await overflow(),'overflow at '+width);
  }
  if(mode==='--all') {
    // 只比较界面展示的离散结果，不断言两种计算后端浮点逐位相同。
    const cross=require('../scripts/context-lab/cross.cjs').verify();
    const pairs=[];
    for (const g of model.groups) {
      for(const i of [0,2]) {
        const frames=g.variants.slice(i,i+2);
        pairs.push({id:g.id+'-'+i,text:g.text,kind:g.kind,frames,
          wanted:expected(g.id,frames[0].id,frames[1].id)});
      }
    }
    for(const g of cross.groups) {
      for(const [i,text] of g.texts.entries()){
        const wanted=['fusion',null,null,'joint'].map(key=>key&&[0,1].map(j=>names[cross.results.get(g.id+'-'+j+i)[key]]));
        pairs.push({id:g.id+'-'+i,text,kind:g.kind,frames:g.frames,wanted});
      }
    }
    assert.equal(pairs.length,156);
    for (const [i,{id,text,kind,frames,wanted}] of pairs.entries()) {
      await page.evaluate(({text,kind,frames})=>{
        const fill=(id,value)=>{
          const el=document.getElementById(id);
          el.value=value;
          el.dispatchEvent(new Event('input',{bubbles:true}));
        };
        fill('kind',kind);
        fill('text',text);
        for(const [j,key] of ['A','B'].entries()){
          fill('work'+key,frames[j].work);
          fill('parent'+key,frames[j].parent||'');
        }
      },{text,kind,frames});
      const now=await run(true);
      for (const [index,actions] of wanted.entries()) if(actions)
        assert.deepEqual(now[index],actions,id+' #'+index);
      if ((i+1)%26===0)console.log('本机与封存输出一致 '+(i+1)*2+'/312');
    }
  }
  // 在计算排队期间清空，不允许旧结果填回界面。
  await page.locator('#samples button').first().click();
  await page.evaluate(()=>{document.getElementById('run').click();document.getElementById('clear').click();});
  await page.waitForFunction(()=>!document.getElementById('run').disabled);
  assert(!await page.locator('#result').isVisible());
  await page.locator('#clear').click();
  assert.equal(await page.locator('#workA').inputValue(),'');
  assert.equal(await page.locator('#out tr').count(),0);
  await page.locator('#run').click();
  assert.match(await page.locator('#status').innerText(),/先写一句/);
  assert.equal(await page.evaluate(()=>[localStorage.length,sessionStorage.length].join()),'0,0');
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log('offline, no storage, no external requests, no overflow');
  await page.evaluate(()=>window.dispatchEvent(new Event('pagehide')));
  assert.equal(await page.locator('#text').inputValue(),'');
  await page.close();
 } finally {await browser.close();}
})().catch(e=>{console.error(e.message.slice(0,480));process.exitCode=1});
