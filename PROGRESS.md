# Strato: progress

_Last saved: 2026-12-28_

## Where we are

The web app is live at https://strato.hahostudio.id (the old address, stratosave.vercel.app, redirects there). Link preview tags, the preview image and WebSite JSON-LD are live (#30).

**Direction B, the project board, is built and waiting in draft PR #31.** Its migration is not in production yet.

**The latest Android release is [Strato 1.0.7](https://github.com/hystericmoon/strato/releases/tag/android-v7)** (`android-v7`). The published APK was downloaded and checked: checksum, signing key, and the right Supabase and web addresses.

**1.0.3 cannot sign in.** The user hit "Unable to resolve host" on the phone: the GitHub variable `SUPABASE_URL` held the address twice. The user corrected it, and every release from 1.0.4 has the right address. The user has 1.0.7 on the phone and signing in works. Not said: whether it was installed by the in-app updater.

What each release added:

- 1.0.4: the right address (#24 also makes the release workflow reject a doubled one), and "Try again" waits for the failed download (#22).
- 1.0.5: a failed sign-in is explained inside the sign-in card, no longer as a raw error in a snackbar (#25).
- 1.0.6: the Sign In button grows with large text instead of clipping its label (#26).
- 1.0.7: tapping Save on the edge tab no longer crashes the app (#28). The user reported it from the phone; it happened every time. Confirmed on the phone: the edge tab saves. Cause: the save sheet's Collection menu needs a back press owner, which the overlay window did not have.

The user also has `strato-extension-4.zip`, the extension build with Find (#18).

## External services

| Service | State |
|---|---|
| Supabase project **Strato** (`ctlbemjiwvdwwfsxceau`, Tokyo, Postgres 17) | LIVE. Migrations `20261218000000_init`, `20261222000000_item_note` and `20261222100000_item_find` applied and recorded in the migration history. `20261229000000_projects` (PR #31) is **not applied yet**. `media` bucket is private. `scrape` is deployed with verify_jwt on. The end-to-end test passed: auth, RLS isolation, scrape, SSRF block. Data: 1 user (owner), 4 default collections, 0 items. The free plan pauses after about 7 days idle; resume it from the dashboard. |
| Supabase auth URLs | `site_url` is `https://strato.hahostudio.id`. No extra redirect URLs: no app passes one. |
| Supabase token | Scoped personal access token (project Strato, expires in about 30 days), saved on the user's Default cloud environment for `api.supabase.com`. For the CLI, use the placeholder `SUPABASE_ACCESS_TOKEN` set to a dummy value: `sbp_` followed by 40 zeros; the proxy injects the real token. SQL runs via `POST /v1/projects/<ref>/database/query` with no database password needed. |
| Vercel | LIVE, connected to GitHub. Every merge to `main` deploys to production, so **apply migrations before merging**. PRs get preview links. |
| Keys | Publishable (`sb_publishable_…`) goes in the apps. The secret key is never used in any app. |

## Open PRs

- #31 `claude/project-board` (draft): projects, board, compare, present. **Apply the migration to production and record it before merging; both need the user's OK.** CI passed on `cdbb1aa`; only a local test script was added after that. Vercel previews use the production database, so projects show "couldn't load" there until the migration is in.
- #32 `claude/session-progress` (draft): this file, plus the new domain in `scripts/android-signing-key.sh`. After #31 is merged, update this file before merging #32.

## Android signing key

- Created by the user with `scripts/android-signing-key.sh` and backed up (key file and password, kept apart). The user knows where; this repo is public, so don't write it here. The backup copy was not test-opened with `keytool`.
- GitHub has all three secrets and three variables (the release run passed its settings check).
- Certificate SHA-256 (public): `42947c432b3fb152ef56cff2bca238c27fbf41b78f30e6850ee4d6a93c3f2aff`. Every release must show this one.

## Follow-ups

- [ ] Colours: WebP, GIF and SVG previews, and heavy 4:4:4 JPEGs (Notion, Webflow), get none. Limits are in `image-colors.ts`; memory is the reason.
- [ ] The user's account has a real collection named "Inbox" beside the built-in Inbox (null collection). Offer to move its items and delete it.
- [ ] Android on a real phone: edge tab slide and back gesture, save sheet, Find filters, update installer, keyboard scrolling, TalkBack.
- [ ] Extension: pick several images from a page (right-click saves one today).
- [ ] Android can't edit a reference or undo a delete. Web has Undo but no trash view.
- [ ] A sign-up confirmation email may drop `?item=` from a shared link.
- [ ] Extension on real Chrome: the side panel and its keyboard shortcut. Tests drove it as a page, not inside Chrome's own panel.
- [ ] Password reset with a real email (not sent yet). Supabase's built-in email allows 2 an hour; a custom email service would lift that.
- [ ] Android sign-in errors: not heard with TalkBack yet. A well-formed but wrong server address still reads as a connection problem.
- [ ] Web loads references and project links in one request each; Supabase returns at most 1,000 rows by default, so larger libraries need paging.
- [ ] `WEB_APP_URL` (GitHub variable) was changed to the new domain by the user; the next Android release is the first to use it.
- [ ] Android Library: the top of the screen is crowded at 200% text.

## Next steps

1. With the user's OK: apply `supabase/migrations/20261229000000_projects.sql` to production, record it in the migration history, then merge #31.
2. Try the board on the live site: create a project, add references, move cards, compare, present, and watch a change arrive in a second tab. Check dragging in Firefox; it may not start there because a button covers the card (the card menu does the same moves).
3. **User:** try "Forgot password?" with a real email and set a new password. It should land on strato.hahostudio.id.
4. **User:** save `https://linear.app` while signed in on the live site. Colours should show Black. This is still the first real run of colour reading.
5. **User, on the phone:** Find, sharing a link to Strato, and the edge tab's Collection menu (a back swipe closes the menu first, the sheet second).
6. Then direction C (new tab). Mockups: https://claude.ai/artifact/SNnN5U57fQRKHARtZZMHym.

### Next prompt

> continue session. Read PROGRESS.md on branch claude/session-progress if main has an older one. Apply the projects migration to production, then merge PR #31 and PR #32.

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

- Android updates come from this repo's GitHub releases: tag `android-v<versionCode>`, versionCode is the workflow's run number + 1. Renaming or recreating `android-release.yml` restarts that count and breaks updates.
- Any push to `main` that touches `apps/android` (tests and Markdown aside) publishes a release, so merging such a PR needs the user's OK to publish.
- Sign-in errors live in the sign-in card, in `SignInError.kt`. They never say which of email or password is wrong.
- The app installs an update only if its checksum and signing key match. The key lives with the user and in GitHub secrets, never in the repo.
- Extension Find is a Chrome side panel, not part of the popup.
- Projects: the verdict (steal, learn, avoid) belongs to the project link, not the reference. Links stay when a project or reference is soft-deleted, so Undo restores the board. Projects load apart from the library, so a failure there never hides references. Every drag has a menu equivalent.
- Pattern and platform guesses are never stored until the user saves them; platform `none` means "neither", null means "not said".

- The edge tab's sheet runs in a service overlay with no Activity. `OverlayLifecycleOwner` supplies what Compose expects from one (lifecycle, view models, saved state, back presses). Test anything new in the sheet through `StratoEdgeTabSaveTest`, because it can work in the app and still crash there.

## Environment notes (cloud sessions)

- Web browser checks are local only: `apps/web/scripts/a11y-audit.mjs` and `board-e2e.cjs` (in #31). Both mock Supabase and need a dev server with dummy values. Projects were never tested against the real backend, live sync, Firefox, Safari, touch or a screen reader.
- Marking a draft PR ready goes through `gh api -X POST repos/hystericmoon/strato/pulls/<n>/ccr/ready_for_review`; a draft can't be merged.
- Android SDK: `/opt/android-sdk` exists only in a container where it was installed. `dl.google.com` is allowed on the Default environment, so install it again with sdkmanager. Maven Central rate-limits; use the mirror `https://maven-central.storage-download.googleapis.com/maven2` through a Gradle init script.
- `gh pr create` (GraphQL) is blocked. Use `gh api repos/hystericmoon/strato/pulls -f title=… -f head=… -f base=main -F draft=true -F body=@file`.
- Android CI has no `apps/android/.env`. Move it aside before running the unit tests, or a test that depends on it passes here and fails there.
- Test APKs built here are signed with this container's `debug.keystore` (gitignored), so they won't install over a published release. For the phone, publish a release instead.
- A release takes about 6 to 8 minutes. Re-run a failed one with `gh api -X POST repos/hystericmoon/strato/actions/runs/<id>/rerun-failed-jobs`; the version number stays the same. It can fail when Gradle can't download a plugin (1.0.5 did); one re-run fixed that. The Actions secrets and variables API is blocked here.
- Robolectric: `compose.waitUntil` alone doesn't run the paused main thread; call `waitForIdle()` inside it. The Room database outlives a test, so delete what a test saves.
- Robolectric doesn't measure real text widths, so clipping tests can check height only (`didOverflowHeight`).
- The GitHub API is blocked for other repositories. Read public tags with `git ls-remote`.
