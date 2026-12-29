import { COLOR_NAMES, COLOR_SWATCH_HEX, DEFAULT_TTL_DAYS, STORAGE_KEYS } from '../shared/constants.js';
import {
  archiveRecord,
  bulkUpdateRecords,
  deleteHub,
  getStorageBundle,
  recordVisit,
  removeBookmarkCompletely,
  restoreRecord,
  runTtlSweep,
  saveHubs,
  saveRules,
  saveSettings,
  syncWithNativeBookmarks,
  updateRecord,
  upsertHub,
  verifyRecord
} from '../shared/storage.js';
import { applyTableFilterAndSort, searchBookmarks } from '../shared/search-engine.js';
import { isHttpUrl } from '../shared/url-utils.js';
import {
  exportToJson,
  exportToMarkdown,
  exportToNetscapeHtml,
  parseJsonImport
} from '../shared/export-import.js';
import {
  deleteThumbnail,
  fingerprintFaviconUrl,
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
  formatRelativeDate,
  getFaviconUrl,
  triggerTextDownload
} from '../shared/ui-helpers.js';

const el = (id) => document.getElementById(id);

let records = [];
let hubs = [];
let rules = [];
let settings = { theme: 'auto', defaultView: 'gallery', visualThreshold: 22 };
let thumbMap = new Map();
let viewMode = 'gallery';
let healthOpen = false;
let pendingCardUploadId = null;
let editingPendingMedia = null;
let editingClearImage = false;
let visualQuery = null;

const filters = {
  space: 'all',
  hubId: '',
  topic: '',
  domain: '',
  kind: 'all',
  color: '',
  status: 'all',
  onlyDuplicates: false,
  onlyCryptic: false,
  onlyWithImage: false
};

const tableSort = { key: '', dir: 'asc' };
const tableFilters = {
  title: '',
  domain: '',
  alias: '',
  space: 'all',
  kind: 'all',
  topics: '',
  status: 'all'
};

function hasActiveTableFilters() {
  return Boolean(
    tableFilters.title.trim() ||
    tableFilters.domain.trim() ||
    tableFilters.alias.trim() ||
    tableFilters.space !== 'all' ||
    tableFilters.kind !== 'all' ||
    tableFilters.topics.trim() ||
    tableFilters.status !== 'all'
  );
}

function clearTableFilters() {
  tableFilters.title = '';
  tableFilters.domain = '';
  tableFilters.alias = '';
  tableFilters.space = 'all';
  tableFilters.kind = 'all';
  tableFilters.topics = '';
  tableFilters.status = 'all';
}

function showToast(msg) {
  const t = el('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => t.classList.add('hidden'), 2200);
}

async function reloadAll(doSync = false) {
  const bundle = doSync ? await syncWithNativeBookmarks() : await getStorageBundle();
  records = Object.values(bundle.records);
  hubs = bundle.hubs;
  rules = bundle.rules;
  settings = bundle.settings;
  applyTheme(settings.theme);
  try {
    thumbMap = await getAllThumbnailsMap();
  } catch {
    thumbMap = new Map();
  }
  render();
  if (healthOpen) renderHealth();
}

function setHealthOpen(open) {
  healthOpen = Boolean(open);
  el('health-panel').classList.toggle('hidden', !healthOpen);
  el('results-container').classList.toggle('hidden', healthOpen);
  const btn = el('btn-health');
  btn.classList.toggle('active', healthOpen);
  btn.setAttribute('aria-pressed', String(healthOpen));
  if (healthOpen) renderHealth();
}

function syncViewButtons() {
  const isGallery = viewMode === 'gallery';
  const btnG = el('btn-view-gallery');
  const btnT = el('btn-view-table');
  btnG.classList.toggle('active', isGallery);
  btnG.setAttribute('aria-pressed', String(isGallery));
  btnT.classList.toggle('active', !isGallery);
  btnT.setAttribute('aria-pressed', String(!isGallery));
}

async function setViewMode(nextMode, persist = true) {
  viewMode = nextMode === 'table' ? 'table' : 'gallery';
  if (healthOpen) setHealthOpen(false);
  syncViewButtons();
  render();
  if (persist) {
    settings = await saveSettings({ defaultView: viewMode });
  }
}

function resetFilters() {
  if (healthOpen) setHealthOpen(false);
  filters.space = 'all';
  filters.hubId = '';
  filters.topic = '';
  filters.domain = '';
  filters.kind = 'all';
  filters.color = '';
  filters.status = 'all';
  filters.onlyDuplicates = false;
  filters.onlyCryptic = false;
  filters.onlyWithImage = false;
  clearTableFilters();
  tableSort.key = '';
  tableSort.dir = 'asc';
  const existingTable = el('results-container').querySelector('table.bm-table');
  if (existingTable) syncTableHeaderState(existingTable, true);
  el('omni-search').value = '';
  visualQuery = null;
  updateVisualBanner();
  render();
}

function hasActiveFilter() {
  return Boolean(
    filters.space !== 'all' ||
    filters.hubId ||
    filters.topic ||
    filters.domain ||
    filters.kind !== 'all' ||
    filters.color ||
    filters.status !== 'all' ||
    filters.onlyDuplicates ||
    filters.onlyCryptic ||
    filters.onlyWithImage ||
    hasActiveTableFilters() ||
    el('omni-search').value.trim() ||
    visualQuery
  );
}

function renderActiveChips() {
  const chips = [];
  if (filters.space !== 'all') chips.push({ key: 'space', label: `Space: ${capitalize(filters.space)}` });
  if (filters.hubId) {
    const h = hubs.find((x) => x.id === filters.hubId);
    chips.push({ key: 'hubId', label: `Hub: ${h?.title || filters.hubId}` });
  }
  if (filters.topic) chips.push({ key: 'topic', label: `Topic: ${filters.topic}` });
  if (filters.domain) chips.push({ key: 'domain', label: `Domain: ${filters.domain}` });
  if (filters.kind !== 'all') chips.push({ key: 'kind', label: `Kind: ${capitalize(filters.kind)}` });
  if (filters.color) chips.push({ key: 'color', label: `Color: ${capitalize(filters.color)}` });
  if (filters.status !== 'all') chips.push({ key: 'status', label: `Status: ${capitalize(filters.status)}` });
  if (filters.onlyDuplicates) chips.push({ key: 'onlyDuplicates', label: 'Duplicates' });
  if (filters.onlyCryptic) chips.push({ key: 'onlyCryptic', label: 'Cryptic Titles' });
  if (filters.onlyWithImage) chips.push({ key: 'onlyWithImage', label: 'Has Image' });

  el('active-filter-chips').innerHTML = chips.map((c) => `
    <span class="badge">${escapeHtml(c.label)} <button type="button" data-clear-chip="${c.key}" class="btn-chip-x" style="border:0;background:transparent;cursor:pointer;padding:0 2px;">&times;</button></span>
  `).join('');

  el('active-filter-chips').querySelectorAll('[data-clear-chip]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-clear-chip');
      if (key === 'space' || key === 'kind' || key === 'status') filters[key] = 'all';
      else if (key.startsWith('only')) filters[key] = false;
      else filters[key] = '';
      render();
    });
  });

  el('btn-clear-filters').classList.toggle('hidden', !hasActiveFilter());
}

