// "Request a change or removal" form (/request-change/, from partials/request-change.html), linked from every app page
// as /request-change/#<slug> (older links use ?app=<slug>). It posts to the same forms Worker as List your app (forms-worker/), sending only the
// fields that Worker already accepts, so no Worker change is needed:
//   app_name = "Change request: <listing>"  (email subject "List my app: Change request: ...")
//   app_url  = the listing's page on remadebyai.com
//   about    = request type, who is asking, proof link and details
// Turnstile and the honeypot work exactly as on /list/ (contact.js).
(() => {
  const form = document.getElementById('change-form');
  if (!form) return;
  const { endpoint, sitekey } = form.dataset;
  if (!endpoint || !sitekey) return;

  const status = form.querySelector('.form-status');
  const button = form.querySelector('button[type="submit"]');
  const buttonLabel = button.textContent;
  const widget = form.querySelector('.turnstile');
  const progress = form.querySelector('.form-progress');
  const field = name => form.elements.namedItem(name);
  let widgetId = null;

  const root = document.documentElement;
  const siteTheme = () => (root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
  function renderTurnstile() {
    if (widgetId !== null) window.turnstile.remove(widgetId);
    widgetId = window.turnstile.render(widget, { sitekey, theme: siteTheme() });
  }
  new MutationObserver(() => { if (window.turnstile && widgetId !== null) renderTurnstile(); })
    .observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  window.onTurnstileLoad = renderTurnstile;
  const script = document.createElement('script');
  script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?onload=onTurnstileLoad&render=explicit';
  script.async = true;
  document.head.appendChild(script);

  // #<slug> or ?app=<slug>: fill in the listing with its name (from the site search index) and show which listing this is about.
  const params = new URLSearchParams(location.search);
  const slug = (params.get('app') || location.hash.slice(1)).toLowerCase().replace(/[^a-z0-9-]/g, '');
  const kind = params.get('kind');
  if (kind && [...field('kind').options].some(o => o.value === kind)) field('kind').value = kind;
  let listingUrl = '';
  if (slug) {
    listingUrl = `https://remadebyai.com/apps/${slug}/`;
    field('listing').value = slug;
    fetch('/search.json').then(r => r.json()).then(index => {
      const app = (index.apps || []).find(a => a.u === `/apps/${slug}/`);
      if (!app) return;
      if (field('listing').value === slug) field('listing').value = app.n;
      const note = form.querySelector('.change-for');
      note.innerHTML = '';
      note.append('About the listing: ');
      const link = document.createElement('a');
      link.href = app.u;
      link.textContent = app.n;
      note.append(link);
      note.hidden = false;
    }).catch(() => {});
  }
  form.hidden = false;

  function say(text, kind) {
    status.textContent = text;
    status.className = 'form-status' + (kind ? ' ' + kind : '');
  }
  function setSending(sending) {
    button.disabled = sending;
    button.innerHTML = sending ? '<span class="spinner" aria-hidden="true"></span>Sending…' : buttonLabel;
    form.setAttribute('aria-busy', String(sending));
    if (progress) progress.hidden = !sending;
  }

  const fields = [...form.children].filter(el => el !== status);
  const sent = document.createElement('div');
  sent.className = 'form-sent';
  sent.hidden = true;
  sent.setAttribute('tabindex', '-1');
  sent.innerHTML = '<p class="form-sent-title">✓ Got it, thanks!</p><p class="form-sent-text"></p>';
  form.appendChild(sent);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (button.disabled) return;
    let firstBad = null;
    for (const el of form.querySelectorAll('input, textarea, select')) {
      if (el.name === 'company_website') continue;
      const bad = !el.checkValidity();
      el.setAttribute('aria-invalid', bad ? 'true' : 'false');
      if (bad && !firstBad) firstBad = el;
    }
    if (firstBad) {
      say('Please fill in the highlighted fields.', 'error');
      firstBad.focus();
      return;
    }
    const token = (new FormData(form).get('cf-turnstile-response') || '').toString();
    if (!token) {
      say('Please complete the "verify you are human" check.', 'error');
      return;
    }
    const listing = field('listing').value.trim();
    const typed = listing.match(/remadebyai\.com\/apps\/([a-z0-9-]+)/i);
    const url = listingUrl || (typed ? `https://remadebyai.com/apps/${typed[1].toLowerCase()}/` : 'https://remadebyai.com/');
    const proof = field('proof').value.trim();
    const data = new FormData();
    data.set('name', field('name').value.trim());
    data.set('email', field('email').value.trim());
    data.set('app_name', `${field('kind').value === 'Removal' ? 'Removal' : 'Change'} request: ${listing}`.slice(0, 100));
    data.set('app_url', url);
    data.set('about', [
      `CHANGE OR REMOVAL REQUEST (not a new listing)`,
      `Request: ${field('kind').value}`,
      `From: ${field('role').value}`,
      `Listing: ${listing} (${url})`,
      `Proof link: ${proof || '(not given)'}`,
      '',
      field('details').value.trim(),
    ].join('\n'));
    data.set('company_website', field('company_website').value);
    data.set('cf-turnstile-response', token);
    setSending(true);
    say('Sending your request. This can take a few seconds…');
    try {
      const res = await fetch(endpoint, { method: 'POST', body: data });
      const out = await res.json().catch(() => ({}));
      if (res.ok && out.ok) {
        say('');
        sent.querySelector('.form-sent-text').textContent =
          `Your request about ${listing} reached us, so there's no need to send it again. A person reads every request, usually within a day or two, and we'll email you if we have a question.`;
        fields.forEach(el => { el.hidden = true; });
        sent.hidden = false;
        sent.focus({ preventScroll: true });
      } else {
        say(out.error || 'Something went wrong. Please email listings@remadebyai.com instead.', 'error');
      }
    } catch {
      say('Could not reach the server. Please email listings@remadebyai.com instead.', 'error');
    } finally {
      setSending(false);
      if (window.turnstile && widgetId !== null) window.turnstile.reset(widgetId);
    }
  });
})();
