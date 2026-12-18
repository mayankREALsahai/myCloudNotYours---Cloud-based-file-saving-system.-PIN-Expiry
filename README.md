# myCloudNotYours 

Try here: 

Web App: https://sahai-cloud.vercel.app

Android/Ios App: https://expo.dev/accounts/mayank-sahai/projects/mycloudnotyours/builds/4d680501-fc6a-4c39-9121-89141609d67c (get APK from here)
(or Scan QA for APK)
<img width="327" height="324" alt="image" src="https://github.com/user-attachments/assets/b110fded-5e19-40fd-bf9c-fdb65fed0221" />


A small personal drop box for moving text, links, and files between your phone and computer. Write a title, paste a note or link, attach anything, and it appears on every device that has the page open.

## Features

- **Collapsible composer.** Starts hidden behind a round **POST** button; tap to expand or collapse.
- **Optional title, text, links, voice notes, and any file.** Blank titles default to "Untitled". Drag and drop, paste, pick files, or record audio directly from your mic. Multiple files upload at once with progress bars.
- **Link previews.** Pasted links show the page title and image.
- **Copy title, Copy text, Open, Download, and Copy link** for every item. Images, videos, and audio play inline.
- **Color-coded cards.** Posts cycle through red, blue, and green borders.
- **Expiry per post:** Never, 1 hour, 1 day, 3 days, 7 days, or a custom amount.
- **Protect per post.** Lock a post with its own PIN. Locked posts show only the title until the PIN is entered. Each time you turn Protect on, you set a new PIN.
- **Edit and delete** posts. Locked posts ask for the PIN first.
- **Dark mode.**
- **Installable PWA.** Install directly from Chrome, Edge, or Safari ("Add to Home Screen") as a standalone app.

## Install as PWA

You can install the web app directly from your browser without an app store:

- **Chrome / Edge (Desktop & Android):** Open `https://sahai-cloud.vercel.app` and click the **Install** icon in the address bar (or menu → **Install app**).
- **Safari (iPhone / iPad):** Open the site → tap **Share** → **Add to Home Screen**.

The service worker (`public/sw.js`) caches only static UI assets (`/_next/static/*`, icons, manifest) and **never** caches `/api/*` routes or Supabase file URLs, so the feed stays fresh and locked posts are never cached on disk.

## Android app

The same drop box is also available as a native Android app, built with [Expo](https://expo.dev) (React Native) in the `mobile/` folder. It talks to the same API as the website, so anything you post on one shows up on the other.

- Tap the round **POST** button to expand the composer; pick photos, videos, and files or record voice notes with the mic, with progress for each upload.
- Unlock Protected posts with the PIN, and play videos and audio inline.
- Open or save any file through the Android share sheet.
- Copy title, text, and links, edit, and delete posts.

**Install the APK**

1. Build it with [EAS Build](https://docs.expo.dev/build/introduction/) (runs in Expo's cloud):

   ```bash
   cd mobile
   npx eas-cli login
   npx eas-cli build --platform android --profile preview
   ```

2. When the build finishes, open the download link on your Android phone.
3. Install the APK. If Android asks, allow installs from your browser.

If you change the Vercel domain, update `API_BASE` in `mobile/src/config.ts` and rebuild.

## Tech stack

- [Next.js](https://nextjs.org) (App Router) and React 19
- [Tailwind CSS](https://tailwindcss.com) v4
- [Supabase](https://supabase.com) for Postgres and private file storage
- [Vercel](https://vercel.com) for hosting and the daily cleanup cron
- [Expo](https://expo.dev) (React Native) for the Android app

## How it works

- The browser never talks to Supabase directly. All reads and writes go through the Next.js server routes in `src/app/api`, using the Supabase service role key.
- Files upload straight from the browser to Supabase Storage, so large files don't pass through Vercel.
- PINs are stored as salted scrypt hashes. After a correct PIN, the server issues a token that lasts 2 hours.
- A daily cron (`/api/cron/cleanup`, set in `vercel.json`) deletes expired posts and uploads that never finished.
- The feed refreshes every 4 seconds and when the window regains focus.

**Limits:** Supabase's free tier caps each file at 50 MB. Anyone with the app URL can see unlocked posts, so use a URL you don't share publicly.

## Project structure

```
supabase/schema.sql          database tables and storage bucket (run once in Supabase)
src/app/api/posts/           create, list, edit, delete, unlock, and complete posts
src/app/api/files/[fileId]   redirects to a short-lived signed file URL
src/app/api/cron/cleanup     daily cleanup job
src/components/              Dashboard, Composer, PostCard, Header, ThemeToggle
src/lib/                     server data layer, PIN handling, expiry, link previews
src/app/manifest.ts          PWA web app manifest
public/sw.js                 service worker (caches static assets only, never /api/*)
mobile/App.tsx               Android app screen (Expo)
mobile/src/                  app components, API client, and config
```

## Setup

### 1. Supabase

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste the contents of `supabase/schema.sql`, and click **Run**.
3. Go to **Settings → API** and copy the **Project URL** and the **service_role** key.

Keep the service_role key secret. Never add it to browser code or prefix it with `NEXT_PUBLIC_`.

### 2. Run locally (optional)

```bash
npm install
cp .env.example .env.local   # then fill in the values
npm run dev
```

Open http://localhost:3000.

### 3. Deploy on Vercel

1. Import this repo at [vercel.com/new](https://vercel.com/new).
2. Add these environment variables before deploying:

| Name | Value |
|---|---|
| `SUPABASE_URL` | Project URL from Supabase |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key from Supabase |
| `CRON_SECRET` | a long random string (`openssl rand -hex 32`) |
| `NEXT_PUBLIC_REPO_URL` | `https://github.com/mayankREALsahai/myCloudNotYours---Cloud-based-file-saving-system.-PIN-Expiry` |

3. Deploy. Every push to `main` redeploys automatically.

## Environment variables

See [`.env.example`](.env.example).

| Variable | Used by | Purpose |
|---|---|---|
| `SUPABASE_URL` | server | Supabase project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | server | database and storage access (secret) |
| `CRON_SECRET` | server | authorizes the cleanup cron |
| `NEXT_PUBLIC_REPO_URL` | browser | shows the Repo link in the header (optional) |