function renderSidebar(facets) {
  // Spaces
  const spaceOrder = ['all', 'work', 'personal', 'family', 'projects', 'inbox'];
  const spaceMap = new Map(facets.spaces.map((s) => [s.value, s.count]));
  el('facet-spaces').innerHTML = spaceOrder.map((sp) => {
    const count = sp === 'all' ? records.length : (spaceMap.get(sp) || 0);
    return `
      <button type="button" class="facet-btn ${filters.space === sp ? 'active' : ''}" data-f-space="${sp}">
        <span class="facet-label">${capitalize(sp)}</span>
        <span class="badge">${count}</span>
      </button>
    `;
  }).join('');

  // Hubs
  el('facet-hubs').innerHTML = hubs.length === 0
    ? '<div class="muted" style="padding:3px 7px;font-size:12px;">No Hubs yet</div>'
    : hubs.map((h) => `
      <button type="button" class="facet-btn ${filters.hubId === h.id ? 'active' : ''}" data-f-hub="${escapeHtml(h.id)}">
        <span class="facet-label">${escapeHtml(h.title)}</span>
        <span class="badge">${(h.memberIds || []).length}</span>
      </button>
    `).join('');

  // Topics
  el('facet-topics').innerHTML = facets.topics.slice(0, 14).map((t) => `
    <button type="button" class="facet-btn ${filters.topic === t.value ? 'active' : ''}" data-f-topic="${escapeHtml(t.value)}">
      <span class="facet-label">${escapeHtml(t.value)}</span>
      <span class="badge">${t.count}</span>
    </button>
  `).join('');

  // Domains
  el('facet-domains').innerHTML = facets.domains.slice(0, 14).map((d) => `
    <button type="button" class="facet-btn ${filters.domain === d.value ? 'active' : ''}" data-f-domain="${escapeHtml(d.value)}">
      <span class="facet-label">
        <img src="${escapeHtml(getFaviconUrl(`https://${d.value}`, 16))}" width="14" height="14" alt="" loading="lazy" />
        <span>${escapeHtml(d.value)}</span>
      </span>
      <span class="badge">${d.count}</span>
    </button>
  `).join('');

  // Kinds
  const kindOrder = ['all', 'app', 'dashboard', 'runbook', 'ticket', 'reference', 'reading', 'unclassified'];
  const kindMap = new Map(facets.kinds.map((k) => [k.value, k.count]));
  el('facet-kinds').innerHTML = kindOrder.map((k) => {
    const count = k === 'all' ? records.length : (kindMap.get(k) || 0);
    if (k !== 'all' && count === 0) return '';
    return `
      <button type="button" class="facet-btn ${filters.kind === k ? 'active' : ''}" data-f-kind="${k}">
        <span class="facet-label">${capitalize(k)}</span>
        <span class="badge">${count}</span>
      </button>
    `;
  }).join('');

  // Colors
  const colorCountMap = new Map(facets.colors.map((c) => [c.value, c.count]));
  el('facet-colors').innerHTML = COLOR_NAMES.map((c) => {
    const count = colorCountMap.get(c) || 0;
    return `
      <button type="button" class="color-pill ${filters.color === c ? 'active' : ''}" data-f-color="${c}"
        style="background:${COLOR_SWATCH_HEX[c]}"
        title="${capitalize(c)} (${count})"></button>
    `;
  }).join('');

  // Health shortcuts
  const statusMap = new Map(facets.statuses.map((s) => [s.value, s.count]));
  el('facet-health').innerHTML = `
    <button type="button" class="facet-btn ${filters.status === 'review_due' ? 'active' : ''}" data-f-status="review_due">
      <span class="facet-label">Review Due</span><span class="badge badge-warn">${statusMap.get('review_due') || 0}</span>
    </button>
    <button type="button" class="facet-btn ${filters.onlyDuplicates ? 'active' : ''}" data-f-toggle="onlyDuplicates">
      <span class="facet-label">Duplicates</span><span class="badge badge-danger">${facets.duplicatesCount}</span>
    </button>
    <button type="button" class="facet-btn ${filters.onlyCryptic ? 'active' : ''}" data-f-toggle="onlyCryptic">
      <span class="facet-label">Cryptic Titles</span><span class="badge">${facets.crypticCount}</span>
    </button>
    <button type="button" class="facet-btn ${filters.onlyWithImage ? 'active' : ''}" data-f-toggle="onlyWithImage">
      <span class="facet-label">Has Visual Image</span><span class="badge">${facets.withImageCount}</span>
    </button>
    <button type="button" class="facet-btn ${filters.status === 'archived' ? 'active' : ''}" data-f-status="archived">
      <span class="facet-label">Archived</span><span class="badge">${statusMap.get('archived') || 0}</span>
    </button>
  `;

  // Wire sidebar clicks (automatically return from Health panel to results)
  const applyFacetAndShow = (fn) => {
    if (healthOpen) setHealthOpen(false);
    fn();
    render();
  };
  el('mh-sidebar').querySelectorAll('[data-f-space]').forEach((b) => {
    b.addEventListener('click', () => applyFacetAndShow(() => { filters.space = b.getAttribute('data-f-space'); }));
  });
  el('mh-sidebar').querySelectorAll('[data-f-hub]').forEach((b) => {
    b.addEventListener('click', () => applyFacetAndShow(() => {
      const id = b.getAttribute('data-f-hub');
      filters.hubId = filters.hubId === id ? '' : id;
    }));
  });
  el('mh-sidebar').querySelectorAll('[data-f-topic]').forEach((b) => {
    b.addEventListener('click', () => applyFacetAndShow(() => {
      const v = b.getAttribute('data-f-topic');
      filters.topic = filters.topic === v ? '' : v;
    }));
  });
  el('mh-sidebar').querySelectorAll('[data-f-domain]').forEach((b) => {
    b.addEventListener('click', () => applyFacetAndShow(() => {
      const v = b.getAttribute('data-f-domain');
      filters.domain = filters.domain === v ? '' : v;
    }));
  });
  el('mh-sidebar').querySelectorAll('[data-f-kind]').forEach((b) => {
    b.addEventListener('click', () => applyFacetAndShow(() => { filters.kind = b.getAttribute('data-f-kind'); }));
  });
  el('mh-sidebar').querySelectorAll('[data-f-color]').forEach((b) => {
    b.addEventListener('click', () => applyFacetAndShow(() => {
      const v = b.getAttribute('data-f-color');
      filters.color = filters.color === v ? '' : v;
    }));
  });
  el('mh-sidebar').querySelectorAll('[data-f-status]').forEach((b) => {
    b.addEventListener('click', () => applyFacetAndShow(() => {
      const v = b.getAttribute('data-f-status');
      filters.status = filters.status === v ? 'all' : v;
    }));
  });
  el('mh-sidebar').querySelectorAll('[data-f-toggle]').forEach((b) => {
    b.addEventListener('click', () => applyFacetAndShow(() => {
      const key = b.getAttribute('data-f-toggle');
      filters[key] = !filters[key];
    }));
  });
}

function renderCardMedia(item) {
  const thumb = thumbMap.get(item.id);
  const swatches = item.visualFingerprint?.swatches || item.faviconFingerprint?.swatches || [];
  const stripColor = swatches[0] || '#94a3b8';
  const matchPill = item.visualScore !== null
    ? `<span class="g-match-pill">${item.visualScore}% match</span>`
    : '';

  if (thumb?.dataUrl) {
    return `
      <div class="g-media">
        <img class="cover" src="${thumb.dataUrl}" alt="" loading="lazy" />
        ${matchPill}
      </div>
    `;
  }

  return `
    <div class="g-media">
      <div class="g-media-strip" style="background:${escapeHtml(stripColor)}"></div>
      <div class="g-media-placeholder">
        <img src="${escapeHtml(getFaviconUrl(item.url, 32))}" width="32" height="32" alt="" loading="lazy" />
        <div class="swatch-strip">${swatches.map((h) => `<span class="swatch-dot" style="background:${escapeHtml(h)}"></span>`).join('')}</div>
      </div>
      ${matchPill}
    </div>
  `;
}

function renderStatusBadge(item) {
  if (item.status === 'review_due') return '<span class="badge badge-warn">Review Due</span>';
  if (item.status === 'archived') return '<span class="badge">Archived</span>';
  if (item.status === 'inbox') return '<span class="badge">Inbox</span>';
  return '<span class="badge badge-success">Active</span>';
}

function ensureTableShell(wrap) {
  let table = wrap.querySelector('table.bm-table');
  if (table) return table;

  const cols = [
    { key: 'title', label: 'Title' },
    { key: 'domain', label: 'Domain' },
    { key: 'alias', label: 'Alias' },
    { key: 'space', label: 'Space' },
    { key: 'kind', label: 'Kind' },
    { key: 'topics', label: 'Topics' },
    { key: 'status', label: 'Status' },
    { key: 'updated', label: 'Updated' }
  ];

  wrap.innerHTML = `
    <div class="table-wrap">
      <table class="bm-table">
        <thead>
          <tr class="sort-header-row">
            ${cols.map((c) => `
              <th data-sort-col="${c.key}" aria-sort="none">
                <button type="button" class="th-sort-btn" data-sort-key="${c.key}">
                  <span>${c.label}</span>
                  <span class="sort-ind" aria-hidden="true">&#8645;</span>
                </button>
              </th>
            `).join('')}
            <th>Actions</th>
          </tr>
          <tr class="col-filter-row">
            <th><input type="search" class="col-filter-input" data-col-filter="title" placeholder="Filter title..." aria-label="Filter by title" /></th>
            <th><input type="search" class="col-filter-input" data-col-filter="domain" placeholder="Filter domain..." aria-label="Filter by domain" /></th>
            <th><input type="search" class="col-filter-input" data-col-filter="alias" placeholder="Filter alias..." aria-label="Filter by alias" /></th>
            <th>
              <select class="col-filter-select" data-col-filter="space" aria-label="Filter by space">
                <option value="all">All</option>
                <option value="work">Work</option>
                <option value="personal">Personal</option>
                <option value="family">Family</option>
                <option value="projects">Projects</option>
                <option value="inbox">Inbox</option>
              </select>
            </th>
            <th>
              <select class="col-filter-select" data-col-filter="kind" aria-label="Filter by kind">
                <option value="all">All</option>
                <option value="app">App</option>
                <option value="dashboard">Dashboard</option>
                <option value="runbook">Runbook</option>
                <option value="ticket">Ticket</option>
                <option value="reference">Reference</option>
                <option value="reading">Reading</option>
                <option value="unclassified">Unclassified</option>
              </select>
            </th>
            <th><input type="search" class="col-filter-input" data-col-filter="topics" placeholder="Filter topic/tag..." aria-label="Filter by topic or tag" /></th>
            <th>
              <select class="col-filter-select" data-col-filter="status" aria-label="Filter by status">
                <option value="all">All</option>
                <option value="active">Active</option>
                <option value="inbox">Inbox</option>
                <option value="review_due">Review Due</option>
                <option value="archived">Archived</option>
              </select>
            </th>
            <th class="muted" style="font-size:12px;">&mdash;</th>
            <th><button type="button" id="btn-clear-table-filters" class="btn btn-sm">Clear</button></th>
          </tr>
        </thead>
        <tbody></tbody>
      </table>
    </div>
  `;

  table = wrap.querySelector('table.bm-table');

  // Sort header click cycles: none -> asc -> desc -> none.
  table.querySelectorAll('.th-sort-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-sort-key');
      if (tableSort.key !== key) {
        tableSort.key = key;
        tableSort.dir = 'asc';
      } else if (tableSort.dir === 'asc') {
        tableSort.dir = 'desc';
      } else {
        tableSort.key = '';
        tableSort.dir = 'asc';
      }
      render();
    });
  });

  // Column filter listeners wired once so inputs keep focus while typing.
  table.querySelectorAll('[data-col-filter]').forEach((ctrl) => {
    const key = ctrl.getAttribute('data-col-filter');
    const eventName = ctrl.tagName === 'SELECT' ? 'change' : 'input';
    ctrl.addEventListener(eventName, () => {
      tableFilters[key] = ctrl.value;
      render();
    });
  });

  table.querySelector('#btn-clear-table-filters').addEventListener('click', () => {
    clearTableFilters();
    tableSort.key = '';
    tableSort.dir = 'asc';
    syncTableHeaderState(table, true);
    render();
  });

  return table;
}

function syncTableHeaderState(table, forceSyncInputs = false) {
  table.querySelectorAll('th[data-sort-col]').forEach((th) => {
    const col = th.getAttribute('data-sort-col');
    const ind = th.querySelector('.sort-ind');
    if (tableSort.key === col) {
      th.setAttribute('aria-sort', tableSort.dir === 'asc' ? 'ascending' : 'descending');
      th.classList.add('sort-active');
      if (ind) ind.textContent = tableSort.dir === 'asc' ? '▲' : '▼';
    } else {
      th.setAttribute('aria-sort', 'none');
      th.classList.remove('sort-active');
      if (ind) ind.textContent = '⇅';
    }
  });

  table.querySelectorAll('[data-col-filter]').forEach((ctrl) => {
    const key = ctrl.getAttribute('data-col-filter');
    if ((forceSyncInputs || document.activeElement !== ctrl) && ctrl.value !== tableFilters[key]) {
      ctrl.value = tableFilters[key];
    }
  });

  const clearBtn = table.querySelector('#btn-clear-table-filters');
  if (clearBtn) {
    clearBtn.disabled = !hasActiveTableFilters() && !tableSort.key;
  }
}

function renderResults(results) {
  const wrap = el('results-container');

  if (viewMode === 'gallery') {
    el('results-count').textContent = String(results.length);
    if (results.length === 0) {
      wrap.innerHTML = `<div class="empty-state">No bookmarks match your filters. Try clearing filters, running "Index Icons", or dropping a different image.</div>`;
      return;
    }

    wrap.innerHTML = `<div class="gallery-grid">${results.map((item) => `
      <article class="g-card">
        ${renderCardMedia(item)}
        <div class="g-body">
          <a class="g-title" href="${escapeHtml(item.url)}" target="_blank" rel="noopener" data-open="${escapeHtml(item.id)}">${escapeHtml(item.title || item.domain)}</a>
          <div class="g-domain-row">
            <img src="${escapeHtml(getFaviconUrl(item.url, 16))}" width="14" height="14" alt="" loading="lazy" />
            <span class="domain">${escapeHtml(item.domain)}</span>
            ${item.alias ? `<span class="badge badge-mono">bm ${escapeHtml(item.alias)}</span>` : ''}
          </div>
          <div class="g-badges">
            ${renderStatusBadge(item)}
            <span class="badge">${escapeHtml(capitalize(item.space))}</span>
            <span class="badge">${escapeHtml(capitalize(item.kind))}</span>
            ${item.isDuplicate ? '<span class="badge badge-danger">Dup</span>' : ''}
            ${item.crypticTitle ? '<span class="badge badge-warn">Short title</span>' : ''}
            ${(item.topics || []).slice(0, 2).map((t) => `<span class="badge">${escapeHtml(t)}</span>`).join('')}
          </div>
          ${item.note ? `<div class="g-note">${escapeHtml(item.note)}</div>` : ''}
          <div class="g-footer">
            <span class="muted" style="font-size:12px">${formatRelativeDate(item.lastVisitedAt || item.dateAdded)}</span>
            <div class="g-actions">
              ${(item.visualFingerprint || item.faviconFingerprint)
                ? `<button type="button" class="btn btn-sm" data-similar="${escapeHtml(item.id)}" title="Find visually similar bookmarks">Similar</button>`
                : ''}
              <button type="button" class="btn btn-sm" data-upload-img="${escapeHtml(item.id)}" title="Add cover image">Img</button>
              <button type="button" class="btn btn-sm" data-edit="${escapeHtml(item.id)}">Edit</button>
              ${item.status === 'archived'
                ? `<button type="button" class="btn btn-sm" data-restore="${escapeHtml(item.id)}">Restore</button>`
                : `<button type="button" class="btn btn-sm" data-archive="${escapeHtml(item.id)}">Archive</button>`}
            </div>
          </div>
        </div>
      </article>
    `).join('')}</div>`;
  } else {
    const tableRows = applyTableFilterAndSort(results, {
      columnFilters: tableFilters,
      sortKey: tableSort.key,
      sortDir: tableSort.dir
    });
    el('results-count').textContent = tableRows.length === results.length
      ? String(tableRows.length)
      : `${tableRows.length} of ${results.length}`;

    const table = ensureTableShell(wrap);
    syncTableHeaderState(table);
    const tbody = table.querySelector('tbody');

    if (tableRows.length === 0) {
      tbody.innerHTML = `<tr class="empty-row"><td colspan="9">No bookmarks match the column filters. Click Clear to reset table filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = tableRows.map((item) => `
      <tr>
        <td>
          <div class="g-domain-row">
            <img src="${escapeHtml(getFaviconUrl(item.url, 16))}" width="14" height="14" alt="" loading="lazy" />
            <a href="${escapeHtml(item.url)}" target="_blank" rel="noopener" data-open="${escapeHtml(item.id)}">${escapeHtml(item.title || item.domain)}</a>
            ${item.visualScore !== null ? `<span class="badge badge-success">${item.visualScore}%</span>` : ''}
          </div>
        </td>
        <td class="mono">${escapeHtml(item.domain)}</td>
        <td class="mono">${item.alias ? `bm ${escapeHtml(item.alias)}` : '&mdash;'}</td>
        <td>${escapeHtml(capitalize(item.space))}</td>
        <td>${escapeHtml(capitalize(item.kind))}</td>
        <td>${escapeHtml((item.topics || []).join(', '))}</td>
        <td>${renderStatusBadge(item)}</td>
        <td class="muted">${formatRelativeDate(item.lastVisitedAt || item.dateLastUsed || item.dateAdded)}</td>
        <td>
          <div class="g-actions">
            ${(item.visualFingerprint || item.faviconFingerprint)
              ? `<button type="button" class="btn btn-sm" data-similar="${escapeHtml(item.id)}">Similar</button>`
              : ''}
            <button type="button" class="btn btn-sm" data-upload-img="${escapeHtml(item.id)}" title="Add cover image">Img</button>
            <button type="button" class="btn btn-sm" data-edit="${escapeHtml(item.id)}">Edit</button>
            ${item.status === 'review_due'
              ? `<button type="button" class="btn btn-sm btn-primary" data-verify="${escapeHtml(item.id)}">Verify</button>`
              : ''}
            ${item.status === 'archived'
              ? `<button type="button" class="btn btn-sm" data-restore="${escapeHtml(item.id)}">Restore</button>`
              : `<button type="button" class="btn btn-sm" data-archive="${escapeHtml(item.id)}">Archive</button>`}
          </div>
        </td>
      </tr>
    `).join('');
  }

  wrap.querySelectorAll('[data-open]').forEach((a) => {
    a.addEventListener('click', () => recordVisit(a.getAttribute('data-open')));
  });
  wrap.querySelectorAll('[data-edit]').forEach((b) => {
    b.addEventListener('click', () => openEditModal(b.getAttribute('data-edit')));
  });
  wrap.querySelectorAll('[data-similar]').forEach((b) => {
    b.addEventListener('click', () => startSimilarFromBookmark(b.getAttribute('data-similar')));
  });
  wrap.querySelectorAll('[data-upload-img]').forEach((b) => {
    b.addEventListener('click', () => {
      pendingCardUploadId = b.getAttribute('data-upload-img');
      el('card-img-input').click();
    });
  });
  wrap.querySelectorAll('[data-verify]').forEach((b) => {
    b.addEventListener('click', async () => {
      await verifyRecord(b.getAttribute('data-verify'));
      showToast('Verified and reset TTL');
      await reloadAll();
    });
  });
  wrap.querySelectorAll('[data-archive]').forEach((b) => {
    b.addEventListener('click', async () => {
      await archiveRecord(b.getAttribute('data-archive'));
      showToast('Moved to Archive');
      await reloadAll();
    });
  });
  wrap.querySelectorAll('[data-restore]').forEach((b) => {
    b.addEventListener('click', async () => {
      await restoreRecord(b.getAttribute('data-restore'));
      showToast('Restored to Active');
      await reloadAll();
    });
  });
}

