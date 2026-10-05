# Saffron Co. deployment

The code contains a local development adapter and a Supabase production adapter. No accounts, email domain or live deployment have been provisioned. Product information and business policies need approval.

## Supabase

1. Create a project in the business owner's account. Keep database and service-role credentials private.
2. Apply migrations in numerical order from `supabase/migrations`. They create RLS-protected catalog/order/address tables, staff roles, inventory transactions, notification jobs, audit events and rate-limit storage.
3. Optionally run `supabase/seed.sql` for the starter catalog. Seed products are visible but unapproved. It does not overwrite existing products. Ingredient fields are intentionally empty.
4. Create/invite the owner's account in Supabase Authentication. Add its UUID to `public.staff` with role `owner` using the database console. Public signup does not grant staff access. Never expose the service-role key to a browser or mobile app.
5. Test login on staging. The server verifies the user with Supabase and checks staff membership on every admin request. Cookies are HttpOnly, SameSite Strict and Secure in production; sessions expire after at most one hour. Password resets and staff invitations are managed by the owner through Supabase.
6. Enable email confirmations in Supabase Authentication. Set the site URL to `SITE_URL`, and allow `${SITE_URL}/account/confirm` and `${SITE_URL}/account/reset-password` as redirects. Set the signup confirmation email link to `{{ .SiteURL }}/account/confirm?token_hash={{ .TokenHash }}&type=signup`. Set the email-change confirmation link to `{{ .SiteURL }}/account/confirm?token_hash={{ .TokenHash }}&type=email_change`. Set the password recovery email link to `{{ .ConfirmationURL }}`; the recovery redirect returns to `/account/reset-password` with its short-lived token in the URL fragment. After confirmation, the customer is signed in automatically. Customer accounts use a separate HttpOnly session cookie from staff accounts; customer signup never grants staff access. Password reset requests use a generic response so the page does not disclose whether an address has an account. Signed-in customers can change their password from the account profile after re-entering their current password. Account profile updates change name and WhatsApp phone immediately; email changes require the customer to confirm the link sent to the new address.

Saved delivery addresses are stored in `public.customer_addresses`, protected by RLS and server-side customer ownership checks. Customers can maintain up to 10 Pakistani delivery addresses and choose one default; checkout preselects that default. Address records cascade-delete with the auth account. Never grant browser clients service-role access.

## Website hosting

Use a Next.js-compatible Node host. On Vercel import the private repository, use root directory `apps/web`, enable access to files outside that root for the shared package, and install from the workspace root. Build with `npm run build --workspace @saffron/web` from the repository root, or `npm run build` if the host's working directory is `apps/web`. The output directory is Next.js's default. Verify the monorepo detection during the first deployment.

Set server environment values from `apps/web/.env.example`. Use the exact HTTPS origin for `SITE_URL`. Generate long random `ORDER_TRACKING_SECRET`, `WHATSAPP_ACTION_SECRET` (at least 32 characters), `META_WHATSAPP_VERIFY_TOKEN`, and `CRON_SECRET` values through the hosting provider's secrets interface. Keep the order-tracking secret stable: changing it invalidates emailed tracking links. Do not put secrets in Git or `NEXT_PUBLIC` variables.

Leave `LAUNCH_APPROVED=false` initially. Never set `SAFFRON_DEMO_MODE` on the deployed site; production ignores it regardless. The local file adapter is not used in production. Configure HTTPS and a real domain, hosting error alerts, request logs with sensitive-field redaction, and backup/restore procedures. Confirm that the reverse proxy overwrites forwarded client-IP headers; the application limiter depends on the trusted platform's forwarded IP.

## Email and retries

Create an email delivery account (Resend adapter included) and verify the sending domain. Set `RESEND_API_KEY` and `EMAIL_FROM`. Order changes enqueue durable notification jobs in the same database transaction. Next.js post-response work attempts delivery without making a saved order depend on email success. A provider idempotency key is attached to each job. The dashboard can process pending jobs.

## WhatsApp order confirmation

