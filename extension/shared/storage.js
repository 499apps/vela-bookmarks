import { DEFAULT_SETTINGS, DEFAULT_TTL_DAYS, STORAGE_KEYS } from './constants.js';
import { canonicalUrlHash, extractDomain, suggestAlias } from './url-utils.js';
import { classifyBookmark, isCrypticTitle } from './taxonomy.js';
import { deleteThumbnail } from './image-db.js';

export async function getStorageBundle() {
  const data = await chrome.storage.local.get([
    STORAGE_KEYS.RECORDS,
    STORAGE_KEYS.HUBS,
    STORAGE_KEYS.RULES,
    STORAGE_KEYS.SETTINGS
  ]);
  return {
    records: data[STORAGE_KEYS.RECORDS] || {},
    hubs: Array.isArray(data[STORAGE_KEYS.HUBS]) ? data[STORAGE_KEYS.HUBS] : [],
    rules: Array.isArray(data[STORAGE_KEYS.RULES]) ? data[STORAGE_KEYS.RULES] : [],
    settings: { ...DEFAULT_SETTINGS, ...(data[STORAGE_KEYS.SETTINGS] || {}) }
  };
}

export async function saveSettings(partial) {
  const { settings } = await getStorageBundle();
  const next = { ...settings, ...partial };
  await chrome.storage.local.set({ [STORAGE_KEYS.SETTINGS]: next });
  return next;
}

export async function saveRules(rules) {
  await chrome.storage.local.set({ [STORAGE_KEYS.RULES]: rules });
  return rules;
}

export async function saveHubs(hubs) {
  await chrome.storage.local.set({ [STORAGE_KEYS.HUBS]: hubs });
  return hubs;
}

function flattenBookmarkTree(nodes, pathParts = [], out = [], inheritedFlags = {}) {
  for (const node of nodes || []) {
    const flags = {
      syncing: typeof node.syncing === 'boolean' ? node.syncing : inheritedFlags.syncing,
      folderType: node.folderType || inheritedFlags.folderType || null,
      unmodifiable: node.unmodifiable || inheritedFlags.unmodifiable || null
    };

    if (node.url) {
      out.push({
        id: String(node.id),
        title: node.title || '',
        url: node.url,
        parentId: String(node.parentId || ''),
        dateAdded: Number(node.dateAdded || Date.now()),
        dateLastUsed: Number(node.dateLastUsed || 0),
        folderPath: pathParts.join(' / '),
        syncing: Boolean(flags.syncing),
        folderType: flags.folderType,
        unmodifiable: flags.unmodifiable
      });
    } else if (node.children) {
      const nextParts = node.title ? [...pathParts, node.title] : pathParts;
      flattenBookmarkTree(node.children, nextParts, out, flags);
    }
  }
  return out;
}

function recomputeDuplicates(records) {
  const counts = new Map();
  for (const rec of Object.values(records)) {
    if (!rec.canonicalHash) continue;
    counts.set(rec.canonicalHash, (counts.get(rec.canonicalHash) || 0) + 1);
  }
  for (const rec of Object.values(records)) {
    rec.isDuplicate = Boolean(rec.canonicalHash && (counts.get(rec.canonicalHash) || 0) > 1);
  }
}

