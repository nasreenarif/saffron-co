# Customer-flow validation — November 3, 2026

This update was made against the local country-first account implementation (`e444363`). The remote `main` branch was found to contain a divergent implementation (`36f29fd`) with customer-auth/customer-addresses endpoints, password reset and WhatsApp notifications.

## Selected development foundation

The owner chose to continue with the current local version and subsequently requested merging it into `main`. The merge adopts the tested `codex/customer-flow-fixes` implementation through `b314723`, including customer-flow improvements, admin fixes and the local signup origin correction. Use `main` as the foundation for future work.

Both branches' commit histories are preserved. The alternative account system and WhatsApp features from `36f29fd` remain available in Git history, but are not part of the selected implementation. Its competing account endpoints and database migrations must not be combined with the current account system without a deliberate migration plan. Apart from this documentation update, the merged files match the tested `b314723` version exactly.

## Changes

- Saved addresses appear as readable cards immediately after successful saves and after reloading/signing back in. Editing can be cancelled; failed saves preserve the form and do not report success.
- Checkout preserves the saved recipient name, shows the signed-in account email as read-only, and offers a retry if account details cannot be loaded.
- Order emails include escaped HTML and plain text, item snapshots, delivery address, fees, total and the private tracking link. Event-specific dispatch/cancellation messages retain the existing durable notification queue and provider idempotency key.
- Mobile footer links have spacing and the brand stays on one line.
- Next.js updated from 16.3.8 to 16.4.5 after the dependency audit reported advisories. The web production dependency audit is now clear.

## Verified

- Ten commerce and email tests, using a fake email provider transport (no messages sent).
- Six isolated Edge browser scenarios: signup/password mismatch, address create/edit/cancel/reload/sign-in, failed save, signed-in checkout/order history, country restrictions, failed account loading/retry, plus guest homepage/shop/checkout/private tracking. The first account scenario checks the 390px mobile layout as well as desktop.
- No client exceptions or hydration mismatches in these isolated browser sessions. This does not reproduce browser extensions that modify HTML before React loads.
- Customer API account isolation and address persistence checks.
- Local checkout totals, retries, changed-payload rejection, stock limits, cancellation and restoration checks. The first run had an intermittent retry failure; a direct retry and three subsequent runs passed. Failure diagnostics and cleanup now preserve the error response and cancel fictional orders even if an assertion fails.
- PGlite migrations, atomic order behavior, restricted RPC grants, stock restoration and exclusive email-job claims.
- API origin/body-size/private-tracking/scheduler-access checks.
- Web and mobile TypeScript checks and the production web build.
- `npm audit --omit=dev --workspace @saffron/web`: zero vulnerabilities.

Screenshots and browser traces are in ignored `artifacts/`; fictional accounts/orders are confined to ignored local development data. Browser test orders are cancelled to restore stock.

## Local signup origin regression

Account creation from `http://localhost:3100` failed with HTTP 403 when `SITE_URL` was `http://127.0.0.1:3100`. The development origin check now accepts equivalent loopback hosts only when protocol and port match and local development mode is enabled. Production still requires the exact configured origin; unrelated origins and missing origins on customer mutations remain blocked.

Regression coverage includes real browser signup, session persistence, sign-out and sign-in from both local addresses without overriding the browser Origin header. Unit tests cover loopback aliases, unrelated hosts, ports, protocols, malformed origins and production restrictions. The temporary production server test also rejects the alternate loopback hostname for customer signup, even with the demo flag set.

## Still requires services or business input

Supabase and Resend environment values are not configured locally. Real signup verification, password delivery, transactional inbox delivery and hosted database behavior cannot be certified by these local checks. Configure and test them on staging, including the email retry scheduler, before launch. No live deployment or native-device test was performed in this update. Verified product details, fulfilment and policies remain launch prerequisites described in `DEPLOYMENT.md`.


## Supabase connection and security validation (November 3, 2026)

The selected Personal Repository checkout now uses the free Saffron Co. Supabase project in Mumbai. Migrations 0001-0005 and the unapproved starter catalog are installed. Server keys are stored only in ignored local environment configuration; local JSON accounts were not uploaded. Public requests cannot read the application-session table.

