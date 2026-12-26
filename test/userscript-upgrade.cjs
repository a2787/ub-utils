/* OB-STORE-002 / OB-UI-005 / OB-UI-006 | structure regression
 * 人工合成 GM 和空白文档。只读本地 v0.65.3、v0.65.2、v0.65.1、v0.65.0、v0.64.1 和 v0.64.0 公开提交，不 fetch、不连接用户会话、不使用真实名单。
 * 运行 node test/userscript-upgrade.cjs，需本地已包含对应 Git 对象。
 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { targetVersion, latest, evidence, scoped, discussion, previous, legacy, readRelease } = require('./upgrade-baselines.cjs');
const { ROOT, launchChromium } = require('./runtime.cjs');

const candidate = fs.readFileSync(path.join(ROOT, 'omniblock.user.js'), 'utf8');
assert.equal(candidate.match(/@version\s+([\d.]+)/)[1], targetVersion);
const scenario = 'https://www.bilibili.com/video/upgrade-fixture';
const main = 'omniblock:data:v1', backup = 'omniblock:backup:v1', history = 'omniblock:recent-actions:v1';
const profile = 'omniblock:ai-prompt-profile:v1', feedback = 'omniblock:ai-feedback:v1';

function installGM(values, version, localChanges) {
  window.__gm = values;
  window.__OB_TEST_HOOKS__ = 'omniblock-test-only';
  window.GM_info = { script: { version } };
  window.GM_getValue = (key, fallback) => Object.hasOwn(values, key) ? values[key] : fallback;
  const handlers = new Map();
  window.GM_setValue = (key, value) => {
    const before = values[key];
    values[key] = value;
    // TM 5.5.1 首次写入会在本页同步触发 remote=false 回调。
    if (localChanges && before !== value) {
      for (const cb of handlers.get(key) || []) cb(key, before, value, false);
    }
  };
  window.GM_deleteValue = key => { delete values[key]; };
  window.GM_addStyle = window.GM_registerMenuCommand = () => {};
  window.GM_addValueChangeListener = (key, cb) => {
    if (!handlers.has(key)) handlers.set(key, []);
    return handlers.get(key).push(cb);
  };
  window.GM_xmlhttpRequest = window.GM_openInTab = () => { window.__networkAttempt = true; };
}

async function mainTest() {
  const browser = await launchChromium({ headless: true, args: ['--disable-background-networking', '--disable-gpu'] });
  const errors = [];
  async function load(script, values, localChanges = false) {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    page.on('pageerror', error => errors.push(error.name));
    await page.route('**/*', route => route.request().url() === scenario
      ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><body></body>' })
      : route.abort());
    const version = script.match(/@version\s+([\d.]+)/)[1];
    await page.addInitScript({ content: '(' + installGM.toString() + ')(' + JSON.stringify(values)
      + ',' + JSON.stringify(version) + ',' + localChanges + ');\n' + script });
    await page.goto(scenario, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(v => window.OB?.runtime?.version === v, version, { timeout: 6000 });
    return page;
  }
  async function close(page) {
    assert.equal(await page.evaluate(() => !!window.__networkAttempt), false);
    await page.close();
  }
  try {
    const clean = await load(candidate, {}, true);
    assert.deepEqual(await clean.evaluate(([p, f]) => [
      !!__gm[p], !!__gm[f], !!OB.ai.prompt.getPersonalization(), !!document.getElementById('ob-gear'),
    ], [profile, feedback]), [true, true, true, true], '首次写入本页通知不能使启动中的提示词状态失效');
    await close(clean);
    for (const base of [latest, evidence, scoped, discussion, previous, legacy]) await upgrade(base);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }

  async function upgrade(base) {
    const owned = base !== legacy;
    const old = await load(readRelease(base), {}, owned);
    const direct = 'omniblock:ai-direct-config:v1';
    const before = await old.evaluate(() => {
      const { Store, recentActions, ai } = window.OB;
      Store.setSetting('aiProviderUrl', 'https://first.test/v1/chat');
      if (!ai.setApiKey('fixture-unbound')) throw new Error('旧版夹具写入失败');
      Store.setSetting('localBackupEnabled', true);
      Store.setSetting('skipCap', 14);
      const added = Store.addIdentities(['bili:uid:111'], '人工合成用户', '人工备注');
      recentActions.record({ type: 'quick', addedKeys: added.addedKeys });
      ai.prompt.updateProfile({ blockCriteria: ['人工合成规则'] });
      ai.prompt.record({ platform: 'bilibili', kind: 'comment', text: '合成反馈', label: 'unknown', source: 'review_closed' });
      return window.__gm;
    });
    assert.equal(JSON.parse(before[history]).length, 1);
    const record = JSON.parse(before[history])[0];
    const [owner] = Object.keys(JSON.parse(before[main]).persons);
    assert.ok(owner);
    assert.deepEqual(record.owners, owned ? [owner] : undefined);
    assert.equal(JSON.parse(before[feedback]).events.length, 1);
    assert.ok(JSON.parse(before[backup]).snapshots.length >= 2);
    await close(old);

    const updated = await load(candidate, before);
    const upgraded = await updated.evaluate(() => {
      const { Store, recentActions, ai } = window.OB;
      const actions = recentActions.list().map(item => item.id);
      const person = Object.values(Store.persons())[0];
      return { actions, ids: person.identities, note: person.note, skip: Store.getSetting('skipCap'),
        criteria: ai.prompt.getProfile().blockCriteria, feedback: ai.prompt.status().unknown,
        healthy: !Store.hasUnconfirmedWrites(), bound: ai.apiKeyConfigured(), values: window.__gm };
    });
    const { values, ...summary } = upgraded;
    assert.deepEqual(summary, { actions: owned ? [record.id] : [], ids: ['bili:uid:111'], note: '人工备注', skip: 14,
      criteria: ['人工合成规则'], feedback: 1, healthy: true, bound: false });
    function unchanged(actual, stage) {
      for (const key of [main, backup, profile, feedback, history, direct]) {
        assert.ok(before[key] && actual[key] === before[key], key + stage + '发生变化');
      }
    }
    unchanged(values, '首次加载后');
    if (!owned) {
      const refused = await updated.evaluate(() => ({
        result: OB.recentActions.undoLast(), ids: [...OB.Store.allIdentities()], values: window.__gm,
      }));
      assert.deepEqual(refused.result, { ok: false, removed: 0 });
      assert.deepEqual(refused.ids, ['bili:uid:111']);
      unchanged(refused.values, '拒绝撤销后');
    }
    const saved = await updated.evaluate(() => {
      const added = window.OB.Store.addIdentities(['bili:uid:222'], '第二人');
      window.OB.recentActions.record({ type: 'quick', addedKeys: added.addedKeys });
      return window.__gm;
    });
    await close(updated);
    const reloaded = await load(candidate, saved);
    const after = await reloaded.evaluate(() => {
      const { Store, recentActions } = window.OB;
      const removed = recentActions.undoLast().removed;
      return { removed, ids: [...Store.allIdentities()], recent: recentActions.list().length,
        backups: Store.backupStatus().count };
    });
    assert.deepEqual(after, { removed: 1, ids: ['bili:uid:111'], recent: owned ? 1 : 0, backups: 5 });
    if (owned) {
      const original = await reloaded.evaluate(() => {
        const { Store, recentActions } = window.OB;
        const result = recentActions.undoLast();
        return { result, ids: [...Store.allIdentities()], recent: recentActions.list().length };
      });
      assert.deepEqual(original, { result: { ok: true, removed: 1, persisted: true }, ids: [], recent: 0 });
    }
    assert.ok(await reloaded.evaluate(() => !OB.ai.apiKeyConfigured() && OB.ai.setApiKey('fixture-bound-again')
      && OB.ai.apiKeyConfigured()), 'explicit bind after upgrade');
    const downgraded = await load(readRelease(base), await reloaded.evaluate(() => window.__gm), owned);
    assert.equal(await downgraded.evaluate(() => OB.ai.apiKeyConfigured()), false, 'older build cannot read new key');
    await close(downgraded);
    await close(reloaded);
    assert.deepEqual(errors, []);
    console.log('structure regression: v' + base.version + ' -> v' + targetVersion + ' -> reload, 6 unchanged GM values, rebind and downgrade, 5 snapshots after new undo, old undo', owned ? 'persisted' : 'refused');
  }
}
mainTest().catch(error => { console.error(error); process.exitCode = 1; });
