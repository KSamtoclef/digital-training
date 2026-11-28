# Clef Digital Academy

An independent digital education platform owned and operated under the Clef Digital brand.

## Website

**New Cloudflare Pages project:** https://clef-digital-academy.pages.dev

- GitHub repo: `KSamtoclef/clef-digital-academy`
- Production branch: `main`
- Pages build output: `public`
- Project: `clef-digital-academy`
- Previous proof-of-concept Worker: `clef-digital-academy` under the original account workers.dev hostname; superseded by the separate `pages.dev` address.

## Current status

**PRELAUNCH.** The course sales page, catalog, mentorship page, member login interface, and admin interface are deployed. Server-side Paystack initialization, payment verification, webhook processing, access checks and email delivery have been coded. However, **Paystack secrets, transactional email, course Google Drive resource, and verified admin email are not configured**, so checkout and admin remain disabled. No successful live payment or end-to-end delivery has been tested.

## Offers

| Product | Price | Status |
| --- | ---: | --- |
| YouTube Automation self-paced video course | ₦5,000 | Prelaunch |
| Live YouTube Automation mentorship | ₦25,000 | Applications not yet open |

## Deployments

Cloudflare Pages is configured to deploy changes pushed to `main` from this GitHub repository. The `public/` directory is the project output. For local preview of the existing Workers build:

```sh
npm install
npm run dev
```

Do not use `npm run deploy` as the primary Pages deployment method: it targets the older Worker. Future backend APIs should use Cloudflare Pages Functions, and should require an independently isolated database and secure server-only configuration.

## Critical launch tasks

- [ ] Verify site deployment and brand/contact information.
- [x] Create independent D1 database and student/order/enrollment tables.
- [x] Add passwordless email login and administrator access checks (configuration still required).
- [x] Write Paystack initialization, transaction verification, signed webhook, and idempotent enrollment handlers (awaiting secret setup and testing).
- [ ] Configure a verified sending email domain, transactional receipts and login emails; test them.
- [ ] Link official Telegram channel and real course trailer.
- [ ] Configure restricted Google Drive access, explicitly granted to verified buyers.
- [ ] Define mentorship delivery, mentor, seats and application flow.
- [ ] Publish genuine privacy, terms and refund policies.
- [ ] Run live checkout and purchase-access end-to-end tests.
- [ ] Remove prelaunch mode, enable search indexing, launch ads only after everything works.

**No guaranteed earnings**: the first $1,000 is only an aspirational milestone, not a typical or promised outcome.

See [the checklist](docs/LAUNCH_CHECKLIST.md).

## Production setup

See [Paystack go-live guide](docs/GO_LIVE_PAYSTACK.md) for required Cloudflare secret names, webhook URL, staged QA testing and launch checks. Keep `CHECKOUT_ENABLED=false` until materials, verified email sending, payment checks and buyer access work end-to-end. No credentials belong in GitHub.
