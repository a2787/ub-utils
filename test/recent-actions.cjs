// OB-UI-005 structure regression：node test/recent-actions.cjs
// 人工合成身份、内存 GM 和跨标签通知。各 VM 执行原始 Store / RecentActions，无浏览器或网络。
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const MAIN = 'omniblock:data:v1', HISTORY = 'omniblock:recent-actions:v1';
const [A, B, C] = ['111', '222', '333'].map(id => 'bili:uid:' + id);
const source = fs.readFileSync(path.join(__dirname, '..', 'omniblock.user.js'), 'utf8');
const start = source.indexOf("const STORAGE_KEY = '" + MAIN + "'");
const recent = source.indexOf('const RecentActions = (function', start);
const end = source.indexOf('\n  })();', recent);
assert(start >= 0 && recent > start && end > recent, 'Store / RecentActions 源码边界已变化');
const script = new vm.Script(source.slice(start, end) + '\n  })();\n({ Store, RecentActions })');
const noop = () => {};
const identity = key => /^bili:uid:\d+$/.test(key) ? key : '';

function fixture() {
  const gm = { [MAIN]: JSON.stringify({ version: 1, persons: {}, settings: { localBackupEnabled: false } }) };
  const writes = [];
  const history = () => JSON.parse(gm[HISTORY] ?? '[]');
  const ids = () => history().map(row => row.id);
  const keys = () => Object.values(JSON.parse(gm[MAIN]).persons).flatMap(p => p.identities).sort();

  function tab(...failedKeys) {
    const failures = new Set(failedKeys), listeners = new Map();
    const { Store: store, RecentActions: actions } = script.runInNewContext({
      Date: class extends Date { static now() { return 1700000000000; } },
      storageBridgeDegraded: false, RuntimeResources: { add: () => noop }, EventLog: { record: noop },
      recordErrorSafe: (name, error) => { if (error?.name === 'ReferenceError') throw error; },
      normalizeIdentityKey: identity, normalizeIdentityKeys: keys => [...new Set(keys.map(identity).filter(Boolean))],
      clamp: (n, min, max) => Math.max(min, Math.min(max, n)),
      DANMAKU_RULE_SETTING_KEYS: {}, DANMAKU_EXEMPTION_SETTING_KEYS: {},
      normalizeAIProviderUrl: noop, normalizeAIModel: noop, sanitizeAIRules: noop,
      normalizeAIFactRetrievalMode: noop, normalizeAIFactRetrievalUrl: noop, AI_FACT_RETRIEVAL_DEFAULT_URL: '',
      GM_getValue(key, fallback) {
        if (failures.has(key)) throw new Error('synthetic-read-failure');
        return key in gm ? gm[key] : fallback;
      },
      GM_setValue(key, value) { writes.push(key); gm[key] = value; },
      GM_addValueChangeListener(key, fn) { listeners.set(key, fn); },
    });
    store.persons();
    // 写入立即共享，远端通知由测试决定何时投递，模拟延迟或两个键的通知乱序。
    function notify(...keys) {
      for (const key of keys) listeners.get(key)(key, undefined, gm[key], true);
    }
    function add(key, handlers, beforeRecord) {
      const result = store.addIdentities([key], '人工合成');
      assert.equal(result.persisted, true, '夹具主名单未落盘');
      assert.deepEqual([...result.addedKeys], [key]);
      if (beforeRecord) beforeRecord();
      return actions.record({ type: 'quick', addedKeys: result.addedKeys }, handlers).id;
    }
    return { store, actions, failures, notify, add, ids: () => Array.from(actions.list(), row => row.id) };
  }
  return { gm, writes, history, ids, keys, tab };
}

let passed = 0, failed = 0;
function test(name, run) {
  try {
    run(fixture());
    console.log('PASS', name);
    passed++;
  } catch (error) {
    console.error('FAIL', name, error.message.split('\n')[0], error.stack.split('\n').find(line => line.includes('recent-actions.cjs:')) || '');
    failed++;
  }
}

