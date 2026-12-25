'use strict';
// 人工合成。整个 CLI 在封闭 VM 内执行，子进程、HTTPS、仓库和时钟均为内存替身。
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(root, 'scripts/release.cjs'), 'utf8');
const base = 'https://raw.githubusercontent.com/example/project/';
const source = "// @version 1.2.3\n// @updateURL " + base + "master/omniblock.user.js\n" +
  "// @downloadURL " + base + "master/omniblock.user.js\nconst RUNTIME_BUILD = 'fixture';\n";
const target = 'a'.repeat(40);
const newer = 'b'.repeat(40);

async function simulate({ reply, master = source, missing, existing = false, tree = source, extra = [],
  remoteTag = existing ? target : '', ancestor = true } = {}) {
  const log = [], writes = [], tests = [], calls = { tag: 0, master: 0 };
  const timers = new Map(), unexpected = [];
  let elapsed = 0, destroyed = 0, exit;
  function execFileSync(cmd, args) {
    const line = cmd + ' ' + args.join(' ');
    if (cmd === 'node') {
      if (['test/run.cjs', 'test/quickblock.cjs'].includes(args[0])) assert.deepEqual(Array.from(args.slice(1)), ['--no-artifacts']);
      tests.push(args[0]);
      return '';
    }
    if (/^(git (push|tag) |gh release create )/.test(line)) { writes.push(line); return ''; }
    if (line.startsWith('git show ')) return args[1].startsWith(newer) ? master : tree;
    if (line.startsWith('git ls-remote origin refs/heads/')) return master === source ? target : newer;
    if (line.startsWith('git ls-remote origin refs/tags/')) return remoteTag;
    if (line.startsWith('git merge-base') && !ancestor) throw Error('unrelated');
    if (line.startsWith('git rev-parse -q')) return existing ? target : '';
    if (line.startsWith('git rev-parse --abbrev-ref')) return 'master';
    if (line.startsWith('git rev-parse')) return target;
    if (line.startsWith('gh api ')) return 'true';
    if (line.startsWith('gh release view ')) return existing ? 'v1.2.3' : '';
    if (/^(git (status|diff|fetch|merge-base)|gh (--version|auth))/.test(line)) return '';
    if (line === 'git ls-files' || line.startsWith('git ls-files ')) return 'omniblock.user.js';
    throw Error('unexpected mock command ' + line);
  }
  function get(url, ...args) {
    const address = String(url).split('?')[0];
    const endpoint = address === base + 'master/omniblock.user.js' ? 'master' : 'tag';
    if (endpoint === 'tag' && address !== base + 'v1.2.3/omniblock.user.js') unexpected.push(address);
    const req = Object.assign(new EventEmitter(), { destroy() { destroyed++; } });
    const n = ++calls[endpoint];
    const answer = reply?.(endpoint, n) ?? (endpoint === 'master' ? master : source);
    queueMicrotask(() => {
      if (answer === 'hang') return;
      if (answer === 'error') return req.emit('error', Error('offline'));
      const res = Object.assign(new EventEmitter(), {
        statusCode: answer.location ? 302 : 200, headers: { location: answer.location },
        setEncoding() {}, destroy() { this.emit('aborted'); },
      });
      args.at(-1)(res);
      if (!answer.location) { res.emit('data', answer); res.emit('end'); }
    });
    return req;
  }
  const modules = {
    'node:child_process': { execFileSync }, 'node:https': { get }, 'node:path': path,
    'node:fs': { readFileSync: () => source.replace(/\n/g, '\r\n'), existsSync: p => path.basename(p) !== missing },
    './local-regressions.cjs': require('../scripts/local-regressions.cjs'),
  };
  const print = (...args) => log.push(args.join(' '));
  const stop = Error('mock exit');
  try {
    const result = vm.runInNewContext(code, {
      __dirname: path.join(root, 'scripts'), URL,
      require(name) {
        if (!Object.hasOwn(modules, name)) throw Error('unexpected module ' + name);
        return modules[name];
      },
      console: { log: print, warn: print, error: print },
      process: { argv: ['node', 'mock', '--publish', '--confirm-manual-gates', '--repo=example/project', ...extra],
        exit(status) { exit = status; throw stop; } },
      setTimeout(fn, ms) {
        const id = setImmediate(() => { timers.delete(id); elapsed += ms; fn(); });
        timers.set(id, ms);
        return id;
      },
      clearTimeout(id) { timers.delete(id); clearImmediate(id); },
    });
    await result;
  } catch (err) { if (err !== stop) throw err; }
  assert.equal(timers.size, 0);
  assert.deepEqual(unexpected, []);
  return { exit, calls, writes, tests, destroyed, elapsed, log: log.join('\n') };
}

