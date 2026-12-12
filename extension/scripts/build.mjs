// Builds the browser extension: copies the web app into extension/app/ (the side panel's page) with the libraries the
// relay otherwise serves under /vendor/, as mobile/scripts/copy-web.mjs does for the apps. With --zip it also packs
// extension/ into dist/openfolk-extension-<version>.zip for the Chrome Web Store and Edge Add-ons.
// Needs `npm install` in the repository root once (marked, DOMPurify and qrcode-generator come with the relay).
//
//   node extension/scripts/build.mjs          then load extension/ in chrome://extensions ("Load unpacked")
//   node extension/scripts/build.mjs --zip

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const EXT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(EXT, '..');
const SOURCE = path.join(ROOT, 'webapp');
const TARGET = path.join(EXT, 'app');
/** Not part of the app: TypeScript's config and types, and the PWA's manifest and service worker. */
const SKIP = new Set(['tsconfig.json', 'types', 'sw.js', 'manifest.webmanifest']);

const require = createRequire(path.join(ROOT, 'relay', 'package.json'));
let vendor;
try {
    vendor = {
        'marked.umd.js': path.join(path.dirname(require.resolve('marked')), 'marked.umd.js'),
        'purify.min.js': path.join(path.dirname(require.resolve('dompurify')), 'purify.min.js'),
        'qrcode.js': path.join(path.dirname(require.resolve('qrcode-generator')), 'qrcode.js'),
        // read a pairing code with the camera (platform.js scanQrCode)
        'jsQR.js': path.join(path.dirname(require.resolve('jsqr')), 'jsQR.js'),
    };
} catch {
    console.error('marked, DOMPurify or qrcode-generator not found: run "npm install" in the repository root first.');
    process.exit(1);
}

fs.rmSync(TARGET, { recursive: true, force: true });
fs.cpSync(SOURCE, TARGET, { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) });
fs.mkdirSync(path.join(TARGET, 'vendor'), { recursive: true });
for (const [name, file] of Object.entries(vendor)) fs.copyFileSync(file, path.join(TARGET, 'vendor', name));

// No PWA manifest in an extension page (it would point to the removed file)
const index = path.join(TARGET, 'index.html');
const html = fs.readFileSync(index, 'utf8').replace(/\s*<link rel="manifest"[^>]*>/, '');
fs.writeFileSync(index, html);

// The extension's version follows the app's
const version = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const manifestFile = path.join(EXT, 'manifest.json');
const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8'));
if (manifest.version !== version) {
    manifest.version = version;
    fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 2) + '\n');
}

const count = (dir) => fs.readdirSync(dir, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(dir, e.name)) : 1), 0);
console.log(`web app copied to ${path.relative(ROOT, TARGET)} (${count(TARGET)} files), extension ${version}`);

if (process.argv.includes('--zip')) {
    const out = path.join(ROOT, 'dist', `openfolk-extension-${version}.zip`);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.rmSync(out, { force: true });
    const parts = ['manifest.json', 'background.js', '_locales', 'app'];
    if (process.platform === 'win32') {
        execFileSync('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path ${parts.map((p) => `'${path.join(EXT, p)}'`).join(',')} -DestinationPath '${out}'`], { stdio: 'inherit' });
    } else {
        execFileSync('zip', ['-qr', out, ...parts], { cwd: EXT, stdio: 'inherit' });
    }
    console.log(`packed ${path.relative(ROOT, out)}`);
}