test('1A 旧版无 owner 记录不能认领重加的 A', ({ tab, gm, history, keys }) => {
  const id = tab().add(A);
  const [legacy] = history();
  delete legacy.owners;
  gm[HISTORY] = JSON.stringify([legacy]);
  const x = tab();
  const original = x.store.identityOwner(A);
  assert(x.store.removeIdentity(A));
  assert(x.store.addIdentities([A], '重新添加').persisted);
  assert.notEqual(x.store.identityOwner(A), original);
  const result = x.actions.undoById(id);
  assert.deepEqual(keys(), [A], '旧记录误删了新 A');
  assert.equal(result.ok, false);
});

test('1B 即使身份仍在，旧版无 owner 历史也没有删除权', ({ tab, gm, history, keys }) => {
  tab().add(A);
  const [legacy] = history();
  delete legacy.owners;
  gm[HISTORY] = JSON.stringify([legacy]);
  const result = tab().actions.undoLast();
  assert.deepEqual(keys(), [A], '无 owner 历史删除了 A');
  assert.equal(result.ok, false);
});

test('2A 主名单通知先到，旧缓存不得回写覆盖远端 B', ({ tab, ids, keys, writes }) => {
  const x = tab();
  x.add(A);
  const y = tab();
  assert(y.actions.undoLast().ok);
  const b = y.add(B);
  assert.deepEqual(ids(), [b]);
  writes.length = 0;
  x.notify(MAIN);
  assert.deepEqual(ids(), [b], '主名单通知丢失远端 B 历史');
  x.notify(HISTORY);
  assert.deepEqual(x.ids(), [b]);
  assert.deepEqual(keys(), [B]);
  assert.deepEqual(writes, [], '被动刷新不应写回');
});

test('2B 历史通知先到，无需打开面板即取消回调且只取消一次', ({ tab }) => {
  let cancelled = 0;
  const x = tab();
  x.add(A, { cancel: () => cancelled++ });
  assert(tab().actions.undoLast().ok);
  x.notify(HISTORY, MAIN);
  assert.equal(cancelled, 1, '通知结束时回调未取消');
  x.notify(MAIN, HISTORY);
  assert.deepEqual(x.ids(), []);
  assert.equal(cancelled, 1);
});

test('3A 主名单读取失败时撤销，恢复后有效历史仍在', ({ tab, ids, keys }) => {
  const a = tab().add(A);
  const x = tab(MAIN);
  assert(x.store.hasUnconfirmedWrites());
  assert.equal(x.actions.undoLast().ok, false);
  assert.deepEqual(ids(), [a]);
  x.failures.clear();
  x.notify(MAIN);
  assert.equal(x.store.hasUnconfirmedWrites(), false);
  assert.deepEqual(keys(), [A]);
  assert.deepEqual(ids(), [a], '主名单恢复后写空了历史');
  assert.deepEqual(x.ids(), [a]);
});

test('3B 历史读取恢复后新增 B，保留 A 并落盘 B', ({ tab, ids }) => {
  const a = tab().add(A);
  const x = tab(HISTORY);
  x.actions.list();
  x.failures.clear();
  const b = x.add(B);
  assert.deepEqual(ids(), [b, a], '历史恢复后未合并新旧记录');
  assert.deepEqual(x.ids(), [b, a]);
});

test('4 带 owner 的历史在新实例恢复，按原 ID 正常撤销', ({ tab, history, keys, ids }) => {
  const x = tab();
  const a = x.add(A);
  assert.deepEqual(history()[0].owners, [x.store.identityOwner(A)]);
  const y = tab();
  assert.deepEqual(y.ids(), [a]);
  assert(y.actions.undoById(a).ok);
  assert.deepEqual(keys(), []);
  assert.deepEqual(ids(), []);
});

test('5 历史读取恢复后无需远端通知即可重新列出 A', ({ tab, ids }) => {
  const a = tab().add(A);
  const x = tab(HISTORY);
  x.actions.list();
  x.failures.clear();
  assert.deepEqual(x.ids(), [a], '历史读取失败被永久缓存');
  assert.deepEqual(ids(), [a]);
});

test('6 写历史前远端抢先增加 B，未收历史通知也不能覆盖 B', ({ tab, ids, keys }) => {
  const x = tab();
  const a = x.add(A);
  let b;
  // X 已写完 C 的主名单，Y 在 X 记录历史前完成 B 的两次写入，尚未投递任何通知。
  const c = x.add(C, null, () => {
    b = tab().add(B);
    assert.deepEqual(ids(), [b, a]);
  });
  assert.deepEqual(keys(), [A, B, C]);
  assert(ids().includes(b), '本页新增 C 覆盖了远端 B');
  // 允许先保留本地待写项，收到通知后再合并，不限定并发操作的先后排序。
  x.notify(MAIN, HISTORY);
  assert.deepEqual(ids().sort(), [a, b, c].sort(), '通知后仍有历史丢失或重复');
});

