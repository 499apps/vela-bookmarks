import { DEFAULT_TTL_DAYS } from '../shared/constants.js';
import {
  ensureSpaceFolder,
  getStorageBundle,
  recordVisit,
  syncWithNativeBookmarks,
  updateRecord
} from '../shared/storage.js';
import { canonicalUrlHash, extractDomain, isHttpUrl, suggestAlias } from '../shared/url-utils.js';
import { classifyBookmark } from '../shared/taxonomy.js';
import { searchBookmarks } from '../shared/search-engine.js';
import { processImageSource, putThumbnail } from '../shared/image-db.js';
import { applyTheme, debounce, escapeHtml, getFaviconUrl } from '../shared/ui-helpers.js';

let activeTab = null;
let existingMatch = null;
let capturedMedia = null;
let allRecords = [];

const el = (id) => document.getElementById(id);

function showToast(message) {
  const toast = el('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  setTimeout(() => toast.classList.add('hidden'), 1800);
}

async function capturePreview(tab) {
  if (!tab || !isHttpUrl(tab.url)) return;
  try {
    const rawDataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, {
      format: 'jpeg',
      quality: 60
    });
    if (!rawDataUrl) return;
    capturedMedia = await processImageSource(rawDataUrl, 320, 200);
    el('snap-preview').innerHTML = `<img src="${capturedMedia.dataUrl}" alt="Page preview" />`;
    const swatches = capturedMedia.fingerprint.swatches || [];
    el('snap-colors').innerHTML = swatches
      .map((hex) => `<span class="swatch-dot" style="background:${escapeHtml(hex)}" title="${escapeHtml(hex)}"></span>`)
      .join('') + `<span class="muted" style="font-size:12px">${escapeHtml((capturedMedia.fingerprint.colors || []).join(', '))}</span>`;
  } catch {
    el('snap-preview').innerHTML = '<span class="muted">No preview</span>';
  }
}

function renderQuickResults(query) {
  const box = el('quick-results');
  const trimmed = query.trim();
  if (!trimmed) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }
  const { results } = searchBookmarks(allRecords, { query: trimmed });
  const top = results.slice(0, 7);
  if (top.length === 0) {
    box.innerHTML = '<div class="quick-item"><span class="muted">No matching bookmarks</span></div>';
    box.classList.remove('hidden');
    return;
  }
  box.innerHTML = top.map((item) => `
    <button type="button" class="quick-item" data-id="${escapeHtml(item.id)}" data-url="${escapeHtml(item.url)}">
      <img src="${escapeHtml(getFaviconUrl(item.url, 16))}" width="16" height="16" alt="" />
      <div class="quick-item-text">
        <div class="quick-item-title">${item.alias ? `<span class="mono" style="color:var(--primary)">[${escapeHtml(item.alias)}]</span> ` : ''}${escapeHtml(item.title || item.domain)}</div>
        <div class="quick-item-sub">${escapeHtml(item.domain)} &middot; ${escapeHtml(item.space)}</div>
      </div>
    </button>
  `).join('');
  box.classList.remove('hidden');

  box.querySelectorAll('.quick-item').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const url = btn.getAttribute('data-url');
      if (id) await recordVisit(id);
      if (url) await chrome.tabs.create({ url });
      window.close();
    });
  });
}

async function init() {
  const synced = await syncWithNativeBookmarks();
  applyTheme(synced.settings.theme);
  allRecords = Object.values(synced.records);
  el('chk-capture-img').checked = synced.settings.captureScreenshot !== false;

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  activeTab = tab || null;

  if (!tab || !tab.url) {
    el('f-title').value = '';
    el('snap-domain').textContent = 'No active webpage';
    el('btn-save').disabled = true;
    return;
  }

  el('snap-domain').textContent = extractDomain(tab.url) || tab.url;
  const hash = canonicalUrlHash(tab.url);
  existingMatch = allRecords.find((r) => r.canonicalHash === hash) || null;

  if (existingMatch) {
    el('dup-banner').classList.remove('hidden');
    el('dup-banner').textContent = `Already saved in "${existingMatch.space}". Saving updates the existing bookmark.`;
    el('btn-save').textContent = 'Update Bookmark';
    el('f-title').value = existingMatch.title || tab.title || '';
    el('f-alias').value = existingMatch.alias || '';
    el('f-space').value = existingMatch.space || 'inbox';
    el('f-kind').value = existingMatch.kind || 'reference';
    el('f-ttl').value = existingMatch.ttlDays ?? '';
    el('f-topics').value = (existingMatch.topics || []).join(', ');
    el('f-note').value = existingMatch.note || '';
    el('rule-hint').textContent = 'Existing record';
  } else {
    const cls = classifyBookmark({ title: tab.title || '', url: tab.url, folderPath: '' }, synced.rules);
    el('f-title').value = tab.title || tab.url;
    el('f-alias').value = cls.crypticTitle ? '' : suggestAlias(tab.title || '', tab.url);
    el('f-space').value = cls.space;
    el('f-kind').value = cls.kind;
    el('f-ttl').value = cls.ttlDays ?? '';
    el('f-topics').value = (cls.topics || []).join(', ');
    el('rule-hint').textContent = cls.matchedRule ? `Auto-rule: ${cls.matchedRule}` : 'Smart defaults';
  }

  if (el('chk-capture-img').checked) {
    await capturePreview(tab);
  }
}

