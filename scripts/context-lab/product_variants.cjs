'use strict';
// OB-AI-040 / 043. Reproduce incomplete development builds in memory, inside
// the isolated test harness only. No distributable script is produced here.
const assert = require('node:assert/strict');
const {evidence, readRelease} = require('../../test/upgrade-baselines.cjs');
const {hash} = require('./method.cjs');
const source = Object.freeze({
  original: evidence.sha256,
  candidate: '44b30eabc0bd2c34aaf6e4eed545880da965e0b47a65e735fc4b1b9898ecca46',
  contrast: '793bb7a008de7a8d658086ea28c46f0d2f2a27996e86f923ff14f0725718ed2c',
  rewrite: '15122fed267ab9387aa5cd9b6ca07811438feb7c021f4a48acbcaeb5b394021c',
  clauses: '0d216fbc18721b9888f2b77ed2243869481490fd9e76b664d89cbfdce59b34c1',
  timed: 'bdf0d00aecec0137288a5deff82708876f06cdc57bc07dc34fb06b8698baf889',
});
const models = Object.freeze({
  '4b': '00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4',
  instruct: '3605803b982cb64aead44f6c1b2ae36e3acdb41d8e46c8a94c6533bc4c67e597',
});
function script(revision) {
  assert(Object.hasOwn(source,revision));
  let src = readRelease(evidence);
  if (revision !== 'original') {
    for (const edit of require('./product_variants.json')) {
      const replacement = edit[revision] ?? (revision==='candidate'?edit.contrast:undefined) ?? edit.replace;
      if (replacement === undefined) continue;
      assert(edit.match && src.split(edit.match).length === 2);
      src = src.replace(edit.match,()=>replacement);
    }
  }
  assert.equal(hash(src),source[revision],'开发版本必须与封存对应');
  return src;
}
module.exports = {source, models, script};
