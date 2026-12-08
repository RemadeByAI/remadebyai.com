# RemadeByAI forms Worker

Receives the "List your app" form on remadebyai.com and emails each request to
`listings@remadebyai.com`, sent from `forms@remadebyai.com` through Cloudflare
Email Service. Cloudflare Turnstile keeps bots out, and a hidden honeypot field
catches simple spam scripts. No dependencies.

- `src/index.js`: the Worker (CORS, Turnstile check, sending).
- `src/lib.js`: field rules and the email itself (plain text, UTF-8).
- `wrangler.toml`: name, route (`forms.remadebyai.com`), the `send_email` binding and settings.

The site side is `contact.js` plus the `#list-form` form in `index.html`. The form
stays hidden, and the email button stays the only way in, until the form's
`data-endpoint` and `data-sitekey` attributes are both filled in.

## Current setup (2026-12-07, RemadeByAI Cloudflare account)

Moved out of the InCloseMail Cloudflare account on 2026-12-07 (one Cloudflare account per app).
- remadebyai.com DNS is on Cloudflare in the RemadeByAI account (registration stays at Namecheap; nameservers dom/sloan.ns.cloudflare.com). All records are DNS only (grey cloud) so GitHub Pages and Microsoft 365 work as before. Email Routing (receiving) is NOT enabled on remadebyai.com and must stay off: it would replace the M365 MX.
- Sending: remadebyai.com onboarded for Cloudflare Email Sending (its records live under `cf-bounce.remadebyai.com`). `listings@remadebyai.com` is a verified destination address (needed on the Workers Free plan).
- Turnstile widget "RemadeByAI list your app form", hostnames remadebyai.com + www, Managed. Site key `0x4AAAAAAGlIXxkHjHzYB9Fp` (public, in `partials/list.html`).
- Worker `remadebyai-forms` (dashboard single-file build of `src/`), `MAILER` send_email binding, the four vars from `wrangler.toml`, secret `TURNSTILE_SECRET` (set by the owner). Custom domain `forms.remadebyai.com`; also remadebyai-forms.remadebyai.workers.dev.

## Old setup (2026-11-22 to 2026-12-07, InCloseMail account, to be removed)

Done in the Cloudflare dashboard (account Cloudflare@inclosemail.com):
- Email Routing was already on for enclosemail.com (it also serves the InCloseMail feedback Workers).
- Turnstile widget "RemadeByAI list your app form", hostname remadebyai.com, Managed. Site key `0x4AAAAAAGMW_dR9wSC3lXnE` (public, set in index.html).
- Worker `remadebyai-forms` deployed from the dashboard editor (single-file build of `src/`), with the `MAILER` Email Service binding and the four plain-text vars from `wrangler.toml`. Custom domain `forms.enclosemail.com`. Also on remadebyai-forms.silent-math-ce11.workers.dev.
- `listings@remadebyai.com` added as an Email Routing destination address; stays Pending until someone clicks the link Cloudflare emails to it.
- Owner adds the `TURNSTILE_SECRET` secret by hand (Worker > Settings > Variables and secrets > Add > Secret).

Redeploying with `npx wrangler deploy` from this folder also works; it uses the same names.

## One-time Cloudflare setup

1. **Email Routing on enclosemail.com:** Cloudflare dashboard > enclosemail.com >
   Email > Email Routing > enable. Cloudflare adds its MX and SPF records to
   enclosemail.com (fine as long as enclosemail.com receives no other mail).
2. **Verify the recipient:** Email Routing > Destination addresses > add
   `listings@remadebyai.com` and click the link in the email Cloudflare sends.
   The mailbox must exist in Microsoft 365 first.
3. **Turnstile:** dashboard > Turnstile > Add widget, hostname `remadebyai.com`,
   mode Managed. Keep the site key (public) and secret key (private).
4. **Deploy the Worker** from this folder:
   ```
   npx wrangler login
   npx wrangler deploy
   npx wrangler secret put TURNSTILE_SECRET   # paste the Turnstile secret key
   ```
   `wrangler deploy` also creates the `forms.enclosemail.com` custom domain.
5. **Turn the form on:** in `index.html`, set
   `data-endpoint="https://forms.enclosemail.com/submit"` and
   `data-sitekey="<Turnstile site key>"`, run `node build.js`, commit and push.

## Testing locally

```
printf 'TURNSTILE_SECRET=1x0000000000000000000000000000000AA\n' > .dev.vars
npx wrangler dev --var ALLOWED_ORIGINS:http://localhost:8765
```

Local sends are written to `.wrangler/tmp/email/` as .eml files instead of being
delivered. Turnstile's test site key is `1x00000000000000000000AA`.
`TURNSTILE_VERIFY_URL` can point the check at a local stub when
challenges.cloudflare.com is unreachable.

## Blocked senders (2026-12-07)

`BLOCKED_EMAIL_DOMAINS` in `src/lib.js` lists bulk directory-submission services
(first: `pingcub.com`, which sent 10 paid AI-tool requests on 2026-12-07). A request
whose email is on that domain or a subdomain gets the normal "thanks" reply but
sends no email. An optional comma-separated `BLOCKED_EMAIL_DOMAINS` Worker variable
adds more domains without a code change.
