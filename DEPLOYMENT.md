# Saffron Co. deployment

The code contains a local development adapter and a Supabase production adapter. The free Saffron Co. Supabase project in Mumbai is connected locally, with migrations 0001 through 0006 applied. The Netlify Free website is published at https://saffron-co-shop.netlify.app, using the connected Supabase production adapter. A sending domain is not configured. Product information and business policies need approval.

## Supabase

1. Create a project in the business owner's account. Keep database and service-role credentials private.
2. Apply migrations in numerical order from `supabase/migrations`. They create RLS-protected catalog/order tables, staff roles, inventory transactions, notification jobs, audit events and rate-limit storage.
   Use migrations from `main`, which contains the selected local implementation. `0004_admin_write_guards.sql` must be applied with this admin release: it checks the editor's original stock under the database lock and rejects stale inventory updates, and validates dispatch details. Existing products must be reopened in the updated editor before saving. Do not mix migrations from the alternative account implementation preserved in Git history.
3. Optionally run `supabase/seed.sql` for the starter catalog. Seed products are visible but unapproved. It does not overwrite existing products. Ingredient fields are intentionally empty.
4. Customer accounts use Supabase Authentication with email confirmation. Add exact deployed `/account/verify`, `/account/recover?scope=customer` and `/account/recover?scope=staff` URLs to the provider's allowed redirect URLs, and configure a verified email sender before enabling public sign-up. Customer profiles and orders are owner-scoped; public sign-up does not grant staff access.
5. Create/invite the owner's account in Supabase Authentication. Add its UUID to `public.staff` with role `owner` using the database console. Never expose the service-role key to a browser or mobile app.
6. Test customer sign-up, email confirmation, sign-in, saved addresses, guest checkout and signed-in checkout on staging. Test staff login and mandatory authenticator enrollment separately. Migration 0005 adds private, revocable application sessions and requires AAL2 for staff RLS policies. Customer MFA is optional, but once enabled it is enforced before private data is returned. Cookies are HttpOnly and Secure in production (customer SameSite Lax, staff SameSite Strict); sessions expire after at most one hour.

## Website hosting

Use a Next.js-compatible Node host. On Vercel import the private repository, use root directory `apps/web`, enable access to files outside that root for the shared package, and install from the workspace root. Build with `npm run build --workspace @saffron/web` from the repository root, or `npm run build` if the host's working directory is `apps/web`. The output directory is Next.js's default. Verify the monorepo detection during the first deployment.

On a conventional Node host, use `npm run start:hosted --workspace @saffron/web` from the repository root and set the provider's `PORT`. This command binds to the host interface; keep the normal local development command on loopback. Verify the chosen hosting plan permits business use.

Set server environment values from `apps/web/.env.example`. Use the exact HTTPS origin for `SITE_URL`. Generate long random `ORDER_TRACKING_SECRET` and `CRON_SECRET` values through the hosting provider's secrets interface. Keep the order-tracking secret stable: changing it invalidates emailed tracking links. Do not put secrets in Git or NEXT_PUBLIC variables.

Leave `LAUNCH_APPROVED=false` initially. Never set `SAFFRON_DEMO_MODE` on the deployed site; production ignores it regardless. The local file adapter is not used in production. Configure HTTPS and a real domain, hosting error alerts, request logs with sensitive-field redaction, and backup/restore procedures. Confirm that the reverse proxy overwrites forwarded client-IP headers; the application limiter depends on the trusted platform's forwarded IP.

## Current hosting status — November 4, 2026

