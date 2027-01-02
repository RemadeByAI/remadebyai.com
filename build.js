#!/usr/bin/env node
// Builds the static pages of remadebyai.com from projects.json.
// Run it from this folder after any change to projects.json, partials/, styles.css, site.js, directory.js or contact.js:
//   node build.js
// It needs only Node.js (18 or newer) and no packages. It checks projects.json first and stops with a
// clear message if an entry is wrong, then rewrites:
//   index.html (between the <!-- build:NAME --> markers only), apps/ (incl. the All apps list), categories/, new/,
//   about/ and list/ (from partials/), badge/, search.json, sitemap.xml, llms.txt
// Never edit the generated folders by hand; edit projects.json and run the build again.

'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const ROOT = __dirname;
const SITE = 'https://remadebyai.com';
const NEW_ON_HOME = 6;
const NEW_PAGE_ITEMS = 60; // /new/ shows only the newest listings, so the page stays light
const FEATURED_MAX = 5; // Featured rotates through at most 5 apps, 2 shown per visit (owner, 2026-12-19).
const FEATURE_EMUKEY_APPS = false; // EmuKey's own apps stay out of Featured until they are out of beta (owner, 2026-12-09).
const GROUPS = { emukey: 'EmuKey app', open: 'Open source', indie: 'Independent' }; // indie = closed source, not by EmuKey
const PLATFORMS = ['Windows', 'macOS', 'Linux', 'Web', 'iOS', 'Android'];
// "builtWith" in projects.json: the AI tools that wrote the code (not tools that only made art, music or reviews).
// A tool gets its own /built-with/<slug>/ page once MIN_TOOL_APPS listings use it; smaller ones are named on /built-with/.
// "match" guesses the tools from "builtWithAI" for listings that don't have "builtWith" yet (the build says which).
const MIN_TOOL_APPS = 5;
const TOOLS = {
  claude: { name: 'Claude', long: 'Claude and Claude Code', maker: 'Anthropic', match: /Claude|\bFable\b|\bSonnet\b|\bOpus\b/i,
    intro: 'Apps and games whose code was written mostly by Anthropic\'s Claude, usually through Claude Code, the coding agent that works in a terminal or editor. Claude is by far the most common tool in the directory, so this is the biggest list.' },
  codex: { name: 'OpenAI Codex', long: 'OpenAI Codex and ChatGPT', maker: 'OpenAI', match: /\bCodex\b/,
    intro: 'Apps and games coded with OpenAI\'s Codex agent or ChatGPT models. Many of these makers used Codex next to another agent, for example Claude Code for the main build and Codex for reviews and fixes.' },
  cursor: { name: 'Cursor', long: 'Cursor', maker: 'Anysphere', match: /\bCursor\b/,
    intro: 'Apps and games built in Cursor, the AI code editor. Cursor runs models from several companies, so many of these were written by Claude or GPT models inside Cursor; the maker or the commit history says Cursor was used.' },
  lovable: { name: 'Lovable', long: 'Lovable', maker: 'Lovable', match: /Lovable/,
    intro: 'Web apps and browser games made with Lovable, the app builder where you describe what you want in a chat and it writes and hosts the app. Most run in the browser with nothing to install.' },
  gemini: { name: 'Gemini', long: 'Google Gemini', maker: 'Google', match: null, intro: '' },
  copilot: { name: 'GitHub Copilot', long: 'GitHub Copilot', maker: 'GitHub', match: null, intro: '' },
  grok: { name: 'Grok', long: 'Grok', maker: 'xAI', match: null, intro: '' },
  deepseek: { name: 'DeepSeek', long: 'DeepSeek', maker: 'DeepSeek', match: null, intro: '' },
  local: { name: 'Local models', long: 'local models such as Qwen', maker: '', match: null, intro: '' },
};
// Listings taken down (e.g. the project disappeared): slug -> [page to send visitors to, its name].
const REMOVED_APPS = {
  'taskbar-timer': ['/categories/productivity/', 'Productivity apps'], // repo gone (404), removed 2026-12-09
  'frontier-command': ['/games/rts/', 'Real-time strategy games'], // site and repo gone (404), removed 2026-12-11
  'bagel': ['/categories/audio/', 'Audio apps'], // repo gone (404), removed 2026-12-11
  'open-source-barware': ['/categories/business/', 'Business apps'], // repo gone (404), removed 2026-12-21
  'gliderx': ['/games/flight/', 'Flight games'], // repo gone (404), removed 2026-12-21
  'moon-note': ['/categories/health-and-fitness/', 'Health and fitness apps'], // site and repo gone (404), removed 2026-12-21
};
const GENERATED_DIRS = ['apps', 'categories', 'new', 'about', 'list', 'badge', 'alternatives', 'platforms', 'games', 'news', 'editorial', 'picks', 'press', 'reviews', 'built-with', 'request-change'];

// Games are their own section (/games/), apart from the app categories. Every entry with category "Games"
// lists one or more of these genres in "genres"; the first one is its main genre (card label, "More in").
// noun: how page titles name the genre ("AI-built RPGs"). intro: our own one-line description.
const GAMES = 'Games';
const GENRES = [
  { name: 'Action', noun: 'action games', intro: 'Real-time games where quick hands matter: sword fights, tank battles, loot-heavy action RPGs and a kaiju on the loose.' },
  { name: 'Adventure', noun: 'adventure games', intro: 'Story-led games about exploring, sneaking and solving your way forward, from a noir detective case to two pet rats finding their way home.' },
  { name: 'Arcade', noun: 'arcade games', intro: 'Short, replayable games you can pick up in a minute: shooters, one-button tappers, boss rushes and high-score chasers.' },
  { name: 'Card games', noun: 'card games', intro: 'Deck builders and card battlers, including one played inside Claude Code and one built from your GitHub stars.' },
  { name: 'Cozy and relaxing', noun: 'cozy games', intro: 'Calm games with no rush and nothing to lose: farming, gardening, gliding, wandering and building little towns.' },
  { name: 'Fighting', noun: 'fighting games', intro: 'One-on-one and free-for-all fighters, from a 20-player platform brawler to physics sword duels.' },
  { name: 'Flight', noun: 'flight games', intro: 'Flight simulators with real physics and weather, plus relaxed flying games with paper planes and gliders.' },
  { name: 'Idle', noun: 'idle games', intro: 'Games that keep playing while you watch or step away: auto-battlers, idle roguelites and a factory in your terminal.' },
  { name: 'MMO', noun: 'MMO games', intro: 'Online worlds shared with other players, from a classic-style MMORPG to a 1990s online text adventure rebuilt by its creator.' },
  { name: 'Open world', noun: 'open-world games', intro: 'Big places to wander: procedural galaxies, island atolls, felt dioramas and open-world RPGs, most of them right in your browser.' },
  { name: 'Platformer', noun: 'platformers', intro: 'Side-scrolling jump-and-run games with pixel art, bosses and a twist on how you move.' },
  { name: 'Puzzle', noun: 'puzzle games', intro: 'Games that make you think: turn-based logic, hidden objects, deductions and a hacking puzzle against a rogue AI.' },
  { name: 'Racing and driving', noun: 'racing games', intro: 'Rally stages, police chases and neon time trials, played in your browser.' },
  { name: 'Roguelike', noun: 'roguelikes', intro: 'Roguelikes and roguelites: every run is different, death sends you back to the start, and what you learn carries over.' },
  { name: 'RPG', noun: 'RPGs', intro: 'Role-playing games with quests, classes, loot and stories, from cute mobile RPGs to open worlds and a Claude Code game master.' },
  { name: 'RTS', noun: 'real-time strategy games', intro: 'Real-time strategy: gather resources, build a base and command an army, from drone skirmishes and space fleets to Cossack towns and five ages of empire.' },
  { name: 'Shooter', noun: 'shooters', intro: 'Bullet hells, rail shooters and a retro 90s first-person shooter.' },
  { name: 'Simulation', noun: 'simulation games', intro: 'Run a farm, a town, a tennis club, a factory or a whole civilisation, or live a life one year at a time.' },
  { name: 'Sports', noun: 'sports games', intro: 'Football drafts, tennis management and island fishing.' },
  { name: 'Story and text', noun: 'story and text games', intro: 'Games told mostly in words: text adventures, choice-driven stories, a life simulator and an AI game master.' },
  { name: 'Strategy', noun: 'strategy games', intro: 'Real-time strategy, space fleets, city building and god games, against the computer or a friend.' },
  { name: 'Tower defense', noun: 'tower defense games', intro: 'Build defences and hold the line against waves, with twists like rewinding time or wiring every turret to a lighthouse.' },
].map(g => ({ ...g, slug: g.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') })); // same as slugify() below
// ---------- what Google may show (owner's choice, 2026-12-23) ----------
// Google sees only the pages with something of our own or real outside voices on them. Every other listing and
// thin list page stays on the site, in the sitemap and in Bing, but carries <meta name="googlebot" content="noindex">.
// A listing shows in Google when it has our review, is an editor's pick, has real quotes under "What people say",
// or is in GOOGLE_KEEP_APPS (people found it through Google in the ten days before December 9). So a new listing
// starts hidden and appears by itself once it gets a review or real quotes. To undo it all, set HIDE_THIN_FROM_GOOGLE to false.
const HIDE_THIN_FROM_GOOGLE = true;
const GOOGLE_RULE_DATE = '2026-12-23'; // when the tag was added: the sitemap's lastmod for hidden pages
const GOOGLE_KEEP_APPS = [
  'aevum', 'backroad-rally', 'backupzit', 'bee-garden', 'bharat-itihaas', 'brushwild', 'clanker-racing', 'cups-admin', 'davit', 'dimble',
  'dockly', 'dusk-patrol', 'fewchat', 'fluidwin', 'folio-library', 'four-ages', 'girocrab', 'hearth', 'helixscreen',
  'hfix-windows-11-tools', 'kitherm', 'koshelf', 'layby', 'legatum', 'lipflow', 'little-city', 'macmix', 'mctl', 'micforge', 'mirli', 'nekodrop',
  'neonplan-3d', 'papertrails', 'podium', 'red-clay-chase', 'rembrandt', 'shanhe', 'tempora', 'unsung-vale', 'voidstruck', 'waarm64',
  'windows-chosen-utilities', 'wrist-canvas',
];
// List pages under these paths are hidden unless named here (genres people found through Google). Add a list page
// back when it gets a real comparison of its own.
const GOOGLE_LIST_PATHS = /^\/(categories|alternatives|platforms|built-with|games)\/[^/]+\/$|^\/(alternatives|platforms|built-with)\/$/;
const GOOGLE_KEEP_LISTS = ['/games/fighting/', '/games/mmo/', '/games/open-world/', '/games/shooter/', '/games/sports/', '/games/strategy/'];
const hasRealQuotes = app => Boolean(app.whatPeopleSay && !app.whatPeopleSay.none);
const showInGoogle = app => !HIDE_THIN_FROM_GOOGLE || Boolean(app.review) || isPick(app) || hasRealQuotes(app) || GOOGLE_KEEP_APPS.includes(app.slug);
const isHiddenList = url => HIDE_THIN_FROM_GOOGLE && GOOGLE_LIST_PATHS.test(url) && !GOOGLE_KEEP_LISTS.includes(url);

// App categories: our own one-line intro for each category page (like GENRES). Categories with fewer than
// MIN_TOPIC_APPS apps still get a page for visitors, but it is kept out of search results and the sitemap.
const CATEGORY_INTROS = {
  '3D and CAD': 'CAD, 3D modelling, voxel art and texture painting, in place of AutoCAD, SolidWorks, Fusion 360 and Substance.',
  '3D printing': 'Tools for 3D printer owners: printer touch screens, model libraries, print-farm dashboards and filament tracking.',
  Audio: 'Music making, voice and dictation, tag editors, audio routing and sound control, alongside DAWs, ElevenLabs and Mp3tag.',
  Backup: 'Backup and recovery: database backups, server backups and file undelete tools in place of paid backup suites.',
  Business: 'Tools for running a small business: SEO, analytics, social scheduling, inventory and customer messaging.',
  'Developer tools': 'Editors, Docker and Android tools, app builders and other utilities for people who write code.',
  Documentation: 'Wikis and documentation tools for teams and families.',
  Email: 'Email apps for desktop, terminal and web, from classic Outlook-style clients to AI inbox helpers in place of Superhuman.',
  Family: 'Apps for families: shared calendars, location sharing, family trees, safer kids\' video and account hand-over planning.',
  'File sharing': 'Send files between devices and people: WeTransfer and AirDrop alternatives, cloud sync and FTP clients.',
  Finance: 'Budgeting, net worth, invoicing and banking apps, as alternatives to YNAB, Quicken and paid accounting tools.',
  'Gaming tools': 'Utilities for gamers: launchers, controller firmware, Steam Deck helpers and ways to run Windows games elsewhere.',
  Graphics: 'Photo editing, drawing, vector and design apps, as alternatives to Photoshop, Lightroom, Illustrator and Figma.',
  'Health and fitness': 'Workout logs, posture reminders, break timers and health trackers that keep your data on your own device.',
  Home: 'Smart home dashboards, home maintenance, recipes, security cameras and e-ink displays for around the house.',
  Learning: 'Free interactive lessons and hands-on simulators: electronics, robotics, photography, biology, parking, origami and big machines you can take apart.',
  'Maps and GIS': 'Map and GIS apps, from QGIS and ArcGIS alternatives to interactive history atlases and live transit maps.',
  'Media server': 'Apps for your home media server: one place for the *arr tools, Plex and Jellyfin alternatives and photo libraries.',
  Messaging: 'Chat apps built with AI, including offline mesh messaging and self-hosted group chat.',
  Networking: 'Homelab and network tools: DNS blocking, rack and network diagrams, remote desktop and SSH clients.',
  Office: 'Word processors, spreadsheets, slides and PDF tools, in place of Microsoft Office, Google Docs and Adobe Acrobat.',
  Passwords: 'Password managers that keep your vault under your control.',
  Productivity: 'Notes, to-do lists, dictation, CRMs and Markdown editors, as alternatives to Obsidian, Notion, Todoist and Typora.',
  Reading: 'Ebook readers, audiobook players, RSS readers and library managers, in place of Kindle, Audible, Calibre and Feedly.',
  'Science and space': 'Spacecraft trackers, radio receivers, astronomy forecasts, engineering maths and lab instrument software.',
  'Screen capture': 'Screenshots and screen recording, as alternatives to CleanShot X, Loom, Screen Studio and OBS.',
  TV: 'Cleaner home screens and IPTV players for Google TV, Android TV, Fire TV and LG webOS.',
  Translation: 'Pop-up and on-screen translation tools.',
  Utilities: 'Small tools that fix everyday annoyances: menu bar managers, launchers, download managers, schedulers and system tweaks.',
  Video: 'Video editing, effects and retro filters, in place of Premiere Pro, After Effects and CapCut.',
};
const GENRE_BY_NAME = new Map(GENRES.map(g => [g.name, g]));
const isGame = app => app.category === GAMES;

// Analytics. Both are optional: leave a value empty and that part is left out of every page.
// - cloudflareToken: the Cloudflare Web Analytics site token for remadebyai.com (page views, visitors,
//   referrers). Found in Cloudflare > Analytics & Logs > Web Analytics > remadebyai.com > Manage site.
// - clicksEndpoint: the clicks Worker (clicks-worker/) that counts Download, Visit site and Source code
//   button clicks per app. Cloudflare Web Analytics can't count clicks on links that leave the site.
const ANALYTICS = {
  cloudflareToken: '0f5ef649282441df8c6138452124737d',
  clicksEndpoint: 'https://remadebyai-clicks.remadebyai.workers.dev/click',
};

// Weekly email of new apps and games (Buttondown). The form posts straight to Buttondown, which sends a
// confirm-your-address email (double opt-in), so no script, cookie or tracker is added to our pages.
// Set user to null to hide the form everywhere.
const NEWSLETTER = { user: 'remadebyai' };
const subscribeBand = () => NEWSLETTER.user ? `<section class="subscribe-band" aria-labelledby="subscribe-title">
    <div class="wrap subscribe">
      <div class="subscribe-text"><h2 id="subscribe-title">New apps and games, once a week</h2><p>One short email each week with everything we listed, plus new reviews and stories. Free, no ads, unsubscribe any time. Prefer a reader? Use the <a href="/feed.xml">RSS feed</a>.</p></div>
      <form class="subscribe-form" action="https://buttondown.com/api/emails/embed-subscribe/${NEWSLETTER.user}" method="post">
        <label><span class="visually-hidden">Your email address</span><input type="email" name="email" placeholder="you@example.com" autocomplete="email" required></label>
        <button class="button" type="submit">Subscribe</button>
      </form>
    </div>
  </section>` : '';

// A one-line sign-up for inside a page (the full band is in the footer).
const subscribeInline = text => NEWSLETTER.user ? `<form class="subscribe-inline" action="https://buttondown.com/api/emails/embed-subscribe/${NEWSLETTER.user}" method="post" aria-label="Weekly email sign-up">
    <p>${esc(text)} Free, no ads.</p>
    <label><span class="visually-hidden">Your email address</span><input type="email" name="email" placeholder="you@example.com" autocomplete="email" required></label>
    <button class="button" type="submit">Subscribe</button>
  </form>` : '';
// App page title: "Name: Alternative to X | RemadeByAI". When that is too long for search results, drop the site
// name, then cut the alternative at a list break or word so the whole title stays within about 60 characters.
function appTitle(app) {
  const full = `${app.name}: ${app.alternative} | RemadeByAI`;
  if (full.length <= 65) return full;
  const short = `${app.name}: ${app.alternative}`;
  if (short.length <= 62) return short;
  const room = 60 - app.name.length - 2;
  let alt = app.alternative;
  const cuts = [...alt.matchAll(/,| and | or | \(/g)].map(m => m.index).filter(i => i <= room && i > 12);
  if (cuts.length) alt = alt.slice(0, cuts[cuts.length - 1]);
  else if (alt.length > room) alt = alt.slice(0, alt.lastIndexOf(' ', room)).replace(/[\s,.;:–—-]+(the|for|of|and|a|an|to|with)?$/i, '');
  return `${app.name}: ${alt.trim()}`;
}

// Filter values used by the home page filters and the search index.
const PRICES = ['Free', 'Freemium', 'Paid'];
const LICENCES = ['MIT', 'Apache-2.0', 'GPL-3.0', 'AGPL-3.0', 'Unlicense'];
const CLOSED = 'Closed source';
// How much of a listing AI wrote (the "aiLevel" field, read from its "builtWithAI" evidence). Explained on /editorial/#ai-level.
// AI-built: AI wrote most or all of the code (the maker says so, or most commits are AI co-authored).
// AI-assisted: a person wrote a meaningful share and AI helped (the maker says AI helped with parts, or only a minority of commits).
const AI_LEVELS = ['AI-built', 'AI-assisted'];
const aiTags = app => app.aiLevel ? [app.aiLevel] : [];
const aiMark = app => app.aiLevel ? `<span class="ai-mark${app.aiLevel === 'AI-assisted' ? ' is-assisted' : ''}" title="${app.aiLevel === 'AI-built' ? 'AI wrote most or all of the code' : 'A person wrote a meaningful share, with AI helping'}">${esc(app.aiLevel)}</span>` : '';
function priceTags(app) {
  const text = String(app.price || '');
  const tags = [];
  if (/freemium/i.test(text)) tags.push('Freemium');
  else if (/\bfree\b/i.test(text)) tags.push('Free');
  if (/\bpaid\b|\$|€|£|one-time|subscription/i.test(text)) tags.push('Paid');
  return tags;
}
function licenceTags(app) {
  const tags = LICENCES.filter(l => new RegExp(`(^|[^A-Za-z])${l.replace(/[.-]/g, '\\$&')}([^A-Za-z0-9]|$)`).test(app.license || ''));
  return tags.length ? tags : (app.source ? [] : [CLOSED]);
}

// ---------- helpers ----------
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const esc = value => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const slugify = text => String(text).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
// Line endings are normalised so a Windows checkout (CRLF) gives the same hash as the repo (LF).
const hash = file => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')).digest('hex').slice(0, 10);
const paragraphs = text => String(text || '').split(/\n\s*\n/).map(p => p.trim()).filter(Boolean)
  .map(p => `<p>${esc(p)}</p>`).join('\n');
const formatDate = iso => new Date(iso + 'T12:00:00Z')
  .toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
// Links to other sites always open in a new tab, so a visitor never leaves remadebyai.com by accident.
// Applied to every page the build writes; links that already say where to open are left alone.
const externalInNewTab = html => html.replace(/<a\b([^>]*?)\bhref="(https?:\/\/[^"]*)"([^>]*)>/g, (tag, before, href, after) => {
  if (/^https?:\/\/(www\.)?remadebyai\.com(\/|$)/i.test(href) || /\btarget=/.test(before + after)) return tag;
  return `<a${before}href="${href}"${after} target="_blank" rel="noopener">`;
});
// Shortens text for a meta description (search engines show about 155 characters), cutting at a word.
function clip(text, max = 155) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).replace(/[\s,.;:–—-]+$/, '') + '…';
}
// Width and height of a local PNG, JPEG or WebP (no packages needed). Lets pages reserve space for
// screenshots, so the layout doesn't jump while they load. Returns null if the file can't be read.
const SIZE_CACHE = new Map();
function imageSize(src) {
  if (/^https?:/.test(src)) return null;
  if (SIZE_CACHE.has(src)) return SIZE_CACHE.get(src);
  let size = null;
  try {
    const b = fs.readFileSync(path.join(ROOT, src.replace(/^\//, '')));
    if (b.toString('ascii', 1, 4) === 'PNG') size = { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
    else if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
      const kind = b.toString('ascii', 12, 16);
      if (kind === 'VP8X') size = { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3) };
      else if (kind === 'VP8L') { const n = b.readUInt32LE(21); size = { w: 1 + (n & 0x3fff), h: 1 + ((n >> 14) & 0x3fff) }; }
      else if (kind === 'VP8 ') size = { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff };
    } else if (b[0] === 0xff && b[1] === 0xd8) {
      for (let i = 2; i < b.length - 9;) {
        if (b[i] !== 0xff) { i++; continue; }
        const marker = b[i + 1];
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) { size = { w: b.readUInt16BE(i + 7), h: b.readUInt16BE(i + 5) }; break; }
        i += 2 + b.readUInt16BE(i + 2);
      }
    }
  } catch { size = null; }
  SIZE_CACHE.set(src, size);
  return size;
}
// Small copy of a screenshot for the thumbnail grid: /assets/apps/x/1.webp -> /assets/apps/x/thumb/1.webp.
// Made by tools/make-thumbs.py; pages fall back to the full image when there's no thumbnail yet.
function thumbOf(src) {
  if (/^https?:/.test(src)) return null;
  const t = src.replace(/\/([^/]+)$/, '/thumb/$1');
  return fs.existsSync(path.join(ROOT, t.replace(/^\//, ''))) ? t : null;
}
const jsonLdTag = data => `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;
function write(file, content) {
  const full = path.join(ROOT, file);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, file.endsWith('.html') ? externalInNewTab(content) : content);
}

// ---------- load and check the data ----------
function load() {
  const guessedTools = [];
  const data = JSON.parse(read('projects.json'));
  const problems = [];
  const slugs = new Set();
  const apps = data.projects.map((app, index) => {
    const where = `projects.json entry ${index + 1} (${app.name || 'no name'})`;
    for (const field of ['name', 'group', 'owner', 'alternative', 'description', 'category', 'url', 'added']) {
      if (!app[field]) problems.push(`${where}: "${field}" is missing.`);
    }
    if (app.group && !GROUPS[app.group]) problems.push(`${where}: "group" must be one of ${Object.keys(GROUPS).join(', ')}.`);
    if (app.added && !/^\d{4}-\d{2}-\d{2}$/.test(app.added)) problems.push(`${where}: "added" must look like 2026-11-21.`);
    for (const p of app.platforms || []) {
      if (!PLATFORMS.includes(p)) problems.push(`${where}: platform "${p}" should be one of ${PLATFORMS.join(', ')}.`);
    }
    for (const shot of app.screenshots || []) {
      if (!shot.src || !shot.alt) problems.push(`${where}: each screenshot needs "src" and "alt".`);
      else if (!/^https?:/.test(shot.src) && !fs.existsSync(path.join(ROOT, shot.src.replace(/^\//, '')))) {
        problems.push(`${where}: screenshot file ${shot.src} does not exist.`);
      }
    }
    // Owner's rule (2026-12-09): no EmuKey app in Featured while they are in beta. Relaunch them later
    // with a feature and a news story, then set FEATURE_EMUKEY_APPS to true.
    if (app.featured && app.group === 'emukey' && !FEATURE_EMUKEY_APPS) problems.push(`${where}: EmuKey's own apps are not featured until they are out of beta (FEATURE_EMUKEY_APPS in build.js).`);
    if (app.review) {
      const r = app.review;
      if (!r.date || !/^\d{4}-\d{2}-\d{2}$/.test(r.date) || !r.body) problems.push(`${where}: a review needs "date" (like 2026-12-06) and "body".`);
      if (!r.verdict || !r.tested) problems.push(`${where}: a review needs a one-line "verdict" and "tested" (what we tried it on, and for how long).`);
      if (app.group === 'emukey') problems.push(`${where}: we never review EmuKey's own apps.`);
      for (const k of ['good', 'bad']) if (r[k] && (!Array.isArray(r[k]) || r[k].some(i => typeof i !== 'string'))) problems.push(`${where}: review "${k}" must be a list of short lines.`);
    }
    // "Inside look": a tour of an EmuKey app with no verdict, shown in place of a review. Only for EmuKey's own apps.
    if (app.insideLook) {
      const l = app.insideLook;
      if (app.group !== 'emukey') problems.push(`${where}: "insideLook" is only for EmuKey's own apps; other apps get a "review".`);
      if (!l.date || !/^\d{4}-\d{2}-\d{2}$/.test(l.date) || !l.body || !l.tested) problems.push(`${where}: an inside look needs "date", "tested" and "body".`);
      if (l.verdict || l.good || l.bad) problems.push(`${where}: an inside look has no verdict or good/bad lists.`);
      if (l.highlights && (!Array.isArray(l.highlights) || l.highlights.some(i => typeof i !== 'string'))) problems.push(`${where}: inside look "highlights" must be a list of short lines.`);
    }
    if (app.whatPeopleSay) {
      const w = app.whatPeopleSay;
      if (!w.checked || !/^\d{4}-\d{2}-\d{2}$/.test(w.checked)) problems.push(`${where}: whatPeopleSay needs "checked" like 2026-11-23.`);
      if (w.none) {
        if (w.summary || (w.sources || []).length) problems.push(`${where}: whatPeopleSay with "none": true can't also have a summary or sources.`);
      } else if (!w.summary) problems.push(`${where}: whatPeopleSay needs a "summary" (or "none": true when we found no coverage).`);
      for (const src of w.sources || []) {
        if (!src.url || !/^https?:\/\//.test(src.url) || !src.site) problems.push(`${where}: each whatPeopleSay source needs "site" and an http(s) "url".`);
        if (src.quote && src.quote.split(/\s+/).length > 40) problems.push(`${where}: keep whatPeopleSay quotes short (40 words max).`);
      }
    }
    if (app.aiLevel !== undefined && !AI_LEVELS.includes(app.aiLevel)) problems.push(`${where}: "aiLevel" must be one of ${AI_LEVELS.join(', ')}.`);
    if (app.builtWithAI && !app.aiLevel) problems.push(`${where}: add "aiLevel" (${AI_LEVELS.join(' or ')}), read from "builtWithAI".`);
    if (app.builtWith !== undefined) {
      if (!Array.isArray(app.builtWith) || app.builtWith.some(t => !TOOLS[t])) problems.push(`${where}: "builtWith" must be a list of ${Object.keys(TOOLS).join(', ')} (or empty when the maker names no tool).`);
    }
    if (app.category === GAMES) {
      if (!(app.genres || []).length) problems.push(`${where}: games need "genres" (one or more of ${GENRES.map(g => g.name).join(', ')}).`);
      for (const g of app.genres || []) if (!GENRE_BY_NAME.has(g)) problems.push(`${where}: genre "${g}" should be one of ${GENRES.map(x => x.name).join(', ')}.`);
    } else if (app.genres) problems.push(`${where}: only games (category "Games") have "genres".`);
    const slug = app.slug || slugify(app.name || '');
    if (slugs.has(slug)) problems.push(`${where}: slug "${slug}" is used twice. Give one of them its own "slug".`);
    slugs.add(slug);
    const genres = (app.genres || []).map(g => GENRE_BY_NAME.get(g)).filter(Boolean);
    const tools = app.builtWith || Object.keys(TOOLS).filter(t => TOOLS[t].match && TOOLS[t].match.test(app.builtWithAI || ''));
    if (!app.builtWith && app.builtWithAI) guessedTools.push(`${app.name} (${tools.join(', ') || 'none'})`);
    return { ...app, slug, order: index, categorySlug: slugify(app.category || ''), genreList: genres, tools };
  });
  if (guessedTools.length) console.log(`No "builtWith" yet, tools guessed from "builtWithAI" (add "builtWith" to these): ${guessedTools.join('; ')}`);
  if (problems.length) {
    console.error('projects.json has problems, nothing was built:\n  - ' + problems.join('\n  - '));
    process.exit(1);
  }
  return apps;
}

// Newest first; entries added on the same day keep the order of the file, later ones first.
const byNewest = (a, b) => b.added.localeCompare(a.added) || b.order - a.order;
const byName = (a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });

// ---------- shared pieces ----------
let ASSET_VERSION = {};
// The site-wide link preview picture, used when a page has no screenshot of its own.
const OG_DEFAULT = { src: '/assets/og-image.png', w: 1200, h: 630, alt: 'RemadeByAI logo with the tagline Familiar software. Rebuilt with AI.' };
// image: { src, w, h, alt } for the link preview (an app's first screenshot); noindex: keep the page out of all search results;
// googleHide: keep it out of Google only (see "what Google may show" above). List pages are decided by their address.
function head({ title, description, canonical, ogType = 'website', scripts = '', image = OG_DEFAULT, noindex = false, googleHide = isHiddenList(canonical), jsonLd = [] }) {
  const desc = clip(description);
  const img = /^https?:/.test(image.src) ? image.src : SITE + image.src;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#090d0b">
  <meta name="color-scheme" content="dark">
  <meta name="darkreader-lock">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(desc)}">
${noindex ? '  <meta name="robots" content="noindex">\n' : googleHide ? '  <meta name="googlebot" content="noindex">\n' : ''}${canonical ? `  <link rel="canonical" href="${SITE}${canonical}">\n` : ''}  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="icon" href="/assets/favicon-32.png" type="image/png" sizes="32x32">
  <link rel="icon" href="/assets/icon-192.png" type="image/png" sizes="192x192">
  <link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
  <meta property="og:type" content="${ogType}">
  <meta property="og:site_name" content="RemadeByAI">
  <meta property="og:locale" content="en_US">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(desc)}">
