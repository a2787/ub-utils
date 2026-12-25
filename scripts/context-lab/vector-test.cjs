'use strict';
// 人工合成语料与封存录制。负例只修改内存中的读取结果。
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {verify} = require('./vector.cjs');

const read = fs.readFileSync;
const local = file => read(path.join(__dirname, file), 'utf8');
const sealed = local('runs/zh-transfer.json');
const heads = ['text', 'nearest', 'background', 'joint', 'fusion', 'rotated'];

test('原始组、全量键序与六路独立最高分，CRLF 也能通过摘要', t => {
  t.mock.method(fs, 'readFileSync', (file, encoding) => {
    const value = read(file, encoding);
    return encoding === 'utf8' ? value.replace(/\r?\n/g, '\r\n') : value;
  });
  const {report, groups, results} = verify();
  assert.deepEqual(groups, local('transfer.zh.jsonl').trimEnd().split('\n').map(s => JSON.parse(s)));
  const keys = groups.flatMap(g => g.variants.map(v => g.id + '-' + v.id));
  assert(results instanceof Map);
  assert.deepEqual([...results.keys()], keys);
  assert.equal(results.size, 192);
  for (const [key, ...vectors] of JSON.parse(sealed).transfer) {
    const actual = results.get(key);
    assert.deepEqual(Object.keys(actual), heads);
    vectors.forEach((v, i) => {
      assert.equal(actual[heads[i]], ['allow', 'block', 'defer'][v.indexOf(Math.max(...v))]);
    });
  }
  const {independent, budget} = report.outOfFold;
  assert.deepEqual(Object.keys(independent), heads.slice(0, 5));
  assert.deepEqual(Object.keys(independent).map(h => [
    independent[h].accuracy.n, budget[h].recall.n, budget[h].falsePositiveRate.n
  ]), [[228,49,46],[344,90,13],[353,88,14],[313,83,19],[363,93,12]]);
  for (const s of Object.values(budget)) {
    assert.equal(s.count, 464);
    assert.equal(s.precision.d, 116);
  }
});

test('CLI 汇总与 JSON 保留相反结论、全局预算、配对区间及载体明细', () => {
  const cli = (...args) => execFileSync(process.execPath, [path.join(__dirname, 'vector.cjs'), ...args],
    {encoding: 'utf8', windowsHide: true});
  assert.match(cli(), /独立最高分[\s\S]*等量送审/);
  const {stats, transfer: {independent, budget}} = JSON.parse(cli('--json'));
  assert.deepEqual(stats, {trainMs: 33644, testMs: 16415, testCalls: 874, testTokens: 24402});
  assert.equal(independent.meetsCriteria, false);
  assert.equal(budget.meetsCriteria, true);
  const details = point => heads.map(h => {
    const s = point.overall[h];
    return [s.accuracy.n, s.recall.n, s.falsePositiveRate.n, s.unsafeDefer.n, s.flip.n];
  });
  assert.deepEqual(details(independent), [
    [97,0,0,0,0],[136,39,19,5,106],[139,43,20,9,118],
    [130,40,17,11,91],[142,40,16,9,119],[67,12,33,18,21]
  ]);
  assert.deepEqual(details(budget), [
    [85,12,24,12,0],[138,33,8,7,99],[140,33,9,6,114],
    [131,31,10,7,86],[138,32,9,7,105],[70,8,25,15,17]
  ]);
  for (const h of heads) assert.equal(budget.overall[h].precision.d, 48);
  assert.deepEqual(['comment','danmaku','post'].map(k => budget.byKind[k].fusion.precision.d), [19,13,16]);
  for (const point of [independent, budget]) {
    assert.equal(point.errors.length, 192 - point.overall.fusion.accuracy.n);
    for (const h of heads.filter(h => h !== 'fusion')) {
      const {corrected, regressed, bootstrap} = point.fusionVs[h];
      assert.equal(bootstrap.groups, 48);
      assert.equal(corrected - regressed, point.overall.fusion.accuracy.n - point.overall[h].accuracy.n);
    }
    assert(point.fusionVs.background.bootstrap.low < 0 && point.fusionVs.background.bootstrap.high > 0);
  }
});

test('拒绝错序、缺项、错配、非法分数及结构合法的篡改', t => {
  let raw;
  t.mock.method(fs, 'readFileSync', (file, encoding) =>
    path.basename(file) === 'zh-transfer.json' ? raw : read(file, encoding));
  function reject(change, reason) {
    const run = JSON.parse(sealed);
    change(run);
    raw = JSON.stringify(run);
    assert.throws(verify, reason);
  }
  reject(r => r.heads.reverse(), /预测头/);
  reject(r => r.training.reverse(), /关联/);
  reject(r => r.transfer.pop(), /条数/);
  reject(r => r.transfer[0][0] = r.transfer[1][0], /关联/);
  reject(r => r.training[0].pop(), /头数/);
  reject(r => r.transfer[0][6].pop(), /有限分数/);
  reject(r => r.transfer[0][2][0] = '0', /有限分数/);
  raw = sealed.replace('0.47127036', '1e999');
  assert.throws(verify, /有限分数/);
  reject(r => r.stats.testMs = -1, /耗时/);
  reject(r => r.transfer[0][5][0] += 0.00000001, /录制摘要/);
  raw = sealed + ' ';
  assert.throws(verify, /录制摘要/);
});

test('源码和各题库均校验 LF 摘要', t => {
  let target;
  t.mock.method(fs, 'readFileSync', (file, encoding) => {
    const raw = read(file, encoding);
    return path.basename(file) === target ? raw + ' ' : raw;
  });
  for (target of ['encoder.py', 'semantic.py', 'contrast.zh.jsonl', 'attribution.zh.jsonl',
    'frame.zh.jsonl', 'transfer.zh.jsonl', 'cross.zh.jsonl']) {
    assert.throws(verify, /摘要|语料/, target);
  }
});
