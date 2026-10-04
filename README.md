# Saffron Co.

English-only skincare commerce project for a family business starting in Pakistan. Face washes and serums are the initial categories. All current product names, packaging illustrations, prices, stock and delivery charges are samples.

## Run the web preview

Use Node 22.19+ and npm 10+. Run `npm install` from this directory. Copy `apps/web/.env.example` to `apps/web/.env.local`, then run `npm run dev`. Open http://localhost:3100. The development server binds to 127.0.0.1 by default.

- `/`: storefront
- `/shop`: search, categories and sorting
- `/products/[slug]`: product information
- `/checkout`: guest checkout preview
- `/admin`: local product/stock management and order status dashboard

The preview stores test orders in `apps/web/.data/preview-store.json`. This file is ignored by Git. Use fictional customer details. There is no payment collection, email, courier booking or real fulfilment.

## Mobile

Run `npm run mobile` to start Expo. Android and iOS use the same React Native application. Browse the sample catalog, view products and manage an in-memory bag without a backend. To test mobile checkout, set `EXPO_PUBLIC_API_URL` in `apps/mobile/.env.local` to your development computer's LAN URL and explicitly start the web app on that interface. Your phone and computer must be on the same trusted network. Do not expose the local preview to the public internet; it has no production admin authentication.

The mobile bag currently resets when the app restarts. Native device testing, persistent mobile storage and app-store distribution are later milestones. `npm run export:android --workspace @saffron/mobile` validates the Android JavaScript bundle without publishing an app.

## Architecture

- `apps/web`: Next.js, TypeScript, API endpoints and dashboard
- `apps/mobile`: Expo / React Native app
- `packages/core`: shared sample catalog, PKR money formatting, price/stock calculations and customer validation
- `supabase/migrations`: PostgreSQL production schema foundation (not connected or applied)

Money uses integer paisa. Order totals and stock are checked on the server. Preview order writes are serialized in one process, stock is decremented on order placement, cancellation restores stock once, and retries use an idempotency key. This file-backed store is a local demonstration, not a production database.

## Checks

`npm test` runs shared commerce validation tests. `npm run typecheck` checks both apps. `npm run build` builds the website. The dashboard and order mutation APIs reject requests in production, even if the preview flag is set.

With the local development server running, `node scripts/test-preview.mjs` checks server pricing, retry idempotency, stock limits, order transitions and cancellation stock restoration. It creates a fictional test order and leaves it cancelled for inspection.

Verified on October 3, 2026: web production build, both apps' TypeScript checks, four commerce tests, local checkout in the browser, API integration checks, and Android Metro export. Native device behavior has not yet been tested. The dependency audit reports 23 findings in the Expo/React Native tooling dependency tree (7 moderate, 16 high), including braces, node-forge and uuid. The suggested automatic resolution downgrades Expo/React Native across major versions; it has not been applied. Review upstream fixes before release. No production launch is configured.

## Before a real launch

Connect Supabase, apply and validate the migration, implement atomic production ordering and stock reservation, and add staff authentication/authorization. Confirm real products, formulations, verified ingredient information, prices, delivery fees, fulfilment rules, privacy and return policies. Configure approved merchant accounts and signed payment callbacks for online payments. Add notifications, monitoring, backups, rate limits and production integration tests. Replace the sample branding artwork with approved product photography when available.

No Urdu localization is planned. Products and categories are extensible; Pakistan/PKR is the only active checkout market in this first preview. Additional countries, currencies and payment methods need their own business setup.