${canonical ? `  <meta property="og:url" content="${SITE}${canonical}">\n` : ''}  <meta property="og:image" content="${esc(img)}">
${image.w && image.h ? `  <meta property="og:image:width" content="${image.w}">\n  <meta property="og:image:height" content="${image.h}">\n` : ''}  <meta property="og:image:alt" content="${esc(image.alt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(desc)}">
  <meta name="twitter:image" content="${esc(img)}">
  <meta name="twitter:image:alt" content="${esc(image.alt)}">
${siteAssets()}${scripts}${jsonLd.map(d => '\n  ' + jsonLdTag(d)).join('')}
</head>
<body id="top">
<a class="skip" href="#main">Skip to content</a>
${header()}
<main id="main">`;
}
// Stylesheet, the site-wide search script and the analytics beacon, shared by every page.
function siteAssets() {
  const lines = [
    // Light/dark mode: runs before the page paints. System (the computer's setting) unless the visitor picked Light or Dark
    // in the header switch (key shared with the other EmuKey sites; site.js runs the switch).
    `  <script>(function(){var t=null;try{t=localStorage.getItem('theme')}catch(e){}if(t!=='light'&&t!=='dark')t=window.matchMedia&&matchMedia('(prefers-color-scheme: light)').matches?'light':'dark';var d=document.documentElement;d.setAttribute('data-theme',t);if(t==='light'){var m=document.querySelector('meta[name="color-scheme"]');if(m)m.content='light';m=document.querySelector('meta[name="theme-color"]');if(m)m.content='#f5f8f3'}})();</script>`,
    `  <link rel="stylesheet" href="/styles.css?v=${ASSET_VERSION.css}">`,
    `  <script src="/site.js?v=${ASSET_VERSION.site}" defer></script>`,
    `  <link rel="alternate" type="application/rss+xml" title="RemadeByAI: new apps and news" href="${SITE}/feed.xml">`,
  ];
  if (ANALYTICS.cloudflareToken) {
    lines.push(`  <script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='${JSON.stringify({ token: ANALYTICS.cloudflareToken })}'></script>`);
  }
  return lines.join('\n');
}
function header() {
  return `<header>
  <div class="wrap nav">
    <a class="brand" href="/"><img src="/assets/mark.svg" alt="" width="35" height="35"><span>RemadeBy<em>AI</em><small>.com</small></span></a>
    <nav aria-label="Main navigation"><a href="/categories/">Categories</a><a href="/games/">Games</a><a href="/new/">New</a><a href="/picks/">Picks</a><a href="/apps/">All apps</a><a href="/news/">News</a><a href="/about/">About</a><a href="/list/">List your app</a></nav>
    <form class="site-search" action="/apps/" method="get" role="search"${ANALYTICS.clicksEndpoint ? ` data-clicks="${esc(ANALYTICS.clicksEndpoint)}"` : ''}>
      <label><span class="visually-hidden">Search all apps and games</span><input type="search" name="q" role="combobox" placeholder="Search apps, e.g. Photoshop" autocomplete="off" spellcheck="false" aria-autocomplete="list" aria-controls="site-search-results" aria-expanded="false"></label>
      <ul class="site-search-results" id="site-search-results" role="listbox" aria-label="Matching apps" hidden></ul>
    </form>
    <div class="theme-switch" role="group" aria-label="Color theme">
      <button type="button" data-theme-set="system" aria-pressed="false" aria-label="Match my system" title="Match my system"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg></button>
      <button type="button" data-theme-set="light" aria-pressed="false" aria-label="Light" title="Light"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg></button>
      <button type="button" data-theme-set="dark" aria-pressed="false" aria-label="Dark" title="Dark"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5Z"/></svg></button>
    </div>
  </div>
</header>`;
}
const footer = () => `<footer>
  ${subscribeBand()}
  <div class="wrap foot">
    <div class="foot-about"><a class="brand" href="/">RemadeBy<em>AI</em></a><p>Familiar software, rebuilt with AI. <em class="foot-note">(A software directory from <a href="https://emukey.com/">EmuKey LLC</a>.)</em></p></div>
    <nav class="foot-links" aria-label="Footer"><a href="/apps/">All apps</a><a href="/games/">Games</a><a href="/new/">New arrivals</a><a href="/picks/">Editor's picks</a><a href="/reviews/">Our reviews</a><a href="/categories/">Categories</a><a href="/alternatives/">Alternatives</a><a href="/platforms/">Platforms</a><a href="/built-with/">Built with</a><a href="/news/">News</a><a href="/about/">About</a><a href="/editorial/">Editorial policy</a><a href="/press/">Press</a><a href="/list/">List your app</a><a href="/feed.xml">RSS feed</a></nav>
  </div>