(async () => {
  for (const extra of [['--dry-run'], ['--notes'], ['--commit='], ['--notes', '--dry-run'], ['--repo=other/example']]) {
    const conflict = await simulate({ extra, reply: () => source });
    assert.deepEqual(conflict.writes, [], extra.join(' '));
    assert.equal(conflict.exit, 1);
    assert.equal(conflict.tests.length, 0);
  }
  const retry = await simulate({ reply: (_, n) => n === 1 ? '' : source });
  assert.equal(retry.exit, 0);
  assert.deepEqual(retry.calls, { tag: 2, master: 2 });
  assert.equal(retry.writes.length, 3);
  const baseline = require('../scripts/local-regressions.cjs');
  const ci = fs.readFileSync(path.join(root, '.github/workflows/maintenance.yml'), 'utf8');
  const loop = ci.match(/for test in ([^;]+); do/)[1].replace(/\\\r?\n/g, ' ').trim().split(/\s+/);
  assert.ok(Object.isFrozen(baseline));
  assert.equal(new Set(baseline).size, 34);
  assert.deepEqual(baseline, loop);
  assert.deepEqual(retry.tests.slice(2), [...baseline, 'recent-actions', 'maintenance-gates', 'release-verification'].map(t => 'test/' + t + '.cjs'));
  const stale = await simulate({ reply: key => key === 'master' ? '' : source });
  assert.deepEqual(stale.calls, { tag: 1, master: 6 });
  assert.equal(stale.exit, 3);
  assert.match(stale.log, /Release 已创建/);
  assert.match(stale.log, /tag 已核验/);
  assert.match(stale.log, /master 更新出口待核验/);
  assert.equal(stale.elapsed, 75000);
  assert.equal(stale.writes.length, 3);
  for (const missing of ['run.cjs', 'code-health.cjs', 'recent-actions.cjs', 'maintenance-gates.cjs', 'release-verification.cjs']) {
    const absent = await simulate({ missing });
    assert.equal(absent.exit, 1);
    assert.ok(absent.log.includes(missing));
    assert.deepEqual(absent.writes, []);
    assert.deepEqual(absent.tests, []);
  }
  const changed = await simulate({ tree: source.trimEnd() });
  assert.equal(changed.exit, 1);
  assert.deepEqual(changed.writes, []);
  for (const remoteTag of ['', newer]) {
    const conflict = await simulate({ existing: true, remoteTag });
    assert.equal(conflict.exit, 2);
    assert.deepEqual(conflict.writes, []);
  }
  const next = source.replace('1.2.3', '1.2.4').replace('fixture', 'later');
  const history = await simulate({ existing: true, master: next });
  assert.equal(history.exit, 0);
  assert.deepEqual(history.writes, []);
  assert.match(history.log, /tag 已核验.*1\.2\.3.*fixture/);
  assert.match(history.log, /master 更新出口 已核验.*1\.2\.4.*later/);
  const cached = await simulate({ master: next, reply: () => source });
  assert.equal(cached.exit, 3);
  assert.deepEqual(cached.calls, { tag: 1, master: 6 });
  const unrelated = await simulate({ master: next, ancestor: false });
  assert.equal(unrelated.exit, 3);
  assert.deepEqual(unrelated.calls, { tag: 1, master: 0 });
  for (const body of [source.trimEnd(), source + ' ', source.replace('1.2.3', '1.2.4'),
    source.replace('fixture', 'other'), source + '\r', 'error', 'hang',
    { location: 'http://raw.githubusercontent.com/' }, { location: 'https://example.invalid/' },
    { location: base + 'master/omniblock.user.js' }, { location: 'https://[' }]) {
    const failed = await simulate({ reply: key => key === 'tag' ? body : source });
    assert.equal(failed.exit, 3);
    assert.deepEqual(failed.calls, { tag: 6, master: 1 });
    assert.match(failed.log, /tag 待核验/);
    if (body === 'hang') {
      assert.equal(failed.destroyed, 6);
      assert.equal(failed.elapsed, 135000);
    }
  }
  const both = await simulate({ reply: () => '' });
  assert.equal(both.exit, 3);
  assert.deepEqual(both.calls, { tag: 6, master: 6 });
  assert.equal(both.writes.length, 3);
  const followed = await simulate({ reply: (_, n) => n === 1 ? { location: '?cache=1' } : source });
  assert.equal(followed.exit, 0);
  assert.deepEqual(followed.calls, { tag: 2, master: 2 });
  assert.equal(followed.elapsed, 0);
  const redirected = await simulate({ reply: (_, n) => n === 1 ? { location: '?cache=1' } : 'error' });
  assert.equal(redirected.exit, 3);
  assert.deepEqual(redirected.calls, { tag: 7, master: 7 });
  const looped = await simulate({ reply: () => ({ location: '?cache=2' }) });
  assert.equal(looped.exit, 3);
  assert.deepEqual(looped.calls, { tag: 12, master: 12 });
  console.log('structure regression: release verification passed');
})().catch(err => { console.error(err); process.exitCode = 1; });
