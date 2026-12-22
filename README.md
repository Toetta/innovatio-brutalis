# Innovatio Brutalis — Deep links

This repo is a static site. Deep links are implemented as a *separate*, main-site-only module.

## Static SEO/AEO publishing

Run `npm run build` before publishing (Cloudflare Pages build command: `npm run build`, output directory: `.`).
The build preserves the shop catalog step and also generates:

- Swedish and English prototyping, mechatronics and laser services from [content/pages](content/pages).
- Swedish and English 3D printing pages from [content/print](content/print). The source pairs both translations and their URLs. A case may also have an English version under the `en` key.
- Article pages and the article index from [content/articles](content/articles).
- A shared case layout and case index from [content/cases](content/cases).
- [sitemap.xml](sitemap.xml), by discovering canonical HTML pages without `noindex`, including English pages.

Keep generated HTML in version control so a static host can serve it without JavaScript rendering or a runtime build.
Edit the source JSON, not generated HTML. Rebuild after CMS changes; ensure the deployment runs the build
when publishing directly from Decap. The SEO CI workflow runs the build and tests but does not deploy or push commits.

Article URLs are `/articles/<slug>/`; old `/articles/#/<slug>` links redirect to them, including during
the site's persistent-player navigation. `published: false` excludes an entry completely.
`indexable: false` keeps a published URL accessible with `noindex`, but excludes it from the index and sitemap
(used for the original CMS test article). Rebuilding removes only marked generated HTML for removed,
renamed or unpublished sources.

Required published article fields: `slug` (matching its filename), `title`, `description`, `date`,
`published`, and `body`. Optional fields: `author`, `modified`, `image`, `image_alt`, `category`, `indexable`.
An absent author is credited to Innovatio Brutalis, not an invented person. Case sources use the same format,
but no publication date is invented for an undated project. `sources` records evidence, and `todo`
records missing project details; unpublished case templates must not be published until those facts exist.

The dependency-free renderer supports paragraphs, headings, flat ordered/unordered lists, emphasis,
links, images, quotations, rules and fenced code blocks. Raw HTML is escaped; unsafe URLs and malformed
code fences fail the build. Body headings never introduce a second H1. Complex/nested Markdown is not supported.

Sitemap `lastmod` uses Git history of each page and its content sources rather than build timestamps.
Dates are omitted for uncommitted changes instead of publishing a stale timestamp; committing and rebuilding
supplies their actual Git date. Identical generated files are not rewritten.

Printing quotes require a 3D model and a free-text quantity (including quantities per part). The form accepts up to five STEP/STP, STL or 3MF files totalling 10 MB. The browser only uploads files on submission. The Pages function verifies Turnstile, checks the model headers and emails the files to the workshop via Resend. It does not publish models, create file links or insert records into D1. The checks do not prove printability or safety. Handle incoming attachments as untrusted. CAD enquiries have a separate subject and contain no models or quantities. The form works independently of any mail app. The manual email option includes Gmail on the web and requires attaching the files there. The address remains visible without JavaScript.

The company uses Schema.org `ProfessionalService` (a valid LocalBusiness/Organization subtype),
with the existing Person entity and precise service area. Phone numbers, VAT IDs, company LinkedIn links
and certifications are not added without evidence.

### Business analytics

The existing GA4 configuration is unchanged. Delegated click tracking in [assets/site.js](assets/site.js)
works after normal and persistent-player navigation:

- `contact_click`, `email_click`
- `quote_request` (the print form emits this event once after the mail service accepts the request)
- `service_cta_click`, `prototype_page_cta`
- `case_click`, `file_download`
- `laser_page_cta` (contact clicks on either laser page)
- `laser_quote_request` (legacy explicit quote-CTA support; not emitted by plain email links)
- `laser_to_prototyping_click`, `laser_to_cnc_click`, `laser_to_print_click` (same-origin service links)