export async function syncWithNativeBookmarks() {
  const [tree, bundle] = await Promise.all([
    chrome.bookmarks.getTree(),
    getStorageBundle()
  ]);

  const nativeItems = flattenBookmarkTree(tree);
  const existing = bundle.records;
  const rules = bundle.rules;
  const next = {};

  for (const item of nativeItems) {
    const domain = extractDomain(item.url);
    const canonicalHash = canonicalUrlHash(item.url);
    const prev = existing[item.id];

    if (prev) {
      next[item.id] = {
        ...prev,
        id: item.id,
        title: item.title,
        url: item.url,
        parentId: item.parentId,
        dateAdded: item.dateAdded,
        dateLastUsed: item.dateLastUsed,
        folderPath: item.folderPath,
        syncing: item.syncing,
        folderType: item.folderType,
        unmodifiable: item.unmodifiable,
        domain,
        canonicalHash,
        crypticTitle: isCrypticTitle(item.title)
      };
    } else {
      const cls = classifyBookmark(
        { title: item.title, url: item.url, folderPath: item.folderPath },
        rules
      );
      next[item.id] = {
        id: item.id,
        title: item.title,
        url: item.url,
        parentId: item.parentId,
        dateAdded: item.dateAdded,
        dateLastUsed: item.dateLastUsed,
        folderPath: item.folderPath,
        syncing: item.syncing,
        folderType: item.folderType,
        unmodifiable: item.unmodifiable,
        domain,
        canonicalHash,
        alias: cls.crypticTitle ? '' : suggestAlias(item.title, item.url),
        space: cls.space,
        kind: cls.kind,
        topics: cls.topics,
        tags: cls.tags,
        ttlDays: cls.ttlDays,
        status: cls.status,
        crypticTitle: cls.crypticTitle,
        note: '',
        hubIds: [],
        visitCount: 0,
        lastVisitedAt: item.dateLastUsed || 0,
        lastVerifiedAt: item.dateAdded || Date.now(),
        hasThumbnail: false,
        visualFingerprint: null,
        faviconFingerprint: null,
        isDuplicate: false
      };
    }
  }

  recomputeDuplicates(next);

  // Clean hub member references for deleted bookmarks
  const validIds = new Set(Object.keys(next));
  const cleanedHubs = bundle.hubs.map((hub) => ({
    ...hub,
    memberIds: (hub.memberIds || []).filter((id) => validIds.has(String(id)))
  }));

  await chrome.storage.local.set({
    [STORAGE_KEYS.RECORDS]: next,
    [STORAGE_KEYS.HUBS]: cleanedHubs
  });

  await updateActionBadge(next);
  return { records: next, hubs: cleanedHubs, rules, settings: bundle.settings };
}

export async function updateRecord(bookmarkId, patch) {
  const { records } = await getStorageBundle();
  const id = String(bookmarkId);
  const current = records[id];
  if (!current) return null;

  const updated = {
    ...current,
    ...patch,
    id
  };
  if (patch.title !== undefined) {
    updated.crypticTitle = isCrypticTitle(updated.title);
  }
  if (patch.url !== undefined) {
    updated.domain = extractDomain(updated.url);
    updated.canonicalHash = canonicalUrlHash(updated.url);
  }
  if (patch.kind !== undefined && patch.ttlDays === undefined && current.ttlDays === undefined) {
    updated.ttlDays = DEFAULT_TTL_DAYS[updated.kind] ?? null;
  }

  records[id] = updated;
  recomputeDuplicates(records);
  await chrome.storage.local.set({ [STORAGE_KEYS.RECORDS]: records });
  await updateActionBadge(records);
  return updated;
}

export async function bulkUpdateRecords(bookmarkIds, patchFn) {
  const { records } = await getStorageBundle();
  let changed = 0;
  for (const rawId of bookmarkIds) {
    const id = String(rawId);
    if (!records[id]) continue;
    const patch = typeof patchFn === 'function' ? patchFn(records[id]) : patchFn;
    records[id] = {
      ...records[id],
      ...patch,
      id
    };
    if (patch.title !== undefined) {
      records[id].crypticTitle = isCrypticTitle(records[id].title);
    }
    changed += 1;
  }
  if (changed > 0) {
    recomputeDuplicates(records);
    await chrome.storage.local.set({ [STORAGE_KEYS.RECORDS]: records });
    await updateActionBadge(records);
  }
  return changed;
}

export async function recordVisit(bookmarkId) {
  const { records } = await getStorageBundle();
  const id = String(bookmarkId);
  if (!records[id]) return;
  records[id].visitCount = Number(records[id].visitCount || 0) + 1;
  records[id].lastVisitedAt = Date.now();
  await chrome.storage.local.set({ [STORAGE_KEYS.RECORDS]: records });
}

export async function verifyRecord(bookmarkId) {
  return updateRecord(bookmarkId, {
    status: 'active',
    lastVerifiedAt: Date.now()
  });
}

export async function archiveRecord(bookmarkId) {
  return updateRecord(bookmarkId, { status: 'archived' });
}

export async function restoreRecord(bookmarkId) {
  return updateRecord(bookmarkId, {
    status: 'active',
    lastVerifiedAt: Date.now()
  });
}

