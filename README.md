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

## Important status
The repository is under active implementation. Do not treat this foundation as a production release. Subscription review, complete business workflows, offline synchronization, administrative console, automated tests, Android packaging, deployment and production security review must be completed before release.
