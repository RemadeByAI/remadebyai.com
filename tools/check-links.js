#!/usr/bin/env node
// Checks every outbound link in projects.json (url, download, source) and writes a Markdown list of the
// ones that fail to the file named on the command line (empty file when all work). Used by
// .github/workflows/link-check.yml, which opens or updates an issue when something is broken.
//   node tools/check-links.js broken.md
const fs = require('fs');
const path = require('path');
const out = process.argv[2] || 'broken.md';
const UA = 'Mozilla/5.0 (compatible; RemadeByAI link check; +https://remadebyai.com/editorial/)';
const apps = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'projects.json'), 'utf8')).projects;
const urls = new Map();
for (const a of apps) for (const k of ['url', 'download', 'source']) if (typeof a[k] === 'string' && /^https?:/.test(a[k])) urls.set(a[k], a.name);

async function check(u) {
  let last = '';
  for (const method of ['HEAD', 'GET']) {
    try {
      const r = await fetch(u, { method, redirect: 'follow', headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
      if (r.status < 400) return null;
      last = String(r.status);
      if (![403, 405, 429].includes(r.status)) break; // some hosts refuse HEAD or bots: retry with GET
    } catch (e) { last = e.cause?.code || e.name; }
  }
  // 403 and 429 usually mean the host blocks robots, not that the page is gone.
  return ['403', '429'].includes(last) ? null : `- ${last} ${u} (${urls.get(u)})`;
}
(async () => {
  const list = [...urls.keys()];
  const bad = [];
  for (let i = 0; i < list.length; i += 8) bad.push(...(await Promise.all(list.slice(i, i + 8).map(check))).filter(Boolean));
  fs.writeFileSync(out, bad.length ? `${bad.length} of ${list.length} listing links failed on ${new Date().toISOString().slice(0, 10)}:\n\n${bad.join('\n')}\n\nFix the address in projects.json, or remove the listing and add its slug to REMOVED_APPS in build.js.\n` : '');
  console.log(`${bad.length} of ${list.length} links failed.`);
})();
