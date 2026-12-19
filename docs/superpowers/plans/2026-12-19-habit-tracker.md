# Habit Tracker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A single-user habit tracker: a Go server with SQLite and a React frontend embedded in one binary.

**Architecture:** `internal/habit` is pure domain logic (schedules, streaks, stats) with no I/O. `internal/store` persists habits and entries in SQLite. `internal/api` exposes JSON over HTTP behind a cookie session. `web/` is a Vite React app that is built into `web/dist` and embedded by the Go binary.

**Tech Stack:** Go 1.24 stdlib `net/http` (method+path patterns), `modernc.org/sqlite` (pure Go, no cgo), React 19 + TypeScript + Vite, Vitest for frontend logic, Playwright (pre-installed) for one end-to-end smoke test.

**Spec:** `docs/superpowers/specs/2026-12-19-habit-tracker-design.md`

## Global Constraints

- Everything lives under `habit-tracker/`; Go module path `habittracker`.
- Dates are `YYYY-MM-DD` strings in the user's local time; the server never derives "today" from its own clock. Weeks start Monday.
- The server refuses to start unless `HABIT_PASSWORD` and `HABIT_SECRET` are set (`HABIT_SECRET` at least 32 bytes).
- Session cookie name `ht_session`: `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` 30 days, `Secure` when the request came over TLS.
- One entry per (habit, date). Value 0 with an empty note means delete the entry.
- No dependencies beyond those named in Tech Stack.
- All JSON field names in `snake_case`.

## Review Focus

1. **Time zones near midnight:** a tick at 23:50 local time must land on that local date, even when the server is in UTC. (Test in Task 5: the entry date comes only from the request.)
2. **Changing a habit's schedule or target later:** past days are re-evaluated with the *current* definition, and nothing crashes or goes negative. (Test in Task 2: a target raised above old values gives a streak of 0, not an error.)
3. **Invalid input:** a count above 10 000, an unparseable date, an unknown habit id, `times_per_week` outside 1–7, a weekday list that is empty. Each returns 400/404 with a JSON `{ "error": "..." }`, never a 500. (Test in Task 5.)
4. **Import of a bad or partial file:** existing data must remain untouched. (Test in Task 6.)
5. **A habit created today, or ticked for the first time on a later day:** stats must not count days before `start_date` as misses (rate 100%, not 3%). (Test in Task 3.)

---

## File Structure

```
habit-tracker/
  go.mod
  Makefile                      build web, then go build; `make dev`, `make test`
  README.md
  cmd/server/main.go            env config, open store, start http server
  internal/habit/
    habit.go                    Habit, Entry, Kind, Schedule types + Validate
    schedule.go                 date helpers, IsScheduled, IsDone
    streak.go                   CurrentStreak, BestStreak
    stats.go                    Rate, Heatmap, MissedByWeekday
    *_test.go
  internal/store/
    store.go                    Open, migrations, habit + entry CRUD, Replace
    migrations/001_init.sql
    store_test.go
  internal/api/
    server.go                   New(Store, Config) http.Handler, routing, JSON helpers
    auth.go                     login/logout, signed cookie, rate limit, middleware
    habits.go                   habit + entry + today handlers
    stats.go                    stats + export/import handlers
    *_test.go
  web/
    embed.go                    package web; //go:embed all:dist
    package.json, vite.config.ts, tsconfig.json, index.html
    src/main.tsx, App.tsx, api.ts, dates.ts, dates.test.ts, styles.css
    src/pages/Login.tsx, Today.tsx, Habits.tsx, HabitDetail.tsx
    src/components/HabitForm.tsx, Heatmap.tsx
  e2e/smoke.mjs                 Playwright script against the built binary
```

---

### Task 1: Domain types, validation and schedules

**Files:**
- Create: `habit-tracker/go.mod`, `internal/habit/habit.go`, `internal/habit/schedule.go`
- Test: `internal/habit/schedule_test.go`

