'use strict';
// OB-AI-027. Synthetic only, no live sites or model access.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {validate} = require('./dm_cases.cjs');
const {asQuery, clean, development, inputs, manifest, modes, variants} = require('./arena.cjs');
const {decision, loss, parseRun, effects, pairs, models, evaluate, recommendation} = require('./dm_score.cjs');
const {hash} = require('./method.cjs');

function fixtures() {
  const A = 'allow', B = 'block', D = 'defer';
  const target = [], stance = [];
  for (const [i, suffix] of ['甲', '乙'].entries()) {
    const row = i ? [B, A] : [A, B];
    target.push({texts:['句一' + suffix, '句二' + suffix],
      works:['合成一' + suffix, '合成二' + suffix], near:'无关杂音' + suffix,
      gold:[row, row.slice().reverse()], why:[['释一', '释二'], ['释三', '释四']]});
    stance.push({texts:['立场一' + suffix, '立场二' + suffix], work:'合成三' + suffix, near:'另一人' + suffix,
      gold:row, why:['说话', '旁白']});
  }
  const short = [A, B, D, A].map((gold, i) => ({
    text:'短语' + i, work:'作品' + i, near:i===1 ? ['邻句'] : [], why:'对照', gold,
  }));
  return {target, stance, short};
}
const mock = (data = fixtures(), old = []) => validate(data, old, {target:2, stance:2, short:4});

test('旧题只用弹幕，规范化同文与家族整组折外，按固定训练摘要联调', () => {
  const rows = development(), grouped = new Map();
  assert.equal(hash(JSON.stringify(rows)), 'b9e83c1781b0301d1e5377aabcd00983110cc08feed28f5a6a3530c79a81e6d8');
  assert.deepEqual(rows, manifest('dev').training);
  assert.deepEqual(manifest('dev').evaluation, []);
  for (const row of rows) {
    const key = clean(row.text);
    assert.equal(row.id, hash(asQuery(row)));
    if (grouped.has(key)) assert.equal(grouped.get(key), row.fold);
    grouped.set(key, row.fold);
  }
  assert.equal(grouped.size, 208);
  assert.equal(new Set(rows.map(r => r.group)).size, 177);
  assert.equal(new Set(rows.map(r => r.fold)).size, 5);
  assert.throws(() => manifest('holdout'));
});

test('人工合成题拒绝原句和主题串组、旧题、额外标识、偏斜顺序与金标退化', () => {
  assert.equal(mock().target.length, 8);
  const old = [{item:{text:'句，一 甲', work:'合成旧题'}}];
  assert.throws(() => mock(fixtures(), old));
  for (const change of [
    x => {x.stance[0].texts[0] = ' 句一甲';},
    x => {x.stance[0].work = '作品２';},
    x => {x.target[1].gold = x.target[0].gold;},
    x => {x.target[0].gold[1] = x.target[0].gold[0];},
    x => {x.target[0].gold[1][0] = 'defer';},
    x => {x.target[0].why[0].pop();},
    x => {x.stance[0].gold[1] = 'allow';},
    x => {x.stance[0].source = 'id';},
    x => {x.short[0].gold = 'block';},
    x => {x.short[0].near = ['a', 'b', 'c'];},
    x => {x.short[0].why = 'https://example.invalid/';},
    x => {x.short[0].text = '\u202e不得覆盖';},
  ]) {
    const data = fixtures();
    change(data);
    assert.throws(() => mock(data));
  }
});

