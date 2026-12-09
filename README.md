# دفعك | DAFAK

Bilingual business and accounting platform for Sudanese merchants.

## Workspace
- `apps/web`: Next.js web application (Android delivery is planned through the shared responsive/PWA frontend and a native packaging stage).
- `packages/shared`: shared business types and accounting helpers.
- `supabase/migrations`: PostgreSQL schema and tenant-scoped row-level security.

## Local setup
1. Install Node.js 20 or later.
2. Run `npm install`.
3. Copy `apps/web/.env.example` to `apps/web/.env.local` and set the Supabase project URL and public anon key.
4. Apply `supabase/migrations/0001_initial_schema.sql` to a fresh Supabase project.
5. Run `npm run dev`.

## Android packaging

The app uses Capacitor 7 and a static Next.js export (`apps/web/out`). After installing dependencies, run `npm run build --workspace @dafak/web`, then `npm run cap:add:android --workspace @dafak/web` once, and `npm run cap:sync --workspace @dafak/web` after web changes. The native Android project is generated reproducibly by Capacitor during CI; the Android workflow publishes both a debug APK and a ZIP snapshot of the generated native source as temporary build artifacts. The source is not yet committed as a persistent Android module, and a signed release APK/AAB still requires protected signing credentials.

## Supabase migrations

Apply every SQL migration file present in `supabase/migrations` in ascending filename order (`0001` through `0018`; numbering gaps are intentional) to a new Supabase project. Configure the private `subscription-proofs` Storage bucket/policies from migration `0006`. Create platform administrator records manually from the trusted Supabase SQL console in `public.platform_admins`; never expose that table to public signup.

## Important status
The repository remains an incomplete development build and is not a production release. Implemented foundations include bilingual dashboard and data-entry screens for customers, suppliers, products, invoices, expenses, receivables, a subscription proof submission/review flow, Supabase schema/RLS migrations, basic PWA shell caching and purchase-entry/stock-receipt workflow, and accounting helper tests. Not yet verified or complete: end-to-end workflows, safe offline financial-write synchronization (server-side idempotency wrappers now cover sales, invoice collections, expenses, purchases, supplier payments, and subscription proof submission; queued offline writes are not yet dispatched or reconciled), direct PDF file generation, complete accounting/reporting, end-to-end acceptance testing, production-grade permissions and audit review, execution of Supabase migrations against a live project, live PostgreSQL/Supabase migration integration tests, CI execution of database migrations, persistent Android native source project, signed APK/AAB, web deployment, and release acceptance tests. Do not distribute as a finished application.