</footer>`;
const foot = `</main>
${footer()}
</body>
</html>
`;

function tile(app) {
  return `<span class="${['tile', app.tile].filter(Boolean).join(' ')}" aria-hidden="true">${esc(app.icon || '✦')}</span>`;
}
function externalLabel(app) {
  return app.linkText || (/github\.com/.test(app.url) ? 'GitHub' : 'Visit site');
}

// One card. data-* attributes feed the search and filters in directory.js.
// Where a card's label links: an app's category, or a game's main genre.
const sectionLink = app => isGame(app)
  ? { href: `/games/${app.genreList[0].slug}/`, text: app.genreList[0].name }
  : { href: `/categories/${app.categorySlug}/`, text: app.category };
// Editor's picks: listings with a "pick" line in projects.json (why we recommend it). Never EmuKey's own apps.
const isPick = app => Boolean(app.pick) && app.group !== 'emukey';
const PICK_MARK = `<span class="pick-mark" title="Editor's pick">★ Pick</span>`;
// whyPick: on /picks/ the card shows why we picked it in place of the description.
// blurb: show this line in place of the description (the verdict on /reviews/).
// withData: the data-* attributes for search and filters, only needed on the directory pages (/apps/, /games/).
// home: the home page's calmer card: no "Open source" tag (nearly every listing has it; only the exceptions show) and no "Details →" (the whole card opens it).
function card(app, level = 3, { whyPick = false, blurb = '', withData = false, home = false } = {}) {
  const search = [app.name, app.alternative, app.description, app.category, ...app.genreList.map(g => g.name), app.owner, app.maker, ...(app.platforms || []), app.license, app.price, ...(app.keywords || [])]
    .filter(Boolean).join(' ').toLowerCase();
  const list = values => esc(values.join('|'));
  const label = sectionLink(app);
  const data = withData ? ` data-group="${esc(app.group)}" data-category="${esc(app.categorySlug)}"${isGame(app) ? ` data-genre="${list(app.genreList.map(g => g.slug))}"` : ''} data-platform="${list(app.platforms || [])}" data-price="${list(priceTags(app))}" data-licence="${list(licenceTags(app))}" data-ai="${list(aiTags(app))}" data-search="${esc(search)}"` : '';
  // Games and web apps get a direct tracked "Play" / "Open" link on the card, so visitors don't need the details page first.
  const quick = isGame(app) && (app.platforms || []).includes('Web') ? 'Play' : (app.platforms || []).length === 1 && app.platforms[0] === 'Web' ? 'Open' : '';
  const quickLink = quick && !/github\.com/.test(app.url) ? `<a class="card-go" href="${esc(app.url)}" data-track="site" data-app="${app.slug}" aria-label="${quick} ${esc(app.name)} (opens the ${isGame(app) ? 'game' : 'app'})">${quick} ↗</a>` : '';
  return `<article class="card${isPick(app) ? ' is-pick' : ''}"${data}>
  <div class="card-top">${tile(app)}<span class="card-tags">${isPick(app) ? PICK_MARK : ''}${aiMark(app)}${home && app.owner === 'Open source' ? '' : `<small>${esc(app.owner)}</small>`}</span></div>
  <h${level} class="card-title"><a class="card-link" href="/apps/${app.slug}/">${esc(app.name)}</a></h${level}>
  <p class="alternative">${esc(app.alternative)}</p>
  <p${whyPick || blurb ? ' class="pick-why"' : ''}>${esc(blurb || (whyPick ? app.pick : app.description))}</p>
  <div class="card-bottom"><a class="card-category" href="${label.href}">${esc(label.text)}</a>${quickLink}${home ? '' : '<span class="card-more" aria-hidden="true">Details →</span>'}</div>
</article>`;
}
// level: the heading level of each card's name (2 on pages where the cards sit right under the h1).
const cardGrid = (apps, level = 3, opts = {}) => `<div class="cards">\n${apps.map(a => card(a, level, { ...opts, blurb: opts.blurb ? opts.blurb(a) : '' })).join('\n')}\n</div>`;

function categoriesOf(apps) {
  const map = new Map();
  for (const app of apps) {
    if (!map.has(app.categorySlug)) map.set(app.categorySlug, { name: app.category, slug: app.categorySlug, apps: [] });
    map.get(app.categorySlug).apps.push(app);
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}
function categoryChips(categories) {
  return `<ul class="category-list">\n${categories.map(c =>
    `  <li><a href="/categories/${c.slug}/"><span>${esc(c.name)}</span><small>${c.apps.length}</small></a></li>`).join('\n')}\n</ul>`;
}
// Home page tiles: the category, how many apps it has and the first few by name.
function categoryTiles(categories) {
  return `<ul class="category-tiles">\n${categories.map(c => {
    const names = [...c.apps].sort(byName).map(a => a.name);
    const sample = names.slice(0, 3).join(', ') + (names.length > 3 ? ' and more' : '');
    return `  <li><a href="/categories/${c.slug}/">${tile(c.apps[0])}<span class="cat-name">${esc(c.name)}</span><small>${c.apps.length} ${c.apps.length === 1 ? 'app' : 'apps'}</small><span class="cat-sample">${esc(sample)}</span></a></li>`;
  }).join('\n')}\n</ul>`;
}

// ---------- pages ----------
// Google's app types for SoftwareApplication "applicationCategory"; our category name stays in applicationSubCategory.
const APP_CATEGORY = {
  Email: 'CommunicationApplication', Messaging: 'CommunicationApplication', Documentation: 'BusinessApplication',
  'Screen capture': 'MultimediaApplication', 'Developer tools': 'DeveloperApplication', Productivity: 'BusinessApplication',
  Business: 'BusinessApplication', Graphics: 'DesignApplication', Office: 'BusinessApplication', Home: 'HomeApplication',
  Video: 'MultimediaApplication', Utilities: 'UtilitiesApplication', '3D and CAD': 'DesignApplication', TV: 'EntertainmentApplication',
  Reading: 'ReferenceApplication', Audio: 'MultimediaApplication', 'Health and fitness': 'HealthApplication',
  'Maps and GIS': 'TravelApplication', Networking: 'UtilitiesApplication', Games: 'GameApplication', 'Media server': 'MultimediaApplication',
  Family: 'LifestyleApplication', Translation: 'ReferenceApplication', 'File sharing': 'UtilitiesApplication', Backup: 'UtilitiesApplication',
  '3D printing': 'DesignApplication', 'Science and space': 'EducationalApplication', Finance: 'FinanceApplication', Passwords: 'SecurityApplication',
  'Gaming tools': 'GameApplication', Learning: 'EducationalApplication',
};
// Price for structured data, only when we know it: free apps cost 0, and an exact price stated in "price" is used.
function appOffers(app) {
  const tags = priceTags(app);
  if (tags.length === 1 && tags[0] === 'Free') return { '@type': 'Offer', price: '0', priceCurrency: 'USD' };
  const m = /\$(\d+(?:\.\d{2})?)/.exec(app.price || '');
  if (m && !tags.includes('Free') && !tags.includes('Freemium')) return { '@type': 'Offer', price: m[1], priceCurrency: 'USD' };
  return null;
}
const breadcrumbs = items => ({
  '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + url })),
});
// One screenshot: a small thumbnail (when tools/make-thumbs.py made one) linking to the full picture,
// with its size set so the page doesn't jump while it loads.
function shotFigure(s) {
  const thumb = thumbOf(s.src);
  const size = imageSize(thumb || s.src);
  const dims = size ? ` width="${size.w}" height="${size.h}"` : '';
  return `<figure><a href="${esc(s.src)}"><img src="${esc(thumb || s.src)}" alt="${esc(s.alt)}"${dims} loading="lazy" decoding="async"></a>${s.caption ? `<figcaption>${esc(s.caption)}</figcaption>` : ''}</figure>`;
}
function appPage(app, all) {
  const facts = [
    isGame(app)
      ? [app.genreList.length > 1 ? 'Genres' : 'Genre', app.genreList.map(g => `<a href="/games/${g.slug}/">${esc(g.name)}</a>`).join(', ')]
      : ['Category', `<a href="/categories/${app.categorySlug}/">${esc(app.category)}</a>`],
    // Games say "Inspired by X" instead of "Alternative to X"; the facts row follows suit.
    // A plain description (no "Alternative to"/"Inspired by") is already the lede, so no row.
    /^Inspired by\s/i.test(app.alternative) ? ['Inspired by', esc(app.alternative.replace(/^Inspired by\s*/i, ''))]
      : /^Alternative to\s/i.test(app.alternative) ? ['Replaces', esc(app.alternative.replace(/^Alternative to\s*/i, ''))]
      : ['', ''],
    ['Platforms', (app.platforms || []).map(p => PLATFORM_PAGES[p] ? `<a href="/platforms/${PLATFORM_PAGES[p].slug}/">${esc(p)}</a>` : esc(p)).join(', ')],
    ['License', esc(app.license)],
    ['Price', esc(app.price)],
    ['Made by', esc(app.maker || (app.group === 'emukey' ? app.owner : ''))],
    ['Source code', app.source ? `<a href="${esc(app.source)}" data-track="source" data-app="${app.slug}">${esc(app.source.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : ''],
    ['Listed', esc(formatDate(app.added))],
    ['AI level', app.aiLevel ? `${aiMark(app)} <a class="fact-note" href="/editorial/#ai-level">what this means</a>` : ''],
    ['Built with', (app.tools || []).map(t => app.toolPages && app.toolPages.has(t) ? `<a href="/built-with/${t}/">${esc(TOOLS[t].name)}</a>` : esc(TOOLS[t].name)).join(', ')],
    ['See also', (app.topics || []).map(t => `<a href="/alternatives/${t.slug}/">Alternatives to ${esc(t.name)}</a>`).join(', ')],
  ].filter(([, value]) => value);

  const actions = [];
  const track = kind => ` data-track="${kind}" data-app="${app.slug}"`;
  if (app.download) actions.push(`<a class="button primary" href="${esc(app.download)}"${track('download')}>Download</a>`);
  actions.push(`<a class="button${app.download ? '' : ' primary'}" href="${esc(app.url)}"${track('site')}>${esc(externalLabel(app))}</a>`);

  const shots = (app.screenshots || []).length ? `
  <section class="app-section" aria-labelledby="shots-title">
    <h2 id="shots-title">Screenshots</h2>
    <div class="shots">${app.screenshots.map(shotFigure).join('')}</div>
  </section>` : '';

  const built = app.builtWithAI
    ? paragraphs(app.builtWithAI)
    : `<p class="muted">We haven't confirmed how ${esc(app.name)} was built yet. If you made it, <a href="/list/">tell us how AI was part of it</a>.</p>`;

  const review = app.review ? `
    <div class="review">
      ${app.review.verdict ? `<p class="review-verdict">${esc(app.review.verdict)}</p>` : ''}
      <div class="prose">${paragraphs(app.review.body)}</div>
      ${(app.review.good || []).length || (app.review.bad || []).length ? `<div class="buzz-cols">${reviewList('Good', app.review.good, 'good')}${reviewList('Watch out for', app.review.bad, 'bad')}</div>` : ''}
      <p class="review-meta">Reviewed ${esc(formatDate(app.review.date))}${app.review.version ? ` · version ${esc(app.review.version)}` : ''}${app.review.tested ? ` · tested: ${esc(app.review.tested)}` : ''}${app.review.author ? ` · by ${esc(app.review.author)}` : ''} · <a href="/editorial/#reviews">how we review</a></p>
    </div>` : '';

  // No review yet: no section (and no "not reviewed" line). EmuKey's own apps never get a review; they can get an "Inside look" (a tour, no verdict) with a disclosure.
  const look = app.insideLook;
  const reviewSection = look ? `<section class="app-section" aria-labelledby="inside-title" id="inside-look">
    <h2 id="inside-title">Inside look</h2>
    <div class="review">
      <p class="review-verdict">Made by EmuKey LLC, which runs RemadeByAI. This is a tour of what ${esc(app.name)} does and what we tried, not a review: no verdict and no score.</p>
      <div class="prose">${paragraphs(look.body)}</div>
      ${(look.highlights || []).length ? `<div class="buzz-cols">${reviewList('What we tried', look.highlights, 'good')}</div>` : ''}
      <p class="review-meta">Looked at ${esc(formatDate(look.date))}${look.version ? ` · version ${esc(look.version)}` : ''} · tested: ${esc(look.tested)} · <a href="/editorial/#reviews">why EmuKey apps get no review</a></p>
    </div>
  </section>` : !review && app.group !== 'emukey' ? '' : `<section class="app-section" aria-labelledby="review-title">
    <h2 id="review-title">Our review</h2>
    ${app.group === 'emukey' ? `<p class="muted">${esc(app.name)} is made by EmuKey LLC, which runs RemadeByAI, so we don't review it.</p>` : review}
  </section>`;

  const buzz = whatPeopleSay(app);

  // Games: more in the same main genre (topped up from the game's other genres); apps: more in the same category.
  // An optional "similar" list of slugs (hand-picked close matches) goes first.
  const main = app.genreList[0];
  const picked = (app.similar || []).map(s => {
    const hit = all.find(a => a.slug === s);
    if (!hit || s === app.slug) throw new Error(`${app.slug}: "similar" names an unknown listing: ${s}`);
    return hit;
  });
  const auto = isGame(app)
    ? [...all.filter(a => a.slug !== app.slug && a.genreList[0] === main).sort(byNewest),
       ...all.filter(a => a.slug !== app.slug && a.genreList[0] !== main && a.genreList.some(g => app.genreList.includes(g))).sort(byNewest)]
    : all.filter(a => a.categorySlug === app.categorySlug && a.slug !== app.slug).sort(byNewest);
  const related = [...picked, ...auto.filter(a => !picked.includes(a))].slice(0, Math.max(3, picked.length));
  const relatedHtml = related.length ? `
  <section class="app-section" aria-labelledby="related-title">
    <h2 id="related-title">${isGame(app) ? `More ${esc(main.noun)}` : `More in ${esc(app.category)}`}</h2>
    ${cardGrid(related)}
  </section>` : '';

  // Titles: "Name: Alternative to X | RemadeByAI", dropping the site name when it would get cut off in search results.
  const title = appTitle(app);
  const page = `${SITE}/apps/${app.slug}/`;
  const shotsAbs = (app.screenshots || []).map(s => /^https?:/.test(s.src) ? s.src : SITE + s.src);
  const firstLocal = (app.screenshots || []).find(s => imageSize(s.src));
  // Link preview: the 1200 x 630 card from tools/make-og-cards.py, else the first screenshot, else the site image.
  const ogCard = `/assets/og/${app.slug}.jpg`;
  const preview = fs.existsSync(path.join(ROOT, ogCard)) ? { src: ogCard, w: 1200, h: 630, alt: `${app.name}: ${app.alternative}, on RemadeByAI` }
    : firstLocal ? { src: firstLocal.src, ...imageSize(firstLocal.src), alt: firstLocal.alt } : OG_DEFAULT;
  const offers = appOffers(app);
  const software = {
    '@context': 'https://schema.org', '@type': isGame(app) ? ['VideoGame', 'SoftwareApplication'] : 'SoftwareApplication', '@id': `${page}#app`, name: app.name,
    description: app.description, applicationCategory: APP_CATEGORY[app.category] || 'UtilitiesApplication',
    applicationSubCategory: isGame(app) ? main.name : app.category, url: app.url, mainEntityOfPage: page,
    ...(isGame(app) ? { genre: app.genreList.map(g => g.name) } : {}),
    ...(app.platforms ? { operatingSystem: app.platforms.join(', ') } : {}),
    ...(app.license ? { license: app.license } : {}),
    ...(app.download ? { downloadUrl: app.download } : {}),
    ...(shotsAbs.length ? { screenshot: shotsAbs, image: shotsAbs[0] } : {}),
    ...(offers ? { offers } : {}),
    ...(app.maker || app.group === 'emukey' ? { author: { '@type': 'Organization', name: app.maker || app.owner } } : {}),
    // No Review markup: our reviews have no scores (owner's choice, 2026-12-11), and Google only accepts a Review
    // with a reviewRating. Never build review markup from the third-party quotes under "What people say" either.
  };
  const trail = isGame(app)
    ? [['Games', '/games/'], [main.name, `/games/${main.slug}/`]]
    : [[app.category, `/categories/${app.categorySlug}/`]];
  const crumbs = breadcrumbs([['Home', '/'], ...trail, [app.name, `/apps/${app.slug}/`]]);
  return `${head({ title, description: `${app.name}, ${app.alternative.charAt(0).toLowerCase()}${app.alternative.slice(1)}. ${app.description}`,
    canonical: `/apps/${app.slug}/`, image: preview, googleHide: !showInGoogle(app), jsonLd: [software, crumbs] })}
<div class="wrap app-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / ${trail.map(([name, url]) => `<a href="${url}">${esc(name)}</a> / `).join('')}<span>${esc(app.name)}</span></nav>
  <section class="app-hero" aria-labelledby="app-title">
    <div>
      <div class="app-title-row">${tile(app)}<small class="owner">${esc(GROUPS[app.group])}</small></div>
      <h1 id="app-title">${esc(app.name)}</h1>
      <p class="lede">${esc(app.alternative)}</p>
      <p class="app-summary">${esc(app.description)}</p>
      ${isPick(app) ? `<p class="pick-line"><a href="/picks/">★ Editor's pick</a> ${esc(app.pick)}</p>` : ''}
      <div class="app-actions">${actions.join('')}</div>
      <p class="change-link"><a href="/request-change/#${app.slug}">Request a change or removal</a> <span>for makers and rights holders</span></p>
    </div>
    <dl class="facts">
${facts.map(([k, v]) => `      <div><dt>${k}</dt><dd>${v}</dd></div>`).join('\n')}
    </dl>
  </section>
  ${app.longDescription ? `<section class="app-section" aria-labelledby="about-app-title"><h2 id="about-app-title">About ${esc(app.name)}</h2><div class="prose">${paragraphs(app.longDescription)}</div></section>` : ''}
  ${shots}
  <section class="app-section" aria-labelledby="built-title">
    <h2 id="built-title">How it was built with AI${app.aiLevel ? ` ${aiMark(app)}` : ''}</h2>
    <div class="prose">${built}</div>
  </section>
  ${buzz}
  ${reviewSection}
  ${relatedHtml}
  ${subscribeInline(isGame(app) ? 'Get new games in your inbox every Friday.' : 'Get new AI-built apps in your inbox every Friday.')}
  ${badgeBox(app)}
