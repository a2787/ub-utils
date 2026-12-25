// OB-AI-017 structure regression。全部地址、作者、评论、GM 和响应均为人工合成。
const assert = require('node:assert/strict');
const { launchChromium } = require('./runtime.cjs');

function installMock() {
  window.calls = [];
  window.aborts = 0;
  const listeners = new Map();
  window.GM_addValueChangeListener = (key, listener) => {
    if (!listeners.has(key)) listeners.set(key, []);
    return listeners.get(key).push(listener);
  };
  window.remoteProfileChange = () => {
    // 模拟另一标签页持久化后发出的 GM 通知，不经过本页 updateProfile。
    const key = 'omniblock:ai-prompt-profile:v1';
    const previous = GM_getValue(key);
    const state = JSON.parse(previous);
    state.profile.blockCriteria = ['远端新规则'];
    state.meta = { ...state.meta, revision: state.meta.revision + 1, updatedAt: Date.now(), profileConfigured: true };
    const next = JSON.stringify(state);
    GM_setValue(key, next);
    for (const listener of listeners.get(key) || []) listener(key, previous, next, true);
  };
  window.GM_xmlhttpRequest = (opts) => {
    const body = JSON.parse(opts.data);
    const input = JSON.parse(body.messages[1].content);
    calls.push({ input, model: body.model, release(fields, status = 200) {
      const items = fields ? input.items.map(({ id }) => ({
        id, decision: 'block', claimType: 'policy_violation', confidence: 0.95,
        verificationStatus: 'not_checked', evidence: '', reason: '命中合成规则',
        contextSufficiency: 'sufficient', ruleMatched: true,
        matchedRuleIds: [input.ruleCatalog[fields.index || 0].id], ...fields,
      })) : [];
      opts.onload({ status, responseText: JSON.stringify({ choices: [{ message: { content: JSON.stringify({ items }) } }] }) });
    } });
    return { abort() { window.aborts++; } };
  };
  window.addComment = () => {
    const card = document.querySelector('#relatedVideoCard');
    const row = card.firstElementChild.cloneNode(true);
    row.querySelector('span').textContent = '新增合成评论' + card.childElementCount;
    card.append(row);
  };
  window.snapshot = () => {
    const s = OB.ai.status();
    return {
      sizes: calls.map(c => c.input.items.length), aborts, pending: s.pendingCount, deferred: s.deferred,
      analyzed: s.analyzed, remaining: s.autoCappedRemaining,
      cache: Object.keys(JSON.parse(__gm['omniblock:ai-analyzed:v1'] || '{}').entries || {}).length,
      persons: Object.keys(JSON.parse(__gm['omniblock:data:v1']).persons).length,
    };
  };
}

