import fs from 'node:fs';
import path from 'node:path';

const EXT_DIR = path.resolve('extension');
const MANIFEST_PATH = path.join(EXT_DIR, 'manifest.json');

function readPngSize(filePath) {
  const buf = fs.readFileSync(filePath);
  const pngSig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < pngSig.length; i += 1) {
    if (buf[i] !== pngSig[i]) {
      throw new Error(`${filePath} is not a valid PNG`);
    }
  }
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20)
  };
}

function walkFiles(dir, extFilter) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full, extFilter));
    } else if (!extFilter || entry.name.endsWith(extFilter)) {
      out.push(full);
    }
  }
  return out;
}

const errors = [];
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

if (manifest.manifest_version !== 3) {
  errors.push(`manifest_version must be 3, found ${manifest.manifest_version}`);
}
if (!manifest.name || manifest.name.length > 75) {
  errors.push(`manifest.name must be 1..75 chars, found ${manifest.name?.length ?? 0}`);
}
if (!manifest.description || manifest.description.length > 132) {
  errors.push(`manifest.description must be 1..132 chars, found ${manifest.description?.length ?? 0}`);
}
if ((manifest.host_permissions || []).includes('<all_urls>')) {
  errors.push('manifest.host_permissions must not include <all_urls>');
}
if (!manifest.action) {
  errors.push('manifest.action is required for chrome.action APIs');
}

// Verify icon files exist and match declared sizes
const iconMaps = [manifest.icons, manifest.action?.default_icon].filter(Boolean);
for (const iconMap of iconMaps) {
  for (const [declared, relPath] of Object.entries(iconMap)) {
    const full = path.join(EXT_DIR, relPath);
    if (!fs.existsSync(full)) {
      errors.push(`Missing icon file: ${relPath}`);
      continue;
    }
    const { width, height } = readPngSize(full);
    const expected = Number(declared);
    if (width !== expected || height !== expected) {
      errors.push(`Icon ${relPath} is ${width}x${height}, expected ${expected}x${expected}`);
    }
  }
}

// Verify referenced HTML/JS files exist
const refPaths = [
  manifest.action?.default_popup,
  manifest.background?.service_worker,
  manifest.side_panel?.default_path,
  manifest.chrome_url_overrides?.bookmarks
].filter(Boolean);

for (const relPath of refPaths) {
  if (!fs.existsSync(path.join(EXT_DIR, relPath))) {
    errors.push(`Missing manifest target file: ${relPath}`);
  }
}

// Verify zero inline scripts or inline event handlers in HTML files
const htmlFiles = walkFiles(EXT_DIR, '.html');
for (const htmlFile of htmlFiles) {
  const html = fs.readFileSync(htmlFile, 'utf8');
  const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
  for (const match of scriptTags) {
    const attrs = match[1];
    const body = match[2].trim();
    if (!/\bsrc\s*=/.test(attrs) || body.length > 0) {
      errors.push(`Inline script found in ${path.relative(EXT_DIR, htmlFile)}`);
    }
  }
  if (/\son[a-z]+\s*=/i.test(html)) {
    errors.push(`Inline event handler attribute found in ${path.relative(EXT_DIR, htmlFile)}`);
  }
}

// Verify zero eval() / new Function() in JS files
const jsFiles = walkFiles(EXT_DIR, '.js');
for (const jsFile of jsFiles) {
  const code = fs.readFileSync(jsFile, 'utf8');
  if (/\beval\s*\(/.test(code) || /\bnew\s+Function\s*\(/.test(code)) {
    errors.push(`Unsafe dynamic code execution found in ${path.relative(EXT_DIR, jsFile)}`);
  }
}

if (errors.length > 0) {
  console.error('Manifest verification FAILED:');
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(`Manifest verification PASSED (${htmlFiles.length} HTML files, ${jsFiles.length} JS modules, ${Object.keys(manifest.icons || {}).length} icons).`);
