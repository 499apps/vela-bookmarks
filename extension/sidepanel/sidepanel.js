import { COLOR_SWATCH_HEX } from '../shared/constants.js';
import {
  archiveRecord,
  ensureSpaceFolder,
  getStorageBundle,
  recordVisit,
  runTtlSweep,
  syncWithNativeBookmarks,
  updateRecord,
  verifyRecord
} from '../shared/storage.js';
import { searchBookmarks } from '../shared/search-engine.js';
import { classifyBookmark } from '../shared/taxonomy.js';
import { suggestAlias } from '../shared/url-utils.js';
import {
  getAllThumbnailsMap,
  processImageSource,
  putThumbnail
} from '../shared/image-db.js';
import {
  applyTheme,
  capitalize,
  debounce,
  escapeHtml,
  extractFirstImageFile,
  getFaviconUrl
} from '../shared/ui-helpers.js';

let records = [];
let hubs = [];
let thumbMap = new Map();
let activeSpace = 'all';
let activeColor = '';
let visualQuery = null;

const el = (id) => document.getElementById(id);

function showToast(msg) {
  const t = el('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  setTimeout(() => t.classList.add('hidden'), 1800);
}

async function reloadData() {
  const bundle = await getStorageBundle();
  applyTheme(bundle.settings.theme);
  records = Object.values(bundle.records);
  hubs = bundle.hubs;
  try {
    thumbMap = await getAllThumbnailsMap();
  } catch {
    thumbMap = new Map();
  }
  const inboxCount = records.filter((r) => r.status === 'inbox').length;
  const reviewCount = records.filter((r) => r.status === 'review_due' || (r.crypticTitle && r.status !== 'archived')).length;
  el('cnt-inbox').textContent = String(inboxCount);
  el('cnt-review').textContent = String(reviewCount);
  renderAll();
}

function renderQuickChips() {
  const spaces = ['all', 'work', 'personal', 'family', 'projects'];
  const colors = ['blue', 'teal', 'green', 'red', 'orange', 'purple', 'dark'];

  const spaceHtml = spaces.map((sp) => `
    <button type="button" class="chip-btn ${activeSpace === sp ? 'active' : ''}" data-space="${sp}">
      ${capitalize(sp)}
    </button>
  `).join('');

  const colorHtml = colors.map((c) => `
    <button type="button" class="chip-btn ${activeColor === c ? 'active' : ''}" data-color="${c}" title="Filter ${c}">
      <span class="swatch-dot" style="background:${COLOR_SWATCH_HEX[c]}"></span>
    </button>
  `).join('');

  const wrap = el('sp-quick-chips');
  wrap.innerHTML = spaceHtml + colorHtml;
  wrap.querySelectorAll('[data-space]').forEach((b) => {
    b.addEventListener('click', () => {
      activeSpace = b.getAttribute('data-space');
      renderQuickChips();
      renderSearch();
    });
  });
  wrap.querySelectorAll('[data-color]').forEach((b) => {
    b.addEventListener('click', () => {
      const val = b.getAttribute('data-color');
      activeColor = activeColor === val ? '' : val;
      renderQuickChips();
      renderSearch();
    });
  });
}

function renderThumbHtml(item) {
  const thumb = thumbMap.get(item.id);
  if (thumb?.dataUrl) {
    return `<img class="bm-thumb" src="${thumb.dataUrl}" alt="" loading="lazy" />`;
  }
  return `<div class="bm-thumb"><img class="fav" src="${escapeHtml(getFaviconUrl(item.url, 32))}" alt="" loading="lazy" /></div>`;
}

function renderSearch() {
  const query = el('sp-query').value;
  const { results } = searchBookmarks(records, {
    query,
    filters: {
      space: activeSpace,
      color: activeColor || undefined
    },
    visualQueryFp: visualQuery?.fingerprint || null,
    visualThreshold: 22
  });

  const wrap = el('sp-search-results');
  if (results.length === 0) {
    wrap.innerHTML = '<div class="empty-state">No bookmarks match. Try clearing a filter or dropping a screenshot.</div>';
    return;
  }

  wrap.innerHTML = results.slice(0, 60).map((item) => `
    <article class="bm-card">
      <div class="bm-card-top">
        ${renderThumbHtml(item)}
        <div class="bm-info">
          <a class="bm-title" href="${escapeHtml(item.url)}" target="_blank" rel="noopener" data-open-id="${escapeHtml(item.id)}">${escapeHtml(item.title || item.domain)}</a>
          <div class="bm-sub">
            <span>${escapeHtml(item.domain)}</span>
            ${item.alias ? `<span class="badge badge-mono">bm ${escapeHtml(item.alias)}</span>` : ''}
            ${item.visualScore !== null ? `<span class="badge badge-success">${item.visualScore}% match</span>` : ''}
          </div>
        </div>
      </div>
      <div class="bm-actions">
        <span class="badge">${escapeHtml(capitalize(item.space))}</span>
        <span class="badge">${escapeHtml(capitalize(item.kind))}</span>
        ${(item.topics || []).slice(0, 1).map((t) => `<span class="badge">${escapeHtml(t)}</span>`).join('')}
        ${(item.visualFingerprint || item.faviconFingerprint)
          ? `<button type="button" class="btn btn-sm" data-sim-id="${escapeHtml(item.id)}">Similar</button>`
          : ''}
      </div>
    </article>
  `).join('');

  wrap.querySelectorAll('[data-open-id]').forEach((a) => {
    a.addEventListener('click', () => {
      recordVisit(a.getAttribute('data-open-id'));
    });
  });

  wrap.querySelectorAll('[data-sim-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = records.find((r) => r.id === btn.getAttribute('data-sim-id'));
      const fp = item?.visualFingerprint || item?.faviconFingerprint;
      if (!fp) return;
      const thumb = thumbMap.get(item.id);
      visualQuery = {
        dataUrl: thumb?.dataUrl || getFaviconUrl(item.url, 32),
        fingerprint: fp
      };
      showVisualBanner();
      renderSearch();
    });
  });
}

