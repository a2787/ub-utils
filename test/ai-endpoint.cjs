/* OB-AI-045. Entirely synthetic accounts, URLs, secrets and storage. No requests leave the fixture. */
'use strict';
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');

async function gm(browser) {
  const { SHIM, FIXTURE, USERSCRIPT } = require('./ai-context.cjs');
  const page = await browser.newPage();
  try {
    await page.route('**/*', route => route.request().isNavigationRequest()
      ? route.fulfill({ contentType:'text/html; charset=utf-8', body:FIXTURE }) : route.abort());
    await page.addInitScript({ content: SHIM + '\nwindow.__OB_TEST_HOOKS__="omniblock-test-only";\n' + USERSCRIPT });
    await page.goto('https://www.bilibili.com/video/only-synthetic', { waitUntil:'domcontentloaded' });
    await page.waitForFunction(() => window.OB?.adapters?.bilibili);
    const failed = await page.evaluate(async () => {
      const { ai, Store } = OB, failures = [], seen = [], config = 'omniblock:ai-direct-config:v1';
      Store.setSetting('showBulkBlock', true);
      Store.setSetting('aiEnabled', true);
      Store.setSetting('aiAutoAnalyze', false);
      const test = (ok, name) => { if (!ok) failures.push(name); };
      const A = 'https://first.test/v1/chat', B = 'https://second.test/v1/chat', fake = 'fixture-device-only';
      const url = value => Store.setSetting('aiProviderUrl', value);
      let retry = false;
      window.GM_xmlhttpRequest = opts => {
        seen.push({ url:opts.url, correct:opts.headers?.Authorization === 'Bearer ' + fake, redirect:opts.redirect });
        if (retry) {
          retry = false;
          url(B);
          opts.onload({ status:503 });
        } else opts.onload({ status:200, response:{ model:'synthetic', choices:[] } });
        return { abort(){} };
      };
      const ping = async (ok, label) => {
        const count = seen.length, result = await ai.testConnection();
        test(result.ok === ok && seen.length === count + Number(ok), label);
      };
      url(A);
      Store.setSetting('logEnabled', true);
      test(ai.setApiKey(fake), 'write');
      const stored = __gm[config];
      test(!JSON.parse(stored).apiKey, 'downgrade cannot use new key');
      url(B);
      await ping(false, 'different host');
      test(!ai.apiKeyConfigured() && !ai.status().keyConfigured, 'mismatch status');
      const before = seen.length;
      await ai.analyzePage('仅人工合成');
      test(seen.length === before, 'mismatch analysis');
      for (const variant of [A + '/', A + '/other', 'https://first.test:444/v1/chat']) {
        url(variant);
        await ping(false, 'different path or port');
      }
      test(__gm[config] === stored, 'do not rewrite on switch');
      url(A);
      const incoming = JSON.stringify({persons:{},settings:{aiProviderUrl:B},[config]:{version:2, providerUrl:B, boundKey:'unrelated-synthetic'}});
      test(Store.importJSON(incoming).persisted && Store.getSetting('aiProviderUrl') === B, 'import ordinary settings');
      await ping(false,'changing settings via import');
      test(__gm[config] === stored,'import did not replace device configuration');
      url('HTTPS://First.Test:443/v1/chat');
      await ping(true, 'canonical endpoint');
      const primary = 'omniblock:data:v1', main = __gm[primary], updated = JSON.parse(main);
      updated.settings.aiProviderUrl = B;
      __gm[primary] = JSON.stringify(updated);
      await ping(false, 'cross-tab change not notified yet');
      __gm[primary] = main;
      test(seen.at(-1)?.correct && seen.at(-1)?.redirect === 'error', 'request transport');
      const request = async target => {
        try { await ai.requestDirectJSON(target, { messages:[] }, 1000); return true; }
        catch { return false; }
      };
      const n = seen.length;
      test(!await request(B) && seen.length === n, 'requested address checked');
      test(ai.usage().sessionRequests === 0, 'refusal not billed');
      retry = true;
      const started = seen.length;
      test(!await request(A) && seen.length === started + 1, 'stale retry refused');
      test(ai.usage().sessionRequests === 1, 'refused retry not billed');
      url(A);
      for (const value of [fake, { version:1, apiKey:fake }, { version:3, providerUrl:A, boundKey:fake },
        { version:2, providerUrl:'', boundKey:fake }, { version:2, providerUrl:A, boundKey:['not-a-real-key'] }]) {
        const raw = typeof value === 'string' ? value : JSON.stringify(value);
        __gm[config] = raw;
        await ping(false, 'legacy or malformed key');
        test(__gm[config] === raw && !ai.apiKeyConfigured(), 'leave unbound stored data unchanged');
      }
      delete __gm[config];
      url('');
      test(!ai.setApiKey(fake) && !(config in __gm), 'reject key without saved address');
      url(A);
      __gm[config] = JSON.stringify({ version:1, apiKey:fake });
      OB.openContentManager(OB.adapters.bilibili, 'ai');
      const q = key => document.querySelector('#ob-content-manager #ob-ai-' + key);
      test(/重新|重设/.test(q('key-status').textContent), 'action for upgrade');
      let confirmed = false, asked = '';
      window.confirm = () => confirmed;
      q('clear-key').click();
      test(!!__gm[config], 'clear cancelled');
      confirmed = true;
      q('clear-key').click();
      test(!__gm[config], 'explicit legacy clear');
      const edit = value => { const node = q('provider-url'); node.value = value; node.dispatchEvent(new Event('input')); };
      window.prompt = msg => { asked = msg; return fake; };
      edit(B);
      q('set-key').click();
      test(!asked && !__gm[config], 'no unsaved endpoint');
      q('save').click();
      q('set-key').click();
      test(asked.includes(B) && ai.apiKeyConfigured() && q('key-status').dataset.configured === '1', 'explicit bind to displayed endpoint');
      await ping(true, 'new endpoint');
      edit(A);
      test(q('key-status').dataset.configured === '0', 'unsaved change indicated');
      const savedCount = seen.length;
      q('page-rule').value = '人工合成规则';
      q('discussion').checked = true;
      await q('analyze').onclick();
      test(seen.length === savedCount && q('discussion').checked, 'edited destination stops analysis before consuming choice');
      await q('test-connection').onclick();
      test(savedCount === seen.length && q('key-status').dataset.configured === '0'
        && q('test-status').dataset.state === 'error', 'connection button checks binding');
      test(!JSON.stringify([Store.exportJSON(), OB.promptSystem.exportJSON(), OB.sync.collectState(), document.body.textContent,
        Object.entries(__gm).filter(([key]) => key !== config)]).includes(fake), 'no device key in exports, logs or UI');
      q('clear-key').click();
      test(!__gm[config], 'explicit mismatched clear');
      test(Object.keys(__gm).some(k => k.startsWith('omniblock:events:v1:')), 'event fixture actually recorded');
      const originalRead = window.GM_getValue;
      window.GM_getValue = (key, fallback) => {
        if (key === config) throw Error('synthetic read');
        return originalRead(key, fallback);
      };
      test(!ai.setApiKey(fake) && !__gm[config], 'do not overwrite unreadable device record');
      window.GM_getValue = originalRead;
      test(!__contextErrors.length, 'fixture runtime');
      return failures;
    });
    assert.deepEqual(failed, []);
  } finally { await page.close(); }
}

