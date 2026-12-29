import test from 'node:test';
import assert from 'node:assert/strict';

function makeMockChrome(initialTree) {
  const storageData = {};
  let nextId = 1000;
  let tree = structuredClone(initialTree);
  const badge = { text: '', color: '' };
  const changeListeners = new Set();

  function walk(nodes, fn, parent = null) {
    for (let i = 0; i < (nodes || []).length; i += 1) {
      const node = nodes[i];
      if (fn(node, parent, i)) return true;
      if (node.children && walk(node.children, fn, node)) return true;
    }
    return false;
  }

  function findById(id) {
    let found = null;
    walk(tree, (n) => {
      if (String(n.id) === String(id)) {
        found = n;
        return true;
      }
      return false;
    });
    return found;
  }

  const chrome = {
    bookmarks: {
      async getTree() {
        return structuredClone(tree);
      },
      async create({ parentId, title, url }) {
        const parent = findById(parentId);
        assert.ok(parent, `Parent folder ${parentId} not found`);
        const node = {
          id: String(nextId++),
          parentId: String(parentId),
          title: title || '',
          dateAdded: Date.now()
        };
        if (url) node.url = url;
        else node.children = [];
        parent.children ||= [];
        parent.children.push(node);
        return structuredClone(node);
      },
      async update(id, changes) {
        const node = findById(id);
        if (!node) throw new Error(`Bookmark ${id} not found`);
        Object.assign(node, changes);
        return structuredClone(node);
      },
      async remove(id) {
        walk(tree, (n, parent, idx) => {
          if (String(n.id) === String(id) && parent) {
            parent.children.splice(idx, 1);
            return true;
          }
          return false;
        });
      }
    },
    storage: {
      local: {
        async get(keys) {
          const out = {};
          if (Array.isArray(keys)) {
            for (const k of keys) {
              if (k in storageData) out[k] = structuredClone(storageData[k]);
            }
          } else if (typeof keys === 'string') {
            if (keys in storageData) out[keys] = structuredClone(storageData[keys]);
          } else {
            Object.assign(out, structuredClone(storageData));
          }
          return out;
        },
        async set(obj) {
          const changes = {};
          for (const [k, v] of Object.entries(obj)) {
            changes[k] = { oldValue: storageData[k], newValue: structuredClone(v) };
            storageData[k] = structuredClone(v);
          }
          for (const fn of changeListeners) fn(changes, 'local');
        }
      },
      onChanged: {
        addListener: (fn) => changeListeners.add(fn)
      }
    },
    action: {
      async setBadgeText({ text }) { badge.text = text; },
      async setBadgeBackgroundColor({ color }) { badge.color = color; }
    }
  };

  return { chrome, storageData, badge, setTree: (t) => { tree = structuredClone(t); } };
}

function sampleTree(now) {
  const day = 86400000;
  return [{
    id: '0',
    title: '',
    children: [{
      id: '1',
      title: 'Bookmarks bar',
      folderType: 'bookmarks-bar',
      syncing: true,
      children: [
        {
          id: '10',
          title: 'Work',
          children: [
            { id: '101', parentId: '10', title: 'P1 P2 - 2026 Defects dashboard - Overview', url: 'https://dev.azure.com/org/p1', dateAdded: now - 10 * day, dateLastUsed: now - day },
            { id: '102', parentId: '10', title: 'Product Backlog Item 1043939 Enable AWS Bedrock', url: 'https://dev.azure.com/org/pbi/1043939', dateAdded: now - 20 * day, dateLastUsed: 0 }
          ]
        },
        {
          id: '11',
          title: 'datadog',
          children: [
            { id: '103', parentId: '11', title: 'Datadog Alerts', url: 'https://app.datadoghq.com/monitors', dateAdded: now - 5 * day, dateLastUsed: 0 },
            { id: '104', parentId: '11', title: 'Datadog Alerts Copy', url: 'https://www.datadoghq.com/monitors?utm_source=slack', dateAdded: now - 2 * day, dateLastUsed: 0 }
          ]
        },
        {
          id: '12',
          title: 'default',
          children: [
            { id: '105', parentId: '12', title: 'AT', url: 'https://example.org/at', dateAdded: now - 3 * day, dateLastUsed: 0 },
            { id: '106', parentId: '12', title: 'Duplicate Monitor', url: 'https://app.datadoghq.com/monitors/?fbclid=xyz', dateAdded: now - 1 * day, dateLastUsed: 0 }
          ]
        },
        {
          id: '13',
          title: 'Managed',
          unmodifiable: 'managed',
          syncing: false,
          children: [
            { id: '107', parentId: '13', title: 'Corp Portal', url: 'https://portal.corp.example', dateAdded: now - 50 * day, dateLastUsed: 0 }
          ]
        }
      ]
    }]
  }];
}

