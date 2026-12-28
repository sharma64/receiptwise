// ReceiptWise — rescue the phone's local copy without a server.
//
// Paste this whole thing into a JavaScript console that is attached to the
// ReceiptWise page (Safari Web Inspector: Mac Safari -> Develop -> <your
// iPhone> -> receipts..., with the phone plugged in and Web Inspector turned
// on under iPhone Settings -> Apps -> Safari -> Advanced).
//
// It only reads. It writes nothing, syncs nothing, and deletes nothing.
//
// It saves receiptwise-backup.json to the phone (Files app), containing every
// receipt the phone holds, photos and line items included — a full-fidelity
// copy, unlike the CSV exports. AirDrop it to the Mac afterwards.
//
// If the download is awkward, the data is also left on window.__receipts, so
// from the Mac's console you can run:  copy(JSON.stringify(window.__receipts))
// and it lands on the Mac's clipboard.

(async () => {
  const open = () => new Promise((res, rej) => {
    // Version 1 matches the app, so this never triggers an upgrade.
    const r = indexedDB.open('sparkkit-receipts', 1);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('blocked — close other ReceiptWise tabs'));
  });

  let conn;
  try {
    conn = await open();
  } catch (e) {
    console.error('Could not open the database:', e);
    return;
  }

  if (!conn.objectStoreNames.contains('receipts')) {
    console.warn('No "receipts" store on this origin — nothing cached here.');
    console.warn('Check you are on the same hostname the app always used.');
    return;
  }

  const all = await new Promise((res, rej) => {
    const q = conn.transaction('receipts', 'readonly').objectStore('receipts').getAll();
    q.onsuccess = () => res(q.result || []);
    q.onerror = () => rej(q.error);
  });

  window.__receipts = all;

  const withPhoto = all.filter((r) => r.thumb).length;
  const items = all.reduce((n, r) => n + ((r.items || []).length), 0);
  const dates = all.map((r) => r.date).filter(Boolean).sort();
  console.log(`receipts: ${all.length}  (with a photo: ${withPhoto})`);
  console.log(`line items: ${items}`);
  console.log(`date range: ${dates[0] || '?'} to ${dates[dates.length - 1] || '?'}`);
  console.log('also available as window.__receipts');

  if (!all.length) {
    console.warn('Nothing stored. The cache may have been cleared.');
    return;
  }

  const blob = new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'receiptwise-backup.json';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 10000);
  console.log('saved receiptwise-backup.json');
})();
