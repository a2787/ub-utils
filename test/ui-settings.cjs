/* OmniBlock 设置面板信息架构与操作一致性（OB-UI-001）回归测试。
 * 夹具是人工合成 B站评论 DOM；本测试不访问真实站点或真实模型。
 * 覆盖：分组导航（UI-IA-1）、名单搜索/平台筛选与计数（UI-LIST-1）、
 * 撤销窗口默认 10 秒且可配置（UI-UNDO-1）、最近本地屏蔽操作与撤销
 * （UI-ACTIONS-1）、关键路径自建确认浮层（UI-MODAL-1，含源码级断言）。
 * 运行：node test/ui-settings.cjs；加 --undo-only 仅跑源码断言和 OB-UI-005
 */
const { launchChromium, ROOT } = require('./runtime.cjs');
const fs = require('node:fs');
const path = require('node:path');
const { isDeepStrictEqual } = require('node:util');

const USERSCRIPT = fs.readFileSync(path.join(ROOT, 'omniblock.user.js'), 'utf8');
const LOCAL_VERSION = (USERSCRIPT.match(/\/\/\s*@version\s+([\d.]+)/) || [, '0.0.0'])[1];

// 源码级基线（OB-UI-001 之前）：openOptions 一带共 7 处 window.confirm(
// （3 处 AI 提示词/Key 管理 + 退出账户/清空日志/恢复快照/Key 清除），本轮
// 只允许保留 AI 提示词/Key 管理那 4 处；openOptions 函数体内不允许出现
// window.confirm/window.prompt/alert。
const BASELINE_WINDOW_CONFIRM = 7;
const MAX_WINDOW_CONFIRM = 4;

const SHIM = `
window.__gm = { 'omniblock:data:v1': JSON.stringify({ version:1, persons:{}, settings:{ enabled:true, hideMode:'collapse', showHoverButton:true, douyinAutoSkip:true, skipCap:6, showQuickBlock:true, quickBlockNoConfirm:false, showBulkBlock:true, localBackupEnabled:false, logEnabled:false } }) };
window.__nativeDialogs = { confirm: 0, prompt: 0, alert: 0 };
window.confirm = (msg) => { window.__nativeDialogs.confirm++; return true; };
window.prompt = (msg) => { window.__nativeDialogs.prompt++; return ''; };
window.alert = (msg) => { window.__nativeDialogs.alert++; };
window.GM_getValue = (k,d) => (k in window.__gm ? window.__gm[k] : d);
window.GM_setValue = (k,v) => { window.__gm[k] = v; };
window.GM_deleteValue = (k) => { delete window.__gm[k]; };
window.GM_addStyle = (css) => { const add=()=>{ const s=document.createElement('style'); s.textContent=css; (document.head||document.documentElement).appendChild(s); }; if(document.head||document.documentElement) add(); else document.addEventListener('DOMContentLoaded', add); };
window.__menus = new Map();
window.GM_registerMenuCommand = (name, callback) => window.__menus.set(name, callback);
window.GM_addValueChangeListener = () => {};
window.GM_info = { script: { name:'本地内容过滤增强', version:'${LOCAL_VERSION}', namespace:'https://github.com/a2787/ub-utils' } };
window.GM_xmlhttpRequest = (o) => { if (o && o.onerror) { try { o.onerror(new Error('no net in test')); } catch(e){} } return { abort(){} }; };
window.GM_openInTab = () => {};
`;

