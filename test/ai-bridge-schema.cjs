// 人工合成请求。只求值模板声明，不加载会直接落盘的构建入口。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const builder = fs.readFileSync(require.resolve('./build-dev-extension.cjs'), 'utf8');
const start = builder.indexOf('\n};', builder.indexOf('const manifest =')) + 3;
const end = builder.indexOf('fs.mkdirSync(');
assert.ok(start > 2 && end > start);
const bridges = vm.runInNewContext(builder.slice(start, end) + '\n;({ isolatedBridge, serviceWorker, mainBridge })');

function validator(name, source) {
  const constants = source.match(/^  const (?:MAX_AI_REQUEST_CHARS|AI_CONTENT_TYPES) = .*;$/gm);
  const functions = source.match(/^  function isAllowedVerificationSources\([\s\S]*?^  function (allowedBody|isAllowedAIRequestData)\(data\)[\s\S]*?^  \}/m);
  assert.ok(constants && functions, name);
  return vm.runInNewContext([...constants, functions[0], functions[1]].join('\n'));
}

function request(edit) {
  const input = {
    promptSchemaVersion: 1, contextSchemaVersion: 2, rules: [], examples: [],
    profile: { schemaVersion: 1, language: 'zh-CN', objective: '', blockCriteria: [],
      allowCriteria: [], priority: [], acceptedPreferences: [] },
    contextCatalog: {
      works: ['w1', 'w2'].map(id => ({ id, title: '', description: '', sources: [], confidence: 'partial', revision: 'a' })),
      defaults: { workId: 'w1', partId: 'p1', sufficiency: 'partial' },
    },
    items: [6000, 5999, 0, 3000].map((ms, i) => ({
      id: 'sample-' + i, kind: 'danmaku', contentType: 'danmaku', text: '合成', context: [ms, 1],
    })),
  };
  input.items[0].near = [3, 2];
  edit(input.items, input.contextCatalog, input);
  return JSON.stringify({ model: 'fixture', temperature: 0, messages: [
    { role: 'system', content: '' }, { role: 'user', content: JSON.stringify(input) },
  ] });
}

const valid = {
  legacy: ([target]) => { delete target.near; delete target.context; },
  boundaries: () => {},
  single: ([target]) => { target.near = [2]; },
  tiedSources: (items) => { items[2].context = [5999, 1]; },
  delta: (items) => { items[1].context = { time: [5999, 1] }; },
  explicit: (items, catalog) => {
    delete catalog.defaults;
    for (const item of items) item.context = {
      workId: 'w1', partId: 'p1', time: { progressMs: item.context[0], segmentIndex: 1 },
    };
  },
};
const invalid = {
  targetKind: ([t]) => { t.kind = 'comment'; },
  sourceKind: ([, s]) => { s.kind = 'content'; },
  missingItem: (items) => { items[1] = null; },
  noDefaults: (_, c) => { delete c.defaults; },
  noPart: (_, c) => { delete c.defaults.partId; },
  noWork: (_, c, input) => { delete input.contextCatalog; },
  explicitNoWork: (items, c) => { valid.explicit(items, c); delete items[1].context.workId; },
  explicitNoPart: (items, c) => { valid.explicit(items, c); delete items[0].context.partId; },
  explicitNoProgress: (items, c) => { valid.explicit(items, c); items[0].context.time.progressMs = null; },
  explicitNoSegment: (items, c) => { valid.explicit(items, c); items[1].context.time.segmentIndex = null; },
  otherWork: ([, s]) => { s.context = { workId: 'w2', time: s.context }; },
  otherPart: ([t]) => { t.context = { partId: 'p2', time: t.context }; },
  noTime: ([t]) => { delete t.context; },
  noSegment: ([, s]) => { s.context[1] = null; },
  noProgress: ([, s]) => { s.context[0] = null; },
  otherSegment: ([t]) => { t.context[1] = 2; },
  zeroSegment: ([t]) => { t.context[1] = 0; },
  simultaneous: ([, s]) => { s.context[0] = 6000; },
  future: ([, s]) => { s.context[0] = 6001; },
  tooClose: ([, s]) => { s.context[0] = 5999.5; },
  tooFar: ([t]) => { t.context[0] = 6001; },
  extraItem: ([t]) => { t.extra = true; },
  extraContext: ([t]) => { t.context = { time: t.context, near: [2] }; },
  extraInput: (_, c, input) => { input.near = [2]; },
  extraDefaults: (_, c) => { c.defaults.near = [2]; },
  extraTime: (items, c) => { valid.explicit(items, c); items[1].context.time.near = [2]; },
};
for (const near of [null, 2, [], [3, 4, 2], [2, 2], ['2'], [2.5], [0], [-1], [5], [1], [2, 3]]) {
  invalid['near=' + JSON.stringify(near)] = ([t]) => { t.near = near; };
}
const failures = [];
for (const [name, source] of Object.entries(bridges)) {
  const validate = validator(name, source);
  for (const [label, edit] of Object.entries({ ...valid, ...invalid })) {
    try {
      if (validate(request(edit)) !== Object.hasOwn(valid, label)) failures.push(name + '/' + label);
    } catch (error) {
      failures.push(name + '/' + label + ': ' + error.message);
      break;
    }
  }
}
assert.deepEqual(failures, []);
console.log('structure regression: AI bridge schema 3 × ' + (Object.keys(valid).length + Object.keys(invalid).length));
