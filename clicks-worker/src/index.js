// RemadeByAI click counter (Cloudflare Worker, one file, no dependencies).
// The site's site.js sends POST /click with {"app":"bitchat","kind":"download","page":"/apps/bitchat/"}
// (fetch keepalive, sendBeacon as a fallback, so it never slows the visitor down) when someone presses Download,
// Visit site, Source code or a featured button, plus where the visit came from (ref, landing, utm_*).
// Nothing that identifies the visitor is stored: no IP, no cookie.
//
// Since 2026-12-12 counts live in the D1 database bound as DB (RemadeByAI Cloudflare account), not KV, because
// each KV click was 3 writes and the free plan's 1,000 KV writes a day ran out at about 330 clicks. Tables
// (created by the Worker itself on first use, see SCHEMA):
//   daily(day, app, kind, n)   clicks per Central day, app and button; bumped with an atomic upsert, kept forever
//   clicks(...)                one row per click with where the visit came from, kept 90 days
//   kv_daily(day, app, kind, n) and kv_import(...)  the old KV counts, copied in once by the stats page's
//                              "Copy old KV counts" button (the old day| keys used UTC dates)
// Each click is 2 D1 row writes (free plan: 100,000 a day). Bots (by User-Agent) are not counted, and the owner's
// browser skips counting after opening any site page with ?rba-owner=1 (site.js).
//
// GET /stats shows totals, the last 30 days against the 30 before, a daily chart and where clicks came from;
// ?format=json gives the same as JSON. A person sees it only on STATS_HOST (stats.remadebyai.com), behind Cloudflare
// Access, and the Worker checks Access's signed token itself (ACCESS_TEAM_DOMAIN + ACCESS_AUD). Scripts (the EX2
// traffic task) send the secret STATS_KEY in the X-Stats-Key header; a ?key= in the address is no longer accepted,
// so the key stays out of URLs and logs. The key lives only on EX2 and in Cloudflare, never in chat or a repo.

const KINDS = ['download', 'site', 'source', 'featured'];
const TZ = 'America/Chicago';
// Crawlers, link previewers, headless browsers and HTTP libraries: their "clicks" aren't people.
const BOT = /bot|crawl|spider|slurp|scrape|fetch|preview|headless|phantom|puppeteer|playwright|selenium|lighthouse|pagespeed|curl|wget|python|httpx|axios|node-fetch|undici|go-http|java\/|okhttp|libwww|facebookexternalhit|embedly|whatsapp|telegram|discord|slack|monitor|uptime|pingdom|validator/i;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS daily (day TEXT NOT NULL, app TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (day, app, kind))',
  'CREATE TABLE IF NOT EXISTS clicks (id INTEGER PRIMARY KEY, ts TEXT NOT NULL, app TEXT NOT NULL, kind TEXT NOT NULL, page TEXT, ref TEXT, landing TEXT, utm_source TEXT, utm_medium TEXT, utm_campaign TEXT, src TEXT UNIQUE)',
  'CREATE INDEX IF NOT EXISTS clicks_ts ON clicks (ts)',
  'CREATE TABLE IF NOT EXISTS kv_daily (day TEXT NOT NULL, app TEXT NOT NULL, kind TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, app, kind))',
  'CREATE TABLE IF NOT EXISTS kv_import (id INTEGER PRIMARY KEY CHECK (id = 1), phase TEXT NOT NULL, cursor TEXT, days INTEGER NOT NULL DEFAULT 0, logs INTEGER NOT NULL DEFAULT 0)',
];
let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map(s => env.DB.prepare(s)));
  schemaReady = true;
}

// YYYY-MM-DD in Central time.
const centralDay = d => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
const addDays = (day, n) => { const d = new Date(day + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/click') return click(request, env);
    if (url.pathname === '/stats' && request.method === 'GET') return stats(request, url, env);
    if (url.pathname === '/stats/import-kv' && request.method === 'POST') return importKv(request, url, env);
    return new Response('Not found', { status: 404 });
  },
};