function render() {
  const query = el('omni-search').value;
  const threshold = Number(el('visual-threshold').value || 22);
  const { results, facets } = searchBookmarks(records, {
    query,
    filters,
    visualQueryFp: visualQuery?.fingerprint || null,
    visualThreshold: threshold
  });
  renderSidebar(facets);
  renderActiveChips();
  renderResults(results);
}

function updateVisualBanner() {
  const banner = el('visual-banner');
  if (!visualQuery) {
    banner.classList.add('hidden');
    return;
  }
  el('visual-query-img').src = visualQuery.dataUrl;
  el('visual-query-swatches').innerHTML = (visualQuery.fingerprint.swatches || [])
    .map((h) => `<span class="swatch-dot" style="background:${escapeHtml(h)}" title="${escapeHtml(h)}"></span>`).join('')
    + `<span class="muted">${escapeHtml((visualQuery.fingerprint.colors || []).join(', '))}</span>`;
  banner.classList.remove('hidden');
}

async function applyImageSearch(source) {
  try {
    visualQuery = await processImageSource(source, 320, 200);
    setHealthOpen(false);
    updateVisualBanner();
    render();
    showToast('Visual similarity search active');
  } catch (err) {
    showToast(`Could not process image: ${err?.message || err}`);
  }
}

function startSimilarFromBookmark(id) {
  const item = records.find((r) => r.id === id);
  const fp = item?.visualFingerprint || item?.faviconFingerprint;
  if (!fp) return;
  const thumb = thumbMap.get(id);
  visualQuery = {
    dataUrl: thumb?.dataUrl || getFaviconUrl(item.url, 32),
    fingerprint: fp
  };
  setHealthOpen(false);
  updateVisualBanner();
  render();
}

