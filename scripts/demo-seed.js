'use strict';

// Fill a ReceiptWise server with demo receipts.
//
// Two jobs, one dataset: the App Store screenshots in store/, and the demo
// server an App Store reviewer signs into (they have no receipts of their
// own, and an empty app reviews badly). Everything here is invented — no real
// merchant account, card or person.
//
//   node scripts/demo-seed.js <server-url> <token>
//   node scripts/demo-seed.js http://127.0.0.1:8801 dev-token
//
// Node stdlib only, so it runs on the Mac without an install. Writes through
// the public API, so it works against a remote server too.

const URL_ARG = process.argv[2] || 'http://127.0.0.1:8801';
const TOKEN = process.argv[3] || process.env.SPARKKIT_RECEIPTS_TOKEN || '';
const BASE = URL_ARG.replace(/\/+$/, '');

const RECEIPTS = [
  {
    merchant: "Middy's Electrical", date: '2026-11-28', total: 184.60, gst: 16.78,
    category: 'Materials', payment_method: 'EFTPOS',
    notes: 'Rough-in for the Kingscliff townhouse job.',
    items: [
      { description: '4mm TPS twin+earth 100m', amount: 112.00 },
      { description: 'Clipsal 10A switch plate x6', amount: 41.40 },
      { description: 'Cable ties 100pk', amount: 12.50 },
      { description: 'Insulation tape black x3', amount: 18.70 },
    ],
  },
  {
    merchant: 'Bunnings Tweed Heads South', date: '2026-11-26', total: 97.85, gst: 8.90,
    category: 'Tools', payment_method: 'Visa …4417',
    notes: 'Sausage roll is not a work expense.',
    items: [
      { description: 'Side cutters 200mm', amount: 44.95 },
      { description: 'Hole saw 32mm', amount: 28.90 },
      { description: 'Marking pencils 10pk', amount: 7.00 },
      { description: 'Flyer buys points', amount: null },
      { description: 'Snacks - sausage roll', amount: 5.00 },
      { description: 'Drill bit set', amount: 12.00 },
    ],
  },
  {
    merchant: 'Ampol Banora Point', date: '2026-11-25', total: 112.40, gst: 10.21,
    category: 'Fuel', payment_method: 'Visa …4417', notes: null,
    items: [{ description: 'Unleaded 91 - 68.2L', amount: 112.40 }],
  },
  {
    merchant: 'RS Components', date: '2026-11-21', total: 268.15, gst: 24.38,
    category: 'Materials', payment_method: 'Account', notes: null,
    items: [
      { description: 'Clipsal RCBO 20A x4', amount: 196.00 },
      { description: 'DIN rail 1m', amount: 18.15 },
      { description: 'Cable gland M20 x10', amount: 54.00 },
    ],
  },
  {
    merchant: 'Totally Workwear Tweed', date: '2026-11-18', total: 229.00, gst: 20.82,
    category: 'PPE & Workwear', payment_method: 'EFTPOS', notes: null,
    items: [
      { description: 'Steel cap boots', amount: 159.00 },
      { description: 'Hi-vis long sleeve x2', amount: 70.00 },
    ],
  },
  {
    merchant: 'TAFE NSW', date: '2026-11-14', total: 485.00, gst: 0,
    category: 'Training', payment_method: 'BPAY', notes: 'GST-free - education.',
    items: [{ description: 'Cert III stage 3 fees', amount: 485.00 }],
  },
  {
    merchant: 'Kmart Tweed City', date: '2026-11-12', total: 64.00, gst: 5.82,
    category: 'Other', payment_method: 'EFTPOS', notes: 'Towels are personal.',
    items: [
      { description: 'Storage tubs x4', amount: 36.00 },
      { description: 'Phone charger cable', amount: 12.00 },
      { description: 'Towels', amount: 16.00 },
    ],
  },
  {
    merchant: 'Beaumont Tiles', date: '2026-11-08', total: 742.30, gst: 67.48,
    category: 'Home Building', payment_method: 'Visa …4417',
    notes: 'Own place, not the business.',
    items: [
      { description: 'Floor tiles 600x600 - 18sqm', amount: 648.00 },
      { description: 'Tile adhesive 20kg x3', amount: 94.30 },
    ],
  },
  {
    merchant: 'Repco Tweed Heads', date: '2026-11-05', total: 158.90, gst: 14.45,
    category: 'Vehicle', payment_method: 'Visa …4417', notes: null,
    items: [
      { description: 'Oil filter', amount: 24.90 },
      { description: 'Engine oil 5W-30 5L', amount: 68.00 },
      { description: 'Wiper blades pair', amount: 66.00 },
    ],
  },
  {
    merchant: 'Cabarita Bakery', date: '2026-11-04', total: 18.50, gst: 1.68,
    category: 'Food & Drink', payment_method: 'Cash',
    notes: 'Smoko with the leading hand.',
    items: [
      { description: 'Coffee x2', amount: 9.00 },
      { description: 'Pies x2', amount: 9.50 },
    ],
  },
  {
    merchant: 'Officeworks Tweed', date: '2026-10-30', total: 86.45, gst: 7.86,
    category: 'Office & Admin', payment_method: 'EFTPOS', notes: null,
    items: [
      { description: 'A4 printer paper 2 reams', amount: 24.00 },
      { description: 'Invoice book', amount: 18.45 },
      { description: 'Toner cartridge', amount: 44.00 },
    ],
  },
  {
    merchant: 'Lawrence & Hanson', date: '2026-10-24', total: 421.75, gst: 38.34,
    category: 'Materials', payment_method: 'Account', notes: null,
    items: [
      { description: 'Downlights 90mm x12', amount: 288.00 },
      { description: 'Flex & plug 10A x6', amount: 71.75 },
      { description: 'Junction boxes x10', amount: 62.00 },
    ],
  },
];