test('syncWithNativeBookmarks preserves Chrome 134+ flags, classifies nodes, detects duplicates, and retains user edits', async () => {
  const now = Date.now();
  const mock = makeMockChrome(sampleTree(now));
  globalThis.chrome = mock.chrome;

  const storage = await import('../extension/shared/storage.js');
  const first = await storage.syncWithNativeBookmarks();

  assert.equal(Object.keys(first.records).length, 7);
  assert.equal(first.records['101'].space, 'work');
  assert.equal(first.records['101'].kind, 'dashboard');
  assert.equal(first.records['101'].syncing, true);
  assert.equal(first.records['101'].folderType, 'bookmarks-bar');
  assert.equal(first.records['107'].unmodifiable, 'managed');
  assert.equal(first.records['107'].syncing, false);
  assert.equal(first.records['105'].crypticTitle, true);
  assert.equal(first.records['105'].status, 'inbox');
  // 103 and 106 share canonical URL hash (utm/fbclid stripped)
  assert.equal(first.records['103'].canonicalHash, first.records['106'].canonicalHash);
  assert.equal(first.records['103'].isDuplicate, true);
  assert.equal(first.records['106'].isDuplicate, true);

  // User edits persist across re-sync
  await storage.updateRecord('101', { alias: 'p1', note: 'Weekly triage board' });
  const second = await storage.syncWithNativeBookmarks();
  assert.equal(second.records['101'].alias, 'p1');
  assert.equal(second.records['101'].note, 'Weekly triage board');

  // Removing a native bookmark prunes it from sidecar and clears duplicate flag
  await mock.chrome.bookmarks.remove('106');
  const third = await storage.syncWithNativeBookmarks();
  assert.equal(third.records['106'], undefined);
  assert.equal(third.records['103'].isDuplicate, false);
});

test('TTL sweep flags overdue active items, skips evergreen and archived, and updates action badge', async () => {
  const now = Date.now();
  const day = 86400000;
  const mock = makeMockChrome(sampleTree(now));
  globalThis.chrome = mock.chrome;

  const storage = await import('../extension/shared/storage.js');
  await storage.syncWithNativeBookmarks();
  await storage.updateRecord('102', { status: 'active', ttlDays: 14, lastVerifiedAt: now - 20 * day });
  await storage.updateRecord('101', { status: 'active', ttlDays: null, lastVerifiedAt: now - 500 * day });
  await storage.updateRecord('103', { status: 'archived', ttlDays: 1, lastVerifiedAt: now - 30 * day });

  const sweep = await storage.runTtlSweep();
  assert.equal(sweep.flagged, 1);
  assert.equal(mock.badge.text, '1');

  const bundle = await storage.getStorageBundle();
  assert.equal(bundle.records['102'].status, 'review_due');
  assert.equal(bundle.records['101'].status, 'active');
  assert.equal(bundle.records['103'].status, 'archived');

  // Verifying resets status back to active and clears badge
  await storage.verifyRecord('102');
  assert.equal(mock.badge.text, '');
  const after = await storage.getStorageBundle();
  assert.equal(after.records['102'].status, 'active');
});

test('bulkUpdateRecords, recordVisit, archive/restore, upsertHub/deleteHub, and ensureSpaceFolder work end-to-end', async () => {
  const now = Date.now();
  const mock = makeMockChrome(sampleTree(now));
  globalThis.chrome = mock.chrome;

  const storage = await import('../extension/shared/storage.js');
  await storage.syncWithNativeBookmarks();

  const updatedCount = await storage.bulkUpdateRecords(['105', '106'], { space: 'personal', status: 'active' });
  assert.equal(updatedCount, 2);

  await storage.recordVisit('101');
  await storage.recordVisit('101');
  let bundle = await storage.getStorageBundle();
  assert.equal(bundle.records['101'].visitCount, 2);

  await storage.archiveRecord('101');
  bundle = await storage.getStorageBundle();
  assert.equal(bundle.records['101'].status, 'archived');

  await storage.restoreRecord('101');
  bundle = await storage.getStorageBundle();
  assert.equal(bundle.records['101'].status, 'active');

  const hub = await storage.upsertHub({ title: 'P1 Kit', space: 'work', memberIds: ['101', '103'] });
  bundle = await storage.getStorageBundle();
  assert.ok(bundle.records['101'].hubIds.includes(hub.id));
  assert.ok(bundle.records['103'].hubIds.includes(hub.id));

  await storage.deleteHub(hub.id);
  bundle = await storage.getStorageBundle();
  assert.equal(bundle.hubs.length, 0);
  assert.equal(bundle.records['101'].hubIds.includes(hub.id), false);

  // ensureSpaceFolder reuses existing folder case-insensitively and creates missing ones once
  const existingWorkId = await storage.ensureSpaceFolder('work');
  assert.equal(existingWorkId, '10');
  const familyId1 = await storage.ensureSpaceFolder('family');
  const familyId2 = await storage.ensureSpaceFolder('Family');
  assert.equal(familyId1, familyId2);

  // saveSettings persists defaultView
  const s = await storage.saveSettings({ defaultView: 'table' });
  assert.equal(s.defaultView, 'table');
});
