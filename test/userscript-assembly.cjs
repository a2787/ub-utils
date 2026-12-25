'use strict';

// OB-MAINT-007. Parse only. Never evaluate the userscript.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { Script } = require('node:vm');
const { createHash } = require('node:crypto');

const names = ['prefix', 'AIContext', 'suffix'];
const start = /^[ \t]*const AIContext = \(\(\) => \{[ \t]*$/gm;
const after = /^[ \t]*function normalizeAIRule\(raw\) \{[ \t]*$/gm;
const lf = text => text.replace(/\r\n/g, '\n');
const digest = data => createHash('sha256').update(data).digest('hex');

function unique(text, pattern, label) {
  const hits = [...text.matchAll(pattern)];
  assert.equal(hits.length, 1, 'missing or duplicate ' + label);
  return hits[0];
}

function metadata(text) {
  const open = unique(text, /^\uFEFF?\/\/ ==UserScript==$/gm, 'header');
  const close = unique(text, /^\/\/ ==\/UserScript==$/gm, 'header end');
  assert(open.index === 0 && close.index > 0, 'metadata position');
  const header = text.slice(0, close.index + close[0].length);
  unique(header, /^\/\/[ \t]+@version[ \t]+\S+[ \t]*$/gm, 'version');
  return header;
}

function split(source) {
  const text = source.toString('utf8');
  assert(Buffer.from(text).equals(source), 'invalid UTF-8');
  const a = unique(text, start, 'AIContext').index;
  const b = unique(text, after, 'normalizeAIRule').index;
  assert(metadata(text).length < a && a < b, 'marker order');
  const context = text.slice(a, b);
  assert(/\}\)\(\);\s*$/.test(context), 'incomplete AIContext');
  new Script(context);
  return [text.slice(0, a), context, text.slice(b)].map(part => Buffer.from(part));
}

function verify(source, parts) {
  assert.equal(parts.length, names.length, 'part count');
  const [prefix, context, suffix] = parts.map(part => part.toString('utf8'));
  assert(context.search(start) === 0 && suffix.search(after) === 0, 'part order');
  const original = source.toString('utf8');
  assert(metadata(prefix) === metadata(original), 'metadata changed');
  const output = Buffer.concat(parts);
  const text = output.toString('utf8');
  new Script(text);
  assert(lf(text) === lf(original), 'LF mismatch');
  assert(output.equals(source), 'byte mismatch');
  return output;
}

function regress(source, parts) {
  const [p, c, s] = parts;
  const append = (part, extra) => Buffer.concat([part, Buffer.from(extra)]);
  assert.throws(() => verify(source, [p, s, c]), /part order/);
  assert.throws(() => verify(source, [p, s]), /part count/);
  assert.throws(() => split(append(source, '\n' + c)), /duplicate AIContext/);
  assert.throws(() => split(Buffer.concat([p, s])), /missing or duplicate AIContext/);
  const changed = Buffer.from(p.toString().replace(/(@version[ \t]+)\S+/, '$1changed'));
  assert.throws(() => verify(source, [changed, c, s]), /metadata changed/);
  assert.throws(() => verify(source, [p, append(c, '\nconst = ;\n'), s]), SyntaxError);
  assert.throws(() => verify(source, [p, append(c, ' '), s]), /LF mismatch/);
  assert.throws(() => verify(source, [p, c, append(s, '\n')]), /LF mismatch/);
  const swapped = Buffer.from(c.toString().replace(/\r?\n/, e => e === '\n' ? '\r\n' : '\n'));
  assert.throws(() => verify(source, [p, swapped, s]), /byte mismatch/);

  for (const eol of ['\n', '\r\n']) {
    const body = lf(source.toString()).replace(/\n+$/, '').replace(/\n/g, eol);
    for (const tail of ['', eol]) {
      const sample = Buffer.from(body + tail);
      verify(sample, split(sample));
    }
  }
}

function isolated(root, source, parts) {
  let parent = root;
  for (const segment of ['out', 'context-work', 'assembly']) {
    parent = path.join(parent, segment);
    if (!fs.existsSync(parent)) fs.mkdirSync(parent);
    assert(fs.lstatSync(parent).isDirectory(), 'unsafe output directory');
  }
  const dir = fs.mkdtempSync(path.join(parent, 'run-'));
  function roundTrip(name, bytes) {
    const file = path.join(dir, name);
    fs.writeFileSync(file, bytes, { flag: 'wx' });
    return fs.readFileSync(file);
  }
  const disk = names.map((name, i) => roundTrip(name + '.part', parts[i]));
  const rebuilt = verify(source, disk);
  assert(roundTrip('omniblock.user.js', rebuilt).equals(source), 'disk mismatch');
  return path.relative(root, dir);
}

function main(args) {
  const roots = args.filter(arg => arg !== '--isolated');
  assert(roots.length <= 1 && !roots[0]?.startsWith('-') && args.length - roots.length <= 1,
    'usage: node userscript-assembly.cjs [project-root] [--isolated]');
  const root = fs.realpathSync(roots[0] || process.cwd());
  const file = path.join(root, 'omniblock.user.js');
  const source = fs.readFileSync(file);
  const parts = split(source);
  const output = verify(source, parts);
  regress(source, parts);
  const directory = args.includes('--isolated') ? isolated(root, source, parts) : null;
  assert(fs.readFileSync(file).equals(source), 'source changed during check');
  console.log(JSON.stringify({ evidence: 'structure regression', directory,
    bytes: output.length, sha256: digest(output), lfSha256: digest(lf(output.toString())) }));
}

main(process.argv.slice(2));
