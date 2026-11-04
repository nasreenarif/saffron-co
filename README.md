# Saffron Co.

English skincare storefront, business dashboard and React Native mobile app for a family business starting in Pakistan. Initial categories are face wash and serum. The current catalog uses temporary names, packaging artwork and prices. No formulations or safety claims have been invented.

## Local development

Continue development from `codex/customer-flow-fixes`, the owner's selected local version. See [the recorded foundation decision](docs/customer-validation.md#selected-development-foundation) before integrating the different account implementation on remote `main`.

Use Node 22.19+ and npm 10+. Run `npm install`, copy `apps/web/.env.example` to `apps/web/.env.local`, and run `npm run dev`. Open http://127.0.0.1:3100. The server binds to loopback by default. Development orders are saved in the Git-ignored `apps/web/.data/preview-store.json`; use fictional customer details.

Routes: storefront `/`, collection `/shop`, product pages `/products/[slug]`, checkout `/checkout`, customer tracking `/track`, help `/help`, policies `/policies`, staff login `/login`, dashboard `/admin`.

## Implemented

- Product search, filtering, price sorting, product pages, persistent web and mobile bags.
- Dashboard product creation/editing, photo URLs with packaging-art fallback, ingredient/direction/precaution fields, visibility and verification controls.
- Editable delivery fees, free-delivery threshold, support contact and business policies.
- Local development storage and a Supabase production adapter.
- Separate customer sign-up/sign-in, saved delivery addresses and owner-scoped order history, alongside staff password sign-in and server-verified staff authorization.
- Country-first delivery forms with Pakistan enabled initially and structured address fields ready for additional countries.
- Atomic PostgreSQL COD ordering with inventory locks, trusted prices, reviewed-total checks and idempotent retries.
- Order transitions, courier/tracking details, private customer tracking links, and stock restoration on cancellation.
- Transactional notification queue, Resend adapter, post-response dispatch, retry endpoint and audit events.
- Production checkout gates, no-index before launch, browser security headers and error pages.

The development dashboard is accessible locally for building/testing. Deployed administration requires an authenticated staff account. Production never falls back to local JSON mutations.

## Production setup

Follow [DEPLOYMENT.md](DEPLOYMENT.md). Supabase, hosting, email delivery, scheduler and monitoring are not provisioned yet. Apply all numbered migrations and optionally the starter seed. Set server secrets through the provider's environment controls.

Products start unapproved, with no ingredient text. The owner must enter supplier-verified information. Production ordering requires configured services, completed support/delivery/policies, the dashboard ordering switch, and `LAUNCH_APPROVED=true`.

COD is implemented. Online payments and automatic courier booking are not implemented. Courier fulfilment and payment collection must be arranged by the business. Database backups, hosting alerts and the retry scheduler must be configured at deployment.

## Mobile

`npm run mobile` starts Expo. Set `EXPO_PUBLIC_API_URL` to the website HTTPS origin for deployed use. For local phone testing, use a trusted LAN address and explicitly bind the development server to that interface. Do not expose the unauthenticated development dashboard to the internet.

The app shares the catalog, validation, price rules and checkout API. Cart contents persist with AsyncStorage. It links to order tracking and policies. Physical-device testing and signed Android/iOS builds remain required before distribution.

## Validation

- `npm test`: fifteen commerce/validation, transactional email and request-origin checks, including admin input validation, escaped HTML, order totals, private tracking, provider retry idempotency and development-only loopback aliases. The email tests use a fake transport and do not send mail.
- `npm run test:admin`: seven admin storage scenarios in an isolated temporary directory. Covers visibility, edits, stale inventory, validation, order transitions, cancellation and settings without changing your store data.
- `npm run test:admin:production`: after `npm run build`, starts a temporary production server and loopback fake Supabase service to check real route authentication/authorization, cookie flags, origin protection, validation and logout. Does not contact hosted services.
- `npm run test:browser`: customer browser scenarios against the running local development server, using an isolated Microsoft Edge session. Covers signup/sign-in from both `localhost` and `127.0.0.1` with real browser Origin headers, address save/edit/cancel/reload, failed saves, country rules, checkout and recovery from an account-loading failure. Fictional orders are cancelled; screenshots/traces and local test accounts stay ignored by Git.
- The browser suite also contains fourteen admin scenarios with isolated response fixtures, including product/settings/order forms, failed loads/saves, revoked access, unsaved edits, email failures, sign-out and mobile layout. See [admin validation](docs/admin-validation.md) for the boundaries of these checks.
- `node scripts/test-database.mjs`: migrations and seed in an isolated PGlite PostgreSQL engine; order totals, duplicate retries, stock rollback/restoration, product writes, approval checks, restricted RPC grants and notification claims.
- `node scripts/test-preview.mjs`: running local API integration checks; creates a fictional order and leaves it cancelled.
- `node scripts/test-security.mjs`: running-server origin, payload-size, tracking and scheduler access checks.
- Set `TEST_BASE_URL` and `TEST_PRODUCTION=true` to test a production-mode server's authentication and closed-launch behavior.
- `npm run typecheck`, `npm run build`, and `npm run export:android --workspace @saffron/mobile`.

Verified locally: web build, TypeScript, commerce/database/API/security tests, browser product editing and checkout, Android bundle compilation. Hosted Supabase authentication/email delivery, multi-connection PostgreSQL concurrency and physical mobile devices still need staging tests.

The website was updated to Next.js 16.4.5 on November 3, 2026. `npm audit --omit=dev --workspace @saffron/web` reports zero vulnerabilities. The mobile toolchain needs a separate current dependency review before native distribution; do not force major Expo/React Native downgrades as an automated fix.

## Structure

- `apps/web`: Next.js storefront, API and staff dashboard
- `apps/mobile`: Expo / React Native
- `packages/core`: shared commerce models, validation and PKR calculations (integer paisa)
- `supabase`: schema, transaction functions and unapproved starter catalog
- `scripts`: validation and seed generation
- `docs/ci.yml`: GitHub Actions workflow template; enable with appropriate repository workflow permissions

Customer data, credentials, build artifacts and local orders are excluded from Git.
