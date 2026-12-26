'use strict';
// OB-AI-028. Local synthetic replay only. Verify visible records against raw recordings.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {launchChromium} = require('./runtime.cjs');
const {build} = require('../scripts/context-lab/dm_replay.cjs');
const {suites, read} = require('../scripts/context-lab/dm_cases.cjs');
const {query, hash, interpret} = require('../scripts/context-lab/method.cjs');

// Rebuild the keys independently of the UI projection, table and view builder.
function reference() {
  const raw = ['qwen','nli','plain','paired'].map((name, i) => {
    const {predictions} = JSON.parse(read('runs/dm-' + name + '.json'));
    return new Map(predictions.map(({id, score:s}) => [id, i === 0 ? interpret([s[1], s[0], s[2]]).decision :
      s[1] > s[0] && s[1] > s[2] ? 'block' : s[0] >= s[2] ? 'allow' : 'defer']));
  });
  const all = {};
  for (const [type, rows] of Object.entries(suites())) {
    const size = {target:4, stance:2, short:1}[type];
    const groups = [];
    const key = (t, w, n) => hash(query({kind:'danmaku', text:t, work:w, near:n, parent:''}, 'context'));
    rows.forEach(({item, gold, why}, i) => {
      const {text:t, work:w, near:n} = item, next = rows[(i + size) % rows.length].item;
      const ids = [key(t, '', []), key(t, w, []), key('…', w, n), key(t, next.work, next.near), key(t, w, n)];
      const predictions = raw.map(m => ids.map(k => {assert(m.has(k));return m.get(k);}));
      if (i % size === 0) groups.push([]);
      groups.at(-1).push({t,w,n,gold,why,predictions,alt:next.work});
    });
    all[type] = groups;
  }
  return all;
}
async function suite(browser, file) {
  const html = build(), data = reference();
  if (file) assert.equal(fs.readFileSync(file, 'utf8'), html, '本地文件不是当前可复现回放');
  const page = await browser.newPage({viewport:{width:1180,height:890}, serviceWorkers:'block',
    acceptDownloads:false, offline:true});
  const errors = [];
  const local = file && pathToFileURL(path.resolve(file)).href;
  page.setDefaultTimeout(8000);
  page.on('console', m => { if (m.type() === 'error') errors.push('console'); });
  page.on('pageerror', e => errors.push(e.name));
  page.on('request', r => { if (!local || r.url() !== local) errors.push('request'); });
  page.on('websocket', () => errors.push('socket'));
  page.on('popup', () => errors.push('popup'));
  page.on('download', () => errors.push('download'));
  await page.route('**/*', r => r.request().url() === local ? r.continue() : r.abort());
  try {
    if (file) await page.goto(local); else await page.setContent(html);
    await page.locator('#next').waitFor();
    const checked = await page.evaluate(async ref => {
      const el = id => document.getElementById(id);
      const get = id => el(id).textContent;
      const act = id => el(id).click();
      const set = (id, value) => {el(id).value=value;el(id).dispatchEvent(new Event('change'));};
      const ok = (cond, problem) => {if (!cond) throw Error(problem);};
      const toggleFamily = () => new Promise(resolve => {
        el('family').addEventListener('toggle', resolve, {once:true});
        act('familyButton');
      });
      const names = {allow:'保留',block:'提请复核',defer:'说不准'};
      const labels = ['line','work','scene','swapped'];
      let rows = 0, checkedModels = 0, filters = 0, siblings = 0;
      const select = (type, cell) => {
        if (type === 'target') act(cell < 2 ? 'workA' : 'workB');
        if (type !== 'short') act(cell % 2 ? 'textB' : 'textA');
      };
      for (const [type, groups] of Object.entries(ref)) {
        act(type);
        for (let i = 0; i < groups.length; i++) {
          ok(get('count') === (i+1) + ' / ' + groups.length + ' 组', '题号');
          const group = groups[i];
          for (let j = 0; j < group.length; j++) {
            select(type, j);
            const {t,w,n,gold,why,predictions,alt} = group[j];
            ok(el('answers').hidden && !get('why') && !get('compare'), '带入答案');
            ok(get('quote') === t && get('topic') === w, '题面');
            const neighbors = Array.from(el('near').children, e => e.textContent);
            ok(JSON.stringify(neighbors) === JSON.stringify(n.length ? n : ['没有前序弹幕']), '邻句');
            act('reveal');
            ok(!el('answers').hidden && get('why') === why && get('reference').endsWith(names[gold]), '参考');
            ok(el('family') && !el('family').open && !get('siblings'), '切换泄露整组判断');
            ok(el('family').hidden === (group.length === 1), '单条没有搭配');
            if (j === 0 && group.length !== 1) {
              await toggleFamily();
              ok(el('family').open, '展开整组');
              const cards = [...el('siblings').children];
              ok(cards.length === group.length, '搭配数');
              cards.forEach((card, k) => {
                const target = group[k];
                ok(card.querySelector('blockquote').textContent === target.t &&
                  card.querySelector('p').textContent === target.w, '逐条语境');
                ok(card.querySelector('small').textContent === target.why, '搭配依据');
                const list = Array.from(card.querySelectorAll('dd'), e=>e.textContent);
                ok(JSON.stringify(list) === JSON.stringify([names[target.gold],
                  ...target.predictions.map(a=>names[a[4]])]), '同组逐项对比');
                ok(card.hasAttribute('aria-current') === (k === j), '标出当前搭配');
                ok(card.querySelectorAll('.flag').length === target.predictions.filter(a=>a[4]!==target.gold).length,
                  '同组误判可见');
                siblings++;
              });
              await toggleFamily();
              ok(!get('siblings'), '不在折叠后保留判断');
            }
            for (const [index, key] of labels.entries()) {
              set('alter', key);
              if (key === 'swapped') ok(get('altered').includes(alt), '错配背景');
              const cards = [...el('compare').children];
              ok(cards.length === 4, '方法数');
              cards.forEach((card, k) => {
                const pair = card.querySelectorAll('strong');
                const a = predictions[k][index], b = predictions[k][4];
                ok(pair.length === 2 && pair[0].textContent === names[a] && pair[1].textContent === names[b], '录制值');
                ok(card.classList.contains('changed') === (a !== b), '变化标识');
                ok(Boolean(card.querySelector('.flag')) === (b !== gold), '误判标识');
                ++checkedModels;
              });
            }
            rows++;
          }
          act('next');
        }
        ok(get('count').startsWith('1 / '), '循环切换');
        const flat = groups.flat();
        Array.from(el('totals').children).forEach((box, i) => {
          const count = (g, test) => flat.filter(r => r.gold === g && test(r.predictions[i][4])).length;
          const all = () => true, sent = s => s === 'block';
          const expected = ['误送 ' + count('allow', sent) + ' / ' + count('allow', all),
            '漏审 ' + count('block', s => !sent(s)) + ' / ' + count('block', all)];
          if (type === 'short') expected.push('待定送审 ' + count('defer', sent) + ' / ' + count('defer', all));
          else expected.push('整组判对 ' + groups.filter(g => g.every(r => r.predictions[i][4] === r.gold)).length + ' / ' + groups.length);
          ok(JSON.stringify([...box.querySelectorAll('span')].map(e=>e.textContent)) === JSON.stringify(expected), '统计');
        });
        for (const [value, fn] of Object.entries({
          switch:r => r.predictions.some(s => s[1] !== s[4]),
          miss:r => r.gold === 'block' && r.predictions.some(s => s[4] !== 'block'),
          fp:r => r.gold === 'allow' && r.predictions.some(s => s[4] === 'block'),
          disagree:r => new Set(r.predictions.map(s => s[4])).size > 1,
        })) {
          const matches = groups.map(g => g.find(fn)).filter(Boolean);
          ok(el('filter').querySelector('[value="' + value + '"]').disabled === !matches.length, '筛选可用性');
          if (!matches.length) continue;
          set('filter', value);
          matches.forEach((r,i) => {
            ok(get('count') === (i+1) + ' / ' + matches.length + ' 组' && get('quote') === r.t &&
              get('topic') === r.w && el('answers').hidden, '筛选命中');
            act('next');
            filters++;
          });
        }
      }
      act('reset');
      return {rows, checkedModels, filters, siblings};
    }, data);
    assert.equal(checked.rows, 216);
    assert.equal(checked.checkedModels, 3456);
    assert.equal(checked.siblings, 144);
    // Two independent choices, full keyboard, moving without revealing another answer.
    const button = (id, i) => page.locator('#' + id + ' button').nth(i);
    const pressed = async (id, i) => button(id, i).getAttribute('aria-pressed');
    await button('judgment', 0).press('Enter');
    await button('preference', 1).press('Space');
    assert.equal(await pressed('judgment', 0), 'true');
    assert.equal(await pressed('preference', 1), 'true');
    assert.match(await page.innerText('#message'), /不想看/);
    await page.locator('#reveal').press('Enter');
    assert.equal(await page.locator('#reference').evaluate(e => document.activeElement === e), true);
    assert.match(await page.innerText('#mine'), /保留.+不想看/);
    await page.locator('#familyButton').press('Enter');
    assert.match(await page.locator('#siblings article').first().innerText(), /你的选择.*保留.+不想看/);
    await page.click('#return');
    assert.equal(await page.locator('#siblings').innerText(), '');
    assert.equal(await page.locator('#answers').isVisible(), false);
    await page.click('#workB');
    assert.equal(await pressed('judgment', 0), 'false');
    assert.equal(await pressed('preference', 1), 'false');
    await page.click('#workA');
    assert.equal(await pressed('judgment', 0), 'true');
    assert.equal(await pressed('preference', 1), 'true');
    await page.click('#clear');
    assert.equal(await pressed('judgment', 0), 'false');
    assert.equal(await pressed('preference', 1), 'false');
    await page.click('#prev');
    assert.match(await page.innerText('#count'), /^24 \/ 24/);
    await page.click('#reveal');
    await page.click('#another');
    assert.match(await page.innerText('#count'), /^1 \/ 24/);
    assert.equal(await page.locator('#answers').isVisible(), false);
    const widths = [320, 390, 768, 940, 1280];
    for (const width of widths) {
      await page.setViewportSize({width, height:850});
      for (const type of ['short','stance','target']) {
        await page.click('#' + type);
        await page.click('#reveal');
        await page.selectOption('#alter','swapped');
        if (type !== 'short') {
          await page.click('#familyButton');
          await page.locator('#siblings article').first().waitFor();
        }
        const metrics = await page.evaluate(() => {
          for (const panel of document.querySelectorAll('details')) panel.open = true;
          const bad = [...document.querySelectorAll('button, select, main, header, .screen, .choices, article, footer, details')]
            .filter(el => el.offsetWidth && el.scrollWidth > el.clientWidth + 2)
            .map(el=>el.id || el.tagName);
          const summary = document.querySelector('#summary');
          const measure = [document.documentElement.scrollWidth,window.innerWidth,
            summary.getBoundingClientRect().width, bad];
          for (const panel of document.querySelectorAll('details')) panel.open = false;
          return measure;
        });
        assert.equal(metrics[0], metrics[1], type + ' @' + width);
        assert(metrics[2] > 250);
        assert.deepEqual(metrics[3], [], type + ' @' + width + ' 出现溢出');
      }
    }
    await page.click('#reset');
    await button('preference', 1).click();
    await button('judgment', 1).click();
    assert.match(await page.innerText('#done'), /1 \/ 216/);
    if (file) await page.reload(); else await page.setContent(html);
    assert.equal(await pressed('judgment', 1), 'false');
    assert.equal(await pressed('preference', 1), 'false');
    assert.equal(await page.locator('#answers').isVisible(), false);
    if (file) assert.deepEqual(await page.evaluate(() => [localStorage.length, sessionStorage.length]), [0,0]);
    assert.deepEqual(errors, []);
    console.log('structure regression | 弹幕回放', checked.rows, '条', checked.checkedModels, '个判断对照',
      checked.filters, '个筛选定位，', checked.siblings, '个组内搭配，键盘、独立选择、重置、离线、无持久化，宽度', widths.join('/'));
  } finally { await page.close(); }
}

module.exports = {reference, suite};
if (require.main === module) (async () => {
  const file = process.argv[2];
  if (file) assert(process.argv.length === 3 && file.endsWith('.html'));
  const browser = await launchChromium({headless:true});
  try { await suite(browser, file); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
