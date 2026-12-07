// Pure helpers (no Workers-only imports), so they can be tested with plain Node.

export const FIELDS = [
  // [form name, label, required, max length]
  ['name', 'Your name', true, 100],
  ['email', 'Your email', true, 200],
  ['app_name', 'App name', true, 100],
  ['app_url', 'Website or download link', true, 500],
  ['replaces', 'What it replaces, or what kind of game it is', false, 200],
  ['source', 'Source code (if open source)', false, 500],
  ['maker', 'Who makes it', false, 200],
  ['screenshot', 'Screenshot link', false, 500],
  ['about', 'What it does', true, 4000],
  ['ai_how', 'How AI was used', true, 4000],
];

// Long text fields, written as their own paragraphs at the end of the email.
const LONG = ['about', 'ai_how'];
// Fields added after launch: an older copy of the page doesn't send them, so they're only
// required when the form actually has them (keeps old cached pages working).
const NEW_FIELDS = ['ai_how'];

// Bulk directory-submission services whose requests we never list (owner's pick, 2026-12-07).
// A match on the email domain (or a subdomain of it) is dropped quietly, like the honeypot.
export const BLOCKED_EMAIL_DOMAINS = ['pingcub.com'];

export function isBlockedSender(email, extra = '') {
  const domain = (email || '').toLowerCase().split('@')[1] || '';
  if (!domain) return false;
  const list = BLOCKED_EMAIL_DOMAINS.concat(extra.split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
  return list.some(d => domain === d || domain.endsWith('.' + d));
}

const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
const URL_RE = /^https?:\/\/[^\s]+$/i;

export function buildSubmission(form) {
  const data = {};
  const errors = [];
  for (const [key, label, required, max] of FIELDS) {
    const value = (form.get(key) || '').toString().replace(/\r\n?/g, '\n').trim();
    if (required && !value && (form.has(key) || !NEW_FIELDS.includes(key))) errors.push(`${label} is required.`);
    else if (value.length > max) errors.push(`${label} is too long (${max} characters at most).`);
    data[key] = value;
  }
  // Single-line fields must not carry newlines (they go into headers or one-line slots).
  for (const key of ['name', 'email', 'app_name', 'app_url', 'replaces', 'source', 'maker', 'screenshot']) data[key] = data[key].replace(/\s+/g, ' ');
  if (data.email && !EMAIL_RE.test(data.email)) errors.push('Please enter a valid email address.');
  if (data.app_url && !URL_RE.test(data.app_url)) errors.push('The website link should start with http:// or https://.');
  if (data.source && !URL_RE.test(data.source)) errors.push('The source code link should start with http:// or https://.');
  if (data.screenshot && !URL_RE.test(data.screenshot)) errors.push('The screenshot link should start with http:// or https://.');
  return { data, errors };
}

function encodeWord(text) {
  // RFC 2047 encoded-word, so names and subjects with any characters are header-safe.
  return /^[\x20-\x7e]*$/.test(text) && !/[=?"<>(),;:@\\]/.test(text)
    ? text
    : `=?UTF-8?B?${b64(text)}?=`;
}

function b64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function wrap76(s) { return s.replace(/.{1,76}/g, '$&\r\n').trimEnd(); }

export function buildBody(data) {
  const lines = ['New "List your app" request from remadebyai.com', ''];
  for (const [key, label] of FIELDS) {
    if (LONG.includes(key)) continue;
    lines.push(`${label}: ${data[key] || '(not given)'}`);
  }
  for (const [key, label] of FIELDS) {
    if (LONG.includes(key)) lines.push('', `${label}:`, data[key] || '(not given)');
  }
  lines.push('', '--', 'Reply to this email to answer the sender directly.');
  return lines.join('\n');
}

export function buildMime({ from, fromName, to, replyTo, replyName, data, domain, now = new Date(), id = crypto.randomUUID() }) {
  const subject = `List my app: ${data.app_name}`;
  const headers = [
    `From: ${encodeWord(fromName)} <${from}>`,
    `To: <${to}>`,
    `Reply-To: ${encodeWord(replyName)} <${replyTo}>`,
    `Subject: ${encodeWord(subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${id}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
  ];
  return headers.join('\r\n') + '\r\n\r\n' + wrap76(b64(buildBody(data))) + '\r\n';
}

export function json(body, status, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } });
}
