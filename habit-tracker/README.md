# Habit Tracker

A personal habit tracker: a Go server with a SQLite database and a React web app, shipped as **one binary**.

- Tick a habit in one tap. **Count** habits ("8 glasses") get − / + buttons.
- Schedules: **every day**, **chosen weekdays** (e.g. Mon/Wed/Fri) or **N times a week**.
- **Streaks follow the schedule.** A Mon/Wed/Fri habit is not broken by Tuesday, and today never breaks a streak while it is still open.
- Per habit: a 12-month heatmap, 7/30/90-day completion rates, current and best streak, which weekdays you miss most, and your notes.
- Step back to earlier days to log late. Add a one-line note to any day.
- Archive, restore, reorder and delete habits. Export everything as JSON and import it back.
- Works in a phone browser and in dark mode.

The design and its reasoning are in [`docs/superpowers/specs/2026-12-19-habit-tracker-design.md`](../docs/superpowers/specs/2026-12-19-habit-tracker-design.md).

## Run it

You need Go 1.24+ and Node 22+.

```sh
make build
HABIT_PASSWORD='your password' HABIT_SECRET="$(openssl rand -hex 32)" ./bin/habit-tracker
# open http://localhost:8080
```

| Setting | Meaning |
|---|---|
| `HABIT_PASSWORD` (required) | The password you log in with. |
| `HABIT_SECRET` (required, ≥ 32 characters) | Signs the login cookie. Keep it the same between restarts, or you will be logged out. |
| `-addr` | Address to listen on (default `:8080`). |
| `-db` | SQLite file (default `habits.db`). Back it up, or use **Export JSON** on the Habits page. |

A login lasts 30 days. Five wrong passwords from one address lock logins from that address for a minute. If you put the server on the internet, run it behind HTTPS (a reverse proxy such as Caddy). The cookie is marked `Secure` when the proxy sends `X-Forwarded-Proto: https`.

## Develop

```sh
export HABIT_PASSWORD=dev HABIT_SECRET=dev-secret-dev-secret-dev-secret-00
make dev     # Go API on :8080 and Vite with hot reload on http://localhost:5173
make test    # go vet, Go tests, and Vitest
make e2e     # builds, then runs a Playwright smoke test against the real binary
```

### Layout

```
cmd/server        entry point: configuration, graceful shutdown
internal/habit    domain rules (schedules, streaks, stats); no I/O and no clock
internal/store    SQLite persistence with embedded migrations
internal/api      JSON API, cookie sessions, login rate limiting, serving the web app
web/              React + TypeScript + Vite; the build is embedded into the binary
e2e/              end-to-end smoke test
```

### Rules worth knowing

- **"Today" comes from your browser, never the server.** Dates are `YYYY-MM-DD` in your local time and are sent with each request, so a tick at 23:50 lands on the right day wherever the server runs.
- **Weeks start on Monday.**
- **Done** means value ≥ 1 for yes/no habits, and value ≥ target for count habits.
- **Changing a habit's target or schedule re-judges its history.** Raising "8 glasses" to 10 can end a streak built on 8s.
- **Days before a habit's start date never count as misses.**
- **Weekly habits** count a streak in weeks that reached N days. The current week counts once it reaches N, and never breaks the streak while it is in progress.
- **Import replaces everything,** and only after the whole file has been checked. A bad file changes nothing.

### API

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
