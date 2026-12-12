'use strict';

// Build-time partner slot.
//
// ReceiptWise is handed to clients who point it at their own agent/server
// (see AGENTS.md), so the app must be shippable with no partner at all:
// set PARTNER to null and every partner surface disappears — no markup, no
// link, no stored state. Sharma's build points it at Coastline Assistants,
// which handles enquiry and admin follow-up for the same local trades that
// use this app.
//
// Anything here is plain advertising and is labelled as such in the UI. It
// never sends receipt data anywhere: the surfaces are links, nothing more.
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.ReceiptWisePartner = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, () => {
  const PARTNER = {
    name: 'Coastline Assistants',
    url: 'https://coastlineassistants.au/',
    heading: 'Admin eating your evenings?',
    blurb: 'Coastline Assistants handles enquiries and admin for small local trades '
      + 'across the Tweed Valley and coast: messages caught, replies drafted in your '
      + 'voice for you to approve, quote and job follow-ups tracked. Nothing is sent '
      + 'to a customer without your say-so.',
    exportPrompt: 'Handing this to someone else to deal with? Coastline Assistants does '
      + 'the admin follow-up for local trades.',
    cta: 'See how it works',
    // Shown so nobody mistakes this for an unrelated third-party ad.
    disclosure: 'Coastline Assistants is run by the people who make ReceiptWise.',
  };

  const partner = () => (PARTNER && PARTNER.url && PARTNER.name ? PARTNER : null);

  // Their site reads utm_source for channel attribution; placement tells us
  // which surface earned the click.
  const linkFor = (placement, p = partner()) => {
    if (!p) return null;
    let url;
    try { url = new URL(p.url); } catch { return null; }
    if (url.protocol !== 'https:') return null;
    url.searchParams.set('utm_source', 'receiptwise');
    url.searchParams.set('utm_medium', 'app');
    if (placement) url.searchParams.set('utm_campaign', String(placement).slice(0, 40));
    return url.toString();
  };

  return { partner, linkFor };
}));
