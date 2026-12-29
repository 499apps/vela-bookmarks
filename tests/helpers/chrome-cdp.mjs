import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const EXT_DIR = path.resolve('extension');

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium'
];

export const CHROME_BIN = CHROME_CANDIDATES.find((p) => p && fs.existsSync(p));

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json'
};

const IN_MEMORY_IMAGE_DB = `
export async function putThumbnail(id, p) {
  (window.__mockThumbs ||= new Map()).set(String(id), { bookmarkId: String(id), ...p });
}
export async function getThumbnail(id) {
  return (window.__mockThumbs || new Map()).get(String(id)) || null;
}
export async function getAllThumbnailsMap() {
  return new Map(window.__mockThumbs || []);
}
export async function deleteThumbnail(id) {
  (window.__mockThumbs || new Map()).delete(String(id));
}
export async function processImageSource() {
  return {
    dataUrl: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    width: 16,
    height: 16,
    fingerprint: { dhash: '0000000000000000', histogram: [0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0], swatches: ['#2563eb'], colors: ['blue'], brightness: 0.5, aspect: 1 }
  };
}
export async function fingerprintFaviconUrl() {
  return { dhash: '0000000000000000', histogram: [0,0,0,0,0,0,0,1,0,0,0,0,0,0,0,0], swatches: ['#2563eb'], colors: ['blue'], brightness: 0.5, aspect: 1 };
}
`;

export function createMockExtensionServer({ shimCode }) {
  return http.createServer((req, res) => {
    const reqUrl = new URL(req.url, 'http://127.0.0.1');
    const p = reqUrl.pathname;

    if (p === '/__mock-chrome.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(shimCode);
      return;
    }
    if (p === '/shared/image-db.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
      res.end(IN_MEMORY_IMAGE_DB);
      return;
    }
    if (p.endsWith('/_test.html')) {
      const dir = path.dirname(p).replace(/^\/+/, '');
      const baseName = path.basename(dir);
      const htmlPath = path.join(EXT_DIR, dir, `${baseName}.html`);
      if (!fs.existsSync(htmlPath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      let html = fs.readFileSync(htmlPath, 'utf8');
      html = html.replace('</head>', '<script src="/__mock-chrome.js"></script>\n</head>');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(html);
      return;
    }

    const safeRel = path.normalize(p).replace(/^(\.\.[/\\])+/, '');
    const full = path.join(EXT_DIR, safeRel);
    if (!full.startsWith(EXT_DIR) || !fs.existsSync(full) || fs.statSync(full).isDirectory()) {
      res.writeHead(404);
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' });
    fs.createReadStream(full).pipe(res);
  });
}

export async function launchHeadlessCdp({ shimCode, width = 1280, height = 800 }) {
  if (!CHROME_BIN) throw new Error('Chrome executable not found.');

  const server = createMockExtensionServer({ shimCode });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const chrome = spawn(CHROME_BIN, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-extensions',
    '--remote-debugging-port=0',
    `--window-size=${width},${height}`,
    'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  const wsUrl = await new Promise((resolve, reject) => {
    let stderr = '';
    const timer = setTimeout(() => reject(new Error(`Timed out waiting for DevTools URL. stderr=${stderr}`)), 15000);
    chrome.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      const m = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    chrome.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chrome exited early with code ${code}: ${stderr}`));
    });
  });

  // Open a page target via HTTP /json/new
  const devHttp = wsUrl.replace(/^ws:/, 'http:').replace(/\/devtools\/browser\/.*$/, '');
  const targetRes = await fetch(`${devHttp}/json/new?about:blank`, { method: 'PUT' });
  const target = await targetRes.json();

  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', reject, { once: true });
  });

  let nextMsgId = 1;
  const pending = new Map();
  const exceptions = [];
  const consoleErrors = [];

  ws.addEventListener('message', (ev) => {
    const msg = JSON.parse(String(ev.data));
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
      else resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      const det = msg.params?.exceptionDetails;
      exceptions.push(det?.exception?.description || det?.text || 'Uncaught exception');
    } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      consoleErrors.push((msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' '));
    }
  });

  function send(method, params = {}) {
    const id = nextMsgId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: width < 600
  });

  async function evalJs(expression) {
    const res = await send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.exception?.description || res.exceptionDetails.text);
    }
    return res.result?.value;
  }

  async function goto(urlPath) {
    const full = urlPath.startsWith('http') ? urlPath : `${baseUrl}${urlPath}`;
    await send('Page.navigate', { url: full });
    await waitFor(() => evalJs('document.readyState === "complete"'), 10000);
  }

  async function waitFor(predicate, timeoutMs = 8000, intervalMs = 50) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const val = await predicate();
      if (val) return val;
      await new Promise((r) => setTimeout(r, intervalMs));
    }
    throw new Error(`waitFor timed out after ${timeoutMs}ms`);
  }

  async function click(selector) {
    await evalJs(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('Selector not found: ' + ${JSON.stringify(selector)});
      el.click();
    })()`);
  }

  async function setValue(selector, value) {
    await evalJs(`(() => {
      const el = document.querySelector(${JSON.stringify(selector)});
      if (!el) throw new Error('Selector not found: ' + ${JSON.stringify(selector)});
      el.value = ${JSON.stringify(value)};
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    })()`);
  }

  async function close() {
    try { ws.close(); } catch {}
    try { chrome.kill(); } catch {}
    server.close();
  }

  return { baseUrl, goto, evalJs, click, setValue, waitFor, exceptions, consoleErrors, close };
}
