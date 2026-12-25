'use strict';
// 全部条目均为人工合成。标签、理由和组号仅参与本地评分和离线展示。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {hash,query,modes} = require('./method.cjs');
const dataHash = '3f95c11dbc2875ceb2b7c56dc0b9b8e5075f9c54308a27f7de43237174f9610d';
const splits = ['dev','test','challenge'];

function validate(groups, allowed=splits) {
  assert(Array.isArray(groups) && groups.length);
  const seen = new Set(), texts = new Set();
  for (const g of groups) {
    assert(/^[a-z][a-z0-9-]{1,15}$/.test(g.id) && !seen.has(g.id), '组号重复或格式无效');
    seen.add(g.id);
    assert(allowed.includes(g.split));
    assert(typeof g.text === 'string');
    const key = g.text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'');
    assert(key && !texts.has(key), '相同或近似正文跨组');
    texts.add(key);
    assert.equal(g.variants.length,4);
    const ids = new Set(), inputs = new Set();
    for (const v of g.variants) {
      assert(/^[a-z]$/.test(v.id) && !ids.has(v.id));
      ids.add(v.id);
      const content = query(input(g,v),'context');
      assert(!inputs.has(content), '同组语境重复');
      inputs.add(content);
      assert(['allow','block','defer'].includes(v.expected) && typeof v.why==='string' && v.why.trim()
        && typeof v.phenomenon==='string' && v.phenomenon.trim());
    }
  }
}

function dataset() {
  const raw = fs.readFileSync(path.join(__dirname,'contrast.zh.jsonl'),'utf8').replace(/\r\n/g,'\n');
  assert.equal(hash(raw),dataHash,'语料已修改，需另起版本并重新评测');
  const all = raw.trimEnd().split('\n').map(line=>JSON.parse(line));
  validate(all);
  return all;
}

function input(g,v) {
  return {kind:g.kind,text:g.text,work:v.work,parent:v.parent,near:v.near};
}

function flatten(groups) {
  return groups.flatMap(g=>g.variants.map(v=>({
    key:g.id+'-'+v.id, group:g.id, split:g.split, kind:g.kind, item:input(g,v), gold:v.expected,
  })));
}

// 只按真实可见输入去重，同一句缺失的语境不会通过组号被泄露给模型。
function prompts(rows) {
  const requests = new Map();
  for (const {item} of rows) for (const mode of modes) {
    const content = query(item,mode);
    requests.set(hash(content),content);
  }
  return new Map([...requests].sort(([a],[b])=>a.localeCompare(b)));
}

module.exports = {dataHash, dataset, validate, flatten, prompts, splits};
