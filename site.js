// Loaded on every page of remadebyai.com. Three jobs (plus the screenshot viewer):
// 1. The search box in the header (focused on page load on computers with a mouse): suggests matching apps as you type, from /search.json (written by
//    build.js). Enter shows every match in the All apps list (/apps/?q=...) or, when most matches are games,
//    in the games list (/games/?q=...). Without JavaScript the box is a plain form that opens /apps/?q=...,
//    which directory.js filters.
// 2. Click counting: links with data-track (Download, Visit site, Source code, featured buttons) send a
//    small anonymous ping to the clicks Worker named in the header form's data-clicks attribute. No
//    cookies; just which app, which button, which page, and which outside site (referrer, landing page,
//    utm tags) started the visit. Set in build.js.
// 3. The light/dark mode button in the header (last block).
(() => {
  const form = document.querySelector('.site-search');
  if (!form) return;
  const input = form.querySelector('input');
  const list = form.querySelector('.site-search-results');
  let index = null;
  let loading = null;
  let items = [];
  let active = -1;

  const load = () => loading || (loading = fetch('/search.json')
    .then(r => r.json()).then(data => { index = data.apps; }).catch(() => { loading = null; }));

  // Every word has to match somewhere; matches in the name count most, then search keywords (k, e.g. "wow"), what it replaces, maker, category.
  function search(query) {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length || !index) return [];
    const results = [];
    for (const app of index) {
      const fields = [
        [app.n, 100], [app.k || '', 60], [app.r, 45], [app.m, 30], [app.c, 30],
        [[...app.p, ...app.$, ...app.l, app.o ? 'open source' : ''].join(' '), 15], [app.d, 8],
      ].map(([text, weight]) => [String(text).toLowerCase(), weight]);
      let score = 0;
      for (const term of terms) {
        let best = 0;
        for (const [text, weight] of fields) {
          const at = text.indexOf(term);
          if (at === -1) continue;
          const wordStart = at === 0 || /[^a-z0-9]/.test(text[at - 1]);
          best = Math.max(best, weight * (wordStart ? 1 : 0.5) + (at === 0 ? 5 : 0));
        }
        if (!best) { score = 0; break; }
        score += best;
      }
      if (score) results.push([score, app]);
    }
    return results.sort((a, b) => b[0] - a[0] || a[1].n.localeCompare(b[1].n)).map(r => r[1]);
  }

  const escape = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const allUrl = (query, base = '/apps/') => `${base}?q=${encodeURIComponent(query)}`;
  let bestList = '/apps/'; // where Enter sends a search: the list with more matches (games have their own list)

  function render() {
    const query = input.value.trim();
    if (!query) return close();
    const found = search(query);
    const shown = found.slice(0, 7);
    items = shown.map(app => ({ url: app.u, html: `<strong>${escape(app.n)}</strong><span>${app.i ? 'Inspired by ' : app.x ? '' : 'Replaces '}${escape(app.r)} · ${escape(app.c)}</span>` }));
    const games = found.filter(app => app.g).length;
    const apps = found.length - games;
    const here = location.pathname === '/games/' ? '/games/' : '/apps/';
    bestList = games > apps || (here === '/games/' && games) ? '/games/' : '/apps/';
    if (apps) items.push({ url: allUrl(query, '/apps/'), all: '/apps/', html: `<span>See all ${apps} matching ${apps === 1 ? 'app' : 'apps'} →</span>` });
    if (games) items.push({ url: allUrl(query, '/games/'), all: '/games/', html: `<span>See all ${games} matching ${games === 1 ? 'game' : 'games'} →</span>` });
    if (!found.length) items.push({ url: allUrl(query, here), all: here, html: `<span>No apps or games match "${escape(query)}"</span>` });
    active = -1;
    list.innerHTML = items.map((item, i) =>
      `<li role="option" id="ss-${i}" aria-selected="false"${item.all ? ' class="all"' : ''}><a href="${escape(item.url)}" tabindex="-1">${item.html}</a></li>`).join('');
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  }
  function close() {
    list.hidden = true;
    list.innerHTML = '';
    items = [];
    active = -1;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
  }
  function highlight(next) {
    if (!items.length) return;
    active = (next + items.length) % items.length;
    [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === active)));
    input.setAttribute('aria-activedescendant', `ss-${active}`);
  }
  function showAll(query, base = bestList) {
    close();
    if (window.rbaShowSearch && location.pathname === base) window.rbaShowSearch(query);
    else location.href = allUrl(query, base);
  }

  let quietFocus = false; // true while the page itself focuses the box on load (see below)
  // The search index loads when someone actually uses the box, not when the page focuses it on load.
  input.addEventListener('focus', () => { if (!quietFocus) load(); if (input.value.trim() && !quietFocus) load().then(render); });
  input.addEventListener('pointerdown', () => { load(); });
  input.addEventListener('input', () => { load().then(render); });
  input.addEventListener('keydown', event => {
    if (event.key === 'ArrowDown') { event.preventDefault(); highlight(active + 1); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); highlight(active - 1); }
    else if (event.key === 'Escape') { close(); }
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    const query = input.value.trim();
    if (active >= 0 && items[active]) { if (items[active].all) showAll(query, items[active].all); else location.href = items[active].url; }
    else if (query) showAll(query);
  });
  list.addEventListener('click', event => {
    const link = event.target.closest('a');
    if (!link) return;
    const item = items[[...list.children].indexOf(link.parentElement)];
    if (item && item.all) { event.preventDefault(); showAll(input.value.trim(), item.all); }
  });
  document.addEventListener('click', event => { if (!form.contains(event.target)) close(); });
  form.addEventListener('focusout', () => setTimeout(() => { if (!form.contains(document.activeElement)) close(); }, 150));

  // Put the text cursor in the box when /apps/ or /games/ opens, so visitors can just start typing. Only on
  // computers with a mouse (on phones and tablets it would pop up the on-screen keyboard), never when
  // the address has a #section to jump to or the visitor has already clicked or tabbed somewhere,
  // and without scrolling the page. The suggestions list stays closed until they type.
  const autofocus = () => {
    // Only on the two directory pages, where searching is the point; elsewhere it would skip keyboard
    // and screen reader users past the skip link and the main navigation.
    if (!/^\/(apps|games)\/$/.test(location.pathname)) return;
    if (location.hash || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    if (document.activeElement && document.activeElement !== document.body) return;
    quietFocus = true;
    input.focus({ preventScroll: true });
    quietFocus = false;
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', autofocus, { once: true });
  else autofocus();

  // Click counting.
  const endpoint = form.dataset.clicks;
  // Sent with fetch(keepalive), not navigator.sendBeacon: some privacy extensions block every
  // sendBeacon ("ping") request, which silently dropped all clicks. sendBeacon is only a fallback.
  if (endpoint) {
    const send = body => {
      try {
        fetch(endpoint, { method: 'POST', body, keepalive: true, mode: 'cors', credentials: 'omit', headers: { 'Content-Type': 'text/plain' } })
          .catch(() => { try { navigator.sendBeacon && navigator.sendBeacon(endpoint, new Blob([body], { type: 'text/plain' })); } catch { /* ignore */ } });
      } catch { /* never block the link */ }
    };
    // Where this visit came from (2026-11-28): on the first page of a visit, remember the outside page
    // that sent the visitor (document.referrer, without its ?query or #hash), the page they landed on and
    // any utm_ tags, in sessionStorage for this tab only. Each counted click carries it, so the stats page
    // can show which sites lead to clicks. Nothing else about the visitor is kept.
    const cut = (v, n) => String(v || '').slice(0, n);
    let visit = null;
    try { visit = JSON.parse(sessionStorage.getItem('rba-visit') || 'null'); } catch { /* blocked */ }
    if (!visit) {
      let ref = '';
      try {
        const r = new URL(document.referrer);
        if (/^https?:$/.test(r.protocol) && !/(^|\.)remadebyai\.com$/.test(r.hostname)) ref = r.origin + r.pathname;
      } catch { /* no referrer */ }
      const q = new URLSearchParams(location.search);
      visit = { ref: cut(ref, 200), landing: cut(location.pathname, 120) };
      for (const k of ['source', 'medium', 'campaign']) if (q.get('utm_' + k)) visit['utm_' + k] = cut(q.get('utm_' + k), 60);
      try { sessionStorage.setItem('rba-visit', JSON.stringify(visit)); } catch { /* blocked */ }
    }
    // The owner's own clicks (2026-12-12): open any page once with ?rba-owner=1 to stop counting this
    // browser's clicks (kept in localStorage), ?rba-owner=0 to count them again.
    let owner = false;
    try {
      const o = new URLSearchParams(location.search).get('rba-owner');
      if (o === '1') localStorage.setItem('rba-owner', '1');
      if (o === '0') localStorage.removeItem('rba-owner');
      owner = localStorage.getItem('rba-owner') === '1';
    } catch { /* blocked */ }
    const count = event => {
      if (owner) return;
      if (event.type === 'auxclick' && event.button !== 1) return;
      const link = event.target.closest('a[data-track]');
      if (!link) return;
      send(JSON.stringify({ app: link.dataset.app || '', kind: link.dataset.track, page: cut(location.pathname, 120), ...visit }));
    };
    document.addEventListener('click', count, { capture: true });
    document.addEventListener('auxclick', count, { capture: true }); // middle-click opens a new tab
  }
})();

