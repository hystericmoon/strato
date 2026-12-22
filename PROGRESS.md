# Strato: progress

_Last saved: 2026-12-22_

## Where we are

The web app is live at https://stratosave.vercel.app, with password reset (#17). The Android edge tab (#16) is merged.

Three draft PRs are finished and green, **waiting for the user's OK to merge**: Find in the extension, Find on Android, and automatic Android updates.

The user has the Android test build `strato-android-5.apk` (#19 and #20 together) and `strato-extension-4.zip` (#18).

## External services

| Service | State |
|---|---|
| Supabase project **Strato** (`ctlbemjiwvdwwfsxceau`, Tokyo, Postgres 17) | LIVE. Migrations `20261218000000_init`, `20261222000000_item_note` and `20261222100000_item_find` applied and recorded in the migration history. `media` bucket is private. `scrape` is deployed with verify_jwt on. The end-to-end test passed: auth, RLS isolation, scrape, SSRF block. Data: 1 user (owner), 4 default collections, 0 items. The free plan pauses after about 7 days idle; resume it from the dashboard. |
| Supabase auth URLs | `site_url` is `https://stratosave.vercel.app`. No extra redirect URLs: no app passes one. |
| Supabase token | Scoped personal access token (project Strato, expires in about 30 days), saved on the user's Default cloud environment for `api.supabase.com`. For the CLI, use the placeholder `SUPABASE_ACCESS_TOKEN` set to a dummy value: `sbp_` followed by 40 zeros; the proxy injects the real token. SQL runs via `POST /v1/projects/<ref>/database/query` with no database password needed. |
| Vercel | LIVE, connected to GitHub. Every merge to `main` deploys to production, so **apply migrations before merging**. PRs get preview links. |
| Keys | Publishable (`sb_publishable_…`) goes in the apps. The secret key is never used in any app. |

## Open PRs

Merge in this order. All checks passed on 2026-12-22.

| PR | Branch | What | Notes |
|---|---|---|---|
| [#18](https://github.com/hystericmoon/strato/pull/18) | `claude/extension-find` | Find side panel in the extension | Independent of the others |
| [#19](https://github.com/hystericmoon/strato/pull/19) | `claude/android-find` | Find on Android | Also moves Room to 2.8.5: 2.7.0 sometimes stored a save without showing it |
| [#20](https://github.com/hystericmoon/strato/pull/20) | `claude/android-auto-update` | Automatic Android updates | Includes #19's commits, so merge #19 first |

## Follow-ups

- [ ] Colours: WebP, GIF and SVG previews, and heavy 4:4:4 JPEGs (Notion, Webflow), get none. Limits are in `image-colors.ts`; memory is the reason.
- [ ] The user's account has a real collection named "Inbox" beside the built-in Inbox (null collection). Offer to move its items and delete it.
- [ ] Android on a real phone: edge tab slide and back gesture, save sheet, Find filters, update installer, keyboard scrolling, TalkBack.
- [ ] Extension: pick several images from a page (right-click saves one today).
- [ ] Android can't edit a reference or undo a delete. Web has Undo but no trash view.
- [ ] A sign-up confirmation email may drop `?item=` from a shared link.
- [ ] Extension on real Chrome: the side panel and its keyboard shortcut. Tests drove it as a page, not inside Chrome's own panel.
- [ ] Password reset with a real email (not sent yet). Supabase's built-in email allows 2 an hour; a custom email service would lift that.
- [ ] Android Library: the top of the screen is crowded at 200% text.

## Next steps

1. **User:** OK the three PRs, then merge #18, #19, #20 in that order.
2. **User, after #20 merges:** set up releases (full steps in `docs/SETUP.md` → "Android releases").
   1. On a computer with Java and an up-to-date copy of the repo: `bash scripts/android-signing-key.sh`.
   2. Back up `~/strato-signing/` in a password manager. Losing it means everyone has to reinstall.
   3. GitHub → Actions → Android release → Run workflow.
   4. On the phone: let everything sync, uninstall the test build, install the first release, sign in, turn the edge tab back on.
3. **Claude:** watch that first release run. It has never run on GitHub, and the minified app has never run on a phone.
4. **User:** save `https://linear.app` while signed in on the live site. Colours should show Black. This is still the first real run of colour reading.
5. **User:** try "Forgot password?" with a real email.
6. Then direction B (project board) and C (new tab). Mockups: https://claude.ai/artifact/SNnN5U57fQRKHARtZZMHym.

### Next prompt

> continue session. Merge #18, #19 and #20 in that order if their checks still pass, then walk me through the Android signing key and watch the first release.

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
- The app installs an update only if its checksum and signing key match. The key lives with the user and in GitHub secrets, never in the repo.
- Extension Find is a Chrome side panel, not part of the popup.
- Pattern and platform guesses are never stored until the user saves them; platform `none` means "neither", null means "not said".

## Environment notes (cloud sessions)

- Android SDK: `/opt/android-sdk` exists only in a container where it was installed. `dl.google.com` is allowed on the Default environment, so install it again with sdkmanager. Maven Central rate-limits; use the mirror `https://maven-central.storage-download.googleapis.com/maven2` through a Gradle init script.
- `gh pr create` (GraphQL) is blocked. Use `gh api repos/hystericmoon/strato/pulls -f title=… -f head=… -f base=main -F draft=true -F body=@file`.
- Android CI has no `apps/android/.env`. Move it aside before running the unit tests, or a test that depends on it passes here and fails there.
- Test APKs are signed with this container's `debug.keystore` (gitignored). A new container makes a new key, so a test APK from it won't install over the user's current one. Releases from #20 end this.
- The GitHub API is blocked for other repositories. Read public tags with `git ls-remote`.