**Interfaces:**
- Produces:
  ```go
  type Kind string        // "check" | "count"
  type ScheduleType string // "daily" | "weekdays" | "weekly"
  type Schedule struct {
      Type         ScheduleType `json:"type"`
      Weekdays     []int        `json:"weekdays,omitempty"`       // 0=Mon..6=Sun, for "weekdays"
      TimesPerWeek int          `json:"times_per_week,omitempty"` // 1..7, for "weekly"
  }
  type Habit struct {
      ID int64; Name, Emoji, Color string; Kind Kind
      Target int; Unit string   // Target>=1 for count, 1 for check
      Schedule Schedule; StartDate string; Archived bool; Position int
  }   // json tags snake_case
  type Entry struct { HabitID int64; Date string; Value int; Note string }
  func (h Habit) Validate() error            // name 1..80 chars, rules above, StartDate parses
  func ParseDate(s string) (time.Time, error) // strict YYYY-MM-DD, UTC midnight
  func FormatDate(t time.Time) string
  func Weekday(d time.Time) int              // 0=Mon..6=Sun
  func WeekStart(d time.Time) time.Time      // Monday of d's week
  func (h Habit) IsScheduled(d time.Time) bool  // false before StartDate; weekly: true every day
  func (h Habit) IsDone(value int) bool
  ```

- [ ] **Step 1: Write failing tests** `TestIsScheduled` (table: daily any day → true; weekdays [0,2,4] on 2026-12-21 Mon → true, 2026-12-22 Tue → false; any schedule on the day before StartDate → false), `TestIsDone` (check: 0→false, 1→true; count target 8: 7→false, 8→true), `TestValidate` (errors for: empty name, count with target 0, weekdays with empty list or value 7, weekly with times_per_week 0 or 8, start_date "2026-13-01"), `TestWeekStart` (2026-12-20 Sun → 2026-12-14).
- [ ] **Step 2:** `cd habit-tracker && go test ./internal/habit/` → FAIL (undefined).
- [ ] **Step 3:** Implement. Do all date arithmetic on UTC-midnight `time.Time` values to avoid DST jumps.
- [ ] **Step 4:** `go test ./internal/habit/` → PASS.
- [ ] **Step 5:** Commit `habit-tracker: domain types and schedules`.

### Task 2: Streaks

**Files:** Create `internal/habit/streak.go`; Test `internal/habit/streak_test.go`

**Interfaces:**
- Consumes: Task 1.
- Produces:
  ```go
  // values maps date string -> entry value for this habit.
  func CurrentStreak(h Habit, values map[string]int, today string) (int, error)
  func BestStreak(h Habit, values map[string]int, today string) (int, error)
  ```
  The rules are in the spec under "Streaks". `BestStreak` scans from StartDate to today and is ≥ `CurrentStreak`.

- [ ] **Step 1: Failing tests** (with today = 2026-12-19, a Saturday):
  - `TestStreakDailyTodayOpen`: done 12-16, 12-17, 12-18, today not done → current 3.
  - `TestStreakDailyTodayDone`: done 12-16 to 12-19 → 4.
  - `TestStreakDailyGap`: done 12-15, 12-17, 12-18 → 2; best 2.
  - `TestStreakWeekdaysSkipsUnscheduled`: weekdays Mon/Wed/Fri, done 12-14, 12-16, 12-18 → 3.
  - `TestStreakWeeklyCurrentWeekInProgress`: 3×/week, StartDate 11-30; the weeks of 11-30 and 12-07 each have 3 done days, the current week (from 12-14) has 1 → 2.
  - `TestStreakRespectsStartDate`: StartDate 12-18, done 12-18 and 12-19 → 2 (days before the start are not misses).
  - `TestStreakTargetRaised`: count target 10, past values all 8 → current 0, best 0, no error.
  - `TestBestStreak`: daily, done 12-01 to 12-05, then 12-18 → best 5, current 1.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Return an error only for an unparseable `today`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `habit-tracker: schedule-aware streaks`.