// Screenshot viewer on app pages. Clicking a screenshot opens it large in a dialog with a close (X) button.
// Esc, the X, or a click on the dark area around the picture closes it; left/right arrow keys (or the
// on-screen arrows, or a swipe on phones) move between screenshots. Focus goes back to the thumbnail.
// Without JavaScript the thumbnails are plain links to the image file.
(() => {
  const links = [...document.querySelectorAll('.shots a')];
  if (!links.length || typeof HTMLDialogElement !== 'function') return;

  const dialog = document.createElement('dialog');
  dialog.className = 'viewer';
  dialog.setAttribute('aria-label', 'Screenshot');
  dialog.innerHTML = `
    <button type="button" class="viewer-close" aria-label="Close screenshot" title="Close (Esc)">
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>
    </button>
    <figure class="viewer-frame">
      <img alt="">
      <figcaption></figcaption>
    </figure>
    <button type="button" class="viewer-nav viewer-prev" aria-label="Previous screenshot">
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>
    <button type="button" class="viewer-nav viewer-next" aria-label="Next screenshot">
      <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
    </button>`;
  document.body.append(dialog);

  const img = dialog.querySelector('img');
  const caption = dialog.querySelector('figcaption');
  const prev = dialog.querySelector('.viewer-prev');
  const next = dialog.querySelector('.viewer-next');
  const many = links.length > 1;
  prev.hidden = next.hidden = !many;
  let current = 0;

  function show(i) {
    current = (i + links.length) % links.length;
    const link = links[current];
    const thumb = link.querySelector('img');
    const text = link.closest('figure')?.querySelector('figcaption')?.textContent.trim() || '';
    img.src = link.href;
    img.alt = thumb ? thumb.alt : '';
    caption.textContent = many ? `${text}${text ? ' · ' : ''}${current + 1} of ${links.length}` : text;
    caption.hidden = !caption.textContent;
  }
  function open(i) {
    show(i);
    if (!dialog.open) dialog.showModal();
    document.documentElement.classList.add('viewer-open');
    dialog.querySelector('.viewer-close').focus();
  }

  links.forEach((link, i) => link.addEventListener('click', event => {
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return; // new tab still works
    event.preventDefault();
    open(i);
  }));
  dialog.querySelector('.viewer-close').addEventListener('click', () => dialog.close());
  prev.addEventListener('click', () => show(current - 1));
  next.addEventListener('click', () => show(current + 1));
  // Anything that isn't the picture or a button counts as the backdrop.
  dialog.addEventListener('click', event => {
    if (!event.target.closest('img, button')) dialog.close();
  });
  dialog.addEventListener('keydown', event => {
    if (!many) return;
    if (event.key === 'ArrowLeft') { event.preventDefault(); show(current - 1); }
    else if (event.key === 'ArrowRight') { event.preventDefault(); show(current + 1); }
  });
  dialog.addEventListener('close', () => {
    document.documentElement.classList.remove('viewer-open');
    img.removeAttribute('src');
    links[current].focus();
  });

  // Swipe left/right on touch screens.
  let startX = null;
  dialog.addEventListener('touchstart', event => { startX = event.touches.length === 1 ? event.touches[0].clientX : null; }, { passive: true });
  dialog.addEventListener('touchend', event => {
    if (startX === null || !many) return;
    const dx = event.changedTouches[0].clientX - startX;
    startX = null;
    if (Math.abs(dx) > 50) show(current + (dx < 0 ? 1 : -1));
  });
})();

