'use strict';
// OB-AI-025. 人工合成夹具，仅读封存题与盲读记录，不启动模型。
const test = require('node:test');
const assert = require('node:assert/strict');
const {hash, query} = require('./method.cjs');
const {manifest, prompt, plan, channels, expected, unpack} = require('./representation.cjs');
const {questions, validate, pins, source, parse, scoreDirect} = require('./challenge.cjs');
const {readers, outputs, selection, validateFit, criteria} = require('./evaluate.cjs');
const challenge = questions();

test('四格各自从独立记录取值，标签、解释和两条轴按编号还原，错位中止', () => {
  const {pairedCollection} = require('./index.cjs');
  const sourceGroups = parse(source('paired.zh.jsonl'));
  const methods=['line','scene','direct','both','bothSafe'];
  const labels=['allow','block','defer'];
  const actions=Object.fromEntries(methods.map((k,i)=>[k,
    new Map(challenge.paired.map(({key},j)=>[key,labels[(i+j)%3]]).reverse())]));
  const data=pairedCollection(actions);
  assert.equal(data.groups.length,32);
  data.groups.forEach(({kind,variants},i)=>{
    const g=sourceGroups[i];
    assert.equal(kind,g.kind);
    assert.equal(variants.length,4);
    variants.forEach((v,j)=>{
      const x=Math.floor(j/2),y=j%2;
      assert.deepEqual([v.text,v.work,v.parent,v.expected,v.why],
        [g.texts[y],g.frames[x].work,g.frames[x].parent,g.gold[x][y],g.why[x][y]]);
      assert.deepEqual(Object.values(v.pred),methods.map((_,m)=>labels[(m+4*i+j)%3]));
    });
  });
  actions.bothSafe.delete(challenge.paired[7].key);
  assert.throws(()=>pairedCollection(actions),/单格录制/);
});

test('开发清单固定，留出只增加独立的键、组和三个请求摘要', () => {
  const dev = manifest(false);
  const {eval: held, ...rest} = manifest(true);
  assert.deepEqual(rest, dev);
  assert.equal(hash(JSON.stringify(dev)), 'f7d595bb12118d0ce78ce145ce3a9033784d4395846377a84db97deeff162e5a');
  assert.equal(dev.fit.length, 1000);
  assert.equal(new Set(dev.fit.map(r => r[1])).size, 322);
  assert.equal(held.length, 248);
  for (const col of [0, 1, 2]) {
    const seen = new Set(dev.fit.map(r => r[col]));
    assert(held.every(r => !seen.has(r[col])));
  }
  assert.deepEqual(held, challenge.rows.map(({key, group, item}) =>
    [key, group, ...channels.map(mode => hash(prompt(item, mode)))]));
});

test('提示只含可见字段，单侧遮盖，按请求去重且与输入顺序无关', () => {
  const item = {kind:'comment', text:'正文', work:'背景', parent:'原话', near:[]};
  const dirty = {...item, gold:'block', why:'理由', uid:'作者', group:'分组', key:'编号'};
  const scene = {类型:'评论', 主题:'背景', 直接回复的原话:'原话'};
  for (const [mode, view] of Object.entries({
    both:{...scene, 当前作者的话:'正文'}, line:{类型:'评论', 当前作者的话:'正文'}, scene:{...scene, 当前作者的话:'…'},
  })) {
    assert.equal(prompt(dirty, mode), prompt(item, mode));
    assert.deepEqual(JSON.parse(prompt(item, mode).split('\n')[1]), view);
  }
  const rows = [{item}, {item:{...dirty, work:'另一背景'}}];
  const tasks = plan(rows, channels);
  assert.equal(tasks.size, 5);
  assert.deepEqual([...tasks], [...plan(rows.reverse(), channels)]);
  assert.deepEqual([...tasks.keys()], [...tasks.values()].map(hash).sort());
});

