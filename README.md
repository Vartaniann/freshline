# FreshLine

Barbershop queue app — customers scan a code, join the line, and get notified
when it's their turn. This is the real, deployable version of the prototype,
wired up to Supabase instead of the demo-only storage used in the preview.

## What's already done

- Full React app (customer + staff views), multi-chair support, live wait
  estimates
- Supabase schema with atomic ticket numbering and chair assignment (safe
  against two people joining or two staff calling "next" at the same instant)
- Real-time updates via Supabase (no more polling)
- PWA setup — installable to a phone's home screen, works full-screen, has
  an offline-friendly service worker
- Deep links so each shop can have its own QR code (`/join/fade-club`)
- App icons

## What you still need to do

Nothing here can be done without your own accounts/logins, so these steps are
on you — should take about 20–30 minutes total.

### 1. Create a Supabase project

1. Go to [supabase.com](https://supabase.com) → New project (free tier is fine)
2. Once it's created, open **SQL Editor** → **New query**
3. Paste in the contents of `supabase/schema.sql` (in this project) and run it
   — this creates the tables, the seed shops, and the two functions the app
   calls (`join_queue`, `call_next`)
4. Go to **Project Settings → API** and copy the **Project URL** and **anon
   public key**

### 2. Configure the app

```bash
cp .env.example .env
```

Paste your Project URL and anon key into `.env`.

### 3. Install and run locally

```bash
npm install
npm run dev
```

Open the printed `localhost` URL. Try both roles — join as a customer in one
tab, manage the queue as staff in another, and watch them sync live.

### 4. Deploy

Push this folder to a GitHub repo, then:

- **Vercel**: import the repo at [vercel.com/new](https://vercel.com/new).
  Add the two env vars from your `.env` in the project settings. The included
  `vercel.json` handles routing.
- **Netlify**: same idea via [app.netlify.com](https://app.netlify.com) —
  `netlify.toml` is already set up. Add the env vars in Site settings →
  Environment variables.

Either way you'll get a real URL like `freshline.vercel.app`.

### 5. Set up each shop's QR code

Once deployed, each shop's join link is:

```
https://your-app-url.com/join/fade-club
https://your-app-url.com/join/blade-and-bone
https://your-app-url.com/join/clipper-house
```

(the last part is the shop's `id` in the `shops` table). Generate a QR code
for each URL — any free QR generator works (e.g. qr-code-generator.com) — and
print it for the shop counter/mirror. To add a new shop, insert a row into
the `shops` table in Supabase.

### 6. Install to home screen

- **iPhone**: open the URL in Safari → Share → Add to Home Screen
- **Android**: open in Chrome → the browser will usually prompt automatically,
  or use the ⋮ menu → Add to Home screen

It'll open full-screen with no browser bar, like a native app.

## Known gaps to know about

- **Notifications only fire while the tab/app is open.** For real background
  push notifications (phone buzzes even with the app closed), you'd add
  Firebase Cloud Messaging or a similar push service — that's a bigger lift
  and worth doing once you've validated shops actually want this.
- **No staff login yet.** Right now anyone with the link can manage any
  shop's queue. Before real use, add Supabase Auth so staff sign in and can
  only manage their own shop (the RLS policies in `schema.sql` are
  intentionally permissive for now — there's a comment marking where to
  tighten them).
- **QR scanning is simulated** with a shop picker, not a camera. Once shops
  have real printed codes, customers will just open their phone camera
  (no in-app scanner needed) and it'll open the deep link directly — so this
  is actually less work than it sounds.

## Project structure

```
src/
  App.jsx              all screens (landing, customer flow, staff flow)
  lib/supabaseClient.js Supabase client setup
  lib/queue.js          all data access — swap this file if you ever
                         change backends
  index.css             fonts, colors, animations
supabase/schema.sql      run this once in Supabase's SQL editor
public/icons/            app icons for the home-screen install
```