Events include `page_location`, `page_path`, service/category and link text, never form values.
Optional `data-ga-service` and `data-ga-category` override the page-derived labels.
Automatic GA4 download measurement can also emit `file_download`; disable that enhanced-measurement
option in GA4 if using this site's broader PDF/CAD-file tracking to avoid duplicate reports.

### Mechatronics and embedded positioning

The development chain includes mechanics, electronics, firmware and app communication:
from ideas and system architecture to working physical and connected prototypes.
The Swedish [mechatronics source](content/pages/mekatronik.json) generates `/mekatronik/`;
the [English source](content/pages/mechatronics.json) generates `/en/mechatronics/`.
Both use the existing static page template, Service schema, service area, language pairing and CTA tracking.

The owner supplied a concrete valve-control example: ESP32/Arduino platform context, firmware written
in **MicroPython on ESP32**, e-ink display, RFID and wireless communication with an iOS application.
BLE or Wi-Fi is selected according to application requirements; do not assert that both were implemented
in a particular delivered unit. Arduino is not evidence of Arduino/C++ firmware. General RFID/NFC capability
must not be turned into an undocumented NFC implementation in this project.

The [valve-control case draft](content/cases/mekatronik-ventilstyrning-esp32.json) remains `published: false`.
Its source note records the owner's brief. Document problem, system requirements, mechanics, electronics,
firmware, chosen communication, interfaces, tests and results before publishing it.
Do not invent components, quantities, specifications, safety certifications or delivery outcomes.

Acceptance criteria for this extension:

1. Mechatronics is visible on both home pages and prototyping hubs.
2. ESP32 and Arduino appear naturally on relevant service pages.
3. BLE, Wi-Fi, RFID/NFC and e-ink describe owner-confirmed prototype capabilities.
4. Mechanics, electronics, firmware and app communication are presented as an integrated system.
5. The valve-control example includes the confirmed MicroPython/ESP32 implementation.
6. Mechanical and embedded prototyping pages have static content, metadata, schema, sitemap entries and internal links;
   actual search rankings remain outside the control of this implementation.
7. Project details beyond the supplied brief require supporting documentation.

### CO₂ laser capability and technical boundaries

The owner-confirmed configuration is Bambu Lab R1, **55 W CO₂**, **600 × 300 mm** normal work area,
with **Riser Base and Auto-feed Conveyor installed**. Conveyor supports material up to **3 000 mm long**
through incremental feeding; it does not increase the active 600 mm processing width.
No Riser clearance or maximum material thickness is documented as a verified production specification.
The manufacturer's demonstrations of up to 20 mm acrylic or 18 mm black walnut must not become
guarantees for this service. Assess material, thickness, edge quality and process per application.

The [Swedish source](content/pages/laser.json) and [English source](content/pages/laser-en.json) generate
`/laser/` and `/en/laser/`, with reciprocal hreflang, Service schema and automatic sitemap discovery.
Customer benefit and process selection come before machine specifications. Transparent acrylic is
explicitly supported; generic claims about cutting all plastics or bare metal are not.
PVC/Vinyl is offered for 3D printing only and must never be offered for laser cutting or engraving.

**Internal safety information:** Bambu Lab describes the normally enclosed R1 as Class 1. When Riser Base
or Conveyor is used, the enclosure is incomplete and the configuration is **Class 4**. The installed
Riser/Conveyor configuration must not be presented as Class 1 or suitable for unattended operation.
Professional use requires correct CO₂ laser protection and a trained operator, following the manufacturer's
instructions. This documentation is not a substitute for operating instructions or a site-specific assessment.

