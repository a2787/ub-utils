'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { names, pack } = require('./kit_zip.cjs');

// 人工合成，包含标准 CRC-32 校验向量和二进制字节。
const expected = [
  'index.html', 'blind.html', 'context.html', 'danmaku.html', 'studio.html',
  'reading.html', 'pragmatics.html', 'timeline.html', 'echo.html', 'LICENSE', 'SHA256SUMS',
];
function fixture() {
  return new Map(expected.map((name, i) => [name, i ? Buffer.alloc(i, 255 - i) : Buffer.from('123456789')]));
}

test('fixed names and reproducible bytes regardless of insertion order', () => {
  assert.deepEqual(names, expected);
  assert.ok(Object.isFrozen(names));
  const entries = fixture();
  const zip = pack(entries);
  assert.ok(Buffer.isBuffer(zip));
  assert.deepEqual(zip, pack(new Map([...entries].reverse())));
  entries.get(names[0]).fill(0);
  assert.deepEqual(zip, pack(fixture()));
  assert.notDeepEqual(zip, pack(entries));
});

test('ZIP32 records, STORE bytes, offsets and checksums', () => {
  const entries = fixture();
  const zip = pack(entries);
  const u16 = offset => zip.readUInt16LE(offset);
  const u32 = offset => zip.readUInt32LE(offset);
  const end = zip.length - 22;
  assert.equal(u32(end), 0x06054b50);
  assert.equal(u32(end + 4), 0);
  assert.equal(u16(end + 8), names.length);
  assert.equal(u16(end + 10), names.length);
  assert.equal(u16(end + 20), 0);
  const directory = u32(end + 16);
  assert.equal(u32(end + 12), end - directory);
  let local = 0;
  let central = directory;
  for (const [name, data] of entries) {
    let crc = -1;
    for (const byte of data) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    if (name === 'index.html') assert.equal(~crc >>> 0, 0xcbf43926);
    assert.equal(u32(local), 0x04034b50);
    assert.equal(u32(central), 0x02014b50);
    assert.equal(u16(central + 4), 20);
    assert.equal(u32(central + 42), local);
    assert.ok(zip.subarray(central + 32, central + 42).every(b => b === 0));
    for (const p of [local + 4, central + 6]) {
      assert.equal(u16(p), 20);
      assert.equal(u32(p + 2), 0);
      assert.equal(u32(p + 6), 0x00210000);
      assert.equal(u32(p + 10), ~crc >>> 0);
      assert.equal(u32(p + 14), data.length);
      assert.equal(u32(p + 18), data.length);
      assert.equal(u32(p + 22), name.length);
    }
    const start = local + 30 + name.length;
    assert.deepEqual(zip.subarray(local + 30, start), Buffer.from(name));
    assert.deepEqual(zip.subarray(central + 46, central + 46 + name.length), Buffer.from(name));
    assert.deepEqual(zip.subarray(start, start + data.length), data);
    local = start + data.length;
    central += 46 + name.length;
  }
  assert.equal(local, directory);
  assert.equal(central, end);
});

test('rejects missing, extra, duplicate, path and non-string names', () => {
  const rows = [...fixture()];
  const data = Buffer.from('x');
  assert.throws(() => pack(fixture().set('extra', data)), TypeError);
  assert.throws(() => pack(new Map(rows.slice(1))), TypeError);
  for (const key of ['blind.html', '../index.html', 'a\\index.html', '/index.html', 'INDEX.HTML', 1]) {
    assert.throws(() => pack(new Map([...rows.slice(1), [key, data]])), TypeError);
  }
});

test('requires Map and nonempty Buffers', () => {
  for (const bad of [null, {}, [...fixture()], new Set()]) assert.throws(() => pack(bad), TypeError);
  for (const bad of [null, '', 'abc', Buffer.alloc(0), new Uint8Array(1), { length: 1 }]) {
    assert.throws(() => pack(fixture().set('LICENSE', bad)), TypeError);
  }
});

test('rejects one byte over either limit', () => {
  const max = 8 * 1024 * 1024;
  const bytes = Buffer.alloc(max + 1);
  assert.throws(() => pack(fixture().set(names[0], bytes)), RangeError);
  const entries = new Map(names.map(name => [name, bytes.subarray(0, 1)]));
  entries.set(names[0], bytes.subarray(0, max)).set(names[1], bytes.subarray(0, max));
  entries.set(names[2], bytes.subarray(0, max - (names.length - 4)));
  assert.throws(() => pack(entries), RangeError);
});