### Task 3: Stats

**Files:** Create `internal/habit/stats.go`; Test `internal/habit/stats_test.go`

**Interfaces:**
- Produces:
  ```go
  // Rate over the `days` days ending today, clipped to StartDate. Returns 0..1; 0 when nothing was scheduled.
  func Rate(h Habit, values map[string]int, today string, days int) (float64, error)
  type HeatCell struct { Date string `json:"date"`; Value int `json:"value"`; Level int `json:"level"` } // level 0..4
  func Heatmap(h Habit, values map[string]int, today string, days int) ([]HeatCell, error) // oldest first, len == days
  // Misses per weekday (index 0=Mon) over the last `days` days: scheduled, not done, before today. Always 0 for "weekly" habits.
  func MissedByWeekday(h Habit, values map[string]int, today string, days int) ([7]int, error)
  ```
  Heat level: 0 = no value; check habits: done → 4; count habits: ceil(4 × min(value, target) ÷ target).

- [ ] **Step 1: Failing tests:** `TestRateDaily` (7 days, 5 done → 5/7), `TestRateClippedToStart` (habit started yesterday, both days done, 30-day window → 1.0), `TestRateWeekly` (2×/week over 14 days ending Sunday 12-20, weeks with 3 and 1 done days → (2+1)/4 = 0.75), `TestRateNothingScheduled` → 0, `TestHeatmapLevels` (count target 8: values 0, 2, 4, 8, 12 → levels 0, 1, 2, 4, 4; len == days), `TestMissedByWeekday` (daily, 14 days, only Mondays missed → [2,0,0,0,0,0,0]; today not counted).
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `habit-tracker: completion rate, heatmap and weekday misses`.

### Task 4: SQLite store

**Files:** Create `internal/store/store.go`, `internal/store/migrations/001_init.sql`; Test `internal/store/store_test.go`

**Interfaces:**
- Consumes: `habit.Habit`, `habit.Entry`.
- Produces:
  ```go
  var ErrNotFound = errors.New("not found")
  func Open(path string) (*Store, error)  // ":memory:" works; runs embedded migrations; WAL; foreign_keys=ON
  func (s *Store) Close() error
  func (s *Store) ListHabits(ctx, includeArchived bool) ([]habit.Habit, error) // ordered by position, id
  func (s *Store) GetHabit(ctx, id int64) (habit.Habit, error)
  func (s *Store) CreateHabit(ctx, h habit.Habit) (habit.Habit, error)   // assigns ID, position = max+1
  func (s *Store) UpdateHabit(ctx, h habit.Habit) error
  func (s *Store) DeleteHabit(ctx, id int64) error                        // cascades entries
  func (s *Store) Reorder(ctx, ids []int64) error                         // position = index
  func (s *Store) PutEntry(ctx, e habit.Entry) error                      // upsert; value 0 and empty note → delete
  func (s *Store) Entries(ctx, habitID int64, from, to string) ([]habit.Entry, error) // inclusive
  func (s *Store) EntriesOn(ctx, date string) ([]habit.Entry, error)
  func (s *Store) Export(ctx) ([]habit.Habit, []habit.Entry, error)
  func (s *Store) Replace(ctx, hs []habit.Habit, es []habit.Entry) error  // one transaction, keeps given IDs
  ```
  Schema: `habits(id INTEGER PK, name, emoji, color, kind, target, unit, schedule_json, start_date, archived, position, created_at)`, `entries(habit_id REFERENCES habits ON DELETE CASCADE, date TEXT, value INTEGER, note TEXT, PRIMARY KEY(habit_id, date))`. Track the applied migration in a `schema_version` table.

