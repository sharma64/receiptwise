# ReceiptWise on the App Store

Everything needed to get the iOS build submitted, plus the listing copy and
the answers to App Store Connect's questionnaires. The web app at
`/receipts/` is unaffected by any of this and keeps shipping as a PWA.

The archive and upload steps need a Mac with Xcode. Nothing in this repo can
do them, and no cloud runner here can either — that part is yours.

> Apple moves the goalposts (screenshot sizes, privacy questions, review
> guideline numbers) more often than this file will be updated. Where a
> number is quoted below, App Store Connect's own form at upload time wins.

---

## 0. What is already done

- Capacitor iOS project committed at `ios/`, app ID
  `au.coastlineassistants.receiptwise`, display name **ReceiptWise**,
  iPhone-only, portrait-only.
- Camera and photo-library usage strings, and
  `ITSAppUsesNonExemptEncryption=false`, in `ios/App/App/Info.plist`.
- App icon (1024, square, no alpha) and launch image in the asset catalog,
  generated from `resources/`.
- `www/` staging (`npm run stage`) that ships the web app and nothing else —
  no `server.py`, no CLI, no docs.
- Server-side CORS for `capacitor://localhost`, without which the native app
  cannot reach its server at all (see §6).
- Privacy policy and support pages (`receipts/privacy.html`,
  `receipts/support.html`), both bundled and hosted.
- Screenshots at `store/screenshots/`, regenerable (§4).

## 1. Prerequisites on the Mac

- Xcode (current release), command line tools, CocoaPods.
- Apple Developer Program membership, signed in under Xcode →
  Settings → Accounts.
- Node 18+ (for the staging script).

```sh
git clone <this repo> && cd sparkkit
npm install
npm run sync:ios      # stage www/ then: npx cap sync ios
cd ios/App && pod install && cd ../..
npm run open:ios      # opens ios/App/App.xcworkspace
```

`pod install` and `xcodebuild` are skipped when `cap sync` runs on Linux —
that's the warning you'll see in this repo's history, not a failure.

## 2. In Xcode, once

1. Select the **App** target → Signing & Capabilities → tick *Automatically
   manage signing*, pick your team. Xcode registers the bundle ID.
2. Check General → Minimum Deployments matches what Capacitor 7 requires
   (iOS 14+ at time of writing).
3. Bump `MARKETING_VERSION` (user-facing, e.g. `1.0`) and
   `CURRENT_PROJECT_VERSION` (build number — must increase on every upload).
   Keep `#about-version` in `receipts/index.html` in step with the former.
4. Product → Destination → **Any iOS Device (arm64)**, then Product →
   **Archive**, then Distribute App → App Store Connect → Upload.

Run it on a real phone before archiving. The simulator cannot photograph a
receipt, which is the whole app.

## 3. App Store Connect record

| Field | Value |
| --- | --- |
| Name | `ReceiptWise` |
| Subtitle | `Snap receipts, sort the spend` |
| Bundle ID | `au.coastlineassistants.receiptwise` |
| Primary category | Finance |
| Secondary category | Business |
| Age rating | 4+ |
| Price | Free |
| Primary language | English (Australia) |
| Support URL | `https://receipts.circuitandsoil.au/support.html` |
| Privacy Policy URL | `https://receipts.circuitandsoil.au/privacy.html` |
| Marketing URL | `https://coastlineassistants.au/` (optional) |

Both URLs must be live and reachable *before* you submit — a 404 on the
privacy URL is an automatic rejection. They are served by the existing Caddy
vhost as soon as `receipts/` is deployed (see `deploy/DEPLOY.md`).

### Promotional text (170 char limit)

```
Photograph a receipt and it files itself — merchant, date, GST, category and every line item, ready for the accountant.
```

### Description

```
ReceiptWise turns the glovebox pile into a tidy set of records.

Photograph a receipt and the details are read off it: merchant, date, total,
GST, payment method and each line item. It lands in your list already
categorised, and syncs to the server you connect it to — so receipts filed
from your phone and receipts filed anywhere else end up in the same place.

Built for Australian trades and apprentices. GST and AUD are the default, the
financial year runs July to June, and the categories are the ones that
actually show up on a job: Tools, Materials, Fuel, Vehicle, PPE & Workwear,
Training, Office & Admin, Food & Drink, Home Building.

LINE ITEMS, NOT JUST TOTALS
A docket is rarely one kind of spend. ReceiptWise keeps every line, so the
drill bits can sit under Tools while the sausage roll sits out of the totals
entirely. Junk lines — loyalty points, subtotals — are ignored rather than
deleted, so the record still matches the paper.

AMOUNTS ARE NEVER REWRITTEN
Extracted amounts are locked. You can categorise, annotate and exclude, but
nothing silently edits a figure you'll later lodge.

ALSO
• Search across merchants, categories, notes and line items
• Spend and GST by month or financial year
• CSV export of whatever you're looking at
• Works offline — receipts queue and sync when you're back in range

ReceiptWise needs a sparkkit-receipts server to file to; the app is the
client. If one hasn't been set up for you, there is nothing to connect to
yet.

Extraction is AI-assisted. Review AI-extracted amounts before lodging.
```

### Keywords (100 chars, comma separated, no spaces)

```
receipt,expense,GST,tradie,apprentice,BAS,tax,scanner,logbook,electrician,invoice,australia
```

### What's New (first version)

```
First release.
```

