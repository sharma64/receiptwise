'use strict';

// Render App Store screenshots from the real web app.
//
// App Store Connect wants one set at the 6.9" iPhone size, 1320 x 2868
// portrait. The app is a web app, so the honest way to produce those is to
// drive it at the matching logical viewport (440 x 956) at 3x rather than
// mock anything up: what ships is what is shown.
//
//   node scripts/screenshots.cjs <base-url> <out-dir>
//
// The base URL must serve the app with a seeded server behind /api (see
// deploy/APPSTORE.md). Nothing here writes to the repo.

const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');

const BASE = (process.argv[2] || 'http://127.0.0.1:5174/receipts/').replace(/\/?$/, '/');
const OUT = process.argv[3] || path.join(__dirname, '..', 'store', 'screenshots');
const SIZE = { width: 440, height: 956 };

// Order matters: the App Store shows the first three in search results, so
// lead with the filled-in app rather than the empty capture screen.
const shots = [
  { name: '1-receipts', go: 'list' },
  {
    name: '2-items', go: 'items',
    async prep(page) {
      await page.selectOption('#iflt-view', 'review');
      await page.waitForTimeout(300);
    },
  },
  {
    name: '3-detail', go: 'list',
    async prep(page) {
      await page.locator('#receipt-list .r-row').first().click();
      await page.waitForTimeout(400);
    },
  },
  { name: '4-totals', go: 'totals' },
  { name: '5-scan', go: 'scan' },
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: SIZE, deviceScaleFactor: 3, locale: 'en-AU', timezoneId: 'Australia/Sydney',
  });
  const errs = [];
  page.on('pageerror', (e) => errs.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text()}`); });

  await page.goto(BASE);
  // Start from a clean device so the shots never carry earlier test state.
  await page.evaluate(() => {
    localStorage.clear();
    indexedDB.deleteDatabase('sparkkit-receipts');
  });
  await page.reload();
  // The list only renders once its tab is opened, so open it and wait there
  // for the first sync to land before taking anything.
  await page.click('.tab[data-go="list"]');
  await page.waitForFunction(
    () => document.querySelectorAll('#receipt-list .r-row').length > 0,
    null, { timeout: 30000 },
  );

  for (const shot of shots) {
    await page.click(`.tab[data-go="${shot.go}"]`);
    await page.waitForTimeout(400);
    if (shot.prep) await shot.prep(page);
    const file = path.join(OUT, `iphone-6.9-${shot.name}.png`);
    await page.screenshot({ path: file });
    console.log(`${path.basename(file)}  ${SIZE.width * 3}x${SIZE.height * 3}`);
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(200);
  }

  console.log(errs.length ? `ERRORS:\n  ${errs.join('\n  ')}` : 'ERRORS: none');
  await browser.close();
  process.exitCode = errs.length ? 1 : 0;
})();
