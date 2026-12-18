# Working on Strato with Claude

## Session routines

These are triggered by the user's words. Follow them exactly.

### "continue session" (or any session start)

1. Read `PROGRESS.md` top to bottom. It is the source of truth for where the work is.
2. `git fetch --all --prune`. Compare the open PRs, CI status and branches with what PROGRESS.md says. Note any drift: merged PRs, new commits, failing CI.
3. If the work needs it, check the external state PROGRESS.md lists: Supabase project status (free projects pause), Vercel.
4. Reply in 5 lines or fewer: where we are, anything that changed since the last session, and the next step you propose. Then wait for a go-ahead, unless the next step is already agreed in PROGRESS.md.

### "save", "clear", "end session" or "wrap up"

Run the save routine. Don't stop until every box is checked.

1. **Code.** Every branch with work is committed and pushed (`git status` is clean everywhere, including worktrees). No local-only branches with unique commits.
2. **PRs.** Every pushed branch that should be reviewed has a draft PR. Record each PR's CI state.
3. **Scratch.** Anything worth keeping that lives only in the scratchpad, `/tmp` or `/var/tmp` (backups, scripts, screenshots, notes) goes into the repo, an artifact, or PROGRESS.md. Otherwise list it as disposable.
4. **Secrets.** Nothing secret is committed. This covers `.env`, keystores, `sb_secret_`, `sbp_` and passwords. Check with `git diff origin/main --stat` and a grep of the new commits.
5. **PROGRESS.md.** Update it: state, decisions, open PRs, external services, next steps, and the exact next prompt. Commit it to `main` through the progress branch/PR flow below. If `main` can't take it right now, push it on `claude/session-progress` and say so.
6. **Cleanup.** Remove worktrees and temp branches you created. Cancel pending check-ins (send_later) and say which PR subscriptions remain.
7. **Verify.** Re-run `git status` and `git log origin/<branch>..<branch>` for every branch. Both must show nothing.
8. Tell the user **"✅ Safe to clear"** with a 3-line summary. If anything could not be saved, say **"⚠️ Not safe yet"** and what is missing instead.

PROGRESS.md changes go on branch `claude/session-progress`. Open a PR for it, and merge only with the user's OK. Once the user has said a progress-only PR may be merged, later progress-only updates may be merged without asking again.

## Project conventions

- Monorepo: npm workspaces (`packages/shared`, `apps/web`, `apps/extension`). `apps/android` is Gradle. The backend is in `supabase/`.
- Schema changes happen only through new files in `supabase/migrations/`, then `scripts/gen-types.sh`.
- Never put the Supabase secret key (`sb_secret_…`) in any app. Apps use the publishable key.
- Don't merge PRs without the user's explicit OK.
- Checks: `npm run typecheck && npm test && npm run build` at the root. Deno tests are in `supabase/functions`. Android: `./gradlew :app:testDebugUnitTest :app:assembleDebug`.
