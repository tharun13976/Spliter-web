// Writes placeholder PNG icons (indigo square with a white "S") with no dependencies. Replace with real artwork before release.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => {
  const t = Buffer.from(type), len = Buffer.alloc(4), sum = Buffer.alloc(4);
  len.writeUInt32BE(data.length); sum.writeUInt32BE(crc(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, sum]);
};

// 5x7 glyph for "S"
const S = ['01110', '10001', '10000', '01110', '00001', '10001', '01110'];

function png(size, maskable) {
  const bg = [79, 70, 229], fg = [255, 255, 255];
  const glyphH = Math.round(size * (maskable ? 0.36 : 0.5)), cell = Math.max(1, Math.floor(glyphH / 7));
  const gw = cell * 5, gh = cell * 7, x0 = Math.floor((size - gw) / 2), y0 = Math.floor((size - gh) / 2);
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const gx = Math.floor((x - x0) / cell), gy = Math.floor((y - y0) / cell);
      const on = x >= x0 && y >= y0 && gx < 5 && gy < 7 && S[gy][gx] === '1';
      const p = y * (size * 4 + 1) + 1 + x * 4, c = on ? fg : bg;
      raw[p] = c[0]; raw[p + 1] = c[1]; raw[p + 2] = c[2]; raw[p + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

const out = new URL('../public/icons/', import.meta.url);
mkdirSync(out, { recursive: true });
for (const [name, size, maskable] of [['180.png', 180, false], ['192.png', 192, false], ['512.png', 512, false], ['maskable-512.png', 512, true]]) {
  writeFileSync(new URL(name, out), png(size, maskable));
}
console.log('icons written');