## 4. Screenshots

Required: one set at **6.9-inch iPhone, 1320 × 2868 portrait**. Apple scales
that set down for smaller iPhones, so no other size is needed. No iPad set is
needed — the target is iPhone-only (`TARGETED_DEVICE_FAMILY = 1`; set it back
to `"1,2"` if you ever want iPad, and then a 13-inch iPad set becomes
compulsory).

Five are committed at `store/screenshots/`, in upload order: Receipts, Items,
receipt detail, Totals, Scan. The first three are what shows in search
results.

They are rendered from the real app rather than mocked up. To regenerate:

```sh
# 1. a throwaway server + its demo data
SPARKKIT_RECEIPTS_DB=/tmp/demo.sqlite3 \
SPARKKIT_RECEIPTS_TOKEN=dev-token \
SPARKKIT_RECEIPTS_PORT=8801 python3 receipts/server.py &
node scripts/demo-seed.js http://127.0.0.1:8801 dev-token

# 2. serve the app with that API behind /api on one origin, then
node scripts/screenshots.cjs http://127.0.0.1:5174/receipts/ store/screenshots
```

`scripts/screenshots.cjs` needs Playwright; `scripts/demo-seed.js` is Node
stdlib only. The demo data is invented — no real merchant account, card or
person appears in it.

## 5. App Privacy questionnaire

Answer: **Data Not Collected**.

That is accurate and worth being able to defend: the app has no analytics, no
crash reporting, no advertising SDK and no device identifier. It holds
receipts on the device and on the server *the user* configured. Neither
ReceiptWise nor its publisher receives them.

If the reviewer pushes on it:

- *Does the app send data off-device?* Yes — to the server the user enters in
  Settings, which is the user's own or their operator's. That is the service
  the user chose, not collection by the developer.
- *Is there an ad?* One, in Settings and after a CSV export, for a business
  under shared ownership, labelled "Advertisement" and disclosing that. It is
  a plain outbound link with UTM parameters. No SDK, no receipt data, no
  identifier, no tracking across apps or sites — so **App Tracking
  Transparency does not apply** and no `NSUserTrackingUsageDescription` is
  needed.

Export compliance: `ITSAppUsesNonExemptEncryption` is already `false` in the
plist (standard HTTPS only), so no annual self-classification report and no
CCATS.

## 6. Reviewer notes — read this bit, it is where a rejection comes from

ReceiptWise is a client for a server. With no server configured it shows an
empty list and a prompt to open Settings. A reviewer who downloads it and
taps around with nothing connected sees an app that "does nothing", which is
**Guideline 2.1 — App Completeness**, and if they decide a sign-in is
required to see anything, **4.2**. Give them a working server and say so.

Before submitting:

1. Stand up a demo server — the normal install (`deploy/DEPLOY.md`) on any
   host, a throwaway token, and `node scripts/demo-seed.js <url> <token>` to
   fill it. Leave it up until the app is approved.
2. Put its URL and token in **App Review Information → Notes**, with
   something like:

```
ReceiptWise files receipts to a server the user connects it to; it is the
client half of a self-hosted tool. There is no ReceiptWise account.

To review it:
  Settings tab → Server URL: https://<demo-host>/api
                 Access token: <demo token>
  Then Sync now. The list fills with sample receipts.

The demo server is seeded with invented receipts. Scanning a receipt with the
camera will work against it — any receipt or printed docket will do.

The ad in Settings is for Coastline Assistants, a business under shared
ownership with ReceiptWise. It is labelled, discloses the relationship, and
is a plain link out. No user data is sent to it and the app contains no
advertising SDK.
```

3. Check the demo server allows the native app: it must send
   `access-control-allow-origin: capacitor://localhost`. The default already
   does; override with `SPARKKIT_RECEIPTS_ALLOWED_ORIGINS` if you need to.
   Without it every request from the app fails and the reviewer sees a dead
   app. Verify from any machine:

```sh
curl -i -X OPTIONS https://<demo-host>/api/receipts \
  -H 'origin: capacitor://localhost' -H 'access-control-request-method: GET'
```

   A `204` carrying `access-control-allow-origin` is what you want.

4. Sanity-check on a real phone: scan one receipt, edit a category, export a
   CSV, kill the app, reopen it — the server details must still be there.

## 7. Known gaps

- **The contact address is a guess.** `receipts/privacy.html` and
  `receipts/support.html` both point at `hello@coastlineassistants.au`.
  Nobody confirmed that mailbox exists. Apple does check that support
  contact, so make it real or change it in both files before submitting.

- **The app is useless without a server.** That is the design, but it is also
  the main review risk and the main support burden. §6 is not optional.
- **The native build has no cookie sign-in.** The username/password card is
  hidden under Capacitor because a cookie is never sent cross-origin from
  `capacitor://localhost`; the native app uses the bearer token instead. If
  you'd rather natives sign in properly, that's a server change
  (`Access-Control-Allow-Credentials` plus a cookie policy WKWebView will
  honour), not an app one.
- **Naming is split.** The app, icon and listing say ReceiptWise; the server,
  its docs and the systemd unit still say SparkKit Receipts. Users never see
  the latter, but a reviewer reading the privacy policy and then the server's
  response headers might. Worth unifying before the second release.
- **`receipts/partner.js` is Sharma's build.** A handover build sets
  `PARTNER = null`, which removes every ad surface, and then §5's ad answers
  no longer apply.