// ---------- HEALTH & CLEANUP PANEL ----------
function renderHealth() {
  // Bulk folder list
  const folders = [...new Set(records.map((r) => r.folderPath).filter(Boolean))].sort();
  el('bulk-folder').innerHTML = folders.length
    ? folders.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('')
    : '<option value="">No folders</option>';

  // Duplicate groups
  const groups = new Map();
  for (const r of records) {
    if (!r.canonicalHash) continue;
    if (!groups.has(r.canonicalHash)) groups.set(r.canonicalHash, []);
    groups.get(r.canonicalHash).push(r);
  }
  const dupGroups = [...groups.entries()].filter(([, list]) => list.length > 1);
  el('dup-group-count').textContent = String(dupGroups.length);
  el('dup-groups').innerHTML = dupGroups.length === 0
    ? '<div class="muted">No duplicate URLs found.</div>'
    : dupGroups.map(([hash, list]) => `
      <div class="dup-group">
        <div class="dup-item">
          <strong class="mono">${escapeHtml(list[0].domain)}</strong>
          <button type="button" class="btn btn-sm btn-primary" data-merge-hash="${hash}">Merge (${list.length} &rarr; 1)</button>
        </div>
        ${list.map((it) => `
          <div class="dup-item muted">
            <span>${escapeHtml(it.title || it.url)} <span class="mono">(${escapeHtml(it.folderPath || 'root')})</span></span>
            <span>${escapeHtml(it.space)}</span>
          </div>
        `).join('')}
      </div>
    `).join('');

  el('dup-groups').querySelectorAll('[data-merge-hash]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const hash = btn.getAttribute('data-merge-hash');
      const list = groups.get(hash) || [];
      if (list.length < 2) return;
      const [keep, ...extras] = list;
      const mergedTopics = [...new Set(list.flatMap((x) => x.topics || []))];
      const mergedTags = [...new Set(list.flatMap((x) => x.tags || []))];
      const mergedNotes = list.map((x) => x.note).filter(Boolean).join(' | ');
      await updateRecord(keep.id, {
        topics: mergedTopics,
        tags: mergedTags,
        note: mergedNotes
      });
      for (const extra of extras) {
        await removeBookmarkCompletely(extra.id);
      }
      showToast(`Merged ${extras.length} duplicate(s)`);
      await reloadAll(true);
    });
  });

  // Cryptic titles
  const cryptic = records.filter((r) => r.crypticTitle && r.status !== 'archived');
  el('cryptic-list-count').textContent = String(cryptic.length);
  el('cryptic-list').innerHTML = cryptic.length === 0
    ? '<div class="muted">No cryptic titles found.</div>'
    : cryptic.slice(0, 30).map((it) => `
      <div class="cryptic-row" data-cryptic-row="${escapeHtml(it.id)}">
        <span class="badge badge-warn">${escapeHtml(it.title || '(empty)')}</span>
        <input type="text" placeholder="Enter a clear title for ${escapeHtml(it.domain)}" value="" />
        <button type="button" class="btn btn-sm btn-primary" data-rename-id="${escapeHtml(it.id)}">Rename</button>
      </div>
    `).join('');

  el('cryptic-list').querySelectorAll('[data-rename-id]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-rename-id');
      const row = el('cryptic-list').querySelector(`[data-cryptic-row="${id}"]`);
      const nextTitle = row.querySelector('input').value.trim();
      if (!nextTitle) return;
      await chrome.bookmarks.update(id, { title: nextTitle });
      await updateRecord(id, { title: nextTitle, status: 'active' });
      showToast('Title updated');
      await reloadAll(true);
    });
  });

  updateAuditPermissionUi();
}