Create and configure a Meta WhatsApp Business Cloud API account and a production phone number. Set `META_WHATSAPP_ACCESS_TOKEN`, `META_WHATSAPP_PHONE_NUMBER_ID`, `META_WHATSAPP_APP_SECRET`, `META_WHATSAPP_VERIFY_TOKEN`, and `META_WHATSAPP_GRAPH_API_VERSION` using the values from Meta. Choose a currently supported Graph API version. Keep all of these server-only.

Create and get approval for a WhatsApp utility template named by `META_WHATSAPP_CONFIRM_TEMPLATE` (default `order_confirmation`). Its body should include one text placeholder for the order number and the template must have two quick-reply buttons, in order: **Confirm order** and **Cancel order**. Set `META_WHATSAPP_TEMPLATE_LANGUAGE` to the approved template language. The send request supplies the order number as body parameter 1 and signed quick-reply payloads for those buttons.

In the Meta app's webhook settings, use `https://${your-domain}/api/webhooks/whatsapp`, enter the same verify token as `META_WHATSAPP_VERIFY_TOKEN`, and subscribe to WhatsApp `messages`. Meta's POST signature is checked with `META_WHATSAPP_APP_SECRET`. Test GET verification, an approved template delivery, both button replies, a mismatched sender, a repeated webhook event and stock restoration on staging. The customer must opt in at checkout; disclose this transactional WhatsApp use in the store privacy policy. Staff approval queues the message. A valid customer cancellation atomically cancels the order and restores stock; the dashboard shows the customer's reply.

Email and WhatsApp results are tracked separately so retrying one failed channel does not resend a channel already recorded as delivered. Meta does not provide an idempotency guarantee for a message accepted by its API but lost before the application records success; rare duplicate messages remain possible during a network failure. Investigate failed notification jobs in the dashboard and hosting logs.

Configure a scheduler to GET `/api/notifications` with `Authorization: Bearer <CRON_SECRET>` periodically. The scheduler itself is not provisioned by this repository. Failed jobs retry up to five attempts, and timed-out processing leases can be recovered. Inspect failed jobs and hosting logs; after exhausting attempts, an operator should investigate before resetting attempts. Do not blindly resend old jobs: provider idempotency retention is limited. Test actual inbox delivery and failure recovery on staging.

## Launch approval

In the dashboard, replace concept imagery and product descriptions as needed. Enter supplier-verified ingredients, directions and precautions, then approve each sellable product. Hidden products cannot be ordered. Configure support contacts, delivery areas/timeframes, fees, returns, privacy and purchase terms. Check the actual policies with the business owner; the app does not generate legal promises.

Enable the dashboard's ordering setting and set `LAUNCH_APPROVED=true` only when database, email, WhatsApp, and fulfilment services are ready. Production orders require both gates and approved product details. Cash on delivery is the implemented method. Online payment collection is not implemented; it needs an approved merchant account and tested, signed callbacks. Courier labels/bookings are handled outside the app; staff enter courier and tracking numbers.

Before launch, test a complete order, duplicate submission, insufficient stock, cancellation, dispatch, customer tracking and notifications on the deployed staging environment. Test two simultaneous buyers against the same last stock unit on hosted PostgreSQL. Test unauthenticated/non-staff admin requests, backups and restoration. PGlite tests exercise SQL behavior but do not substitute for hosted concurrency and RLS integration testing.

## Mobile

Set `EXPO_PUBLIC_API_URL` to the deployed HTTPS website origin; this URL is public, never a secret key. Cart contents persist on the device. Checkout uses the same server pricing, stock and order rules. Test physical Android/iOS devices, offline/reconnect behavior, keyboard layout, secure transport and accessibility before distributing builds. Android Metro export is a compilation check, not a signed app build or app-store submission.

## Outstanding release dependencies

- Hosting, Supabase, sending domain, scheduler and monitoring must be configured and tested.
- Actual products, supplier labels, delivery process, contact details and policies remain business inputs.
- Review the mobile toolchain's dependency advisories before distributing native builds; do not force a major Expo downgrade as an automated fix.
- No online payment provider, automatic courier booking, live backup service or app-store release has been activated.