Laser links are included on both home pages and the prototyping, mechatronics, engineering, print and CNC
pages. The seven main navigation choices are Start, Utveckling, Tillverkning, Case, Projekt, Artiklar and Webshop
(translated on English pages). Development groups prototyping, mechatronics and engineering; Manufacturing
contains 3D printing, Laser, CNC and scanning in that order; Projects contains coding, bookkeeping and vehicle projects.
Parents and children retain active states from the existing path/meta section detection. All child URLs remain
real links in the DOM. Page-provided contact shortcuts remain separate from the seven choices.
Desktop dropdowns support mouse hover, click, Tab, Arrow Down and Escape; outside clicks close them.
At 900 px and below, the Menu button exposes the same links with click-operated accordion groups.
Triggers provide `aria-controls`/`aria-expanded`; focus outlines remain visible.
Navigation and language markup update in place, while the Spotify iframe is retained. The player has its own
right-aligned, separated row within the existing 1080 px content width, rather than compressing the nav pills.
On mobile, the Spotify bar and panel use the available width so the 520 px player does not expand the page.
Its former “CNC & Laser” label is now “CNC”, with the C500 engraving function retained as secondary content.
Language switching pairs `/laser/` and `/en/laser/` using the existing same-slug route convention.
The laser sources also contain optional `sections`, inserted before a unique `before_heading` in the body.
Each contains escaped Markdown `body` or a `video` with `youtube_id`, `heading`, `intro` and `title`.
Invalid video IDs or missing/duplicate target headings fail the build. Videos reuse the existing responsive
`video-feature` / `video-frame` CSS, use YouTube's privacy-enhanced origin and lazy loading, and never autoplay.
The demonstration is not evidence of tested commercial capacity. Industrial gasket, seal and shim work
requires verification of the exact material grade/compound; no whole rubber family is offered as laser-safe.
[llms.txt](llms.txt) is maintained directly, not generated; it includes laser capability and process boundaries.

The [multi-process case template](content/cases/mekatronisk-prototyp-laser-3d-print.json) is unpublished.
It is not evidence of a completed project. Laser-cut components must not be attributed to the existing
MicroPython/ESP32 valve-control project without actual documentation.

### Validation and external setup

Run `npm run test:seo` after the build. It checks static content, metadata, H1 counts, canonical/hreflang
pairs, local links/images/fragments, schema, publication state, source-backed case facts, robots and
private-response noindex behavior. Existing shipping tests remain available with `npm test`.

Private static pages have `noindex`; Pages middleware also adds `X-Robots-Tag: noindex` to API, account,
admin, checkout and token payment responses without changing their body, status or CORS headers.
Search crawlers remain allowed to fetch pages and see the noindex directive.

[robots.txt](robots.txt) allows OAI-SearchBot and ordinary search engines while disallowing GPTBot.
[llms.txt](llms.txt) lists factual services and primary pages. These files express indexing/training policy;
they are not access controls or a guarantee of crawler compliance.

After deployment, submit the sitemap in Search Console and verify indexing and live canonical URLs there.
Google Business Profile and GA4 reporting settings require separate account access; no verification tokens
or credentials are embedded here. Rankings and AI citations cannot be guaranteed by code changes.

## Deep link module

- JS: `/assets/site-deeplinks.js`
- CSS: highlight class `.deep-link-highlight` in `/css/style.css`

## FU API auth (pull/ack)

The Cloudflare Pages Functions endpoints used by FU-Bookkeeping require an API key in the request header:

- Header: `X-FU-Key: <key>`

The server compares it against a secret from the Pages runtime environment (`context.env`). Supported secret names:

- `FU_KEY` (preferred)
- `FU-KEY` (supported)
- `FU_SYNC_KEY` (legacy/backward compatible)

If the header is missing/empty or does not match, the API returns:

- `403 {"ok":false,"error":"Forbidden"}`

---

## Maintenance mode

This repo includes a global Cloudflare Pages maintenance mode via [functions/_middleware.js](functions/_middleware.js).

### Toggle on/off

Set the Pages environment variable:

- `MAINTENANCE_MODE=1` or `true` to enable
- `MAINTENANCE_MODE=0` or empty to disable

When enabled, the public site returns a temporary maintenance page showing:

- `/assets/konstpaus.png`

### Behaviour

- Public site routes return HTTP `503`
- The maintenance response is sent with `Cache-Control: no-store`
- `/assets/konstpaus.png` is exempt so the image can load
- `/api/*`, `/admin/*`, and `/admin-custom/*` are exempt so backend/admin flows can keep working during the pause