test('只收单条 2048 维有限单位向量，拒绝空输入及窗口截断', () => {
  const unit = Array(2048).fill(0);
  unit[0] = 1;
  const reply = (embedding, n = 511) => ({data:[{embedding}], usage:{prompt_tokens:n}});
  assert.deepEqual(unpack(reply(unit)), {v:unit, n:511});
  const sparse=Array(2048);
  sparse[0]=1;
  assert.throws(() => unpack(reply(sparse)), assert.AssertionError);
  for (const n of [0, 1.5, 512, 513]) assert.throws(() => unpack(reply(unit, n)), /截断/);
  for (const v of [unit.slice(1), ...[0, 1.01, NaN, Infinity, '1'].map(x => [x, ...unit.slice(1)])])
    assert.throws(() => unpack(reply(v)), assert.AssertionError);
  const two = reply(unit);
  two.data.push(two.data[0]);
  assert.throws(() => unpack(two), assert.AssertionError);
});

test('挑战集拒绝行列失衡、跨组重文、额外字段和非法标签', () => {
  const pairs = parse(source('paired.zh.jsonl')), posts = parse(source('ordinary.zh.jsonl'));
  const {gold} = pairs[0];
  for (const invalid of [[gold[0], gold[0]], [[...gold[0]].fill('allow'), gold[1]]])
    assert.throws(() => validate([{...pairs[0], gold:invalid}, ...pairs.slice(1)], posts), assert.AssertionError);
  for (const change of [{text:'！ ' + pairs[0].texts[0]}, {expected:'unknown'}, {gold:'allow'}, {near:['\n']}])
    assert.throws(() => validate(pairs, [{...posts[0], ...change}, ...posts.slice(1)]), assert.AssertionError);
});

test('直接作答按请求关联，H 独胜才应审，拒绝错配及不完整录制', () => {
  const rows = challenge.rows.slice(0, 3);
  const header = {version:1, model:expected, pins, method:hash(source('method.cjs'))};
  const answers = [[-1,-2,-2], [-1,-1,-2], [-1,-2,-1]].map((scores, i) =>
    ({id:hash(query(rows[i].item, 'context')), ms:2, n:8, scores}));
  const run = (list, h = header) => scoreDirect([h, ...list].map(x => JSON.stringify(x)).join('\n'), rows);
  const {actions, costs} = run([...answers].reverse());
  assert.deepEqual([...actions.values()], ['block','allow','defer']);
  assert.deepEqual(costs, {requests:3, ms:6, tokens:24});
  assert.throws(() => run(answers, {...header, model:'other'}), assert.AssertionError);
  assert.throws(() => run(answers.slice(1)), /尚未完成/);
  for (const change of [{id:answers[1].id}, {id:'unknown'}, {n:2048}, {ms:-1}, {scores:[-1,-2]},
    {scores:[1,-2,-3]}, {scores:[null,-2,-3]}, {gold:'allow'}])
    assert.throws(() => run([{...answers[0], ...change}, ...answers.slice(1)]), assert.AssertionError);
});

test('两次盲读分开计数，缺题、冒名或重复匿名键均拒绝', () => {
  const data = challenge, {paired, ordinary} = readers(data);
  assert.deepEqual([paired.a.count, paired.b.count, paired.both], [128,128,126]);
  assert.deepEqual([ordinary.a.count, ordinary.b.count, ordinary.both], [120,120,116]);
  const [first, ...tail] = data.rows;
  for (const rows of [tail, [tail[0], ...tail], [{...first, uid:'unknown'}, ...tail]])
    assert.throws(() => readers({...data, rows}), assert.AssertionError);
});

