# Strato: progress

_Last saved: 2026-12-18_

## Where we are

The three AI Studio repos are consolidated into this monorepo with full history. The Supabase backend is live. The next step is end-to-end testing: host the web app on Vercel, then test web, extension and Android against the live project.

## External services

| Service | State |
|---|---|
| Supabase project **Strato** (`ctlbemjiwvdwwfsxceau`, Tokyo, Postgres 17) | LIVE. Migration `20261218000000_init` applied and recorded in the migration history. `media` bucket is private. `scrape` is deployed with verify_jwt on. The end-to-end test passed: auth, RLS isolation, scrape, SSRF block. Data: 1 user (owner), 4 default collections, 0 items. The free plan pauses after about 7 days idle; resume it from the dashboard. |
| Supabase auth URLs | `site_url` is still `http://localhost:3000` and there are no redirect URLs. **Set them once Vercel is up.** |
| Supabase token | Scoped personal access token (project Strato, expires in about 30 days), saved on the user's Default cloud environment for `api.supabase.com`. For the CLI, use the placeholder `SUPABASE_ACCESS_TOKEN` set to a dummy value: `sbp_` followed by 40 zeros; the proxy injects the real token. SQL runs via `POST /v1/projects/<ref>/database/query` with no database password needed. |
| Vercel | Not set up yet. The user connects it: root `apps/web`, env vars `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key). |
| Keys | Publishable (`sb_publishable_…`) goes in the apps. The secret key is never used in any app. |

## Open PRs (all drafts, none merged)

| PR | What | CI |
|---|---|---|
| [#4](https://github.com/hystericmoon/strato/pull/4) | CI workflow (JS, Deno, DB, Android) | ✅ green |
| [#2](https://github.com/hystericmoon/strato/pull/2) | `docs/SETUP.md`, updated for CLI v3, scoped tokens and Vercel | none yet (no CI on `main`) |
| [#5](https://github.com/hystericmoon/strato/pull/5) | Web accessibility (WCAG 2.2 AA) | none yet |
| [#3](https://github.com/hystericmoon/strato/pull/3) | Extension UX, shared `tokens.css` | none yet |
| [#1](https://github.com/hystericmoon/strato/pull/1) | Android schema, sync and security alignment | none yet |
| progress PR | This file and `CLAUDE.md` | n/a |

The suggested merge order is #4 → #2 → #5 → #3 → #1. Merging #4 first means the rest get CI.

## Follow-ups

- [ ] PR #5: the Capture dialog closes on a backdrop click and loses typed input. Ignore backdrop clicks while a form has input.
- [ ] PR #5: `apps/web/scripts/a11y-audit.mjs` uses Playwright, but Playwright isn't a devDependency. Add it, or document the script as local-only.
- [x] Untracked `supabase/.temp/` (done in the progress PR).
- [ ] After Vercel: set auth `site_url` to the production URL and add `https://*-<team>.vercel.app/**` to the redirect URLs.
- [ ] After the PRs merge: switch web to `@strato/shared/tokens.css`.
- [ ] Logo redesign is **paused**. The directions are at https://claude.ai/artifact/11UfV8ifsQHYQH1w9PfZ8o (recommended: A, "Stacked S"). When resumed: apply it to the web `StratoMark`, the extension icons (16/48/128) and the Android launcher.
- [ ] Extension design review, still unanswered: a collection picker (select or combobox plus recent chips) instead of chips that don't scale; cap the options page width at about 640px.

## Next steps

1. The user connects Vercel and shares the URL. Claude then sets the Supabase auth URLs.
2. Fix the PR #5 follow-ups, then merge in the suggested order, with the user's OK for each.
3. Manual test plan:
   - Web on Vercel: sign up, capture a link, an image and a note, edit, soft delete and undo, sign out and back in.
   - Extension: `npm run build -w @strato/extension`, then load `apps/extension/.output/chrome-mv3` unpacked. Sign in, save a page, check that bookmarks sync both ways.
   - Android: a debug APK. Sign in, sync both ways, sign out and confirm the data is cleared.
   - Second account: confirm it sees none of the first account's data.

## Decisions log

- Stay on Supabase (Postgres, RLS, Storage, Edge Functions). No custom server.
- One monorepo, with full history of the three original repos kept.
- Extension ported to WXT and TypeScript. Android stays Kotlin/Compose, package `app.strato`.
- Sync contract: a global `change_rev` sequence; clients pull `rev > cursor`; soft delete through `deleted_at` tombstones.
- Fresh schema. The old AI Studio tables held only 4 seeded collections, which were migrated over; there were no items.
- Web hosting: Vercel. Hobby plan is non-commercial only; switch to Pro or Cloudflare Pages if Strato becomes paid.

## Environment notes (cloud sessions)

- Android SDK: `/opt/android-sdk` exists only in a container where it was installed. `dl.google.com` is allowed on the Default environment, so install it again with sdkmanager. Maven Central rate-limits; use the mirror `https://maven-central.storage-download.googleapis.com/maven2` through a Gradle init script.
- `gh pr create` (GraphQL) is blocked. Use `gh api repos/hystericmoon/strato/pulls -f title=… -f head=… -f base=main -F draft=true -F body=@file`.
