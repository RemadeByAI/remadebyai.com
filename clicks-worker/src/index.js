// RemadeByAI click counter (Cloudflare Worker, one file, no dependencies).
// The site's site.js sends POST /click with {"app":"bitchat","kind":"download","page":"/apps/bitchat/"}
// (via navigator.sendBeacon, so it never slows the visitor down) when someone presses Download,
// Visit site, Source code or a featured button, plus where the visit came from (ref, landing, utm_*).
// Nothing that identifies the visitor is stored: no IP, no cookie.
//
// Counts live in the CLICKS KV namespace under two kinds of key:
//   total|<app>|<kind>          all-time count
//   day|<YYYY-MM-DD>|<app>|<kind>  count for that day (UTC), kept 400 days
//   log|<ISO time>|<id>          one per click since 2026-11-28, kept 90 days; empty value, the details in
//                                metadata: app, kind, page, ref (outside page the visit came from, no query),
//                                landing (first page of the visit), utm_source/medium/campaign
// Each click is 3 KV writes, so the free plan's 1,000 writes a day allow about 330 clicks a day.
// GET /stats shows a table of totals and the last 30 days; add ?format=json for JSON. Since 2026-12-12 the page is
// only served on STATS_HOST (stats.remadebyai.com), which sits behind Cloudflare Access (one-time code to an
// @emukey.com address); the Worker also checks Access's signed token itself (ACCESS_TEAM_DOMAIN + ACCESS_AUD), so a
// missing or broken Access app shows nothing. Scripts (EX2 traffic task) may still read JSON only, on any host, with
// the secret STATS_KEY as ?key=; the old key that was shared in chat was replaced.
// KV counters are read-then-write, so two clicks in the same instant can count once. Fine at this size.

