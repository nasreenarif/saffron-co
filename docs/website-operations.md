# Website operations — November 4, 2026

## Implemented and verified locally

- Active GitHub Actions website workflow: unit tests, staff/admin tests, PostgreSQL/PGlite migrations, production build, TypeScript, production-route checks and isolated Chromium browser tests. It never uses production credentials or customer data. Local browser tests use Edge; CI uses Chromium on Linux.
- Public GET /api/health returns only ok/unavailable and no-store. It probes the database, not just the Node process. Account/admin pages carry no-index headers; sitemap entries are withheld until launch.
- The authenticated dashboard identifies missing products, policies, hosting, email, account email, secrets and launch approval. Test sending never satisfies launch approval.
- Notification migration 0006 is applied. Failed jobs back off, test recipients are filtered before claiming jobs, and attempts are capped at five. Workers update only the attempt they claimed. Provider acceptance followed by a failed database write remains deferred, not falsely reported sent. Retries stop before the provider's 24-hour idempotency window expires. The dashboard and operations checker flag exhausted jobs for review.
- /api/notifications supports the protected scheduler key and authenticated staff. GET checks credential byte lengths before constant-time comparison, including malformed multibyte values. Provider bodies, tracking tokens and keys are not logged.

## Connected hosting and operations

Netlify Free is live at https://saffron-co-shop.netlify.app with the HTTPS SITE_URL and production-only Supabase/Resend/cron/tracking environment values. The function runtime is explicitly pinned to nodejs22.x in the Netlify UI. A verified sending domain is still pending. Keep ORDER_TRACKING_SECRET stable so existing private order links remain valid. Keep LAUNCH_APPROVED=false until launch checks pass. Confirm the hosting plan permits commercial use. On a conventional Node host, set PORT and use the start:hosted workspace script; on a serverless host, use its Next.js adapter and allow 60 seconds for notification routes (the worker stops after 45 seconds).

GitHub repository variable SAFFRON_SITE_URL contains the hosted HTTPS origin; private secret SAFFRON_CRON_SECRET matches the site's CRON_SECRET. Both are configured. The direct hosted check passed with zero messages sent; the owner confirmed hosted login and MFA. The operations workflow runs at minutes 17 and 47 and can be run manually. It remains inactive without the URL. It fails if the site/database is unavailable, the email batch fails, an acknowledgement is deferred, or an exhausted job needs review. Configure GitHub Actions failure notifications for the owner. Schedules can be delayed; this is retry/health coverage, not an uptime SLA. Never put the key in the URL or workflow source. Redirects are rejected rather than forwarding credentials.

## Encrypted database backups

The backup command needs a PostgreSQL client (pg_dump) compatible with the database server and the direct connection or session-pooler URL from Supabase. The app's API secret is not a database password. Do not use transaction-pooler connections for a dump.

Save SAFFRON_DATABASE_URL and a unique SAFFRON_BACKUP_PASSWORD (at least 20 characters) in a local .env.backup.local file through a private editor. This file is ignored by Git. Keep the passphrase in the owner's password manager separately from the backup. Optional PG_DUMP_PATH selects the installed executable; SAFFRON_BACKUP_DIR selects the output folder (default backups/).

Run npm run backup:database. The script streams a custom pg_dump archive directly through AES-256-GCM encryption; no plaintext dump is written. It uses random salt/IV values, authenticates the header and ciphertext, verifies the completed file, and refuses to save a completed backup if pg_dump fails. Database credentials are passed in the child environment rather than command arguments. Backup files and partial files are ignored by Git.

Run npm run backup:verify -- backups/<file>.scbackup to verify its authentication tag and archive signature. This verifies encryption integrity, not a successful database restore. Copy completed encrypted files to an owner-controlled location off this computer; that destination and an unattended backup schedule are not configured yet. Retain daily and weekly generations according to the business's retention needs.

For a restore drill, run node --env-file-if-exists=.env.backup.local scripts/backup-database.mjs decrypt backups/<file>.scbackup backups/restore-test.dump. It authenticates the archive before exporting plaintext and refuses to overwrite any existing file. Inspect the archive with pg_restore --list, then restore into a new disposable database/project following Supabase's documented restore procedure. Check migrations, RLS, product/order counts, verified login and MFA, stock, notification state and private tracking. Never restore over the active project as a test. Remove the plaintext file when the drill is complete.

The database export does not back up external product-image files, Supabase Storage object contents, provider settings, environment secrets, or account recovery material. Capture those separately. Supabase-managed schemas/roles may need provider-specific restore steps; validate them in the disposable project. No real dump or full restore drill has been performed because direct database credentials and a compatible client are not yet configured. Unit tests cover encryption/decryption, tampering, wrong passphrases, truncation and refusal to overwrite existing files.

References: https://supabase.com/docs/guides/platform/backups and https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore

## Email incident recovery

Check Resend by job/provider ID before any resend. A provider-accepted email whose database acknowledgement failed can be retried automatically only inside the retry window with the same job ID. For expired/exhausted jobs, determine whether delivery already occurred before taking action. Do not reset attempts indiscriminately or rotate ORDER_TRACKING_SECRET. Pause checkout if order processing is affected; keep staff authentication and MFA enabled.

## Release checks still requiring external inputs

1. Final supplier product data, prices, stock, approved policies, support and fulfilment details.
2. Custom domain and verified Resend sender; public authentication SMTP. Free hosting and exact hosted authentication callbacks are configured. Set AUTH_EMAIL_READY=true only after signup and password-reset delivery pass for real recipients.
3. Hosted end-to-end checkout, concurrent last-item purchases, dispatch/cancellation and real email failure recovery.
4. Review operations workflow failures in GitHub, confirm owner failure-notification preferences, take an off-site encrypted database backup, and complete a disposable restore drill. Operations scheduling is active.
5. Approve launch and enable the dashboard checkout switch only after these checks pass.

Native mobile account screens and app-store distribution are outside this website update.
