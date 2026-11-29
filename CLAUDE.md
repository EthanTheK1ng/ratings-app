# Ratings — notes for Claude

A website for rating books, movies and plays. Each person signs in and has
their own private ratings. Made for phones, works on computers too.

- **Live site:** https://ethan-ratings.vercel.app
- **Repo:** EthanTheK1ng/ratings-app. Vercel project `ratings` (team `ethan-7a81`).
- **Deploying:** the Vercel project isn't linked to the repo, so a push alone
  doesn't go live. After pushing `main`, deploy with the Vercel connector's
  `create_deployment` (project `ratings`, target `production`, `gitSource`
  github / EthanTheK1ng / ratings-app / ref `main`), then check the live files.
  If the owner links the repo in Vercel (Settings > Git), pushes deploy by themselves.
- **Database / auth:** Supabase project `edcmnuriwutqxprzhkhz`, the same one as
  the School Planner (EthanTheK1ng/planner-app), so planner accounts work here.
  It is shared with the owner's other apps: only touch `ratings_*` tables.

## How the owner wants to work

- **Push changes live automatically.** When asked for a change, make it, test it,
  commit, and push to `main` without asking for approval. Say when it's live.
- Still ask first before anything that could lose data or lock people out
  (deleting data or accounts, dropping tables, removing access rules).
- The owner isn't a programmer: explain in plain language and keep replies short.
- It should have its own look, not be a copy of the planner.

## How the app is built

- Plain HTML/CSS/JS. `index.html` loads, in order: Supabase JS (CDN),
  `auth.js`, `lookup.js`, `app.js`. Styles in `style.css` (warm editorial look,
  Fraunces + DM Sans; books green, movies red, plays gold; dark theme via
  `html[data-theme="dark"]`).
- Build (`npm run build` → `build.mjs`): copies the site files into `dist/` and
  draws the app icons (180/192/512 PNG) from `icons/ratings.svg` with sharp.
  A new top-level file must be added to the `files` list in `build.mjs`.
- `auth.js`: sign-in screen (email + password) and guest mode (Supabase
  anonymous sign-in; a guest can turn into a real account in Settings and keeps
  their ratings). Welcome screen shows until `ratings-returning` is set.
- `app.js`: the three tabs, poster grid, stats, filters, search, sort, the
  add/edit sheet (half-star rating, review, date, theater for plays, favorite)
  and Settings (theme synced to `ratings_settings`). Ratings are cached in
  localStorage per person.
- Pictures (`lookup.js`): Open Library for books, Wikipedia for movies and plays
  (`pilicense=any` for real posters), iTunes as a movie-poster backup. The
  picture follows the typed title until the person picks or removes one.
  Saved items without a picture get one on load (exact title matches only).
- Sharper pictures: books use Open Library's `-L` size; movies prefer the
  iTunes poster (600x900) for the same title and year, because Wikipedia only
  keeps ~250px movie posters. `hiRes()` upgrades older saved addresses when
  shown, and `sharpenPosters()` swaps saved Wikipedia movie posters for iTunes
  ones (a few per visit). iTunes returns nothing to cloud test machines and
  Wikipedia rate-limits them, so tests fake both with `page.route` (match the
  host at the start of the URL: picture addresses also appear in Supabase queries).
- Loading screen: stays up until the ratings and every cover are loaded
  (`waitForPictures`, gives up after 12s), with a "Loading pictures" count.
  Covers fade in only once loaded. `sw.js` (service worker) saves cover
  pictures on the device (only pictures, never the app files).

## Changing the database

- Add a file in `supabase/migrations/` and apply it with the Supabase connector.
  Keep personal details out of migration files.
- After schema changes, run the Supabase security advisor.

## Testing

- No test suite yet. Check changes in a browser with Playwright (pre-installed in
  cloud sessions) against `python3 -m http.server`. Guest sign-in creates real
  anonymous users: delete test guests and their rows afterwards.
