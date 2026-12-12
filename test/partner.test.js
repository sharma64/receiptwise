'use strict';

const assert = require('node:assert/strict');
const partner = require('../receipts/partner.js');

const p = partner.partner();
assert.ok(p && p.url && p.name, 'a configured partner exposes a name and url');

// Links carry attribution the partner site can read, and the placement that earned the click.
const link = new URL(partner.linkFor('settings'));
assert.equal(link.origin + link.pathname, 'https://coastlineassistants.au/');
assert.equal(link.searchParams.get('utm_source'), 'receiptwise');
assert.equal(link.searchParams.get('utm_medium'), 'app');
assert.equal(link.searchParams.get('utm_campaign'), 'settings');
assert.equal(new URL(partner.linkFor('export-items')).searchParams.get('utm_campaign'), 'export-items');
assert.equal(new URL(partner.linkFor()).searchParams.has('utm_campaign'), false);

// White-label builds clear the slot: every surface must go quiet, not half-render.
assert.equal(partner.linkFor('settings', null), null);
// Only https destinations are ever linked.
assert.equal(partner.linkFor('settings', { name: 'X', url: 'http://example.com/' }), null);
assert.equal(partner.linkFor('settings', { name: 'X', url: 'not a url' }), null);

console.log('partner slot tests passed');
