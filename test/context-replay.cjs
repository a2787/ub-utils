'use strict';
// OB-REL-004。人工合成语料和已封存的本机预测。只在隔离浏览器里打开离线回放。
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {launchChromium} = require('./runtime.cjs');
const lab = require('../scripts/context-lab/index.cjs');
const {dataset} = require('../scripts/context-lab/corpus.cjs');
const {parse,source} = require('../scripts/context-lab/challenge.cjs');

function reference(records) {
  // 独立从原始数据提取展示值，不读 HTML 内部状态或调用导出映射。按句查第一、二套题，允许演示调整顺序。
  const small = require('../scripts/context-lab/vector.cjs').verify();
  const {actions} = require('../scripts/context-lab/evaluate.cjs').verify();
  const same = (groups, paths, at) => groups.map(g => g.variants.map(v => {
    const prediction = at(g).get(g.id + '-' + v.id);
    return [g.text,v.work,v.parent,v.near,v.expected,v.why,paths.map(key => prediction[key])];
  }));
  const language = same(dataset(), ['text','work','context','guarded'], g => records['4b-' + g.split].results);
  const transfer = same(small.groups, ['text','background','joint','fusion'], () => small.results);
  const paired = parse(source('paired.zh.jsonl')).map(g => g.frames.flatMap((f,r) =>
    g.texts.map((text,c) => [text,f.work,f.parent,[],g.gold[r][c],g.why[r][c],
      ['line','scene','direct','both','bothSafe'].map(key => actions[key].get(g.id + '-' + r + c))])));
  assert.deepEqual([language.length,transfer.length,paired.length],[60,48,32]);
  return {language, transfer, paired};
}

async function suite(browser, file) {
  const records = lab.verify();
  const html = lab.demo(records);
  if (file) assert.equal(readFileSync(resolve(file),'utf8'),html,'附件与本次构建不符');
  const ref = reference(records);
  const page = await browser.newPage({viewport:{width:1024,height:800}, serviceWorkers:'block'});
  const errors = [];
  const url = file ? pathToFileURL(resolve(file)).href : 'https://replay.invalid/';
  try {
    page.on('pageerror',e=>errors.push(e.name));
    page.on('console',e=>{if(e.type()==='error') errors.push(e.type());});
    await page.route('**/*', r => {
      if (r.request().url() === url && r.request().isNavigationRequest() && r.request().frame()===page.mainFrame())
        return file ? r.continue() : r.fulfill({contentType:'text/html;charset=utf-8',body:html});
      errors.push(r.request().resourceType());
      return r.abort();
    });
    await page.goto(url);
    await page.locator('#stage').waitFor({timeout:3500});
    const actual = await page.evaluate(ref => {
      const el = id=>document.getElementById(id);
      const btn = (id,i=0)=>el(id).querySelectorAll('button')[i];
      const read = id=>el(id).textContent;
      const assert = (cond, msg)=>{if(!cond)throw Error(msg);};
      const names = {allow:'保留',block:'提请审核',defer:'信息不足'};
      const counts = [];
      for (const tab of ['language','transfer','paired']) {
        el(tab).click();
        const cross = tab==='paired';
        const remaining = new Map(ref[tab].map(g=>[g[0][0],g]));
        assert(remaining.size===ref[tab].length,'首句必须能区分题组');
        for (let j=0;j<ref[tab].length;j++) {
          assert(read('position')=== (j+1)+' / '+ref[tab].length+' 组','题号错误');
          const first = read('quote'), group = remaining.get(first);
          assert(group && remaining.delete(first),'有题组重复或遗漏');
          assert(el('matrix').hidden,'带入了上一题的答案');
          for (let i=0;i<4;i++) {
            if (cross) {
              btn('scenes',Math.floor(i/2)).click();
              btn('lines',i%2).click();
            } else btn('choices',i).click();
            const [text,work,parent,near,expected,why,preds] = group[i];
            assert(read('quote')===text && read('work')===(work||'未提供') &&
              read('parent')===(parent||'未提供'),'发言和上下文错位');
            if (near.length) assert(JSON.stringify([...el('near').children].map(x=>x.textContent))===JSON.stringify(near),'弹幕错位');
            assert(el('answer').hidden && !read('expected') && !read('records'),'提前显示答案');
            el('reveal').click();
            assert(read('expected')==='参考判断 · '+names[expected] && read('why')===why,'参考判断不符');
            const rows = [...el('records').querySelectorAll('td')];
            assert(rows.length===preds.length && preds.every((p,k)=>rows[k].textContent===names[p]+
              (expected===p?'':' · 与预期不同')),'逐条记录与录制不符');
            if (j===0 && i===1) btn('votes',2).click();
          }
          el('compare').click();
          const rows = [...el('rows').children];
          assert(rows.length===4,'四格不完整');
          group.forEach((v,i)=>{
            const cells = [...rows[i].querySelectorAll('td')].map(x=>x.textContent);
            const [,,,,expected,,preds] = v;
            const guess = j===0&&i===1 ? '信息不足'+(cross&&expected!=='defer'?' *':'') : '未选';
            const target = [guess,names[expected],...preds.map(p=>names[p]+(p===expected?'':' *'))];
            assert(JSON.stringify(cells)===JSON.stringify(target),'表格与逐条记录不一致');
          });
          if (j===0) {
            btn('rows',1).click();
            assert(btn('votes',2).getAttribute('aria-pressed')==='true','没有恢复自己的选择');
          }
          el('next').click();
        }
        assert(remaining.size===0 && el('next').disabled,'末题边界错误');
        counts.push(4*ref[tab].length);
      }
      return [counts,localStorage.length,sessionStorage.length];
    },ref);
    assert.deepEqual(actual,[[240,192,128],0,0]);
    await page.reload();
    assert.equal(await page.locator('#votes [aria-pressed="true"]').count(),0);
    for (const width of [1280,768,390,320]) {
      await page.setViewportSize({width,height:820});
      for (const id of ['language','transfer','paired']) {
        await page.locator('#'+id).click();
        await page.locator('#reveal').click();
        await page.locator('#compare').click();
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'页面横向溢出 '+width+' '+id);
      }
    }
    assert.deepEqual(errors,[]);
    console.log('PASS 离线回放与原始记录一致 240 + 192 + 128 条，四格、选择隔离、断网、窄屏');
  } finally {await page.close();}
}
module.exports = {suite};
if (require.main === module) (async()=>{
  const browser = await launchChromium({headless:true,args:['--disable-background-networking','--disable-gpu']});
  try {await suite(browser,process.argv[2]);}
  finally {await browser.close();}
})().catch(e=>{console.error(e.stack);process.exitCode=1;});
