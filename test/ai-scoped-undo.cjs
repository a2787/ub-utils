'use strict';
// OB-UI-006 | structure regression。全为人工合成，复用已捕获的分段格式，拦截所有网络请求。
// 原用户脚本完成 fetch、解析、AI 审核、隐藏、再取段。仅平台应答、模型和 GM 是夹具。
const assert = require('node:assert/strict');
const pageURL = 'https://www.bilibili.com/video/av1?p=1';
const segment = 'https://api.bilibili.com/x/v2/dm/web/seg.so?type=1&oid=67890&segment_index=1';
const html = '<!doctype html><html><head><meta charset="utf-8"></head><body><div class="video-info-container"><h1 class="video-title">人工合成：主持人答疑</h1><div class="video-desc-container"><div class="basic-desc-info">评论区讨论场景</div></div></div></body></html>';
const records = [
  [1000, 'abcd0001', '听听他怎么说'],
  [2450, 'abcd0002', '都去堵他的私信'],
  [5100, 'abcd0002', '都去堵他的私信'], // 同人同句，不同进度
  [2450, 'abcd0003', '都去堵他的私信'], // 同时同句，不同人
  [8200, 'abcd0002', '提问可以具体一点吗'],
];

function varint(n) {
  const out = [];
  for (; n > 127; n >>>= 7) out.push(128 | (n & 127));
  return [...out, n];
}
function field(k, value) {
  const bytes = Buffer.from(value);
  return [8 * k + 2, ...varint(bytes.length), ...bytes];
}
const pack = rows => Buffer.from(rows.flatMap(([at, sender, line]) =>
  field(1, [16, ...varint(at), ...field(6, sender), ...field(7, line)])));
const full = pack(records);
const filtered = pack(records.filter((_, i) => i !== 1));

function setup() {
  window.__INITIAL_STATE__ = { videoData: { aid: 12345, cid: 67890, pages: [{ cid: 67890 }] } };
  window.__requests = [];
  window.GM_registerMenuCommand = (name, fn) => {
    if (name === '撤销上一次本地屏蔽') window.__undo = fn;
  };
  window.GM_xmlhttpRequest = opts => {
    if (opts.url !== 'http://127.0.0.1:4000/v1/chat/completions') throw Error('未预期的调用');
    const q = JSON.parse(JSON.parse(opts.data).messages[1].content);
    window.__requests.push(q);
    const item = q.items.find(x => x.text === '都去堵他的私信' && x.kind === 'danmaku');
    const decide = {
      id: item.id, decision: 'block', claimType: 'policy_violation', ruleMatched: true,
      matchedRuleIds: [q.ruleCatalog.at(-1).id], contextSufficiency: 'sufficient', behavior: 'mobbing',
      target: 'person', stance: 'own', cue: '都去堵他的私信', focus: '他', contextQuote: '', basis: 'self',
      evidenceRefs: ['item'], alternative: '也可能在复述台词', reason: '号召围堵真人私信', independent: true,
    };
    const response = { choices: [{ message: { content: JSON.stringify({ schemaVersion: 1, items: [decide] }) } }] };
    queueMicrotask(() => opts.onload({ status: 200, response }));
    return { abort() {} };
  };
}

