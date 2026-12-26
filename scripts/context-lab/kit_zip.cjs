'use strict';

const names = Object.freeze([
  'index.html', 'blind.html', 'context.html', 'danmaku.html', 'studio.html',
  'reading.html', 'pragmatics.html', 'timeline.html', 'echo.html', 'LICENSE', 'SHA256SUMS',
]);
const MiB = 1024 * 1024;
const table = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n >>> 1) ^ ((n & 1) ? 0xedb88320 : 0);
  return n;
});

function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 255];
  return ~crc >>> 0;
}

function pack(entries) {
  if (!(entries instanceof Map) || entries.size !== names.length) {
    throw new TypeError('Expected a Map of ' + names.length + ' files');
  }
  let total = 0;
  const files = names.map(name => {
    const data = Map.prototype.get.call(entries, name);
    if (!Buffer.isBuffer(data) || !data.length) throw new TypeError('Expected nonempty Buffer for ' + name);
    total += data.length;
    if (data.length > 8 * MiB || total > 24 * MiB) throw new RangeError('Kit size limit exceeded');
    return data;
  });

  const nameBytes = names.reduce((sum, name) => sum + name.length, 0);
  const directory = total + 30 * names.length + nameBytes;
  const end = directory + 46 * names.length + nameBytes;
  const zip = Buffer.alloc(end + 22);
  let local = 0;
  let central = directory;
  for (const [i, name] of names.entries()) {
    const data = files[i];
    const start = local + 30 + name.length;
    zip.writeUInt32LE(0x04034b50, local);
    zip.write(name, local + 30, 'ascii');
    zip.set(data, start);

    // STORE, midnight 1980-01-01. Flags, method, time and optional lengths stay zero.
    zip.writeUInt16LE(20, local + 4);
    zip.writeUInt16LE(0x21, local + 12);
    zip.writeUInt32LE(crc32(zip.subarray(start, start + data.length)), local + 14);
    zip.writeUInt32LE(data.length, local + 18);
    zip.writeUInt32LE(data.length, local + 22);
    zip.writeUInt16LE(name.length, local + 26);

    zip.writeUInt32LE(0x02014b50, central);
    zip.writeUInt16LE(20, central + 4); // DOS, ZIP 2.0
    zip.copy(zip, central + 6, local + 4, local + 30);
    zip.writeUInt32LE(local, central + 42);
    zip.write(name, central + 46, 'ascii');
    local = start + data.length;
    central += 46 + name.length;
  }

  zip.writeUInt32LE(0x06054b50, end);
  zip.writeUInt16LE(names.length, end + 8);
  zip.writeUInt16LE(names.length, end + 10);
  zip.writeUInt32LE(end - directory, end + 12);
  zip.writeUInt32LE(directory, end + 16);
  return zip;
}

module.exports = { names, pack };