el('btn-open-panel').addEventListener('click', async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.windowId) {
    await chrome.sidePanel.open({ windowId: tab.windowId });
    window.close();
  }
});

el('btn-open-manager').addEventListener('click', async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('manager/manager.html') });
  window.close();
});

el('f-kind').addEventListener('change', () => {
  if (!el('f-ttl').value) {
    const ttl = DEFAULT_TTL_DAYS[el('f-kind').value];
    el('f-ttl').value = ttl ?? '';
  }
});

el('chk-capture-img').addEventListener('change', async () => {
  if (el('chk-capture-img').checked && !capturedMedia && activeTab) {
    await capturePreview(activeTab);
  }
});

el('quick-search').addEventListener('input', debounce((ev) => {
  renderQuickResults(ev.target.value);
}, 90));

el('quick-search').addEventListener('keydown', async (ev) => {
  if (ev.key === 'Enter') {
    const q = ev.target.value.trim();
    if (!q) return;
    const { results } = searchBookmarks(allRecords, { query: q });
    if (results.length === 1) {
      await recordVisit(results[0].id);
      await chrome.tabs.create({ url: results[0].url });
      window.close();
    } else {
      const url = new URL(chrome.runtime.getURL('manager/manager.html'));
      url.searchParams.set('q', q);
      await chrome.tabs.create({ url: url.toString() });
      window.close();
    }
  }
});

el('capture-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  if (!activeTab?.url) return;

  const title = el('f-title').value.trim() || activeTab.url;
  const alias = el('f-alias').value.trim().toLowerCase().replace(/\s+/g, '-');
  const space = el('f-space').value;
  const kind = el('f-kind').value;
  const ttlRaw = el('f-ttl').value.trim();
  const ttlDays = ttlRaw === '' ? null : Math.max(0, Number(ttlRaw));
  const topics = el('f-topics').value
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
  const note = el('f-note').value.trim();
  const saveImage = el('chk-capture-img').checked && Boolean(capturedMedia);

  try {
    let targetId = existingMatch?.id || null;
    if (targetId) {
      await chrome.bookmarks.update(targetId, { title });
    } else {
      const folderId = await ensureSpaceFolder(space === 'inbox' ? 'Inbox' : space);
      const created = await chrome.bookmarks.create({
        parentId: folderId || '1',
        title,
        url: activeTab.url
      });
      targetId = created.id;
      await syncWithNativeBookmarks();
    }

    const patch = {
      title,
      alias,
      space,
      kind,
      ttlDays,
      topics: topics.length ? topics : ['General'],
      note,
      status: space === 'inbox' ? 'inbox' : 'active',
      lastVerifiedAt: Date.now()
    };

    if (saveImage) {
      await putThumbnail(targetId, capturedMedia);
      patch.hasThumbnail = true;
      patch.visualFingerprint = capturedMedia.fingerprint;
    }

    await updateRecord(targetId, patch);
    showToast(existingMatch ? 'Bookmark updated' : 'Saved to Knowledge Hub');
    setTimeout(() => window.close(), 600);
  } catch (err) {
    showToast(`Save failed: ${err?.message || err}`);
  }
});

el('capture-form').addEventListener('keydown', (ev) => {
  if ((ev.ctrlKey || ev.metaKey) && ev.key === 'Enter') {
    el('capture-form').requestSubmit();
  }
});

init().catch((err) => showToast(`Init error: ${err?.message || err}`));
