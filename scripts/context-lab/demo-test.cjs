'use strict';

// 人工合成。仅在内存中运行模板，不加载项目数据。
const assert = require('node:assert/strict');
const { test } = require('node:test');
const vm = require('node:vm');
const { createHash } = require('node:crypto');
const { render } = require('./demo.cjs');

function sample(kind = 'comment') {
  return {
    id: 'ignored-id', kind, split: 'dev', text: '好。',
    variants: ['allow', 'defer', 'block', 'allow'].map((expected, i) => ({
      id: 'ignored-id', work: '甲' + i, parent: '乙', near: ['丙'],
      expected, why: '丁', phenomenon: '戊',
      pred: { text: i === 1 ? 'allow' : expected, work: expected,
        context: expected, guarded: i === 2 ? 'allow' : expected }
    }))
  };
}

// Minimal DOM contract for the emitted script, not a browser or CSP engine.
class Element {
  children = [];
  value = '';
  attrs = {};
  append(child) { this.children.push(child); }
  replaceChildren() { this.children = []; }
  setAttribute(name, value) { this.attrs[name] = value; }
  focus() { this.focused = true; }
  select(value) { this.value = value; this.onchange(); }
  click(i) { (i === undefined ? this : this.children[i]).onclick(); }
}

function run(html) {
  const nodes = Object.create(null);
  for (const [, id] of html.matchAll(/ id="([^"]+)"/g)) {
    assert.ok(!nodes[id]);
    nodes[id] = new Element();
  }
  const document = { getElementById: id => nodes[id], createElement: () => new Element() };
  vm.runInNewContext(html.match(/<script>([\s\S]*?)<\/script>/)[1], { document }, { timeout: 1000 });
  return nodes;
}

