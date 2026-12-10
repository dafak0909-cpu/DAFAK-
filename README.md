# دفعك | DAFAK

Bilingual business and accounting platform for Sudanese merchants.

## Workspace
- `apps/web`: responsive Next.js web application and PWA.
- `packages/shared`: shared business types and accounting helpers.
- `supabase/migrations`: PostgreSQL schema, tenant-scoped row-level security, transactional workflows and idempotent request handling.
- `supabase/tests`: pgTAP integration checks executed against a local Supabase database in CI.

## Local setup
1. Install Node.js 22 or later.
2. Run `npm install`.
3. Copy `apps/web/.env.example` to `apps/web/.env.local` and set the Supabase project URL and public anon key.
4. Apply every migration in `supabase/migrations` in ascending filename order (`0001` through `0020`; numbering gaps are intentional).
5. Run `npm run dev`.

## Android packaging

The app uses Capacitor 7 and a static Next.js export (`apps/web/out`). After installing dependencies, run `npm run build --workspace @dafak/web`, then `npm run cap:add:android --workspace @dafak/web` once, and `npm run cap:sync --workspace @dafak/web` after web changes. The native Android project is stored in `apps/web/android` and is synchronized with Capacitor during CI. The Android workflow publishes only a temporary debug APK artifact retained for 7 days; the native source is already versioned in the repository, so CI does not create a duplicate source ZIP. A signed release APK/AAB is built by manually dispatching the Android workflow after configuring the protected `production` environment: repository/environment secrets `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`, plus repository variable `DAFAK_ENABLE_ANDROID_RELEASE=true`. The keystore secret must be the base64 encoding of the release JKS/PKCS12 file. Never put signing material in source control or chat. The release job is skipped until explicitly enabled; debug builds do not require signing credentials.

## Offline behavior currently implemented

- Static assets and previously visited app routes are cached by the service worker with hard limits of 80 entries, 4 MiB per response and 24 MiB total; older non-shell entries are evicted first.
- Tenant-scoped snapshots of the product/customer catalog, expenses, purchases/suppliers and receivables are stored locally after a successful online visit. Offline access checks the cached signed-in user and business association.
- A typed IndexedDB outbox accepts sales invoices, invoice collections, expenses, purchase receipts and supplier payments while offline.
- Queued operations are replayed through the matching server-side idempotent Supabase RPCs when the app starts online or connectivity returns. Temporary network failures use bounded exponential backoff; permanent failures remain visible for manual retry.
- Device-storage safeguards cap the offline outbox at 100 operations, 512 KiB per operation and 10 MiB total. Offline snapshots are limited to 12 entries, 1 MiB each, and a 30-day lifetime; oversized snapshots are skipped. Unsynced financial operations are never automatically discarded.
- Subscription proof uploads accept JPEG, PNG or PDF up to 5 MiB per file. Proof records remain private and are not automatically deleted because they are part of payment review/audit history.
- Offline support is not yet universal: creating or editing customers, suppliers and products, subscription proof uploads while offline, background synchronization after the app is closed, and full conflict-resolution workflows are not implemented. Server-side validation remains authoritative, so stale offline stock or balances may cause an operation to be rejected and require review.

## Validation and release status

GitHub Actions runs web type-checking, Vitest tests, a production static build, a clean local Supabase migration reset, and pgTAP database tests. The pgTAP suite covers idempotent financial operations, subscription proof authorization and retry behavior, and storage constraints, including changed-payload rejection, single stock/ledger updates, and duplicate-line oversell protection. CI results must be checked for the latest commit before treating these tests as passing. These local CI checks do not mean migrations have been applied to a live production Supabase project. Configure the private `subscription-proofs` Storage bucket and policies from migration `0006`. Create platform administrator records only from the trusted Supabase SQL console in `public.platform_admins`; never expose that table to public signup.

The repository remains a development build, not a production release. Not yet completed or verified: comprehensive end-to-end acceptance tests, full offline coverage and conflict resolution, production Supabase configuration, web hosting/deployment, signed Android release APK/AAB, production security review, and final release acceptance. Do not distribute this repository or its debug APK as a finished application.