function showVisualBanner() {
  if (!visualQuery) {
    el('sp-visual-banner').classList.add('hidden');
    return;
  }
  el('sp-visual-thumb').src = visualQuery.dataUrl;
  el('sp-visual-colors').innerHTML = (visualQuery.fingerprint.swatches || [])
    .map((h) => `<span class="swatch-dot" style="background:${escapeHtml(h)}"></span>`).join('');
  el('sp-visual-banner').classList.remove('hidden');
}

async function applyImageSearch(fileOrBlob) {
  try {
    visualQuery = await processImageSource(fileOrBlob, 320, 200);
    showVisualBanner();
    switchTab('search');
    renderSearch();
  } catch (err) {
    showToast(`Image failed: ${err?.message || err}`);
  }
}

function renderInbox() {
  const items = records.filter((r) => r.status === 'inbox');
  const wrap = el('sp-inbox-list');
  if (items.length === 0) {
    wrap.innerHTML = '<div class="empty-state">Inbox Zero! Every bookmark is classified.</div>';
    return;
  }
  wrap.innerHTML = items.slice(0, 40).map((item) => `
    <article class="bm-card" data-inbox-card="${escapeHtml(item.id)}">
      <div class="bm-card-top">
        ${renderThumbHtml(item)}
        <div class="bm-info">
          <a class="bm-title" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${escapeHtml(item.title || item.domain)}</a>
          <div class="bm-sub">
            <span>${escapeHtml(item.domain)}</span>
            ${item.crypticTitle ? '<span class="badge badge-warn">Cryptic title</span>' : ''}
          </div>
        </div>
      </div>
      <div class="bm-select-row">
        <select data-field="space">
          ${['work', 'personal', 'family', 'projects'].map((sp) => `<option value="${sp}" ${item.space === sp ? 'selected' : ''}>${capitalize(sp)}</option>`).join('')}
        </select>
        <select data-field="kind">
          ${['app', 'dashboard', 'runbook', 'ticket', 'reference', 'reading'].map((k) => `<option value="${k}" ${item.kind === k ? 'selected' : ''}>${capitalize(k)}</option>`).join('')}
        </select>
      </div>
      <div class="bm-actions">
        <button type="button" class="btn btn-sm btn-primary" data-approve="${escapeHtml(item.id)}">Approve</button>
        <button type="button" class="btn btn-sm" data-archive="${escapeHtml(item.id)}">Archive</button>
      </div>
    </article>
  `).join('');

  wrap.querySelectorAll('[data-approve]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-approve');
      const card = wrap.querySelector(`[data-inbox-card="${id}"]`);
      const space = card.querySelector('[data-field="space"]').value;
      const kind = card.querySelector('[data-field="kind"]').value;
      await updateRecord(id, { space, kind, status: 'active', lastVerifiedAt: Date.now() });
      showToast('Approved');
      await reloadData();
    });
  });

  wrap.querySelectorAll('[data-archive]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await archiveRecord(btn.getAttribute('data-archive'));
      showToast('Archived');
      await reloadData();
    });
  });
}