async function worker() {
  let listener, data = {}, redirect = false;
  const A = 'https://first.test/v1/chat', B = 'https://second.test/v1/chat', fail = [], sent = [];
  const fake = 'synthetic-only-worker', next = 'different-fixture-secret', name = 'omniblock:ai-device-config:v1';
  const sender = { id:'fixture', url:'chrome-extension://fixture/options.html' };
  const check = (ok, label) => { if (!ok) fail.push(label); };
  const chrome = {
    runtime:{ id:sender.id, onMessage:{ addListener:fn => { listener = fn; } } },
    storage:{ local:{ get:async () => data, set:async values => Object.assign(data, values), remove:async key => { delete data[key]; } } },
    permissions:{ contains:async () => true },
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../extension/service-worker-extra.js'), 'utf8'), {
    chrome, URL, AbortController, setTimeout, clearTimeout,
    fetch:async (url, opts) => {
      sent.push({ url, correct:opts.headers.Authorization === 'Bearer ' + (url === A ? fake : next), redirect:opts.redirect });
      if (redirect && opts.redirect === 'error') throw new Error('redirect');
      return { status:200, text:async () => '{}' };
    },
  });
  const call = msg => new Promise((resolve, reject) => {
    if (!listener(msg, sender, result => {
      check(![fake, next].some(key => JSON.stringify(result).includes(key)), 'response privacy');
      resolve(result);
    })) reject(new Error('fixture message not handled'));
  });
  const save = (providerUrl, apiKey = '') => call({ type:'omniblock-device-config:set', providerUrl, apiKey, model:'test', keepExisting:!apiKey });
  const get = () => call({ type:'omniblock-device-config:get' });
  const send = url => call({ type:'omniblock-direct-ai', url, id:'one', method:'POST', body:JSON.stringify({
    model:'test', temperature:0, messages:['system','user'].map(role => ({ role, content:'人工合成' })),
  }) });
  data[name] = { providerUrl:A, apiKey:fake, model:'old' };
  check(!(await get()).configured && !(await save(A)).ok && !(await send(A)).ok && !sent.length, 'old format is unbound');
  check((await save(A, fake)).ok && (await get()).configured, 'explicit save');
  check((await save('https://FIRST.test:443/v1/chat')).ok, 'same address keeps binding');
  for (const target of [B, A + '/', 'https://first.test:444/v1/chat', A + '?x=1', A + '#part']) {
    const before = JSON.stringify(data), n = sent.length;
    check(!(await save(target)).ok && JSON.stringify(data) === before, 'address change needs new key');
    check(!(await send(target)).ok && sent.length === n, 'no request on mismatch');
  }
  check((await send(A)).ok && sent.at(-1)?.correct, 'old binding still usable');
  check((await save(B, next)).ok && !(await send(A)).ok && (await send(B)).ok && sent.at(-1)?.correct, 'bind new address');
  const count = sent.length;
  redirect = true;
  check(!(await send(B)).ok && sent.length === count + 1 && sent.every(x => x.redirect === 'error'), 'stop on redirect');
  check((await call({ type:'omniblock-device-config:clear' })).ok && !(await get()).configured, 'explicit clear');
  assert.deepEqual(fail, []);
}

async function suite(browser) {
  const results = await Promise.allSettled([gm(browser), worker()]);
  for (const r of results) if (r.status === 'rejected') console.error(r.reason);
  assert.equal(results.filter(r => r.status === 'rejected').length, 0, 'endpoint binding');
  console.log('structure regression: synthetic GM and MV3 device keys stay at the explicitly saved endpoint');
}
module.exports = { suite };
if (require.main === module) (async () => {
  const browser = await require('./runtime.cjs').launchChromium({ headless:true });
  try { await suite(browser); } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