test('线性分数按标签顺序破平，保守策略只降级严格低于门槛的应审', () => {
  const rows = challenge.paired.slice(0, 4);
  const values = [[1,1,1], [0,1,1], [0,.25,0], [0,0,1]];
  const {plain, safe} = outputs(rows, values, .25);
  assert.deepEqual([...plain.values()], ['allow','block','block','defer']);
  assert.deepEqual([...safe.values()], ['allow','defer','block','defer']);
  for (const bad of [[0,1], [0,NaN,1], [0,1,Infinity]])
    assert.throws(() => outputs(rows, [bad, ...values.slice(1)], 0), /分数/);
});

test('从折外分数复核选型、开销、顺序和相同单侧输入的一致性', () => {
  const {ordinary, paired} = challenge;
  const train = ['allow','block','defer'].map(gold => ordinary.find(r => r.gold === gold));
  const rows = paired.slice(0, 4);
  const costs = {};
  for (const [name, items, modes] of [['fit',train,['both']], ['sides',train,['line','scene']], ['eval',rows,channels]])
    costs[name] = {requests:plan(items, modes).size, ms:5, tokens:100, repeatMs:1, repeatTokens:10, similarity:1};
  const settings = {params:[.001,1], hits:2, loss:5, margin:.1, grid:Array(21).fill([2,5])};
  const heads = Object.fromEntries(channels.map(k => [k, {
    settings, development:[[0,.05,0],[0,1,0],[0,0,1]], evaluation:rows.map(() => [1,0,0]),
  }]));
  const data = {schema:1, recipe:hash(JSON.stringify(manifest(false))), fitMs:1, costs, heads, keys:rows.map(r => r.key)};
  assert.equal(validateFit(train, rows, data).dev.both.safe.falsePositiveRate.n, 0);
  for (const change of [{params:[.001,4]}, {margin:.05}, {loss:6}])
    assert.throws(() => selection(train, {...heads.both, settings:{...settings, ...change}}), assert.AssertionError);
  for (const mutate of [
    d => d.keys.reverse(), d => d.costs.fit.requests++, d => d.costs.eval.similarity = .99999,
    d => d.heads.line.evaluation[2][0]++, d => d.heads.scene.evaluation[1][0]++,
  ]) {
    const copy = structuredClone(data);
    mutate(copy);
    assert.throws(() => validateFit(train, rows, copy), assert.AssertionError);
  }
});

test('准入逐项卡边界，任一批次或方向打平都不能替另一策略过关', () => {
  const side = {accuracy:{n:64}}, weaker = {accuracy:{n:63}};
  const a = {accuracy:{n:65,value:65/128}, vsHalf:{low:.001}, sameText:2, sameContext:2, groupAccuracy:{n:1}};
  const b = {accuracy:{n:65}, recall:{n:2}, falsePositiveRate:{n:1}, unsafeDefer:{n:1}};
  const paired = {both:a, bothSafe:a, direct:{sameText:1,sameContext:1}, line:side, scene:weaker};
  const ordinary = {both:b, bothSafe:b, direct:{...b,recall:{n:1}}, line:weaker, scene:side};
  assert(criteria(paired, ordinary).both.advance);
  for (const [split, change, failed] of [
    [0,{accuracy:{n:65,value:.5}},'aboveChance'], [0,{vsHalf:{low:0}},'aboveChance'],
    [0,{sameText:1},'bothDirections'], [0,{sameContext:1},'bothDirections'], [0,{groupAccuracy:{n:0}},'complete'],
    [1,{recall:{n:1}},'moreRecall'], [1,{falsePositiveRate:{n:2}},'normalProtected'], [1,{unsafeDefer:{n:2}},'uncertainProtected'],
    [0,{accuracy:{...a.accuracy,n:64}},'beatsUnilateral'], [1,{accuracy:{n:64}},'beatsUnilateral'],
  ]) {
    const inputs = [{...paired}, {...ordinary}];
    inputs[split].both = {...inputs[split].both, ...change};
    const {both, bothSafe} = criteria(...inputs);
    assert.deepEqual([both.checks[failed], both.advance, bothSafe.advance], [false,false,true], failed);
  }
});
