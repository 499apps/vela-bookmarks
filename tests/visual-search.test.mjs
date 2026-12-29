import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyColorName,
  computeDHash,
  computeVisualFingerprint,
  hammingDistanceHex,
  visualSimilarity
} from '../extension/shared/visual-search.js';

function makeImage(width, height, pixelFn) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const [r, g, b, a = 255] = pixelFn(x, y, width, height);
      const idx = (y * width + x) * 4;
      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = a;
    }
  }
  return { data, width, height };
}

test('classifyColorName identifies core color families accurately', () => {
  assert.equal(classifyColorName(230, 30, 30), 'red');
  assert.equal(classifyColorName(30, 100, 235), 'blue');
  assert.equal(classifyColorName(20, 180, 170), 'teal');
  assert.equal(classifyColorName(35, 190, 60), 'green');
  assert.equal(classifyColorName(15, 15, 20), 'dark');
  assert.equal(classifyColorName(245, 245, 248), 'light');
});

test('computeDHash and hammingDistanceHex produce stable 16-char hashes', () => {
  const imgA = makeImage(64, 64, (x, y) => [x * 4, y * 4, 180]);
  const imgB = makeImage(32, 32, (x, y) => [x * 8, y * 8, 180]); // scaled duplicate
  const hashA = computeDHash(imgA);
  const hashB = computeDHash(imgB);
  assert.equal(hashA.length, 16);
  assert.ok(hammingDistanceHex(hashA, hashB) <= 4);
});

test('visualSimilarity ranks scaled/matching screenshots much higher than distinct images', () => {
  // Blue dashboard layout: dark header, bright left sidebar, blue chart block
  const query = makeImage(80, 60, (x, y, w, h) => {
    if (y < h * 0.2) return [20, 45, 95];
    if (x < w * 0.25) return [30, 100, 210];
    if (x > w * 0.4 && y > h * 0.35 && y < h * 0.75) return [40, 130, 240];
    return [240, 244, 250];
  });

  // Slightly scaled + minor shade variation of the same layout
  const similar = makeImage(120, 90, (x, y, w, h) => {
    if (y < h * 0.2) return [25, 50, 100];
    if (x < w * 0.25) return [35, 105, 215];
    if (x > w * 0.4 && y > h * 0.35 && y < h * 0.75) return [45, 135, 245];
    return [235, 240, 248];
  });

  // Totally different red/orange gradient banner
  const different = makeImage(80, 60, (x, y, w) => {
    if (x < w * 0.5) return [225, 50, 35];
    return [245, 150, 30];
  });

  const fpQ = computeVisualFingerprint(query);
  const fpSim = computeVisualFingerprint(similar);
  const fpDiff = computeVisualFingerprint(different);

  assert.ok(fpQ.colors.includes('blue') || fpQ.colors.includes('light'));
  assert.equal(fpQ.swatches.length, 3);

  const scoreSim = visualSimilarity(fpQ, fpSim);
  const scoreDiff = visualSimilarity(fpQ, fpDiff);
  assert.ok(scoreSim >= 85, `Expected similar score >= 85, got ${scoreSim}`);
  assert.ok(scoreDiff < 55, `Expected different score < 55, got ${scoreDiff}`);
  assert.ok(scoreSim > scoreDiff + 30);
});