async function suite(browser, { SHIM, FIXTURE, FIXTURE_CAP, USERSCRIPT }) {
  let page;
  const errors = [];
  async function fresh(cap = false) {
    if (page) await page.close();
    page = await browser.newPage({ serviceWorkers: 'block' });
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', route => route.request().resourceType() === 'document'
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: cap ? FIXTURE_CAP : FIXTURE })
      : route.abort());
    await page.addInitScript({ content: [SHIM, '(' + installMock + ')();',
      'window.__OB_TEST_HOOKS__="omniblock-test-only";', USERSCRIPT].join('\n') });
    await page.goto('https://www.douyin.com/video/ai-lifecycle-fixture');
    await wait(() => window.OB?.ai);
  }
  const wait = (fn, arg) => page.waitForFunction(fn, arg, { timeout: 5500 });
  const start = () => page.evaluate(() => OB.Store.setSetting('aiAutoAnalyze', true));
  const sent = n => wait(n => calls.length >= n, n);
  const finish = async (i, fields = null, status = 200) => {
    await sent(i + 1);
    await page.evaluate(([i, fields, status]) => calls[i].release(fields, status), [i, fields, status]);
  };
  const done = () => wait(() => ['ready', 'review', 'error'].includes(OB.ai.status().state));
  const check = async expected => {
    const actual = await page.evaluate(() => snapshot());
    for (const [key, value] of Object.entries({ persons: 0, ...expected })) {
      assert.deepEqual(actual[key], value, key + ' ' + JSON.stringify(actual));
    }
  };
  async function test(name, fn) {
    try { await fn(); console.log('PASS', name); }
    catch (e) { console.error('FAIL', name, e.message.slice(0, 160)); process.exitCode = 1; }
  }
  await test('fact gate', async () => {
    await fresh();
    const results = await page.evaluate(async () => {
      const out = [];
      for (const [extra, fields] of [
        ['', {}], ['屏蔽无来源的广告', {}], ['不要仅因无来源而屏蔽', {}],
        ['不要仅因无来源而屏蔽', { index: 1 }],
        // 页面没有原文时，模型自行编写的矛盾不能送审。
        ['', { verificationStatus: 'contradicted', evidence: '原文给出十件，评论声称仅三件' }],
        ['', { verificationStatus: 'contradicted', verificationMethod:'provided_context',
          evidenceRefs:['title'], evidence:'人工合成展览共十件', supplied:true }],
        ['', { claimType: 'policy_violation' }],
      ]) {
        const adapter=OB.adapters.douyin, collect=adapter.collectAIRecords;
        if (fields.supplied) adapter.collectAIRecords=scope=>collect(scope).map(row=>({...row,text:'我只数到了三件',
          context:{work:{key:'synthetic-exhibit',title:'人工合成展览共十件'},itemKey:'fact-claim'}}));
        OB.ai.prompt.updateProfile({ blockCriteria: ['引战', extra].filter(Boolean) });
        const i = calls.length;
        const run = OB.ai.analyzePage('');
        const {supplied,...reply}=fields;
        calls[i].release({ claimType: 'factual_claim', ...reply });
        const result = await run;
        adapter.collectAIRecords=collect;
        out.push([result.candidates.length, snapshot().deferred, snapshot().persons, calls[i].input.ruleCatalog.length]);
        OB.ai.closeReview();
      }
      return out;
    });
    assert.deepEqual(results, [[0,1,0,1],[0,1,0,2],[0,1,0,2],[0,1,0,2],[0,1,0,1],[1,0,0,1],[1,0,0,1]]);
  });
  for (const change of ['profile','external-change','model','disabled']) await test(change, async () => {
    await fresh();
    await start();
    await sent(1);
    await page.evaluate(change => {
      if (change === 'profile') OB.ai.prompt.updateProfile({ blockCriteria: ['新规则'] });
      if (change === 'external-change') remoteProfileChange();
      if (change === 'model') OB.Store.setSetting('aiProviderModel', 'synthetic-model');
      if (change === 'disabled') OB.Store.setSetting('aiEnabled', false);
    }, change);
    if (change === 'external-change') {
      assert.deepEqual(await page.evaluate(() => OB.ai.prompt.getProfile().blockCriteria), ['远端新规则']);
    }
    await page.waitForTimeout(850);
    await finish(0, {});
    await page.waitForTimeout(2250);
    const disabled = change === 'disabled';
    await check({ sizes: disabled ? [1] : [1,1], pending: 0, analyzed: 0, cache: 0, aborts: 1 });
    if (disabled) return;
    // 普通 Store 更新不能因旧的提示词签名再次取消新请求。
    await page.evaluate(() => OB.Store.setSetting('showHoverButton', false));
    await check({ aborts: 1 });
    if (change === 'model') assert.equal(await page.evaluate(() => calls[1].model), 'synthetic-model');
    else assert.equal(await page.evaluate(() => calls[1].input.ruleCatalog[0].text),
      change === 'external-change' ? '远端新规则' : '新规则');
    await finish(1);
    await done();
    await page.waitForTimeout(2200);
    await check({ cache: 1, analyzed: 1, pending: 0 });
    await page.reload();
    await wait(() => window.OB?.ai?.status().analyzed === 1);
    await check({ sizes: [], cache: 1, pending: 0 });
  });
  await test('manual prompt cancellation', async () => {
    await fresh();
    await page.evaluate(() => { window.manual = OB.ai.analyzePage(''); });
    await sent(1);
    await page.evaluate(() => OB.ai.prompt.updateProfile({ objective: '仅检查合成攻击样本' }));
    await finish(0, {});
    assert.equal(await page.evaluate(async () => (await manual).ok), false);
    await check({ aborts: 1, pending: 0, cache: 0, analyzed: 0 });
    await page.evaluate(() => { window.manual = OB.ai.analyzePage(''); });
    await finish(1, {});
    assert.equal(await page.evaluate(async () => (await manual).candidates.length), 1);
    await check({ sizes: [1,1], pending: 0, cache: 0, analyzed: 1 });
  });
  await test('SPA', async () => {
    await fresh();
    await start();
    await finish(0, {});
    await wait(() => OB.ai.pendingCount() === 1);
    await page.evaluate(() => addComment());
    await sent(2);
    await page.evaluate(() => history.pushState({}, '', '/video/ai-next-fixture'));
    await wait(() => OB.ai.pendingCount() === 0);
    await finish(1, {});
    await page.waitForTimeout(2250);
    await check({ aborts: 1, pending: 0, cache: 1 });
    await finish(2);
    await done();
    await check({ pending: 0, analyzed: 2 });
  });
  await test('page cap', async () => {
    await fresh(true);
    await start();
    for (let i = 0; i < 3; i++) await finish(i);
    await done();
    await check({ sizes: [80,80,80], analyzed: 240, remaining: 20 });
    await page.evaluate(() => addComment());
    await wait(() => OB.ai.status().records === 261);
    if (await page.evaluate(() => calls.length === 4)) await finish(3);
    await done();
    await check({ sizes: [80,80,80], analyzed: 240, remaining: 21 });
    await page.evaluate(() => { window.manual = OB.ai.analyzePage(''); });
    for (let i = 3; i < 7; i++) await finish(i);
    assert.equal(await page.evaluate(async () => (await manual).ok), true);
    await check({ sizes: [80,80,80,80,80,80,21], analyzed: 261, remaining: 0 });
    await page.evaluate(() => history.pushState({}, '', '/video/ai-cap-next-fixture'));
    await finish(7);
    await done();
    await check({ sizes: [80,80,80,80,80,80,21,21], analyzed: 261 });
  });
  await test('retry invalidation', async () => {
    await fresh();
    await start();
    await finish(0, null, 503);
    await page.evaluate(() => OB.ai.prompt.updateProfile({ blockCriteria: ['重试新规则'] }));
    await page.waitForTimeout(2600);
    await check({ sizes: [1,1], pending: 0 });
    assert.equal(await page.evaluate(() => calls[1].input.ruleCatalog[0].text), '重试新规则');
    await finish(1);
    await done();
  });
  await test('partial failure and retry budget', async () => {
    await fresh(true);
    await start();
    await finish(0);
    await finish(1, null, 503);
    await finish(2, null, 503);
    await wait(() => OB.ai.status().state === 'error');
    await check({ sizes: [80,80,80], analyzed: 80 });
    await page.evaluate(() => addComment());
    await finish(3);
    await done();
    await check({ sizes: [80,80,80,80], analyzed: 160, remaining: 101 });
    const ids = await page.evaluate(() => calls.map(c => c.input.items.map(item => item.id)));
    assert.deepEqual(ids[1], ids[2]);
    assert.deepEqual(ids[1], ids[3]);
    assert.equal(new Set([...ids[0], ...ids[3]]).size, 160);
    await page.evaluate(() => addComment());
    await wait(() => OB.ai.status().records === 262);
    await check({ sizes: [80,80,80,80], analyzed: 160, remaining: 102 });
  });
  assert.deepEqual(errors, []);
}

async function main(fixtures) {
  const browser = await launchChromium({ headless: true, args: ['--disable-gpu', '--disable-background-networking'] });
  try { await suite(browser, fixtures); } finally { await browser.close(); }
}

module.exports = { main };
if (require.main === module) main(require('./ai-auto-gate.cjs')).catch(e => {
  console.error(e);
  process.exitCode = 1;
});