</div>
${foot}`;
}

// ---------- "What people say" (compiled from public discussion) ----------
// Our own summary of what others say about an app, with short attributed quotes and links to the
// full threads/reviews. Never paste whole reviews. Apps without a whatPeopleSay entry show nothing, and neither
// does { checked, none: true }, which only records that we looked and found no real outside coverage.
// Our own review's "Good" / "Watch out for" lists (same look as What people say).
function reviewList(title, items, cls) {
  return items && items.length ? `<div class="buzz-col ${cls}"><h3>${title}</h3><ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>` : '';
}
function whatPeopleSay(app) {
  const w = app.whatPeopleSay;
  if (!w || w.none) return '';
  const list = (title, items, cls) => items && items.length
    ? `<div class="buzz-col ${cls}"><h3>${title}</h3><ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>` : '';
  const sources = (w.sources || []).map(src => {
    const by = [src.who ? esc(src.who) : '', esc(src.site)].filter(Boolean).join(' on ');
    const extra = [src.date ? esc(formatMonth(src.date)) : '', src.points ? esc(src.points) : ''].filter(Boolean).join(' · ');
    return `<li class="buzz-source">
        ${src.quote ? `<blockquote>&ldquo;${esc(src.quote)}&rdquo;</blockquote>` : ''}
        <p><a href="${esc(src.url)}">${esc(src.title || src.site)}</a> <span class="buzz-by">${by}${extra ? ` · ${extra}` : ''}</span></p>
      </li>`;
  }).join('');
  const n = (w.sources || []).length;
  return `
  <section class="app-section" aria-labelledby="buzz-title">
    <h2 id="buzz-title">What people say</h2>
    <div class="buzz">
      <div class="prose">${paragraphs(w.summary)}</div>
      ${(w.praise || []).length || (w.complaints || []).length ? `<div class="buzz-cols">${list('People like', w.praise, 'good')}${list('Common complaints', w.complaints, 'bad')}</div>` : ''}
      ${n ? `<h3 class="buzz-sources-title">Where people said it</h3><ul class="buzz-sources">${sources}</ul>` : ''}
      <p class="review-meta">Compiled by RemadeByAI from ${n ? `${n} public source${n === 1 ? '' : 's'}` : 'public discussion'}, checked ${esc(formatDate(w.checked))}. Quotes are short excerpts; follow the links for the full context.</p>
    </div>
  </section>`;
}

function formatMonth(d) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return formatDate(d);
  const m = /^(\d{4})-(\d{2})$/.exec(d);
  if (!m) return d;
  return new Date(Date.UTC(+m[1], +m[2] - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

// ---------- "Listed on RemadeByAI" badge ----------
// Makers can put a small badge in their README that links to their app page. The two SVGs are hand-made
// files in assets/badge/ (dark and light). badgeSnippets() gives the copy-paste code for one app page.
const BADGE = { dark: `${SITE}/assets/badge/listed-dark.svg`, light: `${SITE}/assets/badge/listed-light.svg`, alt: 'Listed on RemadeByAI' };
function badgeSnippets(slug) {
  const page = `${SITE}/apps/${slug}/`;
  return {
    dark: `[![${BADGE.alt}](${BADGE.dark})](${page})`,
    light: `[![${BADGE.alt}](${BADGE.light})](${page})`,
    auto: `<a href="${page}"><picture><source media="(prefers-color-scheme: light)" srcset="${BADGE.light}"><img alt="${BADGE.alt}" src="${BADGE.dark}" height="28"></picture></a>`,
  };
}
const snippetBox = (label, code, attrs = '') =>
  `<div class="snippet"><div class="snippet-head"><span>${label}</span><button class="copy" type="button" data-copy>Copy</button></div><pre><code${attrs}>${esc(code)}</code></pre></div>`;
function badgeBox(app) {
  const s = badgeSnippets(app.slug);
  return `
  <details class="badge-box">
    <summary>Made ${esc(app.name)}? Add a “Listed on RemadeByAI” badge to your README</summary>
    <div class="badge-body">
      <p class="badge-previews"><img src="/assets/badge/listed-dark.svg" alt="${BADGE.alt} (dark)" width="172" height="28" loading="lazy"> <img src="/assets/badge/listed-light.svg" alt="${BADGE.alt} (light)" width="172" height="28" loading="lazy"></p>
      ${snippetBox('Markdown, dark badge', s.dark)}
      ${snippetBox('Markdown, light badge', s.light)}
      <p class="muted">Want it to follow the reader's light or dark mode on GitHub? See <a href="/badge/#${app.slug}">the badge page</a>.</p>
    </div>
  </details>`;
}
function badgePage(apps) {
  const sorted = [...apps].sort(byName);
  const first = sorted[0];
  const s = badgeSnippets(first.slug);
  return `${head({ title: 'Listed on RemadeByAI badge | RemadeByAI', description: 'A small badge for the README of any app listed on RemadeByAI, linking back to its page.', canonical: '/badge/' })}
<div class="wrap list-page badge-page">
  <p class="section-label">✦ Badge</p>
  <h1 class="page-title">Listed on RemadeByAI</h1>
  <p class="page-intro">If your app is listed here, you're welcome to show it. Add this small badge to your README or website. It links to your app's page on RemadeByAI. Using it is optional and free.</p>
  <div class="badge-samples">
    <figure><img src="/assets/badge/listed-dark.svg" alt="${BADGE.alt} (dark)" width="172" height="28"><figcaption>Dark</figcaption></figure>
    <figure class="light-sample"><img src="/assets/badge/listed-light.svg" alt="${BADGE.alt} (light)" width="172" height="28"><figcaption>Light</figcaption></figure>
  </div>
  <section class="app-section" aria-labelledby="badge-code-title">
    <h2 id="badge-code-title">Get the code</h2>
    <label class="select badge-pick"><span>Your app</span><select id="badge-app" data-site="${SITE}">
${sorted.map(a => `      <option value="${a.slug}"${a === first ? ' selected' : ''}>${esc(a.name)}</option>`).join('\n')}
    </select></label>
    <p class="muted"><a id="badge-listing" href="/apps/${first.slug}/">View the ${esc(first.name)} listing</a></p>
    ${snippetBox('Markdown, dark badge (for most READMEs)', s.dark, ' data-badge="dark"')}
    ${snippetBox('Markdown, light badge', s.light, ' data-badge="light"')}
    ${snippetBox('HTML that follows GitHub light/dark mode', s.auto, ' data-badge="auto"')}
    <p class="muted">Every app page also has its own code under “Add a badge to your README”. Not listed yet? <a href="/list/">List your app</a>.</p>
  </section>
  <section class="app-section" aria-labelledby="badge-rules-title">
    <h2 id="badge-rules-title">A few notes</h2>
    <div class="prose">
      <p>Link the badge to your own app's page, so readers land on your listing. The images are served from remadebyai.com at <code>/assets/badge/listed-dark.svg</code> and <code>/assets/badge/listed-light.svg</code>; please don't change their colors or wording.</p>
      <p>The badge means your app is listed in the RemadeByAI directory. It isn't a review, a rating or an endorsement.</p>
    </div>
  </section>
</div>
<script>
// Swap the app in the snippets when another one is picked (/badge/#slug preselects it; older links use ?app=slug).
(function () {
  var pick = document.getElementById('badge-app'); if (!pick) return;
  var site = pick.dataset.site, first = ${JSON.stringify(first.slug)};
  var wanted = new URLSearchParams(location.search).get('app') || location.hash.slice(1);
  if (wanted && pick.querySelector('option[value="' + CSS.escape(wanted) + '"]')) pick.value = wanted;
  function update() {
    document.querySelectorAll('code[data-badge]').forEach(function (c) {
      c.textContent = c.textContent.split('/apps/' + (c.dataset.slug || first) + '/').join('/apps/' + pick.value + '/');
      c.dataset.slug = pick.value;
    });
    var link = document.getElementById('badge-listing');
    if (link) { link.href = '/apps/' + pick.value + '/'; link.textContent = 'View the ' + pick.options[pick.selectedIndex].text + ' listing'; }
  }
  pick.addEventListener('change', update); update();
})();
</script>
${foot}`;
}

// Search-friendly title for a category page: "AI-built graphics apps", "AI-built games", "AI-built developer tools".
function categoryTitle(c) {
  const lower = c.name.split(' ').map(w => w === w.toUpperCase() ? w : w.toLowerCase()).join(' ');
  return `AI-built ${c.name === 'Games' ? 'games' : /tools$/i.test(c.name) ? lower : `${lower} apps`}`;
}
// Unique search-result text for a category page: how many apps, a few names and what they replace.
function categoryDescription(c) {
  const sorted = [...c.apps].sort(byNewest);
  const names = sorted.slice(0, 3).map(a => a.name);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
  const games = c.name === 'Games';
  const n = c.apps.length;
  const lower = c.name.split(' ').map(w => w === w.toUpperCase() ? w : w.toLowerCase()).join(' '); // keeps TV, CAD, GIS
  const noun = games ? 'games' : /tools$/i.test(c.name) ? lower : `${lower} ${n === 1 ? 'app' : 'apps'}`;
  const base = `${n} ${noun} built with AI, listed on RemadeByAI${n > 1 ? `, including ${list}` : `: ${list}`}.`;
  // Add what they replace, as many as fit in a search result.
  const replaces = [...new Set(sorted.filter(a => /^(Alternative to|Inspired by)\s/i.test(a.alternative)).map(a => a.alternative.replace(/^(Alternative to|Inspired by)\s*/i, '').split(/,| and | or /)[0].trim()))];
  for (let k = Math.min(3, replaces.length); k > 0; k--) {
    const some = replaces.slice(0, k);
    const named = replaces.length > k ? `${some.join(', ')} and more` : some.length > 1 ? `${some.slice(0, -1).join(', ')} and ${some[k - 1]}` : some[0];
    const text = `${base} ${games ? 'Inspired by' : 'Alternatives to'} ${named}.`;
    if (text.length <= 155) return text;
  }
  return base;
}
const itemList = (name, apps) => ({
  '@context': 'https://schema.org', '@type': 'ItemList', name, numberOfItems: apps.length,
  itemListElement: apps.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE}/apps/${a.slug}/`, name: a.name })),
});
// Home page: who runs the site, and the site search (Google can use it for a search box).
function siteJsonLd() {
  return { '@context': 'https://schema.org', '@graph': [
    { ...PUBLISHER, '@context': undefined },
    { '@type': 'WebSite', '@id': `${SITE}/#site`, name: 'RemadeByAI', url: `${SITE}/`, publisher: { '@id': PUBLISHER['@id'] },
      description: 'A free directory of apps and games built with AI: familiar software rebuilt around how people actually work.' },
  ] };
}
// GitHub Pages serves 404.html for any missing address. Kept out of search results; links use the site root.
function notFoundPage(newest) {
  return `${head({ title: 'Page not found | RemadeByAI', description: 'That page is not on RemadeByAI. Search the directory or browse by category.', canonical: '', noindex: true })}
<div class="wrap list-page">
  <p class="section-label">✦ 404</p>
  <h1 class="page-title">Page not found</h1>
  <p class="page-intro">That address isn't on RemadeByAI. It may have moved. Try the search box above, see <a href="/apps/">all apps</a> or <a href="/categories/">browse by category</a>.</p>
  <h2 class="visually-hidden">Newest apps</h2>
  ${cardGrid(newest.slice(0, NEW_ON_HOME))}
</div>
${foot}`;
}

// Where Buttondown sends people after they sign up for the weekly email (Settings > Subscribing > Redirects).
// Kept out of search results.
function subscribedPage(confirmed, newest) {
  const title = confirmed ? "You're subscribed" : 'Check your inbox';
  const intro = confirmed
    ? 'Thanks for confirming. RemadeByAI Weekly arrives every Friday morning (8 AM Central) with that week\'s new apps, games and stories. Weeks with nothing new are skipped.'
    : 'We just sent you an email. Click the link in it to confirm your address, and RemadeByAI Weekly will start arriving on Fridays. Nothing there? Check your spam or promotions folder.';
  return `${head({ title: `${title} | RemadeByAI`, description: 'RemadeByAI Weekly: new apps and games built with AI, once a week.', canonical: '', noindex: true })}
<div class="wrap list-page">
  <p class="section-label">✦ RemadeByAI Weekly</p>
  <h1 class="page-title">${title}</h1>
  <p class="page-intro">${intro} Until then, here's what we listed most recently. See everything on <a href="/new/">New arrivals</a>.</p>
  <h2 class="visually-hidden">Newest apps</h2>
  ${cardGrid(newest.slice(0, 10))}
</div>
${foot}`;
}

function listPage({ canonical, title, description, label, heading, intro, apps, extra = '', after = '', jsonLd = [], noindex = false }) {
  return `${head({ title, description, canonical, jsonLd, noindex })}
<div class="wrap list-page">
  <p class="section-label">✦ ${esc(label)}</p>
  <h1 class="page-title">${heading}</h1>
  <p class="page-intro">${intro}</p>
  ${extra}
  ${cardGrid(apps, 2)}
  ${after}
</div>
${foot}`;
}

// ---------- landing pages for search ("alternatives to X" and "by platform") ----------
// Each topic gathers the listings whose "alternative" matches. A topic only gets a page when at least
// MIN_TOPIC_APPS real listings fit, so there are no thin pages; the build says which topics it skipped.
const MIN_TOPIC_APPS = 3;
const ALTERNATIVE_TOPICS = [
  { slug: 'adobe', name: 'Adobe apps', match: /\bAdobe\b|Photoshop|Lightroom|Illustrator|InDesign|Premiere|After Effects|Acrobat/,
    intro: 'Photoshop, Lightroom, Premiere Pro, Acrobat and the rest of Creative Cloud, rebuilt with AI. Most of these are free or open source, and none need an Adobe subscription.' },
  { slug: 'lightroom', name: 'Adobe Lightroom', match: /Lightroom/,
    intro: 'Photo organizing and raw editing without the Lightroom subscription. Some run on your own computer, others work with a self-hosted photo library.' },
  // PDF readers and editors (added 2026-12-16 traffic run: ChatGPT visitors browse these together).
  { slug: 'adobe-acrobat', name: 'Adobe Acrobat', match: /Acrobat/,
    intro: 'PDF readers and editors built with AI: read, highlight, sign, fill in forms, edit and convert PDFs without an Acrobat subscription. Most are free and open source.' },
  { slug: 'microsoft-office', name: 'Microsoft Office', match: /Microsoft (Outlook|Word|Excel|PowerPoint|Office|Lens)|Excel/,
    intro: 'Replacements for Word, Excel, PowerPoint and Outlook, built with AI. Open your documents, spreadsheets and email without a Microsoft 365 plan.' },
  { slug: 'google-apps', name: 'Google apps', match: /Google/,
    intro: 'Alternatives to Google Docs, Calendar, Contacts, Workspace, Lens and the Google TV home screen, for people who want to rely less on Google.' },
  // Team wikis: Flowplan and Tolaria are team pages and a shared knowledge base. No EmuKey app leads (owner, 2026-12-09).
  { slug: 'confluence', name: 'Confluence', match: /Confluence/, include: ['flowplan', 'tolaria'],
    intro: 'Team wikis and knowledge bases built with AI: spaces, page trees and shared docs for a family, a small team or a company, without a Confluence plan.' },
  { slug: 'obsidian-notion', name: 'Obsidian, Notion and Confluence', match: /Obsidian|Notion|Typora|Confluence/,
    intro: 'Notes, wikis and knowledge bases in the spirit of Obsidian, Notion, Confluence and Typora, for one person or a whole team. Most keep your notes as files you own.' },
  { slug: 'figma', name: 'Figma and Illustrator', match: /Figma|Illustrator|Excalidraw|Miro/,
    intro: 'Design, vector drawing and whiteboard tools built with AI, as alternatives to Figma, Illustrator, Excalidraw+ and Miro.' },
  { slug: 'wispr-flow', name: 'Wispr Flow, Otter.ai and Granola', match: /Wispr|MacWhisper|Otter|Granola/,
    intro: 'Dictation, transcription and meeting-notes apps. Several run speech recognition on your own computer, so your recordings stay private.' },
  { slug: 'sonarr-radarr', name: 'Sonarr, Radarr and Overseerr', match: /Sonarr|Radarr|Overseerr/,
    intro: 'One app in place of the separate *arr tools for your home media server: requests, TV, movies and downloads in a single place.' },
  { slug: 'bartender', name: 'Bartender and the macOS Dock', match: /Bartender|uBar|macOS Dock/,
    intro: 'Mac menu bar and Dock tools built with AI: hide menu bar clutter, or swap the Dock for a taskbar.' },
];
const PLATFORM_PAGES = {
  Windows: { slug: 'windows', heading: 'AI-built apps for Windows' },
  macOS: { slug: 'macos', heading: 'AI-built apps for Mac' },
  Linux: { slug: 'linux', heading: 'AI-built apps for Linux' },
  Web: { slug: 'web', heading: 'AI-built web apps', note: 'They run in your browser, so there is nothing to install.' },
  iOS: { slug: 'ios', heading: 'AI-built apps for iPhone and iPad' },
  Android: { slug: 'android', heading: 'AI-built apps for Android' },
};
function alternativeTopics(apps) {
  const topics = [];
  for (const t of ALTERNATIVE_TOPICS) {
    // Matches on "alternative", plus any slugs listed in "include"; the "lead" app (if any) is shown first.
    const list = apps.filter(a => t.match.test(a.alternative) || (t.include || []).includes(a.slug))
      .sort((a, b) => (b.slug === t.lead) - (a.slug === t.lead) || byName(a, b));
    if (list.length >= MIN_TOPIC_APPS) topics.push({ ...t, apps: list });
    else console.log(`Skipped "alternatives to ${t.name}": only ${list.length} listing(s), needs ${MIN_TOPIC_APPS}.`);
  }
  return topics;
}
function platformGroups(apps) {
  return PLATFORMS.map(p => ({ platform: p, ...PLATFORM_PAGES[p], apps: apps.filter(a => (a.platforms || []).includes(p)).sort(byName) }))
    .filter(g => g.apps.length >= MIN_TOPIC_APPS);
}
// "Page | RemadeByAI", dropping the site name when it would get cut off in search results (same rule as app pages).
const siteTitle = text => `${text} | RemadeByAI`.length <= 65 ? `${text} | RemadeByAI` : text;
// "A, B and C" from a list of names.
const andList = names => names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || '';
function topicPage(t) {
  const n = t.apps.length;
  const sample = andList([...t.apps].sort(byNewest).slice(0, 3).map(a => a.name));
  return listPage({
    canonical: `/alternatives/${t.slug}/`, title: siteTitle(`${n} AI-built alternatives to ${t.name}`),
    description: `${n} alternatives to ${t.name} built with AI, including ${sample}. ${t.intro}`,
    jsonLd: [itemList(`AI-built alternatives to ${t.name}`, t.apps), breadcrumbs([['Home', '/'], ['Alternatives', '/alternatives/'], [t.name, `/alternatives/${t.slug}/`]])],
    label: 'Alternatives', heading: `AI-built alternatives to ${esc(t.name)}`,
    intro: `${esc(t.intro)} ${n} apps. <a href="/alternatives/">More alternatives</a>`,
    apps: t.apps,
  });
}
// Platform pages list the apps first, then the games, each A to Z under its own heading.
function platformPage(g) {
  const n = g.apps.length;
  const apps = g.apps.filter(a => !isGame(a));
  const games = g.apps.filter(isGame);
  const counts = games.length ? `${plural(apps.length, 'app')} and ${plural(games.length, 'game')}` : plural(n, 'app');
  const where = g.platform === 'Web' ? 'for the web' : `for ${g.platform}`;
  const sample = andList([...apps].sort(byNewest).slice(0, 3).map(a => a.name));
  // The first PLATFORM_CARDS (newest) as cards, then every listing A to Z as a short row: keeps the page light.
  const block = (id, title, list, more) => {
    if (!list.length) return '';
    const top = [...list].sort(byNewest).slice(0, PLATFORM_CARDS);
    const rest = list.filter(a => !top.includes(a));
    return `
  <section class="app-section" aria-labelledby="${id}">
    <div class="block-head"><h2 id="${id}">${title} <small class="muted">${list.length}</small></h2>${more}</div>
    ${rest.length ? `<h3 class="sub-count">Newest ${top.length}</h3>` : ''}
    ${cardGrid(top)}
    ${rest.length ? `<h3 class="sub-count">The other ${rest.length}, A to Z</h3>\n    ${compactList(rest)}` : ''}
  </section>`;
  };
  const cats = categoriesOf(apps).sort((a, b) => b.apps.length - a.apps.length).slice(0, 12);
  return `${head({ title: `${g.heading} | RemadeByAI`, canonical: `/platforms/${g.slug}/`,
    description: `${counts} ${where} built with AI, including ${sample}. Alternatives to familiar software, listed on RemadeByAI.`,
    jsonLd: [itemList(g.heading, [...apps, ...games]), breadcrumbs([['Home', '/'], ['Platforms', '/platforms/'], [g.platform, `/platforms/${g.slug}/`]])] })}
<div class="wrap list-page">
  <p class="section-label">✦ Platform</p>
  <h1 class="page-title">${esc(g.heading)}</h1>
  <p class="page-intro">${counts} that run ${g.platform === 'Web' ? 'in a web browser' : `on ${esc(g.platform)}`}.${g.note ? ' ' + esc(g.note) : ''} See <a href="/platforms/">other platforms</a>.</p>
  ${block('platform-apps', 'Apps', apps, `<a href="/apps/?platform=${encodeURIComponent(g.platform)}">Filter these apps →</a>`)}
  ${block('platform-games', 'Games', games, `<a href="/games/?platform=${encodeURIComponent(g.platform)}">Filter these games →</a>`)}
  ${cats.length ? `<h2 class="sub-title">${esc(g.platform)} apps by category</h2>\n  ${categoryChips(cats)}` : ''}
</div>
${foot}`;
}
const PLATFORM_CARDS = 24;

