import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const EXT_DIR = path.resolve('extension');
const DIST_DIR = path.resolve('dist');
const manifest = JSON.parse(fs.readFileSync(path.join(EXT_DIR, 'manifest.json'), 'utf8'));
const zipName = `vela-bookmarks-v${manifest.version}.zip`;
const outZip = path.join(DIST_DIR, zipName);

fs.mkdirSync(DIST_DIR, { recursive: true });
if (fs.existsSync(outZip)) {
  fs.unlinkSync(outZip);
}

if (process.platform === 'win32') {
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `$ProgressPreference = 'SilentlyContinue'; Compress-Archive -Path '${EXT_DIR}\\*' -DestinationPath '${outZip}' -CompressionLevel Optimal -Force`
  ], { stdio: 'inherit' });
} else {
  execFileSync('zip', ['-r', outZip, '.'], { cwd: EXT_DIR, stdio: 'inherit' });
}

const stat = fs.statSync(outZip);
console.log(`Packaged ${outZip} (${Math.round(stat.size / 1024)} KB)`);