// Review state applied afterwards, so the Items screen shows the workflow:
// junk lines ignored rather than deleted, a few items moved off their
// receipt's category.
const IGNORE = ['Snacks - sausage roll', 'Flyer buys points', 'Towels'];
const RECATEGORISE = {
  'Drill bit set': 'Tools',
  'Phone charger cable': 'Office & Admin',
  'Insulation tape black x3': 'Materials',
  'Marking pencils 10pk': 'Materials',
};

const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));

// A stand-in for the photo the phone would have taken. SVG so this script
// needs no image library and no browser.
function docket(r) {
  const lines = r.items.filter((i) => i.amount != null).slice(0, 5);
  const parts = [];
  let y = 26;

  const text = (x, dy, str, opts = '') => parts.push(`<text x="${x}" y="${y + dy}"${opts}>${str}</text>`);
  const row = (label, right, bold) => {
    const w = bold ? ' font-weight="700"' : '';
    text(22, 0, esc(label).slice(0, 17), w);
    parts.push(`<text x="166" y="${y}" text-anchor="end"${w}>${right}</text>`);
    y += 15;
  };

  text(94, 0, esc(r.merchant.toUpperCase()).slice(0, 26), ' text-anchor="middle" font-weight="700" font-size="11"');
  y += 14;
  text(94, 0, `${r.date} &#183; TAX INVOICE`, ' text-anchor="middle" font-size="8" fill="#6b6358"');
  y += 18;

  for (const i of lines) row(i.description, i.amount.toFixed(2));

  const rule = () => {
    parts.push(`<line x1="22" y1="${y - 4}" x2="166" y2="${y - 4}" stroke="#b9b0a1" stroke-dasharray="3 3"/>`);
    y += 10;
  };
  rule();
  row('TOTAL', `$${r.total.toFixed(2)}`, true);
  row('GST incl', (r.gst || 0).toFixed(2));
  rule();
  text(94, 0, `${esc(r.payment_method)} &#183; THANK YOU`, ' text-anchor="middle" font-size="8" fill="#6b6358"');
  y += 14;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="320" viewBox="0 0 240 320">`
    + `<rect width="240" height="320" fill="#2f2922"/>`
    + `<g transform="translate(26 ${Math.max(14, (320 - y) / 2)}) rotate(-1.4 94 0)">`
    + `<rect x="0" y="0" width="188" height="${y}" fill="#f6f1e6"/>`
    + `<g font-family="monospace" font-size="9" fill="#24201c">${parts.join('')}</g>`
    + `</g></svg>`;
  return 'data:image/svg+xml;base64,' + Buffer.from(svg, 'utf8').toString('base64');
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(TOKEN ? { authorization: `Bearer ${TOKEN}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

// Stable ids, so re-running the seed updates the same twelve receipts rather
// than adding twelve more.
const demoId = (index) => `demo-0000-0000-0000-${String(index + 1).padStart(12, '0')}`;

(async () => {
  for (const [index, r] of RECEIPTS.entries()) {
    await api('/receipts/upsert', {
      method: 'POST',
      body: { ...r, id: demoId(index), is_receipt: true, currency: 'AUD', thumb: docket(r) },
    });
  }
  console.log(`Seeded ${RECEIPTS.length} receipts.`);

  const { items } = await api('/receipts/items?include_excluded=1&limit=500');
  const edits = [];
  for (const row of items) {
    if (IGNORE.includes(row.description)) edits.push({ ref: row.ref, excluded: true });
    const cat = RECATEGORISE[row.description];
    if (cat) edits.push({ ref: row.ref, category: cat });
  }
  if (edits.length) await api('/receipts/items/update', { method: 'POST', body: { updates: edits } });
  console.log(`Applied ${edits.length} item review edits.`);
})().catch((err) => {
  console.error(String(err.message || err));
  process.exitCode = 1;
});
