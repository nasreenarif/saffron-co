# Saffron Co.

English skincare storefront, business dashboard and React Native mobile app for a family business starting in Pakistan. Initial categories are face wash and serum. The current catalog uses temporary names, packaging artwork and prices. No formulations or safety claims have been invented.

## Local development

Use Node 22.19+ and npm 10+. Run `npm install`, copy `apps/web/.env.example` to `apps/web/.env.local`, and run `npm run dev`. Open http://127.0.0.1:3100. The server binds to loopback by default. Development orders are saved in the Git-ignored `apps/web/.data/preview-store.json`; use fictional customer details.

Routes: storefront `/`, collection `/shop`, product pages `/products/[slug]`, checkout `/checkout`, customer account `/account`, email confirmation `/account/confirm`, password reset `/account/reset-password`, customer tracking `/track`, help `/help`, policies `/policies`, staff login `/login`, dashboard `/admin`.

## Implemented

- Product search, filtering, price sorting, product pages, persistent web and mobile bags.
- Dashboard product creation/editing, photo URLs with packaging-art fallback, ingredient/direction/precaution fields, visibility and verification controls.
- Editable delivery fees, free-delivery threshold, support contact and business policies.
- Local development storage and a Supabase production adapter.
- Staff password sign-in, server-verified staff authorization, secure production cookies, origin checks, payload limits and rate limiting.
- Optional customer accounts with verified email sign-up, automatic sign-in after confirmation, secure server-side sessions, editable profile, up to 10 saved delivery addresses with a default address, checkout autofill, order history, generic-response password recovery, and reauthenticated password changes from the profile. Guest checkout remains available.
- Atomic PostgreSQL COD ordering with inventory locks, trusted prices, reviewed-total checks and idempotent retries.
- Order transitions, courier/tracking details, private customer tracking links, and stock restoration on customer or staff cancellation.
- Order-placement email containing the order number, plus an approved WhatsApp Cloud API template with confirm/cancel actions after staff approval. Signed webhooks check the sender and action, apply the response once, and audit it.
- Transactional notification queue with per-channel delivery tracking, Resend email, WhatsApp Cloud API, post-response dispatch, retry endpoint and audit events.
- Production checkout gates, no-index before launch, browser security headers and error pages.

The development dashboard is accessible locally for building/testing. Deployed administration requires an authenticated staff account. Production never falls back to local JSON mutations.

## Production setup

Follow [DEPLOYMENT.md](DEPLOYMENT.md). Supabase, hosting, email delivery, WhatsApp Business, scheduler and monitoring are not provisioned yet. Apply all four migrations and optionally the starter seed. Set server secrets through the provider's environment controls.

Products start unapproved, with no ingredient text. The owner must enter supplier-verified information. Production ordering requires configured database, email and WhatsApp services, completed support/delivery/policies, the dashboard ordering switch, and `LAUNCH_APPROVED=true`.

COD is implemented. Online payments and automatic courier booking are not implemented. Courier fulfilment and payment collection must be arranged by the business. Customer sign-up requires verified email; customers are signed in automatically after confirmation. Checkout asks for consent to order-related WhatsApp updates. Database backups, hosting alerts and the retry scheduler must be configured at deployment.

## Mobile

`npm run mobile` starts Expo. Set `EXPO_PUBLIC_API_URL` to the website HTTPS origin for deployed use. For local phone testing, use a trusted LAN address and explicitly bind the development server to that interface. Do not expose the unauthenticated development dashboard to the internet.

The app shares the catalog, validation, price rules and checkout API. Cart contents persist with AsyncStorage. It links to order tracking and policies. Native checkout currently remains guest-only; customer account sign-in should be added with secure device token storage before enabling native accounts. Physical-device testing and signed Android/iOS builds remain required before distribution.

## Validation

- `npm test`: seven shared commerce/validation tests.
- `node scripts/test-database.mjs`: migrations and seed in an isolated PGlite PostgreSQL engine; order totals, duplicate retries, account-linked orders, customer address ownership/defaulting, stock rollback/restoration, WhatsApp confirm/cancel idempotency, product writes, approval checks, restricted RPC grants and notification claims.
- `node scripts/test-preview.mjs`: running local API integration checks; creates a fictional order and leaves it cancelled.
- `node scripts/test-security.mjs`: running-server origin, payload-size, tracking and scheduler access checks.
- Set `TEST_BASE_URL` and `TEST_PRODUCTION=true` to test a production-mode server's authentication and closed-launch behavior.
- `npm run typecheck`, `npm run build`, and `npm run export:android --workspace @saffron/mobile`.

Verified locally: web build, TypeScript, commerce/database/API/security tests, browser product editing and checkout, Android bundle compilation. Hosted Supabase authentication/email delivery, multi-connection PostgreSQL concurrency and physical mobile devices still need staging tests.

Production website dependency audit: zero reported vulnerabilities on October 3, 2026. The full workspace audit reports 23 findings in the mobile toolchain dependency tree (7 moderate, 16 high). Review upstream fixes before native distribution; the suggested automatic fix downgrades Expo/React Native across major versions and was not applied.

## Structure

- `apps/web`: Next.js storefront, API and staff dashboard
- `apps/mobile`: Expo / React Native
- `packages/core`: shared commerce models, validation and PKR calculations (integer paisa)
- `supabase`: schema, transaction functions and unapproved starter catalog
- `scripts`: validation and seed generation
- `docs/ci.yml`: GitHub Actions workflow template; enable with appropriate repository workflow permissions

Customer data, credentials, build artifacts and local orders are excluded from Git.
