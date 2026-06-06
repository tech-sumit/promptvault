// Generates the PromptVault icon set: a clipboard/notes mark (the "prompt
// library") on a rounded accent square. Pure Node (zlib only) — renders RGBA
// with 4x supersampling for anti-aliased edges, encodes 8-bit RGBA PNGs so the
// rounded corners are transparent.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const ACCENT = [24, 95, 165];      // #185fa5
const ACCENT_DARK = [13, 64, 115]; // clip
const CARD = [248, 250, 252];      // near-white card

// Signed distance to a rounded rect (center cx,cy; half extents hw,hh; corner r).
function rrSDF(x, y, cx, cy, hw, hh, r) {
  const qx = Math.abs(x - cx) - (hw - r);
  const qy = Math.abs(y - cy) - (hh - r);
  const ax = Math.max(qx, 0);
  const ay = Math.max(qy, 0);
  return Math.hypot(ax, ay) + Math.min(Math.max(qx, qy), 0) - r;
}

// Topmost opaque layer color at normalized point (x,y) in [0,1], or transparent.
function sample(x, y) {
  let col = null;
  if (rrSDF(x, y, 0.5, 0.5, 0.5, 0.5, 0.22) <= 0) col = ACCENT;        // rounded bg square
  if (rrSDF(x, y, 0.5, 0.52, 0.28, 0.30, 0.06) <= 0) col = CARD;       // clipboard card
  if (rrSDF(x, y, 0.5, 0.40, 0.17, 0.028, 0.028) <= 0) col = ACCENT;   // text line 1
  if (rrSDF(x, y, 0.5, 0.52, 0.17, 0.028, 0.028) <= 0) col = ACCENT;   // text line 2
  if (rrSDF(x, y, 0.43, 0.64, 0.10, 0.028, 0.028) <= 0) col = ACCENT;  // text line 3 (short)
  if (rrSDF(x, y, 0.5, 0.205, 0.11, 0.05, 0.035) <= 0) col = ACCENT_DARK; // clip
  return col ? [col[0], col[1], col[2], 255] : [0, 0, 0, 0];
}

function renderRGBA(size) {
  const SS = 4;
  const n = SS * SS;
  const out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, sumA = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const nx = (px + (sx + 0.5) / SS) / size;
          const ny = (py + (sy + 0.5) / SS) / size;
          const c = sample(nx, ny);
          const af = c[3] / 255;
          r += c[0] * af; g += c[1] * af; b += c[2] * af; sumA += c[3];
        }
      }
      const i = (py * size + px) * 4;
      if (sumA > 0) {
        const wa = sumA / 255; // sum of alpha fractions
        out[i] = Math.round(r / wa);
        out[i + 1] = Math.round(g / wa);
        out[i + 2] = Math.round(b / wa);
      }
      out[i + 3] = Math.round(sumA / n);
    }
  }
  return out;
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (~c) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function pngRGBA(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8-bit, RGBA
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0; // filter: none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride);
  }
  const idat = deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

mkdirSync('icons', { recursive: true });
for (const s of [16, 48, 128]) writeFileSync(`icons/icon${s}.png`, pngRGBA(s, renderRGBA(s)));
console.log('icons written: 16, 48, 128 (clipboard mark)');
