# RemadeByAI clicks Worker

Counts clicks on the buttons that send visitors off remadebyai.com: **Download**,
**Visit site / GitHub**, **Source code** and the featured block's main button.
Cloudflare Web Analytics (the page-view stats) can't see those, because the
visitor leaves the site. No dependencies, one file: `src/index.js`.

How it works: `site.js` on every page sends a tiny POST (fetch keepalive, sendBeacon as a fallback) to
`<worker>/click` with `{ app, kind, page }` and where the visit came from. The link opens normally; the ping
never delays it. Nothing that identifies the visitor is stored (no IP, no cookie).

**Since 2026-12-12 counts are in D1** (database `remadebyai-clicks`, bound as `DB`), not KV: each KV click
was 3 writes and the free plan's 1,000 KV writes a day would have dropped clicks after about 330 a day. A click
is now 2 D1 row writes (free plan: 100,000 a day): an atomic `+1` on `daily(day, app, kind)` (Central dates)
and one row in `clicks` (kept 90 days) with the referrer (never its query or hash), landing page and utm tags.
The Worker creates its tables itself. The old KV counts are copied in once with the stats page's
**Copy old KV counts into D1** button (safe to press again); after that the KV binding can be removed.
Bots (by User-Agent) are not counted, and opening any site page once with `?rba-owner=1` stops counting that
browser's clicks (`?rba-owner=0` undoes it).

See the numbers at **https://stats.remadebyai.com/stats** (linked from emukey.com/stats): a warning if nothing
was counted for 24 hours, top apps, all apps, a Trend section (clicks per day for 60 days and the biggest changes
against the 30 days before), referrers, campaigns, landing pages and recent clicks. Dates are Central. That host is
behind Cloudflare Access (Zero Trust in the RemadeByAI account; one-time code to an @emukey.com address), and the
Worker checks Access's signed token itself (vars `STATS_HOST`, `ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`). Scripts (the
EX2 traffic task) send the secret `STATS_KEY` in an `X-Stats-Key` header; `?key=` in the address is no longer
accepted. `?format=json` gives everything as JSON. The key lives only on EX2 and in Cloudflare.

## Current setup (2026-11-22)

All in the RemadeByAI Cloudflare account (Cloudflare@remadebyai.com, account id a926b4a07e2aceb76afa8aa6f04d5781), signed in on Chrome on the owner's PC "Dennis":
- Worker `remadebyai-clicks` at https://remadebyai-clicks.remadebyai.workers.dev (workers.dev subdomain `remadebyai`).
- KV namespace `remadebyai-clicks` (id d879c0c85f7d440887a8bc0f24ce156a), bound as `CLICKS`.
- `ALLOWED_ORIGINS` plain-text var and `STATS_KEY` secret. The key was given to the owner in the project thread; it is not stored in the repo. To change it: Worker > Settings > Variables and secrets.
- Web Analytics site remadebyai.com (manual JS snippet, token in build.js) in the same account.

## Setup from scratch (Cloudflare dashboard, RemadeByAI account)

1. **KV:** Storage & databases > Workers KV > Create namespace `remadebyai-clicks`.
2. **Worker:** Workers & Pages > Create > Worker > name `remadebyai-clicks` >
   Deploy, then Edit code, paste `src/index.js`, Deploy.
3. **Bindings:** Worker > Settings > Bindings > Add > D1 database, variable name `DB`,
   database `remadebyai-clicks` (create it first under Storage & databases > D1). The old KV
   namespace (variable `CLICKS`) is only needed until its counts are copied over.
4. **Variables:** Settings > Variables and secrets: plain text
   `ALLOWED_ORIGINS` = `https://remadebyai.com,https://www.remadebyai.com`, and a
   secret `STATS_KEY` = any long random string (keep it; it opens the stats page).
5. **Site:** put the Worker's URL plus `/click` (for example
   `https://remadebyai-clicks.<subdomain>.workers.dev/click`) in
   `ANALYTICS.clicksEndpoint` in `build.js`, run `node build.js`, commit and push.

Or from this folder: put the KV id in `wrangler.toml`, then
`npx wrangler deploy` and `npx wrangler secret put STATS_KEY`.

Free plan limits: D1 allows 100,000 row writes and 5 million row reads a day; a click is 2 writes and a
stats page view reads every daily row once, so neither is close.