function renderHubs() {
  const wrap = el('sp-hubs-list');
  if (hubs.length === 0) {
    wrap.innerHTML = '<div class="empty-state">No Hubs yet. Open the Full Hub to create curated link packs.</div>';
    return;
  }
  const byId = new Map(records.map((r) => [r.id, r]));
  wrap.innerHTML = hubs.map((hub) => {
    const members = (hub.memberIds || []).map((id) => byId.get(id)).filter(Boolean);
    return `
      <article class="bm-card">
        <div class="bm-title">${escapeHtml(hub.title)}</div>
        <div class="muted" style="font-size:12px">${escapeHtml(hub.description || `${members.length} linked bookmarks`)}</div>
        <div class="bm-actions">
          <span class="badge">${escapeHtml(capitalize(hub.space))}</span>
          <span class="badge">${members.length} links</span>
          <button type="button" class="btn btn-sm btn-primary" data-open-hub-id="${escapeHtml(hub.id)}">Open All</button>
        </div>
      </article>
    `;
  }).join('');

  wrap.querySelectorAll('[data-open-hub-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const hub = hubs.find((h) => h.id === btn.getAttribute('data-open-hub-id'));
      if (!hub) return;
      const byIdLocal = new Map(records.map((r) => [r.id, r]));
      const urls = (hub.memberIds || []).map((id) => byIdLocal.get(id)?.url).filter(Boolean);
      for (const url of urls.slice(0, 12)) {
        await chrome.tabs.create({ url, active: false });
      }
      showToast(`Opened ${Math.min(12, urls.length)} tabs`);
    });
  });
}

function renderReview() {
  const items = records.filter((r) => r.status === 'review_due' || (r.crypticTitle && r.status !== 'archived'));
  const wrap = el('sp-review-list');
  if (items.length === 0) {
    wrap.innerHTML = '<div class="empty-state">All bookmarks are fresh and clearly named.</div>';
    return;
  }
  wrap.innerHTML = items.slice(0, 40).map((item) => `
    <article class="bm-card">
      <div class="bm-card-top">
        ${renderThumbHtml(item)}
        <div class="bm-info">
          <a class="bm-title" href="${escapeHtml(item.url)}" target="_blank" rel="noopener">${escapeHtml(item.title || item.domain)}</a>
          <div class="bm-sub">
            ${item.status === 'review_due' ? '<span class="badge badge-warn">TTL expired</span>' : ''}
            ${item.crypticTitle ? '<span class="badge badge-danger">Cryptic title</span>' : ''}
          </div>
        </div>
      </div>
      <div class="bm-actions">
        <button type="button" class="btn btn-sm btn-primary" data-verify="${escapeHtml(item.id)}">Verify (+TTL)</button>
        <button type="button" class="btn btn-sm" data-archive="${escapeHtml(item.id)}">Archive</button>
      </div>
    </article>
  `).join('');

  wrap.querySelectorAll('[data-verify]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await verifyRecord(btn.getAttribute('data-verify'));
      showToast('Verified and reset TTL');
      await reloadData();
    });
  });
  wrap.querySelectorAll('[data-archive]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await archiveRecord(btn.getAttribute('data-archive'));
      showToast('Archived');
      await reloadData();
    });
  });
}

