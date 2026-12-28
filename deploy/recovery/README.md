# Recovering a phone's local receipt copy

The PWA keeps a full copy of every receipt it synced in the browser's local
database — records, line items and docket photos. When the server goes away,
that copy is often the only one left.

`recover.html` reads it out. It never writes, never deletes, and never touches
the network.

## The one thing that matters: the hostname

Browsers wall a site's stored data off **per origin**. Data written by the app
at `https://receipts.example.au` is readable *only* by a page served from
`https://receipts.example.au`. Serving this page anywhere else — a different
subdomain, an IP, localhost, a tunnel — will find nothing, however identical
the page looks. There is no way around this; it is the browser's security
model, not a configuration option.

So: serve `recover.html` at the exact hostname the app was used on.

## Serving it

Point the hostname's DNS at the new box, then serve this one file over HTTPS
with **no API behind it**.

Caddy:

```
receipts.example.au {
    root * /srv/receipts-recovery
    file_server
}
```

nginx:

```
server {
    server_name receipts.example.au;
    root /srv/receipts-recovery;
    location / { try_files $uri $uri/ =404; }
}
```

Both deliberately leave `/api/*` unserved. That is the safe configuration, and
it is worth understanding why rather than taking it on trust.

## Why a missing API is the safe choice

The app's sync ends by deleting any local record the server didn't return:

```js
const { receipts } = await serverFetch('/receipts');
...
for (const [id, r] of localById) {
  if (!serverIds.has(id) && !r._dirty) await dbDelete(id);
}
```

`serverFetch` throws on anything that is not a clean success — no DNS, a
refused connection, a 404, a 401 — and the throw happens before the delete
loop. So a *missing* API is harmless.

The dangerous case is an API that answers **successfully with an empty list**:
that is a legitimate "the server has no receipts", and the app will faithfully
delete the phone's copy to match. Never point the app at a fresh, empty server
before the data is exported.

`recover.html` sidesteps this entirely by not containing the sync code at all.
Recover first; stand the real app back up afterwards.

## Using it

Open `https://<the original hostname>/recover.html` on the phone. It reports
what it found and offers:

- **Download everything (JSON)** — the complete copy, photos included. This is
  the one to keep; it can be replayed into a server later via
  `POST /receipts/upsert`.
- **JSON without photos** — same records, much smaller.
- **Receipts CSV** / **Items CSV** — the same columns the app's own exports
  produce. Readable, but no photos.

If a download won't save, **Show JSON on screen** renders it for copy-paste.

## If it finds nothing

iOS clears a site's stored data after about seven days without a visit, unless
the site was added to the Home Screen. It clears the cached app shell and the
database together, so "the app itself wouldn't load offline" is a strong hint
that the data went with it.

Remaining places to look:

- a database snapshot from the old server, if one was ever taken
- the original photos in whatever chat or share the receipts were filed through
- another device that used the same site and still has its own copy
