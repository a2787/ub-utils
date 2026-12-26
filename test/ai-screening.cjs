/* OmniBlock AI 智能屏蔽第一阶段回归测试。
 * 夹具说明：评论 Shadow DOM 结构是人工合成，但节点形态沿用已有 B站评论适配器契约；
 * 本测试不连接真实模型，使用 Playwright route 模拟用户配置的 OpenAI-compatible API。
 * 覆盖：默认配置入口、userscript API 直连、请求不含身份键、AI 建议多选确认、
 * 无可靠身份候选不可执行、页面附加规则、名单持久化、评论晚到后的增量分析，
 * 以及后续弹幕数据段触发的增量分析、累计计数和 B站嵌套评论滚动/点击后的增量分析，
 * 以及 AI 弹幕确认的即时关闭、基础 hash 先落盘、后台 UID 补充和分段耗时日志。
 * 运行：node test/ai-screening.cjs
 */
const { launchChromium, ROOT } = require('./runtime.cjs');
const fs = require('fs');
const assert = require('node:assert/strict');
const path = require('path');

const USERSCRIPT = fs.readFileSync(path.join(ROOT, 'omniblock.user.js'), 'utf8');
const DEV_EXTENSION_BUILDER = fs.readFileSync(path.join(ROOT, 'test', 'build-dev-extension.cjs'), 'utf8');
const LOCAL_VERSION = (USERSCRIPT.match(/\/\/\s*@version\s+([\d.]+)/) || [, '0.0.0'])[1];
const PROVIDER_URL = 'http://127.0.0.1:4000/v1/chat/completions';

const SHIM = `
window.__gm = { 'omniblock:ai-direct-config:v1': JSON.stringify({ version: 2, providerUrl: '${PROVIDER_URL}', boundKey: 'synthetic-direct-key' }), 'omniblock:data:v1': JSON.stringify({
  version: 1, persons: {}, settings: {
    enabled: true, hideMode: 'collapse', showHoverButton: true, showQuickBlock: false,
    showBulkBlock: true, localBackupEnabled: false, logEnabled: true,
    aiEnabled: true, aiAutoAnalyze: true, aiProviderUrl: '${PROVIDER_URL}', aiProviderModel: 'omni-default',
    aiRules: [{ id: 'ai-rule-repro', text: '不许引战', enabled: true }]
  }
}) };
window.__writes = 0;
window.GM_getValue = (k, d) => (k in window.__gm ? window.__gm[k] : d);
window.GM_setValue = (k, v) => { window.__gm[k] = v; if (k === 'omniblock:data:v1') window.__writes++; };
window.GM_deleteValue = (k) => { delete window.__gm[k]; };
window.GM_addStyle = (css) => { const add=()=>{ const s=document.createElement('style'); s.textContent=css; (document.head||document.documentElement).appendChild(s); }; if(document.head||document.documentElement) add(); else document.addEventListener('DOMContentLoaded', add); };
window.__aiMenus = new Map();
window.GM_registerMenuCommand = (name, callback) => { window.__aiMenus.set(name, callback); };
window.GM_addValueChangeListener = () => {};
window.GM_info = { script: { name: '本地内容过滤增强', version: '${LOCAL_VERSION}', namespace: 'https://github.com/a2787/ub-utils' } };
window.__aiBodies = [];
window.__cardCalls = [];
window.GM_xmlhttpRequest = (opts) => {
  const requestUrl = String(opts && opts.url || '');
  if (requestUrl.includes('api.bilibili.com/x/web-interface/card')) {
    let uid = '';
    try { uid = new URL(requestUrl).searchParams.get('mid') || ''; } catch (error) {}
    window.__cardCalls.push(uid);
    const respond = () => {
      const cards = {
        '33': { mid: '33', name: 'AI Danmaku User', level_info: { current_level: 5 } },
        '222': { mid: '222', name: 'AI Paused User', level_info: { current_level: 5 } },
        '1001': { mid: '1001', name: 'AI Route User', level_info: { current_level: 5 } },
      };
      const card = cards[uid] || null;
      if (opts.onload) opts.onload({ status: 200, responseText: JSON.stringify(card
        ? { code: 0, data: { card } }
        : { code: -404, data: null }) });
    };
    // OB-UI-005 人工合成迟到回调：即使收到 abort，仍由测试主动交付一次。
    if (window.__holdCard && uid === '33') window.__releaseCard = respond;
    else setTimeout(respond, Math.max(0, Number(window.__cardDelayMs) || 0));
    return { abort() {} };
  }
  try { window.__aiBodies.push(JSON.parse(opts.data || '{}')); } catch (error) {}
  fetch(opts.url, { method: opts.method || 'GET', headers: opts.headers || {}, body: opts.data || undefined })
    .then(async (response) => ({ status: response.status, responseText: await response.text() }))
    .then((response) => { if (opts.onload) opts.onload(response); })
    .catch((error) => { if (opts.onerror) opts.onerror(error); });
  return { abort() {} };
};
window.GM_openInTab = () => {};
`;

function varint(value) {
  const out = [];
  let n = value >>> 0;
  while (n > 127) { out.push((n & 127) | 128); n >>>= 7; }
  out.push(n); return out;
}
function fieldText(number, value) {
  const body = Array.from(Buffer.from(value, 'utf8'));
  return [...varint((number << 3) | 2), ...varint(body.length), ...body];
}
function fieldVarint(number, value) { return [...varint(number << 3), ...varint(value)]; }
const AI_DM_SEGMENT = Buffer.from([
  ...varint(10),
  ...varint(fieldVarint(2, 1000).length + fieldText(6, '0a6216d9').length + fieldText(7, 'AI弹幕拉踩内容').length),
  ...fieldVarint(2, 1000), ...fieldText(6, '0a6216d9'), ...fieldText(7, 'AI弹幕拉踩内容'),
]);
const AI_DM_SEGMENT_ROUTE = Buffer.from([
  ...varint(10),
  ...varint(fieldVarint(2, 3000).length + fieldText(6, 'c3209381').length + fieldText(7, 'AI弹幕路由拉踩内容').length),
  ...fieldVarint(2, 3000), ...fieldText(6, 'c3209381'), ...fieldText(7, 'AI弹幕路由拉踩内容'),
]);

const FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><title>B站 AI 人工合成回归页</title></head><body>
<script>window.__INITIAL_STATE__ = { videoData: { aid: '12345', cid: '67890' } };</script>
<bili-comments id="comments"></bili-comments>
<script>
  const comments = document.getElementById('comments');
  const root = comments.attachShadow({ mode: 'open' });
  function makeComment(mid, name, text, withIdentity = true) {
    const renderer = document.createElement('bili-comment-renderer');
    if (withIdentity) renderer.__data = { mid: String(mid), member: { mid: String(mid), uname: name } };
    const shadow = renderer.attachShadow({ mode: 'open' });
    if (withIdentity) {
      const link = document.createElement('a'); link.className = 'user-name';
      link.href = 'https://space.bilibili.com/' + mid; link.textContent = name;
      shadow.appendChild(link);
    }
    const body = document.createElement('span'); body.className = 'text'; body.textContent = text;
    shadow.appendChild(body);
    return renderer;
  }
  // 延迟挂载用于回归“评论晚于首轮自动分析”时的有界重试。
  setTimeout(() => root.append(
    makeComment(123, '人工合成用户甲', '这是一条引战内容'),
    makeComment(321, '人工合成用户丁', '这是另一条引战内容'),
    makeComment(456, '人工合成用户乙', '这是一条正常内容'),
    makeComment(789, '人工合成用户丙', '这是一条拉踩内容'),
    makeComment('', '', '这是一条没有可靠身份的引战内容', false)
  ), 1650);