for (const [name, raw] of [['7A 损坏 JSON', '{'], ['7B 非数组', '{}'], ['7C 数组内损坏记录', '[null]']]) {
  test(name + ' 不得被本页新增覆盖', ({ tab, gm, writes, keys }) => {
    gm[HISTORY] = raw;
    const x = tab();
    x.add(A);
    assert.deepEqual(keys(), [A]);
    assert.equal(gm[HISTORY], raw, '原始损坏内容被覆盖');
    assert(!writes.includes(HISTORY));
  });
}

test('8 关联撤销保留原身份、备注，并报告实际撤销数', ({ tab, keys, ids }) => {
  const x = tab();
  x.store.addIdentities([A], '原标签', '原备注');
  const result = x.store.confirmIdentityLink([A, B], '关联标签', '关联备注');
  const action = x.actions.record({ type: 'danmaku', addedKeys: result.addedKeys },
    { undoLink: result.undo, linkCount: result.addedKeys.length });
  assert.equal(x.actions.undoById(action.id).removed, 1);
  assert.deepEqual(keys(), [A]);
  assert.equal(Object.values(x.store.persons())[0].note, '原备注');
  assert.deepEqual(ids(), []);
});

test('9 主名单已更新但通知未到，撤销稍后可重试', ({ tab, keys, ids }) => {
  const x = tab();
  const a = x.add(A);
  const b = tab().add(B);
  assert.equal(x.actions.undoById(a).ok, false);
  assert.deepEqual(keys(), [A, B]);
  assert.deepEqual(ids(), [b, a]);
  x.notify(MAIN);
  assert.equal(x.actions.undoById(a).ok, true);
  assert.deepEqual(keys(), [B]);
  assert.deepEqual(ids(), [b]);
});

test('10 历史长期不可写，页内操作与取消回调仍有界', ({ tab, gm }) => {
  gm[HISTORY] = '{';
  const x = tab();
  let cancelled = 0;
  for (let n = 0; n < 24; n++) x.add('bili:uid:' + (400 + n), { cancel: () => cancelled++ });
  assert.equal(x.ids().length, x.actions.maxEntries);
  assert.equal(cancelled, 4);
  assert.equal(gm[HISTORY], '{');
  assert(x.actions.undoLast().ok);
  assert.equal(x.ids().length, x.actions.maxEntries - 1, '淘汰的记录重新出现');
});

// OB-UI-006。人工合成回调与计数，绝不向历史写入局部内容、标签或令牌。
function temporary(tab, addedKeys = []) {
  let removed = 0;
  const action = tab.actions.record({ type: 'ai', label: 'AI 审核确认', addedKeys }, {
    scopedCount: 2, undoScoped: () => { removed++; return 2; },
  });
  assert(action && action.id, '真实局部操作应有本页撤销句柄');
  return { id: action.id, calls: () => removed };
}

test('11A 局部撤销只在原页可见，菜单不触碰全局历史', ({ tab, keys, ids, writes }) => {
  const x = tab(), a = x.add(A);
  writes.length = 0;
  const b = temporary(x);
  assert.deepEqual(x.ids(), [b.id, a]);
  assert.deepEqual(tab().ids(), [a]);
  assert.deepEqual(ids(), [a]);
  assert.equal(x.actions.list()[0].scopedCount, 2);
  const result = x.actions.undoLast();
  assert(result.ok);
  assert.equal(result.removedScoped, 2);
  assert.equal(result.removed, 0);
  assert.equal(x.actions.undoById(b.id).ok, false);
  assert.deepEqual(keys(), [A]);
  assert.deepEqual(writes, []);
  assert.equal(b.calls(), 1);
});

