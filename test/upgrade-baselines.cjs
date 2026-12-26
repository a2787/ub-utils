'use strict';
// OB-AI-019 / OB-AI-020 | Local Git objects only. No lazy fetch or replacements.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');

const targetVersion = '0.65.4';
const evidence = {
  version: '0.65.2',
  commit: 'b23a73bfb10776474bbc7f18baa01208a982c887',
  sha256: '86c060ddf608ad865eafb009a7d0d25deb098b2075471fd89f9e9e9be9ab8def',
};
const clause = {
  version: '0.65.3',
  commit: '783fb5d57e40689d456d820071ffb28ad693828f',
  sha256: '44b30eabc0bd2c34aaf6e4eed545880da965e0b47a65e735fc4b1b9898ecca46',
};
const latest = clause;
const scoped = {
  version: '0.65.1',
  commit: '976e8011b85f7df5325b210a42a0d85b936e105c',
  sha256: 'c5267fd27e81f6f3b51afdcc0a75be25cf7cb260f9eac28ef99c17dbdfb14b1e',
};
const discussion = {
  version: '0.65.0',
  commit: '98424e2c326bd3eba6726e1b75087281907495bd',
  sha256: '4face652004046abf0155653da54e55f294130f55723c869a0949aba121efd5c',
};
const previous = {
  version: '0.64.1',
  commit: '436df7a8602c1d1f53f14f86b42c80786a0b304f',
  sha256: 'd836ba073313ec01f614f90c7d0e0dc1f5b51f58553cc54556b140cd37c126d9',
};
const legacy = {
  version: '0.64.0',
  commit: 'b9a7e3ed61bf3726c52c6ce164c5b3b89b18354a',
  sha256: '45751d9a0e30777af6a0db484eefab7792c01035a0b1d83e7f460aaf602063b8',
};

function selectBaseline(args) {
  if (!args.length) return latest;
  const modes = new Map([['--clean', null], ['--evidence', evidence], ['--scoped', scoped], ['--discussion', discussion], ['--previous', previous], ['--legacy', legacy]]);
  assert(args.length === 1 && modes.has(args[0]), '仅支持无参数或单独指定 ' + [...modes.keys()].join('、') + ' 之一');
  return modes.get(args[0]);
}

function readRelease(base) {
  const bytes = execFileSync('git', ['show', base.commit + ':omniblock.user.js'], {
    cwd: __dirname, maxBuffer: 4 * 1024 * 1024,
    env: { ...process.env, GIT_NO_LAZY_FETCH: '1', GIT_NO_REPLACE_OBJECTS: '1' },
  });
  assert.equal(createHash('sha256').update(bytes).digest('hex'), base.sha256);
  const script = bytes.toString('utf8');
  assert.equal(script.match(/@version\s+([\d.]+)/)[1], base.version);
  return script;
}

module.exports = { targetVersion, latest, clause, evidence, scoped, discussion, previous, legacy, selectBaseline, readRelease };