// ---------- "Built with" pages: listings grouped by the AI tool that wrote the code ----------
function toolGroups(apps) {
  return Object.entries(TOOLS).map(([slug, t]) => ({ slug, ...t, apps: apps.filter(a => a.tools.includes(slug)) }))
    .filter(g => g.apps.length).sort((a, b) => b.apps.length - a.apps.length);
}
const hasToolPage = g => g.apps.length >= MIN_TOOL_APPS && Boolean(g.intro);
const toolChips = groups => `<ul class="category-list">\n${groups.map(g =>
  `  <li><a href="/built-with/${g.slug}/"><span>${esc(g.name)}</span><small>${g.apps.length}</small></a></li>`).join('\n')}\n</ul>`;
// Newest PLATFORM_CARDS as cards, the rest A to Z as short rows (same layout as the platform pages).
function newestThenAz(id, title, list, more = '') {
  if (!list.length) return '';
  const top = [...list].sort(byNewest).slice(0, PLATFORM_CARDS);
  const rest = list.filter(a => !top.includes(a));
  return `
  <section class="app-section" aria-labelledby="${id}">
    <div class="block-head"><h2 id="${id}">${title} <small class="muted">${list.length}</small></h2>${more}</div>
    ${rest.length ? `<h3 class="sub-count">Newest ${top.length}</h3>` : ''}
    ${cardGrid(top)}
    ${rest.length ? `<h3 class="sub-count">The other ${rest.length}, A to Z</h3>\n    ${compactList(rest)}` : ''}
  </section>`;
}
function toolPage(g, all, hubs) {
  const apps = g.apps.filter(a => !isGame(a));
  const games = g.apps.filter(isGame);
  const counts = games.length && apps.length ? `${plural(apps.length, 'app')} and ${plural(games.length, 'game')}` : plural(g.apps.length, games.length ? 'game' : 'app');
  const share = Math.round(100 * g.apps.length / all.length);
  const withOthers = g.apps.filter(a => a.tools.length > 1).length;
  const reviewed = g.apps.filter(a => a.review);
  const picks = g.apps.filter(isPick);
  const free = g.apps.filter(a => /^free/i.test(a.price || '')).length;
  const open = g.apps.filter(a => a.group === 'open').length;
  const topCats = categoriesOf(apps).sort((a, b) => b.apps.length - a.apps.length).slice(0, 3).map(c => c.name.toLowerCase());
  const sample = andList([...g.apps].sort(byNewest).slice(0, 3).map(a => a.name));
  const facts = [
    `${share}% of the ${all.length} listings on RemadeByAI`,
    `${plural(free, 'listing')} free to use, ${open} open source`,
    withOthers ? `${withOthers} also used another AI tool` : '',
    topCats.length ? `most common app categories: ${andList(topCats)}` : '',
    picks.length ? `${plural(picks.length, "editor's pick")}` : '',
  ].filter(Boolean);
  const others = hubs.filter(h => h.slug !== g.slug);
  const reviewedBlock = reviewed.length ? `
  <section class="app-section" aria-labelledby="tool-reviewed">
    <div class="block-head"><h2 id="tool-reviewed">We tested these <small class="muted">${reviewed.length}</small></h2><a href="/reviews/">All our reviews →</a></div>
    ${cardGrid([...reviewed].sort(byNewest), 3, { blurb: a => a.review.verdict })}
  </section>` : '';
  return `${head({ title: siteTitle(`${counts} built with ${g.name}`), canonical: `/built-with/${g.slug}/`,
    description: clip(`${counts} built with ${g.long}, including ${sample}. Each listing checked against our rules, with how AI was used and links to download or play.`),
    jsonLd: [itemList(`Apps and games built with ${g.name}`, [...g.apps].sort(byName)), breadcrumbs([['Home', '/'], ['Built with', '/built-with/'], [g.name, `/built-with/${g.slug}/`]])] })}
<div class="wrap list-page">
  <p class="section-label">✦ Built with</p>
  <h1 class="page-title">Apps and games built with ${esc(g.name)}</h1>
  <p class="page-intro">${esc(g.intro)} ${counts}. Each listing says how we know: the maker's own words, the commit history, or both.</p>
  <ul class="tool-facts">${facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
  <p class="maker-cta">Built something with ${esc(g.name)}? <a href="/list/">List it free →</a></p>
  ${reviewedBlock}
  ${newestThenAz('tool-apps', 'Apps', apps, apps.length > 6 ? '<a href="/apps/">All apps →</a>' : '')}
  ${newestThenAz('tool-games', 'Games', games, games.length > 6 ? '<a href="/games/">All games →</a>' : '')}
  ${others.length ? `<h2 class="sub-title">Built with other AI tools</h2>\n  ${toolChips(others)}` : ''}
</div>
${foot}`;
}
function toolIndexPage(groups, hubs, all) {
  const small = groups.filter(g => !hubs.includes(g));
  const unnamed = all.filter(a => a.builtWithAI && !a.tools.length).length;
  const multi = all.filter(a => a.tools.length > 1).length;
  const smallList = small.length ? `<h2 class="sub-title">Other tools in the directory</h2>
  <p class="sub-count">Too few listings for a page of their own yet.</p>
  <ul class="compact-list tool-others">\n${small.map(g => `  <li><span>${esc(g.long.charAt(0).toUpperCase() + g.long.slice(1))}</span><span>${[...g.apps].sort(byName).map(a => `<a href="/apps/${a.slug}/">${esc(a.name)}</a>`).join(', ')}</span></li>`).join('\n')}\n</ul>` : '';
  return `${head({ title: 'AI-built apps and games by AI tool | RemadeByAI', canonical: '/built-with/',
    description: clip(`Apps and games built with ${andList(hubs.map(h => h.name))}: browse ${all.length} AI-built listings by the AI tool that wrote the code.`),
    jsonLd: [breadcrumbs([['Home', '/'], ['Built with', '/built-with/']])] })}
<div class="wrap list-page">
  <p class="section-label">✦ Built with</p>
  <h1 class="page-title">Browse by AI tool</h1>
  <p class="page-intro">Which AI wrote the code? We note it on every listing from what the maker says and, where the code is public, the commit history. ${multi} listings used more than one tool, so they appear on more than one page. ${unnamed ? `For ${plural(unnamed, 'listing')} the maker says AI wrote the code but doesn't name the tool.` : ''} See also <a href="/categories/">categories</a> and <a href="/platforms/">platforms</a>.</p>
  ${toolChips(hubs)}
  ${smallList}
</div>
${foot}`;
}
// Short rows (name, what it replaces, section) for long lists.
const compactList = apps => `<ul class="compact-list">\n${[...apps].sort(byName).map(a => {
  const label = sectionLink(a);
  return `  <li><a href="/apps/${a.slug}/">${esc(a.name)}</a><span>${esc(a.alternative)}</span><a class="card-category" href="${label.href}">${esc(label.text)}</a></li>`;
}).join('\n')}\n</ul>`;
// Chip lists for the hubs, the categories page and the home page.
const topicChips = topics => `<ul class="category-list">\n${topics.map(t =>
  `  <li><a href="/alternatives/${t.slug}/"><span>${esc(t.name)}</span><small>${t.apps.length}</small></a></li>`).join('\n')}\n</ul>`;
const platformChips = groups => `<ul class="category-list">\n${groups.map(g =>
  `  <li><a href="/platforms/${g.slug}/"><span>${esc(g.platform)}</span><small>${g.apps.length}</small></a></li>`).join('\n')}\n</ul>`;
function hubPage({ canonical, title, description, label, heading, intro, chips }) {
  return `${head({ title, description, canonical })}
<div class="wrap list-page">
  <p class="section-label">✦ ${esc(label)}</p>
  <h1 class="page-title">${heading}</h1>
  <p class="page-intro">${intro}</p>
  ${chips}
</div>
${foot}`;
}

// ---------- RSS feed of the newest listings ----------
const FEED_ITEMS = 50;
const xmlEsc = value => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function rssFeed(newest, articles = []) {
  // Only the day is known; entries listed the same day get minutes apart in file order so readers keep the order.
  const perDay = {};
  const apps = newest.slice(0, FEED_ITEMS).map(a => {
    perDay[a.added] = (perDay[a.added] || 0) + 1;
    const when = new Date(Date.parse(a.added + 'T12:00:00Z') - (perDay[a.added] - 1) * 60000);
    const facts = [a.platforms && a.platforms.join(', '), a.price, a.license].filter(Boolean);
    return { when, xml: `  <item>
    <title>${xmlEsc(`${a.name}: ${a.alternative}`)}</title>
    <link>${SITE}/apps/${a.slug}/</link>
    <guid isPermaLink="true">${SITE}/apps/${a.slug}/</guid>
    <pubDate>${when.toUTCString()}</pubDate>
    <category>${xmlEsc(a.category)}</category>${a.genreList.map(g => `\n    <category>${xmlEsc(g.name)}</category>`).join('')}
    <description>${xmlEsc(a.description + (facts.length ? ` (${facts.join(' · ')})` : ''))}</description>
  </item>` };
  });
  // News articles go in the same feed, so one subscription gets both.
  const news = articles.map(a => ({ when: new Date(a.published), xml: `  <item>
    <title>${xmlEsc(a.title)}</title>
    <link>${SITE}/news/${a.slug}/</link>
    <guid isPermaLink="true">${SITE}/news/${a.slug}/</guid>
    <pubDate>${new Date(a.published).toUTCString()}</pubDate>
    <dc:creator>${xmlEsc(a.author.name)}</dc:creator>
    <category>News</category>${a.section ? `\n    <category>${xmlEsc(a.section)}</category>` : ''}
    <description>${xmlEsc(a.description)}</description>
  </item>` }));
  const items = [...news, ...apps].sort((x, y) => y.when - x.when);
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:dc="http://purl.org/dc/elements/1.1/">
<channel>
  <title>RemadeByAI: new apps and news</title>
  <link>${SITE}/new/</link>
  <atom:link href="${SITE}/feed.xml" rel="self" type="application/rss+xml"/>
  <description>The newest AI-built apps and games listed on RemadeByAI, plus our news and weekly roundups.</description>
  <language>en-us</language>
  <lastBuildDate>${items.length ? items[0].when.toUTCString() : new Date().toUTCString()}</lastBuildDate>
  <image><url>${SITE}/assets/icon-512.png</url><title>RemadeByAI: new apps and news</title><link>${SITE}/new/</link></image>
${items.map(i => i.xml).join('\n')}
</channel>
</rss>
`;
}

// ---------- News (/news/): dated articles with bylines, for readers and for Google News ----------
// Each article is a Markdown file in articles/ (the file name is its address: articles/x.md -> /news/x/).
// It starts with a block of "key: value" lines between --- lines:
//   title, description (the dek and search text), published (ISO time with offset, e.g. 2026-11-29T18:00:00-06:00),
//   updated (optional, same format), author (a key of AUTHORS, default "editor"), section (e.g. Analysis),
//   image + imageAlt (lead picture, ideally 1200 px wide or more), heroImage: true (show it at the top),
//   tags (comma separated), disclosure (optional line shown above the article),
//   titleLinks (optional: words in the title that link to a page, e.g. phone=/apps/abueloos/, newspaper=/apps/we-regret-the-eel/),
//   introLinks (optional: the same for the apps named in the description, which is the line under the title),
//   canonical (optional: another address that is the original; leave it out when remadebyai.com is the original).
// The body supports ## and ### headings, paragraphs, "- " lists, "> " quotes, images on their own line
// ![alt](/assets/news/x/pic.png), [links](/apps/x/), **bold**, *italic* and `code`.
// A list line that starts with "- ★ " gets a large star and an "In the headline" tag.
// Pictures live in assets/news/<article>/. Each ## heading starts a panel; panels sit side by side on wide screens.
const NEWS_DIR = 'articles';
const NEWS_TZ = 'America/Chicago';
const AUTHORS = {
  editor: { name: 'Dennis Baker', role: 'Editor', slug: 'dennis-baker', type: 'Person',
    bio: 'Dennis Baker edits RemadeByAI. The job covers the directory, where every listing is checked against our rules, plus the news and weekly roundups. Dennis also runs EmuKey LLC, which owns the site.' },
};
const PUBLISHER = {
  '@type': 'NewsMediaOrganization', '@id': `${SITE}/#publisher`, name: 'RemadeByAI', url: `${SITE}/`,
  logo: { '@type': 'ImageObject', url: `${SITE}/assets/icon-512.png`, width: 512, height: 512 },
  email: 'info@remadebyai.com', parentOrganization: { '@type': 'Organization', name: 'EmuKey LLC', url: 'https://emukey.com/' },
  publishingPrinciples: `${SITE}/editorial/`, correctionsPolicy: `${SITE}/editorial/#corrections`,
  ethicsPolicy: `${SITE}/editorial/#independence`, ownershipFundingInfo: `${SITE}/editorial/#ownership`,
};
const authorUrl = a => `/news/authors/${a.slug}/`;