// Color theme switch in the header: System (the default), Light or Dark, the same switch as browsedark.com.
// The <head> script (build.js siteAssets) has already applied the choice; this keeps html[data-theme], the
// color-scheme and theme-color metas and the pressed button in step, and saves the choice under localStorage "theme".
(() => {
  const root = document.documentElement;
  const metaScheme = document.querySelector('meta[name="color-scheme"]');
  const metaColor = document.querySelector('meta[name="theme-color"]');
  const media = window.matchMedia('(prefers-color-scheme: light)');
  let choice = 'system';
  try {
    const saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') choice = saved;
  } catch (e) { /* storage may be off */ }
  const apply = () => {
    const theme = choice === 'system' ? (media.matches ? 'light' : 'dark') : choice;
    root.setAttribute('data-theme', theme);
    root.setAttribute('data-theme-choice', choice);
    if (metaScheme) metaScheme.content = theme;
    if (metaColor) metaColor.content = theme === 'light' ? '#f5f8f3' : '#090d0b';
    document.querySelectorAll('[data-theme-set]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.themeSet === choice)));
  };
  apply();
  media.addEventListener('change', () => { if (choice === 'system') apply(); });
  document.querySelectorAll('[data-theme-set]').forEach(button => button.addEventListener('click', () => {
    choice = button.dataset.themeSet;
    try {
      if (choice === 'system') localStorage.removeItem('theme');
      else localStorage.setItem('theme', choice);
    } catch (e) { /* private mode: still switches for this page */ }
    apply();
  }));
})();

// Copy buttons next to code snippets (the README badge code on app pages and /badge/).
document.addEventListener('click', function (e) {
  var btn = e.target.closest && e.target.closest('[data-copy]');
  if (!btn) return;
  var code = btn.closest('.snippet').querySelector('code');
  var done = function () { btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = 'Copy'; }, 1600); };
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(code.textContent).then(done, function () {});
  else { var r = document.createRange(); r.selectNodeContents(code); var sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); try { document.execCommand('copy'); done(); } catch (err) {} }
});

