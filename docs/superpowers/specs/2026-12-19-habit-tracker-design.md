# Habit Tracker: Design

## Intent

A standalone habit tracker for one person (the repo owner), built as a full-stack practice project that is also good enough to use every day. It is separate from the site's Health page on purpose: the point is to build login, storage, streak logic and the UI from scratch.

## Goals

- Create your own habits; tick them off each day in one tap.
- Two kinds of habit: **check** (done / not done) and **count** (a target per day with a unit, e.g. 8 glasses).
- Three schedules: **every day**, **chosen weekdays** (e.g. Mon/Wed/Fri), **N times per week**.
- Streaks that respect the schedule: a Mon/Wed/Fri habit is not broken by Tuesday.
- Insights per habit: a 365-day heatmap, completion rate over the last 7/30/90 days, current and best streak, and which weekdays are missed most.
- An optional one-line note on any day's entry.
- Archive a habit without losing its history; reorder habits.
- Export everything as JSON and import it back (backup and moving machines).
- Usable on a phone browser (it will be ticked from a phone most days) and in dark mode.

## Non-goals

- Other users, sign-up, sharing, social features.
- Push notifications and reminders (unreliable on the web without extra infrastructure).
- Native mobile apps, offline-first sync.
- XP, levels, penalties (the Health page already does gamification).

## Anti-goals

- Losing data: an entry that was ticked must never silently disappear (e.g. through a time-zone shift or an import).
- Ticking taking more than one tap on the Today screen.
- "Today" decided by the server's clock: the day is always the user's local day.

## Constraints

- Lives in `habit-tracker/` at the root of this repo, independent of the curriculum site's build.
- Go 1.24 (installed), Node 22.
- Runs as one binary with one SQLite file; no database server, no Docker.

## Approaches considered

1. **Go (stdlib `net/http`) + SQLite + React/Vite/TS**, frontend embedded in the Go binary. Matches the Go track the repo just added; one binary to run or deploy. **Chosen** (Claude's call; the user handed over the stack choice).
2. **Spring Boot + Postgres + React.** Matches the main JVM Path, but needs a database server and is heavier for a one-person tool.
3. **Next.js + SQLite (single TypeScript codebase).** Fastest to a working app, but practices little backend work, which is the point.

## Decisions

- **Dates are strings `YYYY-MM-DD` in the user's local time.** The client sends `today` with every request that needs it; the server never calls `time.Now()` to decide what day it is. Weeks start on Monday.
- **One entry per habit per day**, with `value` (1 for check habits, a count for count habits) and an optional `note`. An entry with value 0 and no note is deleted.
- **"Done" for a day:** check habit: value ≥ 1. Count habit: value ≥ target.
- **Streaks:**
  - Every day / chosen weekdays: the number of consecutive *scheduled* days that are done, counting back from today. If today is scheduled but not done yet, the count starts from the previous scheduled day (today is still open, so it does not break the streak).
  - N times per week: the number of consecutive Mon–Sun weeks with at least N done days. The current week counts if it already has N; if not, it is skipped, not counted as a break.
  - Days before the habit's `start_date` never count against it.
- **Completion rate** over a window: done scheduled days ÷ scheduled days, clipped to days on or after `start_date`, and ending today. For N-per-week habits: min(done, N) per week, summed, ÷ (N × weeks).
- **Login:** a single password from the `HABIT_PASSWORD` env var, compared in constant time. On success the server sets an HMAC-signed session cookie (`HttpOnly`, `SameSite=Lax`, 30 days) using `HABIT_SECRET`. The server refuses to start without both values. Login attempts are limited to 5 per minute per IP address.
- **Import** replaces all data inside one transaction, and only after the file has been validated.

## Left to the builder

Visual styling (clean, mobile-first, system font, light/dark via `prefers-color-scheme`), habit colours and emoji, and the exact layout of the stats screen.