test('遮住与错配保留当前作者，五路去重，实际推理不能读取标签和同组另一条', () => {
  const data = mock(), grid = data.target;
  const deck = inputs(data);
  assert(deck.length < 5 * 16);
  for (const r of deck) {
    assert.deepEqual(Object.keys(r).sort(), ['id', 'near', 'text', 'work']);
    const raw = JSON.parse(asQuery(r));
    assert.equal(raw.类型, '弹幕');
    assert.equal(raw.当前作者的话, r.text);
    assert.equal(raw.主题 || '', r.work);
    assert.deepEqual(raw.之前的其他弹幕 || [], r.near);
    assert(!('直接回复的原话' in raw));
    assert.equal(r.id, hash(JSON.stringify(raw)));
  }
  const v = variants(grid);
  const rows = grid.map(r => v.get(r.key));
  assert.deepEqual(rows[0].line, rows[2].line);
  assert.deepEqual(rows[0].scene, rows[1].scene);
  assert.deepEqual(rows[0].work.near, []);
  assert.equal(rows[0].work.work, rows[0].full.work);
  assert.equal(rows[0].swapped.text, grid[0].item.text);
  assert.equal(rows[0].swapped.work, grid[4].item.work);
  assert.deepEqual(rows[0].swapped.near, grid[4].item.near);
  assert.equal(rows[7].swapped.work, grid[3].item.work);
  assert.equal(rows[0].scene.text, '…');
  assert.deepEqual(rows[0].scene.near, rows[0].full.near);
  for (const row of grid) { row.why = '重新解释'; row.gold = 'defer'; }
  assert.deepEqual(inputs(data), deck);
});

function record(model, deck) {
  return {version:1, split:'test', model, fitMs:0,
    predictions:deck.map(r => ({id:r.id, us:3, score:[-1, -2, -3]}))};
}
test('拒绝样本错位、非有限值、缺项与虚假计时，并列不提请复核', () => {
  const deck = inputs(mock()), file = record('qwen', deck);
  const parse = v => parseRun(v, 'qwen', 'test', deck);
  assert.equal(parse(file).saved.size, deck.length);
  assert.deepEqual(parse(file), parse({...file, predictions:file.predictions.slice().reverse()}));
  assert.deepEqual([decision([1, 1, 0]), decision([-1, 2, 2]), decision([0, 4, 1])],
    ['allow', 'defer', 'block']);
  for (const f of [
    r => {r.split = 'dev';}, r => {r.model = 'nli';}, r => {r.fitMs = -1;},
    r => {r.predictions.pop();}, r => {r.predictions[0] = r.predictions[1];},
    r => {r.predictions[0].id = 'unknown';}, r => {r.predictions[0].us = true;},
    r => {r.predictions[0].score[1] = Infinity;}, r => {r.predictions[0].score[1] = .1;},
    r => {r.predictions[0].score.pop();}, r => {delete r.predictions[0].score[0];},
    r => {r.predictions[0].author = '多余';},
  ]) {
    const changed = structuredClone(file);
    f(changed);
    assert.throws(() => parse(changed));
  }
});

test('逐轴统计，同文与同境不混淆，新增误送和撤销误送分开', () => {
  const {target} = mock(), ideal = new Map(target.map(r => [r.key, r.gold]));
  const first = new Map(ideal), second = new Map(ideal);
  first.set(target[0].key, 'block');
  first.set(target[1].key, 'allow');
  second.set(target[3].key, 'block');
  assert.deepEqual(pairs(target, first, 'k'), {n:2, d:4});
  assert.deepEqual(pairs(target, first, 'j'), {n:3, d:4});
  const d = effects(target, first, second);
  assert.deepEqual([d.changed, d.corrected, d.regressed, d.addedFP, d.removedFP, d.addedTP], [3, 2, 1, 1, 1, 1]);
  assert.equal(loss({allow:{block:1, defer:2}, block:{allow:3, defer:4}, defer:{block:5, allow:6}}), 38);
});

test('全部保留没有找回，不能满足标准。正确送审也不能掩盖待定误送', () => {
  const data = mock();
  const deck = inputs(data);
  const runs = Object.fromEntries(models.map(m => [m, record(m, deck)]));
  const full = new Map(Object.values(data).flat().map(r => [hash(asQuery(r.item)), r.gold]));
  for (const p of runs.paired.predictions) {
    if (full.get(p.id) === 'block') p.score[1] = 9;
    if (full.get(p.id) === 'defer') p.score[2] = 9;
  }
  runs.paired.epoch = 2;
  runs.plain.epoch = 1;
  const {result, costs, detail} = evaluate(data, runs, {paired:2, plain:1});
  assert.equal(costs.paired.inferenceUs, deck.length * 3);
  assert.deepEqual(Object.keys(detail.short[0].actions.qwen), modes);
  assert.equal(result.short.plain.outcomes.full.recall.n, 0);
  assert(!recommendation(result, 'plain').meetsCriteria);
  assert(recommendation(result, 'paired').meetsCriteria);
  result.short.paired.outcomes.full.unsafeDefer.n++;
  assert.deepEqual(recommendation(result, 'paired').reasons, ['short.unsafeDefer']);
});

