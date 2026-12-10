# Digital Training

Digital Training sells educational digital resources through a Cloudflare Pages storefront.

## Production

- Website: https://voicefornigeria.com
- Alternate storefront: https://digital-training.pages.dev
- Repository: `KSamtoclef/digital-training`
- Cloudflare Pages project: `digital-training`
- Production branch: `main`
- Output directory: `public`
- API: Cloudflare Pages Functions in `functions/`, with shared helpers in `lib/`
- Payments: Paystack, verified server-side before access is granted
- Purchase email: Resend using the verified `mail.voicefornigeria.com` sending domain
- Data: the existing `DB` D1 binding

## AI Digital Marketing guide

The storefront sells **The Complete Beginner’s Guide to AI Digital Marketing**, an **89-page PDF ebook by Digital Training**. The regular price is **₦10,000 (1,000,000 kobo)**. A fixed **80% discount to ₦2,000 (200,000 kobo)** runs through **10 December 2026, 11:59 p.m. Africa/Lagos**. At `2026-12-10T23:00:00.000Z` the storefront, catalog, reminders, and new checkouts switch to the regular price. The countdown never resets per visitor. Previously initialized promotional payments remain verifiable at their original order amount. The cover and guide use Digital Training branding; the seller’s lifestyle media are retained. The sales page makes no guaranteed earnings claims.

The product is distinct from older course purchases:

- Product ID: `ai-digital-marketing-guide-2026`
- Slug: `ai-digital-marketing-guide`
- Type: `ebook`
- Migration: `migrations/0012_ai_marketing_guide.sql`
- Regular-price migration: `migrations/0013_ai_guide_regular_price.sql` (apply after the offer-aware application deploys)

The migration creates a draft without a delivery URL. Activation requires setting the verified buyer-accessible PDF URL in the production `products` record and publishing that product. Keep the paid content and delivery URL out of this public source repository. Retire older products by changing their publication status, while retaining their records, orders, enrollments and delivery URLs for existing buyers.

## Delivery and verification

The checkout endpoint requires a published product and configured delivery destination. For the ebook it also requires transactional email configuration. Successful Paystack verification must match the order reference, amount, currency, buyer email, and live/test domain. Verified success creates an enrollment and queues a purchase email with a stable idempotency key. A locally failed initialization can recover after the provider confirms payment; refunded orders cannot be fulfilled.

`/api/access` verifies the payment before returning the buyer’s resource link. The purchase email contains the PDF link. The scheduled recovery endpoint also reconciles pending payments and retries queued or failed purchase emails. An outbox status of `sent` records provider acceptance; use Resend delivery events to confirm downstream delivery. A real paid checkout remains a separate production acceptance check.

Promotional checkout reminders require a published product and the buyer’s opt-in. Retiring the YouTube products stops their promotional reminders while preserving transaction reconciliation and purchase email retries. Existing lead follow-ups also stop when their original product is no longer published. Ad campaign state is managed separately; publishing this site does not resume advertising.

## Development and deployment

Changes pushed to `main` deploy through the existing Cloudflare Pages integration. Do not use `npm run deploy` for Pages: that script targets the legacy Worker configuration.

Run the focused server checks with:

```sh
node --test tests/guide-offer.test.mjs tests/purchase-delivery.test.mjs tests/checkout-callback.test.mjs tests/ads-tracking.test.mjs tests/recovery.test.mjs
```

Production secrets remain in Cloudflare. Never commit payment keys, mail keys, passwords or recovery-job credentials. Preserve existing bindings and runtime configuration during deployment.
