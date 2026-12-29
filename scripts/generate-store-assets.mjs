import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EXT_DIR = path.resolve('extension');
const OUT_DIR = path.resolve('store-assets');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
];

const CHROME_BIN = CHROME_CANDIDATES.find((p) => p && fs.existsSync(p));
if (!CHROME_BIN) {
  throw new Error('Google Chrome executable not found.');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json'
};

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

const DEMO_SHIM_JS = `
(function () {
  const params = new URLSearchParams(location.search);
  const mode = params.get('mode') || 'gallery';
  const theme = mode === 'dark' ? 'dark' : 'light';

  function makeFavSvg(label, bg) {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32">'
      + '<rect width="32" height="32" rx="7" fill="' + bg + '"/>'
      + '<text x="16" y="21" text-anchor="middle" font-family="Arial,sans-serif" font-weight="bold" font-size="14" fill="#fff">' + label + '</text>'
      + '</svg>';
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  }

  function domainIcon(urlStr) {
    const u = (urlStr || '').toLowerCase();
    if (u.includes('dev.azure.com')) return makeFavSvg('AZ', '#0078d4');
    if (u.includes('datadoghq.com')) return makeFavSvg('DD', '#632ca6');
    if (u.includes('aws.amazon.com')) return makeFavSvg('AW', '#d97706');
    if (u.includes('github.com')) return makeFavSvg('GH', '#1f2937');
    if (u.includes('developer.mozilla.org')) return makeFavSvg('MD', '#0f766e');
    if (u.includes('cricut.com')) return makeFavSvg('CR', '#15803d');
    if (u.includes('499apps.com')) return makeFavSvg('49', '#ea580c');
    return makeFavSvg('BM', '#2563eb');
  }

  const now = Date.now();
  const day = 86400000;

  const seedNodes = [
    { id: '101', title: 'P1 P2 - 2026 Defects dashboard - Overview', url: 'https://dev.azure.com/org/proj/_dashboards/p1-defects', parentId: '10', dateAdded: now - 40 * day, dateLastUsed: now - 2 * 3600000 },
    { id: '102', title: 'Product Backlog Item 1043939 Enable AWS Bedrock GLM 5.3', url: 'https://dev.azure.com/org/proj/_workitems/edit/1043939', parentId: '10', dateAdded: now - 18 * day, dateLastUsed: now - 6 * 3600000 },
    { id: '103', title: 'Datadog Production Alerts & Latency SLOs', url: 'https://app.datadoghq.com/monitors/manage', parentId: '11', dateAdded: now - 95 * day, dateLastUsed: now - 3600000 },
    { id: '104', title: 'Payments Service — P1 Incident Runbook', url: 'https://github.com/499apps/ops/blob/main/runbooks/payments.md', parentId: '10', dateAdded: now - 12 * day, dateLastUsed: now - 4 * day },
    { id: '105', title: 'AWS Bedrock Console — Model Access', url: 'https://console.aws.amazon.com/bedrock/home', parentId: '10', dateAdded: now - 60 * day, dateLastUsed: now - 2 * day },
    { id: '106', title: 'Vela Bookmarks — Open-Source Repo', url: 'https://github.com/499apps/vela-bookmarks', parentId: '12', dateAdded: now - 5 * day, dateLastUsed: now - 900000 },
    { id: '107', title: 'MDN Web Extensions Manifest V3 Docs', url: 'https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions', parentId: '12', dateAdded: now - 25 * day, dateLastUsed: now - 3 * day },
    { id: '108', title: 'Cricut Vinyl Blade & Pressure Guide', url: 'https://help.cricut.com/guides/blade-settings', parentId: '13', dateAdded: now - 70 * day, dateLastUsed: now - 9 * day },
    { id: '109', title: 'Kids Science Museum — Weekend Passes', url: 'https://museum.example.org/family/tickets', parentId: '13', dateAdded: now - 30 * day, dateLastUsed: now - 5 * day },
    { id: '110', title: 'Annual Travel & Budget Plans', url: 'https://notes.example.org/2026-plans', parentId: '14', dateAdded: now - 20 * day, dateLastUsed: now - 1 * day },
    { id: '111', title: 'AT', url: 'https://airtable.example.org/workspace', parentId: '15', dateAdded: now - 15 * day, dateLastUsed: now - 8 * day },
    { id: '112', title: 'Datadog Production Alerts (Copy)', url: 'https://app.datadoghq.com/monitors/manage?utm_source=slack', parentId: '15', dateAdded: now - 80 * day, dateLastUsed: 0 }
  ];

  const tree = [{
    id: '0',
    title: '',
    children: [{
      id: '1',
      title: 'Bookmarks bar',
      folderType: 'bookmarks-bar',
      syncing: false,
      children: [
        { id: '10', title: 'Work', children: seedNodes.filter((n) => n.parentId === '10') },
        { id: '11', title: 'datadog', children: seedNodes.filter((n) => n.parentId === '11') },
        { id: '12', title: 'Projects', children: seedNodes.filter((n) => n.parentId === '12') },
        { id: '13', title: 'cricut', children: seedNodes.filter((n) => n.parentId === '13') },
        { id: '14', title: 'plans', children: seedNodes.filter((n) => n.parentId === '14') },
        { id: '15', title: 'default', children: seedNodes.filter((n) => n.parentId === '15') }
      ]
    }]
  }];

  const store = {
    km_settings: { theme, defaultView: 'gallery', visualThreshold: 22 },
    km_hubs: [
      { id: 'hub_p1', title: 'P1 Incident Kit', description: 'Canonical dashboards and runbooks for live outages.', space: 'work', memberIds: ['101', '103', '104'] },
      { id: 'hub_home', title: 'Home Projects', description: 'Family guides, crafts, and weekend planning.', space: 'family', memberIds: ['108', '109'] }
    ],
    km_rules: [],
    km_records: {
      '101': { id: '101', alias: 'p1', space: 'work', kind: 'dashboard', topics: ['Agile & Tickets', 'Observability'], tags: ['p1', 'defects'], note: 'Weekly triage board for P1 and P2 defects.', status: 'active', ttlDays: 90, lastVerifiedAt: now - 5 * day, visitCount: 38, hubIds: ['hub_p1'], hasThumbnail: true },
      '102': { id: '102', alias: 'bedrock-pbi', space: 'work', kind: 'ticket', topics: ['AWS & Cloud', 'Agile & Tickets'], tags: ['aws', 'bedrock'], note: 'Approval request to enable GLM 5.3 on Bedrock.', status: 'review_due', ttlDays: 14, lastVerifiedAt: now - 18 * day, visitCount: 11, hubIds: [], hasThumbnail: true },
      '103': { id: '103', alias: 'dd-alerts', space: 'work', kind: 'dashboard', topics: ['Observability'], tags: ['datadog', 'slo'], note: 'Live latency and error-budget monitors.', status: 'active', ttlDays: 90, lastVerifiedAt: now - 10 * day, visitCount: 29, hubIds: ['hub_p1'], hasThumbnail: true },
      '104': { id: '104', alias: 'pay-rb', space: 'work', kind: 'runbook', topics: ['Developer & Code', 'Observability'], tags: ['runbook'], note: 'Rollback and escalation steps for payments.', status: 'active', ttlDays: 180, lastVerifiedAt: now - 12 * day, visitCount: 16, hubIds: ['hub_p1'], hasThumbnail: true },
      '105': { id: '105', alias: 'bedrock', space: 'work', kind: 'app', topics: ['AWS & Cloud'], tags: ['aws'], note: 'Model access console and quota limits.', status: 'active', ttlDays: 180, lastVerifiedAt: now - 10 * day, visitCount: 14, hubIds: [], hasThumbnail: true },
      '106': { id: '106', alias: 'vela-bm', space: 'projects', kind: 'reference', topics: ['Developer & Code'], tags: ['open-source', 'mit'], note: '499Apps open-source Chrome extension repo.', status: 'active', ttlDays: 365, lastVerifiedAt: now - 2 * day, visitCount: 22, hubIds: [], hasThumbnail: true },
      '107': { id: '107', alias: 'mdn-mv3', space: 'projects', kind: 'reference', topics: ['Developer & Code'], tags: ['mdn'], note: 'Official Manifest V3 API documentation.', status: 'active', ttlDays: 365, lastVerifiedAt: now - 10 * day, visitCount: 12, hubIds: [], hasThumbnail: true },
      '108': { id: '108', alias: 'cricut', space: 'family', kind: 'reference', topics: ['Crafts & DIY'], tags: ['cricut', 'vinyl'], note: 'Cut depth chart for glossy vinyl sheets.', status: 'active', ttlDays: 365, lastVerifiedAt: now - 20 * day, visitCount: 7, hubIds: ['hub_home'], hasThumbnail: true },
      '109': { id: '109', alias: 'museum', space: 'family', kind: 'app', topics: ['Family & Kids'], tags: ['kids'], note: 'Family membership and weekend ticket portal.', status: 'active', ttlDays: null, lastVerifiedAt: now - 10 * day, visitCount: 6, hubIds: ['hub_home'], hasThumbnail: true },
      '110': { id: '110', alias: 'plans26', space: 'personal', kind: 'reference', topics: ['Planning & Docs'], tags: ['plans'], note: '2026 travel calendar and savings sheet.', status: 'active', ttlDays: 180, lastVerifiedAt: now - 8 * day, visitCount: 9, hubIds: [], hasThumbnail: true },
      '111': { id: '111', alias: '', space: 'inbox', kind: 'unclassified', topics: ['General'], tags: ['needs-triage'], note: '', status: 'inbox', ttlDays: 7, lastVerifiedAt: now - 2 * day, visitCount: 1, hubIds: [], hasThumbnail: false },
      '112': { id: '112', alias: '', space: 'inbox', kind: 'dashboard', topics: ['Observability'], tags: ['datadog'], note: 'Duplicate pasted from Slack.', status: 'inbox', ttlDays: 90, lastVerifiedAt: now - 2 * day, visitCount: 0, hubIds: [], hasThumbnail: false }
    }
  };

  function makeCardCanvas(spec) {
    const c = document.createElement('canvas');
    c.width = 320;
    c.height = 180;
    const ctx = c.getContext('2d');
    ctx.fillStyle = spec.bg;
    ctx.fillRect(0, 0, 320, 180);
    // Top bar
    ctx.fillStyle = spec.bar;
    ctx.fillRect(0, 0, 320, 26);
    // Left rail
    ctx.fillStyle = spec.rail;
    ctx.fillRect(0, 26, 62, 154);
    // Cards / chart bars
    ctx.fillStyle = spec.accent;
    ctx.fillRect(78, 42, 108, 48);
    ctx.fillStyle = spec.accent2;
    ctx.fillRect(198, 42, 106, 48);
    // Mini bar chart
    const bars = spec.bars || [32, 54, 42, 62, 48, 68, 52];
    bars.forEach((bh, i) => {
      ctx.fillStyle = i % 2 === 0 ? spec.accent : spec.accent2;
      ctx.fillRect(82 + i * 31, 166 - bh, 20, bh);
    });
    // Header label
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = 'bold 12px Arial, sans-serif';
    ctx.fillText(spec.label, 12, 17);
    return c;
  }

  const cardSpecs = {
    '101': { label: 'DEFECTS P1 / P2', bg: '#eff6ff', bar: '#1e3a8a', rail: '#dbeafe', accent: '#2563eb', accent2: '#3b82f6', bars: [42, 58, 48, 62, 38, 45, 30] },
    '102': { label: 'AWS BEDROCK PBI', bg: '#fffbeb', bar: '#92400e', rail: '#fef3c7', accent: '#d97706', accent2: '#f59e0b', bars: [24, 34, 46, 52, 58, 62, 64] },
    '103': { label: 'DATADOG ALERTS', bg: '#f5f3ff', bar: '#4c1d95', rail: '#ede9fe', accent: '#7c3aed', accent2: '#8b5cf6', bars: [55, 62, 40, 35, 58, 44, 28] },
    '104': { label: 'INCIDENT RUNBOOK', bg: '#f0fdfa', bar: '#134e4a', rail: '#ccfbf1', accent: '#0d9488', accent2: '#14b8a6', bars: [28, 30, 44, 40, 50, 46, 52] },
    '105': { label: 'AWS CONSOLE', bg: '#fff7ed', bar: '#7c2d12', rail: '#ffedd5', accent: '#ea580c', accent2: '#fb923c', bars: [36, 48, 52, 60, 42, 50, 56] },
    '106': { label: 'VELA BOOKMARKS', bg: '#ecfeff', bar: '#0f766e', rail: '#cffafe', accent: '#0284c7', accent2: '#0d9488', bars: [44, 52, 62, 58, 66, 60, 68] },
    '107': { label: 'MDN WEB DOCS', bg: '#eff6ff', bar: '#1d4ed8', rail: '#dbeafe', accent: '#2563eb', accent2: '#0ea5e9', bars: [30, 42, 36, 54, 48, 58, 44] },
    '108': { label: 'CRICUT GUIDE', bg: '#f0fdf4', bar: '#14532d', rail: '#dcfce7', accent: '#16a34a', accent2: '#22c55e', bars: [34, 44, 52, 46, 54, 62, 50] },
    '109': { label: 'SCIENCE MUSEUM', bg: '#fdf2f8', bar: '#831843', rail: '#fce7f3', accent: '#db2777', accent2: '#ec4899', bars: [40, 50, 38, 60, 54, 48, 62] },
    '110': { label: '2026 TRAVEL PLANS', bg: '#f8fafc', bar: '#0f172a', rail: '#e2e8f0', accent: '#0f766e', accent2: '#2563eb', bars: [26, 38, 44, 52, 40, 48, 56] }
  };

  window.__seedDemoMedia = async function () {
    const { computeVisualFingerprint } = await import('/shared/visual-search.js');
    window.__demoThumbs = new Map();
    for (const [id, spec] of Object.entries(cardSpecs)) {
      const c = makeCardCanvas(spec);
      const ctx = c.getContext('2d', { willReadFrequently: true });
      const imgData = ctx.getImageData(0, 0, c.width, c.height);
      const fp = computeVisualFingerprint({ data: imgData.data, width: c.width, height: c.height });
      const dataUrl = c.toDataURL('image/jpeg', 0.85);
      window.__demoThumbs.set(id, { bookmarkId: id, dataUrl, width: c.width, height: c.height, fingerprint: fp });
      if (store.km_records[id]) {
        store.km_records[id].visualFingerprint = fp;
        store.km_records[id].hasThumbnail = true;
      }
    }
  };

  const listeners = new Set();
  window.chrome = {
    bookmarks: {
      getTree: async () => tree,
      update: async () => ({}),
      create: async () => ({ id: '999' }),
      remove: async () => ({})
    },
    storage: {
      local: {
        get: async (keys) => {
          const out = {};
          if (Array.isArray(keys)) keys.forEach((k) => { if (k in store) out[k] = store[k]; });
          else if (typeof keys === 'string') out[keys] = store[keys];
          else Object.assign(out, store);
          return out;
        },
        set: async (obj) => {
          Object.assign(store, obj);
        }
      },
      onChanged: {
        addListener: (fn) => listeners.add(fn)
      }
    },
    action: {
      setBadgeText: async () => {},
      setBadgeBackgroundColor: async () => {}
    },
    permissions: {
      contains: async () => false,
      request: (opts, cb) => cb(false),
      remove: async () => true
    },
    runtime: {
      getURL: (p) => {
        if (p && p.includes('_favicon')) {
          return 'http://127.0.0.1/__fav__';
        }
        return p;
      }
    }
  };

  // Intercept URL construction for /_favicon/ so each domain gets a crisp colored icon.
  const OrigURL = window.URL;
  window.URL = class extends OrigURL {
    constructor(input, base) {
      super(input, base);
    }
    toString() {
      if (this.pathname === '/__fav__') {
        return domainIcon(this.searchParams.get('pageUrl') || '');
      }
      return super.toString();
    }
  };

  // Run seed BEFORE importing manager.js so initial render already has all 12 bookmarks and thumbnails.
  window.addEventListener('DOMContentLoaded', () => {
    window.onerror = (msg, src, line) => {
      document.title = 'ERR: ' + msg;
    };
  });

  window.__initDemo = async function () {
    await window.__seedDemoMedia();
    document.documentElement.setAttribute('data-theme', theme);
    await import('/manager/manager.js');
    setTimeout(() => {
      if (mode === 'visual') {
        const simBtn = document.querySelector('[data-similar="101"]');
        if (simBtn) simBtn.click();
      } else if (mode === 'health') {
        const healthBtn = document.getElementById('btn-health');
        if (healthBtn) healthBtn.click();
      }
      document.title = 'READY';
    }, 350);
  };
  window.addEventListener('DOMContentLoaded', () => {
    window.__initDemo().catch((err) => {
      const box = document.getElementById('results-container');
      if (box) box.textContent = 'DEMO ERROR: ' + (err && err.stack || err);
    });
  });
})();
`;

