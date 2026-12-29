import test from 'node:test';
import assert from 'node:assert/strict';
import { CHROME_BIN, launchHeadlessCdp } from './helpers/chrome-cdp.mjs';

const MANAGER_SHIM = `
(function () {
  const now = Date.now();
  const day = 86400000;
  let nextId = 500;

  const tree = [{
    id: '0', title: '',
    children: [{
      id: '1', title: 'Bookmarks bar', folderType: 'bookmarks-bar', syncing: false,
      children: [
        { id: '10', title: 'Work', children: [
          { id: '101', parentId: '10', title: 'P1 P2 - 2026 Defects dashboard', url: 'https://dev.azure.com/org/p1', dateAdded: now - 10 * day, dateLastUsed: now - 3600000 },
          { id: '102', parentId: '10', title: 'AWS Bedrock PBI 1043939', url: 'https://dev.azure.com/org/pbi', dateAdded: now - 20 * day, dateLastUsed: 0 },
          { id: '103', parentId: '10', title: 'Datadog Production Alerts', url: 'https://app.datadoghq.com/monitors', dateAdded: now - 15 * day, dateLastUsed: 0 }
        ]},
        { id: '11', title: 'family', children: [
          { id: '104', parentId: '11', title: 'Cricut Blade Guide', url: 'https://help.cricut.com/blades', dateAdded: now - 5 * day, dateLastUsed: 0 }
        ]},
        { id: '12', title: 'default', children: [
          { id: '105', parentId: '12', title: 'AT', url: 'https://airtable.example.org', dateAdded: now - 4 * day, dateLastUsed: 0 },
          { id: '106', parentId: '12', title: 'Datadog Alerts Copy', url: 'https://app.datadoghq.com/monitors?utm_source=slack', dateAdded: now - 2 * day, dateLastUsed: 0 }
        ]}
      ]
    }]
  }];

  function walk(nodes, fn, parent = null) {
    for (let i = 0; i < (nodes || []).length; i++) {
      if (fn(nodes[i], parent, i)) return true;
      if (nodes[i].children && walk(nodes[i].children, fn, nodes[i])) return true;
    }
    return false;
  }

  const blueFp = { dhash: '0000000000000000', histogram: [0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0], swatches: ['#2563eb'], colors: ['blue'], brightness: 0.5, aspect: 1.6 };
  const redFp = { dhash: 'ffffffffffffffff', histogram: [1,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0], swatches: ['#dc2626'], colors: ['red'], brightness: 0.5, aspect: 1.6 };

  const store = {
    km_settings: { theme: 'light', defaultView: 'gallery', visualThreshold: 22 },
    km_hubs: [{ id: 'hub_p1', title: 'P1 Incident Kit', description: 'Live outage links', space: 'work', memberIds: ['101', '103'] }],
    km_rules: [],
    km_records: {
      '101': { id: '101', alias: 'p1', space: 'work', kind: 'dashboard', topics: ['Agile & Tickets'], tags: ['p1'], status: 'active', ttlDays: 90, lastVerifiedAt: now - day, visitCount: 10, note: 'Triage board', hubIds: ['hub_p1'], visualFingerprint: blueFp, hasThumbnail: true },
      '102': { id: '102', alias: 'bedrock', space: 'work', kind: 'ticket', topics: ['AWS & Cloud'], tags: ['aws'], status: 'active', ttlDays: 14, lastVerifiedAt: now - 20 * day, visitCount: 2, note: 'Enable GLM 5.3', hubIds: [], visualFingerprint: redFp, hasThumbnail: true },
      '103': { id: '103', alias: 'dd', space: 'work', kind: 'dashboard', topics: ['Observability'], tags: ['datadog'], status: 'active', ttlDays: 90, lastVerifiedAt: now - 2 * day, visitCount: 5, note: 'Latency alerts', hubIds: ['hub_p1'], visualFingerprint: blueFp, hasThumbnail: true },
      '104': { id: '104', alias: 'cricut', space: 'family', kind: 'reference', topics: ['Crafts & DIY'], tags: ['cricut'], status: 'active', ttlDays: 365, lastVerifiedAt: now - 2 * day, visitCount: 1, note: 'Cut settings', hubIds: [], visualFingerprint: redFp, hasThumbnail: false },
      '105': { id: '105', alias: '', space: 'inbox', kind: 'unclassified', topics: ['General'], tags: [], status: 'inbox', ttlDays: 7, lastVerifiedAt: now - 2 * day, visitCount: 0, note: '', hubIds: [] },
      '106': { id: '106', alias: '', space: 'inbox', kind: 'dashboard', topics: ['Observability'], tags: ['datadog'], status: 'inbox', ttlDays: 90, lastVerifiedAt: now - 2 * day, visitCount: 0, note: 'From Slack', hubIds: [] }
    }
  };
  window.__store = store;

  const listeners = new Set();
  const favSvg = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" rx="3" fill="#0f766e"/></svg>');

  window.chrome = {
    bookmarks: {
      getTree: async () => structuredClone(tree),
      create: async ({ parentId, title, url }) => {
        let p = null; walk(tree, (n) => { if (n.id === parentId) { p = n; return true; } });
        const node = { id: String(nextId++), parentId, title, url, dateAdded: Date.now() };
        p.children.push(node);
        return node;
      },
      update: async (id, changes) => {
        walk(tree, (n) => { if (n.id === id) { Object.assign(n, changes); return true; } });
        return {};
      },
      remove: async (id) => {
        walk(tree, (n, parent, idx) => { if (n.id === id && parent) { parent.children.splice(idx, 1); return true; } });
      }
    },
    storage: {
      local: {
        get: async (keys) => {
          const out = {};
          if (Array.isArray(keys)) keys.forEach((k) => { if (k in store) out[k] = structuredClone(store[k]); });
          else Object.assign(out, structuredClone(store));
          return out;
        },
        set: async (obj) => {
          const changes = {};
          for (const [k, v] of Object.entries(obj)) {
            changes[k] = { oldValue: store[k], newValue: structuredClone(v) };
            store[k] = structuredClone(v);
          }
          listeners.forEach((fn) => fn(changes, 'local'));
        }
      },
      onChanged: { addListener: (fn) => listeners.add(fn) }
    },
    action: { setBadgeText: async () => {}, setBadgeBackgroundColor: async () => {} },
    permissions: { contains: async () => false, request: (_o, cb) => cb(false), remove: async () => true },
    runtime: { getURL: (p) => p.includes('_favicon') ? 'http://127.0.0.1/__fav__' : p }
  };

  const OrigURL = window.URL;
  window.URL = class extends OrigURL {
    toString() {
      return this.pathname === '/__fav__' ? favSvg : super.toString();
    }
  };
})();
`;