- [ ] **Step 1: Failing tests:** `TestHabitCRUD` (create → get equals input with the ID set; update name; list excludes archived unless asked; delete → GetHabit returns ErrNotFound), `TestPutEntryUpsertAndDelete` (put 3, then 5 → one row with 5; put 0 with an empty note → no row; put 0 with note "sick" → row kept), `TestEntriesRange`, `TestDeleteCascades`, `TestReorder`, `TestReplaceRollsBackOnError` (Replace with an entry whose habit_id is not in the list → error, and the original data is still there), `TestReopenKeepsData` (file in `t.TempDir()`).
- [ ] **Step 2:** `go get modernc.org/sqlite && go test ./internal/store/` → FAIL.
- [ ] **Step 3:** Implement with `database/sql`; embed migrations with `//go:embed migrations/*.sql`.
- [ ] **Step 4:** Run → PASS.
- [ ] **Step 5:** Commit `habit-tracker: sqlite store`.

### Task 5: HTTP API: auth, habits, entries, today

**Files:** Create `internal/api/server.go`, `auth.go`, `habits.go`, `cmd/server/main.go`; Test `internal/api/auth_test.go`, `internal/api/habits_test.go`

**Interfaces:**
- Consumes: `*store.Store`, the `habit` package.
- Produces:
  ```go
  type Config struct { Password, Secret string; Static fs.FS /* may be nil */; Now func() time.Time /* only for cookie expiry and rate limiting */ }
  func New(s *store.Store, cfg Config) http.Handler
  ```
  Routes (all under `/api` except the static files; every route except login requires the session):
  | Method & path | Body / query | Response |
  |---|---|---|
  | `POST /api/login` | `{password}` | 204 + cookie; 401; 429 after 5 tries/min/IP |
  | `POST /api/logout` | | 204, cookie cleared |
  | `GET /api/session` | | 204 or 401 |
  | `GET /api/habits?archived=1` | | `[Habit]` |
  | `POST /api/habits` | Habit (no id) | 201 Habit |
  | `PUT /api/habits/{id}` | Habit | 200 Habit |
  | `DELETE /api/habits/{id}` | | 204 |
  | `POST /api/habits/reorder` | `{ids:[...]}` | 204 |
  | `PUT /api/habits/{id}/entries/{date}` | `{value, note}` | 200 Entry |
  | `GET /api/today?date=YYYY-MM-DD` | | `[{habit, value, note, done, scheduled, streak}]` for unarchived habits, scheduled ones first |
  Errors are always `{"error": "..."}` with 400 (validation), 401, 404, 429 or 500. Request bodies are capped at 1 MiB, values must be 0..10000, notes at most 280 characters.
  Cookie value: `base64(expiryUnix) + "." + base64(HMAC-SHA256(secret, expiryUnix))`, checked with `hmac.Equal`.
  `main.go`: flags `-addr` (default `:8080`), `-db` (default `habits.db`); exits with a clear message if the env vars are missing; serves `web.Dist` with an SPA fallback to `index.html` for paths outside `/api`.

- [ ] **Step 1: Failing auth tests:** `TestLoginWrongPassword401`, `TestLoginSetsCookie` (with the cookie, `GET /api/session` → 204), `TestTamperedCookie401`, `TestExpiredCookie401` (Config.Now moved forward 31 days), `TestLoginRateLimit` (the 6th attempt in a minute → 429), `TestProtectedRouteWithoutCookie401`.
- [ ] **Step 2: Failing habit tests:** `TestCreateAndListHabits`, `TestCreateInvalidHabit400` (each invalid case from Task 1 → 400 JSON error), `TestUnknownHabit404`, `TestPutEntryBadDate400` (`2026-02-30`, `today`), `TestPutEntryValueOutOfRange400` (10001, -1), `TestEntryDateComesFromURL` (with the server clock at 2026-12-20T00:30Z, a PUT for `2026-12-19` stores 2026-12-19), `TestTodayEndpoint` (a weekdays habit not scheduled on that date appears with `scheduled:false` after the scheduled ones; `done` and `streak` are correct).
- [ ] **Step 3:** `go test ./internal/api/` → FAIL.
- [ ] **Step 4:** Implement. Route with `mux.HandleFunc("PUT /api/habits/{id}/entries/{date}", ...)` and `r.PathValue`.
- [ ] **Step 5:** `go test ./...` → PASS; `go vet ./...` is clean.
- [ ] **Step 6:** Commit `habit-tracker: http api with session auth`.