async function updateAuditPermissionUi() {
  const has = await chrome.permissions.contains({ origins: ['https://*/*', 'http://*/*'] });
  el('btn-revoke-audit').classList.toggle('hidden', !has);
}

async function indexAllFavicons() {
  const statusEl = el('index-progress');
  const httpItems = records.filter((r) => isHttpUrl(r.url));
  let done = 0;
  let updated = 0;
  showToast(`Indexing ${httpItems.length} icons...`);

  const batchSize = 8;
  for (let i = 0; i < httpItems.length; i += batchSize) {
    const slice = httpItems.slice(i, i + batchSize);
    await Promise.all(slice.map(async (item) => {
      const fp = await fingerprintFaviconUrl(getFaviconUrl(item.url, 32));
      done += 1;
      if (fp) {
        await updateRecord(item.id, { faviconFingerprint: fp });
        updated += 1;
      }
    }));
    if (statusEl) statusEl.textContent = `${done}/${httpItems.length}`;
  }

  showToast(`Indexed ${updated} icons for visual search`);
  await reloadAll();
}

async function runDeadLinkAudit() {
  const list = records.filter((r) => isHttpUrl(r.url) && r.status !== 'archived').slice(0, 60);
  const progressEl = el('audit-progress');
  const resultsEl = el('audit-results');
  resultsEl.innerHTML = '';
  const broken = [];
  let done = 0;

  // Bounded concurrency pool (4 workers).
  let cursor = 0;
  async function worker() {
    while (cursor < list.length) {
      const item = list[cursor];
      cursor += 1;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(item.url, { method: 'HEAD', signal: controller.signal });
        if (res.status >= 400 && res.status !== 405 && res.status !== 403) {
          broken.push({ item, status: `HTTP ${res.status}` });
        }
      } catch (err) {
        broken.push({ item, status: err.name === 'AbortError' ? 'Timeout' : 'Network error' });
      } finally {
        clearTimeout(timer);
        done += 1;
        progressEl.textContent = `${done}/${list.length}`;
      }
    }
  }

  await Promise.all([worker(), worker(), worker(), worker()]);

  if (broken.length === 0) {
    resultsEl.innerHTML = `<div class="audit-row" style="color:var(--success)">Checked ${list.length} links. Zero broken links found.</div>`;
    return;
  }

  resultsEl.innerHTML = broken.map((b) => `
    <div class="audit-row">
      <div class="dup-item">
        <span><strong>${escapeHtml(b.status)}</strong> &mdash; ${escapeHtml(b.item.title || b.item.domain)}</span>
        <button type="button" class="btn btn-sm" data-audit-archive="${escapeHtml(b.item.id)}">Archive</button>
      </div>
    </div>
  `).join('');

  resultsEl.querySelectorAll('[data-audit-archive]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await archiveRecord(btn.getAttribute('data-audit-archive'));
      btn.closest('.audit-row').remove();
      showToast('Archived');
      await reloadAll();
    });
  });
}