### Cloudflare Pages

In Cloudflare Pages:

1. Open the project
2. Go to `Settings` -> `Environment variables`
3. Add or update `MAINTENANCE_MODE`
4. Redeploy the environment if Cloudflare asks for a new deployment

---

## Custom Payment Links (private quotes)

This repo includes a minimal “Custom Payment Links” system for customer-specific work/orders **without** publishing anything in the product catalog.

### Admin auth

Admin endpoints require:

- Header: `X-Admin-Key: <key>`
- Compared against Pages env var: `ADMIN_CUSTOM_KEY`

### Admin UI

- URL: `/admin/#payment-links`
- Behavior: you paste the `X-Admin-Key` once; it’s stored in `localStorage` in your browser.

### Public pay page

- URL: `/pay/<token>`
- Note: served by a Pages Function and includes `<meta name="robots" content="noindex">`.
- Payment: redirects to Stripe Checkout for card payment.
- Receipt email: Stripe can email a receipt to the customer if receipts are enabled in your Stripe Dashboard.

### API endpoints (summary)

- Admin:
   - `POST /api/admin/custom-quotes`
   - `GET /api/admin/custom-quotes?status=&q=`
   - `GET /api/admin/custom-quotes/:id`
   - `PUT /api/admin/custom-quotes/:id` (note: cannot set `status=paid`; Stripe-only)
   - `POST /api/admin/custom-quotes/:id/lines`
   - `PUT /api/admin/custom-quotes/:id/lines/:lineId`
   - `DELETE /api/admin/custom-quotes/:id/lines/:lineId`

- Public (token based):
   - `GET /api/custom-quotes/:token`
   - `POST /api/custom-quotes/:token/mark-viewed`
   - `POST /api/custom-quotes/:token/checkout` (creates Stripe Checkout Session)

### Stripe webhooks

Endpoint:

- `POST /api/webhooks/stripe`

For custom payment links, add at least:

- `checkout.session.completed`
- `payment_intent.succeeded` (already used for webshop orders)

### FU auto-bookkeeping (custom payment links)

When a custom quote is paid via Stripe Checkout, the Stripe webhook queues a voucher payload into `fu_sync_payloads` with:

- `entity_type = custom_quote`
- `kind = sale`

FU-Bookkeeping can then import it via `/api/fu/pull` + ack via `/api/fu/ack`.

Optional env var:

- `FU_VAT_ACCOUNT` (defaults to `2611`)

### FU export

Fetch paid quotes as FU payloads (admin protected):

- `GET /api/fu/custom-quotes?status=paid&since=YYYY-MM-DD`

### Defaults

- Categories are constrained in the UI to: `3d_scan`, `cnc`, `3d_print`, `construction`, `product_sale`, `other`.
- Account suggestions (editable per row):
   - Service lines (`service_*`): `3041`
   - Product lines (`product`): `3011`
   - Shipping (`shipping`): `3520`
   - Discount (`discount`): `3730` (discount is typically a negative net line)

### Hard safety guard (FU-Bookkeeping)

`site-deeplinks.js` is designed to be **completely harmless** to FU-Bookkeeping:

- If the current URL path contains `fu-bookkeeping`, it returns immediately.
- If the document has `body[data-app="fu-bookkeeping"]`, it returns immediately.
- If any loaded script URL contains `fu-bookkeeping`, it returns immediately.
- Additionally, it **never runs on `/assets/*` pages** (visualisers/tools/popups) to avoid interfering with standalone apps.

No FU-Bookkeeping code was modified.

## URL format (canonical)

Canonical format is **querystring**:

- `?tab=<tabOrSection>&page=<n>&card=<id>`

The module also *accepts* hash variants like `#/?tab=...` or `#/route?tab=...` for compatibility, but it updates the URL using querystring.

## How it works

When a deep link is opened, the module attempts (in this order):

