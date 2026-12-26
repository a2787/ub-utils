'use strict';
// OB-AI-027. All material in dm_*.zh.jsonl is artificial, never from browsing history.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {hash} = require('./method.cjs');
const {clean, former, visible} = require('./arena.cjs');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8').replace(/\r\n/g, '\n');
const keys = (o, names) => assert.deepEqual(Object.keys(o).sort(), names.split(' ').sort(), '意外字段');
const itemOf = (text, work, near) => ({text, work, near});
const indices = [0, 1];
function line(s, n = 96) {
  assert(typeof s === 'string' && s === s.trim() && s.length > 0 && s.length <= n &&
    !/[\p{C}]|(?:https?:|www\.)|(?:\d{6})|(?:BV[0-9a-z]{8,})|[<>]/iu.test(s), '无效、过长或含标识的行');
}
function validate(data, old, count = {target:24, stance:24, short:72}) {
  keys(data, 'target stance short');
  const seen = new Set(old.map(r => clean(r.item.text)));
  const topics = new Set(old.map(r => clean(r.item.work)).filter(Boolean));
  const ids = new Set();
  const results = {target:[], stance:[], short:[]};
  const reserve = (value, set, limit) => {
    line(value, limit);
    const s = clean(value);
    assert(s && !set.has(s), '与开发池或另一组的材料重复');
    set.add(s);
  };
  for (const [type, rows] of Object.entries(data)) {
    assert.equal(rows.length, count[type]);
    const code = {target:'t', stance:'s', short:'m'}[type];
    for (const [i, g] of rows.entries()) {
      const group = 'dm-' + code + String(i + 1).padStart(2, '0');
      const add = (j, k, item, gold, why) => {
        line(why, 140);
        assert(['allow', 'block', 'defer'].includes(gold));
        if (type !== 'short') assert.notEqual(gold, 'defer');
        const full = clean(item.text);
        for (const background of [item.work, ...item.near]) {
          const b = clean(background);
          assert(b !== full && !(full.length >= 3 && b.includes(full)), '背景中复用了原句');
        }
        const id = visible(item).id;
        assert(!ids.has(id), '整条输入重复');
        ids.add(id);
        results[type].push({group, key:group + '-' + j + k, j, k, gold, why, item});
      };
      const topic = s => reserve(s, topics, 110);
      const utterance = s => reserve(s, seen, 55);
      const two = arr => assert(Array.isArray(arr) && arr.length === 2);
      if (type === 'short') {
        keys(g, 'text work near gold why');
        utterance(g.text);
        topic(g.work);
        assert(Array.isArray(g.near) && g.near.length <= 2);
        g.near.forEach(s => line(s, 50));
        add(0, 0, itemOf(g.text, g.work, g.near), g.gold, g.why);
        continue;
      }
      keys(g, type === 'target' ? 'texts works near gold why' : 'texts work near gold why');
      line(g.near, 50);
      for (const a of [g.texts, g.gold, g.why]) two(a);
      g.texts.forEach(utterance);
      if (type === 'target') {
        two(g.works);
        g.works.forEach(topic);
        for (const a of [...g.gold, ...g.why]) two(a);
        for (const j of indices) {
          assert.notEqual(g.gold[j][0], g.gold[j][1], '同境必须异判');
          assert.notEqual(g.gold[0][j], g.gold[1][j], '同文必须异判');
          for (const k of indices) add(j, k, itemOf(g.texts[k], g.works[j], [g.near]), g.gold[j][k], g.why[j][k]);
        }
      } else {
        topic(g.work);
        assert.notEqual(g.gold[0], g.gold[1], '立场必须不同');
        for (const k of indices) add(0, k, itemOf(g.texts[k], g.work, [g.near]), g.gold[k], g.why[k]);
      }
    }
    if (type === 'short') {
      for (const label of ['allow', 'block', 'defer']) {
        const n = results.short.filter(r => r.gold === label).length;
        assert.equal(n, rows.length / (label === 'allow' ? 2 : 4), '短句类别配比');
      }
    } else {
      const left = results[type].filter(r => r.j === 0 && r.k === 0 && r.gold === 'allow').length;
      assert.equal(left, rows.length / 2, '题组顺序偏斜');
    }
  }
  return results;
}
function suites() {
  const {datasets} = require('./dm_seal.cjs');
  const data = {};
  for (const [type, pin] of Object.entries(datasets)) {
    const raw = read('dm_' + type + '.zh.jsonl');
    assert.equal(hash(raw), pin, '题库摘要不符');
    data[type] = raw.trimEnd().split('\n').map(s => JSON.parse(s));
  }
  return validate(data, former());
}
module.exports = {suites, validate, read, keys};
