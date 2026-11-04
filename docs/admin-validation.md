# Admin validation — November 3, 2026

The selected local version is now on `main`. The alternative account/WhatsApp implementation is preserved in Git history rather than combined with the selected account system.

## Bugs fixed

- Hidden products no longer appear in the local storefront catalog. Admin can still edit them, and checkout rejects them.
- Product saves include the stock value from when the editor opened. Local storage and PostgreSQL reject an existing-product save if stock changed or the comparison value is missing. This prevents an old admin form from undoing a purchase or another inventory edit. The PostgreSQL comparison occurs under the variant row lock.
- Settings normalize surrounding whitespace and reject policies containing only whitespace when enabling checkout. Malformed visibility/approval flags and image URLs are rejected.
- Failed saves, sign-outs and email-queue requests appear as errors instead of green success messages. Partial email failures show a retry warning.
- Initial load failures stop the loading indicator and allow a retry. Revoked access removes dashboard data. Expired sessions redirect to staff login.
- Settings refresh from the saved response. Product/settings edits warn before being discarded; confirmed refreshes restore saved values even if the refresh request fails. Controls are locked while saving.
- Order search has an empty state and no longer affects the Overview list. The value metric now accurately describes non-cancelled orders.
- Dispatch rejects missing/null/blank/oversized courier details; accepted details are trimmed. Completed/cancelled orders cannot be reopened, and cancellation restores stock once.
- Removed the development staff bypass. `/admin` checks the staff session on the server; admin read/write and notification APIs require it independently. Local staff uses a separate terminal-provisioned owner account with scrypt password hashes and hashed, expiring opaque sessions. Customer signup cannot create staff. Sign out revokes the server-side session and returns to staff login; reset revokes all old sessions. An unconfigured local owner account fails closed.

Product descriptions already persisted correctly; the regression test verifies this rather than claiming a fix.

## Test coverage

| Layer | Coverage |
| --- | --- |
| Shared tests | 15 commerce, admin-validation, email-content/provider-request and origin checks |
| Local staff | 6 isolated tests: unconfigured account, validation, hashed credentials, rejected password/tokens, expiry, logout replay, reset and concurrent sessions |
| Local admin adapter | 7 scenarios using isolated temporary storage: hidden products, persisted edits, invalid/duplicate product input, stale inventory, order lifecycle, repeated cancellation and invalid settings |
| PostgreSQL/PGlite | All four migrations, seed, stock/order atomicity, stale stock and missing comparison rejection, dispatch validation, terminal states, one-time notifications, audit-related writes and restricted RPC grants |
| Admin browser | 14 scenarios with fake API responses: loading/retry, 401/403, product create/edit/approval, failed saves, unsaved navigation, settings refresh, search, order lifecycle, queue errors/partial failures, sign-out, failed refresh, pending-save controls and mobile layout |
| Customer browser | 8 scenarios, including guest/signed-in checkout, address persistence, country restrictions, private tracking and signup/sign-in on both local hostnames |
| Staff authentication browser | 4 real-route scenarios: anonymous/forged access, customer/staff separation including matching emails, login persistence/cookie flags/origin protection/logout replay, and authorized settings updates |
| Production routes | Real built Next server with a loopback fake Supabase service: staff versus customer cookies, forged/expired tokens, non-staff login, Secure/HttpOnly/SameSite cookies, no-store responses, origin checks, validation, authorized settings save, queue access and logout revocation |
| Build | Web production build and web/mobile TypeScript checks |

Customer and admin UI browser checks watch for client exceptions and hydration warnings. Desktop/mobile screenshots are in ignored `artifacts/`. The browser runner starts a separate loopback server on port 3111 with its own build directory, temporary store and random staff credentials. Admin UI tests use response fixtures after real staff authentication; staff authentication tests use the actual routes. Customer cleanup uses a separate authenticated staff context. The user's accounts, catalog and orders are not used or altered; temporary test data is removed afterward.

## Deployment limits

These checks cover the scenarios above, not every possible device, network failure or concurrency interleaving. Supabase and an email sender are still unconfigured. Hosted Supabase authentication/RLS integration, simultaneous purchases on hosted PostgreSQL, and actual inbox delivery still require staging tests. Apply `0004_admin_write_guards.sql` before deploying this admin release. No live migration or deployment was performed here.