// ---------- MODALS ----------
function openEditModal(id) {
  const item = records.find((r) => r.id === id);
  if (!item) return;
  editingPendingMedia = null;
  editingClearImage = false;

  el('e-id').value = item.id;
  el('e-title').value = item.title || '';
  el('e-url').value = item.url || '';
  el('e-alias').value = item.alias || '';
  el('e-space').value = item.space || 'inbox';
  el('e-kind').value = item.kind || 'reference';
  el('e-topics').value = (item.topics || []).join(', ');
  el('e-tags').value = (item.tags || []).join(', ');
  el('e-status').value = item.status || 'active';
  el('e-ttl').value = item.ttlDays ?? '';
  el('e-note').value = item.note || '';

  const thumb = thumbMap.get(item.id);
  el('e-img-preview').innerHTML = thumb?.dataUrl
    ? `<img src="${thumb.dataUrl}" alt="Cover" />`
    : 'No image';

  el('e-hubs-checks').innerHTML = hubs.length === 0
    ? '<span class="muted">Create a Hub in the sidebar first.</span>'
    : hubs.map((h) => `
      <label class="hub-check">
        <input type="checkbox" value="${escapeHtml(h.id)}" ${(item.hubIds || []).includes(h.id) ? 'checked' : ''} />
        <span>${escapeHtml(h.title)}</span>
      </label>
    `).join('');

  el('edit-modal').classList.remove('hidden');
}

