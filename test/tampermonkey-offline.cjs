'use strict';
// OB-AI-034 | structure regression。所有页面及名单均为人工合成。无参从 v0.65.3 升级，--evidence 从 v0.65.2 升级，--scoped 从 v0.65.1 升级，--discussion 从 v0.65.0 升级，
// --previous 从 v0.64.1 升级，--legacy 从 v0.64.0 升级，--clean 单独验证候选首装。
// 只接受显式指定的可信 TM 解包程序。每轮新建临时配置，不接入已有浏览器，不清理现场。
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { createHash } = require('node:crypto');
const { targetVersion, legacy, selectBaseline, readRelease } = require('./upgrade-baselines.cjs');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const fixture = 'https://synthetic.offline.bilibili.com/omniblock-fixture';
const version = '5.5.1';

function preparePackage() {
  const dir = process.env.OMNIBLOCK_TM_EXTENSION;
  if (!dir?.trim()) throw Error('请设置 OMNIBLOCK_TM_EXTENSION 指向 Tampermonkey 5.5.1 解包程序目录');
  assert(path.isAbsolute(dir) && !/^[\\/]{2}/.test(dir), '仅接受本地绝对路径');
  const root = path.resolve(dir);
  for (let p = root; p !== path.dirname(p); p = path.dirname(p))
    assert(!fs.lstatSync(p).isSymbolicLink(), '禁止链接或目录联接');
  // 先确认清单，再逐项检查。只复制程序资源，拒绝浏览器配置、数据库和特殊文件。
  const manifest = path.join(root, 'manifest.json');
  assert(fs.lstatSync(manifest).isFile(), '需要普通 manifest.json');
  const m = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  assert(m.manifest_version === 3 && m.version === version && m.background?.service_worker, 'TM 版本或结构不符');
  assert(m.key, 'TM 稳定版需含扩展公钥');
  {
    const id = digest(Buffer.from(m.key, 'base64')).slice(0, 32).replace(/./g, c => String.fromCharCode(97 + parseInt(c, 16)));
    assert.equal(id, 'dhdgffkkebhmkfjojejmpbldmpobfkfo', '非稳定版 TM');
  }
  const files = [];
  function inspect(folder) {
    for (const item of fs.readdirSync(folder)) {
      const file = path.join(folder, item), stat = fs.lstatSync(file);
      assert(!stat.isSymbolicLink(), '程序包含链接');
      if (folder === root && item === '_metadata') continue;
      assert(!/^(Default|Profile .*|User Data|Extensions|.*Storage|.*IndexedDB|Network|.*Cache)$/i.test(item), '拒绝配置目录');
      if (stat.isDirectory()) inspect(file);
      else {
        assert(stat.isFile() && stat.nlink === 1 && (/^LICENSE(?:\.md)?$/i.test(item) || /\.(js|mjs|json|html?|css|png|svg|gif|jpg|webp|woff2?|ttf|wasm|ico|map|txt)$/i.test(item)), '含非程序资源');
        files.push(path.relative(root, file));
      }
    }
  }
  inspect(root);
  assert(files.includes('options.html') && files.includes(path.normalize(m.background.service_worker)), '缺少 TM 程序');
  const msg = /^__MSG_(\w+)__$/.exec(m.name), locale = path.join('_locales', 'en', 'messages.json');

  const name = msg && files.includes(locale) ? JSON.parse(fs.readFileSync(path.join(root, locale), 'utf8'))[msg[1]]?.message : m.name;
  assert.equal(name, 'Tampermonkey', '仅接受 Tampermonkey');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ob-tm-isolated-')), ext = path.join(tmp, 'extension');
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(ext, file)), { recursive: true });
    fs.copyFileSync(path.join(root, file), path.join(ext, file), fs.constants.COPYFILE_EXCL);
  }
  return { ext, tmp };
}

