# Admin validation — November 3, 2026

The selected local version remains the foundation on `codex/customer-flow-fixes`. The separate account/WhatsApp implementation on remote `main` was not merged.

## Bugs fixed

- Hidden products no longer appear in the local storefront catalog. Admin can still edit them, and checkout rejects them.
- Product saves include the stock value from when the editor opened. Local storage and PostgreSQL reject an existing-product save if stock changed or the comparison value is missing. This prevents an old admin form from undoing a purchase or another inventory edit. The PostgreSQL comparison occurs under the variant row lock.
- Settings normalize surrounding whitespace and reject policies containing only whitespace when enabling checkout. Malformed visibility/approval flags and image URLs are rejected.
- Failed saves, sign-outs and email-queue requests appear as errors instead of green success messages. Partial email failures show a retry warning.
- Initial load failures stop the loading indicator and allow a retry. Revoked access removes dashboard data. Expired sessions redirect to staff login.
- Settings refresh from the saved response. Product/settings edits warn before being discarded; confirmed refreshes restore saved values even if the refresh request fails. Controls are locked while saving.
- Order search has an empty state and no longer affects the Overview list. The value metric now accurately describes non-cancelled orders.
- Dispatch rejects missing/null/blank/oversized courier details; accepted details are trimmed. Completed/cancelled orders cannot be reopened, and cancellation restores stock once.
- Local staff sign-in without Supabase returns a useful setup message. The development workspace has a Leave dashboard action; production still requires authenticated staff.

Product descriptions already persisted correctly; the regression test verifies this rather than claiming a fix.

## Test coverage

| Layer | Coverage |
| --- | --- |
| Shared tests | 11 commerce, admin-validation and email-content/provider-request checks |
| Local admin adapter | 7 scenarios using isolated temporary storage: hidden products, persisted edits, invalid/duplicate product input, stale inventory, order lifecycle, repeated cancellation and invalid settings |
| PostgreSQL/PGlite | All four migrations, seed, stock/order atomicity, stale stock and missing comparison rejection, dispatch validation, terminal states, one-time notifications, audit-related writes and restricted RPC grants |
| Admin browser | 14 scenarios with fake API responses: loading/retry, 401/403, product create/edit/approval, failed saves, unsaved navigation, settings refresh, search, order lifecycle, queue errors/partial failures, sign-out, failed refresh, pending-save controls and mobile layout |
| Customer browser | 6 existing scenarios, including guest/signed-in checkout, address persistence, country restrictions and private tracking |
| Production routes | Real built Next server with a loopback fake Supabase service: staff versus customer cookies, forged/expired tokens, non-staff login, Secure/HttpOnly/SameSite cookies, no-store responses, origin checks, validation, authorized settings save, queue access and logout revocation |
| Build | Web production build and web/mobile TypeScript checks |

Browser checks watch for client exceptions and hydration warnings. Desktop/mobile screenshots are in ignored `artifacts/`. Admin UI tests use fixtures and adapter tests use temporary storage; they do not alter the user's catalog or policies. Customer regression orders remain cancelled in the local development store.

## Deployment limits

These checks cover the scenarios above, not every possible device, network failure or concurrency interleaving. Supabase and an email sender are still unconfigured. Hosted Supabase authentication/RLS integration, simultaneous purchases on hosted PostgreSQL, and actual inbox delivery still require staging tests. Apply `0004_admin_write_guards.sql` before deploying this admin release. No live migration or deployment was performed here.
