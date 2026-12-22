// Tiny PNG writer: solid rounded square with an arrow glyph. No deps.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const crcTable = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (buf) => { let c = -1; for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };

function png(size) {
  const rows = [];
  const r = size * 0.22;
  for (let y = 0; y < size; y++) {
    const row = [0];
    for (let x = 0; x < size; x++) {
      // rounded square mask
      const cx = Math.min(Math.max(x, r), size - 1 - r), cy = Math.min(Math.max(y, r), size - 1 - r);
      const inside = Math.hypot(x - cx, y - cy) <= r;
      // arrow: shaft + head, pointing right
      const nx = x / size, ny = y / size;
      const shaft = ny > 0.44 && ny < 0.56 && nx > 0.22 && nx < 0.62;
      const head = nx >= 0.55 && nx < 0.80 && Math.abs(ny - 0.5) < (0.80 - nx) * 1.1;
      const glyph = shaft || head;
      // gradient indigo → teal
      const t = (nx + ny) / 2;
      const bg = [Math.round(79 + (20 - 79) * t), Math.round(70 + (184 - 70) * t), Math.round(229 + (166 - 229) * t)];
      if (!inside) row.push(0, 0, 0, 0);
      else if (glyph) row.push(255, 255, 255, 255);
      else row.push(...bg, 255);
    }
    rows.push(Buffer.from(row));
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync(new URL('../public/icon/', import.meta.url), { recursive: true });
for (const s of [16, 32, 48, 96, 128]) writeFileSync(new URL(`../public/icon/${s}.png`, import.meta.url), png(s));
console.log('icons written');