function renderRulesModal() {
  el('rules-list').innerHTML = rules.length === 0
    ? '<div class="muted">No custom rules yet. Built-in starter rules are active.</div>'
    : rules.map((r) => `
      <div class="rule-row">
        <span><span class="mono">${escapeHtml(r.matchType)}:${escapeHtml(r.pattern)}</span> &rarr; ${escapeHtml(capitalize(r.space))} / ${escapeHtml(capitalize(r.kind))}</span>
        <button type="button" class="btn btn-sm btn-danger" data-del-rule="${escapeHtml(r.id)}">Remove</button>
      </div>
    `).join('');

  el('rules-list').querySelectorAll('[data-del-rule]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-del-rule');
      rules = rules.filter((r) => r.id !== id);
      await saveRules(rules);
      renderRulesModal();
      showToast('Rule removed');
    });
  });
}

function closeModal(modalId) {
  el(modalId).classList.add('hidden');
}

document.querySelectorAll('[data-close-modal]').forEach((btn) => {
  btn.addEventListener('click', () => closeModal(btn.getAttribute('data-close-modal')));
});

// ---------- WIRE EVENTS ----------
el('omni-search').addEventListener('input', debounce(() => {
  if (healthOpen) setHealthOpen(false);
  render();
}, 90));
el('btn-img-search').addEventListener('click', () => el('img-search-input').click());
el('img-search-input').addEventListener('change', (ev) => {
  const file = ev.target.files?.[0];
  if (file) applyImageSearch(file);
  ev.target.value = '';
});
el('btn-clear-visual').addEventListener('click', () => {
  visualQuery = null;
  updateVisualBanner();
  render();
});
el('visual-threshold').addEventListener('input', (ev) => {
  el('visual-threshold-val').textContent = `${ev.target.value}%`;
  render();
});

// Global drag-and-drop & Ctrl+V image search (or cover edit when modal is open)
const dropTarget = el('omni-dropzone');
window.addEventListener('dragover', (ev) => {
  ev.preventDefault();
  dropTarget.classList.add('drop-active');
});
window.addEventListener('dragleave', (ev) => {
  if (!ev.relatedTarget) dropTarget.classList.remove('drop-active');
});
window.addEventListener('drop', (ev) => {
  ev.preventDefault();
  dropTarget.classList.remove('drop-active');
  const file = extractFirstImageFile(ev.dataTransfer);
  if (file) applyImageSearch(file);
});
window.addEventListener('paste', async (ev) => {
  const file = extractFirstImageFile(ev.clipboardData);
  if (!file) return;
  ev.preventDefault();
  if (!el('edit-modal').classList.contains('hidden')) {
    editingPendingMedia = await processImageSource(file, 320, 200);
    editingClearImage = false;
    el('e-img-preview').innerHTML = `<img src="${editingPendingMedia.dataUrl}" alt="Cover" />`;
    showToast('Cover image pasted');
  } else {
    await applyImageSearch(file);
  }
});

// Operator hint chips
document.querySelectorAll('.hint-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    if (healthOpen) setHealthOpen(false);
    const op = chip.getAttribute('data-op');
    const input = el('omni-search');
    const cur = input.value.trim();
    input.value = cur ? `${cur} ${op}` : op;
    input.focus();
    render();
  });
});

// View toggle (closes Health panel automatically and persists choice)
el('btn-view-gallery').addEventListener('click', () => {
  setViewMode('gallery', true);
});
el('btn-view-table').addEventListener('click', () => {
  setViewMode('table', true);
});

// Theme toggle (detects effective OS theme when currently set to auto)
el('btn-theme').addEventListener('click', async () => {
  const cur = settings.theme;
  const isEffectiveDark = cur === 'dark'
    || (cur !== 'light' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const next = isEffectiveDark ? 'light' : 'dark';
  settings = await saveSettings({ theme: next });
  applyTheme(next);
  showToast(`Switched to ${capitalize(next)} theme`);
});

el('btn-sync').addEventListener('click', async () => {
  await reloadAll(true);
  showToast('Synced with Chrome bookmarks');
});

el('btn-clear-filters').addEventListener('click', resetFilters);
el('btn-index-favicons').addEventListener('click', indexAllFavicons);

// Health view toggle
el('btn-health').addEventListener('click', () => {
  setHealthOpen(!healthOpen);
});
el('btn-close-health').addEventListener('click', () => {
  setHealthOpen(false);
});
el('btn-health-index').addEventListener('click', indexAllFavicons);
el('btn-health-sweep').addEventListener('click', async () => {
  const res = await runTtlSweep();
  el('sweep-result').textContent = `${res.flagged} flagged`;
  await reloadAll();
});
el('btn-apply-bulk').addEventListener('click', async () => {
  const folder = el('bulk-folder').value;
  if (!folder) return;
  const space = el('bulk-space').value;
  const kind = el('bulk-kind').value;
  const ids = records.filter((r) => r.folderPath === folder).map((r) => r.id);
  const count = await bulkUpdateRecords(ids, {
    space,
    kind,
    ttlDays: DEFAULT_TTL_DAYS[kind] ?? null,
    status: 'active',
    lastVerifiedAt: Date.now()
  });
  showToast(`Updated ${count} bookmarks`);
  await reloadAll();
});

// Optional runtime permission request — MUST be called first inside click handler (no await before it).
el('btn-start-audit').addEventListener('click', () => {
  chrome.permissions.request({ origins: ['https://*/*', 'http://*/*'] }, async (granted) => {
    if (!granted) {
      showToast('Audit cancelled (permission not granted).');
      return;
    }
    await updateAuditPermissionUi();
    await runDeadLinkAudit();
  });
});

el('btn-revoke-audit').addEventListener('click', async () => {
  await chrome.permissions.remove({ origins: ['https://*/*', 'http://*/*'] });
  await updateAuditPermissionUi();
  showToast('Audit permission revoked');
});

// Per-card cover upload
el('card-img-input').addEventListener('change', async (ev) => {
  const file = ev.target.files?.[0];
  const targetId = pendingCardUploadId;
  pendingCardUploadId = null;
  ev.target.value = '';
  if (!file || !targetId) return;
  try {
    const media = await processImageSource(file, 320, 200);
    await putThumbnail(targetId, media);
    await updateRecord(targetId, { hasThumbnail: true, visualFingerprint: media.fingerprint });
    showToast('Cover image saved and indexed');
    await reloadAll();
  } catch (err) {
    showToast(`Image error: ${err?.message || err}`);
  }
});

// Edit modal actions
el('btn-e-upload-img').addEventListener('click', () => el('e-img-input').click());
el('e-img-input').addEventListener('change', async (ev) => {
  const file = ev.target.files?.[0];
  ev.target.value = '';
  if (!file) return;
  editingPendingMedia = await processImageSource(file, 320, 200);
  editingClearImage = false;
  el('e-img-preview').innerHTML = `<img src="${editingPendingMedia.dataUrl}" alt="Cover" />`;
});
el('btn-e-clear-img').addEventListener('click', () => {
  editingPendingMedia = null;
  editingClearImage = true;
  el('e-img-preview').textContent = 'No image';
});

el('edit-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const id = el('e-id').value;
  const title = el('e-title').value.trim();
  const url = el('e-url').value.trim();
  const alias = el('e-alias').value.trim().toLowerCase().replace(/\s+/g, '-');
  const space = el('e-space').value;
  const kind = el('e-kind').value;
  const topics = el('e-topics').value.split(',').map((s) => s.trim()).filter(Boolean);
  const tags = el('e-tags').value.split(',').map((s) => s.trim()).filter(Boolean);
  const status = el('e-status').value;
  const ttlRaw = el('e-ttl').value.trim();
  const ttlDays = ttlRaw === '' ? null : Math.max(0, Number(ttlRaw));
  const note = el('e-note').value.trim();
  const selectedHubIds = [...el('e-hubs-checks').querySelectorAll('input:checked')].map((i) => i.value);

  await chrome.bookmarks.update(id, { title, url });
  const patch = {
    title,
    url,
    alias,
    space,
    kind,
    topics: topics.length ? topics : ['General'],
    tags,
    status,
    ttlDays,
    note,
    hubIds: selectedHubIds
  };

  if (editingPendingMedia) {
    await putThumbnail(id, editingPendingMedia);
    patch.hasThumbnail = true;
    patch.visualFingerprint = editingPendingMedia.fingerprint;
  } else if (editingClearImage) {
    await deleteThumbnail(id);
    patch.hasThumbnail = false;
    patch.visualFingerprint = null;
  }

  await updateRecord(id, patch);

  // Sync hub member arrays
  const nextHubs = hubs.map((h) => {
    const set = new Set((h.memberIds || []).map(String));
    if (selectedHubIds.includes(h.id)) set.add(id);
    else set.delete(id);
    return { ...h, memberIds: [...set] };
  });
  await saveHubs(nextHubs);

  closeModal('edit-modal');
  showToast('Bookmark saved');
  await reloadAll(true);
});