1. **Tab/section**
   - Primary: `window.SiteNav.switchTab(tab)` if it exists.
   - Fallback: scroll to `[data-tab="<tab>"]` or `id="<tab>"`.

2. **Pagination**
   - Primary: `window.SiteNav.goToPage(page)` if it exists.
   - Fallback: click `[data-page="<n>"]` (or a button/link inside it).

3. **Card targeting**
   - It searches for:
     - `[data-card-id="<card>"]`
     - `#card-<card>`
     - `#<card>`
   - If found: `scrollIntoView({ block: "center" })` + adds `.deep-link-highlight` for ~2s.

If the target isn’t available yet (due to rendering/pagination), it retries up to **10 times**.

## Make a “card/object” linkable

Add one of these to the element you want to deep-link to:

- `data-card-id="P123"` (recommended)
- or `id="card-P123"`
- or `id="P123"`

Example:

```html
<article class="card" data-card-id="P123">
  ...
</article>
```

## Built-in card IDs (added in this repo)

These `data-card-id` values already exist on the main site pages, so you can deep-link immediately:

- Home (`/` and `/en/`)
   - `home-overview`, `home-press` (SV), `home-side` (EN), `contact`
- CNC (`/cnc/` and `/en/cnc/`)
   - `cnc-details`, `cnc-sidebar` (SV page also has `contact` on the contact section)
- 3D Print (`/print/` and `/en/print/`)
   - `equipment`, `print-details`, `print-sidebar`, `projects`, `project-quattrini-inlet` (SV page also has `contact` on the contact section)
- 3D Scan (`/scan/` and `/en/scan/`)
   - `scan-details`, `scan-sidebar`, `contact`
- Engineering (`/engineering/` and `/en/engineering/`)
   - `engineering-details`, `engineering-sidebar`
- Coding (`/coding/` and `/en/coding/`)
   - `coding-deliverables`, `coding-sidebar`, `coding-projects`
   - Project cards: `project-fu-bookkeeping`, `project-innovatio-site`, `project-gearbox-visualiser`, `project-lambretta-visualiser`
- Automotive (`/automotive/` and `/en/automotive/`)
   - `automotive-main`
   - Project cards: `project-innocenti-mini`, `project-haparanda`

## How to link to them (examples)

- Scroll + highlight a specific card on the page:
   - `/?card=home-overview`
   - `/cnc/?card=cnc-details`
   - `/coding/?card=project-fu-bookkeeping`
   - `/print/?card=project-quattrini-inlet`

- Jump to a section by its existing `id` (tab fallback):
   - `/?tab=kontakt` (SV home)
   - `/en/?tab=contact` (EN home)
   - `/print/?tab=utrustning` (SV print)
   - `/en/print/?tab=equipment` (EN print)

- Combine section + card:
   - `/print/?tab=projekt&card=project-quattrini-inlet`

Note: There is no pagination or real tab UI on the current static pages, so `page=` is typically unused today.

## Share a card on Facebook / LinkedIn (from the site)

On main site pages, every element with `data-card-id` gets a discreet permalink shown on hover/focus:

- SV: “Länk”
- EN: “Link”

To share:

- Hover the card → right-click the “Länk/Link” pill → “Copy link address”
- Paste the URL into Facebook/LinkedIn

## Reordering / moving content (won’t break links)

Deep links target elements by `data-card-id` (or `id=`). That means:

- You can **move a card anywhere** in the HTML and links keep working, as long as the `data-card-id` stays the same.
- If you **rename** a `data-card-id`, update any links that reference it.
- If you **duplicate** a `data-card-id` on the same page, the module will highlight the first match (avoid duplicates).

## Manual test checklist

1. Section scroll (tab)
   - Open: `/?tab=kontakt`
   - Expected: page scrolls to the section with `id="kontakt"`.

2. Card highlight (requires adding a card id)
   - Open: `/?card=home-overview`
   - Expected: scroll to that card and highlight for ~2 seconds.

