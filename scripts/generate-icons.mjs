import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const OUT_DIR = path.resolve('extension/icons');

// Build CRC32 table for PNG chunks.
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter type None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0))
  ]);
}

function signedDistRoundedRect(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  const ox = Math.max(dx, 0);
  const oy = Math.max(dy, 0);
  return Math.hypot(ox, oy) + Math.min(Math.max(dx, dy), 0) - r;
}

function blendPixel(buf, size, x, y, r, g, b, a) {
  if (a <= 0) return;
  const idx = (y * size + x) * 4;
  const sa = Math.min(1, Math.max(0, a));
  const da = buf[idx + 3] / 255;
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return;
  buf[idx] = Math.round((r * sa + buf[idx] * da * (1 - sa)) / outA);
  buf[idx + 1] = Math.round((g * sa + buf[idx + 1] * da * (1 - sa)) / outA);
  buf[idx + 2] = Math.round((b * sa + buf[idx + 2] * da * (1 - sa)) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const samples = 4; // 4x4 supersampling for crisp edges
  const inv = 1 / (samples * samples);

  const pad = size * 0.04;
  const radius = size * 0.22;
  const cx = size / 2;
  const cy = size / 2;
  const hw = size / 2 - pad;
  const hh = size / 2 - pad;

  // Bookmark ribbon coordinates (normalized 0..1)
  const bx1 = 0.27;
  const bx2 = 0.73;
  const by1 = 0.18;
  const by2 = 0.84;
  const notchY = 0.67;

  // Subtle index lines inside the ribbon
  const lineH = Math.max(0.032, 0.7 / size);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let bgAlpha = 0;
      let ribAlpha = 0;
      let accentAlpha = 0;

      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const px = x + (sx + 0.5) / samples;
          const py = y + (sy + 0.5) / samples;
          const nx = px / size;
          const ny = py / size;

          if (signedDistRoundedRect(px, py, cx, cy, hw, hh, radius) <= 0) {
            bgAlpha += inv;
          }

          // Bookmark ribbon polygon with V-notch at bottom
          const inX = nx >= bx1 && nx <= bx2;
          const inTop = ny >= by1;
          const t = Math.abs(nx - 0.5) / ((bx2 - bx1) / 2); // 0 center, 1 edges
          const bottomEdge = notchY + t * (by2 - notchY);
          const inRib = inX && inTop && ny <= bottomEdge;

          if (inRib) {
            // Slight rounded top corners
            const topCornerR = 0.06;
            const okTL = !(nx < bx1 + topCornerR && ny < by1 + topCornerR &&
              Math.hypot(nx - (bx1 + topCornerR), ny - (by1 + topCornerR)) > topCornerR);
            const okTR = !(nx > bx2 - topCornerR && ny < by1 + topCornerR &&
              Math.hypot(nx - (bx2 - topCornerR), ny - (by1 + topCornerR)) > topCornerR);
            if (okTL && okTR) {
              ribAlpha += inv;
              // Two clean index bars inside the ribbon (skip at 16px for clarity)
              if (size >= 32) {
                const inBar1 = nx >= 0.35 && nx <= 0.65 && ny >= 0.33 && ny <= 0.33 + lineH;
                const inBar2 = nx >= 0.35 && nx <= 0.56 && ny >= 0.45 && ny <= 0.45 + lineH;
                if (inBar1 || inBar2) {
                  accentAlpha += inv;
                }
              }
            }
          }
        }
      }

      if (bgAlpha > 0) {
        const t = (x / size + y / size) * 0.5;
        // Crisp teal-to-cobalt gradient
        const r = Math.round(13 + t * 18);
        const g = Math.round(138 - t * 44);
        const b = Math.round(168 + t * 52);
        blendPixel(buf, size, x, y, r, g, b, bgAlpha);
      }
      if (ribAlpha > 0) {
        blendPixel(buf, size, x, y, 250, 252, 255, ribAlpha);
      }
      if (accentAlpha > 0) {
        blendPixel(buf, size, x, y, 16, 118, 178, accentAlpha);
      }
    }
  }

  return encodePng(size, size, buf);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const size of [16, 48, 128]) {
  const png = renderIcon(size);
  const filePath = path.join(OUT_DIR, `icon-${size}.png`);
  fs.writeFileSync(filePath, png);
  console.log(`Generated ${filePath} (${size}x${size}, ${png.length} bytes)`);
}