test('11B 同一毫秒的全局、局部、跨页新增和局部按实际顺序撤销', ({ tab, keys, ids }) => {
  const x = tab(), a = x.add(A);
  const b = temporary(x);
  const y = tab(), c = y.add(C);
  x.notify(MAIN, HISTORY);
  assert.deepEqual(x.ids(), [c, b.id, a]);
  const d = temporary(x);
  assert.deepEqual(x.ids(), [d.id, c, b.id, a]);
  assert(x.actions.undoLast().ok);
  assert.equal(d.calls(), 1);
  assert(x.actions.undoLast().ok);
  assert.deepEqual(keys(), [A]);
  assert.deepEqual(x.ids(), [b.id, a]);
  assert.deepEqual(ids(), [a]);
  assert.equal(b.calls(), 0);
});

test('12A 混合操作只持久化全局新增，分 P 后保留原归属', ({ tab, history, keys }) => {
  const x = tab();
  const item = temporary(x, x.store.addIdentities([A], '人工合成').addedKeys);
  assert.equal(x.actions.list()[0].scopedCount, 2);
  assert.deepEqual(Object.keys(history()[0]).sort(), ['addedKeys', 'at', 'id', 'label', 'owners', 'platform', 'type']);
  assert.deepEqual(tab().ids(), [item.id]);
  assert(!tab().actions.list()[0].scopedCount);
  x.actions.clearScoped();
  assert.deepEqual(x.ids(), [item.id]);
  assert(!x.actions.list()[0].scopedCount);
  assert.equal(x.actions.undoById(item.id).removed, 1);
  assert.equal(item.calls(), 0);
  assert.deepEqual(keys(), []);
});

test('12B 混合记录的全局部分在另一页撤销后，仍可只恢复本页，不能误删重加身份', ({ tab, keys, ids }) => {
  const x = tab();
  const item = temporary(x, x.store.addIdentities([A], '人工合成').addedKeys);
  const y = tab();
  assert(y.actions.undoById(item.id).ok);
  const b = y.add(A);
  x.notify(HISTORY, MAIN);
  assert.deepEqual(x.ids(), [b, item.id]);
  assert.equal(x.actions.list()[1].addedKeys.length, 0);
  assert.equal(x.actions.undoById(item.id).removedScoped, 2);
  assert.deepEqual(keys(), [A]);
  assert.deepEqual(ids(), [b]);
  assert.equal(item.calls(), 1);
});

test('13A 同批全局归属暂不可判定时不做半次撤销，恢复后能重试', ({ tab, keys }) => {
  const x = tab();
  const item = temporary(x, x.store.addIdentities([A], '人工合成').addedKeys);
  x.failures.add(MAIN);
  assert.equal(x.actions.undoById(item.id).ok, false);
  assert.equal(item.calls(), 0);
  assert.deepEqual(keys(), [A]);
  x.failures.delete(MAIN);
  const result = x.actions.undoLast();
  assert.deepEqual([result.ok, result.removed, result.removedScoped], [true, 1, 2]);
  assert.deepEqual(keys(), []);
  assert.equal(item.calls(), 1);
});

test('13B 损坏历史不覆盖，局部记录照常撤销，空提交不得生成记录', ({ tab, gm, writes }) => {
  gm[HISTORY] = '{';
  const x = tab();
  for (const h of [undefined, {}, { scopedCount: 0, undoScoped: noop }, { scopedCount: 2 }]) {
    assert.equal(x.actions.record({ type: 'ai', addedKeys: [] }, h), null);
  }
  assert.equal(x.actions.record({ type: 'quick', addedKeys: [] }, { scopedCount: 1, undoScoped: noop }), null);
  const item = temporary(x);
  assert.equal(x.actions.undoLast().ok, false, '历史不可判定时不自动猜最新');
  assert(x.actions.undoById(item.id).ok);
  assert.equal(item.calls(), 1);
  assert.equal(gm[HISTORY], '{');
  assert.deepEqual(writes, []);
});

test('14 局部保留上限不挤掉长期历史，过期和清理后旧句柄失效', ({ tab, ids, keys }) => {
  const x = tab(), a = x.add(A);
  const items = Array.from({ length: 25 }, () => temporary(x));
  assert.deepEqual(x.ids(), items.slice(-20).reverse().map(item => item.id));
  assert.deepEqual(ids(), [a]);
  assert.equal(x.actions.undoById(items[0].id).ok, false);
  assert(x.actions.hasGlobal(a));
  x.actions.clearScoped();
  assert.equal(x.actions.undoById(items.at(-1).id).ok, false);
  assert.deepEqual(x.ids(), [a]);
  assert.deepEqual(keys(), [A]);
  assert(items.every(item => item.calls() === 0));
});

