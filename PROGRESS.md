# Strato: progress

_Last saved: 2026-12-22_

## Where we are

The monorepo, CI, setup guide, web accessibility, extension UX and Android alignment are all on `main` (PRs #1 to #6). The first ecosystem feature, one save sheet across the three apps, is built and waiting for review in PR #7.

## External services

| Service | State |
|---|---|
| **Pending on the live database** | `20261222000000_item_note.sql` (adds nullable `items.note`) is NOT applied. Apply it before using any build from PR #7, or saves fail. Needs the user's OK. |
| Supabase project **Strato** (`ctlbemjiwvdwwfsxceau`, Tokyo, Postgres 17) | LIVE. Migration `20261218000000_init` applied and recorded in the migration history. `media` bucket is private. `scrape` is deployed with verify_jwt on. The end-to-end test passed: auth, RLS isolation, scrape, SSRF block. Data: 1 user (owner), 4 default collections, 0 items. The free plan pauses after about 7 days idle; resume it from the dashboard. |
| Supabase auth URLs | `site_url` is still `http://localhost:3000` and there are no redirect URLs. **Set them once Vercel is up.** |
| Supabase token | Scoped personal access token (project Strato, expires in about 30 days), saved on the user's Default cloud environment for `api.supabase.com`. For the CLI, use the placeholder `SUPABASE_ACCESS_TOKEN` set to a dummy value: `sbp_` followed by 40 zeros; the proxy injects the real token. SQL runs via `POST /v1/projects/<ref>/database/query` with no database password needed. |
| Vercel | Not set up yet. The user connects it: root `apps/web`, env vars `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the publishable key). |
| Keys | Publishable (`sb_publishable_…`) goes in the apps. The secret key is never used in any app. |

## Open PRs (drafts, not merged)

| PR | What | CI |
|---|---|---|
| [#7](https://github.com/hystericmoon/strato/pull/7) | Save sheet: "Why are you saving this?" note, area capture, already-saved notice, `/?item=` links, Strato theme on Android, Save/Collection/Inbox wording | green |
| [#8](https://github.com/hystericmoon/strato/pull/8) | Web uses `@strato/shared/tokens.css` | see PR |

They are independent and don't conflict.

## Follow-ups

- [ ] After Vercel: set auth `site_url` to the production URL, add `https://*-<team>.vercel.app/**` to the redirect URLs, and build the extension with `WXT_WEB_APP_URL` so "See it" and "Open library" appear.
- [ ] The user's account has a real collection named "Inbox" beside the built-in Inbox (null collection). Offer to move its items and delete it.
- [ ] Android on a real phone: collection menu inside the floating bubble, keyboard scrolling, TalkBack.
- [ ] Extension: pick several images from a page (right-click saves one today).
- [ ] Android can't edit a reference or undo a delete. Web has Undo but no trash view.
- [ ] A sign-up confirmation email may drop `?item=` from a shared link.
- [ ] Logo redesign is **paused**. Directions: https://claude.ai/artifact/11UfV8ifsQHYQH1w9PfZ8o (recommended: A, "Stacked S"). Apply to web `StratoMark`, the extension icons (still a bookmark) and the Android launcher.

## Next steps

1. The user reviews #7 and #8. Then, with their OK: apply the note migration to the live database, merge both.
2. The user connects Vercel and shares the URL. Claude sets the Supabase auth URLs.
3. Manual test plan:
   - Web: sign up, save a link, an image and a note, edit, delete and undo, sign out and back in.
   - Extension: `npm run build -w @strato/extension`, load `apps/extension/.output/chrome-mv3` unpacked. Sign in, save a page, save an area, check bookmarks sync both ways.
   - Android: a debug APK. Save from Share, the bubble and the app, sync both ways, sign out and confirm the data is cleared.
   - Second account: confirm it sees none of the first account's data.
4. Build direction A, "Find by what you remember": filter by pattern, platform and colour, and search notes. Mockups: https://claude.ai/artifact/SNnN5U57fQRKHARtZZMHym. B (project board) and C (new tab) follow; the user can still pick another order.

## Decisions log

- Stay on Supabase (Postgres, RLS, Storage, Edge Functions). No custom server.
- One monorepo, with full history of the three original repos kept.
- Extension ported to WXT and TypeScript. Android stays Kotlin/Compose, package `app.strato`.
- Sync contract: a global `change_rev` sequence; clients pull `rev > cursor`; soft delete through `deleted_at` tombstones.
- Fresh schema. The old AI Studio tables held only 4 seeded collections, which were migrated over; there were no items.
- Web hosting: Vercel. Hobby plan is non-commercial only; switch to Pro or Cloudflare Pages if Strato becomes paid.
- Wording: Save (verb), reference (object), Collection, Inbox (null collection). Shared strings live in `SAVE_COPY`, packages/shared.
- `items.note` holds the user's own words; `description` holds the page's summary, or a note's body.
- Extension area capture takes the overlay's result from `executeScript`, never from messages sent by web pages.

## Environment notes (cloud sessions)

- Android SDK: `/opt/android-sdk` exists only in a container where it was installed. `dl.google.com` is allowed on the Default environment, so install it again with sdkmanager. Maven Central rate-limits; use the mirror `https://maven-central.storage-download.googleapis.com/maven2` through a Gradle init script.
- `gh pr create` (GraphQL) is blocked. Use `gh api repos/hystericmoon/strato/pulls -f title=… -f head=… -f base=main -F draft=true -F body=@file`.
