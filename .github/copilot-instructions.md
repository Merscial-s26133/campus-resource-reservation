# Copilot instructions

- The source of truth is s26133_specifications.md. Follow its requirement IDs.
- Stack: React 18 + Vite + TypeScript + Tailwind (apps/web); Express + TypeScript (apps/api); Supabase (PostgreSQL, Auth, Storage, Realtime). Hosting: Render only.
- Do not add email, payment, or non-Render/Supabase services. No custom domain.
- Overlap protection is the PostgreSQL exclusion constraint `bookings_no_overlap`. Map error 23P01 to HTTP 409 BOOKING_OVERLAP.
- All timestamps are UTC (timestamptz). Evaluate opening hours in CAMPUS_TIMEZONE.
- Enforce authorization in the API on every protected route; never rely on the frontend.
- The service role key must only be used in apps/api.
- Validate inputs with Zod. Return errors as { error: { code, message, details } }.
- Write Vitest tests for every business rule and Supertest tests for every endpoint.

## Project conventions

- Business rules live in pure functions under `apps/api/src/domain/`. Route handlers parse input, call a service, and format the response.
- Data access goes through the `Repository` interface (`apps/api/src/repositories/types.ts`). `SupabaseRepository` is the production implementation; `MemoryRepository` backs the Supertest suite.
- Database changes are new SQL files in `supabase/migrations/`, never edits to applied ones.
- Files are named by feature: `bookings.routes.ts`, `bookings.service.ts`, `bookings.schema.ts`.
