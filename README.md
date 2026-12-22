# Strato

Save links, images and notes from anywhere; find them everywhere.

**New here? Start with [docs/SETUP.md](docs/SETUP.md)** (Supabase project, env files, running each app).

| Path | What |
|---|---|
| `supabase/` | **The backend.** Migrations (schema, RLS, storage), edge functions, SQL tests. The single contract all clients follow. |
| `packages/shared/` | TS types generated from the schema + shared constants/helpers. |
| `apps/web/` | Web app (Vite + React). |
| `apps/extension/` | Chrome extension (WXT, MV3). |
| `apps/android/` | Android app (Kotlin, Compose). Not part of the npm workspace. |

## Schema changes
1. Add a migration in `supabase/migrations/`.
2. Apply it to a local Postgres and run `supabase/tests/*.sql`.
3. `DB_URL=... scripts/gen-types.sh` to regenerate `packages/shared/src/database.types.ts`.
4. Update `apps/android/.../SupabaseModels.kt` to match.
