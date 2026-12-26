'use strict';
// OB-AI-031. 人工合成。No page data, user preferences or external services.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const {launchChromium}=require('./runtime.cjs');
const {render,records}=require('../scripts/context-lab/reading.cjs');
const {collection}=require('../scripts/context-lab/reading_data.cjs');
const {validate,indices}=require('../scripts/context-lab/reading_math.cjs')();
const note='PASS OB-AI-031';
function verifyFile(file,digest) {
  assert(/\.html$/i.test(file)&&/^[a-f0-9]{64}$/.test(digest));
  const hash=require('node:crypto').createHash('sha256');
  return (async()=>{
    for await(const c of fs.createReadStream(file)) hash.update(c);
    assert.equal(hash.digest('hex'),digest);
  })();
}
async function open(browser,file,html,fn) {
  const url=file?pathToFileURL(path.resolve(file)).href:null;
  const p=await browser.newPage({offline:true,acceptDownloads:false,serviceWorkers:'block'});
  const issues=[];
  p.setDefaultTimeout(9000);
  p.on('request',r=>{
    if(!(url && r.url()===url) && !r.url().startsWith('blob:')) issues.push('request');
  });
  p.on('console',m=>{if(m.type()==='error') issues.push('console');});
  for(const evt of ['pageerror','crash','websocket','download','filechooser','popup','worker'])
    p.on(evt,()=>issues.push(evt));
  await p.route('**/*',r=>url && r.request().url()===url?r.continue():r.abort());
  await p.routeWebSocket('**/*',ws=>{issues.push('ws');return ws.close();});
  try {
    if(url) await p.goto(url,{timeout:60000});
    else await p.setContent(html);
    await p.locator('#first .entry').first().waitFor();
    await fn(p);
    if(file) assert.deepEqual(await p.evaluate(()=>[localStorage.length,sessionStorage.length]),[0,0]);
    assert.deepEqual(issues,[]);
  } finally {await p.close();}
}
async function fit(p,width) {
  await p.setViewportSize({width,height:844});
  assert(await p.evaluate(()=>{
    const q='h1,h2,h3,.entry,.body,.bodyLine,.ctrl,.nav,.parent,.picked,#order,button,select,textarea,input';
    const visible=[...document.querySelectorAll(q)].filter(el=>el.getClientRects().length);
    return document.documentElement.scrollWidth<=innerWidth && visible.every(el=>{
      const r=el.getBoundingClientRect();
      return r.left>=-1 && r.right<=innerWidth+1 &&
        (el.matches('select,textarea,input')||el.scrollWidth<=el.clientWidth+2);
    });
  }),'布局溢出 '+width);
}
async function matrix(p) {
  const data=await p.locator('#numbers tbody tr').evaluateAll(rows=>rows.map(
    r=>Array.from(r.querySelectorAll('td'),c=>Number(c.textContent))));
  return validate({goals:data.slice(0,2),peers:data.slice(2)},data.length-2);
}
// Exercise all 16 x 2 opposite examples, plus toggles and undo, without
// round trips for every click. The reference labels are only used in Node.
async function exercise(p,row,data) {
  const ids=c=>row.ref.flatMap((v,i)=>v===c?[i]:[]);
  const cases=[];
  for(const goal of [0,1]) {
    const more=ids('AB'[goal]), less=ids('BA'[goal]);
    for(const a of more) for(const b of less) {
      const top=g=>indices(data,g,[a],[b],'direct').slice(0,4);
      const diff=top(0).filter(i=>!top(1).includes(i)).length;
      cases.push({goal,a,b,diff,
        direct:indices(data,goal,[a],[b],'direct'),adapt:indices(data,goal,[a],[b]),
        first:indices(data,goal),index:indices(data,goal,[a],[b],'index'),after:indices(data,goal,[a])});
    }
  }
  const status=await p.evaluate(({cases,items})=>{
    const $=id=>document.getElementById(id);
    const active=id=>$(id).getAttribute('aria-pressed')==='true';
    const sequence=sel=>[...document.querySelectorAll(sel)].map(el=>Number(el.dataset.i));
    const equal=(x,y)=>JSON.stringify(x)===JSON.stringify(y);
    const entry=i=>document.querySelector('.entry[data-i="'+i+'"]');
    const verify=(seq,picks,mode)=>{
      if(!equal(sequence('.entry'),seq)||!equal(sequence('.picked'),picks)||
        !equal(sequence('#first .entry'),seq.slice(0,4))||!active(mode)) throw Error('排序或例子分区');
    };
    for(const [i,[body,parent]] of items.entries()) {
      if(entry(i).querySelector('.body').textContent!==body||
        (entry(i).querySelector('.parent')?.textContent||'')!==(parent?'上文　'+parent:'')) throw Error('原文和上文');
    }
    for(const {goal,a,b,direct,adapt,first,index,after,diff} of cases) {
      const id='ab'[goal];
      $(id).click();
      if(!active(id)) throw Error('目的选择');
      verify(first,[],'adapt');
      entry(a).querySelector('.plus').click();
      verify(after,[a],'adapt');
      entry(b).querySelector('.minus').click();
      verify(adapt,[b,a],'adapt');
      const msg=$('difference').textContent;
      if(!msg.includes(diff?'有 '+diff+' 条不同':'同一批发言')) throw Error('目的比较未排除例子');
      $('index').click();
      verify(index,[b,a],'index');
      $('direct').click();
      verify(direct,[b,a],'direct');
      $('adapt').click();
      $('undo').click();
      verify(after,[a],'adapt');
      $('reset').click();
      verify(first,[],'adapt');
    }
    return cases.length;
  },{cases,items:row.topic.items});
  assert.equal(status,32);
}
async function fixed(p,list) {
  const rows=collection();
  assert.equal(await p.locator('#editor').count(),0);
  assert.equal(await p.locator('#write').isHidden(),true);
  assert.equal(await p.locator('#topic option').count(),18);
  for(const [i,row] of rows.entries()) {
    await p.selectOption('#topic',String(i));
    assert.deepEqual(await matrix(p),list[i].scores);
    assert.deepEqual(await p.locator('#goals span').allTextContents(),row.topic.goals);
    await exercise(p,row,list[i].scores);
  }
  await p.locator('#next').click();
  assert.equal(await p.locator('#topic').inputValue(),'0');
  await p.locator('#prev').click();
  assert.equal(await p.locator('#topic').inputValue(),'17');
  await p.locator('#first .plus').first().focus();
  await p.keyboard.press('Enter');
  assert.equal(await p.locator('#tray .picked').count(),1);
  assert(await p.locator('.entry .plus:focus').count()===1);
  await p.locator('#a').click();
  assert.equal(await p.locator('#tray .picked').count(),1);
  await p.locator('#b').click();
  assert.equal(await p.locator('#tray .picked').count(),0);
  await p.locator('#index').click();
  await p.locator('#a').click();
  assert.equal(await p.locator('#index').getAttribute('aria-pressed'),'true');
  await p.locator('#rest .minus').last().click();
  assert.equal(await p.locator('#adapt').getAttribute('aria-pressed'),'true');
  await p.selectOption('#topic','7');
  assert.equal(await p.locator('#tray .picked').count(),0);
  await p.locator('#numbers summary').click();
  await p.locator('#first .plus').first().click();
  for(const width of [1280,940,821,820,768,570,390,320]) await fit(p,width);
  await p.locator('#tray button').click();
  assert.equal(await p.locator('.entry').count(),12);
  await p.evaluate(()=>{
    for(let n=0;n<12;++n) document.querySelector(n%2?'.entry .plus':'.entry .minus').click();
  });
  assert(await p.locator('#empty').isVisible());
  assert.match(await p.locator('#difference').textContent(),/没有剩余/);
  assert.equal(await p.locator('#tray .picked').count(),12);
  await fit(p,320);
  await p.locator('#reset').click();
  assert.equal(await p.locator('.entry').count(),12);
  assert(await p.locator('#undo').isDisabled());
  assert(await p.locator('#empty').isHidden());
}
async function suite(browser,file) {
  const list=records(), html=render(list);
  if(file) assert(fs.readFileSync(file,'utf8')===html,'回放不匹配');
  await open(browser,file,html,p=>fixed(p,list));
  console.log(note,'18 组合成题、36 个目的、576 对举例、原序、对照、撤销、全选、键盘、8 种宽度');
}
async function live(p,list) {
  const rows=collection(),summary={integers:0,changed:0,max:0,original:0,adapt:0};
  const click=id=>p.locator('#'+id).click();
  const fill=(id,s)=>p.locator('#'+id).fill(s);
  const val=id=>p.locator('#'+id).inputValue();
  const ensure=()=>p.waitForFunction(()=>!document.getElementById('run').disabled,null,{timeout:70000});
  async function go() {
    await click('run');
    await ensure();
    assert(await p.locator('#custom').isVisible(),'未完成计算');
    assert(await p.locator('#editor').isHidden());
    for(const id of ['intentA','intentB','lines']) assert.equal(await val(id),'');
  }
  await click('write');
  await click('clear');
  await click('run');
  assert.match(await p.locator('#state').textContent(),/目的/);
  await click('copy');
  await fill('lines','左\n右\n一\n二 ||\n三');
  await click('run');
  assert.match(await p.locator('#state').textContent(),/分隔符/);
  await click('copy');
  // Invalidate synchronously, before the first model load can finish.
  await p.evaluate(()=>{
    document.getElementById('run').click();
    const input=document.getElementById('intentA');
    input.value='输入变动，旧结果不可用';
    input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await ensure();
  assert(await p.locator('#editor').isVisible());
  assert.match(await p.locator('#state').textContent(),/取消/);
  await click('leave');
  for(const [i,{scores,topic}] of list.entries()) {
    await p.selectOption('#topic',String(i));
    await click('write');
    assert.equal(await val('intentA'),topic.goals[0]);
    await go();
    const result=await matrix(p);
    for(const k of ['goals','peers']) for(const [j,row] of scores[k].entries()) {
      row.forEach((v,a)=>{
        const delta=Math.abs(v-result[k][j][a]);
        ++summary.integers;
        if(delta) ++summary.changed;
        summary.max=Math.max(summary.max,delta);
      });
    }
    const eq=(...args)=>assert.deepEqual(indices(result,...args),indices(scores,...args));
    for(const goal of [0,1]) {
      eq(goal);
      ++summary.original;
      for(const [a,x] of rows[i].ref.entries()) if(x==='AB'[goal]) {
        for(const [b,y] of rows[i].ref.entries()) if(y==='BA'[goal]) {
          eq(goal,[a],[b]);
          ++summary.adapt;
        }
      }
    }
    await exercise(p,rows[i],result);
    await click('discard');
    assert.deepEqual(await matrix(p),scores);
  }
  console.log(note,'WASM / Python',JSON.stringify(summary));
  assert(summary.max<=1);
  assert.equal(summary.integers,3024);
  assert.equal(summary.original,36);
  assert.equal(summary.adapt,576);
  await click('write');
  const marker='</script><em id="trial">仅当文字</em>';
  await fill('intentA','如何接住球');
  await fill('intentB','预测比赛结果');
  await fill('lines',['押左边',marker,'我猜右边 || 我也猜右边','注意手腕不要僵','掌心朝上'].join('\n'));
  for(const w of [1080,768,390,320]) await fit(p,w);
  await go();
  assert.equal(await p.locator('#trial').count(),0);
  assert((await p.locator('.entry .body').allTextContents()).includes(marker));
  assert.equal(await p.locator('.parent').textContent(),'上文　我猜右边');
  await click('b');
  await p.locator('#first .minus').first().click();
  await fit(p,320);
  await click('edit');
  assert((await val('lines')).includes(marker));
  await click('clear');
  assert(!(await p.locator('body').innerText()).includes(marker));
  await fill('intentA','学接球');
  await fill('intentB','一起预测');
  const longReply='上'.repeat(177)+'||好';
  await fill('lines',[longReply,'我猜蓝色','手别太直','再来一次'].join('\n'));
  await go();
  const original=await matrix(p);
  await click('edit');
  assert.equal((await val('lines')).split('\n')[0],longReply);
  await go();
  assert.deepEqual(await matrix(p),original);
  await click('edit');
  await fill('intentA','a'.repeat(80));
  await fill('intentB','b'.repeat(80));
  await fill('lines',Array.from({length:18},(_,i)=>'c'.repeat(178)+i).join('\n'));
  await go();
  await fit(p,320);
  await click('discard');
  await click('write');
  await p.evaluate(()=>{
    document.getElementById('run').click();
    document.getElementById('leave').click();
  });
  await ensure();
  assert(await p.locator('#pick').isVisible());
  assert.equal(await val('lines'),'');
  assert.equal(await p.locator('.entry').count(),12);
  assert.equal(await p.locator('#tray .picked').count(),0);
  console.log(note,'本机清空、改写、隔离、错误、回放、过期、长串、窄屏');
}
module.exports={suite,open,live,fixed};
if(require.main===module) (async()=>{
  const args=process.argv.slice(2);
  const useLocal=args[0]==='--local';
  if(useLocal) {
    assert.equal(args.length,3);
    await verifyFile(args[1],args[2]);
  } else assert(!args.length||args.length===1&&/\.html$/i.test(args[0]));
  const browser=await launchChromium({headless:true});
  try {
    if(useLocal) await open(browser,args[1],null,p=>live(p,records()));
    else await suite(browser,args[0]);
  } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
