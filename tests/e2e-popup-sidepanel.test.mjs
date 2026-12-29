import test from 'node:test';
import assert from 'node:assert/strict';
import { CHROME_BIN, launchHeadlessCdp } from './helpers/chrome-cdp.mjs';

function makeUiShim({ activeTabUrl, activeTabTitle }) {
  return `
(function () {
  const now = Date.now();
  const day = 86400000;
  let nextId = 900;
  const tree = [{
    id: '0', title: '',
    children: [{
      id: '1', title: 'Bookmarks bar', folderType: 'bookmarks-bar', syncing: false,
      children: [
        { id: '10', title: 'Work', children: [
          { id: '201', parentId: '10', title: 'P1 P2 Defects Dashboard', url: 'https://dev.azure.com/org/p1', dateAdded: now - 10 * day, dateLastUsed: now - 10000 }
        ]},
        { id: '11', title: 'default', children: [
          { id: '202', parentId: '11', title: 'AT', url: 'https://example.org/at', dateAdded: now - 3 * day, dateLastUsed: 0 }
        ]}
      ]
    }]
  }];
  const store = {
    km_settings: { theme: 'light', captureScreenshot: false, defaultView: 'gallery', visualThreshold: 22 },
    km_hubs: [{ id: 'hub_1', title: 'On-Call Kit', description: 'Live links', space: 'work', memberIds: ['201'] }],
    km_rules: [],
    km_records: {
      '201': { id: '201', alias: 'p1', space: 'work', kind: 'dashboard', topics: ['Agile & Tickets'], tags: ['p1'], status: 'review_due', ttlDays: 90, lastVerifiedAt: now - 100 * day, visitCount: 4, note: 'Triage', hubIds: ['hub_1'] },
      '202': { id: '202', alias: '', space: 'inbox', kind: 'unclassified', topics: ['General'], tags: [], status: 'inbox', ttlDays: 7, lastVerifiedAt: now - 2 * day, visitCount: 0, note: '', hubIds: [] }
    }
  };
  window.__store = store;
  const listeners = new Set();
  const favSvg = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><rect width="16" height="16" rx="3" fill="#0f766e"/></svg>');

  window.chrome = {
    tabs: {
      query: async () => [{ id: 1, windowId: 1, title: ${JSON.stringify(activeTabTitle)}, url: ${JSON.stringify(activeTabUrl)} }],
      create: async (opts) => { (window.__createdTabs ||= []).push(opts); return { id: 2, ...opts }; },
      captureVisibleTab: async () => null
    },
    sidePanel: { open: async () => { window.__openedSidePanel = true; } },
    bookmarks: {
      getTree: async () => structuredClone(tree),
      create: async ({ parentId, title, url }) => {
        const p = tree[0].children[0].children.find((n) => n.id === parentId) || tree[0].children[0];
        const node = { id: String(nextId++), parentId: p.id, title, url, dateAdded: Date.now() };
        p.children ||= []; p.children.push(node); return node;
      },
      update: async () => ({}),
      remove: async () => ({})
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
    runtime: { getURL: (p) => p.includes('_favicon') ? 'http://127.0.0.1/__fav__' : p }
  };

  const OrigURL = window.URL;
  window.URL = class extends OrigURL {
    toString() { return this.pathname === '/__fav__' ? favSvg : super.toString(); }
  };
})();
`;
}

test('Popup UI/UX E2E: auto-fills active tab, quick search works, and detects duplicate URLs', { skip: !CHROME_BIN }, async () => {
  const cdp = await launchHeadlessCdp({
    shimCode: makeUiShim({
      activeTabUrl: 'https://dev.azure.com/org/p1',
      activeTabTitle: 'P1 P2 Defects Dashboard'
    }),
    width: 420,
    height: 600
  });
  try {
    await cdp.goto('/popup/_test.html');
    await cdp.waitFor(() => cdp.evalJs('document.querySelector("#f-title").value.length > 0'));

    // Duplicate banner must appear for already-saved URL
    assert.equal(await cdp.evalJs('document.querySelector("#dup-banner").classList.contains("hidden")'), false);
    assert.equal(await cdp.evalJs('document.querySelector("#btn-save").textContent.trim()'), 'Update Bookmark');
    assert.equal(await cdp.evalJs('document.querySelector("#f-alias").value'), 'p1');

    // Quick search shows matching item
    await cdp.setValue('#quick-search', 'p1');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#quick-results").classList.contains("hidden")'));
    assert.ok(await cdp.evalJs('document.querySelectorAll(".quick-item").length >= 1'));

    assert.deepEqual(cdp.exceptions, [], `Uncaught exceptions: ${cdp.exceptions.join('; ')}`);
    assert.deepEqual(cdp.consoleErrors, [], `Console errors: ${cdp.consoleErrors.join('; ')}`);
  } finally {
    await cdp.close();
  }
});

test('Side Panel UI/UX E2E: switches 4 tabs, approves Inbox item, verifies Review item, opens Hub', { skip: !CHROME_BIN }, async () => {
  const cdp = await launchHeadlessCdp({
    shimCode: makeUiShim({
      activeTabUrl: 'https://github.com/499apps/vela-bookmarks',
      activeTabTitle: 'Vela Bookmarks'
    }),
    width: 380,
    height: 700
  });
  try {
    await cdp.goto('/sidepanel/_test.html');
    await cdp.waitFor(() => cdp.evalJs('document.querySelectorAll("#sp-search-results .bm-card").length === 2'));

    assert.equal(await cdp.evalJs('document.querySelector("#cnt-inbox").textContent'), '1');
    assert.equal(await cdp.evalJs('document.querySelector("#cnt-review").textContent'), '2'); // 1 review_due + 1 cryptic

    // Switch to Inbox and Approve item 202
    await cdp.click('.sp-tab[data-tab="inbox"]');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#tab-inbox").classList.contains("hidden")'));
    await cdp.click('[data-approve="202"]');
    await cdp.waitFor(() => cdp.evalJs('document.querySelector("#cnt-inbox").textContent === "0"'));

    // Switch to Hubs and click Open All
    await cdp.click('.sp-tab[data-tab="hubs"]');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#tab-hubs").classList.contains("hidden")'));
    await cdp.click('[data-open-hub-id="hub_1"]');
    await cdp.waitFor(() => cdp.evalJs('(window.__createdTabs || []).length === 1'));

    // Switch to Review and Verify item 201
    await cdp.click('.sp-tab[data-tab="review"]');
    await cdp.waitFor(() => cdp.evalJs('!document.querySelector("#tab-review").classList.contains("hidden")'));
    await cdp.click('[data-verify="201"]');
    await cdp.waitFor(() => cdp.evalJs('window.__store.km_records["201"].status === "active"'));

    assert.deepEqual(cdp.exceptions, [], `Uncaught exceptions: ${cdp.exceptions.join('; ')}`);
    assert.deepEqual(cdp.consoleErrors, [], `Console errors: ${cdp.consoleErrors.join('; ')}`);
  } finally {
    await cdp.close();
  }
});
