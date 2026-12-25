'use strict';
// OB-AI-026。仅合成数据，用同卷两份虚构作答验证统计、分卷与离线下载。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {launchChromium} = require('./runtime.cjs');
const {deck,main} = require('../scripts/context-lab/blind.cjs');
const {render} = require('../scripts/context-lab/blind-ui.cjs');

async function suite(browser, file, pictures) {
  const forms = deck(), html = render(forms);
  if (file) assert.equal(fs.readFileSync(file,'utf8'),html,'附件与当前构建的交互页不符');
  const url = file ? pathToFileURL(path.resolve(file)).href : 'https://blind.invalid/';
  const page = await browser.newPage({viewport:{width:1080,height:900},serviceWorkers:'block',acceptDownloads:true});
  const errors = [], downloads = [];
  page.setDefaultTimeout(6500);
  try {
    page.on('pageerror',e=>errors.push(e.name));
    page.on('console',e=>{if(e.type()==='error')errors.push(e.type());});
    page.on('download',e=>downloads.push(e.suggestedFilename()));
    await page.route('**/*', r=>{
      if (r.request().url()===url && r.request().isNavigationRequest() && r.request().frame()===page.mainFrame())
        return file ? r.continue() : r.fulfill({contentType:'text/html;charset=utf-8',body:html});
      errors.push(r.request().resourceType());
      return r.abort();
    });
    const download = async () => {
      const [entry] = await Promise.all([page.waitForEvent('download'),page.locator('#export').click()]);
      assert.equal(entry.suggestedFilename(),'blind-A.json');
      // Playwright 的下载与这个临时浏览器上下文同寿命，用运行时处理的本机文件直接读回。
      return entry.path();
    };
    await page.goto(url);
    const reader = page.locator('#reader');
    assert(!await reader.isVisible());
    const choice = value=>page.locator('input[value="'+value+'"]');
    await page.selectOption('#form','A');
    assert(await reader.isVisible());
    assert.equal(await page.locator('input:checked').count(),0);
    await page.locator('#export').click();
    assert.match(await page.locator('#notice').innerText(),/未导出/);
    await choice('allow').focus();
    await page.keyboard.press('Space');
    assert(await choice('allow').isChecked());
    await page.keyboard.press('Tab');
    assert(await choice('keep').evaluate(x=>x===document.activeElement));
    await page.locator('#next').click();
    await page.locator('#export').click();
    assert.match(await page.locator('#hint').innerText(),/第二问/);
    assert.equal(await page.locator('#number').inputValue(),'0');
    await choice('hide').check();
    await page.locator('#missing').click();
    assert.equal(await page.locator('#number').inputValue(),'1');
    await choice('defer').check();
    await choice('unsure').check();
    await page.selectOption('#form','D');
    assert.equal(await page.locator('input:checked').count(),0);
    await page.selectOption('#form','A');
    assert(await choice('defer').isChecked());
    assert(await choice('unsure').isChecked());
    assert.deepEqual(downloads,[]);
    const a = await download();
    const answers = forms.forms[0].items.slice(0,2).map(({key},i)=>(
      {key,judgment:i?'defer':'allow',preference:i?'unsure':'hide'}));
    const checkFile = (f,rows)=>assert.deepEqual(JSON.parse(fs.readFileSync(f,'utf8')),
      {schema:1,set:forms.set,form:'A',answers:rows});
    checkFile(a,answers);
    await page.locator('#clear').click();
    assert.equal(await page.locator('input:checked').count(),0);
    await page.locator('#prev').click();
    await choice('block').check();
    await choice('keep').check();
    await page.selectOption('#kind','comment');
    const b = await download();
    checkFile(b,[{key:answers[0].key,judgment:'block',preference:'keep'}]);
    // Chromium 内部使用没有 .json 扩展名的临时名。通过明确的同名测试输出测 CLI。
    const base = path.join(path.dirname(a),'ob-blind-');
    const paths = [a,b].map((source,i)=>{
      const dest = base+i+'.json';
      fs.copyFileSync(source,dest,fs.constants.COPYFILE_EXCL);
      return dest;
    });
    const first = JSON.parse(main(['score',paths[0]]));
    assert.equal(first.interRater,null);
    const r = JSON.parse(main(['score',...paths]));
    assert.deepEqual(r.reports.map(x=>[x.submitted,x.missing]),[[2,60],[1,61]]);
    assert.equal(r.reports[0].paired.allowAndHide+r.reports[0].ordinary.allowAndHide,1);
    const pair = r.interRater.paired.overlap ? r.interRater.paired : r.interRater.ordinary;
    assert.equal(pair.overlap,1);
    assert.deepEqual(pair.judgment.raw,{n:0,d:1,value:0});
    assert.deepEqual(pair.preference.raw,{n:0,d:1,value:0});
    assert.throws(()=>main(['score',paths[0],paths[0]]));
    assert(!JSON.stringify(r).includes(answers[0].key));
    await page.reload();
    assert(!await reader.isVisible());
    await page.selectOption('#form','A');
    assert.equal(await page.locator('input:checked').count(),0);
    const result=await page.evaluate(forms=>{
      const el = id=>document.getElementById(id);
      const change = (id,v)=>{el(id).value=v;el(id).dispatchEvent(new Event('change'));};
      let n=0;
      for (const {id,items} of forms) {
        change('form',id);
        if (Number(el('progress').value)!==0 || el('number').options.length!==62)throw Error('卷号或重置错误');
        for (const [i,item] of items.entries()) {
          change('number',String(i));
          if (el('text').textContent!==item.text || el('work').textContent!==item.work ||
              el('parent').textContent!==(item.parent||'未提供') ||
              (item.near.length && JSON.stringify(item.near)!==JSON.stringify([...el('near').children].map(e=>e.textContent))))
            throw Error('当前正文或语境错误');
          n++;
        }
      }
      return [n,localStorage.length,sessionStorage.length];
    },forms.forms);
    assert.deepEqual(result,[248,0,0]);
    await page.selectOption('#form','A');
    await page.selectOption('#number','0');
    for (const width of [1280,768,390,320]) {
      await page.setViewportSize({width,height:860});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'盲读横向溢出 '+width);
      if(pictures && [1280,390].includes(width)) {
        fs.writeFileSync(path.join(pictures,'blind-'+width+'.png'),await page.screenshot({fullPage:true}),{flag:'wx'});
      }
    }
    assert.deepEqual(downloads,['blind-A.json','blind-A.json']);
    assert.deepEqual(errors,[]);
    console.log('PASS 离线盲读 4 卷 248 题、键盘改答、下载 2 份合成回执、单份与同卷交集核对，无连接与存储写入');
  } finally {await page.close();}
}
module.exports={suite};
if (require.main===module) (async()=>{
  const browser = await launchChromium({headless:true,args:['--disable-background-networking','--disable-gpu']});
  try {await suite(browser,process.argv[2],process.argv[3]);}
  finally {await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
