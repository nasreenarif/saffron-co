# Saffron Co.

English skincare storefront, business dashboard and React Native mobile app for a family business starting in Pakistan. Initial categories are face wash and serum. The current catalog uses temporary names, packaging artwork and prices. No formulations or safety claims have been invented.

## Hosting

[Open Saffron Co.](https://saffron-co-shop.netlify.app) · [Staff sign-in](https://saffron-co-shop.netlify.app/login)

The website is hosted on Netlify Free with Supabase, required staff MFA and restricted Resend testing. Checkout remains closed until products, policies and email delivery are approved. GitHub `main` automatically deploys application updates; local-only edits do not. Server credentials stay private, and the GitHub repository remains private. See [deployment details](DEPLOYMENT.md#current-hosting-status--november-4-2026).

## Local development

Continue development from `main`, which now contains the owner's selected local version and tested fixes. See [the recorded foundation decision](docs/customer-validation.md#selected-development-foundation) before reintroducing the alternative account implementation preserved in Git history.

Use Node 22.19+ and npm 10+. Run `npm install`, copy `apps/web/.env.example` to `apps/web/.env.local`, and run `npm run dev`. Open http://127.0.0.1:3100. The server binds to loopback by default. Development orders are saved in the Git-ignored `apps/web/.data/preview-store.json`; use fictional customer details.

Routes: storefront `/`, collection `/shop`, product pages `/products/[slug]`, checkout `/checkout`, customer tracking `/track`, help `/help`, policies `/policies`, staff login `/login`, dashboard `/admin`.

Set up the local owner account by running `npm run setup:admin` in your terminal. Enter the staff email and a unique 12–128 character password; password input is hidden. Then sign in at `/login`. There is no default password or public staff signup. Customer accounts never grant staff access, even if their email matches the owner. Password and session hashes are stored in Git-ignored `apps/web/.data/staff-accounts.json`. Sessions expire after one hour and logout invalidates them on the server. To recover a forgotten local password, stop the dev server and run `npm run setup:admin -- --reset`; it requires an explicit confirmation and revokes existing staff sessions. Production staff accounts are configured separately in Supabase.

## Implemented

- Product search, filtering, price sorting, product pages, persistent web and mobile bags.
- Dashboard product creation/editing, photo URLs with packaging-art fallback, ingredient/direction/precaution fields, visibility and verification controls.
- Editable delivery fees, free-delivery threshold, support contact and business policies.
- Local development storage and a connected Supabase PostgreSQL/Auth adapter.
- Separate customer sign-up/sign-in, saved delivery addresses and owner-scoped order history, alongside required authenticator-app MFA for staff, optional customer MFA, email confirmation links/codes and password recovery.
- Country-first delivery forms with Pakistan enabled initially and structured address fields ready for additional countries.
- Atomic PostgreSQL COD ordering with inventory locks, trusted prices, reviewed-total checks and idempotent retries.
- Order transitions, courier/tracking details, private customer tracking links, and stock restoration on cancellation.
- Transactional notification queue, Resend adapter, post-response dispatch, retry endpoint and audit events.
- Production checkout gates, no-index before launch, browser security headers and error pages.

The dashboard page, admin APIs and notification controls require authenticated staff in development and production. Development mode only selects local data storage; it never bypasses authentication. Unconfigured local staff login stays locked until the terminal setup command is completed. Production never uses local staff credentials or local JSON mutations.

## Connected account security

Set `SAFFRON_DEMO_MODE=false` to use Supabase, even during local development. Existing JSON development accounts are not uploaded. Create a new verified account for the connected database; there is no default admin password.

The default Supabase confirmation email uses a link. Signup links return to `/account/verify`, verify the provider token, then ask the user to sign in. Recovery links return to `/account/recover?scope=customer` or `scope=staff` and establish only a restricted recovery session. Authenticator verification is still required for accounts with MFA. Code entry is also supported if custom SMTP templates include an OTP. Tokens are removed from the URL immediately and never placed in local storage.

Admins must enroll an authenticator at first sign-in. Customer MFA is optional under Account security. An MFA-pending or recovery session cannot read protected account data or enter the dashboard. HTTP-only sessions expire after at most one hour; application session revocation prevents logout replay. Staff cannot remove their last authenticator through the application. Recovery after losing an authenticator requires an owner-verified support process; do not simply remove MFA on an unverified request.

Supabase's default email service only sends to project-team email addresses and has a low rate limit. The current free project requires custom SMTP to edit templates. This setup is for limited testing until a sending domain/provider is configured. Order emails use the separate Resend integration. Local Resend Free testing is connected with a Sending-access key and restricted to the Resend account email; a preview has a confirmed Delivered provider event. Supabase authentication email remains on its default service because the owner email differs from the Resend test recipient.

## Production setup

Follow [DEPLOYMENT.md](DEPLOYMENT.md). The free Supabase project `saffron-co` (Mumbai) is provisioned and connected to this checkout through ignored server environment values. Public hosting and a verified sending domain remain unconfigured. Resend testing is connected. Health checks, bounded email retries and a deployment-gated operations workflow are implemented; activate the workflow only after hosting is configured. Apply all numbered migrations and optionally the starter seed. Set server secrets through the provider's environment controls.

Products start unapproved, with no ingredient text. The owner must enter supplier-verified information. Production ordering requires configured services, completed support/delivery/policies, the dashboard ordering switch, and `LAUNCH_APPROVED=true`.

COD is implemented. Online payments and automatic courier booking are not implemented. Courier fulfilment and payment collection must be arranged by the business. Database backups, hosting alerts and the retry scheduler must be configured at deployment.

## Mobile

`npm run mobile` starts Expo. Set `EXPO_PUBLIC_API_URL` to the website HTTPS origin for deployed use. For local phone testing, use a trusted LAN address and explicitly bind the development server to that interface. Keep the development server private; production uses HTTPS and hosted authentication/storage.

The app shares the catalog, validation, price rules and checkout API. Cart contents persist with AsyncStorage. It links to order tracking and policies. Physical-device testing and signed Android/iOS builds remain required before distribution.

## Validation

- `npm test`: 31 commerce/validation, backup, operations, transactional email and request-origin checks, including admin input validation, escaped HTML, order totals, private tracking, provider retry idempotency and development-only loopback aliases. The email tests use a fake transport and do not send mail.
- `npm run test:admin`: seven admin storage scenarios in an isolated temporary directory. Covers visibility, edits, stale inventory, validation, order transitions, cancellation and settings without changing your store data.
- `npm run test:staff`: six isolated local staff scenarios covering setup validation, hashed credentials, forged/wrong tokens, expiry, logout replay, owner reset and concurrent sessions.
- `npm run test:admin:production`: after `npm run build`, starts a temporary production server and loopback fake Supabase service to check real route authentication/authorization, cookie flags, origin protection, validation and logout. Does not contact hosted services.
- `npm run test:browser`: starts its own loopback test server on port 3111 with temporary data, random staff credentials and an isolated Microsoft Edge session. Its 33 account, checkout and admin scenarios include real admin authentication, customer/staff isolation, protected mutations, logout replay, signup/sign-in from both loopback hostnames, address persistence, country rules and checkout. Customer order cleanup uses a separate authenticated staff API session. Temporary accounts/orders are removed after the run; screenshots/traces remain Git-ignored. The user's running store is not modified.
- The browser suite also contains fourteen admin scenarios with isolated response fixtures, including product/settings/order forms, failed loads/saves, revoked access, unsaved edits, email failures, sign-out and mobile layout. See [admin validation](docs/admin-validation.md) for the boundaries of these checks.
- `node scripts/test-database.mjs`: migrations and seed in an isolated PGlite PostgreSQL engine; order totals, duplicate retries, stock rollback/restoration, product writes, approval checks, restricted RPC grants and notification claims.
- `node scripts/test-preview.mjs` and `node scripts/test-customers.mjs`: optional running local API integration checks. Require `TEST_STAFF_COOKIE` for authorized order inspection/cleanup; set `TEST_BASE_URL` for the intended local instance. Prefer the isolated browser suite for routine validation.
- `node scripts/test-security.mjs`: running-server origin, payload-size, tracking and scheduler access checks.
- Set `TEST_BASE_URL` and `TEST_PRODUCTION=true` to test a production-mode server's authentication and closed-launch behavior.
- `npm run typecheck`, `npm run build`, and `npm run export:android --workspace @saffron/mobile`.

Verified locally: web build, TypeScript, commerce/database/API/security tests, browser product editing and checkout, Android bundle compilation. Live Supabase verification, saved addresses, staff MFA, password recovery and revoked sessions were also tested using a disposable account. Actual inbox delivery, hosted concurrent checkout, deployed-host behavior and physical mobile devices still need testing.

The website was updated to Next.js 16.4.5 on November 3, 2026. `npm audit --omit=dev --workspace @saffron/web` reports zero vulnerabilities. The mobile toolchain needs a separate current dependency review before native distribution; do not force major Expo/React Native downgrades as an automated fix.

## Structure

- `apps/web`: Next.js storefront, API and staff dashboard
- `apps/mobile`: Expo / React Native
- `packages/core`: shared commerce models, validation and PKR calculations (integer paisa)
- `supabase`: schema, transaction functions and unapproved starter catalog
- `scripts`: validation and seed generation
- `.github/workflows/ci.yml`: active website checks on main pushes and pull requests
- `.github/workflows/operations.yml`: health checks and email retries; inactive until the hosted URL and cron secret are configured

Customer data, credentials, build artifacts and local orders are excluded from Git.

For an explicit live authentication check, set `SAFFRON_LIVE_TEST=true` and run `node scripts/test-live-supabase.mjs`. It targets the configured Saffron Co. project, creates a disposable user, generates links without sending mail, verifies real database/auth/MFA behavior and removes that specific user in `finally`. Never run against another project without reviewing the guard. `node scripts/connect-supabase.mjs` opens a one-use loopback setup form for this project; it validates keys before writing ignored `.env.local`, and is not part of the deployed app.

Website operations, encrypted backups and the remaining release checks are documented in [docs/website-operations.md](docs/website-operations.md). Migration `0006_notification_reliability.sql` is applied to the connected project.
