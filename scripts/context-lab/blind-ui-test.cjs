'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const vm = require('node:vm');
const { render } = require('./blind-ui.cjs');

// 人工合成。独立于真实题库、分卷器和评分器。
const hostile = '</script><img src=x onerror="bad()">\u2028&\u2029';
function fixture() {
  return {
    schema: 1, set: 'a'.repeat(64), secret: 'PRIVATE_SET',
    forms: Array.from('ABCD', (id, n) => ({
      id, source: 'PRIVATE_FORM',
      items: Array.from({ length: 62 }, (_, i) => ({
        key: (n * 62 + i).toString(16).padStart(16, '0'),
        kind: ['comment', 'danmaku', 'post'][i % 3],
        work: '作品' + id, parent: '前文', text: i ? '短句' + i : hostile,
        near: i ? [] : [hostile, '下一行'], gold: 'PRIVATE_GOLD', prediction: 'PRIVATE_RESULT'
      }))
    }))
  };
}

test('在选卷和下载位置交代独立性和题键可关联性',()=>{
  const html=render(fixture());
  const intro=html.slice(html.indexOf('<h1>'),html.indexOf('</header>'));
  const save=html.slice(html.indexOf('id="export"'),html.lastIndexOf('</section>'));
  assert(intro.includes('一人只选一卷')&&intro.includes('初次盲读')&&intro.includes('回放'));
  assert(save.includes('题键')&&save.includes('个人偏好')&&save.includes('留在本机'));
});

const scriptOf = html => html.match(/<script>([\s\S]*?)<\/script>/)[1];

