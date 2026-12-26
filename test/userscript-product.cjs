/* OmniBlock userscript product regression.
 * 夹具说明：页面、provider 和 sync endpoint 全部是人工合成路由；不访问真实站点、
 * 真实模型或真实账户。覆盖 userscript 直连 API、Key/同步密文边界、账户登录同步，
 * 以及 390px/768px 窄屏触控设置面板与 AI 审核浮层。真实平板安装仍需单独记录 blocked 或 real-site verified。
 * 运行：node test/userscript-product.cjs
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { launchChromium, ROOT } = require('./runtime.cjs');

const USERSCRIPT = fs.readFileSync(path.join(ROOT, 'omniblock.user.js'), 'utf8');
const LOCAL_VERSION = (USERSCRIPT.match(/\/\/\s*@version\s+([\d.]+)/) || [, '0.0.0'])[1];
const PROVIDER_URL = 'https://provider.test/v1/chat/completions';
const SYNC_URL = 'https://sync.test';
const KEY = 'synthetic-direct-key';
const TOKEN = 'synthetic-sync-token';
const PASSPHRASE = 'synthetic-sync-passphrase';
const FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>OmniBlock userscript artificial product fixture</title></head><body>
<bili-comments id="comments"></bili-comments>
<script>
  const host = document.getElementById('comments');
  const root = host.attachShadow({ mode: 'open' });
  const renderer = document.createElement('bili-comment-renderer');
  renderer.__data = { mid: '123', member: { mid: '123', uname: '人工合成用户' } };
  const shadow = renderer.attachShadow({ mode: 'open' });
  const link = document.createElement('a'); link.className = 'user-name'; link.href = 'https://space.bilibili.com/123'; link.textContent = '人工合成用户';
  const body = document.createElement('span'); body.className = 'text'; body.textContent = '人工合成直连测试内容';
  shadow.append(link, body); root.appendChild(renderer);
</script></body></html>`;

const SHIM = `
window.__gm = {
  'omniblock:ai-direct-config:v1': JSON.stringify({ version: 2, providerUrl: '${PROVIDER_URL}', boundKey: '${KEY}' }),
  'omniblock:data:v1': JSON.stringify({ version: 1, persons: {}, settings: {
    enabled: true, hideMode: 'collapse', showHoverButton: true, showQuickBlock: false,
    showBulkBlock: true, localBackupEnabled: false, logEnabled: false,
    aiEnabled: false, aiProviderUrl: '${PROVIDER_URL}', aiProviderModel: 'synthetic-model',
    aiRules: [{ id: 'synthetic-rule', text: '直连测试规则', enabled: true }]
  } })
};
if (sessionStorage.getItem('artificial-sync-state')) {
  window.__gm = JSON.parse(sessionStorage.getItem('artificial-sync-state'));
  sessionStorage.removeItem('artificial-sync-state');
}
window.__requests = [];
window.GM_getValue = (key, fallback) => (key in window.__gm ? window.__gm[key] : fallback);
window.GM_setValue = (key, value) => { window.__gm[key] = value; };
window.GM_deleteValue = (key) => { delete window.__gm[key]; };
window.GM_addStyle = (css) => { const add = () => { const style = document.createElement('style'); style.textContent = css; const root = document.head || document.documentElement; if (root) root.appendChild(style); }; if (document.head || document.documentElement) add(); else document.addEventListener('DOMContentLoaded', add); };
window.GM_registerMenuCommand = () => {};
window.__listeners = {};
window.GM_addValueChangeListener = (k, fn) => { window.__listeners[k] = fn; };
window.GM_info = { script: { name: '本地内容过滤增强', version: '${LOCAL_VERSION}', namespace: 'https://github.com/a2787/ub-utils' } };
window.GM_xmlhttpRequest = (options) => {
  const item = { url: String(options && options.url || ''), method: options && options.method || 'GET', headers: options && options.headers || {}, data: options && options.data || '' };
  window.__requests.push(item);
  fetch(item.url, { method: item.method, headers: item.headers, body: item.data || undefined })
    .then(async (response) => ({ status: response.status, responseText: await response.text() }))
    .then((response) => { if (options.onload) options.onload(response); })
    .catch((error) => { if (options.onerror) options.onerror(error); });
  return { abort() {} };
};
window.GM_openInTab = () => {};
`;

function corsHeaders() {
  return {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
    'access-control-allow-headers': 'content-type, accept, authorization',
    'cache-control': 'no-store',
  };
}

(async () => {
  const report = { pass: [], fail: [], pageErrors: [], console: [] };
  let browser;
  try {
    browser = await launchChromium({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'] });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    page.on('pageerror', (error) => report.pageErrors.push(String(error && error.stack || error)));
    page.on('console', (message) => { if (message.type() === 'error' || message.type() === 'warning') report.console.push(message.type() + ': ' + message.text()); });
    let providerRequests = 0;
    let loginRequests = 0;
    let syncPut = null;
    await page.route('**/*', async (route) => {
      const request = route.request();
      const url = request.url();
      if (url === PROVIDER_URL || url === SYNC_URL + '/v1/auth/login' || url === SYNC_URL + '/v1/sync/state') {
        if (request.method() === 'OPTIONS') {
          await route.fulfill({ status: 204, headers: corsHeaders(), body: '' });
          return;
        }
      }
      if (url === PROVIDER_URL) {
        providerRequests++;
        let input = {};
        try {
          const body = JSON.parse(request.postData() || '{}');
          input = JSON.parse(body.messages && body.messages[1] && body.messages[1].content || '{}');
        } catch (error) { input = {}; }
        const items = (Array.isArray(input.items) ? input.items : []).map((item) => ({
          id: item.id, decision: 'block', confidence: 0.9, reason: '命中直连测试规则',
          claimType: 'policy_violation', ruleMatched: true,
          verificationStatus: 'not_applicable', verificationMethod: 'none',
          matchedRuleIds: [input.ruleCatalog.find(rule => rule.text === '直连测试规则').id],
          contextSufficiency: item.context || input.contextCatalog?.defaults ? 'sufficient' : 'not_applicable',
        }));
        await route.fulfill({
          status: 200,
          headers: { ...corsHeaders(), 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ choices: [{ message: { content: JSON.stringify({ schemaVersion: 1, items }) } }] }),
        });
        return;
      }
      if (url === SYNC_URL + '/v1/auth/login' && request.method() === 'POST') {
        loginRequests++;
        await route.fulfill({
          status: 200,
          headers: { ...corsHeaders(), 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ accessToken: TOKEN, accountId: 'acct-synthetic', username: 'synthetic-user', expiresAt: '2099-01-01T00:00:00Z' }),
        });
        return;
      }
      if (url === SYNC_URL + '/v1/sync/state' && request.method() === 'GET') {
        await route.fulfill({ status: 200, headers: { ...corsHeaders(), 'content-type': 'application/json; charset=utf-8' }, body: JSON.stringify({ revision: 0, blob: null, updatedAt: '' }) });
        return;
      }
      if (url === SYNC_URL + '/v1/sync/state' && request.method() === 'PUT') {
        try { syncPut = JSON.parse(request.postData() || '{}'); } catch (error) { syncPut = null; }
        await route.fulfill({
          status: 200,
          headers: { ...corsHeaders(), 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify({ revision: 1, updatedAt: '2099-01-01T00:00:00Z' }),
        });
        return;
      }
      if (url.startsWith('https://www.bilibili.com/')) {
        await route.fulfill({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: FIXTURE });
        return;
      }
      await route.fulfill({ status: 200, body: '' });
    });
    await page.addInitScript({ content: SHIM + '\n//# sourceURL=omniblock-userscript-product-shim.cjs' });
    await page.addInitScript({ content: '\nwindow.__OB_TEST_HOOKS__="omniblock-test-only";\n' + USERSCRIPT + '\n//# sourceURL=omniblock-userscript-product.cjs' });
    await page.goto('https://www.bilibili.com/video/userscript-product-fixture', { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!(window.OB && window.OB.ai && window.OB.sync && document.querySelector('#ob-gear')), null, { timeout: 8000 });
    await page.waitForFunction(() => !!document.querySelector('.ob-bulk[data-ob-kind="page"]'), null, { timeout: 5000 }).catch(() => {});

    const touchDock = await page.evaluate(async () => {
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const gear = document.getElementById('ob-gear');
      const fab = document.querySelector('.ob-bulk[data-ob-kind="page"]');
      if (!gear || !fab) return { gear: !!gear, fab: !!fab };
      gear.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, pointerType: 'touch', isPrimary: true }));
      gear.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, composed: true, pointerType: 'touch', isPrimary: true }));
      await sleep(80);
      const dock = {
        touch: document.documentElement.getAttribute('data-ob-touch'),
        state: document.documentElement.getAttribute('data-ob-dock'),
        gearHeight: Math.round(gear.getBoundingClientRect().height),
        fabVisibility: getComputedStyle(fab).visibility,
        fabPointerEvents: getComputedStyle(fab).pointerEvents,
      };
      fab.click();
      await sleep(160);
      const popup = !!document.querySelector('#ob-content-manager, #ob-comment-manager, #ob-bulk-scope');
      document.querySelector('#ob-content-manager .ob-content-close, #ob-comment-manager .ob-cm-close, #ob-dm-manager .ob-dm-close, #ob-bulk-scope .ob-bs-no')?.click();
      await sleep(80);
      gear.click();
      await sleep(80);
      const settings = !!document.getElementById('ob-panel');
      document.getElementById('ob-panel')?.querySelector('.ob-close')?.click();
      return { gear: true, fab: true, dock, popup, settings };
    });
    assert.ok(touchDock.gear && touchDock.fab && touchDock.dock.touch === '1' && touchDock.dock.state === 'expanded'
      && touchDock.dock.gearHeight >= 44 && touchDock.dock.fabVisibility === 'visible'
      && touchDock.dock.fabPointerEvents === 'auto' && touchDock.popup && touchDock.settings, JSON.stringify(touchDock));
    report.pass.push('touch fixture reaches the page content popup and settings without hover');

    const direct = await page.evaluate(async (expectedKey) => {
      window.OB.Store.setSetting('aiEnabled', true);
      const before = window.__requests.length;
      const result = await window.OB.ai.analyzePage('直连测试规则');
      const request = (window.__requests || []).slice(before).find((item) => item.url.includes('/v1/chat/completions')) || null;
      const status = window.OB.ai.status();
      const requestText = String(request && request.data || '');
      return {
        result,
        status,
        request,
        requestText,
        windowExposure: Object.keys(window).some((key) => {
          if (key === '__gm' || key === '__requests') return false;
          try { return JSON.stringify(window[key]).includes(expectedKey); } catch (error) { return false; }
        }),
        storeExport: window.OB.Store.exportJSON(),
        promptExport: window.OB.promptSystem.exportJSON(),
        syncState: JSON.stringify(window.OB.sync.collectState()),
      };
      }, KEY);
    assert.ok(direct.result && direct.result.ok, JSON.stringify(direct.result));
    assert.strictEqual(direct.status.mode, 'direct');
    assert.strictEqual(direct.status.gatewayConfigured, false);
    assert.strictEqual(direct.status.providerConfigured, true);
    assert.strictEqual(direct.status.keyConfigured, true);
    assert.ok(direct.request && direct.request.headers && direct.request.headers.Authorization === 'Bearer ' + KEY, JSON.stringify(direct.request));
    assert.ok(!direct.requestText.includes(KEY), 'request body contains API Key');
    assert.strictEqual(direct.windowExposure, false, 'page global contains API Key');
    assert.ok(!direct.storeExport.includes(KEY), 'Store export contains API Key');
    assert.ok(!direct.promptExport.includes(KEY), 'prompt export contains API Key');
    assert.ok(!direct.syncState.includes(KEY), 'sync state contains API Key');
    assert.ok(providerRequests >= 1, 'provider route was not called');
    report.pass.push('userscript direct API uses the device Key only in Authorization and excludes it from body/exports/sync state');

    const settings = await page.evaluate(() => {
      window.OB.openOptions();
      const panel = document.querySelector('#ob-panel');
      const box = panel && panel.querySelector('.ob-box');
      const visibleButtons = panel ? Array.from(panel.querySelectorAll('button')).filter((button) => button.getClientRects().length) : [];
      return {
        panel: !!panel,
        syncForm: !!(panel && panel.querySelector('#ob-sync-form')) || !!(panel && panel.querySelector('#ob-sync-endpoint')),
        fields: panel ? ['#ob-sync-endpoint', '#ob-sync-username', '#ob-sync-password', '#ob-sync-passphrase'].every((selector) => !!panel.querySelector(selector)) : false,
        buttons: panel ? ['#ob-sync-register', '#ob-sync-login', '#ob-sync-now', '#ob-sync-logout'].every((selector) => !!panel.querySelector(selector)) : false,
        noGatewayText: !String(panel && panel.textContent || '').includes('网关'),
        noHorizontalOverflow: !!(box && box.scrollWidth <= box.clientWidth + 1 && panel.scrollWidth <= panel.clientWidth + 1),
        touchTargets: visibleButtons.every((button) => button.getBoundingClientRect().height >= 40),
        buttonSizes: visibleButtons.map((button) => ({ id: button.id, className: button.className, height: Math.round(button.getBoundingClientRect().height) })),
        safeAreaRule: Array.from(document.querySelectorAll('style')).some((style) => style.textContent.includes('safe-area-inset')),
      };
    });
    assert.ok(settings.panel && settings.syncForm && settings.fields && settings.buttons, JSON.stringify(settings));
    assert.ok(settings.noGatewayText && settings.noHorizontalOverflow && settings.touchTargets && settings.safeAreaRule, JSON.stringify(settings));
    await page.setViewportSize({ width: 768, height: 1024 });
    const tabletLayout = await page.evaluate(() => {
      const panel = document.querySelector('#ob-panel');
      const box = panel && panel.querySelector('.ob-box');
      const buttons = panel ? Array.from(panel.querySelectorAll('button')).filter((button) => button.getClientRects().length) : [];
      const gear = document.getElementById('ob-gear');
      const fab = document.querySelector('.ob-bulk[data-ob-kind="page"]');
      return {
        panel: !!panel,
        noHorizontalOverflow: !!(panel && box && panel.scrollWidth <= panel.clientWidth + 1 && box.scrollWidth <= box.clientWidth + 1),
        touchTargets: buttons.length > 0 && buttons.every((button) => button.getBoundingClientRect().height >= 44),
        gearHeight: gear && Math.round(gear.getBoundingClientRect().height),
        fabReachable: !!(fab && getComputedStyle(fab).visibility === 'visible' && getComputedStyle(fab).pointerEvents === 'auto'),
      };
    });
    assert.ok(tabletLayout.panel && tabletLayout.noHorizontalOverflow && tabletLayout.touchTargets
      && tabletLayout.gearHeight >= 44 && tabletLayout.fabReachable, JSON.stringify(tabletLayout));
    await page.waitForSelector('#ob-ai-review .ob-ai-confirm', { timeout: 5000 });
    const reviewTouch = await page.evaluate(() => {
      const overlay = document.querySelector('#ob-ai-review');
      const buttons = overlay ? Array.from(overlay.querySelectorAll('button')).filter((button) => button.getClientRects().length) : [];
      return {
        overlay: !!overlay,
        candidates: overlay ? overlay.querySelectorAll('.ob-ai-candidate').length : 0,
        heights: buttons.map((button) => Math.round(button.getBoundingClientRect().height)),
      };
    });
    assert.ok(reviewTouch.overlay && reviewTouch.candidates >= 1 && reviewTouch.heights.length >= 4
      && reviewTouch.heights.every((height) => height >= 44), JSON.stringify(reviewTouch));
    await page.evaluate(() => window.OB.ai.closeReview());
    await page.setViewportSize({ width: 390, height: 844 });
    report.pass.push('390px/768px touch fixture has the account sync form, no gateway UI, safe-area CSS, no horizontal overflow and reachable controls');
    report.pass.push('AI review overlay renders a provider candidate and keeps all buttons at 44px touch targets at 768px');

    await page.evaluate(() => window.OB.openOptions());
    await page.evaluate((provider) => window.OB.openContentManager(window.OB.adapters.bilibili, 'ai'), PROVIDER_URL);
    await page.waitForSelector('#ob-content-manager .ob-ai-provider', { timeout: 5000 });
    const aiUi = await page.evaluate(() => ({
      manager: !!document.querySelector('#ob-content-manager'),
      provider: !!document.querySelector('#ob-content-manager .ob-ai-provider'),
      mode: !!document.querySelector('#ob-content-manager #ob-ai-mode'),
      gateway: !!document.querySelector('#ob-content-manager .ob-ai-gateway'),
      keyStatus: document.querySelector('#ob-content-manager #ob-ai-key-status') && document.querySelector('#ob-content-manager #ob-ai-key-status').textContent,
      text: document.querySelector('#ob-content-manager').textContent,
      managerNoHorizontalOverflow: (() => {
        const manager = document.querySelector('#ob-content-manager');
        const box = manager && manager.querySelector('.ob-content-box');
        return !!(manager && box && manager.scrollWidth <= manager.clientWidth + 1 && box.scrollWidth <= box.clientWidth + 1);
      })(),
      managerTouchTargets: (() => {
        const manager = document.querySelector('#ob-content-manager');
        const buttons = manager ? Array.from(manager.querySelectorAll('button')).filter((button) => button.getClientRects().length) : [];
        return buttons.length > 0 && buttons.every((button) => button.getBoundingClientRect().height >= 40);
      })(),
    }));
    assert.ok(aiUi.manager && aiUi.provider && !aiUi.mode && !aiUi.gateway && /本机 Key/.test(aiUi.keyStatus || '')
      && !aiUi.text.includes('网关') && aiUi.managerNoHorizontalOverflow && aiUi.managerTouchTargets, JSON.stringify(aiUi));
    report.pass.push('AI settings expose only provider URL/model and local Key controls');

    const connectionTest = await page.evaluate(async () => {
      const button = document.querySelector('#ob-content-manager #ob-ai-test-connection');
      const status = document.querySelector('#ob-content-manager #ob-ai-test-status');
      if (!button || !status) return { present: false };
      button.click();
      for (let i = 0; i < 50 && !/连接|失败|地址|Key|模型/.test(status.textContent || ''); i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      for (let i = 0; i < 50 && /正在发送/.test(status.textContent || ''); i++) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      return { present: true, state: status.dataset.state || '', text: status.textContent || '' };
    });
    assert.ok(connectionTest.present && connectionTest.state === 'ok'
      && /连接成功/.test(connectionTest.text), JSON.stringify(connectionTest));
    report.pass.push('AI settings 测试连接 button sends a minimal request and reports success with latency');

    const sync = await page.evaluate(async (args) => {
      if (!window.OB.Store.addIdentities(['x:handle:syncseed'], '人工合成同步身份').persisted) throw new Error('synthetic seed unavailable');
      const login = await window.OB.sync.login({ endpoint: args.endpoint, username: 'synthetic-user', password: 'synthetic-account-password' });
      const result = await window.OB.sync.synchronize(args.passphrase);
      const local = window.__gm['omniblock:sync-local:v1'] || '';
      const auth = window.__gm['omniblock:sync-auth:v1'] || '';
      return {
        login,
        result,
        status: window.OB.sync.status(),
        local,
        auth,
      };
    }, { endpoint: SYNC_URL, passphrase: PASSPHRASE });
    assert.strictEqual(loginRequests, 1);
    assert.ok(sync.login && sync.login.accountId);
    assert.ok(sync.result && sync.result.ok && sync.result.revision === 1, JSON.stringify(sync));
    assert.ok(sync.status.loggedIn && sync.status.localRevision > 0, JSON.stringify(sync.status));
    assert.ok(syncPut && syncPut.blob && syncPut.blob.format === 'omniblock.sync-envelope', JSON.stringify(syncPut));
    const opaque = JSON.stringify(syncPut.blob);
    assert.ok(!opaque.includes(KEY) && !opaque.includes(PASSPHRASE) && !opaque.includes('synthetic-account-password') && !opaque.includes(TOKEN), 'sync blob contains a secret');
    assert.ok(!sync.local.includes(KEY) && !sync.local.includes(PASSPHRASE) && !sync.local.includes(TOKEN), 'local sync cursor contains a secret');
    assert.ok(sync.auth.includes(TOKEN), 'auth token was not kept in its separate local auth record');
    report.pass.push('userscript account sync encrypts the document client-side and keeps passphrase/token/Key outside the sync blob');
    // OB-STORE-002。独立键的故障要在首次网络请求前被发现，保留原文，不能当成空账本自动初始化。
    const inputs = await page.evaluate(async passphrase => {
      const profile = 'omniblock:ai-prompt-profile:v1', feedback = 'omniblock:ai-feedback:v1';
      const cursor = 'omniblock:sync-local:v1';
      const saved = { ...window.__gm };
      const cases = [
        [profile, '{'], [feedback, '{"schemaVersion":999,"events":[]}'], [cursor, '{'],
        [cursor, '{"version":1,"document":{}}'],
        [profile, JSON.stringify({ ...JSON.parse(saved[profile]), meta: { revision: 999 } }), true],
        [feedback, saved[feedback], false, true],
      ];
      const results = [];
      for (const [key, raw, delayed, readFailure] of cases) {
        const get = window.GM_getValue, set = window.GM_setValue;
        let writes = 0;
        window.GM_getValue = (name, fallback) => {
          if (readFailure && name === key) throw new Error('synthetic GM read failure');
          return get(name, fallback);
        };
        window.GM_setValue = (name, next) => { if (name === key) writes++; set(name, next); };
        window.__gm[key] = raw;
        const before = window.__requests.length;
        if (!delayed) window.__listeners[key]?.(key, saved[key], raw, true);
        window.OB.ai.prompt.status();
        let code = '';
        try { await window.OB.sync.synchronize(passphrase); } catch (e) { code = e.code; }
        results.push({ code, writes, preserved: window.__gm[key] === raw, requests: window.__requests.length - before });
        window.GM_getValue = get;
        window.GM_setValue = set;
        Object.assign(window.__gm, saved);
        for (const name of [profile, feedback]) window.__listeners[name]?.(name, raw, saved[name], true);
        window.OB.ai.prompt.status();
      }
      return results;
    }, PASSPHRASE);
    assert.deepEqual(inputs, Array.from({ length: 6 }, () => ({ code: 'storage', writes: 0, preserved: true, requests: 0 })));
    report.pass.push('unreadable, unknown or stale local prompt, feedback and sync baseline block synchronization before GET');
    const syncRace = await page.evaluate(async (passphrase) => {
      const key = 'omniblock:ai-prompt-profile:v1';
      const old = window.__gm[key], changed = JSON.parse(old);
      changed.profile.blockCriteria = ['人工合成的新规则'];
      const current = JSON.stringify(changed);
      const before = window.__requests.length;
      // synchronize 先发出合成 GET，在异步响应前模拟另一页更改个人规则。
      const pending = window.OB.sync.synchronize(passphrase);
      window.__gm[key] = current;
      window.__listeners[key](key, old, current, true);
      let error = '';
      try { await pending; } catch (e) { error = e.code; }
      const calls = window.__requests.slice(before).map(request => request.method);
      const result = { calls, error, preserved: window.__gm[key] === current };
      const next = { ...window.__gm };
      delete next['omniblock:data:v1'];
      delete next['omniblock:backup:v1'];
      sessionStorage.setItem('artificial-sync-state', JSON.stringify(next));
      return result;
    }, PASSPHRASE);
    // OB-STORE-002，人工合成外部变更。读坏的名单不能变成同步删除或通过网络传播。
    const refused = await page.evaluate(async (passphrase) => {
      const key = 'omniblock:data:v1';
      const old = window.__gm[key];
      const before = window.__requests.length;
      window.__gm[key] = '{';
      window.__listeners[key](key, old, window.__gm[key], true);
      let error = '';
      try { await window.OB.sync.synchronize(passphrase); } catch (e) { error = e.code; }
      return { error, requests: window.__requests.length - before, untouched: window.__gm[key] === '{' };
    }, PASSPHRASE);
    assert.deepEqual(refused, { error: 'storage', requests: 0, untouched: true });
    report.pass.push('unreadable list blocks sync before any request');
    // 模拟用户之前同步过，但主键和备份单独丢失，不能据此向服务端传播删除。
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.OB?.sync);
    const missing = await page.evaluate(async (passphrase) => {
      const before = window.__requests.length;
      const baseline = JSON.parse(window.__gm['omniblock:sync-local:v1']).document.records.persons;
      const seeded = Object.values(baseline || {}).some(record => !record.tombstone);
      const saved = window.OB.Store.setSetting('skipCap', 12);
      let error = '';
      try { await window.OB.sync.synchronize(passphrase); } catch (e) { error = e.code; }
      return { seeded, error, requests: window.__requests.length - before, saved,
        untouched: !('omniblock:data:v1' in window.__gm) };
    }, PASSPHRASE);
    assert.deepEqual({ syncRace, missing }, {
      syncRace: { calls: ['GET'], error: 'storage', preserved: true },
      missing: { seeded: true, error: 'storage', requests: 0, saved: false, untouched: true },
    });
    report.pass.push('sync detects changed prompts during GET and refuses missing main data on reload');

    await require('./ai-endpoint.cjs').suite(browser);
    await browser.close();
  } catch (error) {
    report.fail.push(String(error && error.stack || error));
    if (browser) { try { await browser.close(); } catch (closeError) {} }
  }
  console.log('==== OmniBlock userscript product regression ====');
  console.log('FIXTURE: artificial Bilibili document, synthetic provider and sync endpoint');
  console.log('PASS:', report.pass.length); report.pass.forEach((item) => console.log('  ✅', item));
  console.log('FAIL:', report.fail.length); report.fail.forEach((item) => console.log('  ❌', item));
  console.log('PAGEERRORS:', JSON.stringify(report.pageErrors));
  console.log('CONSOLE:', JSON.stringify(report.console));
  const ok = report.fail.length === 0 && report.pageErrors.length === 0 && report.console.length === 0;
  console.log(ok ? '\nRESULT: STRUCTURE REGRESSION PASSED' : '\nRESULT: STRUCTURE REGRESSION FAILED');
  process.exitCode = ok ? 0 : 1;
})().catch((error) => { console.error('HARNESS ERROR:', error && error.stack || error); process.exitCode = 2; });
