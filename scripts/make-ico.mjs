// Pack a PNG into a multi-size Windows .ico (256/128/64/48/32/16) using pure JS.
// ICO format: ICONDIR(6) + ICONDIRENTRY(16)*n + [PNG data per entry].
// Windows supports PNG-compressed entries for 256px; smaller ones are also fine as PNG on Vista+.
import fs from 'node:fs';
import path from 'node:path';
import { PNG } from 'pngjs';

const src = path.resolve('build/icon.png');
const out = path.resolve('build/icon.ico');
const png = PNG.sync.read(fs.readFileSync(src));
const { width: W, height: H, data } = png;

const SIZES = [256, 128, 64, 48, 32, 16];

// simple box-downscale
function resize(w, h) {
  const out = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.floor((x * W) / w), sy = Math.floor((y * H) / h);
      const si = (sy * W + sx) * 4, di = (y * w + x) * 4;
      out[di] = data[si]; out[di + 1] = data[si + 1]; out[di + 2] = data[si + 2]; out[di + 3] = data[si + 3];
    }
  }
  return { w, h, data: out };
}

// minimal PNG encoder: RGBA -> PNG (zlib via node zlib)
import zlib from 'node:zlib';
function encodePng(w, h, rgba) {
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 4 + 1)] = 0;
    rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const t = Buffer.from(type, 'ascii');
    const body = Buffer.concat([t, data]);
    const crcTable = [];
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
    let crc = 0xffffffff;
    for (const b of body) crc = crcTable[(crc ^ b) & 0xff] ^ (crc >>> 8);
    crc = (crc ^ 0xffffffff) >>> 0;
    const crcB = Buffer.alloc(4); crcB.writeUInt32BE(crc);
    return Buffer.concat([len, body, crcB]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const entries = SIZES.map((s) => {
  const img = resize(s, s);
  return { size: s, png: encodePng(img.w, img.h, img.data) };
});

const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(entries.length, 4);
const dir = Buffer.alloc(16 * entries.length);
let offset = 6 + 16 * entries.length;
entries.forEach((e, i) => {
  const o = i * 16;
  dir[o] = e.size === 256 ? 0 : e.size;
  dir[o + 1] = e.size === 256 ? 0 : e.size;
  dir[o + 2] = 0; dir[o + 3] = 0;
  dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
  dir.writeUInt32LE(e.png.length, o + 8);
  dir.writeUInt32LE(offset, o + 12);
  offset += e.png.length;
});
fs.writeFileSync(out, Buffer.concat([header, dir, ...entries.map((e) => e.png)]));
console.log('icon.ico written,', fs.statSync(out).size, 'bytes');