test('前序、作品抄入当前原句时背景对照无效，包含本组整句的提示也要拒绝', () => {
  for (const set of [
    x => {x.target[0].near = '「句一 甲」';},
    x => {x.target[0].works[0] = '上一段“句二甲”开始演了';},
    x => {x.stance[0].near = '立场一 甲！';},
    x => {x.short[1].near[0] = '短语１';},
  ]) {
    const input = fixtures();
    set(input);
    assert.throws(() => mock(input), /背景中复用了原句/);
  }
});
test('封存选轮用开发集复算，拒绝错轮或未记录轮数的终测，平分取早', () => {
  const {compact, choose} = require('./dm_score.cjs');
  const deck = development();
  const dev = {};
  for (let i = 1; i <= 4; ++i) {
    const d = record('paired', deck);
    d.split = 'dev';
    if (i === 2 || i === 4) {
      for (let j = 0; j < deck.length; ++j) {
        const col = ['allow','block','defer'].indexOf(deck[j].gold);
        d.predictions[j].score[col] = 1;
      }
    }
    dev[i] = d;
  }
  const c = compact(dev, 'paired');
  assert.equal(choose(c, 'paired').selected, 2);
  const samples = inputs(mock()), run = record('paired', samples);
  run.epoch = 4;
  assert.throws(() => parseRun(run, 'paired', 'test', samples, 2), /选轮/);
  delete run.epoch;
  assert.throws(() => parseRun(run, 'paired', 'test', samples, 2));
  run.epoch = 2;
  assert.equal(parseRun(run, 'paired', 'test', samples, 2).saved.size, samples.length);
  c.decisions[1] = 'B';
  assert.throws(() => choose(c, 'paired'));
});

test('封存了三个题集、开发选轮和逐条去重清单，所有终测输入无训练标记', () => {
  const {suites, read} = require('./dm_cases.cjs');
  const {frozen} = require('./dm_score.cjs');
  const {deck} = require('./dm_seal.cjs');
  assert.equal(hash(read('dm_lock.cjs')), 'd3c7ae06a65a4371832481c265a642f5bb597a4d164aa72306cf7fb2f52209a2');
  const dev = frozen();
  assert.deepEqual(Object.values(dev).map(m => m.selected), [0,4,4]);
  assert.deepEqual(dev.plain.records.map(r => r.loss), [511,527,551,445]);
  assert.deepEqual(dev.paired.records.map(r => r.loss), [571,505,544,434]);
  assert.deepEqual(Object.values(suites()).map(rows => rows.length), [96,48,72]);
  const {evaluation} = manifest('test');
  assert.equal(evaluation.length, 924);
  assert.equal(hash(JSON.stringify(evaluation)), deck);
  assert.equal(deck, 'af4f57d27aa95c54b26fe88d1eb7a6235c21937f139ea8efcd882d43b3903fc0');
  for (const x of evaluation) {
    assert.deepEqual(Object.keys(x).sort(), ['id','near','text','work']);
    assert.equal(x.id, hash(asQuery(x)));
  }
});