function inlineMd(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, u) => `<a href="${u}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*\w])\*([^*\s][^*]*)\*(?!\w)/g, '$1<em>$2</em>');
}
const stripMd = text => String(text).replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/[*`#>]/g, '');
// Turns the body into { intro, parts: [{ title, id, html }], words }.
function renderMd(md) {
  const blocks = md.replace(/\r\n/g, '\n').split(/\n\s*\n/).map(b => b.trim()).filter(Boolean);
  const intro = [];
  const parts = [];
  let current = intro;
  for (const b of blocks) {
    let m;
    if ((m = /^##\s+(.+)$/.exec(b)) && !b.includes('\n')) {
      const part = { title: m[1], id: slugify(m[1]), html: [] };
      parts.push(part); current = part.html; continue;
    }
    if ((m = /^###\s+(.+)$/.exec(b)) && !b.includes('\n')) { current.push(`<h3>${inlineMd(m[1])}</h3>`); continue; }
    if ((m = /^!\[([^\]]*)\]\(([^)\s]+)\)$/.exec(b))) {
      const size = imageSize(m[2]);
      current.push(`<figure class="article-figure"><a href="${esc(m[2])}"><img src="${esc(m[2])}" alt="${esc(m[1])}"${size ? ` width="${size.w}" height="${size.h}"` : ''} loading="lazy" decoding="async"></a></figure>`);
      continue;
    }
    if (/^---+$/.test(b)) { current.push('<hr>'); continue; }
    if (b.split('\n').length >= 3 && b.split('\n').every(l => /^\|.*\|$/.test(l.trim())) && /^\|[\s:|-]+\|$/.test(b.split('\n')[1].trim())) {
      const cells = l => l.trim().slice(1, -1).split('|').map(c => inlineMd(c.trim()));
      const [h, , ...rows] = b.split('\n');
      current.push(`<div class="article-table"><table><thead><tr>${cells(h).map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${cells(r).map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (b.split('\n').every(l => /^[-*]\s+/.test(l))) {
      current.push(`<ul>${b.split('\n').map(l => l.replace(/^[-*]\s+/, '')).map(l => l.startsWith('★ ') ? `<li class="in-headline">${inlineMd(l.slice(2))} <span class="headline-tag">In the headline</span></li>` : `<li>${inlineMd(l)}</li>`).join('')}</ul>`); continue;
    }
    if (b.split('\n').every(l => /^>\s?/.test(l))) {
      current.push(`<blockquote><p>${inlineMd(b.split('\n').map(l => l.replace(/^>\s?/, '')).join(' '))}</p></blockquote>`); continue;
    }
    current.push(`<p>${inlineMd(b.split('\n').join(' '))}</p>`);
  }
  const words = stripMd(md).split(/\s+/).filter(Boolean).length;
  return { intro: intro.join('\n'), parts: parts.map(p => ({ ...p, html: p.html.join('\n') })), words };
}
function loadArticles() {
  const dir = path.join(ROOT, NEWS_DIR);
  if (!fs.existsSync(dir)) return [];
  const problems = [];
  const list = fs.readdirSync(dir).filter(f => f.endsWith('.md')).map(file => {
    const raw = fs.readFileSync(path.join(dir, file), 'utf8').replace(/\r\n/g, '\n');
    const m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw);
    const where = `${NEWS_DIR}/${file}`;
    if (!m) { problems.push(`${where}: needs a --- block at the top.`); return null; }
    const meta = {};
    for (const line of m[1].split('\n')) {
      const kv = /^(\w+):\s*(.*)$/.exec(line);
      if (kv) meta[kv[1]] = kv[2].trim().replace(/^"(.*)"$/, '$1');
    }
    for (const field of ['title', 'description', 'published', 'image', 'imageAlt']) if (!meta[field]) problems.push(`${where}: "${field}" is missing.`);
    for (const field of ['published', 'updated']) {
      if (meta[field] && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?[+-]\d{2}:\d{2}$/.test(meta[field])) problems.push(`${where}: "${field}" must look like 2026-11-29T18:00:00-06:00.`);
    }
    const author = AUTHORS[meta.author || 'editor'];
    if (!author) problems.push(`${where}: author "${meta.author}" is not in AUTHORS in build.js.`);
    if (meta.image && !/^https?:/.test(meta.image) && !fs.existsSync(path.join(ROOT, meta.image.replace(/^\//, '')))) problems.push(`${where}: image ${meta.image} does not exist.`);
    const body = renderMd(m[2]);
    return { ...meta, slug: file.replace(/\.md$/, ''), author, tags: (meta.tags || '').split(',').map(t => t.trim()).filter(Boolean),
      heroImage: meta.heroImage === 'true', body, minutes: Math.max(1, Math.round(body.words / 230)) };
  }).filter(Boolean);
  if (problems.length) { console.error('articles have problems, nothing was built:\n  - ' + problems.join('\n  - ')); process.exit(1); }
  return list.sort((a, b) => Date.parse(b.published) - Date.parse(a.published));
}
// "November 29, 2026, 6:00 PM CST" in the editor's time zone (Central).
const newsDate = iso => new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric', timeZone: NEWS_TZ });
const newsTime = iso => new Date(iso).toLocaleString('en-US', { year: 'numeric', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: NEWS_TZ, timeZoneName: 'short' });
// The title and the line under it for the article's own page, with the words named in titleLinks and introLinks turned into links.
const linkWords = (a, text, field) => (a[field] || '').split(',').map(x => x.trim()).filter(Boolean).reduce((html, pair) => {
  const [word, url] = pair.split('=').map(x => x.trim());
  if (!html.includes(esc(word))) { console.error(`${NEWS_DIR}/${a.slug}.md: ${field} word "${word}" is not in the text.`); process.exit(1); }
  return html.replace(esc(word), `<a href="${esc(url)}">${esc(word)}</a>`);
}, esc(text));
const articleUrl = a => `/news/${a.slug}/`;
const absUrl = u => /^https?:/.test(u) ? u : SITE + u;
function byline(a, { link = true } = {}) {
  const name = link ? `<a href="${authorUrl(a.author)}" rel="author">${esc(a.author.name)}</a>` : esc(a.author.name);
  const updated = a.updated && a.updated !== a.published ? ` · Updated <time datetime="${a.updated}">${esc(newsTime(a.updated))}</time>` : '';
  return `<p class="byline"><span>By ${name}${a.author.role ? `, ${esc(a.author.role)}` : ''}</span><span><time datetime="${a.published}">${esc(newsTime(a.published))}</time>${updated}</span><span>${a.minutes} min read</span></p>`;
}
function newsCard(a, lead = false) {
  const size = imageSize(a.image);
  return `<article class="news-card${lead ? ' lead' : ''}">
    <a class="news-card-img" href="${articleUrl(a)}" tabindex="-1" aria-hidden="true"><img src="${esc(a.image)}" alt=""${size ? ` width="${size.w}" height="${size.h}"` : ''} loading="lazy" decoding="async"></a>
    <div class="news-card-body">
      <p class="news-kicker">${esc(a.section || 'News')} · <time datetime="${a.published}">${esc(newsDate(a.published))}</time></p>
      <h2><a href="${articleUrl(a)}">${esc(a.title)}</a></h2>
      <p class="news-dek">${esc(a.description)}</p>
      <p class="news-by">By ${esc(a.author.name)} · ${a.minutes} min read</p>
    </div>
  </article>`;
}
function articleJsonLd(a) {
  const page = SITE + articleUrl(a);
  const author = { '@type': a.author.type || 'Person', name: a.author.name, url: SITE + authorUrl(a.author), ...(a.author.role ? { jobTitle: a.author.role } : {}) };
  return { '@context': 'https://schema.org', '@graph': [
    { '@type': 'NewsArticle', '@id': `${page}#article`, headline: a.title.length > 110 ? clip(a.title, 110) : a.title, description: a.description,
      image: [absUrl(a.image)], datePublished: a.published, dateModified: a.updated || a.published, author: [author],
      publisher: { '@id': PUBLISHER['@id'] }, mainEntityOfPage: { '@type': 'WebPage', '@id': page }, url: page,
      ...(a.section ? { articleSection: a.section } : {}), ...(a.tags.length ? { keywords: a.tags.join(', ') } : {}),
      wordCount: a.body.words, inLanguage: 'en-US', isAccessibleForFree: true },
    PUBLISHER,
  ] };
}
function articlePage(a, all) {
  const size = imageSize(a.image);
  const more = all.filter(x => x !== a).slice(0, 3);
  const toc = a.body.parts.length > 2 ? `<nav class="article-toc" aria-label="In this article"><p class="news-kicker">In this article</p><ul>${a.body.parts.map(p => `<li><a href="#${p.id}">${inlineMd(p.title)}</a></li>`).join('')}</ul></nav>` : '';
  const img = { src: a.image, ...(size || {}), alt: a.imageAlt };
  return `${head({ title: siteTitle(a.title), description: a.description, canonical: a.canonical ? '' : articleUrl(a), ogType: 'article', image: img,
    scripts: (a.canonical ? `\n  <link rel="canonical" href="${esc(a.canonical)}">` : '') +
      `\n  <meta property="article:published_time" content="${a.published}">\n  <meta property="article:modified_time" content="${a.updated || a.published}">` +
      `\n  <meta property="article:author" content="${SITE}${authorUrl(a.author)}">${a.section ? `\n  <meta property="article:section" content="${esc(a.section)}">` : ''}` +
      a.tags.map(t => `\n  <meta property="article:tag" content="${esc(t)}">`).join('') + `\n  <meta name="author" content="${esc(a.author.name)}">`,
    jsonLd: [articleJsonLd(a), breadcrumbs([['Home', '/'], ['News', '/news/'], [a.title, articleUrl(a)]])] })}
<article class="wrap article-page" aria-labelledby="article-title">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/news/">News</a> / <span>${esc(a.section || 'Article')}</span></nav>
  <header class="article-head${a.heroImage ? ' with-image' : ''}">
    <div class="article-head-text">
      <p class="section-label">✦ ${esc(a.section || 'News')}</p>
      <h1 class="article-title" id="article-title">${linkWords(a, a.title, 'titleLinks')}</h1>
      <p class="article-dek">${linkWords(a, a.description, 'introLinks')}</p>
      ${byline(a)}
      ${a.disclosure ? `<p class="article-disclosure"><strong>Disclosure:</strong> ${inlineMd(a.disclosure)}</p>` : ''}
    </div>
    ${a.heroImage ? `<figure class="article-hero-img"><img src="${esc(a.image)}" alt="${esc(a.imageAlt)}"${size ? ` width="${size.w}" height="${size.h}"` : ''} fetchpriority="high" decoding="async"></figure>` : ''}
  </header>
  <div class="article-intro-row">
    <div class="article-intro prose">${a.body.intro}</div>
    ${toc}
  </div>
  <div class="article-body">
${a.body.parts.map(p => `    <section class="article-part" id="${p.id}" aria-labelledby="${p.id}-title"><h2 id="${p.id}-title">${inlineMd(p.title)}</h2><div class="prose">${p.html}</div></section>`).join('\n')}
  </div>
  <footer class="article-foot">
    <div class="author-box"><p class="news-kicker">About the author</p><h2><a href="${authorUrl(a.author)}">${esc(a.author.name)}</a></h2><p>${esc(a.author.bio)}</p></div>
    <div class="author-box"><p class="news-kicker">Corrections</p><h2>Spotted a mistake?</h2><p>Write to <a href="mailto:info@remadebyai.com">info@remadebyai.com</a> and we'll fix it and say so on the page. Read our <a href="/editorial/">editorial policy</a>.</p></div>
    <div class="author-box"><p class="news-kicker">Follow</p><h2>Get new stories</h2><p>${NEWSLETTER.user ? 'Sign up for the weekly email below, or follow' : 'New articles and new listings arrive in'} the <a href="/feed.xml">RSS feed</a>. All stories are on the <a href="/news/">News page</a>.</p></div>
  </footer>
  ${more.length ? `<section class="app-section" aria-labelledby="more-news-title"><h2 id="more-news-title">More from RemadeByAI News</h2><div class="news-grid">${more.map(x => newsCard(x, more.length === 1)).join('\n')}</div></section>` : ''}
</article>
${foot}`;
}
function newsIndexPage(articles) {
  return `${head({ title: 'News: apps and games built with AI | RemadeByAI', canonical: '/news/',
    description: 'News, analysis and weekly roundups about apps and games built with AI, from the editors of the RemadeByAI directory.',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'CollectionPage', name: 'RemadeByAI News', url: `${SITE}/news/`, publisher: PUBLISHER,
      mainEntity: { '@type': 'ItemList', itemListElement: articles.map((a, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE + articleUrl(a), name: a.title })) } },
      breadcrumbs([['Home', '/'], ['News', '/news/']])] })}
<div class="wrap list-page news-page">
  <p class="section-label">✦ News</p>
  <div class="news-top"><h1 class="page-title">RemadeByAI News</h1><p class="page-intro">Analysis, data and weekly roundups about the software people are building with AI, from the team that checks every listing in the directory. Read how we work in our <a href="/editorial/">editorial policy</a>, or follow along with the <a href="/feed.xml">RSS feed</a>.</p></div>
  ${subscribeInline('Get every story and new listing in one email each Friday.')}
  <div class="news-grid">
${articles.map((a, i) => newsCard(a, i === 0)).join('\n')}
  </div>
</div>
${foot}`;
}
function authorPage(author, articles) {
  const mine = articles.filter(a => a.author === author);
  const url = authorUrl(author);
  return `${head({ title: siteTitle(`${author.name}, ${author.role}`), canonical: url, description: author.bio, ogType: 'profile',
    jsonLd: [{ '@context': 'https://schema.org', '@type': 'ProfilePage', url: SITE + url,
      mainEntity: { '@type': author.type || 'Person', name: author.name, ...(author.role ? { jobTitle: author.role } : {}), description: author.bio, url: SITE + url,
        worksFor: { '@id': PUBLISHER['@id'] }, email: 'info@remadebyai.com' } }, PUBLISHER,
      breadcrumbs([['Home', '/'], ['News', '/news/'], [author.name, url]])] })}
<div class="wrap list-page news-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/news/">News</a> / <span>${esc(author.name)}</span></nav>
  <p class="section-label">✦ Author</p>
  <div class="news-top"><h1 class="page-title">${esc(author.name)}</h1><p class="page-intro"><strong>${esc(author.role)}, RemadeByAI.</strong> ${esc(author.bio)} Contact: <a href="mailto:info@remadebyai.com">info@remadebyai.com</a>.</p></div>
  <h2 class="sub-title">Articles</h2>
  <div class="news-grid">
${mine.map(a => newsCard(a)).join('\n')}
  </div>
</div>
${foot}`;
}
// Google News sitemap: only articles from the last two days (Google's rule), newest first.
function newsSitemap(articles, now = Date.now()) {
  const recent = articles.filter(a => !a.canonical && now - Date.parse(a.published) <= 2 * 86400000 && Date.parse(a.published) <= now + 86400000);
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${recent.map(a => `  <url>
    <loc>${SITE}${articleUrl(a)}</loc>
    <news:news>
      <news:publication><news:name>RemadeByAI</news:name><news:language>en</news:language></news:publication>
      <news:publication_date>${a.published}</news:publication_date>
      <news:title>${xmlEsc(a.title)}</news:title>
    </news:news>
  </url>`).join('\n')}
</urlset>
`;
}
// Home page block: the newest stories.
function homeNews(articles) {
  return articles.length ? `<div class="news-grid home-news-grid">\n${articles.slice(0, 3).map(a => newsCard(a)).join('\n')}\n</div>` : '';
}

// ---------- home page (only the marked regions change) ----------
function replaceRegion(html, name, content) {
  const re = new RegExp(`(<!-- build:${name} -->)[\\s\\S]*?(<!-- /build:${name} -->)`);
  if (!re.test(html)) { console.error(`index.html is missing the <!-- build:${name} --> markers.`); process.exit(1); }
  return html.replace(re, (_, open, close) => `${open}\n${content}\n${close}`);
}
// Every entry with "featured": true gets its own card, side by side (stacked on phones).
// Without JavaScript they show in projects.json order; a tiny inline script shuffles the
// order on each page load so a different one leads now and then.
function featured(apps) {
  if (!apps.length) return '';
  const articles = apps.map(app => {
    let art = '';
    if (app.featureArt) {
      const file = path.join(ROOT, 'partials', `art-${app.featureArt}.html`);
      if (fs.existsSync(file)) art = fs.readFileSync(file, 'utf8').trim();
    } else if (app.featureImage) {
      // A real screenshot instead of an illustration (the thumbnail when tools/make-thumbs.py made one).
      const src = thumbOf(app.featureImage) || app.featureImage;
      const size = imageSize(src);
      art = `<figure class="inbox-art shot-art"><img src="${esc(src)}" alt=""${size ? ` width="${size.w}" height="${size.h}"` : ''} decoding="async"></figure>`;
    }
    return `<article class="feature" data-feature aria-labelledby="featured-${app.slug}">
        <div class="feature-copy">
          ${art ? `<a class="feature-art" href="/apps/${app.slug}/" aria-label="${esc(app.name)} details"><span class="art-label">Details →</span>${art}</a>` : ''}
          <div class="feature-head">${tile(app)}<h2 id="featured-${app.slug}">${esc(app.name)}</h2></div>
          <p class="lede">${esc(app.tagline || app.alternative)}</p>
          <p class="feature-text">${esc(app.featureText || app.description)}</p>
          <div class="feature-actions"><a class="button" href="${esc(app.url)}" data-track="featured" data-app="${app.slug}">Visit Site</a>${art ? '' : `<a class="button" href="/apps/${app.slug}/">Details</a>`}</div>
        </div>
      </article>`;
  }).join('\n      ');
  const shuffle = apps.length > 1
    ? `\n    <script>(function(){var g=document.querySelector('#featured .feature-grid'),f=[].slice.call(g.children);for(var i=f.length-1;i>0;i--){var j=Math.floor(Math.random()*(i+1)),t=f[i];f[i]=f[j];f[j]=t;}f.forEach(function(a,i){if(i<2)g.appendChild(a);else g.removeChild(a);});})();</script>`
    : '';
  // Shows 2 of the featured apps at a time, picked at random on each visit (user, 2026-12-06).
  const label = apps.length > 1 ? 'Featured projects' : 'Featured project';
  const why = 'Chosen by our editors. Never paid for.';
  return `<section class="wrap" id="featured" aria-label="${label}">
    <p class="section-label">✦ ${label} <span class="feature-why">${why}</span></p>
    <div class="feature-grid${apps.length > 1 ? ' pair' : ''}">
      ${articles}
    </div>${shuffle}
  </section>`;
}
// sections: the categories (All apps) or genres (Games) for the first drop-down; key is the card's data-* name.
function filterOptions(sections, apps, { key = 'category', label = 'Category', any = 'All categories' } = {}) {
  const platforms = PLATFORMS.filter(p => apps.some(a => (a.platforms || []).includes(p)));
  const cat = `<label class="select"><span class="visually-hidden">${label}</span><select data-filter="${key}"><option value="">${any}</option>${sections.map(c => `<option value="${c.slug}">${esc(c.name)}</option>`).join('')}</select></label>`;
  const plat = platforms.length ? `<label class="select"><span class="visually-hidden">Platform</span><select data-filter="platform"><option value="">Any platform</option>${platforms.map(p => `<option>${p}</option>`).join('')}</select></label>` : '';
  const used = (tagger, order) => order.filter(v => apps.some(a => tagger(a).includes(v)));
  const select = (name, label, any, values) => values.length
    ? `<label class="select"><span class="visually-hidden">${label}</span><select data-filter="${name}"><option value="">${any}</option>${values.map(v => `<option>${esc(v)}</option>`).join('')}</select></label>`
    : '';
  const price = select('price', 'Price', 'Any price', used(priceTags, PRICES));
  const licence = select('licence', 'License', 'Any license', used(licenceTags, [...LICENCES, CLOSED]));
  const ai = select('ai', 'AI level', 'Any AI level', used(aiTags, AI_LEVELS));
  return cat + plat + ai + price + licence;
}

// A searchable, filterable A to Z list (directory.js): All apps at /apps/ and the games list on /games/.
// noun: "app" or "game" for the counter. also: the other list, offered when a search is typed
// (the header search box sends every search to /apps/, and games live on /games/).
function directoryPage({ canonical, title, description, label, heading, intro, items, groups, filters, noun, also, before = '', jsonLd = [] }) {
  const az = [...items].sort(byName);
  return `${head({ title, description, canonical, jsonLd, scripts: `\n  <script src="/directory.js?v=${ASSET_VERSION.js}" defer></script>` })}
<section class="wrap directory list-page" id="directory" aria-labelledby="directory-title">
  <p class="section-label">✦ ${esc(label)}</p>
  <div class="directory-top">
    <div><h1 class="page-title" id="directory-title">${heading}</h1><p>${intro}</p></div>
    <label class="search" hidden><span class="visually-hidden">Search ${noun}s</span><input type="search" placeholder="Filter this list"></label>
  </div>
  ${before}
  <div class="filters" hidden>
    <div class="filter-group" role="group" aria-label="Filter ${noun}s">
      ${groups.map(([value, text], i) => `<button type="button" data-group="${value}" aria-pressed="${i ? 'false' : 'true'}">${text}</button>`).join('\n      ')}
      ${filters}
    </div>
    <span class="count" role="status" data-noun="${noun}">${items.length} ${noun}s</span>
  </div>
  <p class="also" hidden><a href="${also.href}" data-also="${also.href}">${esc(also.text)}</a></p>
  <div class="cards" id="all-apps">
${az.map(a => card(a, 2, { withData: true })).join('\n')}
  </div>
  <div class="empty" hidden><strong>No matching ${noun}s</strong><p>Try a different search or reset the filters.</p><button class="button" type="button" id="reset">Reset filters</button></div>
</section>
${foot}`;
}
// All apps (/apps/): every app (not games), A to Z with search and filters. Kept off the home page.
function allAppsPage(apps, categories) {
  return directoryPage({
    canonical: '/apps/', title: siteTitle(`${apps.length} AI-built apps: alternatives to familiar software`), label: 'All apps', heading: 'All apps', noun: 'app',
    description: `All ${apps.length} AI-built apps on RemadeByAI, A to Z, with search and filters: free and open-source alternatives to Photoshop, Office, Notion and more.`,
    jsonLd: [itemList('AI-built apps', [...apps].sort(byName)), breadcrumbs([['Home', '/'], ['All apps', '/apps/']])],
    intro: `Every app in the directory, A to Z. <a href="/categories/">Browse by category</a> or see what's <a href="/new/">new</a>. Games have <a href="/games/">their own section</a>.`,
    items: apps, groups: [['all', 'All apps'], ['open', 'Open source']],
    filters: filterOptions(categories, apps), also: { href: '/games/', text: 'Looking for a game? Search the games' },
  });
}