3. Card click updates URL
   - Click inside any card with `data-card-id` (example: the “Utvecklingskedja” card on `/`).
   - Expected: the URL updates via `history.replaceState` (no reload), adding/updating `?card=<that-id>`.

4. No-op on FU-Bookkeeping
   - Open: `/assets/fu-bookkeeping.html?card=P123`
   - Expected: no deep-link behavior and no interference.

5. No-op on other `/assets/*` apps
   - Open any visualiser under `/assets/` with `?card=...`
   - Expected: no deep-link behavior.

---

# Spotify (homepage)

The homepage “Play” button supports a public mode so **any visitor** can play without OAuth.

## Recommended: Two playlists + GitHub Actions (daily single-track playlist)

This is the most robust approach for:

- **Everyone can play** (no OAuth on the site)
- **Exactly one track is allowed** at any time
- The track **changes automatically once per day**

Concept:

- **Library playlist**: contains all tracks (your full pool)
- **Allowed playlist**: a public playlist that always contains **exactly 1 track**
- A GitHub Action runs daily and replaces the allowed playlist with a deterministic pick from the library.

### Setup

1. Create two Spotify playlists and note their IDs (from the URL):
   - Library: `https://open.spotify.com/playlist/<LIBRARY_ID>`
   - Allowed: `https://open.spotify.com/playlist/<ALLOWED_ID>`

2. Create a refresh token (one-time, locally):
   - Add Redirect URI in Spotify Dashboard:
     - `http://127.0.0.1:8888/callback`
   - Run:
     - `SPOTIFY_CLIENT_ID=... node tools/spotify-get-refresh-token.mjs`
   - Open the printed URL, approve, and copy the printed refresh token.

3. Add GitHub repo secrets (Settings → Secrets and variables → Actions):
   - `SPOTIFY_REFRESH_TOKEN`

    Recommended split:
    - Secrets (sensitive):
       - `SPOTIFY_REFRESH_TOKEN`
       - (Optional) `SPOTIFY_CLIENT_SECRET` (only if Spotify requires it for refresh)
    - Variables (non-sensitive):
       - `SPOTIFY_CLIENT_ID`
       - `SPOTIFY_LIBRARY_PLAYLIST_ID`
       - `SPOTIFY_ALLOWED_PLAYLIST_ID`

    (It also works if you keep everything in Secrets, but Variables are simpler for the non-secret values.)

4. Run once manually:
   - Actions → “Spotify daily track” → Run workflow

The workflow file is: `.github/workflows/spotify-daily-track.yml`
The updater script is: `tools/spotify-daily-playlist.mjs`

---

# Magic-link login (email)

Magic-link login uses the API route `POST /api/auth/request-link` which creates a short-lived token and emails a verification link.

## Required environment variables

Set these in your hosting platform (e.g. Cloudflare Pages/Workers env vars):

- `EMAIL_PROVIDER`
   - `resend` (default)
   - `disabled` (no email is sent; useful for DEV)
- `RESEND_API_KEY` (required when `EMAIL_PROVIDER=resend`)
- `EMAIL_FROM`
   - Example: `Innovatio Brutalis <info@innovatio-brutalis.se>`
   - Must be a sender/domain that is verified with your email provider.

Optional (recommended for inbox filtering / separation):

- `LOGIN_EMAIL_FROM`
   - Example: `Innovatio Brutalis Login <login@innovatio-brutalis.se>`
   - If set, magic-link emails use this sender (falls back to `EMAIL_FROM`).
- `ORDER_EMAIL_FROM`
   - Reserved for future order emails.

Related:

- `DEV_MODE=true` (enables returning `debug_link` from `/api/auth/request-link`)
- `TURNSTILE_SECRET` (required in prod; in DEV it can be omitted and Turnstile is bypassed)

## Recommended setup (Resend)

1. Create a Resend account and add/verify your domain.
2. Create an API key and set `RESEND_API_KEY`.
3. Set `EMAIL_FROM` to a verified sender on that domain.
   - Recommended: also set `LOGIN_EMAIL_FROM` to `... <login@your-domain>` so you can filter login emails in Gmail.
