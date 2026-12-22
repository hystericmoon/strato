# Strato: progress

_Last saved: 2026-12-22_

## Where we are

The web app is live at https://strato-wheat.vercel.app. "Find by what you remember" (#13) is merged, with its migration and the new `scrape` function deployed. Android and the extension keep working but don't have the find filters yet. **Not yet confirmed:** a signed-in save on the live site, which is also the first real run of colour reading on Supabase.

## External services

| Service | State |
|---|---|
| Supabase project **Strato** (`ctlbemjiwvdwwfsxceau`, Tokyo, Postgres 17) | LIVE. Migrations `20261218000000_init`, `20261222000000_item_note` and `20261222100000_item_find` applied and recorded in the migration history. `media` bucket is private. `scrape` is deployed with verify_jwt on. The end-to-end test passed: auth, RLS isolation, scrape, SSRF block. Data: 1 user (owner), 4 default collections, 0 items. The free plan pauses after about 7 days idle; resume it from the dashboard. |
| Supabase auth URLs | `site_url` is `https://strato-wheat.vercel.app`. No extra redirect URLs: no app passes one. |
| Supabase token | Scoped personal access token (project Strato, expires in about 30 days), saved on the user's Default cloud environment for `api.supabase.com`. For the CLI, use the placeholder `SUPABASE_ACCESS_TOKEN` set to a dummy value: `sbp_` followed by 40 zeros; the proxy injects the real token. SQL runs via `POST /v1/projects/<ref>/database/query` with no database password needed. |
| Vercel | LIVE, connected to GitHub. Every merge to `main` deploys to production, so **apply migrations before merging**. PRs get preview links. |
| Keys | Publishable (`sb_publishable_…`) goes in the apps. The secret key is never used in any app. |

## Open PRs

None.

## Follow-ups

- [ ] Colours: WebP, GIF and SVG previews, and heavy 4:4:4 JPEGs (Notion, Webflow), get none. Limits are in `image-colors.ts`; memory is the reason.
- [ ] The user's account has a real collection named "Inbox" beside the built-in Inbox (null collection). Offer to move its items and delete it.
- [ ] Android on a real phone: collection menu inside the floating bubble, keyboard scrolling, TalkBack.
- [ ] Extension: pick several images from a page (right-click saves one today).
- [ ] Android can't edit a reference or undo a delete. Web has Undo but no trash view.
- [ ] A sign-up confirmation email may drop `?item=` from a shared link.

## Next steps

1. The user signs in on the live site and saves a link. Then check its `colors` and the `scrape` logs.
2. The user tries the Android test build and the extension built with `WXT_WEB_APP_URL`.
3. Manual test plan:
   - Web: sign up, save a link, an image and a note, edit, delete and undo, sign out and back in.
   - Extension: `npm run build -w @strato/extension`, load `apps/extension/.output/chrome-mv3` unpacked. Sign in, save a page, save an area, check bookmarks sync both ways.
   - Android: a debug APK. Save from Share, the bubble and the app, sync both ways, sign out and confirm the data is cleared.
   - Second account: confirm it sees none of the first account's data.
4. Bring the find filters to Android and the extension, then direction B (project board) and C (new tab). Mockups: https://claude.ai/artifact/SNnN5U57fQRKHARtZZMHym.

## Decisions log

- Stay on Supabase (Postgres, RLS, Storage, Edge Functions). No custom server.
- One monorepo, with full history of the three original repos kept.
- Extension ported to WXT and TypeScript. Android stays Kotlin/Compose, package `app.strato`.
- Sync contract: a global `change_rev` sequence; clients pull `rev > cursor`; soft delete through `deleted_at` tombstones.
- Fresh schema. The old AI Studio tables held only 4 seeded collections, which were migrated over; there were no items.
- Web hosting: Vercel. Hobby plan is non-commercial only; switch to Pro or Cloudflare Pages if Strato becomes paid.
- Logo: sources and the PNG script are in `packages/shared/brand`. The Android vectors are written by hand from the same shapes.
- Android icons are Lucide vectors in `res/drawable/lucide_*.xml`, taken from the web's lucide-react version.
- Wording: Save (verb), reference (object), Collection, Inbox (null collection). Shared strings live in `SAVE_COPY`, packages/shared.
- `items.note` holds the user's own words; `description` holds the page's summary, or a note's body.
- Extension area capture takes the overlay's result from `executeScript`, never from messages sent by web pages.

- Pattern and platform guesses are never stored until the user saves them; platform `none` means "neither", null means "not said".

## Environment notes (cloud sessions)

- Android SDK: `/opt/android-sdk` exists only in a container where it was installed. `dl.google.com` is allowed on the Default environment, so install it again with sdkmanager. Maven Central rate-limits; use the mirror `https://maven-central.storage-download.googleapis.com/maven2` through a Gradle init script.
- `gh pr create` (GraphQL) is blocked. Use `gh api repos/hystericmoon/strato/pulls -f title=… -f head=… -f base=main -F draft=true -F body=@file`.
