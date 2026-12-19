# Habit Tracker

A personal habit tracker for your phone. It installs to the Home Screen, works offline, and keeps **all of its data on the phone itself**: no account, no server.

- Tick a habit in one tap. **Count** habits ("8 glasses") get − / + buttons, or tap the number to type it.
- Schedules: **every day**, **chosen weekdays** (e.g. Mon/Wed/Fri) or **N times a week**.
- **Streaks follow the schedule.** A Mon/Wed/Fri habit is not broken by Tuesday, and today never breaks a streak while it is still open.
- Today: a progress ring, a 7-day dot strip on every habit, and an "All done" card when the day is complete.
- Per habit: a heatmap since it started (up to 12 months), 7/30/90-day completion rates, current and best streak, which weekdays you miss most, and your notes.
- Step back to earlier days to log late. Add a one-line note to any day.
- Drag to reorder; archive, restore and delete habits. Export a backup file and import it back.
- Light and dark mode.

Designs: [`phone app`](../docs/superpowers/specs/2026-12-19-habit-tracker-phone-ui-design.md), [`original server version`](../docs/superpowers/specs/2026-12-19-habit-tracker-design.md).

## Use it on your phone

Open **https://sibtain-raza.github.io/fullstack-learn-src/** on the phone, then:

- **iPhone (Safari):** tap Share → **Add to Home Screen**. Do this: Safari may delete a website's data after 7 days without a visit, but not for apps on the Home Screen. The Home Screen app has **its own storage**, so habits logged in Safari before installing don't appear in it: export a backup in Safari and import it in the app.
- **Android (Chrome):** menu ⋮ → **Install app** (or **Add to Home screen**).

Open it from the new icon from then on. It works without internet.

### Where your data lives, and backups

Everything is stored in the browser on that phone (IndexedDB). That means:

- It is private to the phone and needs no internet.
- **It is lost if you clear the browser's site data, uninstall the browser, or change phones**, unless you have a backup.
- It does not sync between devices.

So: **Habits → Backup → Export backup** now and then. On iPhone this opens the share sheet; save the file to Files or send it to yourself. The Backup card reminds you when your last backup is 14 days old. **Import backup** replaces everything with the file's contents, after checking the whole file first.

Backup files use the same format as the earlier server version's JSON export, so data moves between them.

## Hosting

The app is static files, published to GitHub Pages by [`.github/workflows/habit-tracker-pages.yml`](../.github/workflows/habit-tracker-pages.yml) on every push to `master` that touches `habit-tracker/web/`.

One-time setup: repository **Settings → Pages → Source: GitHub Actions**. GitHub Pages on a free plan needs the repository to be **public**.

Any static host works too: `cd web && npm run build` and serve `web/dist/` (paths are relative, so any folder is fine).

## Develop

You need Node 22+ (and Go 1.24+ for the server version).

```sh
cd web && npm install
npm run dev   # Vite with hot reload on http://localhost:5173
make test     # go vet, Go tests, and Vitest
make e2e      # builds the app, then drives it with Playwright in an iPhone-sized window
```

After changing `web/public/icon.svg`, run `node web/scripts/icons.mjs` to redraw the PNG icons.

### Layout

```
web/src/rules.ts     domain rules (schedules, streaks, stats); a port of internal/habit
web/src/db.ts        IndexedDB storage
web/src/api.ts       the data layer the pages call; export/import
web/src/pages        Today, Habits, habit detail
web/public           manifest, icons, service worker (offline)
e2e/                 end-to-end smoke test
cmd/, internal/      the earlier Go server version (see below)
```

### Rules worth knowing

- **"Today" is your phone's local day.** Dates are `YYYY-MM-DD` in local time, so a tick at 23:50 lands on the right day.
- **Weeks start on Monday.**
- **Done** means value ≥ 1 for yes/no habits, and value ≥ target for count habits.
- **Changing a habit's target or schedule re-judges its history.** Raising "8 glasses" to 10 can end a streak built on 8s.
- **Days before a habit's start date never count as misses.**
- **Weekly habits** count a streak in weeks that reached N days. The current week counts once it reaches N, and never breaks the streak while it is in progress.
- **Import replaces everything,** and only after the whole file has been checked. A bad file changes nothing.


## The earlier server version

Before the phone app, this was a Go server with SQLite and a password login, shipped as one binary that embeds the web app. That code is still here, with its tests, and still builds; the phone app no longer uses it, and the binary now serves the phone app as plain files.

```sh
make build
HABIT_PASSWORD='your password' HABIT_SECRET="$(openssl rand -hex 32)" ./bin/habit-tracker
```

| Setting | Meaning |
|---|---|
| `HABIT_PASSWORD` (required) | The password for the API. |
| `HABIT_SECRET` (required, ≥ 32 characters) | Signs the login cookie. |
| `-addr` | Address to listen on (default `:8080`). |
| `-db` | SQLite file (default `habits.db`). |

### Server API

All endpoints are under `/api` and need the session cookie, except `POST /api/login`. Errors are `{"error": "..."}`.

```
POST   /api/login                     {password}
POST   /api/logout
GET    /api/session
GET    /api/habits[?archived=1]
POST   /api/habits                    habit
PUT    /api/habits/{id}               habit
DELETE /api/habits/{id}
POST   /api/habits/reorder            {ids: [...]}
PUT    /api/habits/{id}/entries/{date} {value, note}
GET    /api/today?date=YYYY-MM-DD
GET    /api/habits/{id}/stats?date=YYYY-MM-DD
GET    /api/export
POST   /api/import                    export file
```