4. Ensure `EMAIL_PROVIDER=resend`.

## DEV testing without email

- Set `EMAIL_PROVIDER=disabled` and `DEV_MODE=true`.
- Use `/login/` and after submitting, a `DEV: öppna login-länken` link will appear.

Note: Never enable `DEV_MODE=true` in production; it returns a login link in API responses.

---

# Webshop payments (Stripe) + FU sync

This repo contains a minimal checkout flow:

- Frontend: `/shop/checkout.html` → creates an order and pays with Stripe
- Backend: `/api/orders` (creates order + Stripe PaymentIntent)
- Webhook-only state transitions: `/api/webhooks/stripe`
- Bookkeeping sync (pull/ack queue): `/api/fu/pull` + `/api/fu/ack`

## Required environment variables

Set these in your hosting platform (Cloudflare Pages/Workers env vars):

- `STRIPE_SECRET_KEY`
- `STRIPE_PUBLISHABLE_KEY`
- `STRIPE_WEBHOOK_SECRET`
- `FU_SYNC_KEY` (used as `X-FU-Key` header for pull/ack)

Optional (browser-based FU import button / CORS):

- `CORS_ALLOW_ORIGINS` (comma-separated allowlist for `Origin`)
   - Example: `CORS_ALLOW_ORIGINS=https://toetta.github.io,null`
   - Use `*` only if you understand the security implications.

Optional (Stripe payout vouchers / fees automation):

- Ensure your Stripe webhook also sends `payout.paid` to `/api/webhooks/stripe`.
- Account config (defaults shown):
   - `FU_BANK_ACCOUNT=1930`
   - `FU_STRIPE_CLEARING_ACCOUNT=1580`
   - `FU_STRIPE_FEE_ACCOUNT=6570`

Optional (Swish manual display):

- `SWISH_PAYEE_ALIAS` (your Swish number/alias; shown to customers)

Klarna guard:

- `KLARNA_MAX_SEK` (default `500`)

Klarna Payments (test mode):

- `KLARNA_TEST_MODE=true` (uses `api.playground.klarna.com`)
- `KLARNA_USERNAME`
- `KLARNA_PASSWORD`

Admin endpoints reuse the existing header-based key:

- `EXPORT_ADMIN_KEY` (used as `X-Admin-Key`)

## Endpoints

- `POST /api/orders`
   - Body: `{ email, customer_country, payment_provider: "stripe", items: { [slug]: qty } }`
   - Returns: `{ order, public_token, stripe: { publishable_key, client_secret } }`
- `POST /api/payments/klarna/complete` (server-side finalize Klarna authorization → marks order paid)
- `POST /api/payments/klarna/complete` (creates Klarna order id; does NOT mark paid)
- `POST /api/payments/klarna/verify` (queries Klarna Order Management; marks order `paid` only after verified)
- `POST /api/webhooks/stripe` (Stripe webhook; signature verified)
- `GET /api/fu/pull` (requires `X-FU-Key`)
- `POST /api/fu/ack` (requires `X-FU-Key`)
- `GET /api/admin/orders` (requires `X-Admin-Key`)
- `POST /api/admin/orders/:id/retry-fu` (requires `X-Admin-Key`)
- `POST /api/admin/orders/:id/mark-paid` (requires `X-Admin-Key`, for manual Swish verification)


## Public “today’s track” (no OAuth)

Legacy option (static JSON) — keep using this if you don’t want any automation.

- File: `/assets/spotify-tracks.json`
- The homepage loads this file and picks a deterministic “today” entry.
- It changes once per UTC day (every ~24h) and is stable across users.
- If the list is empty/missing, it falls back to opening the playlist.

`spotify-tracks.json` format:

