# Setting up Strato

About 15 minutes. You need Node 22+, a free [Supabase](https://supabase.com) account, and for Android: Android Studio (or JDK 21 + Android SDK 36).

## 1. Create the Supabase project

1. supabase.com → **New project**. Name it `strato`, pick the region closest to you, save the database password somewhere safe.
2. Wait for it to finish provisioning (~2 min).
3. **Project Settings → API**: copy the **Project URL** and the **anon / publishable key**. Both are safe to ship in clients; access is enforced by the database rules.
   Never put the `service_role` / secret key in any app.

> Free projects pause after ~7 days without traffic. Un-pause from the dashboard; no data is lost.

## 2. Push the database and the edge function

From the repo root:

```bash
npx supabase login
```

```bash
npx supabase link --project-ref <your-project-ref>
```

The project ref is the `xxxx` in `https://xxxx.supabase.co`.

```bash
npx supabase db push
```

This creates the `collections` and `items` tables, the row-level security rules, the private `media` storage bucket and its policies, and enables realtime for both tables.

```bash
npx supabase functions deploy scrape
```

This deploys the link-preview function. It only answers signed-in users.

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
| Android | `apps/android/.env` | `SUPABASE_URL`, `SUPABASE_ANON_KEY` |

```bash
cp apps/web/.env.example apps/web/.env && cp apps/extension/.env.example apps/extension/.env && cp apps/android/.env.example apps/android/.env
```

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
