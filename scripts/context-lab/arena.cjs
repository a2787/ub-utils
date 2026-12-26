'use strict';
// OB-AI-027. Artificial danmaku only. The same visible input has one id across all views.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {training, expected, labels} = require('./representation.cjs');
const {questions} = require('./challenge.cjs');
const {hash, query, request, decode} = require('./method.cjs');
const {withModel} = require('./runner.cjs');
const trainDigest = '09c6d521e155a6b3ac8bc71029972b1fed42f8b295f327905c08661ffb731a8d';
const modes = ['line', 'work', 'scene', 'swapped', 'full'];
const clean = s => s.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu, '');
const compare = (a, b) => a < b ? -1 : a === b ? 0 : 1;
const former = () => [...training(), ...questions().rows];
const asQuery = ({text, work, near}) => query({kind:'danmaku', text, work, parent:'', near}, 'context');
function visible({text, work, near}) {
  return {id:hash(asQuery({text, work, near})), text, work, near};
}
function development() {
  const rows = former().filter(r => r.item.kind === 'danmaku');
  const payload = rows.map(({key, group, gold, item}) => [key, group, gold, item.text, item.work, item.near]);
  assert.equal(hash(JSON.stringify(payload)), trainDigest, '开发弹幕发生变化');
  const groups = [...new Set(rows.map(r => r.group))];
  const rank = g => hash('dm-027/' + g);
  const folds = new Map(groups.sort((a, b) => compare(rank(a), rank(b))).map((g, i) => [g, i % 5]));
  const seen = new Map();
  const result = rows.map(({group, gold, item}) => {
    const key = clean(item.text);
    assert(key && (!seen.has(key) || seen.get(key) === group), '同文跨组');
    seen.set(key, group);
    return {...visible(item), group, gold, fold:folds.get(group)};
  });
  assert.equal(result.length, 444);
  assert.equal(groups.length, 177);
  assert.equal(new Set(result.map(x => x.id)).size, result.length);
  return result;
}

// Order is fixed by the dataset. Switching the background preserves position inside a family.
function variants(rows) {
  const byGroup = new Map();
  for (const row of rows) {
    if (!byGroup.has(row.group)) byGroup.set(row.group, []);
    byGroup.get(row.group).push(row);
  }
  const groups = [...byGroup.values()];
  assert(groups.length > 1, '错配需要不同家族');
  const result = new Map();
  for (const [i, group] of groups.entries()) {
    const other = groups[(i + 1) % groups.length];
    assert.equal(other.length, group.length);
    for (const [j, {key, item}] of group.entries()) {
      const {text, work, near} = item;
      const donor = other[j].item;
      assert(!result.has(key) && clean(work) && clean(work) !== clean(donor.work));
      result.set(key, {
        line:visible({text, work:'', near:[]}),
        work:visible({text, work, near:[]}),
        scene:visible({text:'…', work, near}),
        swapped:visible({text, work:donor.work, near:donor.near}),
        full:visible(item),
      });
    }
  }
  return result;
}
function inputs(suites) {
  const offers = new Map();
  for (const rows of Object.values(suites)) {
    for (const views of variants(rows).values()) {
      for (const input of Object.values(views)) {
        if (offers.has(input.id)) assert.deepEqual(offers.get(input.id), input);
        offers.set(input.id, input);
      }
    }
  }
  return [...offers.values()].sort((a, b) => compare(a.id, b.id));
}
function manifest(split) {
  assert(['dev', 'test'].includes(split));
  const training = development();
  const evaluation = split === 'test' ? inputs(require('./dm_cases.cjs').suites()) : [];
  const used = new Set(training.map(r => r.id));
  for (const row of evaluation) assert(!used.has(row.id), '复用训练输入');
  return {version:1, labels, training, evaluation};
}

// Model access uses only the existing local, private llama.cpp process.
async function direct(file) {
  assert(typeof file === 'string' && file.endsWith('.json') && !fs.existsSync(file), '需要新的 .json 文件');
  const {evaluation} = manifest('test');
  await withModel(async ({sha, generate}) => {
    assert.equal(sha, expected);
    const predictions = [];
    for (const row of evaluation) {
      const prompt = asQuery(row);
      assert.equal(hash(prompt), row.id);
      const t = process.hrtime.bigint();
      const answer = await generate(request(prompt));
      const us = Number((process.hrtime.bigint() - t) / 1000n);
      const [h, n, u] = decode(answer);
      const tokens = answer.usage.total_tokens;
      assert(Number.isSafeInteger(tokens) && tokens > 0 && tokens < 2048);
      predictions.push({id:row.id, score:[n, h, u], us});
      if (predictions.length % 50 === 0) console.log(predictions.length, '/', evaluation.length);
    }
    fs.writeFileSync(file, JSON.stringify({version:1, model:'qwen', split:'test', fitMs:0, predictions}) + '\n', {flag:'wx'});
  });
}
module.exports = {trainDigest, modes, clean, former, asQuery, visible, development, variants, inputs, manifest};
if (require.main === module) {
  const [mode, arg] = process.argv.slice(2);
  assert.equal(process.argv.length, 4);
  if (mode === 'manifest') process.stdout.write(JSON.stringify(manifest(arg)) + '\n');
  else if (mode === 'direct') direct(arg).catch(e => {console.error(e); process.exitCode = 1;});
  else throw Error('参见 DANMAKU.md');
}
