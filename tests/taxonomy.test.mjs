import test from 'node:test';
import assert from 'node:assert/strict';
import { classifyBookmark, isCrypticTitle } from '../extension/shared/taxonomy.js';

test('isCrypticTitle catches short and generic bookmark titles', () => {
  assert.equal(isCrypticTitle('AT'), true);
  assert.equal(isCrypticTitle('Wol'), true);
  assert.equal(isCrypticTitle('Home'), true);
  assert.equal(isCrypticTitle('Overview'), true);
  assert.equal(isCrypticTitle(''), true);
  assert.equal(isCrypticTitle('P1 P2 - 2026 Defects dashboard'), false);
});

test('classifyBookmark maps screenshot items into enterprise KM facets', () => {
  const pbi = classifyBookmark({
    title: 'Product Backlog Item 1043939 Please enable AWS bedrock model z-ai GLM 5.3',
    url: 'https://dev.azure.com/org/proj/_workitems/edit/1043939',
    folderPath: 'Bookmarks bar'
  });
  assert.equal(pbi.space, 'work');
  assert.equal(pbi.kind, 'ticket');
  assert.equal(pbi.ttlDays, 14);
  assert.ok(pbi.topics.includes('AWS & Cloud'));
  assert.ok(pbi.topics.includes('Agile & Tickets'));

  const defects = classifyBookmark({
    title: 'P1 P2 - 2026 Defects dashboard - Overview',
    url: 'https://dev.azure.com/org/proj/_dashboards/dashboard/1',
    folderPath: 'Bookmarks bar'
  });
  assert.equal(defects.space, 'work');
  assert.equal(defects.kind, 'dashboard');
  assert.equal(defects.ttlDays, 90);

  const cryptic = classifyBookmark({
    title: 'AT',
    url: 'https://example.org/app',
    folderPath: 'Bookmarks bar'
  });
  assert.equal(cryptic.crypticTitle, true);
  assert.equal(cryptic.status, 'inbox');

  const cricut = classifyBookmark({
    title: 'Vinyl Blade Guide',
    url: 'https://help.cricut.com/guides/blade',
    folderPath: 'Bookmarks bar / cricut'
  });
  assert.equal(cricut.space, 'family');
  assert.ok(cricut.topics.includes('Crafts & DIY'));

  const defaultFolder = classifyBookmark({
    title: 'Random Link To Sort',
    url: 'https://mystery.example.net/page',
    folderPath: 'Bookmarks bar / default'
  });
  assert.equal(defaultFolder.space, 'inbox');
  assert.equal(defaultFolder.status, 'inbox');

  const vsts = classifyBookmark({
    title: '01 Cricut Epics',
    url: 'https://cricut.visualstudio.com/org/_workitems',
    folderPath: 'Bookmarks bar'
  });
  assert.equal(vsts.space, 'work');
  assert.equal(vsts.kind, 'ticket');
  assert.ok(vsts.topics.includes('Agile & Tickets'));
});

test('custom rules take priority over built-in starter rules', () => {
  const customRules = [{
    id: 'custom-github-work',
    matchType: 'host',
    pattern: 'github.com',
    space: 'work',
    kind: 'runbook',
    topics: ['Team Ops'],
    tags: ['internal'],
    ttlDays: 30
  }];
  const res = classifyBookmark({
    title: 'Deploy Checklist',
    url: 'https://github.com/myorg/ops',
    folderPath: ''
  }, customRules);
  assert.equal(res.space, 'work');
  assert.equal(res.kind, 'runbook');
  assert.equal(res.ttlDays, 30);
  assert.equal(res.matchedRule, 'custom-github-work');
});