export async function removeBookmarkCompletely(bookmarkId) {
  const id = String(bookmarkId);
  try {
    await chrome.bookmarks.remove(id);
  } catch {
    // Bookmark may already be gone from Chrome tree.
  }
  const { records, hubs } = await getStorageBundle();
  delete records[id];
  recomputeDuplicates(records);
  const nextHubs = hubs.map((h) => ({
    ...h,
    memberIds: (h.memberIds || []).filter((mid) => String(mid) !== id)
  }));
  await chrome.storage.local.set({
    [STORAGE_KEYS.RECORDS]: records,
    [STORAGE_KEYS.HUBS]: nextHubs
  });
  try {
    await deleteThumbnail(id);
  } catch {
    // Ignore missing thumbnail.
  }
  await updateActionBadge(records);
}

export async function runTtlSweep() {
  const { records } = await getStorageBundle();
  const now = Date.now();
  let flagged = 0;

  for (const rec of Object.values(records)) {
    if (rec.status !== 'active') continue;
    const ttlDays = Number(rec.ttlDays);
    if (!Number.isFinite(ttlDays) || ttlDays <= 0) continue;
    const lastCheck = Number(rec.lastVerifiedAt || rec.dateAdded || 0);
    if (!lastCheck) continue;
    const ageDays = (now - lastCheck) / 86400000;
    if (ageDays >= ttlDays) {
      rec.status = 'review_due';
      flagged += 1;
    }
  }

  await chrome.storage.local.set({
    [STORAGE_KEYS.RECORDS]: records,
    [STORAGE_KEYS.LAST_SWEEP]: now
  });
  await updateActionBadge(records);
  return { flagged, sweptAt: now };
}

export async function updateActionBadge(recordsInput) {
  try {
    const records = recordsInput || (await getStorageBundle()).records;
    let attention = 0;
    for (const rec of Object.values(records)) {
      if (rec.status === 'review_due') attention += 1;
    }
    if (attention > 0) {
      await chrome.action.setBadgeText({ text: attention > 99 ? '99+' : String(attention) });
      await chrome.action.setBadgeBackgroundColor({ color: '#d97706' });
    } else {
      await chrome.action.setBadgeText({ text: '' });
    }
  } catch {
    // Safe fallback if action API unavailable in test environments.
  }
}

export async function flashBadge(text, color = '#0f766e', durationMs = 1800) {
  try {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color });
    setTimeout(() => {
      updateActionBadge();
    }, durationMs);
  } catch {
    // Ignore badge errors.
  }
}

export async function upsertHub(hub) {
  const { hubs, records } = await getStorageBundle();
  const id = hub.id || `hub_${Date.now()}`;
  const cleanHub = {
    id,
    title: String(hub.title || 'Untitled Hub').trim(),
    description: String(hub.description || '').trim(),
    space: hub.space || 'work',
    memberIds: [...new Set((hub.memberIds || []).map(String))]
  };

  const idx = hubs.findIndex((h) => h.id === id);
  if (idx >= 0) hubs[idx] = cleanHub;
  else hubs.push(cleanHub);

  // Sync hubIds back onto records
  for (const rec of Object.values(records)) {
    const set = new Set((rec.hubIds || []).map(String));
    if (cleanHub.memberIds.includes(rec.id)) set.add(id);
    else set.delete(id);
    rec.hubIds = [...set];
  }

  await chrome.storage.local.set({
    [STORAGE_KEYS.HUBS]: hubs,
    [STORAGE_KEYS.RECORDS]: records
  });
  return cleanHub;
}

export async function deleteHub(hubId) {
  const { hubs, records } = await getStorageBundle();
  const nextHubs = hubs.filter((h) => h.id !== hubId);
  for (const rec of Object.values(records)) {
    rec.hubIds = (rec.hubIds || []).filter((id) => id !== hubId);
  }
  await chrome.storage.local.set({
    [STORAGE_KEYS.HUBS]: nextHubs,
    [STORAGE_KEYS.RECORDS]: records
  });
}

export async function ensureSpaceFolder(spaceLabel) {
  const targetTitle = spaceLabel.charAt(0).toUpperCase() + spaceLabel.slice(1);
  const tree = await chrome.bookmarks.getTree();
  const root = tree[0];
  const bar = (root.children || []).find((c) => c.folderType === 'bookmarks-bar' || c.id === '1')
    || (root.children || []).find((c) => c.folderType === 'other' || c.id === '2')
    || (root.children || [])[0];
  if (!bar) return null;

  const existing = (bar.children || []).find(
    (c) => !c.url && String(c.title || '').toLowerCase() === targetTitle.toLowerCase()
  );
  if (existing) return existing.id;

  const created = await chrome.bookmarks.create({
    parentId: bar.id,
    title: targetTitle
  });
  return created.id;
}
