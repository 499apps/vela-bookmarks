import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSearchQuery, searchBookmarks } from '../extension/shared/search-engine.js';
import { computeVisualFingerprint } from '../extension/shared/visual-search.js';

function solidFp(r, g, b) {
  const data = new Uint8ClampedArray(16 * 16 * 4);
  for (let i = 0; i < 16 * 16; i += 1) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = 255;
  }
  return computeVisualFingerprint({ data, width: 16, height: 16 });
}

const sampleItems = [
  {
    id: '1',
    title: 'P1 P2 Defects Dashboard',
    url: 'https://dev.azure.com/org/defects',
    domain: 'dev.azure.com',
    alias: 'p1',
    space: 'work',
    kind: 'dashboard',
    topics: ['Agile & Tickets'],
    tags: ['defects', 'p1'],
    status: 'active',
    note: 'Weekly defect triage',
    visitCount: 25,
    lastVisitedAt: Date.now() - 3600_000,
    dateAdded: Date.now() - 86400_000 * 30,
    hasThumbnail: true,
    visualFingerprint: solidFp(30, 100, 230),
    isDuplicate: false,
    crypticTitle: false,
    hubIds: ['hub_p1']
  },
  {
    id: '2',
    title: 'Datadog Production Alerts',
    url: 'https://app.datadoghq.com/monitors',
    domain: 'app.datadoghq.com',
    alias: 'dd-alerts',
    space: 'work',
    kind: 'dashboard',
    topics: ['Observability'],
    tags: ['datadog'],
    status: 'review_due',
    note: 'On-call alert queue',
    visitCount: 5,
    dateAdded: Date.now() - 86400_000 * 100,
    hasThumbnail: true,
    visualFingerprint: solidFp(120, 50, 200),
    isDuplicate: true,
    crypticTitle: false,
    hubIds: ['hub_p1']
  },
  {
    id: '3',
    title: 'Cricut Blade Guide',
    url: 'https://help.cricut.com/blade',
    domain: 'help.cricut.com',
    alias: 'cricut',
    space: 'family',
    kind: 'reference',
    topics: ['Crafts & DIY'],
    tags: ['cricut'],
    status: 'active',
    note: 'Vinyl pressure settings',
    visitCount: 2,
    dateAdded: Date.now() - 86400_000 * 10,
    hasThumbnail: false,
    faviconFingerprint: solidFp(20, 180, 90),
    isDuplicate: false,
    crypticTitle: false,
    hubIds: []
  }
];

test('parseSearchQuery parses structured operators and free text', () => {
  const parsed = parseSearchQuery('domain:datadoghq.com topic:obs space:work color:purple #alert has:image is:dup latency');
  assert.deepEqual(parsed.domains, ['datadoghq.com']);
  assert.deepEqual(parsed.topics, ['obs']);
  assert.deepEqual(parsed.spaces, ['work']);
  assert.deepEqual(parsed.colors, ['purple']);
  assert.deepEqual(parsed.tags, ['alert']);
  assert.deepEqual(parsed.has, ['image']);
  assert.deepEqual(parsed.is, ['dup']);
  assert.deepEqual(parsed.textTerms, ['latency']);
});

test('searchBookmarks prioritizes exact alias matches and filters by domain/topic/color', () => {
  const exact = searchBookmarks(sampleItems, { query: 'p1' });
  assert.equal(exact.results[0].id, '1');

  const byDomain = searchBookmarks(sampleItems, { query: 'domain:cricut.com' });
  assert.equal(byDomain.results.length, 1);
  assert.equal(byDomain.results[0].id, '3');

  const byColor = searchBookmarks(sampleItems, { query: 'color:blue' });
  assert.equal(byColor.results.length, 1);
  assert.equal(byColor.results[0].id, '1');

  const byDup = searchBookmarks(sampleItems, { query: 'is:dup' });
  assert.equal(byDup.results.length, 1);
  assert.equal(byDup.results[0].id, '2');
});

test('searchBookmarks ranks by visual similarity when visualQueryFp is provided', () => {
  const purpleQuery = solidFp(125, 55, 205);
  const res = searchBookmarks(sampleItems, {
    visualQueryFp: purpleQuery,
    visualThreshold: 30
  });
  assert.ok(res.results.length >= 1);
  assert.equal(res.results[0].id, '2');
  assert.ok(res.results[0].visualScore >= 90);
});

test('searchBookmarks computes accurate facet counts', () => {
  const { facets } = searchBookmarks(sampleItems, {});
  assert.equal(facets.duplicatesCount, 1);
  assert.equal(facets.withImageCount, 2);
  const workFacet = facets.spaces.find((s) => s.value === 'work');
  assert.equal(workFacet?.count, 2);
});