const PROMO_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 440px; height: 280px; overflow: hidden;
      font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
      background: linear-gradient(135deg, #0b1622 0%, #0f2933 55%, #0d4b52 100%);
      color: #f8fafc;
      display: flex; flex-direction: column; justify-content: center;
      padding: 28px 32px; gap: 14px;
      position: relative;
    }
    .grid {
      position: absolute; inset: 0; opacity: 0.14;
      background-image:
        linear-gradient(to right, #94a3b8 1px, transparent 1px),
        linear-gradient(to bottom, #94a3b8 1px, transparent 1px);
      background-size: 24px 24px;
    }
    .head { display: flex; align-items: center; gap: 14px; position: relative; z-index: 2; }
    .head img { width: 58px; height: 58px; border-radius: 14px; box-shadow: 0 8px 24px rgba(0,0,0,0.45); }
    .eyebrow { font-family: ui-monospace, monospace; font-size: 11px; letter-spacing: 0.08em; text-transform: uppercase; color: #5eead4; margin-bottom: 3px; }
    h1 { font-size: 27px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.05; }
    p { position: relative; z-index: 2; font-size: 14px; color: #cbd5e1; line-height: 1.4; max-width: 370px; }
    .pills { position: relative; z-index: 2; display: flex; flex-wrap: wrap; gap: 7px; margin-top: 2px; }
    .pill {
      font-family: ui-monospace, monospace; font-size: 11px; font-weight: 600;
      padding: 4px 9px; border-radius: 999px;
      background: rgba(20, 184, 166, 0.18); border: 1px solid rgba(94, 234, 212, 0.45); color: #ccfbf1;
    }
  </style>
</head>
<body>
  <div class="grid"></div>
  <div class="head">
    <img src="/icons/icon-128.png" alt="Vela Bookmarks" />
    <div>
      <div class="eyebrow">499Apps &middot; MIT Open Source</div>
      <h1>Vela Bookmarks</h1>
    </div>
  </div>
  <p>Organize Chrome bookmarks with Spaces, short aliases, topic and domain filters, and local visual image search.</p>
  <div class="pills">
    <span class="pill">Spaces</span>
    <span class="pill">Go-Links</span>
    <span class="pill">Image Search</span>
    <span class="pill">100% Local</span>
  </div>
</body>
</html>`;

function createServer() {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    const pathname = reqUrl.pathname;

    if (pathname === '/__demo-shim.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(DEMO_SHIM_JS);
      return;
    }
    if (pathname === '/shared/image-db.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(`
        export async function putThumbnail(id, p) { (window.__demoThumbs ||= new Map()).set(String(id), { bookmarkId: String(id), ...p }); }
        export async function getThumbnail(id) { return (window.__demoThumbs || new Map()).get(String(id)) || null; }
        export async function getAllThumbnailsMap() { return new Map(window.__demoThumbs || []); }
        export async function deleteThumbnail(id) { (window.__demoThumbs || new Map()).delete(String(id)); }
        export async function processImageSource() { return null; }
        export async function fingerprintFaviconUrl() { return null; }
      `);
      return;
    }
    if (pathname === '/__promo-small.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(PROMO_HTML);
      return;
    }
    if (pathname === '/manager/demo.html') {
      let html = fs.readFileSync(path.join(EXT_DIR, 'manager/manager.html'), 'utf8');
      html = html.replace(
        '<script type="module" src="manager.js"></script>',
        '<script src="/__demo-shim.js"></script>'
      );
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    const safeRel = path.normalize(pathname).replace(/^(\.\.[/\\])+/, '');
    const filePath = path.join(EXT_DIR, safeRel);
    if (!filePath.startsWith(EXT_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });
}

function capture({ url, outFile, width, height, waitMs = 1500 }) {
  return new Promise((resolve, reject) => {
    const args = [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--disable-extensions',
      `--virtual-time-budget=${waitMs}`,
      `--window-size=${width},${height}`,
      `--screenshot=${outFile}`,
      url
    ];
    const child = spawn(CHROME_BIN, args, { stdio: 'inherit' });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`Chrome exited with code ${code} for ${outFile}`));
        return;
      }
      const size = readPngSize(outFile);
      console.log(`Captured ${path.relative(process.cwd(), outFile)} (${size.width}x${size.height})`);
      if (size.width !== width || size.height !== height) {
        reject(new Error(`Expected ${width}x${height} for ${outFile}, got ${size.width}x${size.height}`));
        return;
      }
      resolve();
    });
  });
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const server = createServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const base = `http://127.0.0.1:${port}`;

try {
  await capture({
    url: `${base}/manager/demo.html?mode=gallery`,
    outFile: path.join(OUT_DIR, '01-knowledge-hub-gallery.png'),
    width: 1280,
    height: 800,
    waitMs: 2500
  });
  await capture({
    url: `${base}/manager/demo.html?mode=visual`,
    outFile: path.join(OUT_DIR, '02-visual-image-search.png'),
    width: 1280,
    height: 800,
    waitMs: 3000
  });
  await capture({
    url: `${base}/manager/demo.html?mode=health`,
    outFile: path.join(OUT_DIR, '03-health-and-cleanup.png'),
    width: 1280,
    height: 800,
    waitMs: 3000
  });
  await capture({
    url: `${base}/manager/demo.html?mode=dark`,
    outFile: path.join(OUT_DIR, '04-dark-mode-hub.png'),
    width: 1280,
    height: 800,
    waitMs: 2500
  });
  await capture({
    url: `${base}/__promo-small.html`,
    outFile: path.join(OUT_DIR, 'promo-small-440x280.png'),
    width: 440,
    height: 280,
    waitMs: 800
  });
} finally {
  server.close();
}
