import test from 'node:test';
import assert from 'node:assert/strict';
import {
  exportToJson,
  exportToMarkdown,
  exportToNetscapeHtml,
  parseJsonImport
} from '../extension/shared/export-import.js';

const items = [
  {
    id: '10',
    title: 'P1 Defects',
    url: 'https://dev.azure.com/org/p1',
    space: 'work',
    alias: 'p1',
    topics: ['Agile & Tickets'],
    tags: ['p1', 'defects'],
    note: 'Weekly board',
    dateAdded: 1700000000000
  }
];

const hubs = [
  {
    id: 'hub_1',
    title: 'P1 Incident Kit',
    description: 'Links for live incidents',
    space: 'work',
    memberIds: ['10']
  }
];

test('JSON export/import round-trips cleanly', () => {
  const json = exportToJson({ records: { 10: items[0] }, hubs, rules: [], settings: { theme: 'dark' } });
  const parsed = parseJsonImport(json);
  assert.equal(parsed.records['10'].alias, 'p1');
  assert.equal(parsed.hubs[0].title, 'P1 Incident Kit');
  assert.equal(parsed.settings.theme, 'dark');
});

test('exportToNetscapeHtml outputs valid bookmark markup', () => {
  const html = exportToNetscapeHtml(items);
  assert.match(html, /<!DOCTYPE NETSCAPE-Bookmark-file-1>/);
  assert.match(html, /HREF="https:\/\/dev\.azure\.com\/org\/p1"/);
  assert.match(html, /TAGS="p1,defects"/);
  assert.match(html, /<DD>Weekly board/);
});

test('exportToMarkdown outputs Hubs and Spaces with aliases', () => {
  const md = exportToMarkdown(items, hubs);
  assert.match(md, /## Hubs \(Maps of Content\)/);
  assert.match(md, /### P1 Incident Kit/);
  assert.match(md, /`bm p1`/);
});
