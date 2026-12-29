import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

test('manifest verifier passes all MV3, icon dimension, and CSP checks', () => {
  const output = execFileSync(process.execPath, [path.resolve('scripts/verify-manifest.mjs')], {
    encoding: 'utf8'
  });
  assert.match(output, /PASSED/);
});

test('CHROMEWEBSTORE.md and PRIVACY.md match manifest name and version', () => {
  const manifest = JSON.parse(fs.readFileSync(path.resolve('extension/manifest.json'), 'utf8'));
  const cws = fs.readFileSync(path.resolve('CHROMEWEBSTORE.md'), 'utf8');
  const privacy = fs.readFileSync(path.resolve('PRIVACY.md'), 'utf8');
  assert.ok(cws.includes(manifest.name), 'CHROMEWEBSTORE.md must include exact manifest name');
  assert.ok(cws.includes(manifest.version), 'CHROMEWEBSTORE.md must include manifest version');
  assert.ok(cws.includes(manifest.description), 'CHROMEWEBSTORE.md must include manifest description');
  assert.ok(privacy.includes(manifest.name), 'PRIVACY.md must include exact manifest name');
});

test('499Apps org metadata, Vela Bookmarks branding, MIT license, and showcase JSON are valid', () => {
  const manifest = JSON.parse(fs.readFileSync(path.resolve('extension/manifest.json'), 'utf8'));
  const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
  const license = fs.readFileSync(path.resolve('LICENSE'), 'utf8');
  const showcase = JSON.parse(fs.readFileSync(path.resolve('docs/499apps-showcase.json'), 'utf8'));

  assert.equal(manifest.name, 'Vela Bookmarks');
  assert.equal(manifest.short_name, 'VelaBM');
  assert.equal(manifest.author, '499Apps');
  assert.equal(manifest.homepage_url, 'https://499apps.com/vela-bookmarks/');
  assert.equal(pkg.name, 'vela-bookmarks');
  assert.equal(pkg.license, 'MIT');
  assert.ok(pkg.repository?.url?.includes('github.com/499apps/vela-bookmarks'));
  assert.ok(license.includes('MIT License'));
  assert.ok(license.includes('499Apps'));
  assert.equal(showcase.slug, 'vela-bookmarks');
  assert.equal(showcase.name, 'Vela Bookmarks');
  assert.equal(showcase.studio, '499Apps');
  assert.equal(showcase.license, 'MIT');
  assert.equal(showcase.personalUse, true);
  assert.equal(showcase.commercialUse, true);
  assert.equal(showcase.openSource, true);
  assert.equal(showcase.githubUrl, 'https://github.com/499apps/vela-bookmarks');
});

test('extension and scripts contain zero stale Better Bookmarks references', () => {
  const stale = [];
  const pattern = /better.?bookmarks|BetterBM|BetterBookmarks/i;

  function scan(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        scan(full);
      } else if (/\.(js|mjs|html|json|css)$/.test(entry.name)) {
        const text = fs.readFileSync(full, 'utf8');
        if (pattern.test(text)) {
          stale.push(path.relative(process.cwd(), full));
        }
      }
    }
  }

  scan(path.resolve('extension'));
  scan(path.resolve('scripts'));
  assert.deepEqual(stale, [], `Found stale name references in: ${stale.join(', ')}`);
});
