import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canonicalUrlHash,
  extractDomain,
  hashString,
  normalizeUrl,
  suggestAlias
} from '../extension/shared/url-utils.js';

test('extractDomain strips www and lowercases host', () => {
  assert.equal(extractDomain('https://WWW.DatadogHQ.com/dashboard/123'), 'datadoghq.com');
  assert.equal(extractDomain('http://dev.azure.com/org/proj'), 'dev.azure.com');
  assert.equal(extractDomain('chrome://bookmarks'), 'chrome');
  assert.equal(extractDomain('not-a-url'), '');
});

test('normalizeUrl strips tracking params, sorts query params, and trims trailing slash', () => {
  const a = normalizeUrl('https://www.Example.com:443/docs/?utm_source=x&b=2&a=1&fbclid=abc');
  const b = normalizeUrl('https://example.com/docs?a=1&b=2');
  assert.equal(a, b);
  assert.equal(a, 'https://example.com/docs?a=1&b=2');
});

test('canonicalUrlHash produces identical 16-char hex hashes for duplicate URLs with tracking params', () => {
  const h1 = canonicalUrlHash('https://example.com/article/?utm_campaign=fall&id=9');
  const h2 = canonicalUrlHash('https://www.example.com/article?id=9&gclid=xyz');
  const h3 = canonicalUrlHash('https://example.com/article?id=10');
  assert.equal(h1.length, 16);
  assert.equal(h1, h2);
  assert.notEqual(h1, h3);
});

test('hashString is deterministic', () => {
  assert.equal(hashString('vela-bookmarks'), hashString('vela-bookmarks'));
  assert.notEqual(hashString('a'), hashString('b'));
});

test('suggestAlias creates clean lowercase hyphenated shortcuts up to 24 chars', () => {
  const alias1 = suggestAlias('P1 P2 - 2026 Defects dashboard - Overview', 'https://dev.azure.com/org');
  assert.equal(alias1, 'p1-p2-2026');
  const alias2 = suggestAlias('Product Backlog Item 1043939 Please enable AWS bedrock', 'https://dev.azure.com/org');
  assert.ok(alias2.length <= 24);
  assert.match(alias2, /^[a-z0-9-]+$/);
});