const KINDS = ['download', 'site', 'source', 'featured'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/click') return click(request, env);
    if (url.pathname === '/stats' && request.method === 'GET') return stats(request, url, env);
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

  let data;
  try { data = JSON.parse(await request.text()); } catch { return new Response('Bad request', { status: 400, headers: cors }); }
  const app = String(data.app || '');
  const kind = String(data.kind || '');
  if (!/^[a-z0-9-]{1,60}$/.test(app) || !KINDS.includes(kind)) return new Response('Bad request', { status: 400, headers: cors });

  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  // One log entry per click (2026-11-28) with where the visit came from, kept 90 days. The details sit in
  // the key's metadata, so the stats page reads them with list() alone (no extra reads).
  const text = (v, n) => String(v || '').replace(/[\u0000-\u001f]/g, '').slice(0, n);
  const meta = { app, kind, page: text(data.page, 120), ref: text(data.ref, 200), landing: text(data.landing, 120) };
  if (meta.ref && !/^https?:\/\//.test(meta.ref)) meta.ref = '';
  for (const k of ['page', 'landing']) if (meta[k] && !meta[k].startsWith('/')) meta[k] = '';
  for (const k of ['utm_source', 'utm_medium', 'utm_campaign']) if (data[k]) meta[k] = text(data[k], 60);
  const id = Math.random().toString(36).slice(2, 8);
  await Promise.all([
    bump(env, `total|${app}|${kind}`),
    bump(env, `day|${day}|${app}|${kind}`, 400 * 86400),
    env.CLICKS.put(`log|${now.toISOString()}|${id}`, '', { expirationTtl: 90 * 86400, metadata: meta }),
  ]);
  return new Response(null, { status: 204, headers: cors });
}

async function bump(env, key, ttl) {
  const now = Number(await env.CLICKS.get(key)) || 0;
  await env.CLICKS.put(key, String(now + 1), ttl ? { expirationTtl: ttl } : undefined);
}

async function listAll(env, prefix, withMeta) {
  const out = [];
  let cursor;
  do {
    const page = await env.CLICKS.list({ prefix, cursor });
    for (const k of page.keys) out.push(withMeta ? k : k.name);
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return out;
}

async function stats(request, url, env) {
  const keyOk = !!env.STATS_KEY && url.searchParams.get('key') === env.STATS_KEY;
  const person = !keyOk && env.STATS_HOST && url.hostname === env.STATS_HOST && await accessOk(request, env);
  if (!keyOk && !person) return new Response('Not found', { status: 404 });
  // The URL key only ever gives JSON (for scripts); the HTML page needs an Access sign-in.
  if (keyOk) url.searchParams.set('format', 'json');
  const since = new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
  const rows = {};
  const row = app => rows[app] || (rows[app] = { app, total: {}, last30: {} });
  for (const key of await listAll(env, 'total|')) {
    const [, app, kind] = key.split('|');
    row(app).total[kind] = Number(await env.CLICKS.get(key)) || 0;
  }
  for (const key of await listAll(env, 'day|')) {
    const [, day, app, kind] = key.split('|');
    if (day < since) continue;
    const r = row(app);
    r.last30[kind] = (r.last30[kind] || 0) + (Number(await env.CLICKS.get(key)) || 0);
  }
  const sum = o => Object.values(o).reduce((a, b) => a + b, 0);
  const list = Object.values(rows).sort((a, b) => sum(b.last30) - sum(a.last30) || sum(b.total) - sum(a.total));

  // Where clicks came from (log entries, from 2026-11-28 on), last 30 days.
  const log = (await listAll(env, 'log|', true))
    .map(k => ({ time: k.name.split('|')[1], ...(k.metadata || {}) }))
    .filter(e => e.time.slice(0, 10) >= since)
    .sort((a, b) => b.time.localeCompare(a.time));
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
  if (url.searchParams.get('format') === 'json') return Response.json({ since, apps: list, referrers, campaigns, landings, recent: log.slice(0, 200) });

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
html{background:var(--bg)}body{font:15px system-ui;margin:24px;background:var(--bg);color:var(--ink)}table{border-collapse:collapse}th,td{padding:5px 10px;border-bottom:1px solid var(--line);text-align:right}th:first-child,td:first-child{text-align:left}th{color:var(--green);font-weight:600}.g{color:var(--muted)}a{color:var(--green)}h2{font-size:18px}table.d th,table.d td{text-align:left}td.l{text-align:left;max-width:420px;overflow-wrap:anywhere}table{display:block;overflow-x:auto;max-width:100%}
details.sec{margin-top:24px;border-top:1px solid var(--line);padding-top:4px}summary{cursor:pointer;list-style:none;display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;padding:6px 0}summary::-webkit-details-marker{display:none}summary h2{display:inline;margin:0}summary h2::before{content:'\\25B6\\FE0E';display:inline-block;width:1.2em;font-size:.75em;vertical-align:.12em;color:var(--green)}details[open]>summary h2::before{content:'\\25BC\\FE0E'}summary:hover h2{color:var(--green)}summary:focus-visible{outline:2px solid var(--green);outline-offset:2px}
details.more>summary{display:inline-block;color:var(--green);font-size:14px;padding:8px 0}details.more>summary:hover{text-decoration:underline}
.cols{display:flex;flex-wrap:wrap;gap:16px 48px;align-items:flex-start}.cols>table{flex:0 1 auto}
.top{display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap}.theme-toggle{display:inline-flex;align-items:center;gap:6px;min-height:36px;padding:0 12px;border:1px solid var(--btn);border-radius:6px;background:transparent;color:var(--muted);cursor:pointer;font:inherit;font-size:14px}.theme-toggle:hover{border-color:var(--green);color:var(--green)}[data-theme=dark] .to-dark,[data-theme=light] .to-light{display:none}</style>
<div class="top"><h1>RemadeByAI clicks</h1><button class="theme-toggle" type="button" aria-label="Switch to light or dark mode"><span class="to-light">\u2600\uFE0E Light mode</span><span class="to-dark">\u263E Dark mode</span></button></div>
${section('Top 10 outbound clicks', `<p class="g">The apps whose buttons sent the most visitors off remadebyai.com. Last 30 days from ${since} (UTC), and all time.</p>${list.length ? appTable(list.slice(0, 10)) : '<p class="g">No clicks yet.</p>'}`)}
${section('All outbound clicks', `<p class="g">Every app with a click. Same columns as above.</p>${outbound}`, false, `${list.length} apps, ${clicks30} clicks in 30 days, ${clicksAll} all time`)}
${details()}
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