async function click(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const cors = allowed.includes(origin) ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' } : {};
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Max-Age': '86400' } });
  if (request.method !== 'POST') return new Response('Use POST', { status: 405, headers: cors });
  if (!cors['Access-Control-Allow-Origin']) return new Response('Forbidden', { status: 403 });
  if (Number(request.headers.get('Content-Length') || 0) > 1000) return new Response('Too large', { status: 413, headers: cors });
  const ua = request.headers.get('User-Agent') || '';
  if (!ua || BOT.test(ua)) return new Response(null, { status: 204, headers: cors });

  let data;
  try { data = JSON.parse(await request.text()); } catch { return new Response('Bad request', { status: 400, headers: cors }); }
  const app = String(data.app || '');
  const kind = String(data.kind || '');
  if (!/^[a-z0-9-]{1,60}$/.test(app) || !KINDS.includes(kind)) return new Response('Bad request', { status: 400, headers: cors });

  const now = new Date();
  const text = (v, n) => String(v || '').replace(/[\u0000-\u001f]/g, '').slice(0, n);
  let ref = text(data.ref, 400).split(/[?#]/)[0].slice(0, 200); // never keep a referrer's query or hash
  if (ref && !/^https?:\/\//.test(ref)) ref = '';
  const local = v => { const p = text(v, 120).split(/[?#]/)[0]; return p.startsWith('/') ? p : ''; };
  const utm = k => data[k] ? text(data[k], 60) : null;
  await ensureSchema(env);
  await env.DB.batch([
    env.DB.prepare('INSERT INTO daily (day, app, kind, n) VALUES (?, ?, ?, 1) ON CONFLICT (day, app, kind) DO UPDATE SET n = n + 1')
      .bind(centralDay(now), app, kind),
    env.DB.prepare('INSERT INTO clicks (ts, app, kind, page, ref, landing, utm_source, utm_medium, utm_campaign) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(now.toISOString(), app, kind, local(data.page), ref, local(data.landing), utm('utm_source'), utm('utm_medium'), utm('utm_campaign')),
  ]);
  return new Response(null, { status: 204, headers: cors });
}

// Who may read the stats: a person signed in through Cloudflare Access on STATS_HOST, or a script that sends the
// STATS_KEY secret in the X-Stats-Key header (never as ?key=, which ends up in URLs and logs).
async function authorized(request, url, env) {
  const given = request.headers.get('X-Stats-Key') || '';
  if (env.STATS_KEY && given && await sameSecret(given, env.STATS_KEY)) return 'key';
  if (env.STATS_HOST && url.hostname === env.STATS_HOST && await accessOk(request, env)) return 'person';
  return '';
}

async function sameSecret(a, b) {
  const h = async s => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
  const [x, y] = await Promise.all([h(a), h(b)]);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

// One-time copy of the old KV counts into D1, in pages of 400 keys (the stats page's button calls it until done).
// Re-running is safe: kv_daily rows are replaced, log rows are skipped by their KV key (src).
async function importKv(request, url, env) {
  if (!await authorized(request, url, env)) return new Response('Not found', { status: 404 });
  if (request.headers.get('X-RBA-Import') !== '1') return new Response('Bad request', { status: 400 });
  if (!env.CLICKS) return Response.json({ phase: 'done', note: 'No KV binding' });
  await ensureSchema(env);
  let st = await env.DB.prepare('SELECT phase, cursor, days, logs FROM kv_import WHERE id = 1').first()
    || { phase: 'day', cursor: null, days: 0, logs: 0 };
  if (st.phase === 'done') return Response.json(st);
  const page = await env.CLICKS.list({ prefix: st.phase + '|', cursor: st.cursor || undefined, limit: 400 });
  const stmts = [];
  if (st.phase === 'day') {
    const values = await Promise.all(page.keys.map(k => env.CLICKS.get(k.name)));
    page.keys.forEach((k, i) => {
      const [, day, app, kind] = k.name.split('|');
      stmts.push(env.DB.prepare('INSERT OR REPLACE INTO kv_daily (day, app, kind, n) VALUES (?, ?, ?, ?)').bind(day, app, kind, Number(values[i]) || 0));
    });
    st.days += page.keys.length;
  } else {
    for (const k of page.keys) {
      const m = k.metadata || {};
      const ref = String(m.ref || '').split(/[?#]/)[0];
      stmts.push(env.DB.prepare('INSERT OR IGNORE INTO clicks (ts, app, kind, page, ref, landing, utm_source, utm_medium, utm_campaign, src) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(k.name.split('|')[1], m.app || '', m.kind || '', m.page || '', ref, m.landing || '', m.utm_source || null, m.utm_medium || null, m.utm_campaign || null, k.name));
    }
    st.logs += page.keys.length;
  }
  if (page.list_complete) { st.phase = st.phase === 'day' ? 'log' : 'done'; st.cursor = null; } else st.cursor = page.cursor;
  stmts.push(env.DB.prepare('INSERT OR REPLACE INTO kv_import (id, phase, cursor, days, logs) VALUES (1, ?, ?, ?, ?)').bind(st.phase, st.cursor, st.days, st.logs));
  for (let i = 0; i < stmts.length; i += 100) await env.DB.batch(stmts.slice(i, i + 100));
  return Response.json(st);
}

async function stats(request, url, env) {
  const who = await authorized(request, url, env);
  if (!who) return new Response('Not found', { status: 404 });
  await ensureSchema(env);
  const now = new Date();
  const today = centralDay(now);
  const since = addDays(today, -29), prevSince = addDays(today, -59), chartSince = addDays(today, -59);
  const keep = new Date(now.getTime() - 90 * 86400000).toISOString();
  const all = 'SELECT day, app, kind, n FROM daily UNION ALL SELECT day, app, kind, n FROM kv_daily';
  const [byApp, perDay, logRes, lastRes, imp] = await env.DB.batch([
    env.DB.prepare(`SELECT app, kind, SUM(n) AS total, SUM(CASE WHEN day >= ?1 THEN n ELSE 0 END) AS last30, SUM(CASE WHEN day >= ?2 AND day < ?1 THEN n ELSE 0 END) AS prev30 FROM (${all}) GROUP BY app, kind`).bind(since, prevSince),
    env.DB.prepare(`SELECT day, SUM(n) AS n FROM (${all}) WHERE day >= ? GROUP BY day ORDER BY day`).bind(chartSince),
    env.DB.prepare('SELECT ts AS time, app, kind, page, ref, landing, utm_source, utm_medium, utm_campaign FROM clicks WHERE ts >= ? ORDER BY ts DESC').bind(new Date(Date.parse(since + 'T00:00:00Z') - 86400000).toISOString()),
    env.DB.prepare('SELECT MAX(ts) AS last FROM clicks'),
    env.DB.prepare('SELECT phase, days, logs FROM kv_import WHERE id = 1'),
  ]);
  // Old click rows (over 90 days) are cleared while the page is read; one cheap indexed delete.
  await env.DB.prepare('DELETE FROM clicks WHERE ts < ?').bind(keep).run();

  const rows = {};
  const row = app => rows[app] || (rows[app] = { app, total: {}, last30: {}, prev30: {} });
  for (const r of byApp.results) {
    const x = row(r.app);
    x.total[r.kind] = r.total; if (r.last30) x.last30[r.kind] = r.last30; if (r.prev30) x.prev30[r.kind] = r.prev30;
  }
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const list = Object.values(rows).sort((a, b) => sum(b.last30) - sum(a.last30) || sum(b.total) - sum(a.total));
  const dayMap = Object.fromEntries(perDay.results.map(r => [r.day, r.n]));
  const daily = [];
  for (let d = chartSince; d <= today; d = addDays(d, 1)) daily.push({ day: d, clicks: dayMap[d] || 0 });
  const lastClick = lastRes.results[0]?.last || null;
  const quiet = !lastClick || now - Date.parse(lastClick) > 86400000;
  const importState = imp.results[0] || null;

  // Where clicks came from, last 30 days (Central).
  const log = logRes.results.filter(e => centralDay(new Date(e.time)) >= since);
  const host = ref => { try { return new URL(ref).hostname.replace(/^www\./, ''); } catch { return ''; } };
  const group = (keyOf) => {
    const m = {};
    for (const e of log) {
      const k = keyOf(e);
      if (!k) continue;
      const g = m[k] || (m[k] = { name: k, clicks: 0, apps: {}, pages: {} });
      g.clicks++;
      g.apps[e.app] = (g.apps[e.app] || 0) + 1;
      if (e.ref) g.pages[e.ref] = (g.pages[e.ref] || 0) + 1;
    }
    return Object.values(m).sort((a, b) => b.clicks - a.clicks);
  };
  const referrers = group(e => host(e.ref) || '(direct or hidden)');
  const campaigns = group(e => [e.utm_source, e.utm_medium, e.utm_campaign].filter(Boolean).join(' / '));
  const landings = group(e => e.landing || '');
  const changes = list.map(r => ({ app: r.app, last30: sum(r.last30), prev30: sum(r.prev30) })).filter(r => r.last30 || r.prev30)
    .map(r => ({ ...r, change: r.last30 - r.prev30 })).sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || b.last30 - a.last30);
  if (url.searchParams.get('format') === 'json') return Response.json({ since, timezone: TZ, lastClick, quiet, apps: list, changes, daily, referrers, campaigns, landings, recent: log.slice(0, 200) });

  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const top = (o, n, fmt) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${fmt(k)} <span class="g">${v}</span>`).join(', ');
  const appLink = a => `<a href="https://remadebyai.com/apps/${esc(a)}/">${esc(a)}</a>`;
  const extLink = (u, label) => u ? `<a href="${esc(u)}" rel="noreferrer noopener" target="_blank">${esc(label || u.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : '<span class="g">direct or hidden</span>';
  const siteLink = p => p ? `<a href="https://remadebyai.com${esc(p)}">${esc(p)}</a>` : '';
  const central = t => new Date(t).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  // Each section is a <details> block (2026-11-29): click its heading to fold it away.
  const section = (title, body, open = true, extra = '') => `<details class="sec"${open ? ' open' : ''}><summary><h2>${title}</h2>${extra ? `<span class="g">${extra}</span>` : ''}</summary>${body}</details>`;
  // Grouped tables show the top 10 rows; the rest sit behind a "Show all" toggle (2026-11-29).
  const groupRows = (rows, label) => `<table class="d"><tr><th>${label}</th><th>Clicks</th><th>Apps clicked</th><th>Referring pages</th></tr>${rows.map(g => `<tr><td>${esc(g.name)}</td><td><b>${g.clicks}</b></td><td class="l">${top(g.apps, 5, appLink)}</td><td class="l">${top(g.pages, 3, u => extLink(u))}</td></tr>`).join('')}</table>`;
  const groupTable = (title, note, rows, label) => section(title, `<p class="g">${note}</p>` + (rows.length
    ? groupRows(rows.slice(0, 10), label) + (rows.length > 10 ? `<details class="more"><summary>Show ${rows.length - 10} more</summary>${groupRows(rows.slice(10, 200), label)}</details>` : '')
    : '<p class="g">None yet.</p>'), true, rows.length ? `${rows.length} total` : '');
  const details = () => `<p class="g">Referrer details are kept from Nov 28, 2026 on, for 90 days; the tables below cover the last 30 days. "Direct or hidden" means the browser sent no referrer (typed address, bookmark, an app, or a site that hides it).</p>`
    + groupTable('Top 10 referrers', 'The outside site the visit started from, before the click.', referrers, 'From')
    + (campaigns.length ? groupTable('Campaigns (utm tags)', 'Visits that arrived on a link with utm_source / utm_medium / utm_campaign.', campaigns, 'Source / medium / campaign') : '')
    + groupTable('Top 10 landing pages', 'The first remadebyai.com page of the visit.', landings.map(g => ({ ...g, name: g.name })), 'Landed on')
    + section('Recent clicks', `<p class="g">Newest first, times in Central.</p>` + (log.length
      ? `<table class="d"><tr><th>When</th><th>App</th><th>Button</th><th>Clicked on</th><th>From</th><th>Landed on</th><th>utm</th></tr>${log.slice(0, 100).map(e => `<tr><td>${central(e.time)}</td><td>${appLink(e.app || '')}</td><td>${esc(e.kind || '')}</td><td class="l">${siteLink(e.page)}</td><td class="l">${extLink(e.ref)}</td><td class="l">${siteLink(e.landing)}</td><td class="l">${esc([e.utm_source, e.utm_medium, e.utm_campaign].filter(Boolean).join(' / '))}</td></tr>`).join('')}</table>`
      : '<p class="g">None yet.</p>'), true, log.length ? `${Math.min(log.length, 100)} shown` : '');
  // Trend (2026-12-12): daily totals as a small bar chart, the biggest changes against the 30 days before, and a
  // warning when nothing was counted for 24 hours (a broken site.js, a blocked Worker or a full quota show up here).
  const max = Math.max(1, ...daily.map(d => d.clicks));
  const bw = 12, ch = 80;
  const chart = `<svg class="spark" viewBox="0 0 ${daily.length * bw} ${ch + 16}" width="${daily.length * bw}" height="${ch + 16}" role="img" aria-label="Clicks per day, last ${daily.length} days">${daily.map((d, i) => {
    const hgt = d.clicks ? Math.max(2, Math.round(d.clicks / max * ch)) : 0;
    return `<rect x="${i * bw + 1}" y="${ch - hgt}" width="${bw - 2}" height="${hgt}" rx="1"><title>${d.day}: ${d.clicks}</title></rect>`;
  }).join('')}<line x1="0" y1="${ch + .5}" x2="${daily.length * bw}" y2="${ch + .5}" class="base"/><text x="0" y="${ch + 14}">${daily[0].day.slice(5)}</text><text x="${daily.length * bw}" y="${ch + 14}" text-anchor="end">${daily[daily.length - 1].day.slice(5)}</text></svg>`;
  const signed = n => n > 0 ? `<span class="up">+${n}</span>` : n < 0 ? `<span class="down">${n}</span>` : '<span class="g">0</span>';
  const changeRows = part => `<table><tr><th>App</th><th>Last 30 days</th><th>30 days before</th><th>Change</th></tr>${part.map(r => `<tr><td>${appLink(r.app)}</td><td>${r.last30}</td><td>${r.prev30}</td><td>${signed(r.change)}</td></tr>`).join('')}</table>`;
  const last30Total = daily.slice(-30).reduce((a, d) => a + d.clicks, 0), prev30Total = daily.slice(0, -30).reduce((a, d) => a + d.clicks, 0);
  const warning = quiet ? `<p class="warn">No clicks counted in the last 24 hours${lastClick ? ` (last one ${central(lastClick)} Central)` : ''}. Check that site.js still sends them and the Worker and D1 are working.</p>` : '';
  const importBox = who === 'person' && env.CLICKS && importState?.phase !== 'done'
    ? `<p class="g"><button type="button" class="theme-toggle" id="import-kv">Copy old KV counts into D1</button> <span id="import-out">${importState ? `Started: ${importState.days} day counts, ${importState.logs} log entries so far.` : 'Clicks before the move to D1 are still in KV; this copies them over once.'}</span></p>`
    : '';
  // The Trend section is the first one on the page (owner, 2026-12-12): new traffic shows at a glance.
  const trend = section('Trend', `<p class="g">Clicks per day (Central), last ${daily.length} days: ${last30Total} in the last 30, ${prev30Total} in the 30 before (${signed(last30Total - prev30Total)}).</p>${chart}`
    + (changes.length ? `<h3>Biggest changes vs the 30 days before</h3>${changeRows(changes.slice(0, 15))}${changes.length > 15 ? `<details class="more"><summary>Show ${changes.length - 15} more</summary>${changeRows(changes.slice(15))}</details>` : ''}` : ''));
  const cells = o => KINDS.map(k => `<td>${o[k] || ''}</td>`).join('') + `<td><b>${sum(o)}</b></td>`;
  const head = KINDS.map(k => `<th>${k}</th>`).join('') + '<th>all</th>';
  // Outbound clicks (2026-11-29): the long list is split into two tables that sit side by side on
  // wide screens (left half, then right half, still in rank order) and stack on narrow ones.
  const appTable = part => `<table><tr><th rowspan="2">App</th><th colspan="${KINDS.length + 1}">Last 30 days</th><th colspan="${KINDS.length + 1}">All time</th></tr><tr>${head}${head}</tr>
${part.map(r => `<tr><td><a href="https://remadebyai.com/apps/${esc(r.app)}/">${esc(r.app)}</a></td>${cells(r.last30)}${cells(r.total)}</tr>`).join('\n')}
</table>`;
  const half = Math.ceil(list.length / 2);
  const outbound = list.length
    ? `<div class="cols">${appTable(list.slice(0, half))}${list.length > 1 ? appTable(list.slice(half)) : ''}</div>`
    : '<p class="g">No clicks yet.</p>';
  const clicks30 = list.reduce((a, r) => a + sum(r.last30), 0), clicksAll = list.reduce((a, r) => a + sum(r.total), 0);
  // Light/dark mode (2026-11-22): dark by default, the button top right switches, the choice is kept in
  // this page's localStorage "theme" (the same key and look as remadebyai.com's header button).
  const html = `<!doctype html><html lang="en" data-theme="dark"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><meta name="color-scheme" content="dark"><meta name="darkreader-lock"><title>RemadeByAI clicks</title>
<script>(function(){var t='dark';try{if(localStorage.getItem('theme')==='light')t='light'}catch(e){}document.documentElement.setAttribute('data-theme',t);if(t==='light')document.querySelector('meta[name="color-scheme"]').content='light'})()</script>
<style>:root{--bg:#090d0b;--ink:#eff8ef;--muted:#acbcb0;--line:#28392d;--green:#c2ff94;--btn:#3b5141}[data-theme=light]{--bg:#f5f8f3;--ink:#142019;--muted:#4d5f52;--line:#d3dfd4;--green:#2f7a1c;--btn:#b9cbbd}
html{background:var(--bg)}body{font:15px system-ui;margin:24px;background:var(--bg);color:var(--ink)}table{border-collapse:collapse}th,td{padding:5px 10px;border-bottom:1px solid var(--line);text-align:right}th:first-child,td:first-child{text-align:left}th{color:var(--green);font-weight:600}.g{color:var(--muted)}a{color:var(--green)}h1 a{color:inherit;text-decoration:none}h1 a:hover{text-decoration:underline}h2{font-size:18px}table.d th,table.d td{text-align:left}td.l{text-align:left;max-width:420px;overflow-wrap:anywhere}table{display:block;overflow-x:auto;max-width:100%}
details.sec{margin-top:24px;border-top:1px solid var(--line);padding-top:4px}summary{cursor:pointer;list-style:none;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;padding:6px 0}summary::-webkit-details-marker{display:none}summary h2{display:inline;margin:0}summary h2::before{content:'\\25B6\\FE0E';display:inline-block;width:1.2em;font-size:.75em;vertical-align:.12em;color:var(--green)}details[open]>summary h2::before{content:'\\25BC\\FE0E'}summary:hover h2{color:var(--green)}summary:focus-visible{outline:2px solid var(--green);outline-offset:2px}
details.more>summary{display:inline-block;color:var(--green);font-size:14px;padding:8px 0}details.more>summary:hover{text-decoration:underline}
.cols{display:flex;flex-wrap:wrap;gap:16px 48px;align-items:flex-start}.cols>table{flex:0 1 auto}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.theme-toggle{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border:1px solid var(--btn);border-radius:6px;background:transparent;color:var(--muted);cursor:pointer;font:inherit;font-size:14px}.theme-toggle:hover{border-color:var(--green);color:var(--green)}.warn{border:1px solid #d9822b;background:rgba(217,130,43,.12);padding:10px 14px;border-radius:6px}.spark{display:block;max-width:100%;height:auto}.spark rect{fill:var(--green)}.spark .base{stroke:var(--line)}.spark text{fill:var(--muted);font-size:10px}.up{color:var(--green)}.down{color:#e5735c}h3{font-size:15px;margin:18px 0 6px}[data-theme=dark] .to-dark,[data-theme=light] .to-light{display:none}</style>
<div class="top"><h1><a href="https://remadebyai.com/" target="_blank" rel="noopener">RemadeByAI clicks</a></h1><button class="theme-toggle" type="button" aria-label="Switch to light or dark mode"><span class="to-light">\u2600\uFE0E Light mode</span><span class="to-dark">\u263E Dark mode</span></button></div>
${warning}${importBox}
${trend}
${section('Top 10 outbound clicks', `<p class="g">The apps whose buttons sent the most visitors off remadebyai.com. Last 30 days from ${since} (Central), and all time.</p>${list.length ? appTable(list.slice(0, 10)) : '<p class="g">No clicks yet.</p>'}`)}
${section('All outbound clicks', `<p class="g">Every app with a click. Same columns as above.</p>${outbound}`, false, `${list.length} apps, ${clicks30} clicks in 30 days, ${clicksAll} all time`)}
${details()}
<script>(function(){var b=document.getElementById('import-kv');if(!b)return;var o=document.getElementById('import-out');b.addEventListener('click',async function(){b.disabled=true;try{for(;;){var r=await fetch('/stats/import-kv',{method:'POST',headers:{'X-RBA-Import':'1'}});if(!r.ok)throw new Error('HTTP '+r.status);var s=await r.json();o.textContent='Copied '+s.days+' day counts and '+s.logs+' log entries'+(s.phase==='done'?'. Done: reload the page.':'...');if(s.phase==='done')break}}catch(e){o.textContent='Stopped: '+e.message+'. Press again to continue.';b.disabled=false}})})()</script>
<script>document.querySelector('.theme-toggle').addEventListener('click',function(){var d=document.documentElement,t=d.getAttribute('data-theme')==='light'?'dark':'light';d.setAttribute('data-theme',t);document.querySelector('meta[name="color-scheme"]').content=t;try{localStorage.setItem('theme',t)}catch(e){}})</script>`;
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
}

// Cloudflare Access check: the Cf-Access-Jwt-Assertion header must be an RS256 token signed by this account's
// Access team (ACCESS_TEAM_DOMAIN, e.g. "<team>.cloudflareaccess.com"), for this app (ACCESS_AUD), not expired.
let certCache = { at: 0, keys: [] };
async function accessOk(request, env) {
  try {
    const token = request.headers.get('Cf-Access-Jwt-Assertion') || '';
    if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) return false;
    const [h, p, sig] = token.split('.');
    const dec = part => JSON.parse(new TextDecoder().decode(b64url(part)));
    const header = dec(h), claims = dec(p);
    const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const now = Date.now() / 1000;
    if (header.alg !== 'RS256' || claims.iss !== issuer || !aud.includes(env.ACCESS_AUD)) return false;
    if (!(claims.exp > now) || (claims.nbf && claims.nbf > now + 60)) return false;
    if (Date.now() - certCache.at > 3600000 || !certCache.keys.some(k => k.kid === header.kid)) {
      const r = await fetch(`${issuer}/cdn-cgi/access/certs`);
      certCache = { at: Date.now(), keys: (await r.json()).keys || [] };
    }
    const jwk = certCache.keys.find(k => k.kid === header.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(sig), new TextEncoder().encode(`${h}.${p}`));
  } catch {
    return false;
  }
}

function b64url(s) {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4));
  return Uint8Array.from(bin, c => c.charCodeAt(0));
}