### Task 6: HTTP API: stats, export, import

**Files:** Create `internal/api/stats.go`; Test `internal/api/stats_test.go`

**Interfaces:**
- Produces:
  | Method & path | Response |
  |---|---|
  | `GET /api/habits/{id}/stats?date=YYYY-MM-DD` | `{current_streak, best_streak, rate_7, rate_30, rate_90, heatmap:[HeatCell×365], missed_by_weekday:[7], notes:[{date,note}] (latest 20)}` |
  | `GET /api/export` | `{version:1, exported_at, habits:[Habit], entries:[Entry]}` with `Content-Disposition: attachment; filename="habits-YYYY-MM-DD.json"` |
  | `POST /api/import` | body = export format → 204; 400 if `version != 1`, any habit fails `Validate`, entries reference a missing habit, or a date or value is invalid |

- [ ] **Step 1: Failing tests:** `TestStatsShape` (heatmap length 365, keys present, numbers match Task 2 and 3 helpers for a seeded habit), `TestExportImportRoundTrip` (export → wipe → import → export again gives the same habits and entries), `TestImportInvalidLeavesDataUntouched` (an invalid habit inside an otherwise valid file → 400, and the earlier data is still returned by `GET /api/habits`), `TestImportWrongVersion400`.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3:** Implement. Validate everything first, then call `store.Replace`.
- [ ] **Step 4:** `go test ./...` → PASS.
- [ ] **Step 5:** Commit `habit-tracker: stats and json export/import`.

### Task 7: Frontend scaffold, login and Today screen

**Files:** Create everything under `web/` listed in File Structure except `Habits.tsx`, `HabitDetail.tsx`, `HabitForm.tsx`, `Heatmap.tsx`; Modify `cmd/server/main.go` to serve `web.Dist`; Create `Makefile`.

**Interfaces:**
- Consumes: the Task 5 API.
- Produces (`src/dates.ts`): `localToday(now?: Date): string` (built from local `getFullYear/getMonth/getDate`, never `toISOString`), `addDays(date: string, n: number): string`, `formatLong(date: string): string`.
- Produces (`src/api.ts`): typed `api.login(pw)`, `api.session()`, `api.today(date)`, `api.habits(archived?)`, `api.createHabit(h)`, `api.updateHabit(h)`, `api.deleteHabit(id)`, `api.reorder(ids)`, `api.putEntry(id, date, value, note)`, `api.stats(id, date)`, `api.exportUrl`, `api.importFile(file)`. A 401 response calls a registered `onUnauthorized` callback.
- Navigation: hash routes `#/` (Today), `#/habits`, `#/habit/{id}`, with a bottom tab bar on narrow screens.

- [ ] **Step 1: Failing Vitest** `dates.test.ts`: `localToday(new Date(2026, 11, 19, 23, 50))` → `"2026-12-19"`; `addDays("2026-12-31", 1)` → `"2027-01-01"`; `addDays("2026-03-29", -1)` → `"2026-03-28"` (DST weekend in Europe).
- [ ] **Step 2:** `cd web && npm install && npx vitest run` → FAIL.
- [ ] **Step 3:** Implement `dates.ts`, `api.ts`, `Login.tsx`, `App.tsx` (checks the session first, then shows Login or the app), and `Today.tsx`:
  - The header shows the date with ‹ › buttons to move back a day (and forward, up to today) for late logging.
  - Each scheduled habit is a row: emoji, name, streak flame. A check habit toggles on one tap of the row. A count habit has − / + buttons and shows `value/target unit`; a long press on the row opens a note field.
  - Below that, a collapsed section "Not scheduled today" for the rest.
  - Optimistic update; if the request fails, roll back and show an inline error.
  - Vite dev server proxies `/api` to `:8080`.