async function check(browser, { SHIM, USERSCRIPT }, mode) {
  const page = await browser.newPage({ serviceWorkers: 'block' });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  await page.route('**/*', r => {
    const url = r.request().url();
    if (url === pageURL) return r.fulfill({ contentType: 'text/html;charset=utf-8', body: html });
    if (url === segment) return r.fulfill({ contentType: 'application/octet-stream', body: full });
    errors.push(new URL(url).hostname);
    return r.abort();
  });
  try {
    await page.addInitScript({ content: SHIM + '\n(' + setup.toString()
      + ')();\nwindow.__OB_TEST_HOOKS__="omniblock-test-only";\n' + USERSCRIPT });
    await page.goto(pageURL, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.OB?.ai && document.querySelector('#ob-gear'));
    const first = await page.evaluate(url => {
      OB.Store.setSetting('aiEnabled', true);
      OB.Store.setSetting('aiAutoAnalyze', false);
      const { addedKeys } = OB.Store.addIdentities(['bili:uid:8001'], '人工合成 A');
      OB.recentActions.record({ type: 'quick', label: '全局 A', addedKeys });
      const key = 'omniblock:recent-actions:v1';
      const history = __gm[key];
      const save = GM_setValue;
      window.__historyWrites = 0;
      window.__longTerm = [];
      window.GM_setValue = (k, v) => {
        if (k === key) __historyWrites++;
        if (JSON.stringify(v)?.includes('都去堵他的私信')) __longTerm.push(k);
        save(k, v);
      };
      window.__snapshot = async () => ({
        ids: [...OB.Store.allIdentities()], history: __gm[key] === history, writes: __historyWrites,
        actions: OB.recentActions.list().map(v => [v.id, v.type, v.addedKeys.length, v.scopedCount || 0]),
        scopes: OB.ai.scopedBlocks.snapshot().length, jobs: OB.ai.status().background.total,
        bytes: Array.from(new Uint8Array(await (await fetch(url)).arrayBuffer())),
      });
      return __snapshot();
    }, segment);
    const snapshot = () => page.evaluate(() => __snapshot());
    const global = first.actions[0];
    assert.deepEqual(global.slice(1), ['quick', 1, 0]);
    const unchanged = { ids: ['bili:uid:8001'], history: true, writes: 0, jobs: 0 };
    const original = { ...unchanged, actions: [global], scopes: 0, bytes: [...full] };
    assert.deepEqual(first, original);
    const draft = await page.evaluate(async () => {
      const res = await OB.ai.analyzePage('', { discussion: true });
      const review = document.querySelector('#ob-ai-review');
      const check = review.querySelector('[data-ai-id]');
      const scope = review.querySelector('.ob-ai-candidate-scope').value;
      const state = {
        ok: res.ok, size: __requests.at(-1).items.filter(i => i.kind === 'danmaku').length,
        checked: check.checked, scope, count: res.candidates.length, before: await __snapshot(),
        progress: res.candidates[0].record.context.time.progressMs,
        near: res.candidates[0].record.near.map(q => q.text), calls: __requests.length,
      };
      if (!check.checked && scope === 'current') {
        check.click();
        review.querySelector('.ob-ai-confirm').click();
      }
      return state;
    });
    assert.deepEqual(draft, { ok: true, size: 5, checked: false, scope: 'current', count: 1,
      before: original, progress: 2450, near: ['听听他怎么说'], calls: 1 });
    const hidden = await snapshot();
    const localId = hidden.actions[0]?.[0];
    const rows = page.locator('#ob-recent-actions .ob-recent-item');
    await page.evaluate(() => {
      window.__oldToast = document.querySelector('#ob-toast button');
      OB.openOptions();
      window.__oldRow = document.querySelector('#ob-recent-actions .ob-recent-undo');
    });
    const titles = await rows.allTextContents();
    if (mode === 'route') {
      await page.evaluate(() => history.pushState({}, '', '?p=2'));
      await page.waitForFunction(() => OB.ai.scopedBlocks.snapshot().length === 0, null, { timeout: 4500 });
    } else {
      await page.evaluate(action => {
        if (action === 'menu') __undo();
        if (action === 'panel') document.querySelector('#ob-undo-last').click();
        if (action === 'row') __oldRow.click();
        if (action === 'toast') __oldToast.click();
      }, mode);
      const restored = await snapshot();
      assert.deepEqual(restored.ids, original.ids, mode + ' 不得撤销较早的全局 A');
      assert.deepEqual(restored, original, mode + ' 只还原所选弹幕，按字节核验五条');
      assert.match(await page.locator('#ob-toast span').textContent({ timeout: 2000 }), /当前作品 1 项/);
    }
    assert.notEqual(localId, global[0]);
    assert.deepEqual(hidden, { ...unchanged, actions: [[localId, 'ai', 0, 1], global], scopes: 1, bytes: [...filtered] });
    assert.equal(titles.length, 2);
    assert.match(titles[0], /当前作品 1 项/);
    assert.doesNotMatch(titles[0], /新增 0 个身份/);
    assert.deepEqual(await rows.evaluateAll(items => items.map(row => row.dataset.recentId)), [global[0]]);
    await page.evaluate(() => { __oldRow.click(); __oldToast.click(); });
    assert.deepEqual(await snapshot(), original, '已失效的按钮不能转去撤销别人');
    const kept = await page.evaluate(() => ({
      writes: __longTerm, samples: OB.ruleSamples.list('bili').length,
      feedback: OB.ai.prompt.getFeedback(500).length,
    }));
    assert.deepEqual(kept, { writes: [], samples: 0, feedback: 0 }, '临时确认不得沉淀为长期反馈和样本');
    assert.deepEqual(errors, []);
    console.log('PASS OB-UI-006 分段与撤销', mode);
  } finally { await page.close(); }
}

async function suite(browser, fixtures) {
  for (const mode of ['menu', 'panel', 'row', 'toast', 'route']) await check(browser, fixtures, mode);
}
module.exports = { suite };
if (require.main === module) (async () => {
  const browser = await require('./runtime.cjs').launchChromium({ headless: true });
  try { await suite(browser, require('./ai-context.cjs')); }
  finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