// ---------- games (/games/ and /games/<genre>/) ----------
function genresOf(games) {
  return GENRES.map(g => ({ ...g, apps: games.filter(a => a.genreList.includes(g)).sort(byName) })).filter(g => g.apps.length);
}
const plural = (k, word) => `${k} ${word}${k === 1 ? '' : 's'}`;
const genreChips = genres => `<ul class="category-list genre-list">\n${genres.map(g =>
  `  <li><a href="/games/${g.slug}/"><span>${esc(g.name)}</span><small>${g.apps.length}</small></a></li>`).join('\n')}\n</ul>`;
function gamesPage(games, genres) {
  const n = games.length;
  return directoryPage({
    canonical: '/games/', title: siteTitle(`${n} AI-built games to play`), label: 'Games', heading: 'Games', noun: 'game',
    description: `${n} original games built with AI, in ${genres.length} genres from ${andList(genres.slice(0, 4).map(g => g.name))} to ${genres[genres.length - 1].name}. Most are free and play in your browser.`,
    intro: `${n} original games made with AI, most of them free and playable in your browser. Pick a genre, or search and filter the whole list. Tools for gamers are under <a href="/categories/gaming-tools/">Gaming tools</a>.`,
    before: `<h2 class="sub-title">Genres</h2>\n  ${genreChips(genres)}\n  <h2 class="sub-title">All games, A to Z</h2>`,
    items: games, groups: [['all', 'All games'], ['open', 'Open source']],
    filters: filterOptions(genres, games, { key: 'genre', label: 'Genre', any: 'All genres' }),
    also: { href: '/apps/', text: 'Looking for an app? Search the apps' },
    jsonLd: [itemList('AI-built games', [...games].sort(byName)), breadcrumbs([['Home', '/'], ['Games', '/games/']])],
  });
}
function genrePage(g, genres) {
  const n = g.apps.length;
  const sample = andList([...g.apps].sort(byNewest).slice(0, 3).map(a => a.name));
  const others = genres.filter(x => x !== g);
  return `${head({ title: siteTitle(`AI-built ${g.noun}`), canonical: `/games/${g.slug}/`,
    description: `${plural(n, g.noun === 'RPGs' ? 'RPG' : 'game')} built with AI${n > 1 ? `, including ${sample}` : `: ${sample}`}. ${g.intro}`,
    jsonLd: [itemList(`AI-built ${g.noun}`, g.apps), breadcrumbs([['Home', '/'], ['Games', '/games/'], [g.name, `/games/${g.slug}/`]])] })}
<div class="wrap list-page">
  <nav class="crumbs" aria-label="Breadcrumb"><a href="/">Home</a> / <a href="/games/">Games</a> / <span>${esc(g.name)}</span></nav>
  <p class="section-label">✦ Game genre</p>
  <h1 class="page-title">${esc(g.name)}</h1>
  <p class="page-intro">${esc(g.intro)} ${plural(n, 'game')}. <a href="/games/">All games</a></p>
  ${cardGrid(g.apps, 2)}
  <h2 class="sub-title">Other genres</h2>
  ${genreChips(others)}
</div>
${foot}`;
}
// The old /categories/games/ address sends visitors to /games/ (GitHub Pages can't redirect on its own).
// /llms.txt (llmstxt.org): a plain Markdown map of the site for AI assistants and answer engines.
function llmsTxt({ apps, software, games, categories, genres, topics, platforms, articles, picks, toolHubs }) {
  const link = (text, url, note) => `- [${text}](${SITE}${url})${note ? `: ${note}` : ''}`;
  const count = (n, noun) => plural(n, noun);
  return `# RemadeByAI

> RemadeByAI is a free directory of real software built mostly with AI: ${software.length} apps in ${categories.length} categories and ${games.length} games in ${genres.length} genres. Every listing is checked against our rules: it has to be usable today and show evidence that it was built with AI.

RemadeByAI is run by EmuKey LLC, which also makes a few of the listed apps (InCloseMail, DesktopWiki and DesktopEdit); those are marked as EmuKey apps and are never editor's picks. Listing is free. Each app page has the app's platforms, price, license, maker, links to download or play, and where available "What people say" (short quotes from real coverage, with sources) and our own hands-on review. New listings appear every week.

## Main pages

${[
    link('Home', '/', 'featured apps, newest listings and popular this week'),
    link('All apps', '/apps/', `${software.length} apps, A to Z`),
    link('Games', '/games/', `${games.length} games by genre`),
    link('New arrivals', '/new/', 'every listing, newest first'),
    link("Editor's picks", '/picks/', `the ${picks.length} apps and games we'd recommend first`),
    link('Our reviews', '/reviews/', 'apps and games we tested hands-on'),
    link('News', '/news/', 'data stories and weekly "New this week" roundups'),
    link('List your app', '/list/', 'ask to have an AI-built app or game listed (free)'),
    link('About', '/about/'), link('Editorial policy', '/editorial/', 'how listings are chosen and checked'), link('Press kit', '/press/'),
  ].join('\n')}

## Categories

${categories.map(c => link(c.name, `/categories/${c.slug}/`, count(c.apps.length, 'app'))).join('\n')}

## Game genres

${genres.map(g => link(`${g.name} games`, `/games/${g.slug}/`, count(g.apps.length, 'game'))).join('\n')}

## Alternatives to popular software

${topics.map(t => link(`Alternatives to ${t.name}`, `/alternatives/${t.slug}/`, count(t.apps.length, 'listing'))).join('\n')}

## Platforms

${platforms.map(g => link(g.platform, `/platforms/${g.slug}/`, count(g.apps.length, 'listing'))).join('\n')}

## Built with (by AI tool)

${toolHubs.map(g => link(`Built with ${g.name}`, `/built-with/${g.slug}/`, count(g.apps.length, 'listing'))).join('\n')}

## Editor's picks

${[...picks].sort(byName).map(a => link(a.name, `/apps/${a.slug}/`, a.description)).join('\n')}

## News

${articles.filter(a => !a.canonical).map(a => link(a.title, articleUrl(a), (a.published || '').slice(0, 10))).join('\n')}

## Optional

- [Sitemap](${SITE}/sitemap.xml): every page
- [RSS feed](${SITE}/feed.xml): new listings and articles
- [Search index](${SITE}/search.json): every listing as JSON (name, description, category, platforms)
`;
}
function redirectPage(to, name = 'Games', heading = 'This page has moved') {
  return `${head({ title: `${name} | RemadeByAI`, description: `${name} on RemadeByAI has moved.`, canonical: to, noindex: true,
    scripts: `\n  <meta http-equiv="refresh" content="0; url=${to}">` })}
<div class="wrap list-page">
  <h1 class="page-title">${esc(heading)}</h1>
  <p class="page-intro"><a href="${to}">Go to ${esc(name)}</a>.</p>
</div>
${foot}`;
}
// About (/about/) and List your app (/list/): hand-edited bodies in partials/, wrapped in the site shell.
function partialPage({ canonical, title, description, partial, scripts = '', noindex = false }) {
  return `${head({ title, description, canonical, scripts, noindex })}
${read(`partials/${partial}`).trim()}
${foot}`;
}

// The index the header search box uses on every page (site.js). Short keys keep it small.
function searchIndex(apps) {
  return JSON.stringify({
    apps: [...apps].sort(byName).map(a => ({
      n: a.name, u: `/apps/${a.slug}/`, r: a.alternative.replace(/^(Alternative to|Inspired by)\s*/i, ''),
      ...(/^Inspired by\s/i.test(a.alternative) ? { i: 1 } : /^Alternative to\s/i.test(a.alternative) ? {} : { x: 1 }),
      ...(isGame(a) ? { g: 1 } : {}),
      ...(a.keywords || a.genres ? { k: [...(a.keywords || []), ...a.genreList.map(g => g.name)].join(' ') } : {}),
      c: isGame(a) ? `Game · ${a.genreList[0].name}` : a.category, m: a.maker || a.owner, p: a.platforms || [], d: a.description,
      $: priceTags(a), l: licenceTags(a), o: a.group === 'open', ...(a.aiLevel ? { a: a.aiLevel } : {}),
    })),
  });
}

// ---------- Editor's picks (/picks/) and the press kit (/press/) ----------
// Picks are set by hand: a "pick" line on the listing in projects.json says why we recommend it.
const PICKS_ON_HOME = 6;
function picksPage(picks, total) {
  const apps = picks.filter(a => !isGame(a)).sort(byName);
  const games = picks.filter(isGame).sort(byName);
  const block = (id, title, list, more) => list.length ? `
  <section class="app-section" aria-labelledby="${id}">
    <div class="block-head"><h2 id="${id}">${title} <small class="muted">${list.length}</small></h2>${more}</div>
    ${cardGrid(list, 3, { whyPick: true })}
  </section>` : '';
  return `${head({ title: siteTitle(`Editor's picks: ${plural(apps.length, 'app')} and ${plural(games.length, 'game')} built with AI`), canonical: '/picks/',
    description: `The AI-built apps and games we'd point a friend to first: ${andList([...apps.slice(0, 2), ...games.slice(0, 1)].map(a => a.name))} and more, each with a line on why.`,
    jsonLd: [itemList("Editor's picks", [...apps, ...games]), breadcrumbs([['Home', '/'], ["Editor's picks", '/picks/']])] })}
<div class="wrap list-page">
  <p class="section-label">✦ Editor's picks</p>
  <h1 class="page-title">The ones worth your time</h1>
  <p class="page-intro">Out of ${total} listings, these are the apps and games we'd point a friend to first. We pick them on what players and reviewers say, how finished they are, and how much use they get. They are marked <span class="pick-mark">★ Pick</span> across the site. EmuKey's own apps are never picked. See <a href="/editorial/">how we choose</a>.</p>
  ${block('picks-apps', 'Apps', apps, '<a href="/apps/">All apps →</a>')}
  ${block('picks-games', 'Games', games, '<a href="/games/">All games →</a>')}
</div>
${foot}`;
}
// Our own hands-on reviews (/reviews/): every listing with a "review", newest first, verdict on the card.
function reviewsPage(reviewed) {
  const list = [...reviewed].sort((a, b) => b.review.date.localeCompare(a.review.date) || byName(a, b));
  const apps = list.filter(a => !isGame(a));
  const games = list.filter(isGame);
  const block = (id, title, items) => items.length ? `
  <section class="app-section" aria-labelledby="${id}">
    <div class="block-head"><h2 id="${id}">${title} <small class="muted">${items.length}</small></h2></div>
    ${cardGrid(items, 3, { blurb: a => a.review.verdict })}
  </section>` : '';
  return `${head({ title: siteTitle('Our reviews: AI-built apps and games we tried ourselves'), canonical: '/reviews/',
    description: `Short hands-on reviews of AI-built apps and games: ${andList(list.slice(0, 3).map(a => a.name))}${list.length > 3 ? ' and more' : ''}. We say what we tried, for how long, and what to watch out for.`,
    jsonLd: [itemList('Our reviews', list), breadcrumbs([['Home', '/'], ['Our reviews', '/reviews/']])] })}
<div class="wrap list-page">
  <p class="section-label">✦ Our reviews</p>
  <h1 class="page-title">We tried them ourselves</h1>
  <p class="page-intro">Short, hands-on reviews: we open the app or start the game, try the main thing it's for, and write down what worked and what to watch out for. Each review says what we tested it on, for how long and on which date. No star ratings, and makers can't pay for a review. See <a href="/editorial/#reviews">how we review</a>.</p>
  ${block('reviews-apps', 'Apps', apps)}
  ${block('reviews-games', 'Games', games)}
</div>
${foot}`;
}
// "Popular this week" on the home page (owner, 2026-12-09). popular.json holds slugs only, ranked by visits that
// clicked through to an app in the last 7 days; the twice-daily traffic task on EX2 refreshes it from our click stats.
// Hidden when the file is missing or has fewer than 3 live listings. Never EmuKey's own apps.
const POPULAR_ON_HOME = 6;
function homePopular(apps, skip = new Set()) {
  const file = path.join(ROOT, 'popular.json');
  if (!fs.existsSync(file)) return '';
  const bySlug = new Map(apps.map(a => [a.slug, a]));
  const list = (JSON.parse(fs.readFileSync(file, 'utf8')).apps || [])
    .map(slug => bySlug.get(slug)).filter(a => a && a.group !== 'emukey' && !skip.has(a.slug)).slice(0, POPULAR_ON_HOME);
  list.forEach(a => skip.add(a.slug));
  if (list.length < 3) return '';
  return `  <section class="wrap home-block home-new home-popular" id="popular" aria-labelledby="popular-title">
    <div class="block-head"><h2 id="popular-title">Popular this week <small>last 7 days</small></h2><a href="/news/where-visitors-come-from-2026-12/">How we count →</a></div>
${cardGrid(list, 3, { home: true })}
  </section>`;
}
// A different handful of picks on the home page each build, alternating apps and games.
function homePicks(picks, seed, skip = new Set()) {
  picks = picks.filter(a => !skip.has(a.slug));
  const shuffle = list => list.map(a => ({ a, k: hash32(`${seed}:${a.slug}`) })).sort((x, y) => x.k - y.k).map(x => x.a);
  const apps = shuffle(picks.filter(a => !isGame(a)));
  const games = shuffle(picks.filter(isGame));
  const out = [];
  for (let i = 0; out.length < PICKS_ON_HOME && (i < apps.length || i < games.length); i++) {
    if (apps[i]) out.push(apps[i]);
    if (games[i] && out.length < PICKS_ON_HOME) out.push(games[i]);
  }
  return cardGrid(out, 3, { whyPick: true, home: true });
}
function hash32(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function pressPage({ apps, software, games, categories, genres, picks, articles }) {
  const data = articles.filter(a => a.section === 'Analysis');
  const facts = [
    [`${apps.length}`, 'listings, all free to browse'],
    [`${software.length}`, `apps in ${categories.length} categories`],
    [`${games.length}`, `games in ${genres.length} genres`],
    [`${picks.length}`, "editor's picks"],
    ['Nov 21, 2026', 'first listings went up'],
    ['$0', 'to be listed; we sell no listings, rankings or reviews'],
  ];
  const boiler = `RemadeByAI (remadebyai.com) is a free directory of software built mostly with AI: ${software.length} apps and ${games.length} games so far, each checked against our rules: it has to be usable today and show evidence that it was built with AI. It also publishes data stories on AI-built software. RemadeByAI is run by EmuKey LLC.`;
  return `${head({ title: 'Press kit: facts, data and logos | RemadeByAI', canonical: '/press/',
    description: `Facts, data, logos and contacts for writing about RemadeByAI, a free directory of ${software.length} apps and ${games.length} games built with AI.` })}
<section class="wrap list-page editorial-page press-page" aria-labelledby="press-title">
  <p class="section-label">✦ Press</p>
  <div class="news-top"><h1 class="page-title" id="press-title">Press kit</h1><p class="page-intro">Everything you need to write about RemadeByAI or use our numbers. Questions go to <a href="mailto:info@remadebyai.com">info@remadebyai.com</a>.</p></div>
  <ul class="press-facts">
${facts.map(([n, t]) => `    <li><strong>${esc(n)}</strong><span>${esc(t)}</span></li>`).join('\n')}
  </ul>
  <div class="policy-grid">
    <section class="policy" id="about" aria-labelledby="press-about-title">
      <h2 id="press-about-title">About RemadeByAI</h2>
      <p>Use this as written, or shorten it:</p>
      <blockquote class="press-boiler">${esc(boiler)}</blockquote>
    </section>
    <section class="policy" id="data" aria-labelledby="press-data-title">
      <h2 id="press-data-title">Our data</h2>
      <p>Every number in our analysis comes from public sources anyone can re-run, with the method and raw data linked in the article. You're welcome to use the numbers and charts with credit and a link to the article.</p>
      <ul class="press-list">