- Public website: https://saffron-co-shop.netlify.app. Staff login: https://saffron-co-shop.netlify.app/login. Netlify Free project `saffron-co-shop` deploys `main` from the private `nasreenarif/saffron-co` repository. No paid plan or add-on was activated; branch/PR previews remain private.
- The first successful [production deployment](https://app.netlify.com/projects/saffron-co-shop/deploys/6aeb691d75ecebcc5f40034a) followed an explicit `AWS_LAMBDA_JS_RUNTIME=nodejs22.x` setting and a fresh deployment. Keep this public runtime setting in Netlify's environment UI; Netlify does not read it from `netlify.toml`. The build also uses Node 22.19.0. Earlier upload attempts returned a Netlify HTTP 500; no application runtime workaround or security bypass was needed.
- Existing Supabase, Resend, tracking and scheduler values are saved as production-only server environment variables, absent from branch/PR preview contexts and Git. `LAUNCH_APPROVED=false`, `AUTH_EMAIL_READY=false`, and the restricted Resend recipient remain in force. This is a publicly accessible prelaunch website, not an approved sales launch.
- Supabase's default Site URL is now the hosted HTTPS origin. All three exact hosted verification/customer-recovery/staff-recovery callbacks and the three existing local callbacks are allowed. The owner confirmed successful hosted staff sign-in and Microsoft Authenticator verification.
- GitHub [website checks passed for application commit 5222b72](https://github.com/nasreenarif/saffron-co/actions/runs/41870436526): 31 unit tests, 7 admin tests, 6 staff tests, database tests, production build/type checks, production auth routes and all 33 browser scenarios.
- Hosted checks passed: database health, all public pages, six catalog products, customer anonymity, staff/admin/scheduler authorization, cross-origin mutation rejection, closed checkout, robots/sitemap launch gates, nine public JavaScript assets, and absence of private service values in the checked public assets. Browser checks verified bag add/increase/remove, persistence after reload, totals, Pakistan address fields and the disabled order button. No test order or account was created.
- GitHub `SAFFRON_SITE_URL` and private `SAFFRON_CRON_SECRET` are configured. The operations check succeeded directly against the hosted application with zero notifications sent; the scheduled workflow runs at minutes 17 and 47. See its [runs](https://github.com/nasreenarif/saffron-co/actions/workflows/operations.yml) for current status.

Push application changes to `main` to trigger Netlify's automatic deployment; edits kept only on this computer are not deployed. WordPress portfolio synchronization is separate. Domain verification, public authentication email, product approval, business policies, fulfilment, and the final sales-launch checklist remain outstanding.

## Netlify Free deployment

The repository includes `netlify.toml` for the existing Next.js website. Import `nasreenarif/saffron-co`, select `apps/web` (not the Expo mobile workspace), leave the base directory at the repository root, and use `npm run build --workspace @saffron/web` with publish directory `apps/web/.next`. The standard Next.js adapter is enabled; do not export the website as static HTML. Use Node 22.19.0 and retain the Free plan without paid add-ons.

Set the production site's exact HTTPS `SITE_URL`, `TRUSTED_PROXY=netlify`, and the existing server-only Supabase, Resend, tracking and scheduler environment values in Netlify. Keep `LAUNCH_APPROVED=false`, `AUTH_EMAIL_READY=false` and the Resend test-recipient restriction. Never upload the raw checkout, `.env.local`, backups, or secret keys as public assets. Scope production credentials to production deployments; untrusted preview builds must not receive them. Netlify secret scanning stays enabled. The configuration exempts only public settings (provider name, public website/database URLs, sender label and launch flags) from value matching; API keys, tracking keys, scheduler secrets and the private test recipient remain scanned.

Netlify's synchronous functions have a 60-second limit. Notification calls share a 45-second deadline from the order/admin request start, and abort slow database/provider work before the host terminates the invocation. Unfinished jobs retain their recoverable database leases and provider idempotency keys. The scheduler and manual processing can retry them; a host timeout cannot roll back a saved order. Rate limits use Netlify's connection-IP header and ignore visitor-supplied forwarding headers from unrelated providers.

Before sharing the URL: add the exact deployed confirmation/recovery callbacks in Supabase, retaining local callbacks; verify health, account cookies, protected admin endpoints, catalog/cart and closed checkout. Configure the existing GitHub operations workflow with the site URL and private scheduler secret after the deployment passes. The free subdomain does not verify a sending domain for Resend. No card or paid plan is needed, but sites can pause when free credits are exhausted.

## Authentication emails

The connected project uses Supabase's default email-link templates; template editing is locked until custom SMTP is configured. Do not promise OTP codes in the default emails. The application supports both provider links and optional OTP entry. Default email delivery is restricted to project-team addresses with a low rate limit, so it is unsuitable for public customer signup.

The default site URL is `https://saffron-co-shop.netlify.app`. The three exact HTTPS callbacks and the three `http://localhost:3100` callbacks remain allowed for hosted and local development. Keep email confirmation enabled, minimum password length 10, and secure password change enabled. TOTP is available on the free plan. Do not enable extra providers or anonymous accounts without implementing and testing their flows.

When a domain is available, configure custom SMTP in Supabase for authentication email. Order notification delivery is configured separately below. Test confirmation, expiration, resend throttling, password reset and actual inbox delivery with the final sender. Never use admin-generated links as evidence that an email was delivered.

## Email and retries

Confirmation messages include the purchased items, quantities, delivery address, delivery fee, total, cash-on-delivery instructions and a private tracking link in HTML and plain text. The local development adapter never sends mail. `npm test` verifies email content and provider requests with a fake transport; real inbox delivery still requires the setup below and a staging test.

Resend Free is connected locally and on Netlify for one-recipient testing; see the restricted testing section below. For customer delivery, verify a sending domain. Set `RESEND_API_KEY` and `EMAIL_FROM`. Order changes enqueue durable notification jobs in the same database transaction. Next.js post-response work attempts delivery without making a saved order depend on email success. A provider idempotency key is attached to each job. The dashboard can process pending jobs.

Configure a scheduler to GET `/api/notifications` with `Authorization: Bearer <CRON_SECRET>` periodically. The gated GitHub Actions operations workflow is included. Configure `SAFFRON_SITE_URL` as a repository variable and `SAFFRON_CRON_SECRET` as a repository secret only after deployment; it checks health and processes retries twice hourly. It remains inactive while no URL is configured. GitHub schedules can be delayed and do not replace immediate post-order delivery. Failed jobs retry up to five attempts with delays of 2, 4, 8 and 16 minutes. Expired processing leases can be recovered. A 23-hour retry window avoids resending after the provider's 24-hour idempotency retention. Batch size is three, and stale workers cannot overwrite a newer attempt. Exhausted or expired jobs require manual review. Inspect failed jobs and hosting logs; after exhausting attempts, an operator should investigate before resetting attempts. Do not blindly resend old jobs: provider idempotency retention is limited. Test actual inbox delivery and failure recovery on staging.

## Launch approval

In the dashboard, replace concept imagery and product descriptions as needed. Enter supplier-verified ingredients, directions and precautions, then approve each sellable product. Hidden products cannot be ordered. Configure support contacts, delivery areas/timeframes, fees, returns, privacy and purchase terms. Pakistan is the only enabled delivery country initially; additional country rules are present but must be reviewed before enabling them. Check the actual policies with the business owner; the app does not generate legal promises.

Enable the dashboard's ordering setting and set `AUTH_EMAIL_READY=true` after real signup/recovery delivery tests, and set `LAUNCH_APPROVED=true` only when services and fulfilment are ready. Production orders require both gates and approved product details. Cash on delivery is the implemented method. Online payment collection is not implemented; it needs an approved merchant account and tested, signed callbacks. Courier labels/bookings are handled outside the app; staff enter courier and tracking numbers.

Before launch, test a complete order, duplicate submission, insufficient stock, cancellation, dispatch, customer tracking and notifications on the deployed staging environment. Test two simultaneous buyers against the same last stock unit on hosted PostgreSQL. Test unauthenticated/non-staff admin requests, backups and restoration. PGlite tests exercise SQL behavior but do not substitute for hosted concurrency and RLS integration testing.

## Mobile

Set `EXPO_PUBLIC_API_URL` to the deployed HTTPS website origin; this URL is public, never a secret key. Cart contents persist on the device. Checkout uses the same server pricing, stock and order rules. Test physical Android/iOS devices, offline/reconnect behavior, keyboard layout, secure transport and accessibility before distributing builds. Android Metro export is a compilation check, not a signed app build or app-store submission.

## Outstanding release dependencies

- Netlify Free hosting, hosted access checks and operations scheduling are configured. A verified sending domain, public SMTP delivery tests and full hosted sales-flow testing still need completion. Supabase is connected; the owner email is verified, its owner role is assigned, and its TOTP authenticator is verified. The owner has confirmed successful dashboard access. A Resend order-email preview was delivered to the configured test recipient. Broader inbox delivery still requires a verified sender.
- Actual products, supplier labels, delivery process, contact details and policies remain business inputs.
- Review the mobile toolchain's dependency advisories before distributing native builds; do not force a major Expo downgrade as an automated fix.
- No online payment provider, automatic courier booking, live backup service or app-store release has been activated.

## Resend testing without a domain

Run `npm run setup:email` and open the private loopback URL printed by the script. Use a Resend Free account and a Sending access API key. Enter the exact Resend account email in the local form, not in chat. The form sends one explicitly marked fictional order preview using the real email template and Resend API, then writes the key to ignored `apps/web/.env.local` only after Resend accepts the message. It retains the first ignored `.env.local.pre-resend` backup. The form is single-use and expires after 30 minutes. No real order, payment or stock change is created.

Configuration uses `EMAIL_FROM=Saffron Co. <onboarding@resend.dev>` and `EMAIL_TEST_RECIPIENT=<Resend account email>`. The adapter blocks other order recipients before calling Resend; it never redirects private customer messages to the test mailbox. Invalid configuration is rejected before claiming queue jobs. Jobs for other recipients remain unclaimed; do not run a real customer queue in test mode. The local JSON development adapter still sends no mail.

The test sender and any configured test-recipient restriction prevent public checkout even if `LAUNCH_APPROVED` is accidentally enabled. Keep launch approval false. Provider acceptance is not proof of inbox delivery: check Resend's delivery event and the recipient's inbox/spam folder. The local receipt in ignored `artifacts/resend-test.json` contains the provider ID, recipient and acceptance time, never the API key. Hosted order links use the configured HTTPS site origin; local preview links use the local environment setting.

Authentication is configured separately in Supabase; this script does not alter its SMTP or verification/MFA settings. Before configuring Resend SMTP, validate delivery to the same account email. The documented SMTP settings are host `smtp.resend.com`, port `465`, username `resend`, password the sending API key, sender `onboarding@resend.dev`. Without a verified domain, customer addresses other than the Resend account email are unsupported. Do not disable email confirmation or MFA to work around that restriction.

After buying a domain, verify it in Resend, change `EMAIL_FROM` to the verified sender, clear `EMAIL_TEST_RECIPIENT`, update Supabase SMTP, and test real delivery before enabling public signup/checkout. The Resend Free transactional plan currently permits 3,000 emails per month, at most 100 per day; authentication and order messages from the same Resend account share its allowance. See [Resend test-domain restrictions](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain), [SMTP setup](https://resend.com/docs/send-with-supabase-smtp), and [pricing](https://resend.com/pricing).

See [website operations](docs/website-operations.md) for backup preparation, monitoring and recovery. Backup tooling is tested with fictional data; a real database export and restore drill remain pending the direct database credentials.