```json
{
   "updated": "YYYY-MM-DD",
   "source": "https://open.spotify.com/playlist/<id>",
   "tracks": [
      "https://open.spotify.com/track/<id>",
      "spotify:track:<id>"
   ]
}

## Keep `assets/spotify-tracks.json` updated automatically (recommended for a big library)

For a public website, the most reliable way to use a large library (e.g. 560 tracks)
without any client-side OAuth is to generate `/assets/spotify-tracks.json` in CI.

This repo includes:

- Export script: `tools/spotify-export-library-tracks-json.mjs`
- Workflow: `.github/workflows/spotify-update-tracks-json.yml`

### Setup

1. Create a refresh token (one-time, locally):
    - Add Redirect URI in Spotify Dashboard:
       - `http://127.0.0.1:8888/callback`
    - Run:
       - `SPOTIFY_CLIENT_ID=... node tools/spotify-get-refresh-token.mjs`

2. Add GitHub repo secrets/vars (Settings → Secrets and variables → Actions):
    - Secrets (sensitive):
       - `SPOTIFY_REFRESH_TOKEN`
       - (Optional) `SPOTIFY_CLIENT_SECRET`
    - Variables (non-sensitive):
       - `SPOTIFY_CLIENT_ID`
       - `SPOTIFY_LIBRARY_PLAYLIST_ID`

3. Run once:
    - Actions → “Spotify update tracks.json” → Run workflow

After that, the workflow updates `assets/spotify-tracks.json` automatically.

If the workflow fails with `Spotify API 403`:

- Re-generate the refresh token using the Spotify account that owns (or can read) the library playlist.
- Ensure scopes include `playlist-read-private` and `playlist-read-collaborative` when generating the refresh token.
- Double-check `SPOTIFY_LIBRARY_PLAYLIST_ID` is the playlist ID (not a track ID).
```

### How to generate the track list

Because this site is static, the browser can’t fetch playlist contents from Spotify **without an access token**.
Also, scraping the public `open.spotify.com/playlist/...` HTML usually only includes a small subset of tracks (lazy loaded).
So you generate the list once (as a dev/allowed user), then commit it as static JSON.

Fastest method:

1. Log in on the homepage as your own Spotify user (dev/allowed).
2. (Optional, automatic save) Start the local save server from the repo root:

   - `node tools/spotify-tracks-save-server.mjs`

3. Open: `/assets/spotify-tracks-builder.html`
4. Press “Generate JSON”.
   - If the save server is running, it will automatically overwrite `/assets/spotify-tracks.json`.
   - Otherwise, use Download/Copy and replace the file manually.

Alternative (manual console):

1. Log in on the homepage as your own Spotify user (dev/allowed).
2. Open DevTools Console.
3. Run:

```js
(async () => {
   const playlistId = "7h1c4DGKumkFVXH2N8eMFu";
   const token = localStorage.getItem("spotify_access_token");
   if (!token) throw new Error("No token in localStorage. Log in first.");

   let url = `https://api.spotify.com/v1/playlists/${playlistId}/tracks?limit=100&offset=0&market=SE`;
   const tracks = [];
   while (url) {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      if (!r.ok) throw new Error(`Spotify API ${r.status}`);
      const j = await r.json();
      for (const it of (j.items || [])) {
         const id = it?.track?.id;
         if (id) tracks.push(`https://open.spotify.com/track/${id}`);
      }
      url = j.next;
   }
   console.log(JSON.stringify({ updated: new Date().toISOString().slice(0,10), source: `https://open.spotify.com/playlist/${playlistId}`, tracks }, null, 2));
})();
```

4. Paste the JSON output into `/assets/spotify-tracks.json`.

## Development mode vs “everyone can log in”

Even if you move beyond development mode, Spotify Web API calls still require an access token.
For “anyone can press Play and hear something”, opening a random `open.spotify.com/track/...` link is the simplest public solution.

If you want **everyone to authenticate with your app**, you typically need to request a wider quota/availability in the Spotify dashboard and meet their app requirements (app info + policy links). Web Playback in-browser also generally requires Spotify Premium.