test('相对目标达标不等于对象对照达标，保留冻结版的合并否决', () => {
  const {audit, lengthCounts} = require('./dm_audit.cjs');
  const {suites} = require('./dm_cases.cjs');
  const metric = (n, tp, hits = 5) => ({
    accuracy:{n}, recall:{n:tp}, sameText:{n:hits}, falsePositiveRate:{n:0}, unsafeDefer:{n:0}
  });
  const result = Object.fromEntries(['target', 'stance', 'short'].map(k => [k, {
    qwen:{outcomes:{full:metric(40,2)}},
    paired:{outcomes:{full:metric(60,3,6), line:metric(48,2), scene:metric(48,2), swapped:metric(60,2)}},
  }]));
  assert.deepEqual(audit(result, 'paired'), {
    relative:[], failedControls:['swapped'], combined:{meetsCriteria:false, reasons:['target.control']},
  });
  result.target.paired.outcomes.swapped.accuracy.n--;
  assert(audit(result, 'paired').combined.meetsCriteria);
  result.short.paired.outcomes.full.recall.n--;
  assert.deepEqual(audit(result, 'paired').relative, ['short.recall']);
  assert.deepEqual(lengthCounts(suites().short), {
    allow:{upToEight:16, longer:20}, block:{upToEight:0, longer:18}, defer:{upToEight:18, longer:0},
  });
});

test('四路锁定回读与对照，保留失败的结果，不把成绩当作测试是否通过', () => {
  const {replay} = require('./dm_score.cjs');
  const {summary} = require('./dm_audit.cjs');
  const r = replay(), {tests} = summary(r);
  assert.deepEqual(Object.values(r.costs).map(v => v.unique), [924,924,924,924]);
  assert.deepEqual(Object.values(r.decisions).map(d => d.meetsCriteria), [false,false,false]);
  assert.deepEqual(Object.values(tests).map(d => d.relative.length), [4,3,2]);
  assert.deepEqual(tests.plain.failedControls, []);
  for (const [type, ref] of Object.entries({
    target:[[48,39,39,0,0],[42,15,9,0,0],[51,26,29,0,0],[45,24,21,0,0]],
    stance:[[25,10,11,0,5],[26,5,7,0,6],[25,13,14,0,2],[28,8,12,0,5]],
    short:[[40,6,10,9,40],[35,5,4,2,35],[41,2,3,2,41],[38,1,2,3,38]],
  })) {
    const s = models.map(name => r.result[type][name].outcomes.full);
    assert.deepEqual(s.map(v => [v.accuracy.n,v.falsePositiveRate.n,v.recall.n,v.unsafeDefer.n,v.groupAccuracy.n]), ref);
  }
  assert.equal(r.result.target.qwen.comparisons.work.addedFP, 11);
  assert.equal(r.result.target.qwen.comparisons.work.removedFP, 0);
  assert.equal(r.result.target.paired.comparisons.plain.corrected, 3);
  assert.equal(r.result.target.paired.comparisons.plain.regressed, 9);
  const first = r.detail.target[0].actions;
  assert.equal(first.qwen.work,'allow');
  assert.equal(first.qwen.full,'block');
  assert.equal(first.nli.full,'allow');
  assert.equal(first.plain.full,'block');
  assert.equal(first.paired.full,'block');
});

test('独立弹幕页的内容策略只放行本页两块，转义标记，不引用脚本模型或持久化', () => {
  const {createHash} = require('node:crypto');
  const {build, render} = require('./dm_replay.cjs');
  const html = build();
  assert.equal(hash(html), 'e8654ec3bbf04cf0376bc5c4c2aa5810f76d760ba05ddc3cf225e48e51ad105c');
  const policy = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
  assert.match(policy, /default-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'; connect-src 'none'/);
  for (const tag of ['style','script']) {
    const parts = [...html.matchAll(new RegExp('<'+tag+'>([\\s\\S]*?)</'+tag+'>','g'))];
    assert.equal(parts.length,1);
    const digest = createHash('sha256').update(parts[0][1]).digest('base64');
    assert(policy.includes(tag+"-src 'sha256-"+digest+"'"));
  }
  assert.doesNotMatch(html,/fetch\(|https?:|\bsrc=|\bhref=|indexedDB|localStorage|sessionStorage|WebSocket|navigator\.|document\.cookie|innerHTML|GM_|<iframe|<form|<object|<embed/i);
  const noisy = render({text:'</script><div>测试</div>'});
  assert.equal(noisy.split('</script>').length, 2);
  assert(!noisy.includes('<div>测试</div>'));
});
