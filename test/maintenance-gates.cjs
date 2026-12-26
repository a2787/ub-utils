/* OB-MAINT-006。人工合成行尾、命令行与进程结果，只读项目文件，不执行探针、Git 或浏览器。 */
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const baseline = require('../scripts/local-regressions.cjs');
const root = path.resolve(__dirname, '..');

function simulate(file, args, { source, hash, ancestor = true, missing, oversized } = {}) {
  const calls = [], messages = [];
  const stop = {};
  let exit = 0;
  const virtualFs = {
    ...fs,
    existsSync(name) {
      if (missing && path.resolve(name) === path.join(root, 'test', missing + '.cjs')) return false;
      return fs.existsSync(name);
    },
    readFileSync(name, enc) {
      if (source != null && path.resolve(name) === path.join(root, 'omniblock.user.js')) return source;
      if (oversized && path.resolve(name) === path.resolve(root, oversized)) return '测'.repeat(9000);
      const text = fs.readFileSync(name, enc);
      return hash && path.basename(name) === 'CURRENT.md'
        ? text.replace(/(当前候选源码 SHA-256：.)([a-f0-9]{64})/, (_, prefix) => prefix + hash)
        : text;
    },
  };
  const child = {
    execFileSync(cmd, argv) {
      assert.equal(cmd + ' ' + argv.join(' '), 'git ls-files');
      return '';
    },
    spawnSync(cmd, argv) {
      calls.push(argv);
      if (cmd === 'git' && argv[0] === 'merge-base') return { status: ancestor ? 0 : 1 };
      const text = argv[0] === 'test/real-bilibili-probe.cjs' ? '{"discovered":true,"pageLoaded":true}'
        : argv[0] === 'test/real-platform-probe.cjs' ? 'PROBE ' + argv[1] + ': {"discovered":true,"loaded":true}' : '';
      return { status: 0, stdout: text, stderr: '' };
    },
  };
  const log = (...parts) => messages.push(parts.join(' '));
  const modules = { fs: virtualFs, path, crypto, child_process: child, './runtime.cjs': { ROOT: root },
    '../scripts/local-regressions.cjs': baseline };
  try {
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, file), 'utf8'), {
      __dirname, Buffer, console: { log, warn: log, error: log },
      process: { execPath: process.execPath, env: {}, argv: ['node', file, ...args],
        stdout: { write: log }, stderr: { write: log }, exit(n) { exit = n; throw stop; } },
      require(name) { assert.ok(Object.hasOwn(modules, name), name); return modules[name]; },
    }, { filename: file, timeout: 10000 });
  } catch (error) { if (error !== stop) throw error; }
  return { calls, exit, output: messages.join('\n') };
}

const lf = fs.readFileSync(path.join(root, 'omniblock.user.js'), 'utf8').replace(/\r\n/g, '\n');
const hash = crypto.createHash('sha256').update(lf).digest('hex');
const docs = (source, ancestor) => simulate('docs-check.cjs', [], { hash, source, ancestor });
for (const file of ['README.md', 'PROTOCOL.md', 'REPRESENTATION.md', 'BLIND.md', 'DANMAKU.md', 'TARGET.md', 'STUDIO.md', 'READING.md', 'PRAGMATICS.md', 'TIMELINE.md', 'ECHO.md', 'KIT.md', 'CONTRACT.md', 'EVENTS.md']) {
  const oversized = 'scripts/context-lab/' + file;
  const check = simulate('docs-check.cjs', [], {hash, source:lf, oversized});
  assert.equal(check.exit, 1);
  assert.ok(check.output.includes(oversized + ' 超出'), '缺少语境文档大小门禁 ' + file);
}
for (const source of [lf, lf.replace(/\n/g, '\r\n')]) {
  const check = docs(source);
  assert.equal(check.exit, 0, check.output);
}
for (const source of [lf + ' ', lf.endsWith('\n') ? lf.slice(0, -1) : lf + '\n', lf.replace('\n', '\r'), lf.replace('OmniBlock', 'OmniBlocK')]) {
  const check = docs(source);
  assert.equal(check.exit, 1);
  assert.match(check.output, /候选源码 SHA-256 过期/);
}
const badAncestor = docs(lf, false);
assert.equal(badAncestor.exit, 1);
assert.match(badAncestor.output, /祖先/);

const invoke = (...args) => simulate('maintenance-check.cjs', args);
const local = invoke('--local-only');
assert.equal(local.exit, 0, local.output);
const paths = local.calls.map(args => args[0]);
for (const t of [...baseline, 'recent-actions', 'maintenance-gates', 'release-verification']) {
  assert.equal(paths.filter(p => p === 'test/' + t + '.cjs').length, 1, t);
}
for (const t of ['dedicated-browser-probe', 'dedicated-rightclick-probe']) {
  assert.ok(local.calls.some(args => args[0] === 'test/' + t + '.cjs' && args[1] === '--self-test'));
}
for (const [script, flag] of local.calls) {
  if (/probe\.cjs$/.test(script)) assert.equal(flag, '--self-test');
  assert.doesNotMatch(script, /dev-browser|build-dev-extension|\/real-|\/discover\./);
}
for (const flags of [['--local-onyl'], ['--local-only','--dedicated'], ['--local-only','--dedicated-only']]) {
  const invalid = invoke(...flags);
  assert.equal(invalid.exit, 1);
  assert.equal(invalid.calls.length, 0);
}
const missing = simulate('maintenance-check.cjs', ['--local-only'], { missing: 'code-health' });
assert.equal(missing.exit, 1);
assert.equal(missing.calls.length, 0);
for (const [args, isolated, dedicated] of [[[],3,0], [['--dedicated'],3,1], [['--dedicated-only'],0,1]]) {
  const check = invoke(...args);
  assert.equal(check.exit, 0, check.output);
  assert.equal(check.calls.filter(([p]) => /^test\/real-/.test(p)).length, isolated);
  assert.equal(check.calls.filter(([p]) => p === 'test/dev-browser.cjs').length, dedicated);
  assert.equal(check.calls.filter(([p,a]) => p === 'test/dedicated-browser-probe.cjs' && !a).length, dedicated);
}
console.log('structure regression: source digest, ancestry, local and dedicated command boundaries passed');