test('15A 主名单通知延迟，先已保存的全局 A 在同毫秒也早于本地 B', ({ tab, ids, keys }) => {
  const x = tab(), y = tab(), a = y.add(A);
  const b = temporary(x);
  assert.equal(x.store.historyState(), 'unknown');
  x.notify(MAIN, HISTORY);
  assert.deepEqual(x.ids(), [b.id, a]);
  assert(x.actions.undoLast().ok);
  assert.equal(b.calls(), 1);
  assert.deepEqual(keys(), [A]);
  assert.deepEqual(ids(), [a]);
});

test('15B 后来的全局新增通知未到时暂停一键撤销，按 ID 撤销纯局部仍安全', ({ tab, keys }) => {
  const x = tab(), b = temporary(x), y = tab(), c = y.add(C);
  assert.equal(x.actions.undoLast().ok, false);
  assert.equal(b.calls(), 0);
  assert(x.actions.undoById(b.id).ok);
  assert.deepEqual(keys(), [C]);
  x.notify(HISTORY, MAIN);
  assert.deepEqual(x.ids(), [c]);
});

test('15C 同毫秒且历史不可读时不猜先后，恢复后先核对再按条撤销', ({ tab, keys }) => {
  const x = tab(), y = tab(), a = y.add(A);
  x.notify(MAIN);
  x.failures.add(HISTORY);
  const b = temporary(x);
  x.failures.delete(HISTORY);
  assert.equal(x.actions.undoLast().ok, false);
  assert.equal(b.calls(), 0);
  assert.deepEqual(keys(), [A]);
  assert(x.actions.undoById(b.id).ok);
  assert.deepEqual(x.ids(), [a]);
});

test('16 超过一屏的临时记录不得拆掉仍有效的混合操作', ({ tab, keys, ids }) => {
  const x = tab(), a = temporary(x, x.store.addIdentities([A], '人工合成').addedKeys);
  const extras = Array.from({ length: 24 }, () => temporary(x));
  assert.deepEqual(x.ids(), extras.slice(-20).reverse().map(v => v.id));
  assert.deepEqual(ids(), [a.id]);
  assert(x.actions.hasGlobal(a.id));
  assert(x.actions.undoById(a.id).ok);
  assert.equal(a.calls(), 1);
  assert.deepEqual(keys(), []);
  assert(extras.every(v => v.calls() === 0));
});

test('17 面板显示的上一次已变化时不改动新对象，重新选择后才撤销', ({ tab, keys }) => {
  const x = tab(), a = x.add(A), b = temporary(x);
  assert.equal(x.actions.undoLast(a).ok, false);
  assert.equal(b.calls(), 0);
  assert(x.actions.undoLast(b.id).ok);
  assert.deepEqual(keys(), [A]);
  assert.equal(b.calls(), 1);
});

test('18 远端后加 B，历史读取失败时不允许按缓存自动删除 A', ({ tab, keys, ids }) => {
  const x = tab(), a = x.add(A), y = tab(), b = y.add(B);
  x.failures.add(HISTORY);
  x.notify(MAIN);
  assert.equal(x.actions.undoLast().ok, false);
  assert.deepEqual(keys(), [A,B]);
  assert.deepEqual(ids(), [b,a]);
  x.failures.delete(HISTORY);
  assert(x.actions.undoLast().ok);
  assert.deepEqual(keys(), [A]);
});

test('19 一次性读取失败不能把混合撤销拆开', ({ tab, keys }) => {
  const x = tab();
  const item = temporary(x, x.store.addIdentities([A], '人工合成').addedKeys);
  const original = x.store.historyState;
  let reads = 0;
  x.store.historyState = () => ++reads === 1 ? 'unknown' : original();
  assert.equal(x.actions.undoById(item.id).ok, false);
  assert.equal(item.calls(), 0);
  assert.deepEqual(keys(), [A]);
  assert.equal(x.actions.undoById(item.id).removed, 1);
  assert.equal(item.calls(), 1);
  assert.deepEqual(keys(), []);
});

console.log('structure regression | PASS', passed, 'FAIL', failed);
if (failed) process.exitCode = 1;
