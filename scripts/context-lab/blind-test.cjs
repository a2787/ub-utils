'use strict';
// 人工合成题 + 合成答案。没有真人被试。
const test = require('node:test');
const assert = require('node:assert/strict');
const {questions,parse,source} = require('./challenge.cjs');
const {partition,deck,keyOf,oracle,receipt} = require('./blind.cjs');
const {score} = require('./blind-score.cjs');
const {render} = require('./blind-ui.cjs');
const pub = deck();

test('分卷只看公开输入，互补且不以数据顺序、标签、预测暗示答案', () => {
  const q = questions();
  assert.equal(pub.set,'4b6de05f3ab2a9afa8d1ab754f65bd9040639e04a2b0030541216e56b3d71bd2');
  const leak = row=>({...row,gold:'marker',why:'marker',prediction:'marker'});
  assert.deepEqual(partition({ordinary:q.ordinary.map(leak).reverse(),paired:q.paired.map(leak).reverse()}),pub);
  const byKey = new Map(q.rows.map(r=>[keyOf(r),r]));
  for (const form of pub.forms) {
    const used = new Set();
    let count = 0;
    const byKind = {danmaku:0,post:0,comment:0};
    for (const {key,...data} of form.items) {
      const row = byKey.get(key);
      assert(row && !used.has(row.group));
      assert.deepEqual(data,row.item);
      used.add(row.group);
      if (q.paired.includes(row)) count++;
      byKind[data.kind]++;
      byKey.delete(key);
    }
    assert.equal(used.size,62);
    assert.equal(count,32);
    assert.equal(byKind.danmaku,25);
    assert(byKind.comment>=24 && byKind.post>=12);
  }
  assert.equal(byKey.size,0);
  assert.throws(()=>partition({ordinary:q.ordinary,paired:q.paired.slice(1)}));
  const html = render(pub);
  assert(!/"(?:why|expected|direct|both|gold|bothSafe|group|uid|prediction|split)"\s*:/.test(html));
  const why = parse(source('ordinary.zh.jsonl')).map(r=>r.why);
  assert(why.every(s=>!html.includes(JSON.stringify(s))));
});

test('人工合成的参考回执与两批封存预测统计一致，不把个人选择当公共判断', () => {
  const lookup = oracle();
  const sums = {};
  for (const part of ['paired','ordinary']) sums[part] = [0,0,0,0,0,0];
  for (const f of pub.forms) {
    const answers = f.items.map(({key})=>({key,judgment:lookup.get(key).gold,preference:'hide'}));
    const a = {schema:1,set:pub.set,form:f.id,answers};
    const b = {...a,answers:answers.map(v=>({...v,preference:'keep'})).reverse()};
    const {reports,interRater} = score(pub,lookup,[a,b]);
    for (const split of Object.keys(sums)) {
      const v = reports[0][split], c = v.comparisons;
      assert.equal(v.missing,0);
      assert.equal(v.allowAndHide,v.judgment.allow);
      assert.equal(reports[1][split].allowAndHide,0);
      assert.equal(interRater[split].judgment.raw.value,1);
      assert.equal(interRater[split].preference.raw.value,0);
      const counts = [c.gold.agreement.n,c.direct.agreement.n,c.both.agreement.n,
        c.both.falseReferral.n,c.both.recall.n,c.bothSafe.agreement.n];
      counts.forEach((n,i)=>sums[split][i]+=n);
    }
  }
  assert.deepEqual(sums,{paired:[128,77,75,30,43,42],ordinary:[120,77,85,6,21,74]});
});

test('同一回执不能冒充两份，不访问网页、共享文件或不支持的文件类型', () => {
  const path = require('node:path'), seen = new Set();
  const file = path.join(__dirname,'runs','2b-fit.json');
  assert.throws(()=>receipt(file,seen)); // 超过 64 KiB
  const file2 = path.join(__dirname,'runs','zh-cross.json');
  assert(receipt(file2,seen));
  assert.throws(()=>receipt(file2,seen));
  for (const input of [null,'http://example.invalid/test.json','file:///test.json','//host/x.json','readme.md'])
    assert.throws(()=>receipt(input,new Set()));
});