test('Manager UI/UX E2E: Gallery/Table switching, Health exit, filters, visual search, theme, modals, and cleanup', { skip: !CHROME_BIN }, async () => {
  const cdp = await launchHeadlessCdp({ shimCode: MANAGER_SHIM, width: 1280, height: 800 });
  try {
    await cdp.goto('/manager/_test.html');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll(".g-card").length === 6'));

    // 1. Gallery -> Table -> Gallery switch works and persists defaultView
    assert.equal(await cdp.evalJs('document.querySelectorAll(".gallery-grid .g-card").length'), 6);
    assert.equal(await cdp.evalJs('document.querySelector("#btn-view-gallery").getAttribute("aria-pressed")'), 'true');
    assert.equal(await cdp.evalJs('document.querySelector("#btn-view-table").getAttribute("aria-pressed")'), 'false');

    await cdp.click('#btn-view-table');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll(".table-wrap tbody tr").length === 6'));
    assert.equal(await cdp.evalJs('document.querySelectorAll(".gallery-grid").length'), 0);
    assert.equal(await cdp.evalJs('document.querySelector("#btn-view-table").classList.contains("active")'), true);
    assert.equal(await cdp.evalJs('document.querySelector("#btn-view-table").getAttribute("aria-pressed")'), 'true');
    assert.equal(await cdp.evalJs('window.__store.km_settings.defaultView'), 'table');

    // Table view exposes Similar, Img, Edit, and Archive controls
    assert.ok(await cdp.evalJs('document.querySelectorAll(".table-wrap [data-edit]").length === 6'));
    assert.ok(await cdp.evalJs('document.querySelectorAll(".table-wrap [data-archive]").length === 6'));

    // 1b. Table sorting cycles none -> ascending -> descending -> none
    await cdp.click('.th-sort-btn[data-sort-key="title"]');
    assert.equal(await cdp.evalJs('document.querySelector(\'th[data-sort-col="title"]\').getAttribute("aria-sort")'), 'ascending');
    assert.equal(await cdp.evalJs('document.querySelector(".bm-table tbody tr td a").textContent.trim()'), 'AT');

    await cdp.click('.th-sort-btn[data-sort-key="title"]');
    assert.equal(await cdp.evalJs('document.querySelector(\'th[data-sort-col="title"]\').getAttribute("aria-sort")'), 'descending');
    assert.equal(await cdp.evalJs('document.querySelector(".bm-table tbody tr td a").textContent.trim()'), 'P1 P2 - 2026 Defects dashboard');

    await cdp.click('.th-sort-btn[data-sort-key="title"]');
    assert.equal(await cdp.evalJs('document.querySelector(\'th[data-sort-col="title"]\').getAttribute("aria-sort")'), 'none');

    // 1c. Table column filtering preserves focus while typing and combines with dropdowns
    await cdp.evalJs('document.querySelector(\'[data-col-filter="domain"]\').focus()');
    await cdp.setValue('[data-col-filter="domain"]', 'datadog');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll(".bm-table tbody tr:not(.empty-row)").length === 2'));
    assert.equal(await cdp.evalJs('document.activeElement?.getAttribute("data-col-filter")'), 'domain', 'Filter input must keep focus while typing');
    assert.equal(await cdp.evalJs('document.querySelector("#results-count").textContent'), '2 of 6');

    await cdp.setValue('[data-col-filter="space"]', 'work');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll(".bm-table tbody tr:not(.empty-row)").length === 1'));

    // Empty state row appears inside table when no rows match column filter
    await cdp.setValue('[data-col-filter="title"]', 'zzznomatch');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll(".bm-table tbody tr.empty-row").length === 1'));

    await cdp.click('#btn-clear-table-filters');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll(".bm-table tbody tr:not(.empty-row)").length === 6'));
    assert.equal(await cdp.evalJs('document.querySelector(\'[data-col-filter="domain"]\').value'), '');
    assert.equal(await cdp.evalJs('document.querySelector(\'[data-col-filter="space"]\').value'), 'all');

    // 2. Open Health panel, then click Gallery/Table -> MUST close Health panel and show results!
    await cdp.click('#btn-health');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#health-panel").classList.contains("hidden")'));
    assert.equal(await cdp.evalJs('document.querySelector("#results-container").classList.contains("hidden")'), true);
    assert.equal(await cdp.evalJs('document.querySelector("#btn-health").getAttribute("aria-pressed")'), 'true');

    await cdp.click('#btn-view-gallery');
    await cdp.waitFor(() => cdp.evalJs('document.querySelector("#health-panel").classList.contains("hidden") && document.querySelectorAll(".g-card").length === 6'));
    assert.equal(await cdp.evalJs('document.querySelector("#btn-health").getAttribute("aria-pressed")'), 'false');
    assert.equal(await cdp.evalJs('window.__store.km_settings.defaultView'), 'gallery');

    // 3. Clicking a sidebar filter while Health is open automatically exits Health and filters results
    await cdp.click('#btn-health');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#health-panel").classList.contains("hidden")'));
    await cdp.click('[data-f-space="work"]');
    await cdp.waitFor(() => cdp.evalJs('document.querySelector("#health-panel").classList.contains("hidden") && document.querySelectorAll(".g-card").length === 3'));

    // 4. Operator hint chip (is:dup) and Clear Filters
    await cdp.click('#btn-clear-filters');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll(".g-card").length === 6'));
    await cdp.click('.hint-chip[data-op="is:dup"]');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll(".g-card").length === 2'));
    await cdp.click('#btn-clear-filters');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll(".g-card").length === 6'));

    // 5. Visual Similarity search via "Similar" button
    await cdp.click('[data-similar="101"]');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#visual-banner").classList.contains("hidden")'));
    assert.ok(await cdp.evalJs('document.querySelectorAll(".g-match-pill").length >= 2'));
    await cdp.click('#btn-clear-visual');
    await cdp.waitFor(() => cdp.evalJs('document.querySelector("#visual-banner").classList.contains("hidden")'));

    // 6. Theme toggle switches light <-> dark cleanly
    await cdp.click('#btn-theme');
    await cdp.waitFor(() => cdp.evalJs('document.documentElement.getAttribute("data-theme") === "dark"'));
    await cdp.click('#btn-theme');
    await cdp.waitFor(() => cdp.evalJs('document.documentElement.getAttribute("data-theme") === "light"'));

    // 7. Modals: Edit bookmark, Create Hub, Add/Delete Custom Rule
    await cdp.click('[data-edit="101"]');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#edit-modal").classList.contains("hidden")'));
    await cdp.setValue('#e-note', 'Updated E2E note');
    await cdp.click('#edit-form button[type="submit"]');
    await cdp.waitFor(() => cdp.evalJs('document.querySelector("#edit-modal").classList.contains("hidden") && window.__store.km_records["101"].note === "Updated E2E note"'));

    await cdp.click('#btn-new-hub');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#hub-modal").classList.contains("hidden")'));
    await cdp.setValue('#h-title', 'Cloud Docs');
    await cdp.click('#hub-form button[type="submit"]');
    await cdp.waitFor(() => cdp.evalJs('window.__store.km_hubs.some((h) => h.title === "Cloud Docs")'));

    await cdp.click('#btn-rules');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#rules-modal").classList.contains("hidden")'));
    await cdp.setValue('#r-pattern', 'notion.so');
    await cdp.click('#rule-form button[type="submit"]');
    await cdp.waitFor(() => cdp.evalJs('window.__store.km_rules.some((r) => r.pattern === "notion.so")'));
    await cdp.click('[data-close-modal="rules-modal"]');

    // 8. Health panel: TTL sweep + Duplicate merge + Cryptic title rename
    await cdp.click('#btn-health');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#health-panel").classList.contains("hidden")'));
    await cdp.click('#btn-health-sweep');
    await cdp.waitFor(() => cdp.evalJs('document.querySelector("#sweep-result").textContent.includes("1 flagged")'));

    const crypticInput = '[data-cryptic-row="105"] input';
    await cdp.setValue(crypticInput, 'Airtable Workspace');
    await cdp.click('[data-rename-id="105"]');
    await cdp.waitFor(() => cdp.evalJs('window.__store.km_records["105"].title === "Airtable Workspace"'));

    await cdp.click('[data-merge-hash]');
    await cdp.waitFor(() => cdp.evalJs('Object.keys(window.__store.km_records).length === 5'));

    // 9. Zero horizontal overflow at 1280x800
    const overflow = await cdp.evalJs('document.documentElement.scrollWidth > window.innerWidth');
    assert.equal(overflow, false, 'Expected zero horizontal overflow at 1280x800');

    // 10. Zero uncaught JS exceptions or console errors
    assert.deepEqual(cdp.exceptions, [], `Uncaught exceptions: ${cdp.exceptions.join('; ')}`);
    assert.deepEqual(cdp.consoleErrors, [], `Console errors: ${cdp.consoleErrors.join('; ')}`);
  } finally {
    await cdp.close();
  }
});
