// Small zip writer/reader for backups (files are stored uncompressed).
const CRC = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc32 = (b) => { let c = -1; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
function makeZip(entries) { // [{name, data:Uint8Array}]
  const enc = new TextEncoder(), parts = [], dir = [];
  let offset = 0;
  const head = (size, fields) => { const v = new DataView(new ArrayBuffer(size)); for (const [at, value, bytes] of fields) v[bytes === 4 ? 'setUint32' : 'setUint16'](at, value, true); return new Uint8Array(v.buffer); };
  for (const { name, data } of entries) {
    const n = enc.encode(name), crc = crc32(data);
    const local = head(30, [[0, 0x04034b50, 4], [4, 20, 2], [6, 0x800, 2], [14, crc, 4], [18, data.length, 4], [22, data.length, 4], [26, n.length, 2]]);
    parts.push(local, n, data);
    dir.push(head(46, [[0, 0x02014b50, 4], [4, 20, 2], [6, 20, 2], [8, 0x800, 2], [16, crc, 4], [20, data.length, 4], [24, data.length, 4], [28, n.length, 2], [42, offset, 4]]), n);
    offset += 30 + n.length + data.length;
  }
  const dirSize = dir.reduce((a, b) => a + b.length, 0);
  const end = head(22, [[0, 0x06054b50, 4], [8, entries.length, 2], [10, entries.length, 2], [12, dirSize, 4], [16, offset, 4]]);
  return new Blob([...parts, ...dir, end], { type: 'application/zip' });
}
async function readZip(buffer) {
  const view = new DataView(buffer), bytes = new Uint8Array(buffer), out = [];
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This is not a backup file');
  let p = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true);
    const len = view.getUint16(p + 28, true), local = view.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + len));
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    let data = bytes.slice(start, start + size);
    if (method === 8) data = new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
    if (!name.endsWith('/')) out.push({ name, data });
    p += 46 + len + view.getUint16(p + 30, true) + view.getUint16(p + 32, true);
  }
  return out;
}
// Every stored file path mentioned by the chats or settings.
const pathsIn = (value, found = new Set(), key = '') => {
  if (typeof value === 'string') { if (key !== 'text') found.add(value); }
  else if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) pathsIn(v, found, k);
  return found;
};