// Run the actual embedded script with just the controls and download boundary stubbed.
function page() {
  const html = render(fixture());
  const downloads = [];
  const revoked = [];
  const timers = [];
  const blobs = [];
  const element = () => ({
    options: [],
    replaceChildren() { this.options = []; },
    append(child) { this.options.push(child); },
    focus() { this.focused = true; }
  });
  const nodes = Object.fromEntries(Array.from(html.matchAll(/ id="([^"]+)"/g), m => [m[1], element()]));
  nodes.kind.options = ['', 'comment', 'danmaku', 'post'].map(value => ({ value }));
  const inputs = Array.from(html.matchAll(/<input type="radio" name="(\w+)" value="(\w+)"/g),
    ([, name, value]) => ({ name, value }));
  const document = {
    getElementById: id => nodes[id],
    querySelectorAll(selector) {
      assert.equal(selector, 'input[type=radio]');
      return inputs;
    },
    createElement(tag) {
      if (tag === 'a') return { click() { downloads.push({ name: this.download, href: this.href }); } };
      assert.ok(['li', 'option'].includes(tag));
      return element();
    }
  };
  vm.runInNewContext(scriptOf(html), {
    document, Blob,
    URL: {
      createObjectURL(blob) { return 'blob:' + blobs.push(blob); },
      revokeObjectURL(url) { revoked.push(url); }
    },
    setTimeout(fn) { timers.push(fn); }
  });
  function select(id, value) {
    nodes[id].value = value;
    nodes[id].onchange();
  }
  function choose(value) {
    const input = inputs.find(r => r.value === value);
    for (const r of inputs) if (r.name === input.name) r.checked = r === input;
    input.onchange();
  }
  return {
    nodes, blobs, downloads, revoked, timers, select, choose,
    selected: () => inputs.filter(r => r.checked).map(r => r.value),
    click: id => nodes[id].onclick()
  };
}

test('CSP 绑定实际脚本和样式，正文不可闭合脚本，附加字段不进入页面', () => {
  const html = render(fixture());
  const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  for (const tag of ['style', 'script']) {
    const blocks = html.split('<' + tag + '>');
    assert.equal(blocks.length, 2);
    const hash = createHash('sha256').update(blocks[1].split('</' + tag + '>')[0]).digest('base64');
    assert.ok(policy.includes(tag + "-src 'sha256-" + hash + "'"));
  }
  assert.match(policy, /^default-src 'none'; base-uri 'none'; form-action 'none'; connect-src 'none';/);
  assert.doesNotMatch(html, /PRIVATE_|<img|unsafe-|https?:|innerHTML|outerHTML|insertAdjacentHTML|localStorage|sessionStorage|indexedDB|cookie|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|FileReader|type="file"|\r/i);
  assert.match(html, /id="reader" hidden/);
  const { nodes, select, selected } = page();
  assert.equal(nodes.form.value, '');
  select('form', 'A');
  assert.deepEqual(selected(), []);
  assert.equal(nodes.text.textContent, hostile);
  assert.deepEqual(nodes.near.options.map(li => li.textContent), [hostile, '下一行']);
});

test('拒绝重复题键、越界字段类型、错误题集和残缺分卷', () => {
  for (const mutate of [
    d => { d.forms[3].items[0].key = d.forms[0].items[0].key; },
    d => { d.forms[1].items[0].near = [{ gold: 'x' }]; },
    d => { d.set = 'A'.repeat(64); },
    d => { d.forms[2].items.pop(); },
    d => { d.forms[0].id = 'B'; }
  ]) {
    const d = fixture();
    mutate(d);
    assert.throws(() => render(d), TypeError);
  }
});

test('无默认选项，不自动前进，筛选、跳过、改答、换卷和返回保持独立进度', () => {
  const { nodes, select, choose, selected, click, blobs } = page();
  select('form', 'C');
  assert.equal(nodes.prev.disabled, true);
  choose('allow');
  choose('hide');
  assert.equal(nodes.number.value, '0');
  assert.equal(nodes.progress.value, 1);
  click('next');
  assert.deepEqual(selected(), []);
  click('prev');
  assert.deepEqual(selected(), ['allow', 'hide']);
  choose('block');
  assert.deepEqual(selected(), ['block', 'hide']);
  select('kind', 'post');
  assert.equal(nodes.number.value, '2');
  click('next');
  assert.equal(nodes.number.value, '5');
  select('form', 'D');
  assert.equal(nodes.progress.value, 0);
  assert.deepEqual(selected(), []);
  choose('defer');
  select('form', 'C');
  assert.equal(nodes.kind.value, 'post');
  assert.equal(nodes.number.value, '5');
  select('kind', '');
  select('number', '0');
  assert.deepEqual(selected(), ['block', 'hide']);
  click('missing');
  assert.equal(nodes.number.value, '1');
  select('form', 'D');
  assert.deepEqual(selected(), ['defer']);
  assert.equal(blobs.length, 0);
  assert.equal(page().nodes.form.value, '');
});

test('空卷禁止下载，半答跨题型定位，补答或清除后只导出本卷完整记录', async () => {
  const { nodes, select, choose, click, selected, blobs, downloads, timers, revoked } = page();
  select('form', 'A');
  choose('keep');
  select('form', 'B');
  click('export');
  assert.match(nodes.notice.textContent, /至少/);
  choose('hide');
  click('next');
  choose('block');
  choose('keep');
  select('number', '2');
  choose('defer');
  select('kind', 'danmaku');
  click('export');
  assert.equal(nodes.kind.value, '');
  assert.equal(nodes.number.value, '0');
  assert.match(nodes.hint.textContent, /第一问/);
  assert.deepEqual(selected(), ['hide']);
  choose('allow');
  click('export');
  assert.equal(nodes.number.value, '2');
  assert.match(nodes.hint.textContent, /第二问/);
  click('clear');
  assert.deepEqual(selected(), []);
  assert.equal(blobs.length, 0);
  select('kind', 'post');
  click('export');
  assert.deepEqual(downloads, [{ name: 'blind-B.json', href: 'blob:1' }]);
  assert.equal(blobs[0].type, 'application/json;charset=utf-8');
  const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await blobs[0].arrayBuffer()));
  const items = fixture().forms[1].items;
  assert.deepEqual(data, {
    schema: 1, set: 'a'.repeat(64), form: 'B', answers: [
      { key: items[0].key, judgment: 'allow', preference: 'hide' },
      { key: items[1].key, judgment: 'block', preference: 'keep' }
    ]
  });
  timers[0]();
  assert.deepEqual(revoked, ['blob:1']);
});

test('末题可回绕查漏，完成 62 题仍可改答和重新导出', async () => {
  const { nodes, select, choose, click, blobs } = page();
  select('form', 'D');
  select('number', '61');
  assert.equal(nodes.next.disabled, true);
  click('missing');
  assert.equal(nodes.number.value, '0');
  for (let i = 0; i < 62; i++) {
    choose('defer');
    choose('unsure');
    click('missing');
  }
  assert.match(nodes.notice.textContent, /全部完成/);
  assert.equal(nodes.progress.value, 62);
  click('export');
  choose('keep');
  click('export');
  const [first, second] = await Promise.all(blobs.map(async blob => JSON.parse(await blob.text())));
  assert.equal(first.answers.length, 62);
  assert.equal(first.answers.at(-1).preference, 'unsure');
  assert.equal(second.answers.at(-1).preference, 'keep');
});