const FIXTURE = `<!doctype html><html><head><meta charset="utf-8"><title>OmniBlock 设置面板人工合成回归页</title></head><body>
<bili-comments id="comments"></bili-comments>
<div class="up-detail-top"><a class="up-name" href="//space.bilibili.com/888">设置回归作者</a></div>
<script>
const comments = document.getElementById('comments');
const commentsRoot = comments.attachShadow({mode:'open'});
const style = document.createElement('style');
style.textContent = 'bili-comment-thread-renderer{display:block;min-height:24px;margin:0;padding:0}';
commentsRoot.appendChild(style);
function makeComment(mid, uname) {
  const thread = document.createElement('bili-comment-thread-renderer');
  thread.id = 'comment-' + mid;
  const threadRoot = thread.attachShadow({mode:'open'});
  const renderer = document.createElement('bili-comment-renderer');
  renderer.__data = { mid: String(mid), member: { mid: String(mid), uname } };
  const root = renderer.attachShadow({mode:'open'});
  const link = document.createElement('a'); link.className = 'user-name'; link.href = '//space.bilibili.com/' + mid; link.textContent = uname;
  const richText = document.createElement('bili-rich-text'); richText.textContent = '人工合成正文 ' + mid;
  const menu = document.createElement('bili-comment-menu'); menu.__data = { member: { mid: String(mid), uname } };
  const menuRoot = menu.attachShadow({mode:'open'});
  const list = document.createElement('ul'); list.id = 'options';
  for (const label of ['加入黑名单', '举报']) { const item = document.createElement('li'); item.textContent = label; list.appendChild(item); }
  menuRoot.appendChild(list);
  root.append(link, richText, menu);
  threadRoot.appendChild(renderer);
  commentsRoot.appendChild(thread);
  return renderer;
}
window.__commentRenderer = (mid) => commentsRoot.querySelector('#comment-' + mid).shadowRoot.querySelector('bili-comment-renderer');
makeComment(111, 'Alice');
makeComment(222, 'Bob');
<\/script>
</body></html>`;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// OB-UI-005：地址、身份、列表与 GM 都是人工合成。每例新文档，仅重载例传递 GM。
const fixtureUrl = 'https://www.bilibili.com/video/ui-settings-fixture';
async function runUndoCases(page, report) {
  const A = 'bili:uid:111', B = 'bili:uid:222';
  const quickA = ['quick', A], quickB = ['quick', B];
  const quick = (...mids) => page.evaluate((ids) => {
    for (const mid of ids) {
      window.__commentRenderer(mid).shadowRoot.querySelector('bili-comment-menu')
        .shadowRoot.querySelector('.ob-quick').click();
    }
  }, mids);
  const menu = () => page.evaluate(() => window.__menus.get('撤销上一次本地屏蔽')());
  const toast = page.locator('#ob-toast button');
  async function bulk() {
    await page.evaluate(() => {
      const modal = document.createElement('div');
      modal.id = 'undo-list';
      modal.setAttribute('role', 'dialog');
      modal.innerHTML = '<header>人工合成用户</header><a href="//space.bilibili.com/111">Alice</a><a href="//space.bilibili.com/222">Bob</a>';
      document.body.appendChild(modal);
    });
    await page.locator('#undo-list .ob-bulk').evaluate(button => button.click());
    await page.locator('#ob-confirm .ob-ok').click();
    await toast.waitFor();
  }

  // 累积差异，避免历史残留的首个失败掩盖后续误删。
  async function scenario(name, run) {
    const errors = [];
    function check(step, actual, expected) {
      if (!isDeepStrictEqual(actual, expected)) {
        errors.push(step + ' 实际 ' + JSON.stringify(actual) + ' 预期 ' + JSON.stringify(expected));
      }
    }
    async function state(step, keys, history) {
      const result = await page.evaluate((ids) => {
        const data = JSON.parse(window.__gm['omniblock:data:v1']);
        const saved = JSON.parse(window.__gm['omniblock:recent-actions:v1'] || '[]');
        const entries = window.OB.recentActions.list();
        const summarize = items => items.map(e => [e.type, ...e.addedKeys.slice().sort()]);
        return {
          index: ids.filter(key => window.OB.Index.isBlocked(key)),
          stored: Object.values(data.persons).flatMap(p => p.identities).sort(),
          history: summarize(entries), saved: summarize(saved),
          ids: entries.map(e => e.id), savedIds: saved.map(e => e.id),
        };
      }, [A, B]);
      check(step + ' 名单', result.index, keys);
      check(step + ' GM名单与内存', result.stored, result.index);
      check(step + ' 历史', result.history, history);
      check(step + ' GM历史与内存', result.saved, result.history);
      check(step + ' GM操作ID', result.savedIds, result.ids);
      return result.ids;
    }
    try {
      await page.goto(fixtureUrl, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(() => !!window.OB);
      await page.evaluate(() => {
        window.OB.Store.setSetting('quickBlockNoConfirm', true);
        window.OB.setupQuickBlock();
      });
      for (const mid of [111, 222]) {
        await page.locator('#comment-' + mid + ' .ob-quick').first().waitFor({ state: 'attached' });
      }
      await run(state, check);
    } catch (e) { errors.push(e.message); }
    if (errors.length) report.fail.push(name + ' ' + errors.join('；'));
    else report.pass.push(name);
  }

  for (const useToast of [false, true]) {
    await scenario(useToast ? 'UI-005-2 浮条撤 B 后菜单撤 A' : 'UI-005-1 菜单倒序与空提示', async (state, check) => {
      await quick(111, 222);
      await state('连点', [A, B], [quickB, quickA]);
      if (useToast) await toast.click();
      else await menu();
      await state('撤B', [A], [quickA]);
      await menu();
      check('菜单撤A提示', await page.locator('#ob-toast').innerText(), '已撤销 1 项');
      await state('撤A', [], []);
      await menu();
      check('空提示', await page.locator('#ob-toast').innerText(), '没有可撤销的本地屏蔽');
      await state('空撤销', [], []);
    });
  }

  for (const reload of [false, true]) {
    await scenario(reload ? 'UI-005-4 GM重载后旧批量不可撤' : 'UI-005-3 重加后旧批量不可撤', async (state, check) => {
      await bulk();
      const [oldId] = await state('批量', [A, B], [['bulk', A, B]]);
      await toast.click();
      await state('浮条撤批量', [], []);
      await quick(111);
      const [newId] = await state('重加', [A], [quickA]);
      if (reload) {
        await page.evaluate(() => sessionStorage.setItem('syntheticGM', JSON.stringify(window.__gm)));
        await page.reload({ waitUntil: 'domcontentloaded' });
        await page.waitForFunction(() => !!window.OB);
        await state('重载', [A], [quickA]);
      }
      await page.evaluate(() => window.OB.openOptions());
      const rows = page.locator('#ob-recent-actions .ob-recent-item');
      await rows.first().waitFor({ state: 'attached' });
      check('面板仅有新操作', await rows.evaluateAll((items, id) =>
        items.map(item => item.dataset.recentId === id ? 'new' : 'other'), newId), ['new']);
      const oldButton = page.locator('#ob-recent-actions [data-recent-id="' + oldId + '"] .ob-recent-undo');
      if (await oldButton.count()) await oldButton.click();
      await state('旧操作检查后', [A], [quickA]);
    });
  }

  await scenario('UI-005-5 已失效浮条回调不得删除重加身份', async (state) => {
    await bulk();
    // 人工保留旧节点模拟迟到回调，菜单已替换浮条，非可见点击。
    await toast.evaluate(button => { window.__oldUndo = button; });
    await menu();
    await state('菜单撤批量', [], []);
    await quick(111);
    await state('重加', [A], [quickA]);
    await page.evaluate(() => window.__oldUndo.click());
    await state('迟到回调', [A], [quickA]);
  });

  await scenario('UI-005-6 混合批量只撤新增 B', async (state, check) => {
    await quick(111);
    const [owner] = await state('已有A', [A], [quickA]);
    await bulk();
    await state('混合批量', [A, B], [['bulk', B], quickA]);
    await toast.click();
    const remaining = await state('撤批量', [A], [quickA]);
    check('保留原操作', remaining.includes(owner), true);
  });
  await scenario('UI-005-7 重复快捷不产生虚假撤销', async (state, check) => {
    await quick(111);
    const [owner] = await state('首次', [A], [quickA]);
    await quick(111);
    check('保留原操作', await state('重复', [A], [quickA]), [owner]);
    check('重复浮条撤销按钮', await toast.count(), 0);
  });
  await scenario('UI-005-8 已删除又手动添加的身份不属于原批量', async (state) => {
    await bulk();
    await page.evaluate(key => {
      window.OB.Store.removeIdentity(key);
      window.OB.Store.addIdentities([key], '重新手动添加');
    }, A);
    await menu();
    await state('只撤仍属原批量的 B', [A], []);
  });
  await scenario('UI-005-9 升级后旧版重叠记录不影响有归属的新记录', async (state) => {
    await quick(111);
    await page.evaluate(key => {
      const saved = window.__gm;
      const actionKey = 'omniblock:recent-actions:v1';
      const [fresh] = JSON.parse(saved[actionKey]);
      // 模拟尚在运行的 0.64.0 留下的另一条批量记录，不带归属信息。
      const stale = { type: 'bulk', id: 'a_old', at: fresh.at - 1000, addedKeys: [key, 'bili:uid:222'] };
      saved[actionKey] = JSON.stringify([fresh, stale]);
      sessionStorage.setItem('syntheticGM', JSON.stringify(saved));
    }, A);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.OB);
    await page.evaluate(() => {
      window.OB.recentActions.undoById('a_old');
      window.OB.Store.setSetting('skipCap', 8); // 下一次本地保存清理已失效的历史
    });
    await state('旧版无效记录不能删除 A', [A], [quickA]);
  });
  await scenario('UI-005-10 菜单一次跳过已手动删除项', async (state) => {
    await quick(111, 222);
    await page.evaluate(key => window.OB.Store.removeIdentity(key), B);
    await menu();
    await state('只剩 A 时菜单一步撤销', [], []);
  });
  for (const entry of ['菜单', '浮条', '面板']) {
    await scenario('UI-005-11 ' + entry + '撤销未落盘须提示并保留重试', async (state, check) => {
      await quick(111);
      await page.evaluate(() => {
        const original = window.GM_setValue;
        window.GM_setValue = (key, value) => {
          if (key === 'omniblock:data:v1') throw new Error('synthetic write failure');
          original(key, value);
        };
        window.__retry = (usePanel) => {
          window.GM_setValue = original;
          if (usePanel) {
            if (!document.querySelector('#ob-panel')) window.OB.openOptions();
            const button = document.querySelector('#ob-retry-write');
            if (!button || button.hidden || button.disabled) return false;
            button.click();
            return !window.OB.Store.storageStatus().persist.pendingLocalWrite && button.hidden;
          }
          return window.OB.Store.setSetting('skipCap', window.OB.Store.getSetting('skipCap'));
        };
      });
      if (entry === '菜单') await menu();
      if (entry === '浮条') await toast.click();
      if (entry === '面板') {
        await page.evaluate(() => window.OB.openOptions());
        await page.locator('#ob-recent-actions .ob-recent-undo').first().click();
      }
      const pending = await page.evaluate(() => ({
        warned: /未确认落盘/.test(document.querySelector('#ob-toast')?.textContent || ''),
        pending: window.OB.Store.storageStatus().persist.pendingLocalWrite,
        original: Object.keys(JSON.parse(window.__gm['omniblock:data:v1']).persons).length,
        history: JSON.parse(window.__gm['omniblock:recent-actions:v1']).length,
      }));
      check('失败阶段', pending, { warned: true, pending: true, original: 1, history: 1 });
      check('重试', await page.evaluate(usePanel => window.__retry(usePanel), entry !== '菜单'), true);
      await state('重试落盘', [], []);
    });
  }
}