</script>
</body></html>`;

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

// 名单和 UID 回归必须由用户明确选择全局，不能依赖审核默认值。
async function selectGlobalRows(page) {
  const rows = page.locator('#ob-ai-review .ob-ai-candidate');
  for (const row of await rows.all()) {
    const box = row.locator('input[type="checkbox"]');
    if (await box.isDisabled()) continue;
    await box.check({ timeout: 3000 });
    await row.locator('.ob-ai-candidate-scope').selectOption('global', { timeout: 3000 });
  }
}

// 独立 GM，手动重审同一评论节点，避免把浮条队列移除当作反馈识别。
async function checkReviewFeedback(page, withWork) {
  await page.goto('https://www.bilibili.com/video/ai-screening-fixture');
  await page.waitForFunction(() => !!window.OB?.ai, null, { timeout: 5000 });
  await page.evaluate(work => {
    window.OB.Store.setSetting('aiAutoAnalyze', false);
    if (work) {
      const title = document.createElement('h1');
      title.className = 'video-title';
      title.textContent = '人工合成作品标题';
      document.body.prepend(title);
    }
  }, withWork);
  await page.waitForFunction(() => document.getElementById('comments').shadowRoot
    .querySelectorAll('bili-comment-renderer').length === 5, null, { timeout: 5000 });
  if (!withWork) {
    const legacy = await page.evaluate(async () => {
      const result = await window.OB.ai.analyzePage('人工合成旧协议负例');
      return [result.ok, result.candidates?.length, window.OB.ai.status().deferred,
        !!document.querySelector('#ob-ai-review'), Object.keys(JSON.parse(window.__gm['omniblock:data:v1']).persons).length];
    });
    assert.deepEqual(legacy, [true, 0, 3, false, 0], '无语境旧协议缺少规则 ID 必须延后');
  }
  const analyze = () => page.evaluate(async () => (await window.OB.ai.analyzePage('')).ok);
  const row = page.locator('#ob-ai-review .ob-ai-candidate').filter({ hasText: '这是一条引战内容' });
  const state = () => row.evaluate(node => {
    const box = node.querySelector('input[type="checkbox"]');
    const events = window.OB.ai.prompt.getFeedback(500).filter(e => e.source === 'ai_rejected' && e.label === 'negative');
    return {
      disabled: box.disabled, checked: box.checked, scope: node.querySelector('.ob-ai-candidate-scope').value,
      pressed: node.querySelector('.ob-ai-reject').getAttribute('aria-pressed'), feedbackIds: events.map(e => e.id),
      persons: Object.keys(JSON.parse(window.__gm['omniblock:data:v1']).persons).length,
    };
  });
  const defaults = { disabled: false, checked: withWork, scope: withWork ? 'current' : '',
    pressed: 'false', feedbackIds: [], persons: 0 };
  assert.equal(await analyze(), true);
  assert.deepEqual(await state(), defaults);
  await row.locator('.ob-ai-reject').click();
  await page.locator('#ob-ai-feedback .ob-ai-feedback-skip').click();
  const recorded = await state();
  assert.equal(recorded.feedbackIds.length, 1);
  assert.deepEqual(recorded, { ...defaults, disabled: true, checked: false, pressed: 'true', feedbackIds: recorded.feedbackIds });
  await page.evaluate(() => window.OB.ai.closeReview());
  assert.equal(await analyze(), true);
  assert.deepEqual(await state(), recorded, '重审同一容器应识别原反馈');
  await row.locator('.ob-ai-reject').click();
  assert.deepEqual(await state(), defaults, '撤销应恢复原默认范围和勾选状态');
  if (!withWork) {
    await row.locator('input[type="checkbox"]').check();
    await page.locator('#ob-ai-review .ob-ai-confirm').click();
    assert.equal(await page.locator('#ob-ai-review').count(), 1, '只勾选未选范围时必须留在审核');
    assert.deepEqual(await state(), { ...defaults, checked: true }, '未选范围不能写入名单');
  }
}

// 复用 AI-20/22 的人工合成弹幕和卡片。每例重载独立 GM。
async function prepareUndoReview(page, mixed = false) {
  await page.goto('https://www.bilibili.com/video/ai-screening-fixture');
  await page.waitForFunction(() => !!window.OB?.ai, null, { timeout: 5000 });
  await page.evaluate(async () => {
    window.OB.Store.setSetting('aiAutoAnalyze', false);
    window.__holdCard = true;
    const response = await fetch('https://api.bilibili.com/x/v2/dm/web/seg.so?type=1&oid=67890&segment_index=1');
    await response.arrayBuffer();
  });
  await page.waitForFunction(() => window.OB.adapters.bilibili.collectAIRecords(document)
    .some(item => item.kind === 'danmaku' && item.text === 'AI弹幕拉踩内容'), null, { timeout: 5000 });
  if (mixed) {
    await page.evaluate(() => {
      const title = document.createElement('h1');
      title.className = 'video-title';
      title.textContent = '人工合成作品标题';
      document.body.prepend(title);
    });
    await page.locator('bili-comment-renderer').first().waitFor({ state: 'attached', timeout: 5000 });
  }
  await page.evaluate(async () => { await window.OB.ai.analyzePage('不许拉踩'); });
  const rows = page.locator('#ob-ai-review .ob-ai-candidate');
  const dm = rows.filter({ hasText: 'AI弹幕拉踩内容' });
  await dm.waitFor({ timeout: 5000 });
  await rows.evaluateAll((nodes, includeComment) => {
    for (const row of nodes) {
      const box = row.querySelector('input[type="checkbox"]');
      const selected = row.textContent.includes('AI弹幕拉踩内容')
        || (includeComment && row.textContent.includes('这是一条引战内容'));
      if (box && box.checked !== selected) box.click();
    }
  }, mixed);
  await dm.locator('.ob-ai-candidate-scope').selectOption('global', { timeout: 3000 });
  if (mixed) {
    const comment = rows.filter({ hasText: '这是一条引战内容' });
    await comment.locator('.ob-ai-candidate-scope').selectOption('current', { timeout: 3000 });
    assert.equal(await rows.locator('input[type="checkbox"]:checked').count(), 2);
  }
}

const releaseCard = page => page.evaluate(() => {
  const respond = window.__releaseCard;
  window.__releaseCard = null;
  respond();
});

async function checkGlobalUndo(page, mode) {
  await prepareUndoReview(page);
  const snapshot = () => page.evaluate(() => ({
    hash: window.OB.Index.isBlocked('bili:dmhash:0a6216d9'),
    uid: window.OB.Index.isBlocked('bili:uid:33'),
    persons: Object.keys(JSON.parse(window.__gm['omniblock:data:v1']).persons).length,
    jobs: window.OB.ai.status().background.total,
    bar: !!document.querySelector('#ob-ai-background-status .ob-ai-background-undo'),
    history: window.OB.recentActions.list().map(entry => entry.type),
  }));
  const before = await snapshot();
  await page.locator('#ob-ai-review .ob-ai-confirm').click({ timeout: 3000 });
  await page.waitForFunction(() => typeof window.__releaseCard === 'function', null, { timeout: 5000 });
  const pending = await snapshot();
  const release = () => releaseCard(page);
  if (mode === 'completed') {
    await release();
    await page.waitForFunction(() => window.OB.ai.status().background.total === 0
      && window.OB.Index.isBlocked('bili:uid:33'), null, { timeout: 5000 });
  }
  const ready = mode === 'completed' ? await snapshot() : pending;
  let undone = true;
  if (mode === 'bar') {
    await page.locator('#ob-ai-background-status .ob-ai-background-undo').click({ timeout: 3000 });
  } else {
    undone = await page.evaluate(() => window.OB.recentActions.undoLast().ok);
  }
  const immediate = await snapshot();
  if (mode !== 'completed') await release();
  await sleep(350);
  const after = await snapshot();
  const replay = await page.evaluate(() => window.OB.recentActions.undoLast().ok);
  const empty = s => !s.hash && !s.uid && !s.persons && !s.jobs && !s.bar && !s.history.length;
  if (!empty(before) || !pending.hash || pending.uid || pending.jobs !== 1 || !pending.bar
    || pending.history.length !== 1 || pending.history[0] !== 'ai'
    || !ready.hash || ready.uid !== (mode === 'completed') || !undone
    || !empty(immediate) || !empty(after) || replay) {
    throw new Error(JSON.stringify({ before, pending, ready, undone, immediate, after, replay }));
  }
}

// OB-UI-006 人工合成。B 只限当前作品，H 全局。旧 hash 来自另一段弹幕。
// 若审核期间 H 本身已被独立屏蔽，确认时的内容复核会拒绝整批，不绕过该保护。
async function checkMixedUndo(page, mode) {
  const completed = mode === 'completed';
  const hash = 'bili:dmhash:0a6216d9', uid = 'bili:uid:33';
  const oldHash = mode === 'stale' ? hash : 'bili:dmhash:c3209381';
  const comment = page.locator('bili-comment-renderer').filter({ hasText: '这是一条引战内容' });
  const rows = page.locator('#ob-recent-actions .ob-recent-item');
  await prepareUndoReview(page, true);
  await comment.waitFor({ state: 'visible', timeout: 3000 });
  const owner = await page.evaluate(key => {
    window.OB.Store.addIdentityGroups([{ keys: [key], label: '人工合成旧身份' }]);
    return window.OB.Store.identityOwner(key);
  }, oldHash);
  assert.ok(owner);
  await page.locator('#ob-ai-review .ob-ai-confirm').click({ timeout: 3000 });

  const snapshot = () => page.evaluate(old => {
    const { ai, Index, recentActions } = window.OB;
    const persons = JSON.parse(window.__gm['omniblock:data:v1']).persons;
    return {
      keys: Object.values(persons).flatMap(p => p.identities).sort(),
      oldOwner: window.OB.Store.identityOwner(old), persons: Object.keys(persons).length,
      blocked: [...new Set([old, 'bili:dmhash:0a6216d9', 'bili:uid:33', 'bili:uid:123'])].filter(key => Index.isBlocked(key)).sort(),
      scoped: ai.scopedBlocks.snapshot().length, jobs: ai.status().background.total,
      history: JSON.parse(window.__gm['omniblock:recent-actions:v1'] || '[]'),
      list: recentActions.list(),
    };
  }, oldHash);
  const expected = { keys: [oldHash], oldOwner: owner, persons: 1,
    blocked: [oldHash], scoped: 0, jobs: 0, history: [], list: [] };
  if (mode === 'stale') {
    assert.match(await page.locator('#ob-toast').innerText({ timeout: 3000 }), /原文或语境已变化/);
    assert.deepEqual(await snapshot(), expected);
    assert.equal(await comment.getAttribute('data-ob-blocked'), null);
    assert.equal(await page.evaluate(() => window.OB.recentActions.undoLast().ok), false);
    assert.deepEqual(await snapshot(), expected);
    return;
  }
  await page.waitForFunction(() => typeof window.__releaseCard === 'function', null, { timeout: 5000 });
  let actionId;
  const views = [];
  async function checkAction(linked) {
    const state = await snapshot();
    const added = linked ? [hash, uid] : [hash];
    assert.deepEqual(state.keys, [oldHash, ...added].sort());
    assert.deepEqual(state.blocked, state.keys);
    assert.equal(state.persons, 2);
    assert.equal(state.oldOwner, owner);
    assert.equal(state.jobs, linked ? 0 : 1);
    assert.equal(state.scoped, 1);
    assert.equal(await comment.getAttribute('data-ob-blocked'), '1');
    assert.equal(state.history.length, 1);
    const [saved] = state.history;
    assert.deepEqual(Object.keys(saved).sort(), ['addedKeys', 'at', 'id', 'label', 'owners', 'platform', 'type']);
    assert.doesNotMatch(saved.label, /人工合成用户甲|这是一条引战内容|bili:uid:123|scope-\d+/);
    assert.deepEqual(saved.addedKeys, added);
    assert.deepEqual(saved.owners, await page.evaluate(keys => keys.map(key => window.OB.Store.identityOwner(key)), added));
    assert.equal(saved.id, state.list[0]?.id);
    assert.equal(state.list.length, 1, '同次审核只有一条可撤销操作');
    const [entry] = state.list;
    assert.equal(entry.type, 'ai');
    assert.deepEqual(entry.addedKeys, added);
    if (actionId) assert.equal(entry.id, actionId, 'UID 补充应沿用同一操作');
    actionId = entry.id;
    await page.evaluate(() => window.OB.openOptions());
    assert.deepEqual(await rows.evaluateAll(items => items.map(item => item.dataset.recentId)), [actionId]);
    assert.equal(await rows.locator('.ob-recent-undo').count(), 1);
    views.push({ scopedCount: entry.scopedCount, text: await rows.innerText() });
  }
  await checkAction(false);
  const persistedText = await page.evaluate(() => ({
    samples: window.OB.ruleSamples.list('bili').map(item => item.text),
    confirmed: window.OB.ai.prompt.getFeedback(500).filter(item => item.label === 'positive').map(item => item.text),
    localFeedback: window.OB.ai.prompt.getFeedback(500).some(item => item.text === '这是一条引战内容'),
  }));
  assert.deepEqual(persistedText, { samples: ['AI弹幕拉踩内容'], confirmed: ['AI弹幕拉踩内容'], localFeedback: false });
  await page.locator('#ob-panel .ob-close').first().click({ timeout: 3000 });
  if (completed) {
    await releaseCard(page);
    await page.waitForFunction(() => window.OB.ai.status().background.total === 0
      && window.OB.Index.isBlocked('bili:uid:33'), null, { timeout: 5000 });
    await checkAction(true);
    await rows.locator('.ob-recent-undo').click({ timeout: 3000 });
  } else {
    await page.evaluate(() => window.__aiMenus.get('撤销上一次本地屏蔽')());
  }
  assert.deepEqual(await snapshot(), expected, '撤销应立即清除本次新增和任务');
  if (!completed) {
    await releaseCard(page);
    await sleep(350);
    await page.evaluate(() => window.OB.openOptions());
  }
  await page.locator('#ob-recent-actions .ob-recent-empty').waitFor({ state: 'attached', timeout: 3000 });
  assert.equal(await rows.count(), 0);
  assert.equal(await page.locator('#ob-ai-background-status .ob-ai-background-undo').count(), 0);
  await page.locator('bili-comment-renderer[data-ob-blocked]').filter({ hasText: '这是一条引战内容' })
    .waitFor({ state: 'detached', timeout: 3000 });
  await comment.waitFor({ state: 'visible', timeout: 3000 });
  assert.equal(await comment.getAttribute('data-ob-blocked'), null);
  assert.deepEqual(await snapshot(), expected, '迟到结果和页面重扫不得恢复已撤销的身份或历史');
  for (const view of views) {
    assert.equal(view.scopedCount, 1, '混合操作应同时显示本页 1 项');
    assert.match(view.text, /当前作品|本页/);
  }
}

(async () => {
  const report = { pass: [], fail: [], console: [], expectedConsole: [], pageErrors: [] };
  let providerAttempts = 0;
  let provider429Responses = 0;
  let expectedProvider429Console = 0;
  const watchdogReady = USERSCRIPT.includes("const AI_REQUEST_TIMEOUT_MS = 60000;")
    && USERSCRIPT.includes("const AI_REQUEST_WATCHDOG_SLACK_MS = 250;")
    && USERSCRIPT.includes("timer = setTimeout(() => cancel(label + '请求超时'), timeoutMs + AI_REQUEST_WATCHDOG_SLACK_MS);")
    && DEV_EXTENSION_BUILDER.includes('const MAX_AI_REQUEST_TIMEOUT_MS = 60000;')
    && /const serviceWorker = String\.raw`[\s\S]*?const MAX_AI_REQUEST_TIMEOUT_MS = 60000;/.test(DEV_EXTENSION_BUILDER)
    && DEV_EXTENSION_BUILDER.includes('Math.min(Number(message.timeout) || request.timeout, request.timeout)');
  if (watchdogReady) report.pass.push('AI-9 GM/XHR 无回调时有独立请求 watchdog');
  else report.fail.push('AI-9 缺少独立请求 watchdog，桥接无回调可能永久 loading');
  if (USERSCRIPT.includes("const AI_BATCH_SIZE = 80;")
    && USERSCRIPT.includes("status.batchCount")
    && USERSCRIPT.includes("每批最多 ' + AI_BATCH_SIZE + ' 条" )
    && !USERSCRIPT.includes('仅分析前')) {
    report.pass.push('AI-10 分析加载态显示分批进度，不再把单批上限误报为全页截断');
  } else report.fail.push('AI-10 分析加载态未切换到全量分批文案');
  const directMainlineReady = USERSCRIPT.includes('function readAIDirectKey(') && USERSCRIPT.includes('readAIDirectKey(url)')
    && USERSCRIPT.includes("headers.Authorization = 'Bearer ' + apiKey")
    && USERSCRIPT.includes('providerConfigured: !!transport.url')
    && USERSCRIPT.includes('API Key 只保存在当前设备的 Tampermonkey GM 存储');
  if (directMainlineReady) report.pass.push('AI-11 userscript 直连 API、独立本机 Key 与状态诊断已接入');
  else report.fail.push('AI-11 userscript 直连 API 或本机 Key 边界缺失');
  const browser = await launchChromium({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'] });
  const page = await browser.newPage();
  const providerResponses = [];
  page.on('response', response => {
    if (response.url() === PROVIDER_URL) providerResponses.push(response.status());
  });
  page.on('console', (message) => {
    const type = message.type();
    if (type !== 'error' && type !== 'warning') return;
    const text = message.text();
    // 豁免只认 mock 网关自身产生的资源加载错误：URL 必须精确等于 PROVIDER_URL
    // （message.location().url），且只按已发出的 429 数量逐条核销。任意文本里
    // 出现 429 的其他页面错误不再消耗豁免额度，也不会被放行（Task 4.3）。
    let locationUrl = '';
    try { locationUrl = String((message.location() && message.location().url) || ''); } catch (error) {}
    if (locationUrl === PROVIDER_URL && /responded with a status of 429/i.test(text)
      && expectedProvider429Console > 0) {
      expectedProvider429Console--;
      report.expectedConsole.push('[' + type + '] ' + locationUrl + ' ' + text);
      return;
    }
    report.console.push('[' + type + '] ' + text);
  });
  page.on('pageerror', (error) => report.pageErrors.push(String(error && error.stack || error)));
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (/\/x\/v2\/dm\/(?:wbi\/)?web\/seg\.so/.test(request.url())) {
      let segment = AI_DM_SEGMENT;
      try {
        const index = new URL(request.url()).searchParams.get('segment_index');
        if (index === '3') segment = AI_DM_SEGMENT_ROUTE;
      } catch (error) {}
      await route.fulfill({ status: 200, contentType: 'application/octet-stream', body: segment });
      return;
    }
    if (request.url() === PROVIDER_URL) {
      // 首次请求返回 429，验证直连批量请求的瞬态失败重试：分析必须靠
      // 第二次请求完成，旧行为（无重试）会让整轮分析失败。
      providerAttempts++;
      if (providerAttempts === 1) {
        provider429Responses++;
        expectedProvider429Console++;
        await route.fulfill({ status: 429, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ error: 'rate limited' }) });
        return;
      }
      let body = {};
      try { body = JSON.parse(request.postData() || '{}'); } catch (error) {}
      let input = {};
      try { input = JSON.parse(body.messages && body.messages[1] && body.messages[1].content || '{}'); } catch (error) {}
      if (input && input.items && input.items.length === 0 && body.max_tokens === 1) {
        await route.fulfill({ status: 200, contentType: 'application/json; charset=utf-8', body: JSON.stringify({ choices: [{ message: { content: 'pong' } }] }) });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify({
          choices: [{ message: { content: JSON.stringify({
            schemaVersion: 1,
            items: (Array.isArray(input.items) ? input.items : []).flatMap((item) => {
              const text = String(item && item.text || '');
              const keyword = ['引战', '拉踩'].find(word => text.includes(word) && input.rules.includes('不许' + word));
              if (!keyword) return [];
              // 仅此负例刻意省略 matchedRuleIds，不能沿用无语境旧协议。
              if (input.rules.includes('人工合成旧协议负例')) {
                return [{ id: item.id, decision: 'block', claimType: 'policy_violation',
                  ruleMatched: true, contextSufficiency: 'not_applicable', confidence: 0.96, reason: '命中预设规则' }];
              }
              return [{
                id: item.id, decision: 'block', confidence: keyword === '拉踩' ? 0.74 : 0.96,
                claimType: 'policy_violation', ruleMatched: true,
                verificationStatus: 'not_applicable', verificationMethod: 'none',
                matchedRuleIds: [input.ruleCatalog.find(rule => rule.text === '不许' + keyword).id],
                contextSufficiency: item.context || input.contextCatalog?.defaults ? 'sufficient' : 'not_applicable',
                reason: keyword === '拉踩' ? '命中页面附加规则' : '命中预设规则',
              }];
            }),
          }) } }],
        }),
      });
      return;
    }
    await route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: FIXTURE });
  });
  await page.addInitScript({ content: SHIM + '\n//# sourceURL=omniblock-ai-shim.cjs' });
  await page.addInitScript({ content: '\nwindow.__OB_TEST_HOOKS__="omniblock-test-only";\n' + USERSCRIPT + '\n//# sourceURL=omniblock-ai-screening.cjs' });
  await page.goto('https://www.bilibili.com/video/ai-screening-fixture', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !!(window.OB && window.OB.ai && document.querySelector('#ob-gear')), null, { timeout: 8000 }).catch(() => {});
  // 自动分析含一次 429 重试延迟；自动候选不再自动弹窗（OB-AI-015），改为等
  // 「AI 待审建议」浮条出现，再由测试手动打开审核浮层。
  await page.waitForFunction(() => !!(window.OB && window.OB.ai && window.OB.ai.pendingCount() > 0), null, { timeout: 15000 }).catch(() => {});
  await sleep(3000);

  const initial = await page.evaluate(() => {
    const autoPopupSuppressed = !document.querySelector('#ob-ai-review');
    const pillShown = !!document.querySelector('#ob-ai-pending');
    window.OB.ai.openAutoReview();
    const review = document.querySelector('#ob-ai-review');
    const inputs = review ? Array.from(review.querySelectorAll('input[type="checkbox"]')) : [];
    return {
      hasAI: !!(window.OB && window.OB.ai),
      status: window.OB && window.OB.ai ? window.OB.ai.status() : null,
      review: !!review,
      autoPopupSuppressed,
      pillShown,
      candidates: inputs.length,
      disabledCandidates: inputs.filter((input) => input.disabled).length,
      noImplicitGlobal: inputs.filter(input => !input.disabled).every(input =>
        !input.checked && input.closest('.ob-ai-candidate').querySelector('.ob-ai-candidate-scope').value === ''),
      bodies: window.__aiBodies || [],
    };
  });
  if (initial.hasAI) report.pass.push('AI-1 window.OB.ai 已初始化');
  else report.fail.push('AI-1 window.OB.ai 未初始化');
  if (initial.status && initial.status.mode === 'direct'
    && initial.status.directSupported === true
    && initial.status.providerConfigured === true
    && initial.status.keyConfigured === true
    && initial.status.gatewayConfigured === false) {
    report.pass.push('AI-1A userscript 默认使用 API 直连且已读取本机 Key，不再依赖历史网关');
  } else report.fail.push('AI-1A 非正式扩展错误开放设备直连 API：' + JSON.stringify(initial.status));
  if (initial.review && initial.candidates === 3 && initial.disabledCandidates === 1
    && initial.noImplicitGlobal && initial.autoPopupSuppressed && initial.pillShown) report.pass.push('AI-2 自动候选等在待审浮条，无作品时可靠身份未勾选且须选范围、无身份候选禁用');
  else report.fail.push('AI-2 自动候选审核形态不符合预期：' + JSON.stringify({ review: initial.review, candidates: initial.candidates, disabled: initial.disabledCandidates, noImplicitGlobal: initial.noImplicitGlobal, autoPopupSuppressed: initial.autoPopupSuppressed, pillShown: initial.pillShown, status: initial.status }));
  // AI-24 只看第一次自动分析。后续切页可能恰好在加载下一批，不能借用那一批的成败。
  // 同时比对线上格式的实际请求体、HTTP 响应、审核结果和按 URL 核销的控制台记录。
  const sameBody = initial.bodies.length === 2 && JSON.stringify(initial.bodies[0]) === JSON.stringify(initial.bodies[1]);
  const recovered = initial.status?.source === 'auto' && initial.status.analyzed === 5
    && initial.status.pendingCount === 3 && !initial.status.lastError && initial.review && initial.candidates === 3;
  const retryExercised = provider429Responses === 1 && providerAttempts === 2
    && providerResponses.join(',') === '429,200' && sameBody;
  const exemptionSettled = expectedProvider429Console === 0 && report.expectedConsole.length === provider429Responses;
  if (retryExercised && exemptionSettled && recovered) {
    report.pass.push('AI-24 首批同一请求 429 后重试一次返回 200，分析 5 条、待审 3 条，按 URL 核销一次限流错误');
  } else report.fail.push('AI-24 直连重试或 429 豁免核销异常：providerAttempts=' + providerAttempts
    + ' responses=' + providerResponses.join(',') + ' sameBody=' + sameBody
    + ' provider429Responses=' + provider429Responses + ' 未核销豁免=' + expectedProvider429Console
    + ' expectedConsole=' + report.expectedConsole.length + ' recovered=' + recovered);

  const serializedBodies = JSON.stringify(initial.bodies);
  if (initial.bodies.length >= 1 && !/(bili:uid|bili:dmhash|space\.bilibili|"keys"|"uid"|"mid"|"hash")/i.test(serializedBodies)) report.pass.push('AI-3 发往 API 的请求只包含规则/临时项目/文本，不含身份键');
  else report.fail.push('AI-3 AI 请求疑似携带身份字段：' + serializedBodies.slice(0, 1000));

  // 人工合成：审核弹窗中的负向反馈必须是可撤销切换。测试四次点击的
  // 完整状态链：记录、撤销、再次记录、再次撤销；最后恢复可选状态，
  // 以免干扰后续的名单确认断言。
  let rejectToggle = null;
  if (initial.review && initial.candidates) {
    const targetReject = page.locator('#ob-ai-review .ob-ai-candidate').first().locator('.ob-ai-reject');
    const snapshotReject = () => page.evaluate(() => {
      const row = document.querySelector('#ob-ai-review .ob-ai-candidate');
      const button = row && row.querySelector('.ob-ai-reject');
      const input = row && row.querySelector('input[type="checkbox"]');
      const feedback = window.OB.ai.prompt.getFeedback(500).filter((event) => event.label === 'negative' && event.source === 'ai_rejected');
      return {
        active: button && button.getAttribute('aria-pressed') === 'true',
        disabled: !!(button && button.disabled),
        inputDisabled: !!(input && input.disabled),
        checked: !!(input && input.checked),
        scope: row.querySelector('.ob-ai-candidate-scope').value,
        rowFeedback: row && row.dataset.feedback || '',
        feedbackCount: feedback.length,
        mainData: String(window.__gm && window.__gm['omniblock:data:v1'] || ''),
      };
    });
    await targetReject.click();
    await page.waitForSelector('#ob-ai-feedback', { timeout: 3000 }).catch(() => {});
    if (await page.locator('#ob-ai-feedback .ob-ai-feedback-skip').count()) await page.locator('#ob-ai-feedback .ob-ai-feedback-skip').click();
    const recorded = await snapshotReject();
    await targetReject.click();
    const withdrawn = await snapshotReject();
    await targetReject.click();
    await page.waitForSelector('#ob-ai-feedback', { timeout: 3000 }).catch(() => {});
    if (await page.locator('#ob-ai-feedback .ob-ai-feedback-skip').count()) await page.locator('#ob-ai-feedback .ob-ai-feedback-skip').click();
    const rerecorded = await snapshotReject();
    await targetReject.click();
    const restored = await snapshotReject();
    rejectToggle = { recorded, withdrawn, rerecorded, restored };
  }
  if (rejectToggle
    && rejectToggle.recorded.active && !rejectToggle.recorded.disabled
    && rejectToggle.recorded.inputDisabled && !rejectToggle.recorded.checked
    && rejectToggle.recorded.rowFeedback === 'negative' && rejectToggle.recorded.feedbackCount === 1
    && !rejectToggle.withdrawn.active && !rejectToggle.withdrawn.disabled
    && !rejectToggle.withdrawn.inputDisabled && !rejectToggle.withdrawn.checked && rejectToggle.withdrawn.scope === ''
    && !rejectToggle.withdrawn.rowFeedback && rejectToggle.withdrawn.feedbackCount === 0
    && rejectToggle.rerecorded.active && !rejectToggle.rerecorded.disabled
    && rejectToggle.rerecorded.feedbackCount === 1
    && !rejectToggle.restored.active && !rejectToggle.restored.disabled
    && !rejectToggle.restored.inputDisabled && !rejectToggle.restored.checked && rejectToggle.restored.scope === ''
    && rejectToggle.restored.feedbackCount === 0
    && !/bili:(?:uid|dmhash):/.test(rejectToggle.restored.mainData)) {
    report.pass.push('AI-19 审核“不屏蔽”灰态可点击撤销，反馈可再次记录且候选恢复可选');
  } else report.fail.push('AI-19 负向反馈切换异常：' + JSON.stringify(rejectToggle));

  if (initial.review) {
    await selectGlobalRows(page);
    await page.locator('#ob-ai-review .ob-ai-confirm').click();
    await page.waitForFunction(() => {
      const state = window.__gm && window.__gm['omniblock:data:v1'];
      return typeof state === 'string' && state.includes('bili:uid:123');
    }, null, { timeout: 5000 }).catch(() => {});
  }
  const afterAuto = await page.evaluate(() => ({
    has123: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:123'),
    has321: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:321'),
    has789: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:789'),
    review: !!document.querySelector('#ob-ai-review'),
    writes: window.__writes || 0,
  }));
  if (afterAuto.has123 && afterAuto.has321 && !afterAuto.has789) report.pass.push('AI-4 多选确认一次写入两个可靠身份，未把未命中的页面附加内容提前写入');
  else report.fail.push('AI-4 自动审核确认结果异常：' + JSON.stringify(afterAuto));

  // 人工合成：首轮评论分析并确认完成后才挂载一条新评论；第二次自动分析
  // 只能携带这个尚未分析的稳定记录，不能把首轮已发送的评论再次发送。
  const beforeLateCommentBodies = initial.bodies.length;
  await page.evaluate(() => {
    const comments = document.getElementById('comments');
    const root = comments && comments.shadowRoot;
    if (!root) return;
    const renderer = document.createElement('bili-comment-renderer');
    renderer.__data = { mid: '654', member: { mid: '654', uname: '人工合成晚到用户' } };
    const shadow = renderer.attachShadow({ mode: 'open' });
    const link = document.createElement('a'); link.className = 'user-name';
    link.href = 'https://space.bilibili.com/654'; link.textContent = '人工合成晚到用户';
    const body = document.createElement('span'); body.className = 'text'; body.textContent = '这是一条晚到引战内容';
    shadow.append(link, body); root.appendChild(renderer);
  });
  await page.waitForFunction((expected) => (window.__aiBodies || []).length >= expected,
    beforeLateCommentBodies + 1, { timeout: 5000 });
  await sleep(80);
  const lateComment = await page.evaluate(() => {
    const bodies = window.__aiBodies || [];
    const latest = bodies[bodies.length - 1] || {};
    let input = {};
    try { input = JSON.parse(latest.messages && latest.messages[1] && latest.messages[1].content || '{}'); } catch (error) {}
    return {
      count: bodies.length,
      items: input.items || [],
      rows: Array.from(document.querySelectorAll('#ob-ai-review .ob-ai-candidate-text')).map((node) => node.textContent),
      status: window.OB.ai.status(),
    };
  });
  if (lateComment.count === beforeLateCommentBodies + 1 && lateComment.items.length === 1
    && /晚到引战内容/.test(lateComment.items[0].text || '')
    && !/这是一条引战内容|另一条引战内容/.test(JSON.stringify(lateComment.items))) {
    report.pass.push('AI-14 B站评论晚于首轮分析时只增量发送新记录，不重复消耗旧内容 token');
  } else report.fail.push('AI-14 B站评论延迟增量分析异常：' + JSON.stringify(lateComment));
  if (lateComment.status && lateComment.status.records > 0
    && lateComment.status.analyzed === lateComment.status.records
    && lateComment.status.batchCount === 1 && lateComment.status.batchIndex === 1
    && lateComment.status.newRecords === 1) {
    report.pass.push('AI-15 B站评论增量完成后“已分析数量”保持为当前页面累计数');
  } else report.fail.push('AI-15 B站增量累计分析数异常：' + JSON.stringify(lateComment));
  await page.evaluate(() => window.OB.ai.closeReview());

  // 人工合成：关闭本页自动弹幕 bootstrap，待首轮评论 AI 审核完成后才主动
  // 读取目标段；这样可以证明弹幕是后续被纳入 AI 分析的内容，而不是首屏全量扫描。
  const beforeAiDanmakuBodies = await page.evaluate(() => (window.__aiBodies || []).length);
  const loadedAiDanmaku = await page.evaluate(async () => {
    try {
      const response = await fetch('https://api.bilibili.com/x/v2/dm/web/seg.so?type=1&oid=67890&segment_index=1');
      await response.arrayBuffer();
      await new Promise((resolve) => setTimeout(resolve, 80));
      return { ok: response.ok, content: window.OB && window.OB.adapters.bilibili.collectAIRecords(document).some((item) => item.kind === 'danmaku' && item.text === 'AI弹幕拉踩内容') };
    } catch (error) { return { ok: false, error: String(error) }; }
  });
  if (loadedAiDanmaku.ok && loadedAiDanmaku.content) report.pass.push('AI-13 目标弹幕在首轮评论审核后按需载入，未依赖初始全量弹幕扫描');
  else report.fail.push('AI-13 目标弹幕按需载入失败：' + JSON.stringify(loadedAiDanmaku));
  await sleep(1800);
  const aiDanmakuIncrement = await page.evaluate(() => {
    const bodies = window.__aiBodies || [];
    const latest = bodies[bodies.length - 1] || {};
    let input = {};
    try { input = JSON.parse(latest.messages && latest.messages[1] && latest.messages[1].content || '{}'); } catch (error) {}
    return { count: bodies.length, items: input.items || [], status: window.OB.ai.status() };
  });
  if (aiDanmakuIncrement.count === beforeAiDanmakuBodies + 1
    && aiDanmakuIncrement.items.length === 1
    && aiDanmakuIncrement.items[0].kind === 'danmaku'
    && aiDanmakuIncrement.items[0].text === 'AI弹幕拉踩内容'
    && aiDanmakuIncrement.status.analyzed === aiDanmakuIncrement.status.records
    && !/晚到引战内容|这是一条引战内容|另一条引战内容/.test(JSON.stringify(aiDanmakuIncrement.items))) {
    report.pass.push('AI-16 B站后续弹幕数据段触发只含新弹幕的增量 AI 分析');
  } else report.fail.push('AI-16 B站弹幕数据段增量分析异常：' + JSON.stringify(aiDanmakuIncrement));
  await page.evaluate(() => window.OB.ai.closeReview());

  await page.evaluate(() => window.OB.openOptions());
  await page.waitForSelector('#ob-panel');
  const settingsHasAI = await page.locator('#ob-panel #ob-ai-enabled').count();
  if (!settingsHasAI) report.pass.push('AI-12 设置页不再承载 AI 配置控件');
  else report.fail.push('AI-12 AI 配置控件仍残留在设置页');
  await page.evaluate(() => { window.OB.openOptions(); window.OB.openContentManager(window.OB.adapters.bilibili, 'ai'); });
  await page.waitForSelector('#ob-content-manager #ob-ai-status');
  const launcherHint = await page.locator('.ob-ai-intro').textContent();
  if (/填写.*API|OpenAI-compatible API/.test(launcherHint || '')
    && /Tampermonkey/.test(launcherHint || '') && /API Key/.test(launcherHint || '') && !/本地模型/.test(launcherHint || '')) {
    report.pass.push('AI-8 AI 标签页说明 userscript API 直连、本机 Key 和无本地模型边界');
  } else report.fail.push('AI-8 AI 标签页缺少 userscript 直连和本机 Key 说明：' + String(launcherHint || '').slice(0, 360));
  await page.locator('#ob-ai-provider-url').fill('http://example.invalid/v1/chat/completions');
  await page.locator('#ob-ai-save').click();
  const rejectedGateway = await page.evaluate(() => ({
    text: document.querySelector('#ob-ai-status') && document.querySelector('#ob-ai-status').textContent,
    saved: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('example.invalid'),
  }));
  if (/只允许 HTTPS.*loopback HTTP/.test(rejectedGateway.text || '') && !rejectedGateway.saved) report.pass.push('AI-7 非 HTTPS/loopback API 地址被拒绝，设置不会保存');
  else report.fail.push('AI-7 API 地址边界未生效：' + JSON.stringify(rejectedGateway));
  await page.locator('#ob-ai-provider-url').fill(PROVIDER_URL);
  await page.locator('#ob-ai-page-rule').fill('不许拉踩');
  await page.locator('#ob-ai-analyze').click();
  await page.waitForSelector('#ob-ai-review', { timeout: 5000 }).catch(() => {});
  const pageRule = await page.evaluate(() => {
    const review = document.querySelector('#ob-ai-review');
    const rows = review ? Array.from(review.querySelectorAll('.ob-ai-candidate')) : [];
    return {
      rows: rows.length,
      text: rows.map((row) => row.querySelector('.ob-ai-candidate-text') && row.querySelector('.ob-ai-candidate-text').textContent),
      status: window.OB.ai.status(),
    };
  });
  if (pageRule.rows === 4 && pageRule.text.some((text) => String(text).includes('拉踩'))
    && pageRule.text.some((text) => String(text).includes('AI弹幕拉踩内容'))
    && pageRule.text.some((text) => String(text).includes('引战'))
    && pageRule.text.some((text) => String(text).includes('晚到引战内容'))) report.pass.push('AI-5 页面附加规则与预设规则合并分析当前页，并保留无身份候选的安全提示');
  else report.fail.push('AI-5 页面附加规则候选异常：' + JSON.stringify(pageRule));
  if (pageRule.rows) {
    await selectGlobalRows(page);
    await page.evaluate(() => {
      window.__cardCalls.length = 0;
      window.__cardDelayMs = 700;
      window.__aiConfirmClickAt = performance.now();
    });
    await page.locator('#ob-ai-review .ob-ai-confirm').click();
    const immediateCommit = await page.evaluate(() => ({
      review: !!document.querySelector('#ob-ai-review'),
      elapsed: performance.now() - Number(window.__aiConfirmClickAt || 0),
      hasImmediateDmHash: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:dmhash:0a6216d9'),
      background: window.OB && window.OB.ai ? window.OB.ai.status().background : null,
      backgroundText: document.querySelector('#ob-ai-background-status') && document.querySelector('#ob-ai-background-status').textContent,
      hasBackgroundUndo: !!document.querySelector('#ob-ai-background-status .ob-ai-background-undo'),
    }));
    if (!immediateCommit.review && immediateCommit.elapsed < 600 && immediateCommit.hasImmediateDmHash
      && immediateCommit.background && immediateCommit.background.active === 1
      && immediateCommit.background.total >= 1 && /正在后台补充 UID/.test(immediateCommit.backgroundText || '')
      && immediateCommit.hasBackgroundUndo) {
      report.pass.push('AI-20 B站 AI 弹幕确认后审核弹窗立即关闭，基础 hash 立即生效，后台状态/撤销入口可见');
    } else {
      report.fail.push('AI-20 B站 AI 弹幕确认仍阻塞审核弹窗：' + JSON.stringify(immediateCommit));
    }
    // 当前任务先模拟页面隐藏；隐藏时应暂停 UID 补充，恢复可见后继续完成。
    const pauseState = await page.evaluate(async () => {
    const result = { supported: false, paused: false, text: '', hash: false };
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const originalHidden = Object.getOwnPropertyDescriptor(document, 'hidden');
    const originalVisibility = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    try {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      await pause(120);
      const status = window.OB.ai.status();
      result.supported = true;
      result.paused = status.background && status.background.paused === 1 && status.background.active === 0;
      result.text = document.querySelector('#ob-ai-background-status') && document.querySelector('#ob-ai-background-status').textContent || '';
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
      await pause(80);
    } catch (error) {
      result.error = String(error);
    } finally {
      try {
        if (originalHidden) Object.defineProperty(document, 'hidden', originalHidden); else delete document.hidden;
        if (originalVisibility) Object.defineProperty(document, 'visibilityState', originalVisibility); else delete document.visibilityState;
      } catch (error) {}
    }
    result.hash = String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:dmhash:0a6216d9');
    return result;
  });
  await page.waitForFunction(() => String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:33'), null, { timeout: 6000 }).catch(() => {});
  const afterPause = await page.evaluate(() => ({
    hasHash: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:dmhash:0a6216d9'),
    hasUid: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:33'),
    hasCard33: (window.__cardCalls || []).includes('33'),
    background: window.OB.ai.status().background,
    statusNode: !!document.querySelector('#ob-ai-background-status'),
    toast: document.querySelector('#ob-toast') && document.querySelector('#ob-toast').textContent,
  }));
  if (pauseState.supported && pauseState.paused && /页面不可见，已暂停/.test(pauseState.text)
     && pauseState.hash && afterPause.hasHash && afterPause.hasUid && afterPause.hasCard33
     && afterPause.background.total === 0 && !afterPause.statusNode && /后台补充完成/.test(afterPause.toast || '')) {
    report.pass.push('AI-22 B站 UID 后台任务在 hidden 时暂停，恢复可见后继续且不重复写基础 hash');
  } else report.fail.push('AI-22 B站后台任务 hidden/resume 生命周期异常：' + JSON.stringify({ pauseState, afterPause }));

    // 再载入一个新的弹幕段，启动第二个后台任务后切换 SPA 路由；旧任务
    // 可以保留已经确认的 hash，但不能把迟到的 UID 写入新会话。
    const loadedRouteDm = await page.evaluate(async () => {
      try {
        const response = await fetch('https://api.bilibili.com/x/v2/dm/web/seg.so?type=1&oid=67890&segment_index=3');
        await response.arrayBuffer();
        await new Promise((resolve) => setTimeout(resolve, 120));
        return {
          ok: response.ok,
          content: window.OB.adapters.bilibili.collectAIRecords(document)
            .some((item) => item.kind === 'danmaku' && item.text === 'AI弹幕路由拉踩内容'),
        };
      } catch (error) { return { ok: false, error: String(error) }; }
    });
    await sleep(1800);
    await page.evaluate(() => window.OB && window.OB.ai && window.OB.ai.closeReview());
    await page.evaluate(() => {
      if (!document.querySelector('#ob-content-manager')) window.OB.openOptions();
      window.OB.openContentManager(window.OB.adapters.bilibili, 'ai');
    });
    await page.waitForSelector('#ob-content-manager #ob-ai-page-rule', { timeout: 5000 }).catch(() => {});
    await page.locator('#ob-content-manager #ob-ai-page-rule').fill('不许拉踩');
    await page.locator('#ob-content-manager #ob-ai-analyze').click();
    await page.waitForSelector('#ob-ai-review', { timeout: 5000 }).catch(() => {});
    await page.waitForFunction(() => Array.from(document.querySelectorAll('#ob-ai-review .ob-ai-candidate-text'))
      .some((node) => /AI弹幕路由拉踩内容/.test(node.textContent || '')), null, { timeout: 5000 }).catch(() => {});
    const routeCandidate = await page.evaluate(() => Array.from(document.querySelectorAll('#ob-ai-review .ob-ai-candidate-text'))
      .some((node) => /AI弹幕路由拉踩内容/.test(node.textContent || '')));
    let routeState = { hash: false, uid: false, background: null, statusNode: false };
    if (routeCandidate) {
      await selectGlobalRows(page);
      await page.evaluate(() => { window.__cardCalls.length = 0; window.__cardDelayMs = 1500; });
      await page.locator('#ob-ai-review .ob-ai-confirm').click();
      await page.evaluate(() => { history.pushState({}, '', '/video/ai-screening-route-cancel'); });
      await sleep(1800);
      routeState = await page.evaluate(() => ({
        hash: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:dmhash:c3209381'),
        uid: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:1001'),
        background: window.OB.ai.status().background,
        statusNode: !!document.querySelector('#ob-ai-background-status'),
      }));
    }
    if (loadedRouteDm.ok && loadedRouteDm.content && routeCandidate && routeState.hash && !routeState.uid
      && routeState.background && routeState.background.total === 0 && !routeState.statusNode)
      report.pass.push('AI-23 B站 SPA 换路由后取消旧 UID 任务，保留已确认 hash 且不写入迟到 UID');
    else report.fail.push('AI-23 B站后台任务路由隔离异常：' + JSON.stringify({ loadedRouteDm, routeCandidate, routeState }));

  const finalState = await page.evaluate(() => ({
    has123: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:123'),
    has321: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:321'),
    has789: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:789'),
    hasDmHash: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:dmhash:0a6216d9'),
    hasDmUid: String(window.__gm && window.__gm['omniblock:data:v1'] || '').includes('bili:uid:33'),
    cardCalls: window.__cardCalls || [],
    toast: document.querySelector('#ob-toast') && document.querySelector('#ob-toast').textContent,
    review: !!document.querySelector('#ob-ai-review'),
    persistedSettings: String(window.__gm['omniblock:data:v1'] || '').includes('aiEnabled'),
    errors: window.__aiBodies.length,
  }));
   if (finalState.has123 && finalState.has321 && finalState.has789 && finalState.hasDmHash && finalState.hasDmUid
     && afterPause.hasCard33 && /后台补充完成/.test(afterPause.toast || '')
     && finalState.persistedSettings) report.pass.push('AI-6 页面附加规则确认进入现有名单持久化链路，并仅为命中的弹幕按需关联 UID，完成后提示');
  else report.fail.push('AI-6 页面附加规则确认未完成：' + JSON.stringify(finalState));

  const timing = await page.evaluate(() => {
    const events = window.OB && window.OB.logs ? window.OB.logs.eventsForDay() : [];
    const finish = events.filter((event) => event && event.type === 'ai.analysis.finish').pop();
    return finish && finish.data || null;
  });
  if (timing && Number.isFinite(Number(timing.durationMs)) && Number(timing.durationMs) >= 0
    && Number.isFinite(Number(timing.collectMs)) && Number(timing.collectMs) >= 0
    && Number.isFinite(Number(timing.providerMs)) && Number(timing.providerMs) >= 0) {
    report.pass.push('AI-21 AI 分析日志拆分记录采集、API 和总耗时，不含正文或身份键');
  } else report.fail.push('AI-21 AI 分析耗时日志缺少分段字段：' + JSON.stringify(timing));
  }
  // 上一页的首轮、评论增量和弹幕增量已经用完三批。在新的合成页保留
  // 首轮 + 滚动 + 点击三个独立的包，继续逐条核对请求内容和累计状态。
  await page.goto('https://www.bilibili.com/video/ai-screening-nested-fixture', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.OB?.ai?.pendingCount() > 0, null, { timeout: 8000 });
  // 人工合成：模拟 B站评论组件先挂载 thread 容器、稍后才 attachShadow 并
  // 填充子评论。此时首轮扫描已经结束；只有滚动/点击交互触发重新发现开放
  // ShadowRoot，才应把这条新记录交给下一次有界 AI 分析。
  const beforeNestedCommentBodies = await page.evaluate(() => (window.__aiBodies || []).length);
  await page.evaluate(async () => {
    const comments = document.getElementById('comments');
    const root = comments && comments.shadowRoot;
    if (!root) return;
    const thread = document.createElement('bili-comment-thread-renderer');
    root.appendChild(thread);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const threadShadow = thread.attachShadow({ mode: 'open' });
    const replies = document.createElement('bili-comment-replies-renderer');
    const repliesShadow = replies.attachShadow({ mode: 'open' });
    const reply = document.createElement('bili-comment-reply-renderer');
    reply.__data = { mid: '987', root: '654', rpid: '9870', member: { mid: '987', uname: '人工合成子评论用户' } };
    const replyShadow = reply.attachShadow({ mode: 'open' });
    const link = document.createElement('a'); link.className = 'user-name';
    link.href = 'https://space.bilibili.com/987'; link.textContent = '人工合成子评论用户';
    const body = document.createElement('bili-rich-text');
    const bodyShadow = body.attachShadow({ mode: 'open' });
    const bodyText = document.createElement('p'); bodyText.textContent = '这是一条延迟子评论内容';
    bodyShadow.appendChild(bodyText);
    replyShadow.append(link, body);
    repliesShadow.appendChild(reply);
    threadShadow.appendChild(replies);
    await new Promise((resolve) => setTimeout(resolve, 60));
    window.dispatchEvent(new Event('scroll'));
  });
  await page.waitForFunction((expected) => (window.__aiBodies || []).length >= expected,
    beforeNestedCommentBodies + 1, { timeout: 5000 }).catch(() => {});
  await sleep(80);
  const nestedComment = await page.evaluate(() => {
    const bodies = window.__aiBodies || [];
    const latest = bodies[bodies.length - 1] || {};
    let input = {};
    try { input = JSON.parse(latest.messages && latest.messages[1] && latest.messages[1].content || '{}'); } catch (error) {}
    return { count: bodies.length, items: input.items || [], status: window.OB.ai.status() };
  });
  if (nestedComment.count === beforeNestedCommentBodies + 1
    && nestedComment.items.length === 1
    && nestedComment.items[0].kind === 'comment'
    && nestedComment.items[0].text === '这是一条延迟子评论内容'
    && nestedComment.status.analyzed === nestedComment.status.records
    && nestedComment.status.newRecords === 1
    && !/晚到引战内容|AI弹幕拉踩内容/.test(JSON.stringify(nestedComment.items))) {
    report.pass.push('AI-17 B站嵌套子评论经滚动交互后触发只含新记录的增量分析');
  } else report.fail.push('AI-17 B站嵌套子评论交互增量分析异常：' + JSON.stringify(nestedComment));
  await page.evaluate(() => window.OB.ai.closeReview());

  const beforeNestedClickBodies = await page.evaluate(() => (window.__aiBodies || []).length);
  await page.evaluate(async () => {
    const comments = document.getElementById('comments');
    const root = comments && comments.shadowRoot;
    if (!root) return;
    const thread = document.createElement('bili-comment-thread-renderer');
    root.appendChild(thread);
    await new Promise((resolve) => setTimeout(resolve, 120));
    const threadShadow = thread.attachShadow({ mode: 'open' });
    const replies = document.createElement('bili-comment-replies-renderer');
    const repliesShadow = replies.attachShadow({ mode: 'open' });
    const reply = document.createElement('bili-comment-reply-renderer');
    reply.__data = { mid: '988', root: '655', rpid: '9880', member: { mid: '988', uname: '人工合成点击子评论用户' } };
    const replyShadow = reply.attachShadow({ mode: 'open' });
    const link = document.createElement('a'); link.className = 'user-name';
    link.href = 'https://space.bilibili.com/988'; link.textContent = '人工合成点击子评论用户';
    const body = document.createElement('bili-rich-text');
    const bodyShadow = body.attachShadow({ mode: 'open' });
    const bodyText = document.createElement('p'); bodyText.textContent = '这是一条点击后加载的子评论内容';
    bodyShadow.appendChild(bodyText);
    replyShadow.append(link, body);
    repliesShadow.appendChild(reply);
    threadShadow.appendChild(replies);
    await new Promise((resolve) => setTimeout(resolve, 60));
    reply.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
  });
  await page.waitForFunction((expected) => (window.__aiBodies || []).length >= expected,
    beforeNestedClickBodies + 1, { timeout: 5000 }).catch(() => {});
  await sleep(80);
  const nestedClickComment = await page.evaluate(() => {
    const bodies = window.__aiBodies || [];
    const latest = bodies[bodies.length - 1] || {};
    let input = {};
    try { input = JSON.parse(latest.messages && latest.messages[1] && latest.messages[1].content || '{}'); } catch (error) {}
    return { count: bodies.length, items: input.items || [], status: window.OB.ai.status() };
  });
  if (nestedClickComment.count === beforeNestedClickBodies + 1
    && nestedClickComment.items.length === 1
    && nestedClickComment.items[0].kind === 'comment'
    && nestedClickComment.items[0].text === '这是一条点击后加载的子评论内容'
    && nestedClickComment.status.analyzed === nestedClickComment.status.records
    && nestedClickComment.status.newRecords === 1
    && !/延迟子评论内容|AI弹幕拉踩内容/.test(JSON.stringify(nestedClickComment.items))) {
    report.pass.push('AI-18 B站嵌套子评论经点击交互后触发只含新记录的增量分析');
  } else report.fail.push('AI-18 B站嵌套子评论点击增量分析异常：' + JSON.stringify(nestedClickComment));
  await page.evaluate(() => window.OB.ai.closeReview());

  for (const withWork of [false, true]) {
    const label = withWork ? '有作品' : '无作品';
    try {
      await checkReviewFeedback(page, withWork);
      report.pass.push('OB-AI-019 ' + label + '同页同容器重审识别不屏蔽，撤销恢复默认选择');
    } catch (error) {
      report.fail.push('OB-AI-019 ' + label + '审核异常：' + error.message);
    }
  }
  for (const [mode, label] of [['bar', '浮条立即撤销'], ['recent', '最近操作立即撤销'], ['completed', '后台完成后撤销']]) {
    try {
      await checkGlobalUndo(page, mode);
      report.pass.push('OB-UI-005 AI 全局弹幕' + label + '，名单、任务及可执行历史均清空');
    } catch (error) {
      report.fail.push('OB-UI-005 AI 全局弹幕' + label + '：' + error.message);
    }
  }
  for (const [mode, detail] of [['pending', '补充前菜单撤销及迟到回调'], ['completed', '补充后最近操作撤销'],
    ['stale', '期间同一 hash 已屏蔽，拒绝过期确认并保留原身份']]) {
    const label = 'OB-UI-006 混合审核' + detail;
    try {
      await checkMixedUndo(page, mode);
      report.pass.push(label);
    } catch (error) {
      report.fail.push(label + '：' + error.message);
    }
  }
  await browser.close();
  console.log('PASS:', report.pass.join(' | ') || '无');
  console.log('FAIL:', report.fail.join(' | ') || '无');
  console.log('PAGEERRORS:', JSON.stringify(report.pageErrors));
  console.log('CONSOLE:', JSON.stringify(report.console));
  console.log('EXPECTED_CONSOLE:', JSON.stringify(report.expectedConsole));
  process.exitCode = report.fail.length || report.pageErrors.length || report.console.length ? 1 : 0;
})().catch((error) => {
  console.error('AI TEST ERROR:', error && error.stack || error);
  process.exitCode = 1;
});