- [ ] **Step 4:** `npx vitest run` → PASS; `npm run build` produces `web/dist`; `make build` produces `bin/habit-tracker`.
- [ ] **Step 5:** Manual check: `HABIT_PASSWORD=x HABIT_SECRET=$(openssl rand -hex 32) ./bin/habit-tracker`; log in, create a habit with curl, tick it, reload, and it is still ticked.
- [ ] **Step 6:** Commit `habit-tracker: web app with login and today screen`.

### Task 8: Habit management

**Files:** Create `web/src/pages/Habits.tsx`, `web/src/components/HabitForm.tsx`

**Interfaces:**
- Consumes: `api.*` from Task 7.

- [ ] **Step 1:** `HabitForm` has fields for name, emoji, colour (8 presets), kind (check/count, plus target and unit when count), schedule (daily / weekday toggles / times-per-week 1–7) and start date (default today). Show the same validation messages the server would, inline, and disable Save while invalid; still show a server 400 message if one comes back.
- [ ] **Step 2:** The `Habits` page lists active habits with ↑/↓ reorder buttons (calls `api.reorder`), edit, and archive. An "Archived" section offers restore and delete; delete asks for confirmation and says the history will be lost.
- [ ] **Step 3:** A Settings block on this page offers "Export JSON" (link to `api.exportUrl`), "Import JSON" (file input; confirm first that it replaces everything), and Log out.
- [ ] **Step 4:** `npm run build` passes with `tsc` clean. Manual check: create a Mon/Wed/Fri habit and confirm it appears under "Not scheduled today" on a Tuesday (use the ‹ › date buttons).
- [ ] **Step 5:** Commit `habit-tracker: create, edit, reorder, archive habits; export/import`.

### Task 9: Habit detail and insights

**Files:** Create `web/src/pages/HabitDetail.tsx`, `web/src/components/Heatmap.tsx`

**Interfaces:**
- Consumes: `api.stats(id, date)` (the Task 6 shape).

- [ ] **Step 1:** `Heatmap` renders 365 `HeatCell`s as a 53-column × 7-row SVG grid (Monday on top), coloured with the habit colour at 5 opacity steps by `level`. Each cell has a `<title>` of `date: value`. It scrolls sideways on a phone and starts scrolled to the newest week.
- [ ] **Step 2:** `HabitDetail` shows tiles for current streak, best streak, and 7/30/90-day rates as percentages; then the heatmap; then a 7-bar weekday-misses chart (hidden for weekly habits); then the latest notes. Opened by tapping a habit's name on the Habits page.
- [ ] **Step 3:** `npm run build` passes. Manual check against a habit seeded through the API: the numbers match `GET /api/habits/{id}/stats`.
- [ ] **Step 4:** Commit `habit-tracker: habit detail with heatmap and stats`.

### Task 10: End-to-end smoke test and README

**Files:** Create `e2e/smoke.mjs`, `README.md`; Modify `Makefile` (`make e2e`)

- [ ] **Step 1:** `smoke.mjs` builds nothing itself. It starts `bin/habit-tracker` on a random port with a temp DB, then uses Playwright Chromium at a 390×844 viewport to: log in → create "Drink water" (count, 8 glasses, daily) → on Today tap + three times → reload → see `3/8` → open the detail page → see "Current streak". It exits non-zero on failure and kills the server either way.
- [ ] **Step 2:** `make build && make e2e` → prints `smoke OK`.
- [ ] **Step 3:** The README covers what it is, how to run it (env vars, flags), `make dev` (Vite + Go side by side), `make test`, backup through export, and the design decisions (local dates, streak rules) with a link to the spec.
- [ ] **Step 4:** `make test` (go test + vitest) and `make e2e` both pass.
- [ ] **Step 5:** Commit `habit-tracker: e2e smoke test and readme`, then push the branch.