// Usage ring on the home page: it fills once on load (CSS); clicking it plays the fill again from empty.
document.addEventListener('click', function (e) {
  var btn = e.target.closest && e.target.closest('.tok-replay');
  if (!btn) return;
  var fill = btn.querySelector('.tok-fill');
  var anims = fill && fill.getAnimations ? fill.getAnimations() : [];
  if (anims.length) { anims[0].currentTime = 400; anims[0].play(); tokTrack(btn); return; } // 400 ms skips the load delay
  if (fill) { fill.style.animation = 'none'; void fill.getBoundingClientRect(); fill.style.animation = ''; tokTrack(btn); }
});

// Keep the ring's tooltip in step with the fill: the percent follows the ring, and the reset time
// counts down from 5 hours to 3 hours over the animation, ending at "100% used. Resets in 3 hours."
function tokTrack(btn) {
  var fill = btn.querySelector('.tok-fill');
  if (!fill || !fill.getAnimations || btn.tokTracking) return;
  btn.tokTracking = true;
  var last = '';
  (function step() {
    var a = fill.getAnimations()[0];
    var pct = parseFloat(getComputedStyle(fill).strokeDasharray) || 0;
    var done = !a || a.playState === 'finished';
    if (done) pct = 100;
    var dur = a && a.effect ? a.effect.getComputedTiming().endTime : 1;
    var prog = done ? 1 : Math.min(1, Math.max(0, (a.currentTime || 0) / dur));
    var hours = Math.max(3, Math.ceil(5 - 2 * prog - 1e-9));
    var text = Math.round(pct) + '% used. Resets in ' + hours + ' hours.';
    if (text !== last) {
      last = text;
      btn.title = 'Usage: ' + text + ' Click to replay.';
      btn.setAttribute('aria-label', 'Usage meter, ' + text + ' Replay');
    }
    if (done) { btn.tokTracking = false; return; }
    requestAnimationFrame(step);
  })();
}
document.querySelectorAll('.tok-replay').forEach(tokTrack);