async function run() {
  const base = selectBaseline(process.argv.slice(2));
  const clean = base === null;
  const inherited = !clean && base !== legacy ? 1 : 0;
  const { chromium } = require('playwright-core');
  const src = fs.readFileSync('omniblock.user.js', 'utf8'), ver = src.match(/@version\s+([\d.]+)/)[1];
  const html = fs.readFileSync('test/ui-settings.cjs', 'utf8').match(/const FIXTURE = `([\s\S]*?)`;/)[1].replace('<\\/script>', '</script>');
  assert.equal(ver, targetVersion);
  const old = base && readRelease(base);
  const { ext, tmp } = preparePackage();
  const ctx = await chromium.launchPersistentContext(path.join(tmp, 'browser'), {
    channel: 'chromium', executablePath: chromium.executablePath(), headless: true,
    args: ['--disable-extensions-except=' + ext, '--load-extension=' + ext, '--disable-background-networking',
      '--disable-component-update', '--disable-sync', '--disable-gpu', '--no-default-browser-check', '--no-first-run',
      '--proxy-server=http://127.0.0.1:9', '--proxy-bypass-list=<-loopback>', '--host-resolver-rules=MAP * ~NOTFOUND',
      '--disable-features=OptimizationHints,MediaRouter,Translate', '--lang=en-US']
  });
  let firstOld, unexpected = 0, oldFailure = 0;
  ctx.on('weberror', e => {
    if (firstOld && e.page() === firstOld && !oldFailure && /^Cannot read properties of null \(reading 'personalization'\)$/.test(e.error().message)) oldFailure++;
    else unexpected++;
  });
  try {
    ctx.setDefaultTimeout(6000);
    await ctx.route(/^https?:/, r => {
      const url = r.request().url();

      if (url.startsWith(fixture + '?id=')) return r.fulfill({ contentType: 'text/html;charset=utf-8', body: html });
      return r.abort();
    });
    const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 9000 });
    const id = new URL(sw.url()).host, settings = await ctx.newPage();
    assert.deepEqual(await sw.evaluate(() => { const m = chrome.runtime.getManifest(); return [m.name, m.version]; }), ['Tampermonkey', version]);
    await settings.goto('chrome://extensions/?id=' + id);
    const allow = settings.locator('#allow-user-scripts');
    await allow.locator('cr-toggle').click({ timeout: 1100 }).catch(() => allow.click());
    await settings.waitForTimeout(400);
    assert(await sw.evaluate(async () => Array.isArray(await chrome.userScripts.getScripts())));
    const options = await ctx.newPage();
    await options.goto('chrome-extension://' + id + '/options.html');
    await options.getByText('Utilities', { exact: true }).first().click();
    async function install(script) {
      const [ask] = await Promise.all([
        ctx.waitForEvent('page', { predicate: p => p.url().startsWith('chrome-extension://' + id + '/ask.html'), timeout: 12500 }),
        options.locator('input[type=file]').first().setInputFiles({ name: 'omniblock.user.js', mimeType: 'application/javascript', buffer: Buffer.from(script) })
      ]);
      const button = ask.locator('input[type=button]:visible').first();
      assert.match(await button.inputValue({ timeout: 8900 }), /install|update|reinstall|升级|安装|更新/i);
      await Promise.all([ask.waitForEvent('close', { timeout: 6000 }), button.click()]);
      await options.waitForTimeout(550);
    }
    const click = (p, sel) => p.locator(sel).first().evaluate(x => x.click());
    const close = p => click(p, '#ob-panel .ob-close'), undo = '#ob-recent-actions .ob-recent-undo:enabled';
    async function gear(p, expected = ver) {
      await p.locator('#ob-gear').waitFor({ timeout: 6200 });
      assert.equal(await p.locator('#ob-gear').getAttribute('data-ob-version'), expected);
    }
    async function visit(label) {
      const p = await ctx.newPage();
      if (base === legacy && label === 'old') firstOld = p;
      await p.goto(fixture + '?id=' + label, { waitUntil: 'domcontentloaded' });
      if (firstOld === p) {
        await p.waitForTimeout(800);
        firstOld = undefined; // 只豁免 v0.64.0 已知首载异常，重载及候选一律严格。
        if (!(await p.locator('#ob-gear').count())) await p.reload();
      }
      await gear(p, label === 'old' ? base.version : ver);
      return p;
    }
    // 跨页通知异步到达，反复打开面板取最新名单，成功后保持打开。
    async function list(p, n) {
      for (let i = 0; i < 20; i++) {
        await click(p, '#ob-gear');
        if (await p.locator('#ob-count').innerText() === String(n)) return p.locator('#ob-list').innerText();
        await close(p); await p.waitForTimeout(120);
      }
      throw Error('名单数量未达到 ' + n);
    }
    // OB-AI-045。仅在隔离的合成页按真实设置流程写入一次无效假值。禁止调用外部服务。
    async function deviceKey(p, legacySetup) {
      const A = 'https://fixture.test/v1/chat', B = A + '/other';
      await click(p, '#ob-open-ai-settings');
      const q = name => p.locator('#ob-content-manager #ob-ai-' + name);
      const change = async url => {
        await q('provider-url').evaluate((input, target) => { input.value = target; input.dispatchEvent(new Event('input')); }, url);
        await q('save').evaluate(button => button.click());
      };
      const bind = async () => {
        let prompted = false;
        const handle = async dialog => {
          prompted = dialog.type() === 'prompt' && (legacySetup || dialog.message().includes(A));
          await dialog.accept('synthetic-device-only');
        };
        p.once('dialog', handle);
        await q('set-key').evaluate(button => button.click());
        p.off('dialog', handle);
        assert.ok(prompted && await q('key-status').getAttribute('data-configured') === '1', 'Key 设置未确认完整地址');
      };
      if (legacySetup || clean) await change(A);
      else {
        assert.equal(await q('provider-url').inputValue(), A);
        assert.match(await q('key-status').innerText(), /重新|重设/);
      }
      await bind();
      if (!legacySetup) {
        await change(B);
        assert.equal(await q('key-status').getAttribute('data-configured'), '0');
        await q('test-connection').evaluate(button => button.click());
        await p.waitForFunction(() => document.querySelector('#ob-ai-test-status')?.dataset.state === 'error');
        assert.match(await q('test-status').textContent(), /Key/);
        await change(A);
        assert.equal(await q('key-status').getAttribute('data-configured'), '1');
      }
      await click(p, '#ob-content-manager .ob-content-close');
    }
    if (clean) {
      await install(src);
      const p = await visit('clean'); await list(p, 0);
      assert.equal(await p.locator(undo).count(), 0);
      await deviceKey(p, false);
    } else {
      await install(old);
      const initial = await visit('old');
      await click(initial, '#comment-111 .ob-quick');
      assert.match(await list(initial, 1), /Alice/);
      if (base.version === '0.65.3') await deviceKey(initial, true);
      await initial.waitForTimeout(300); await initial.close();
      await install(src);
      const a = await visit('a'), b = await visit('b');
      for (const p of [a, b]) {
        assert.match(await list(p, 1), /Alice/);
        assert.equal(await p.locator(undo).count(), inherited); await close(p);
      }
      if (base.version === '0.65.3') {
        await click(a, '#ob-gear'); await deviceKey(a, false); await close(a);
      }
      await click(a, '#comment-222 .ob-quick');
      assert.match(await list(b, 2), /Bob/);
      assert.equal(await b.locator(undo).count(), inherited + 1);
      await click(b, undo); await close(b);
      const remaining = await list(a, 1);
      assert.match(remaining, /Alice/); assert.doesNotMatch(remaining, /Bob/);
      await a.waitForTimeout(350); await close(a); await list(a, 1);
      assert.equal(await a.locator(undo).count(), inherited);
      assert.equal(await a.locator('#ob-restore-backup').isDisabled(), false);
      await click(a, '#ob-restore-backup');
      assert.match(await a.locator('#ob-modal').innerText(), /恢复上一份本地快照/);
      await click(a, '#ob-modal .ob-modal-ok');
      assert.match(await list(b, 2), /Bob/);
      await a.close(); await b.close();
      // 仅在内存副本中让指定页首次写入失败；旁观页核对失败、重试和刷新后的持久化结果。
      const write = 'GM_setValue(STORAGE_KEY, payload);';
      assert.equal(src.split(write).length, 2);
      await install(src.replace(write, "if (location.search === '?id=failure' && !window.__testFailed) { window.__testFailed=true; throw Error('synthetic write failure'); } " + write));
      const fail = await visit('failure'); await list(fail, 2);
      await fail.fill('#ob-val', '333'); await fail.fill('#ob-label', 'Charlie'); await click(fail, '#ob-add');
      await fail.waitForFunction(() => document.querySelector('#ob-retry-write')?.hidden === false);
      const observer = await visit('check');
      assert.doesNotMatch(await list(observer, 2), /Charlie/); await close(observer);
      await click(fail, '#ob-retry-write');
      assert.match(await list(observer, 3), /Charlie/);
      await observer.reload(); await gear(observer);
      assert.match(await list(observer, 3), /Charlie/);
    }
  } finally { await ctx.close(); }
  assert.equal(unexpected, 0, '存在未预期的页面异常');
  console.log('structure regression', version, base ? base.version + ' -> ' + ver : ver, clean ? '首装' : '升级、跨页撤销、快照、失败重试及重载', '旧版首次启动异常数', oldFailure, (clean || base.version === '0.65.3') ? '假 Key 重设与换址拒绝' : '');
}
run().catch(e => { console.error((e.code !== 'ERR_ASSERTION' && e.code) || e.message.split('\n')[0]); process.exitCode = 1; });