Implemented email verification links and OTP entry, resend and recovery forms, required staff authenticator MFA, optional customer MFA, recovery-only sessions, and durable logout revocation. The provider is configured for email confirmation, a minimum password length of 10, secure password changes and exact localhost callback URLs.

Validation includes the 26 existing browser scenarios plus five security-screen scenarios, 28 commerce/local-account/admin unit tests, production route integration tests against a local provider fixture, and PGlite migration/policy tests. Two runs against the real Supabase service verified unconfirmed-login rejection, email OTP and default-link confirmation, address persistence, TOTP enrollment/verification, restricted admin access, password recovery links, password replacement and logout replay denial. Each run used a disposable account that was deleted afterward. Admin-generated links did not send emails and are not evidence of inbox delivery. The user's separate owner email was subsequently confirmed and given the owner role. The owner completed Microsoft Authenticator enrollment and confirmed that the dashboard opened; the dedicated Supabase user and MFA endpoints both report a verified TOTP factor. The user-list endpoint can omit factors, so it is not used to conclude that MFA is missing.

Limits: default Supabase email is restricted to project-team recipients with a low sending limit. Custom SMTP and order-email delivery remain unconfigured because no sending domain is available. Hosted website tests, production checkout concurrency, physical mobile devices, backups and monitoring remain release work. No claim is made that every possible scenario or device has been tested.


## Resend test-mode preparation (November 4, 2026)

Added a one-recipient email test mode, a one-use loopback setup form, and an explicitly labelled order-email preview that does not create a database order. Other recipients are blocked rather than redirected. Test mode cannot satisfy the checkout launch gate. The setup key is stored only in ignored local configuration after provider acceptance.

Validation: 18 commerce/email/origin tests pass, including rejection before network access, sender configuration, launch restrictions, preview labelling, provider ID handling and retry idempotency. Web/mobile TypeScript checks and the production build pass. The running setup form rejects unknown URLs, mismatched Host/Origin headers and invalid keys; responses use no-store and a restrictive content security policy. These checks sent no email. Actual Resend account connection and delivery still require the owner to sign in and provide a Sending access key through the local form. No claim of provider acceptance or inbox delivery is made at this preparation stage.


## Resend connection and delivery (November 4, 2026)

Connected the owner's Resend Free account using a key restricted to Sending access. The API key is saved only in ignored local environment configuration, with `EMAIL_FROM=Saffron Co. <onboarding@resend.dev>` and a single test recipient. It is not committed. Checkout remains closed. The Resend account email is the owner's Gmail address, while the Supabase owner uses the previously verified Live address; Supabase authentication SMTP was deliberately left unchanged so owner verification/recovery mail remains supported.

The real browser submission revealed that `Referrer-Policy: no-referrer` turns the form navigation's Origin into null. Changed it to `same-origin` while retaining exact Origin and Host checks, a random one-use route, no-store responses and CSP. Verified a browser submission with an invalid key reaches validation without sending mail, then successfully submitted the approved key. Resend accepted one clearly marked fictional order preview and its dashboard reports Sent and Delivered on November 4 at 10:40 AM America/New_York. This confirms provider-reported delivery, not inbox placement or the user opening the email. No order, payment or stock changes were created.

The setup receipt and provider message ID remain in ignored `artifacts/resend-test.json`. The live website's catalog endpoint remains available. Public email delivery and Resend-based authentication emails require a verified domain (or a matching test account address); verification and mandatory staff MFA were not disabled. No paid plan or pay-as-you-go option was enabled.


## Website reliability work (November 4, 2026)

Implemented the launch checklist, private-page indexing headers, pre-launch sitemap gate, database health endpoint, protected scheduled-operations runner, encrypted backup/recovery tooling and active GitHub CI. Applied migration 0006 to the connected Supabase project and verified its schema plus the empty queue worker against the local website without sending email or placing orders.

Local validation: 28 commerce/email/operations/backup tests, 7 admin-store tests, 6 local-staff tests, all six migrations and notification retry/lease/recipient-isolation checks in PGlite, the production build, production route authentication/health tests and 33 isolated browser scenarios. Production website dependency audit reports zero advisories. These are bounded scenario checks; hosted concurrency and a full database restore still require deployment/credentials.
