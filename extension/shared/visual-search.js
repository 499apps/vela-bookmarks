// Pure pixel-buffer visual fingerprinting and similarity engine.
// Works identically in browser Canvas ImageData and Node tests.

function sampleAreaGray(imageData, x0, y0, x1, y1) {
  const { data, width, height } = imageData;
  const sx0 = Math.max(0, Math.floor(x0));
  const sy0 = Math.max(0, Math.floor(y0));
  const sx1 = Math.min(width, Math.max(sx0 + 1, Math.ceil(x1)));
  const sy1 = Math.min(height, Math.max(sy0 + 1, Math.ceil(y1)));

  let sum = 0;
  let count = 0;
  for (let y = sy0; y < sy1; y += 1) {
    for (let x = sx0; x < sx1; x += 1) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3] / 255;
      // Composite transparent pixels over neutral white for consistent hashing
      const r = data[idx] * a + 255 * (1 - a);
      const g = data[idx + 1] * a + 255 * (1 - a);
      const b = data[idx + 2] * a + 255 * (1 - a);
      sum += 0.299 * r + 0.587 * g + 0.114 * b;
      count += 1;
    }
  }
  return count > 0 ? sum / count : 255;
}

export function computeDHash(imageData) {
  const { width, height } = imageData;
  const cols = 9;
  const rows = 8;
  const cellW = width / cols;
  const cellH = height / rows;

  const grid = new Array(rows * cols);
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      grid[r * cols + c] = sampleAreaGray(
        imageData,
        c * cellW,
        r * cellH,
        (c + 1) * cellW,
        (r + 1) * cellH
      );
    }
  }

  let bits = 0n;
  for (let r = 0; r < rows; r += 1) {
    for (let c = 0; c < cols - 1; c += 1) {
      bits <<= 1n;
      // Small epsilon prevents floating-point noise on flat solid-color regions.
      if (grid[r * cols + c] > grid[r * cols + c + 1] + 0.01) {
        bits |= 1n;
      }
    }
  }
  return bits.toString(16).padStart(16, '0');
}

export function hammingDistanceHex(hexA, hexB) {
  if (!hexA || !hexB || hexA.length !== 16 || hexB.length !== 16) return 64;
  let xor = BigInt(`0x${hexA}`) ^ BigInt(`0x${hexB}`);
  let dist = 0;
  while (xor > 0n) {
    dist += Number(xor & 1n);
    xor >>= 1n;
  }
  return dist;
}

export function rgbToHsv(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;

  let h = 0;
  if (delta !== 0) {
    if (max === rn) {
      h = ((gn - bn) / delta) % 6;
    } else if (max === gn) {
      h = (bn - rn) / delta + 2;
    } else {
      h = (rn - gn) / delta + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : delta / max;
  const v = max;
  return { h, s, v };
}

export function classifyColorName(r, g, b) {
  const { h, s, v } = rgbToHsv(r, g, b);
  if (v < 0.22) return 'dark';
  if (s < 0.16) {
    if (v > 0.82) return 'light';
    return 'neutral';
  }
  if (h < 18 || h >= 340) return 'red';
  if (h < 45) return 'orange';
  if (h < 72) return 'yellow';
  if (h < 155) return 'green';
  if (h < 195) return 'teal';
  if (h < 258) return 'blue';
  if (h < 305) return 'purple';
  return 'pink';
}

function rgbToHex(r, g, b) {
  return `#${[r, g, b].map((c) => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('')}`;
}

export function computeColorHistogram(imageData) {
  const { data, width, height } = imageData;
  const totalPixels = width * height;
  // Subsample large images so processing stays instantaneous.
  const step = Math.max(1, Math.floor(Math.sqrt(totalPixels / 2500)));

  // 12 hue bins + 4 luminance bins = 16 normalized bins
  const bins = new Array(16).fill(0);
  const nameCounts = new Map();
  const swatchBuckets = new Map();
  let sampled = 0;
  let lumSum = 0;

  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const idx = (y * width + x) * 4;
      const a = data[idx + 3];
      if (a < 32) continue;

      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const { h, s, v } = rgbToHsv(r, g, b);

      lumSum += (0.299 * r + 0.587 * g + 0.114 * b) / 255;
      sampled += 1;

      if (s < 0.18) {
        const lBin = Math.min(3, Math.floor(v * 4));
        bins[12 + lBin] += 1;
      } else {
        const hBin = Math.min(11, Math.floor(h / 30));
        bins[hBin] += 1;
      }

      const colorName = classifyColorName(r, g, b);
      nameCounts.set(colorName, (nameCounts.get(colorName) || 0) + 1);

      // Quantize to 32-step RGB buckets for dominant hex swatches
      const qr = Math.round(r / 32) * 32;
      const qg = Math.round(g / 32) * 32;
      const qb = Math.round(b / 32) * 32;
      const qKey = `${qr},${qg},${qb}`;
      const existing = swatchBuckets.get(qKey) || { count: 0, rSum: 0, gSum: 0, bSum: 0 };
      existing.count += 1;
      existing.rSum += r;
      existing.gSum += g;
      existing.bSum += b;
      swatchBuckets.set(qKey, existing);
    }
  }

  if (sampled === 0) {
    return {
      histogram: new Array(16).fill(0),
      swatches: ['#e5e7eb'],
      colors: ['light'],
      brightness: 1
    };
  }

  const histogram = bins.map((c) => Number((c / sampled).toFixed(4)));
  const brightness = Number((lumSum / sampled).toFixed(3));

  const colors = [...nameCounts.entries()]
    .filter(([, count]) => count / sampled >= 0.08)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name]) => name);

  if (colors.length === 0) {
    const top = [...nameCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (top) colors.push(top[0]);
  }

  const swatches = [...swatchBuckets.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3)
    .map((b) => rgbToHex(b.rSum / b.count, b.gSum / b.count, b.bSum / b.count));

  return { histogram, swatches, colors, brightness };
}

export function computeVisualFingerprint(imageData) {
  const dhash = computeDHash(imageData);
  const { histogram, swatches, colors, brightness } = computeColorHistogram(imageData);
  const aspect = imageData.height > 0 ? Number((imageData.width / imageData.height).toFixed(3)) : 1;
  return { dhash, histogram, swatches, colors, brightness, aspect };
}

export function histogramIntersection(histA, histB) {
  if (!Array.isArray(histA) || !Array.isArray(histB) || histA.length !== histB.length) return 0;
  let score = 0;
  for (let i = 0; i < histA.length; i += 1) {
    score += Math.min(histA[i], histB[i]);
  }
  return Math.max(0, Math.min(1, score));
}

export function visualSimilarity(fpA, fpB) {
  if (!fpA || !fpB) return 0;
  const dist = hammingDistanceHex(fpA.dhash, fpB.dhash);
  const hashSim = 1 - dist / 64;
  const histSim = histogramIntersection(fpA.histogram, fpB.histogram);

  let colorBonus = 0;
  if (Array.isArray(fpA.colors) && Array.isArray(fpB.colors) && fpA.colors.length && fpB.colors.length) {
    const setB = new Set(fpB.colors);
    const shared = fpA.colors.filter((c) => setB.has(c)).length;
    colorBonus = shared / Math.max(fpA.colors.length, fpB.colors.length);
  }

  const combined = hashSim * 0.45 + histSim * 0.45 + colorBonus * 0.1;
  return Math.round(Math.max(0, Math.min(100, combined * 100)));
}