function renderAll() {
  renderQuickChips();
  renderSearch();
  renderInbox();
  renderHubs();
  renderReview();
}

function switchTab(name) {
  document.querySelectorAll('.sp-tab').forEach((t) => {
    t.classList.toggle('active', t.getAttribute('data-tab') === name);
  });
  document.querySelectorAll('.sp-section').forEach((sec) => {
    sec.classList.toggle('hidden', sec.id !== `tab-${name}`);
  });
}

document.querySelectorAll('.sp-tab').forEach((tab) => {
  tab.addEventListener('click', () => switchTab(tab.getAttribute('data-tab')));
});

el('sp-query').addEventListener('input', debounce(renderSearch, 90));
el('btn-img-upload').addEventListener('click', () => el('sp-img-input').click());
el('sp-img-input').addEventListener('change', (ev) => {
  const file = ev.target.files?.[0];
  if (file) applyImageSearch(file);
  ev.target.value = '';
});
el('btn-clear-visual').addEventListener('click', () => {
  visualQuery = null;
  showVisualBanner();
  renderSearch();
});

// Drag-and-drop or paste image anywhere inside the side panel
const dropzone = el('sp-dropzone');
dropzone.addEventListener('dragover', (ev) => {
  ev.preventDefault();
  dropzone.classList.add('drop-active');
});
dropzone.addEventListener('dragleave', () => dropzone.classList.remove('drop-active'));
dropzone.addEventListener('drop', (ev) => {
  ev.preventDefault();
  dropzone.classList.remove('drop-active');
  const file = extractFirstImageFile(ev.dataTransfer);
  if (file) applyImageSearch(file);
});
window.addEventListener('paste', (ev) => {
  const file = extractFirstImageFile(ev.clipboardData);
  if (file) {
    ev.preventDefault();
    applyImageSearch(file);
  }
});

el('btn-open-hub').addEventListener('click', async () => {
  await chrome.tabs.create({ url: chrome.runtime.getURL('manager/manager.html') });
});

el('btn-run-sweep').addEventListener('click', async () => {
  const res = await runTtlSweep();
  showToast(`Sweep done: ${res.flagged} marked Review Due`);
  await reloadData();
});

el('btn-save-tab').addEventListener('click', async () => {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab?.url) return;
    const { rules } = await getStorageBundle();
    const cls = classifyBookmark({ title: tab.title || '', url: tab.url, folderPath: '' }, rules);
    const folderId = await ensureSpaceFolder(cls.space === 'inbox' ? 'Inbox' : cls.space);
    const created = await chrome.bookmarks.create({
      parentId: folderId || '1',
      title: tab.title || tab.url,
      url: tab.url
    });
    await syncWithNativeBookmarks();
    await updateRecord(created.id, {
      alias: cls.crypticTitle ? '' : suggestAlias(tab.title || '', tab.url),
      space: cls.space,
      kind: cls.kind,
      topics: cls.topics,
      tags: cls.tags,
      ttlDays: cls.ttlDays,
      status: cls.status
    });
    // Best-effort snapshot if permitted
    try {
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: 'jpeg', quality: 60 });
      if (dataUrl) {
        const media = await processImageSource(dataUrl, 320, 200);
        await putThumbnail(created.id, media);
        await updateRecord(created.id, { hasThumbnail: true, visualFingerprint: media.fingerprint });
      }
    } catch {
      // Optional snapshot skipped when host permission absent.
    }
    showToast('Tab saved');
    await reloadData();
  } catch (err) {
    showToast(`Save failed: ${err?.message || err}`);
  }
});

chrome.storage.onChanged.addListener(() => {
  reloadData();
});

async function init() {
  await syncWithNativeBookmarks();
  await reloadData();
}

init().catch((err) => showToast(`Init error: ${err?.message || err}`));