(async () => {
  const report = { pass: [], fail: [], console: [], pageErrors: [] };

  // ---- 源码级断言（node 部分，旧源码上必然失败） ----
  const openOptionsStart = USERSCRIPT.indexOf('function openOptions()');
  const openOptionsEnd = USERSCRIPT.indexOf('// 8. 启动', openOptionsStart);
  const openOptionsSource = openOptionsStart >= 0 && openOptionsEnd > openOptionsStart
    ? USERSCRIPT.slice(openOptionsStart, openOptionsEnd) : '';
  const totalConfirm = (USERSCRIPT.match(/window\.confirm\(/g) || []).length;
  const totalAlert = (USERSCRIPT.match(/[^.\w]alert\(/g) || []).length;
  if (openOptionsSource
    && !openOptionsSource.includes('window.confirm(')
    && !openOptionsSource.includes('window.prompt(')
    && !openOptionsSource.includes('alert(')) {
    report.pass.push('UI-SRC-1 openOptions 函数体内不再使用 window.confirm/prompt/alert（改为自建浮层）');
  } else report.fail.push('UI-SRC-1 openOptions 仍使用原生对话框');
  if (totalConfirm <= MAX_WINDOW_CONFIRM && BASELINE_WINDOW_CONFIRM - totalConfirm >= 3) {
    report.pass.push('UI-SRC-2 全源码 window.confirm( 从基线 ' + BASELINE_WINDOW_CONFIRM + ' 处降到 ' + totalConfirm + ' 处（仅保留 AI 提示词/Key 管理）');
  } else report.fail.push('UI-SRC-2 window.confirm( 数量未按要求下降：' + totalConfirm);
  if (totalAlert === 0) report.pass.push('UI-SRC-3 全源码不再使用 alert(');
  else report.fail.push('UI-SRC-3 源码仍存在 alert(：' + totalAlert);
  const snapshotSource = USERSCRIPT.slice(USERSCRIPT.indexOf('function snapshotObject'), USERSCRIPT.indexOf('function snapshotFingerprint'));
  if (USERSCRIPT.includes('omniblock:recent-actions:v1')
    && snapshotSource && !snapshotSource.includes('recent-actions')
    && (USERSCRIPT.match(/omniblock:recent-actions:v1/g) || []).length === 1) {
    report.pass.push('UI-SRC-4 recent-actions 使用独立 GM 键，且不进入 Store 快照/导出序列化');
  } else report.fail.push('UI-SRC-4 recent-actions 存储键边界不成立');

  const browser = await launchChromium({ headless: true, args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'] });
  const page = await browser.newPage({ serviceWorkers: 'block' });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') report.console.push('[' + m.type() + '] ' + m.text()); });
  page.on('pageerror', (e) => report.pageErrors.push(String(e)));
  await page.route('**/*', (route) => route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: FIXTURE }));
  await page.addInitScript({ content: SHIM + `
    if (sessionStorage.getItem('syntheticGM')) {
      window.__gm = JSON.parse(sessionStorage.getItem('syntheticGM'));
      sessionStorage.removeItem('syntheticGM');
    }
    window.__OB_TEST_HOOKS__="omniblock-test-only";
  ` + USERSCRIPT + '\n//# sourceURL=omniblock-ui-settings.cjs' });

  async function runSettingsCases() {
    await page.goto(fixtureUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.OB, null, { timeout: 8000 });
    // 与 quickblock.cjs 相同：新增/初始评论菜单的本地入口由菜单扫描循环注入；
    // 显式唤醒一次并等待 .ob-quick 出现。
    await page.evaluate(() => window.OB.setupQuickBlock());
    await page.waitForFunction(() => {
      const renderer = window.__commentRenderer && window.__commentRenderer('111');
      return !!(renderer && renderer.shadowRoot.querySelector('bili-comment-menu') &&
        renderer.shadowRoot.querySelector('bili-comment-menu').shadowRoot.querySelector('.ob-quick'));
    }, null, { timeout: 10000 });

    // ---- UI-UNDO-1a：默认撤销窗口 10 秒（纯函数 + 设置默认值） ----
    const undoDefault = await page.evaluate(() => ({
      helper: window.OB.ui.undoToastDurationMs(),
      setting: window.OB.Store.getSetting('undoToastSeconds'),
      clamped: (window.OB.Store.setSetting('undoToastSeconds', 99), window.OB.Store.getSetting('undoToastSeconds')),
    }));
    await page.evaluate(() => window.OB.Store.setSetting('undoToastSeconds', 10));
    if (undoDefault.helper === 10000 && undoDefault.setting === 10 && undoDefault.clamped === 30) {
      report.pass.push('UI-UNDO-1a 默认撤销窗口 10000ms；undoToastSeconds 按 5–30 收敛（99→30）');
    } else report.fail.push('UI-UNDO-1a 撤销窗口默认/收敛异常：' + JSON.stringify(undoDefault));

    // ---- UI-ACTIONS-1 + UI-UNDO-1b：快捷拉黑 → 最近操作 → 撤销；默认窗口行为 ≥8s ----
    const quickBlock = await page.evaluate(async () => {
      const renderer = window.__commentRenderer('111');
      const button = renderer.shadowRoot.querySelector('bili-comment-menu').shadowRoot.querySelector('.ob-quick');
      button.click(); await new Promise((resolve) => setTimeout(resolve, 100));
      const confirm = document.getElementById('ob-confirm');
      if (!confirm) return { confirm: false };
      confirm.querySelector('.ob-ok').click(); await new Promise((resolve) => setTimeout(resolve, 120));
      return {
        confirm: true,
        blocked: window.OB.Index.isBlocked('bili:uid:111'),
        toastShown: !!document.getElementById('ob-toast'),
      };
    });
    if (!(quickBlock.confirm && quickBlock.blocked && quickBlock.toastShown)) {
      report.fail.push('UI-ACTIONS-1 快捷拉黑未完成：' + JSON.stringify(quickBlock));
    }
    // 旧行为 5 秒后 toast 已消失；新默认 10 秒时 8.3s 仍在。
    await wait(8300);
    const toastStillThere = await page.evaluate(() => ({ toast: !!document.getElementById('ob-toast') }));
    await page.waitForFunction(() => !document.getElementById('ob-toast'), null, { timeout: 5000 })
      .then(() => { report.pass.push('UI-UNDO-1b 默认撤销 toast 在 8.3s 时仍在、10s 窗口内消失（旧行为 5s 必失败）'); })
      .catch(() => report.fail.push('UI-UNDO-1b 撤销 toast 未在 10s 窗口后消失'));
    if (toastStillThere.toast) report.pass.push('UI-UNDO-1b 在 8.3s 时 toast 仍然存在（默认 10s 窗口）');
    else report.fail.push('UI-UNDO-1b 8.3s 时 toast 已消失，说明撤销窗口短于 10s');

    // 最近本地屏蔽操作：打开面板检查条目与撤销。
    await page.evaluate(() => window.OB.openOptions());
    await wait(150);
    const recent = await page.evaluate(async () => {
      const wrap = document.querySelector('#ob-recent-actions');
      const entry = wrap && wrap.querySelector('.ob-recent-item');
      const before = {
        wrapPresent: !!wrap,
        entryPresent: !!entry,
        type: entry && entry.dataset.recentType,
        count: entry && entry.dataset.recentCount,
        text: entry && entry.textContent,
        hasUndo: !!(entry && entry.querySelector('.ob-recent-undo')),
        stored: window.OB.recentActions.list().length,
      };
      if (!entry) return before;
      entry.querySelector('.ob-recent-undo').click();
      await new Promise((resolve) => setTimeout(resolve, 150));
      return {
        ...before,
        blockedAfter: window.OB.Index.isBlocked('bili:uid:111'),
        entriesAfterDom: document.querySelectorAll('#ob-recent-actions .ob-recent-item').length,
        storedAfter: window.OB.recentActions.list().length,
      };
    });
    if (recent.wrapPresent && recent.entryPresent && recent.type === 'quick' && Number(recent.count) === 1
      && recent.hasUndo && recent.stored === 1 && recent.blockedAfter === false
      && recent.entriesAfterDom === 0 && recent.storedAfter === 0) {
      report.pass.push('UI-ACTIONS-1 快捷拉黑后最近操作含 1 条 quick 记录，撤销后身份移出名单且记录删除');
    } else report.fail.push('UI-ACTIONS-1 最近操作/撤销异常：' + JSON.stringify(recent));
    const recentKeyIsolated = await page.evaluate(() => ({
      key: Object.keys(window.__gm).includes('omniblock:recent-actions:v1'),
      exportHasRecent: window.OB.Store.exportJSON().includes('recent-actions'),
    }));
    if (recentKeyIsolated.key && !recentKeyIsolated.exportHasRecent) {
      report.pass.push('UI-ACTIONS-1b recent-actions 落在独立 GM 键，主名单导出不含该数据');
    } else report.fail.push('UI-ACTIONS-1b recent-actions 存储隔离失败：' + JSON.stringify(recentKeyIsolated));

    // ---- UI-UNDO-1c：把窗口调成 5 秒后 toast 提前消失 ----
    await page.evaluate(() => document.querySelector('#ob-panel .ob-close').click());
    await page.evaluate(() => window.OB.Store.setSetting('undoToastSeconds', 5));
    await page.evaluate(async () => {
      const renderer = window.__commentRenderer('222');
      const button = renderer.shadowRoot.querySelector('bili-comment-menu').shadowRoot.querySelector('.ob-quick');
      button.click(); await new Promise((resolve) => setTimeout(resolve, 100));
      const confirm = document.getElementById('ob-confirm');
      if (confirm) confirm.querySelector('.ob-ok').click();
    });
    await wait(2000);
    const toastShort1 = await page.evaluate(() => !!document.getElementById('ob-toast'));
    await page.waitForFunction(() => !document.getElementById('ob-toast'), null, { timeout: 6000 })
      .then(() => { report.pass.push('UI-UNDO-1c undoToastSeconds=5 时 toast 在 5s 窗口内消失（2s 时仍可见）'); })
      .catch(() => report.fail.push('UI-UNDO-1c 5 秒窗口未生效'));
    if (!toastShort1) report.fail.push('UI-UNDO-1c 2s 时 toast 已消失，无法证明窗口被测到');
    // 清理 UI-UNDO-1c 写入的身份，保证后续名单计数断言只针对本节种子数据。
    await page.evaluate(() => window.OB.Store.removeIdentities(['bili:uid:222']));

    // ---- UI-LIST-1：名单搜索/平台筛选/计数行/空态 ----
    await page.evaluate(() => {
      window.OB.Store.addIdentities(['bili:uid:700001'], '搜索测试甲', '甲的人工合成备注');
      window.OB.Store.addIdentities(['weibo:uid:700002'], '搜索测试乙', '');
      window.OB.Store.addIdentities(['bili:uid:700003'], 'CaseUser', '');
    });
    await page.evaluate(() => window.OB.openOptions());
    await wait(200);
    const listBase = await page.evaluate(() => ({
      count: document.querySelector('#ob-list-count') && document.querySelector('#ob-list-count').textContent,
      rows: document.querySelectorAll('#ob-list .ob-item').length,
    }));
    const searchFilter = await page.evaluate(async () => {
      const search = document.querySelector('#ob-list-search');
      const platform = document.querySelector('#ob-list-platform');
      const read = () => ({
        count: document.querySelector('#ob-list-count').textContent,
        rows: document.querySelectorAll('#ob-list .ob-item').length,
        empty: document.querySelector('#ob-list .ob-list-empty') && document.querySelector('#ob-list .ob-list-empty').textContent || '',
      });
      const result = {};
      search.value = '700001';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      result.byIdentityKey = read();
      search.value = 'caseuser';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      result.caseInsensitive = read();
      search.value = '不存在ZZZ';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      result.noMatch = read();
      search.value = '';
      search.dispatchEvent(new Event('input', { bubbles: true }));
      platform.value = 'weibo';
      platform.dispatchEvent(new Event('change', { bubbles: true }));
      result.weiboOnly = read();
      platform.value = 'all';
      platform.dispatchEvent(new Event('change', { bubbles: true }));
      result.backToAll = read();
      return result;
    });
    if (listBase.count === '显示 3 / 共 3' && listBase.rows === 3) {
      report.pass.push('UI-LIST-1 计数行初始为「显示 3 / 共 3」，逐行渲染 3 条');
    } else report.fail.push('UI-LIST-1 名单初始计数异常：' + JSON.stringify(listBase));
    if (searchFilter.byIdentityKey.count === '显示 1 / 共 3' && searchFilter.byIdentityKey.rows === 1
      && searchFilter.caseInsensitive.rows === 1
      && searchFilter.noMatch.rows === 0 && searchFilter.noMatch.empty.includes('没有匹配的记录')
      && searchFilter.weiboOnly.rows === 1 && searchFilter.weiboOnly.count === '显示 1 / 共 3'
      && searchFilter.backToAll.rows === 3) {
      report.pass.push('UI-LIST-1 身份键搜索、大小写不敏感搜索、空态文案、平台筛选与计数行全部生效');
    } else report.fail.push('UI-LIST-1 搜索/筛选异常：' + JSON.stringify({ searchFilter }));

    // ---- UI-IA-1：分组导航与分组顺序 ----
    const nav = await page.evaluate(async () => {
      const navRow = document.querySelector('#ob-nav');
      const buttons = navRow ? Array.from(navRow.querySelectorAll('button[data-ob-nav-target]')) : [];
      const labels = buttons.map((b) => b.textContent.trim());
      const backup = document.getElementById('ob-group-backup');
      const logs = document.getElementById('ob-group-logs');
      const about = document.getElementById('ob-group-about');
      const order = backup && logs && about
        ? !!(backup.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING)
          && !!(about.compareDocumentPosition(logs) & Node.DOCUMENT_POSITION_FOLLOWING)
        : false;
      const box = document.querySelector('#ob-panel .ob-box');
      const before = box.scrollTop;
      const logsButton = buttons.find((b) => b.textContent.includes('日志诊断'));
      if (logsButton) logsButton.click();
      await new Promise((resolve) => setTimeout(resolve, 900));
      return { navPresent: !!navRow, labels, order, scrolled: box.scrollTop, scrollTopBefore: before };
    });
    if (nav.navPresent && nav.labels.join('|') === '屏蔽与名单|规则|备份与同步|更新与关于|日志诊断'
      && nav.order && nav.scrolled > nav.scrollTopBefore) {
      report.pass.push('UI-IA-1 导航行 5 个分组锚点齐全，日志诊断在备份与同步/更新与关于之后，点击锚点滚动生效');
    } else report.fail.push('UI-IA-1 分组导航异常：' + JSON.stringify(nav));

    // ---- UI-MODAL-1：清空日志路径使用自建浮层，confirm/cancel 都生效 ----
    await page.evaluate(() => {
      const logsButton = document.querySelector('#ob-nav button[data-ob-nav-target="ob-group-logs"]');
      if (logsButton) logsButton.click();
      window.OB.logs.record('ui-settings.modal-fixture', { safeCount: 1 }, { force: true, immediate: true });
    });
    await wait(200);
    const modal = await page.evaluate(async () => {
      const read = () => ({
        modal: !!document.getElementById('ob-modal'),
        message: document.querySelector('#ob-modal .ob-modal-message') && document.querySelector('#ob-modal .ob-modal-message').textContent || '',
      });
      document.getElementById('ob-log-clear').click();
      await new Promise((resolve) => setTimeout(resolve, 100));
      const opened = read();
      const hasCancel = !!(document.querySelector('#ob-modal .ob-modal-no'));
      const hasOk = !!(document.querySelector('#ob-modal .ob-modal-ok'));
      document.querySelector('#ob-modal .ob-modal-no').click();
      await new Promise((resolve) => setTimeout(resolve, 100));
      const afterCancel = read();
      const eventsAfterCancel = window.OB.logs.status().events;
      document.getElementById('ob-log-clear').click();
      await new Promise((resolve) => setTimeout(resolve, 100));
      document.querySelector('#ob-modal .ob-modal-ok').click();
      await new Promise((resolve) => setTimeout(resolve, 100));
      const afterConfirm = read();
      const eventsAfterConfirm = window.OB.logs.status().events;
      return { opened, hasCancel, hasOk, afterCancel, eventsAfterCancel, afterConfirm, eventsAfterConfirm,
        native: { confirm: window.__nativeDialogs.confirm, prompt: window.__nativeDialogs.prompt, alert: window.__nativeDialogs.alert } };
    });
    if (modal.opened.modal && modal.opened.message.includes('清空本机保存的全部 OmniBlock 运行日志')
      && modal.hasCancel && modal.hasOk && modal.afterCancel.modal === false
      && modal.eventsAfterCancel > 0 && modal.afterConfirm.modal === false && modal.eventsAfterConfirm === 0) {
      report.pass.push('UI-MODAL-1 清空日志打开自建浮层：取消保留日志、确认后日志清空');
    } else report.fail.push('UI-MODAL-1 清空日志浮层异常：' + JSON.stringify(modal));
    if (modal.native.confirm === 0 && modal.native.prompt === 0 && modal.native.alert === 0) {
      report.pass.push('UI-MODAL-1b 本轮全部交互 0 次原生 confirm/prompt/alert');
    } else report.fail.push('UI-MODAL-1b 出现原生对话框调用：' + JSON.stringify(modal.native));

    // 撤销窗口数字输入同步设置（面板内可见控件）。
    await page.evaluate(() => window.OB.Store.setSetting('undoToastSeconds', 10));
    await page.evaluate(() => { const c = document.querySelector('#ob-panel .ob-close'); if (c) c.click(); });
    await page.evaluate(() => window.OB.openOptions()); // 重新打开面板，让输入框读到重置后的默认值
    await wait(150);
    const undoInput = await page.evaluate(() => {
      const input = document.querySelector('#ob-undo-seconds');
      if (!input) return { present: false };
      const initial = input.value;
      input.value = '3';
      input.dispatchEvent(new Event('change', { bubbles: true }));
      return { present: true, initial, afterLow: input.value, stored: window.OB.Store.getSetting('undoToastSeconds') };
    });
    if (undoInput.present && undoInput.initial === '10' && undoInput.afterLow === '5' && undoInput.stored === 5) {
      report.pass.push('UI-UNDO-1d 面板撤销窗口输入存在，输入 3 被收敛为 5 并写回设置');
    } else report.fail.push('UI-UNDO-1d 撤销窗口输入异常：' + JSON.stringify(undoInput));
  }

  try {
    if (!process.argv.includes('--undo-only')) await runSettingsCases();
  } catch (error) {
    report.fail.push('TEST-RUNNER 异常：' + (error && error.stack || error));
  }

  page.setDefaultTimeout(6000);
  await runUndoCases(page, report);
  await browser.close();
  console.log('==== OmniBlock 设置与撤销回归（OB-UI-001 / OB-UI-005）v' + LOCAL_VERSION + ' ====');
  console.log('PASS:', report.pass.length);
  for (const item of report.pass) console.log('  PASS', item);
  console.log('FAIL:', report.fail.length);
  for (const item of report.fail) console.log('  FAIL', item);
  console.log('ERRORS:', JSON.stringify({ pageErrors: report.pageErrors, console: report.console }));
  if (report.fail.length || report.pageErrors.length || report.console.length) process.exitCode = 1;
})();
