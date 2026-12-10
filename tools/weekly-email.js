#!/usr/bin/env node
// Weekly email of new listings and news, sent through Buttondown (newsletter "remadebyai").
//
//   node tools/weekly-email.js             print this week's email (subject + Markdown body), send nothing
//   node tools/weekly-email.js --send      create the email in Buttondown and send it to every subscriber
//   node tools/weekly-email.js --draft     create it in Buttondown as a draft only
//   --end YYYY-MM-DD                       last day to include (default: yesterday, Central time)
//
// The week is the 7 days ending on --end. Listings count by their "added" date in projects.json, news by
// "published". With nothing new that week it sends nothing. --send/--draft need BUTTONDOWN_API_KEY
// (GitHub secret of the same name; .github/workflows/weekly-email.yml runs this every Friday morning).
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const SITE = 'https://remadebyai.com';
const GAMES = 'Games';
const MAX_PER_SECTION = 30;
const UTM = 'utm_source=newsletter&utm_medium=email';

const args = process.argv.slice(2);
const mode = args.includes('--send') ? 'send' : args.includes('--draft') ? 'draft' : 'print';
const endArg = args[args.indexOf('--end') + 1];

const slugify = text => String(text).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const central = date => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(date); // YYYY-MM-DD
const addDays = (ymd, n) => new Date(Date.parse(ymd + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const pretty = ymd => new Date(ymd + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
const link = p => `${SITE}${p}${p.includes('?') ? '&' : '?'}${UTM}`;
const md = text => String(text || '').replace(/([\\*_[\]])/g, '\\$1');

const end = endArg && /^\d{4}-\d{2}-\d{2}$/.test(endArg) ? endArg : addDays(central(new Date()), -1);
const start = addDays(end, -6);
const inWeek = ymd => ymd >= start && ymd <= end;

const raw = JSON.parse(fs.readFileSync(path.join(ROOT, 'projects.json'), 'utf8'));
const all = (Array.isArray(raw) ? raw : raw.apps || raw.projects || []).map(a => ({ ...a, slug: a.slug || slugify(a.name) }));
const fresh = all.filter(a => a.added && inWeek(a.added)).sort((x, y) => y.added.localeCompare(x.added) || x.name.localeCompare(y.name));
const apps = fresh.filter(a => a.category !== GAMES);
const games = fresh.filter(a => a.category === GAMES);

// News: front matter of articles/*.md (title, description, published).
const news = fs.readdirSync(path.join(ROOT, 'articles')).filter(f => f.endsWith('.md')).map(f => {
  const text = fs.readFileSync(path.join(ROOT, 'articles', f), 'utf8').replace(/\r\n/g, '\n');
  const head = (text.match(/^---\n([\s\S]*?)\n---/) || [])[1] || '';
  const field = k => ((head.match(new RegExp(`^${k}:\\s*(.*)$`, 'm')) || [])[1] || '').trim().replace(/^"(.*)"$/, '$1');
  return { slug: f.replace(/\.md$/, ''), title: field('title'), description: field('description'), published: field('published') };
}).filter(a => a.published && inWeek(central(new Date(a.published)))).sort((x, y) => y.published.localeCompare(x.published));

function item(a) {
  const kind = a.category === GAMES ? (a.genres || [])[0] : a.category;
  const facts = [kind, (a.platforms || []).join(', '), a.price].filter(Boolean).join(' · ');
  const alt = a.alternative ? ` (${md(a.alternative)})` : '';
  return `- **[${md(a.name)}](${link(`/apps/${a.slug}/`)})**${alt}: ${md(a.description)}${facts ? `  \n  <small>${md(facts)}</small>` : ''}`;
}
function section(title, list, more) {
  if (!list.length) return '';
  const shown = list.slice(0, MAX_PER_SECTION);
  const rest = list.length - shown.length;
  return `## ${title}\n\n${shown.map(item).join('\n')}\n${rest ? `\n…and [${rest} more ${more}](${link('/new/')}) on New arrivals.\n` : ''}`;
}

const range = `${pretty(start)}–${pretty(end)}`;
const count = (n, one, many) => `${n} new ${n === 1 ? one : many}`;
const parts = [apps.length && count(apps.length, 'app', 'apps'), games.length && count(games.length, 'game', 'games')].filter(Boolean);
const subject = `RemadeByAI Weekly: ${parts.join(' and ') || 'this week\'s news'} (${range})`;
const body = [
  `This week (${range}) we added ${parts.join(' and ') || 'no new listings'} to [RemadeByAI](${link('/')}), the directory of apps and games built with AI. Every listing is checked by hand.`,
  news.length ? `## From the news desk\n\n${news.map(a => `- **[${md(a.title)}](${link(`/news/${a.slug}/`)})**: ${md(a.description)}`).join('\n')}\n` : '',
  section('New apps', apps, 'apps'),
  section('New games', games, 'games'),
  `---\n\nSee every new listing on [New arrivals](${link('/new/')}), or follow the [RSS feed](${SITE}/feed.xml). Made something that belongs here? [List your app](${link('/list/')}).`,
].filter(Boolean).join('\n\n');

async function main() {
  if (!fresh.length && !news.length) { console.log(`Nothing new ${start} to ${end}; no email.`); return; }
  if (mode === 'print') { console.log(`Subject: ${subject}\n\n${body}`); return; }
  // The secret was set by piping the clipboard into gh, so it may carry line breaks or a second line around the key.
  // Buttondown keys are UUIDs: use the first one found, else the trimmed value.
  const rawKey = process.env.BUTTONDOWN_API_KEY || '';
  const key = (rawKey.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i) || [rawKey.trim()])[0];
  if (!key) { console.error('BUTTONDOWN_API_KEY is not set.'); process.exit(1); }
  const headers = { Authorization: `Token ${key}`, 'Content-Type': 'application/json' };
  // Never send the same week twice (a re-run of the workflow, say).
  const list = await fetch(`https://api.buttondown.com/v1/emails?ordering=-creation_date&page_size=20`, { headers });
  if (list.ok) {
    const sent = ((await list.json()).results || []).find(e => e.subject === subject && e.status !== 'draft');
    if (sent) { console.log(`Already sent: "${subject}" (${sent.status}).`); return; }
  }
  if (mode === 'send') headers['X-Buttondown-Live-Dangerously'] = 'true'; // Buttondown asks for this to send from the API
  const res = await fetch('https://api.buttondown.com/v1/emails', {
    method: 'POST', headers,
    body: JSON.stringify({ subject, body, status: mode === 'send' ? 'about_to_send' : 'draft' }),
  });
  const text = await res.text();
  if (!res.ok) { console.error(`Buttondown said ${res.status}: ${text.slice(0, 500)}`); process.exit(1); }
  console.log(`${mode === 'send' ? 'Sent' : 'Drafted'}: "${subject}" (${apps.length} apps, ${games.length} games, ${news.length} stories).`);
}
main().catch(err => { console.error(err); process.exit(1); });
