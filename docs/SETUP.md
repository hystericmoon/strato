# Setting up Strato

About 15 minutes. You need Node 22+, a free [Supabase](https://supabase.com) account, and for Android: Android Studio (or JDK 21 + Android SDK 36).

## 1. Create the Supabase project

1. supabase.com → **New project**. Name it `strato`, pick the region closest to you, save the database password somewhere safe.
2. Wait for it to finish provisioning (~2 min).
3. **Project Settings → API Keys**: copy the **Project URL** and the **publishable key** (`sb_publishable_…`). Both are safe to ship in clients; access is enforced by the database rules. The apps' `*_ANON_KEY` variables take this key.
   Never put the **secret key** (`sb_secret_…`) in any app, Vercel or chat: it bypasses every rule.

> Free projects pause after ~7 days without traffic. Un-pause from the dashboard; no data is lost.

## 2. Push the database and the edge function

For automation (CI, Claude) use a **scoped personal access token**: Account → Access tokens → Generate token, resource **Project → strato**, expiry ~30 days. Grant only:

| Section | Item | Level |
|---|---|---|
| Project | Project settings | Read and write |
| Database | Database | Read and write |
| Database | Migrations | Read and write |
| Application services | API keys, API key secrets | Read only |
| Application services | Auth config | Read and write |
| Application services | Edge Functions | Read and write |

Tokens can't be edited: to change access, delete and recreate. A project-scoped token can't list projects or run `supabase whoami`, so always pass the project ref.

From the repo root (Supabase CLI v3):

```bash
export SUPABASE_ACCESS_TOKEN=sbp_...
```

```bash
npx supabase link --remote=<your-project-ref>
```

The project ref is the `xxxx` in `https://xxxx.supabase.co`.

```bash
npx supabase db push
```

`db push` connects with the database password (`SUPABASE_DB_PASSWORD`). Without it, paste `supabase/migrations/*.sql` into the dashboard **SQL editor** in order.

This creates the `collections` and `items` tables, the row-level security rules, the private `media` storage bucket and its policies, and enables realtime for both tables.

```bash
npx supabase functions deploy scrape --remote=<your-project-ref> --use-api
```

This deploys the link-preview function (`--use-api` bundles on Supabase's side, so no Docker). It only answers signed-in users. In a non-interactive run the CLI asks for confirmation: add `--yes`.

**Check it worked:** Dashboard → **Table Editor** shows `collections` and `items` with a shield icon (RLS on). **Storage** shows a `media` bucket marked *Private*. **Edge Functions** lists `scrape`.

## 3. Auth settings

Dashboard → **Authentication**:

- **Sign In / Providers → Email**: enabled (default). Decide on **Confirm email**: on = users must click a link before signing in (recommended for real users); off = faster while you're testing alone.
- **URL Configuration → Site URL**: the URL you'll host the web app on (for local work: `http://localhost:5173`). Confirmation and password-reset emails link here.

## 4. Configure the apps

Each app reads the same two values. Copy the example file and fill it in; the real files are git-ignored.

| App | File | Variables |
|---|---|---|
| Web | `apps/web/.env` | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` |
| Extension | `apps/extension/.env` | `WXT_SUPABASE_URL`, `WXT_SUPABASE_ANON_KEY` |
| Android | `apps/android/.env` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `WEB_APP_URL` (optional, for "Forgot password?") |

```bash
cp apps/web/.env.example apps/web/.env && cp apps/extension/.env.example apps/extension/.env && cp apps/android/.env.example apps/android/.env
```

## 4b. Host the web app (Vercel)

The web app is a static Vite build; no server.

1. Vercel → **Add New → Project** → import the repo.
2. **Root Directory**: `apps/web`. Framework: Vite (detected). Vercel installs from the repo root, so `@strato/shared` resolves.
3. Env vars for **Production and Preview**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (publishable key).
4. Supabase → **Authentication → URL Configuration**: Site URL = the production URL; add `https://*-<team>.vercel.app/**` to Redirect URLs so preview deploys can confirm sign-ups.

Vercel Hobby is non-commercial only; for a paid product use Pro or Cloudflare Pages.

## 5. Run

```bash
npm install
```

**Web**

```bash
npm run dev -w @strato/web
```

Open the printed URL, create an account, save a link.

**Chrome extension**

```bash
npm run dev -w @strato/extension
```

WXT opens a Chrome window with the extension loaded and reloads it on change. For your everyday Chrome: `npm run build -w @strato/extension`, then `chrome://extensions` → Developer mode → **Load unpacked** → `apps/extension/.output/chrome-mv3`. Sign in from the extension's Options page.

**Android**

Open `apps/android` in Android Studio and press Run, or:

```bash
cd apps/android && ./gradlew :app:installDebug
```

## 6. Smoke test across devices

1. Web: save a link into a new collection.
2. Extension: click **Sync now** → it appears under the *Strato* bookmarks folder.
3. Android: share a page to Strato from Chrome → within a minute it appears on web (realtime) and in Chrome bookmarks after the next sync.
4. Delete it on web → it disappears from the extension's bookmarks and the phone after their next sync.

## Android releases

Every change to `apps/android` that lands on `main` builds a signed APK and publishes it at [releases/latest](https://github.com/hystericmoon/strato/releases/latest), which is where the app looks for updates. It can also be started by hand: **Actions → Android release → Run workflow**.

### Once: create the signing key

On your own computer, from a copy of this repo (Java is needed; the script says if it's missing):

```bash
bash scripts/android-signing-key.sh
```

It saves the key in `~/strato-signing/` and, if the [GitHub CLI](https://cli.github.com) is signed in (`gh auth login`), sends GitHub what it needs. Otherwise it tells you what to paste where:

| Kind | Name |
|---|---|
| Secret | `ANDROID_KEYSTORE_BASE64`, `ANDROID_STORE_PASSWORD`, `ANDROID_KEY_PASSWORD` |
| Variable (public values) | `SUPABASE_URL`, `SUPABASE_ANON_KEY` (publishable key), `WEB_APP_URL` |

Until all six exist, the workflow builds nothing and lists what is missing.

**Back up `~/strato-signing/` in a password manager.** Android only installs an update signed with the same key. Lose it and everyone has to uninstall and reinstall.

### Once: reinstall on the phone

A test build installed earlier is signed with a different key, so the first release can't update it:

1. Open the old app with internet on and wait until everything has synced. Anything not yet uploaded is lost when you uninstall.
2. Uninstall Strato.
3. Download the `.apk` from [releases/latest](https://github.com/hystericmoon/strato/releases/latest) on the phone and open it (allow installs from your browser when asked).
4. Sign in again and turn the edge tab back on.

Later updates install over the app.

## Changing the schema later

See the "Schema changes" section in the root `README.md`: new migration → test locally → `npx supabase db push` → regenerate types → update the Android models.

## Troubleshooting

| Symptom | Cause / fix |
|---|---|
| Web shows a setup error screen | `.env` missing or the dev server was started before you created it; restart it. |
| "Invalid login credentials" right after sign-up | Email confirmation is on; click the link in the email first. |
| Link previews never fill in | `scrape` isn't deployed, or you're signed out (it requires a session). Check **Edge Functions → scrape → Logs**. |
| Images don't show | Expected if you uploaded them before running `db push`. New uploads go to the private bucket and show through signed links. |
| Everything stopped working after a week | The free project paused; resume it in the dashboard. |
