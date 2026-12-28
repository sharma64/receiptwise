'use strict';

// Stage the ReceiptWise web app into www/ for the native build.
//
// The iOS bundle gets the web app and nothing else: receipts/ also holds the
// Python server, the CLI and the docs, none of which belong in a shipped app.
// So this copies an explicit allowlist rather than the directory.
//
// sw.js is deliberately absent — the native shell serves these files locally,
// so the service worker has nothing to cache and does not register (see
// app.js, which skips registration under Capacitor).

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const SRC = path.join(ROOT, 'receipts');
const OUT = path.join(ROOT, 'www');

const FILES = [
  'index.html',
  'privacy.html',
  'support.html',
  'styles.css',
  'sync.js',
  'partner.js',
  'app.js',
  'manifest.webmanifest',
  'icons/icon.svg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/apple-touch-icon.png',
];

fs.rmSync(OUT, { recursive: true, force: true });
for (const rel of FILES) {
  const from = path.join(SRC, rel);
  if (!fs.existsSync(from)) throw new Error(`Missing web asset: receipts/${rel}`);
  const to = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}
console.log(`Staged ${FILES.length} files into www/`);