el('btn-e-delete').addEventListener('click', async () => {
  const id = el('e-id').value;
  await removeBookmarkCompletely(id);
  closeModal('edit-modal');
  showToast('Bookmark deleted');
  await reloadAll(true);
});

// Hub modal
el('btn-new-hub').addEventListener('click', () => {
  el('h-title').value = '';
  el('h-desc').value = '';
  el('hub-modal').classList.remove('hidden');
});
el('hub-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  await upsertHub({
    title: el('h-title').value.trim(),
    space: el('h-space').value,
    description: el('h-desc').value.trim(),
    memberIds: []
  });
  closeModal('hub-modal');
  showToast('Hub created');
  await reloadAll();
});

// Rules & Backup modal
el('btn-rules').addEventListener('click', () => {
  renderRulesModal();
  el('rules-modal').classList.remove('hidden');
});
el('rule-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const nextRule = {
    id: `custom-${Date.now()}`,
    matchType: el('r-type').value,
    pattern: el('r-pattern').value.trim(),
    space: el('r-space').value,
    kind: el('r-kind').value,
    topics: [],
    tags: [],
    ttlDays: DEFAULT_TTL_DAYS[el('r-kind').value] ?? null
  };
  rules = [nextRule, ...rules];
  await saveRules(rules);
  el('r-pattern').value = '';
  renderRulesModal();
  showToast('Rule added');
});

el('btn-export-json').addEventListener('click', async () => {
  const bundle = await getStorageBundle();
  triggerTextDownload('vela-bookmarks-backup.json', exportToJson(bundle), 'application/json');
  showToast('Exported JSON backup');
});
el('btn-export-html').addEventListener('click', () => {
  triggerTextDownload('vela-bookmarks.html', exportToNetscapeHtml(records), 'text/html');
  showToast('Exported Netscape HTML');
});
el('btn-export-md').addEventListener('click', () => {
  triggerTextDownload('vela-bookmarks-index.md', exportToMarkdown(records, hubs), 'text/markdown');
  showToast('Exported Markdown index');
});
el('btn-import-json').addEventListener('click', () => el('import-json-input').click());
el('import-json-input').addEventListener('change', async (ev) => {
  const file = ev.target.files?.[0];
  ev.target.value = '';
  if (!file) return;
  try {
    const imported = parseJsonImport(await file.text());
    const bundle = await getStorageBundle();
    const mergedRecords = { ...bundle.records };
    for (const [id, rec] of Object.entries(imported.records)) {
      if (mergedRecords[id]) {
        mergedRecords[id] = { ...mergedRecords[id], ...rec, id };
      }
    }
    await chrome.storage.local.set({
      [STORAGE_KEYS.RECORDS]: mergedRecords,
      [STORAGE_KEYS.HUBS]: imported.hubs.length ? imported.hubs : bundle.hubs,
      [STORAGE_KEYS.RULES]: imported.rules.length ? imported.rules : bundle.rules
    });
    showToast('Backup imported');
    await reloadAll(true);
  } catch (err) {
    showToast(`Import failed: ${err?.message || err}`);
  }
});

const debouncedStorageReload = debounce(() => reloadAll(false), 120);
chrome.storage.onChanged.addListener(() => {
  debouncedStorageReload();
});

async function init() {
  const params = new URLSearchParams(window.location.search);
  const initialQuery = params.get('q');
  if (initialQuery) el('omni-search').value = initialQuery;
  const bundle = await getStorageBundle();
  viewMode = bundle.settings.defaultView === 'table' ? 'table' : 'gallery';
  syncViewButtons();
  await reloadAll(true);
}

init().catch((err) => showToast(`Init error: ${err?.message || err}`));