${data.map(a => `        <li><a href="${articleUrl(a)}">${esc(a.title)}</a> <span class="muted">(${esc(newsDate(a.published))})</span></li>`).join('\n')}
      </ul>
    </section>
    <section class="policy" id="checks" aria-labelledby="press-checks-title">
      <h2 id="press-checks-title">How a listing gets in</h2>
      <p>It has to be something a normal person can use today: a download, a live site or a working build. There has to be visible evidence it was built mostly with AI, such as AI co-authored commits, an AI instructions file in the code, or the maker saying so. Each app page shows that evidence under "How it was built with AI". We skip clones of commercial games and demos. Full rules: <a href="/editorial/">editorial policy</a>.</p>
    </section>
    <section class="policy" id="picks" aria-labelledby="press-picks-title">
      <h2 id="press-picks-title">Where to start</h2>
      <p>Our <a href="/picks/">editor's picks</a> are the ${picks.length} apps and games we'd recommend first. Also useful: the <a href="/new/">newest listings</a>, <a href="/games/">games by genre</a>, <a href="/alternatives/">alternatives to popular software</a> and the weekly roundups in <a href="/news/">News</a>.</p>
    </section>
    <section class="policy" id="assets" aria-labelledby="press-assets-title">
      <h2 id="press-assets-title">Logos and images</h2>
      <p>Free to use when writing about RemadeByAI.</p>
      <ul class="press-list">
        <li><a href="/assets/mark.svg">Logo mark (SVG)</a></li>
        <li><a href="/assets/icon-512.png">Logo mark (PNG, 512 × 512)</a></li>
        <li><a href="/assets/og-image.png">Logo with tagline (PNG, 1200 × 630)</a></li>
        <li><a href="/badge/">"Listed on RemadeByAI" badges</a></li>
      </ul>
    </section>
    <section class="policy" id="contact" aria-labelledby="press-contact-title">
      <h2 id="press-contact-title">Contact and disclosure</h2>
      <p>Editor: <a href="/news/authors/dennis-baker/">Dennis Baker</a>. Email <a href="mailto:info@remadebyai.com">info@remadebyai.com</a>, or Bluesky <a href="https://bsky.app/profile/remadebyai.com">@remadebyai.com</a>.</p>
      <p>RemadeByAI is owned by <a href="https://emukey.com/">EmuKey LLC</a>, which also makes three of the listed apps (InCloseMail, DesktopWiki and DesktopEdit). They are marked as EmuKey apps and are never editor's picks.</p>
    </section>
  </div>
</section>
${foot}`;
}

// ---------- run ----------
function main() {
  const apps = load();
  const articles = loadArticles();
  ASSET_VERSION = { css: hash('styles.css'), js: hash('directory.js'), contact: hash('contact.js'), change: hash('change.js'), site: hash('site.js') };
  // Games are their own section; categories, All apps and the alternatives pages are for apps only.
  const software = apps.filter(a => !isGame(a));
  const games = apps.filter(isGame);
  const categories = categoriesOf(software);
  const genres = genresOf(games);
  const newest = [...apps].sort(byNewest);

  const topics = alternativeTopics(software);
  const platforms = platformGroups(apps);
  for (const app of apps) app.topics = topics.filter(t => t.apps.includes(app));
  const toolList = toolGroups(apps);
  const toolHubs = toolList.filter(hasToolPage);
  const toolPageSet = new Set(toolHubs.map(g => g.slug));
  for (const app of apps) app.toolPages = toolPageSet;

  for (const dir of GENERATED_DIRS) fs.rmSync(path.join(ROOT, dir), { recursive: true, force: true });

  for (const app of apps) write(`apps/${app.slug}/index.html`, appPage(app, apps));

  write('categories/index.html', `${head({ title: 'AI-built apps and games by category | RemadeByAI', description: `Browse ${software.length} AI-built apps in ${categories.length} categories and ${games.length} games in ${genres.length} genres: alternatives to familiar software, by what they do.`, canonical: '/categories/' })}
<div class="wrap list-page">
  <p class="section-label">✦ Categories</p>
  <h1 class="page-title">Browse apps and games</h1>
  <h2 class="sub-title">Applications by category</h2>
  <p class="sub-count">${software.length} apps in ${categories.length} categories. <a href="/apps/">All apps</a></p>
  ${categoryChips(categories)}
  <h2 class="sub-title">Games by genre</h2>
  <p class="sub-count">${games.length} games in ${genres.length} genres. <a href="/games/">All games</a></p>
  ${genreChips(genres)}
  <h2 class="sub-title">Alternatives to popular software</h2>
  ${topicChips(topics)}
  <h2 class="sub-title">By platform</h2>
  ${platformChips(platforms)}
  <h2 class="sub-title">By AI tool</h2>
  ${toolChips(toolHubs)}
</div>
${foot}`);
  for (const c of categories) {
    const intro = CATEGORY_INTROS[c.name];
    if (!intro) throw new Error(`Category "${c.name}" has no intro: add one to CATEGORY_INTROS in build.js.`);
    const title = categoryTitle(c);
    // Related: the alternatives pages and platforms that share apps with this category.
    const relTopics = topics.filter(t => t.apps.some(a => a.categorySlug === c.slug));
    const relPlatforms = platforms.filter(g => g.apps.some(a => a.categorySlug === c.slug));
    const related = relTopics.length || relPlatforms.length ? `<h2 class="sub-title">Related</h2>
  ${relTopics.length ? topicChips(relTopics) : ''}
  ${relPlatforms.length ? platformChips(relPlatforms) : ''}` : '';
    const noun = /tools$/i.test(c.name) ? 'tool' : 'app';
    write(`categories/${c.slug}/index.html`, listPage({
      canonical: `/categories/${c.slug}/`, title: siteTitle(title.replace(/^AI-built/, `${c.apps.length} AI-built`)),
      description: categoryDescription(c), noindex: c.apps.length < MIN_TOPIC_APPS,
      jsonLd: [itemList(`${c.name} apps`, [...c.apps].sort(byName)), breadcrumbs([['Home', '/'], ['Categories', '/categories/'], [c.name, `/categories/${c.slug}/`]])],
      label: 'Category', heading: esc(title.charAt(0).toUpperCase() + title.slice(1)),
      intro: `${esc(intro)} ${plural(c.apps.length, noun)}. <a href="/categories/">All categories</a>`,
      extra: `<p class="maker-cta">Built a ${esc(c.name.split(' ').map(w => w === w.toUpperCase() ? w : w.toLowerCase()).join(' '))} ${noun} with AI? <a href="/list/">List it free →</a></p>`,
      apps: [...c.apps].sort(byName), after: related,
    }));
  }
  write('categories/games/index.html', redirectPage('/games/'));
  // Renamed genres keep their old address working.
  write('games/exploration-and-open-world/index.html', redirectPage('/games/open-world/', 'Open world games'));
  // Removed listings: their old address forwards to the closest page instead of a 404 (links from READMEs, search results and posts).
  for (const [slug, [to, name]] of Object.entries(REMOVED_APPS)) {
    if (apps.some(a => a.slug === slug)) throw new Error(`${slug} is listed again: take it out of REMOVED_APPS.`);
    write(`apps/${slug}/index.html`, redirectPage(to, name, 'This listing was removed'));
  }
  write('games/index.html', gamesPage(games, genres));
  for (const g of genres) write(`games/${g.slug}/index.html`, genrePage(g, genres));
  write('alternatives/index.html', hubPage({
    canonical: '/alternatives/', title: 'AI-built alternatives to popular software | RemadeByAI',
    description: `AI-built alternatives to ${andList(topics.slice(0, 4).map(t => t.name))} and more, gathered from the RemadeByAI directory.`,
    label: 'Alternatives', heading: 'Alternatives to popular software',
    intro: `AI-built replacements for the software people know best. Each page lists only apps we've checked. See also <a href="/categories/">categories</a> and <a href="/platforms/">platforms</a>.`,
    chips: topicChips(topics),
  }));
  for (const t of topics) write(`alternatives/${t.slug}/index.html`, topicPage(t));
  write('platforms/index.html', hubPage({
    canonical: '/platforms/', title: 'AI-built apps by platform | RemadeByAI',
    description: `AI-built apps for ${andList(platforms.map(g => g.platform === 'Web' ? 'the web' : g.platform))}: alternatives to familiar software, listed on RemadeByAI.`,
    label: 'Platforms', heading: 'Browse by platform',
    intro: `Find apps that run on your device. Many run on more than one. See also <a href="/categories/">categories</a> and <a href="/alternatives/">alternatives</a>.`,
    chips: platformChips(platforms),
  }));
  for (const g of platforms) write(`platforms/${g.slug}/index.html`, platformPage(g));
  write('built-with/index.html', toolIndexPage(toolList, toolHubs, apps));
  for (const g of toolHubs) write(`built-with/${g.slug}/index.html`, toolPage(g, apps, toolHubs));
  write('feed.xml', rssFeed(newest, articles));
  write('news/index.html', newsIndexPage(articles));
  for (const a of articles) write(`news/${a.slug}/index.html`, articlePage(a, articles));
  for (const author of Object.values(AUTHORS)) write(`news/authors/${author.slug}/index.html`, authorPage(author, articles));
  write('news-sitemap.xml', newsSitemap(articles));
  write('editorial/index.html', partialPage({ canonical: '/editorial/', title: 'Editorial policy | RemadeByAI', partial: 'editorial.html',
    description: 'Who owns RemadeByAI, how we choose and check listings, how we write news, how we handle corrections and how to reach the editors.' }));

  const latest = newest.slice(0, NEW_PAGE_ITEMS);
  write('new/index.html', listPage({
    canonical: '/new/', title: siteTitle('New arrivals: the newest AI-built apps and games'),
    description: `The ${latest.length} newest of ${apps.length} AI-built apps and games on RemadeByAI, most recent first. New listings go up several times a week, each checked against our rules.`,
    jsonLd: [itemList('Newest apps and games', latest), breadcrumbs([['Home', '/'], ['New arrivals', '/new/']])],
    label: 'New arrivals', heading: 'Newest apps and games',
    intro: `The ${latest.length} most recent of our ${apps.length} listings, newest first. For everything, see <a href="/apps/">all apps</a> and <a href="/games/">all games</a>, or follow new listings with the <a href="/feed.xml">RSS feed</a>.`,
    extra: subscribeInline('Get new listings in one email each Friday.'),
    apps: latest,
  }));

  write('apps/index.html', allAppsPage(software, categories));
  write('about/index.html', partialPage({ canonical: '/about/', title: 'About RemadeByAI: who checks the listings', partial: 'about.html',
    description: 'RemadeByAI is a directory from EmuKey LLC of practical software that rebuilds familiar tools with AI.' }));
  write('badge/index.html', badgePage(apps));
  const picks = apps.filter(isPick);
  write('picks/index.html', picksPage(picks, apps.length));
  const reviewed = apps.filter(a => a.review && a.group !== 'emukey');
  if (reviewed.length) write('reviews/index.html', reviewsPage(reviewed));
  write('press/index.html', pressPage({ apps, software, games, categories, genres, picks, articles }));
  write('list/index.html', partialPage({ canonical: '/list/', title: 'List your app | RemadeByAI', partial: 'list.html',
    description: 'Made a working alternative to familiar software with AI? Ask to have it listed on RemadeByAI.',
    scripts: `\n  <script src="/contact.js?v=${ASSET_VERSION.contact}" defer></script>` }));
  // Request a change or removal (/request-change/#slug): linked from every app page. change.js fills in the listing.
  write('request-change/index.html', partialPage({ canonical: '/request-change/', title: 'Request a change or removal | RemadeByAI', partial: 'request-change.html',
    description: 'Makers and rights holders can ask RemadeByAI to correct or remove a listing.', noindex: true,
    scripts: `\n  <script src="/change.js?v=${ASSET_VERSION.change}" defer></script>` }));

  let home = read('index.html');
  home = replaceRegion(home, 'assets', siteAssets());
  home = replaceRegion(home, 'jsonld', '  ' + jsonLdTag(siteJsonLd(apps)));
  home = replaceRegion(home, 'header', header());
  home = replaceRegion(home, 'stats', `${software.length} apps in ${categories.length} categories · ${games.length} games in ${genres.length} genres`);
  // Each app shows once on the home page: featured, then popular, then new arrivals, then picks (design review, 2026-12-11).
  const shownOnHome = new Set(apps.filter(a => a.featured).map(a => a.slug));
  // Featured is a small pool of the top picks by outbound clicks (owner, 2026-12-19: "a top 5 or
  // something" that rotates); the home page shows 2 of them at random on each visit.
  const featuredApps = apps.filter(a => a.featured);
  if (featuredApps.length > FEATURED_MAX) throw new Error(`${featuredApps.length} apps are featured; keep it to ${FEATURED_MAX} (FEATURED_MAX in build.js).`);
  home = replaceRegion(home, 'featured', featured(featuredApps));
  home = replaceRegion(home, 'popular', homePopular(apps, shownOnHome));
  const newOnHome = newest.filter(a => !shownOnHome.has(a.slug)).slice(0, NEW_ON_HOME);
  newOnHome.forEach(a => shownOnHome.add(a.slug));
  home = replaceRegion(home, 'new', cardGrid(newOnHome, 3, { home: true }));
  home = replaceRegion(home, 'picks', homePicks(apps.filter(isPick), new Date().toISOString().slice(0, 10), shownOnHome));
  home = replaceRegion(home, 'news', homeNews(articles));
  home = replaceRegion(home, 'categories', categoryChips(categories).replace('class="category-list"', 'class="category-list genre-list"'));
  home = replaceRegion(home, 'games', genreChips(genres));
  home = replaceRegion(home, 'alternatives', topicChips([...topics].sort((a, b) => a.name.localeCompare(b.name))));
  home = replaceRegion(home, 'footer', footer());
  write('index.html', home);
  write('search.json', searchIndex(apps));

  // lastmod: the newest date we know for each page (listed, reviewed, or "What people say" checked).
  const appDate = a => [a.added, a.review && a.review.date, a.insideLook && a.insideLook.date, a.whatPeopleSay && a.whatPeopleSay.checked].filter(Boolean).sort().pop();
  // A page hidden from Google changed when the tag was added, so its lastmod is at least that day.
  const pageDate = a => showInGoogle(a) ? appDate(a) : [appDate(a), GOOGLE_RULE_DATE].filter(Boolean).sort().pop();
  const newestOf = list => list.map(appDate).sort().pop();
  const all = newestOf(apps);
  const urls = [['/', all], ['/apps/', newestOf(software)], ['/games/', newestOf(games)], ['/categories/', all], ['/new/', newestOf(apps.map(a => ({ added: a.added })))],
    ['/about/'], ['/editorial/'], ['/press/'], ['/picks/', newestOf(apps.filter(isPick))], ...(apps.some(a => a.review) ? [['/reviews/', apps.filter(a => a.review).map(a => a.review.date).sort().pop()]] : []), ['/list/'], ['/badge/'], ['/news/', articles.length ? (articles[0].updated || articles[0].published).slice(0, 10) : undefined],
    ...articles.filter(a => !a.canonical).map(a => [`/news/${a.slug}/`, (a.updated || a.published).slice(0, 10)]),
    ...Object.values(AUTHORS).map(au => [`/news/authors/${au.slug}/`]), ['/alternatives/', newestOf(topics.flatMap(t => t.apps))], ['/platforms/', all],
    ...topics.map(t => [`/alternatives/${t.slug}/`, newestOf(t.apps)]), ...platforms.map(g => [`/platforms/${g.slug}/`, newestOf(g.apps)]),
    ['/built-with/', all], ...toolHubs.map(g => [`/built-with/${g.slug}/`, newestOf(g.apps)]),
    ...genres.map(g => [`/games/${g.slug}/`, newestOf(g.apps)]), ...categories.filter(c => c.apps.length >= MIN_TOPIC_APPS).map(c => [`/categories/${c.slug}/`, newestOf(c.apps)]), ...apps.map(a => [`/apps/${a.slug}/`, pageDate(a)])]
    .map(([u, d]) => [u, isHiddenList(u) ? [d, GOOGLE_RULE_DATE].filter(Boolean).sort().pop() : d]);
  write('sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(([u, d]) => `  <url><loc>${SITE}${u}</loc>${d ? `<lastmod>${d}</lastmod>` : ''}</url>`).join('\n')}
</urlset>
`);
  // The repo's notes and Worker code are served by GitHub Pages too; keep them out of search results.
  write('robots.txt', `User-agent: *\nAllow: /\nDisallow: /docs/\nDisallow: /clicks-worker/\nDisallow: /forms-worker/\nDisallow: /partials/\nDisallow: /articles/\nDisallow: /tools/\nDisallow: /.github/\nDisallow: /README.md\nDisallow: /projects.json\n\nSitemap: ${SITE}/sitemap.xml\nSitemap: ${SITE}/news-sitemap.xml\n`);
  write('llms.txt', llmsTxt({ apps, software, games, categories, genres, topics, platforms, articles, picks, toolHubs }));
  write('404.html', notFoundPage(newest));
  if (NEWSLETTER.user) {
    write('subscribed/index.html', subscribedPage(false, newest));
    write('subscribed/confirmed/index.html', subscribedPage(true, newest));
  }

  for (const slug of GOOGLE_KEEP_APPS) if (!apps.some(a => a.slug === slug)) console.warn(`GOOGLE_KEEP_APPS names ${slug}, which is not listed.`);
  const shown = apps.filter(showInGoogle).length;
  console.log(`Google may show ${shown} of ${apps.length} listings; ${apps.length - shown} are hidden from Google only.`);
  console.log(`Built ${apps.length} app pages (${games.length} games), ${categories.length} category pages, ${genres.length} game genre pages, ${topics.length} alternatives pages, ${platforms.length} platform pages, ${toolHubs.length} built-with pages, ${articles.length} news articles, new arrivals, RSS feed, home page, sitemap and news sitemap.`);
}

main();