test('untrusted strings stay text and CSP matches both inline blocks', () => {
  const payload = '</ScRiPt><img src=x onerror=boom()>\u2028\u2029&"\r\n';
  const g = sample();
  g.text = payload;
  Object.assign(g.variants[0], { work: payload, parent: payload, near: [payload], why: payload, phenomenon: payload });
  const html = render({ model: payload, groups: [g] });
  assert.doesNotMatch(html, /ignored-id|<img|innerHTML|localStorage|sessionStorage|fetch\(|unsafe-inline|unsafe-eval/i);
  assert.match(html, /default-src 'none'; base-uri 'none'; form-action 'none'/);
  for (const tag of ['style', 'script']) {
    const parts = html.split('<' + tag + '>');
    assert.equal(parts.length, 2);
    const [body] = parts[1].split('</' + tag + '>');
    assert.equal(html.match(new RegExp('</' + tag + '>', 'gi')).length, 1);
    const digest = createHash('sha256').update(body.replace(/\r\n?/g, '\n')).digest('base64');
    assert.ok(html.includes(tag + "-src 'sha256-" + digest + "'"));
  }
  const ui = run(html);
  ui.reveal.click();
  for (const id of ['model', 'quote', 'work', 'parent', 'why', 'phenomenon'])
    assert.equal(ui[id].textContent, payload);
  assert.equal(ui.near.children[0].textContent, payload);
});

test('four contexts, independent guesses, comparison and review', () => {
  const ui = run(render({ model: '甲', groups: [sample(), sample('post')] }));
  assert.equal(ui.answer.hidden, true);
  ui.votes.click(0);
  assert.match(ui.feedback.textContent, /一致/);
  assert.equal(ui.records.children.length, 4);
  ui.choices.click(2);
  assert.equal(ui.answer.hidden,true);
  assert.equal(ui.parentBox.hidden,false);
  assert.equal(ui.nearBox.hidden,true);
  assert.match(ui.tally.textContent,/1 \/ 4/);
  ui.reveal.click();
  assert.match(ui.expected.textContent, /提请审核/);
  assert.equal(ui.records.children[3].children[1].className, 'bad');
  ui.votes.click(2);
  assert.match(ui.feedback.textContent, /不同/);
  ui.compare.click();
  assert.equal(ui.rows.children.length, 4);
  assert.equal(ui.rows.children[1].children[5].attrs['data-label'],'结合上下文');
  assert.equal(ui.rows.children[2].children[1].textContent, '信息不足');
  ui.rows.children[0].children[0].click(0);
  assert.equal(ui.choices.children[0].focused, true);
  assert.equal(ui.votes.children[0].attrs['aria-pressed'], 'true');
  ui.next.click();
  assert.equal(ui.answer.hidden, true);
  assert.equal(ui.matrix.hidden, true);
  assert.match(ui.feedback.textContent, /先猜/);
  ui.prev.click();
  assert.equal(ui.votes.children[0].attrs['aria-pressed'], 'true');
});

test('filters land on first hit and recover from empty states', () => {
  const ui = run(render({ model: '甲', groups: [sample(), sample('danmaku')] }));
  ui.kind.select('danmaku');
  assert.match(ui.meta.textContent, /弹幕/);
  assert.equal(ui.next.disabled, true);
  ui.mode.select('falsePositive');
  assert.equal(ui.stage.hidden,true);
  ui.mode.select('recovered');
  assert.equal(ui.work.textContent,'甲1');
  ui.mode.select('any');
  assert.equal(ui.work.textContent, '甲1');
  ui.mode.select('guarded');
  assert.equal(ui.work.textContent, '甲2');
  ui.mode.select('change');
  assert.equal(ui.work.textContent, '甲1');
  ui.split.select('other');
  assert.equal(ui.empty.hidden, false);
  ui.split.select('');
  assert.equal(ui.stage.hidden, false);
  assert.equal(run(render({ model: '甲', groups: [] })).stage.hidden, true);
});

test('invalid variants and decisions fail explicitly', () => {
  const g = sample();
  g.variants[0].pred.text = 'x';
  assert.throws(() => render({ model: '甲', groups: [g] }), TypeError);
  g.variants.pop();
  assert.throws(() => render({ model: '甲', groups: [g] }), /four variants/);
});

function fresh() {
  const g = sample('danmaku');
  g.split = 'transfer';
  g.text = '新题';
  g.variants.forEach((v, i) => {
    v.pred = { text: v.expected, background: 'allow',
      joint: i === 0 ? 'block' : v.expected, fusion: i === 3 ? 'block' : v.expected };
  });
  return g;
}

test('switch collections, isolate guesses and distinguish joint from fusion errors', () => {
  const ui = run(render({ model: '4B', groups: Array.from({length:60}, () => sample()),
    transfer: {model:'BGE', groups:Array.from({length:48}, fresh)} }));
  assert.match(ui.language.textContent, /60 组/);
  assert.match(ui.transfer.textContent, /48 组/);
  ui.votes.click(0);
  ui.split.select('dev');
  ui.compare.click();
  ui.transfer.click();
  assert.equal(ui.model.textContent, 'BGE');
  assert.equal(ui.position.textContent, '1 / 48 组');
  assert.equal(ui.quote.textContent, '新题');
  assert.equal(ui.matrix.hidden, true);
  assert.equal(ui.nearBox.hidden, true);
  assert.match(ui.tally.textContent, /共已选 0 条/);
  ui.mode.select('fusionFalsePositive');
  assert.equal(ui.work.textContent, '甲3');
  ui.votes.click(1);
  assert.deepEqual(ui.records.children.map(r => r.children[0].textContent),
    ['只看原句','只看背景','拼接','分路组合']);
  assert.equal(ui.records.children[3].children[1].className, 'bad');
  ui.compare.click();
  assert.equal(ui.rows.children[0].children[6].attrs['data-label'], '分路组合');
  ui.mode.select('falsePositive');
  assert.equal(ui.work.textContent, '甲0');
  ui.language.click();
  assert.equal(ui.position.textContent, '1 / 60 组');
  assert.equal(ui.quote.textContent, '好。');
  assert.equal(ui.votes.children[0].attrs['aria-pressed'], 'true');
  assert.match(ui.tally.textContent, /共已选 1 条/);
});

test('transfer validates its own fields and escapes untrusted content', () => {
  const payload = '</script><img src=x>';
  const g = fresh();
  g.variants[0].phenomenon = payload;
  const input = {model:'4B', groups:[], transfer:{model:payload, groups:[g]}};
  const html = render(input);
  assert.doesNotMatch(html, /<img|ignored-id/);
  const ui = run(html);
  ui.transfer.click();
  ui.reveal.click();
  assert.equal(ui.phenomenon.textContent, payload);
  g.split = 'test';
  assert.throws(() => render(input), TypeError);
  g.split = 'transfer';
  delete g.variants[0].pred.fusion;
  assert.throws(() => render(input), TypeError);
});

function pair(kind = 'comment') {
  return { kind, id: 'ignored-id', variants: ['allow', 'block', 'block', 'allow'].map((expected, i) => ({
    text: ['我来提醒你。', '我来拍照。'][i % 2],
    work: i < 2 ? '晨跑' : '晚会',
    parent: kind === 'comment' ? (i < 2 ? '请提醒，别拍照。' : '请拍照，别催我。') : '',
    expected, why: '解释' + i,
    pred: { line: i % 2 ? 'block' : 'allow', scene: 'defer',
      direct: i === 0 ? 'block' : expected, both: i === 3 ? 'block' : expected,
      safe: i === 2 ? 'defer' : expected }
  })) };
}

function three() {
  return { model: '4B', groups: [sample()], transfer: { model: 'BGE', groups: [fresh()] },
    paired: { model: '2B', groups: Array.from({ length: 32 }, () => pair()) } };
}

test('paired axes traverse all four cells independently and isolate all three collections', () => {
  const ui = run(render(three()));
  ui.votes.click(0);
  ui.transfer.click();
  ui.votes.click(1);
  ui.compare.click();
  ui.paired.click();
  assert.match(ui.paired.textContent, /双向对照\s+32 组/);
  assert.equal(ui.model.textContent, '2B');
  assert.equal(ui.axes.hidden, false);
  assert.equal(ui.choices.hidden, true);
  assert.equal(ui.rows.children.length, 0);
  assert.equal(ui.expected.textContent, '');
  assert.equal(ui.why.textContent, '');
  assert.match(ui.tally.textContent, /共已选 0 条/);
  const first = ui.quote.textContent;
  ui.votes.click(2);
  ui.scenes.click(1);
  assert.equal(ui.quote.textContent, first);
  assert.equal(ui.work.textContent, '晚会');
  assert.equal(ui.answer.hidden, true);
  assert.equal(ui.records.children.length, 0);
  ui.votes.click(1);
  ui.lines.click(1);
  assert.equal(ui.work.textContent, '晚会');
  assert.notEqual(ui.quote.textContent, first);
  ui.votes.click(0);
  assert.equal(ui.why.textContent, '解释3');
  assert.deepEqual(ui.records.children.map(r => r.children[0].textContent),
    ['只看原句', '只看背景', '直接作答', '向量分类', '保守送审']);
  assert.equal(ui.records.children[3].children[1].className, 'bad');
  ui.scenes.click(0);
  assert.equal(ui.quote.textContent, '我来拍照。');
  assert.equal(ui.parent.textContent, '请提醒，别拍照。');
  ui.compare.click();
  assert.deepEqual(ui.rows.children.map(r => r.children.length), [8, 8, 8, 8]);
  assert.deepEqual(ui.rows.children.map(r => r.children[1].textContent), ['信息不足 *', '未选', '提请审核', '保留']);
  assert.equal(ui.rows.children[2].children[7].attrs['data-label'], '保守送审');
  assert.equal(ui.rows.children[2].children[7].className, 'bad');
  ui.rows.children[2].children[0].click(0);
  assert.equal(ui.lines.children[0].focused, true);
  assert.equal(ui.scenes.children[1].attrs['aria-pressed'], 'true');
  assert.equal(ui.why.textContent, '解释2');
  ui.next.click();
  assert.equal(ui.matrix.hidden, true);
  assert.match(ui.tally.textContent, /本组已选 0/);
  for (const [i, id] of ['language', 'transfer', 'paired'].entries()) {
    ui[id].click();
    assert.equal(ui.votes.children[i].attrs['aria-pressed'], 'true');
    assert.equal(ui.path4.hidden, i !== 2);
    assert.equal(ui.records.children.length, i === 2 ? 5 : 4);
  }
});

test('paired filters distinguish routes, handle no hits and reset without transfer', () => {
  const input = three();
  delete input.transfer;
  input.paired.groups = [pair('post'), pair('danmaku')];
  const ui = run(render(input));
  ui.paired.click();
  ui.kind.select('danmaku');
  assert.equal(ui.parentBox.hidden, true);
  assert.equal(ui.nearBox.hidden, true);
  for (const [mode, first] of Object.entries({ falsePositive: 0, vectorFalsePositive: 3,
    safeChange: 2, disagree: 0, any: 0 })) {
    ui.mode.select(mode);
    assert.equal(ui.answer.hidden, true);
    ui.reveal.click();
    assert.equal(ui.why.textContent, '解释' + first);
  }
  ui.mode.select('safeFalsePositive');
  assert.equal(ui.empty.hidden, false);
  assert.equal(ui.next.disabled, true);
  assert.equal(ui.why.textContent, '');
  ui.mode.select('');
  assert.equal(ui.stage.hidden, false);
  ui.kind.select('comment');
  assert.equal(ui.stage.hidden, true);
  ui.language.click();
  assert.equal(ui.stage.hidden, false);
  assert.equal(ui.mode.value, '');
});

test('optional paired projection escapes strings and rejects malformed grids and predictions', () => {
  const input = three();
  const payload = '</script><img src=x>\u2028';
  const g = pair();
  input.paired.groups = [g];
  for (const v of [g.variants[0], g.variants[2]]) v.text = payload;
  const html = render(input);
  assert.doesNotMatch(html, /<img|ignored-id|innerHTML|fetch\(|localStorage|sessionStorage/i);
  const ui = run(html);
  ui.paired.click();
  assert.equal(ui.quote.textContent, payload);
  for (const corrupt of [
    v => v.pop(), v => { v[1].work = '错位'; }, v => { v[2].text = '错位'; },
    v => { v[0].parent = null; }, v => { v[0].expected = 'x'; },
    v => { delete v[3].pred.safe; }, v => { v[2].pred.both = 'x'; }
  ]) {
    const broken = pair();
    corrupt(broken.variants);
    input.paired.groups = [broken];
    assert.throws(() => render(input), TypeError);
  }
  delete input.paired;
  assert.doesNotMatch(render(input), /id="paired"/);
});
