# Habit tracker: phone-only storage and UI refresh — short design

Status: approved in conversation, 2026-12-19.

## Intent

The owner wants to use the habit tracker daily on their phone with data kept
on the phone itself, no server to run or pay for. They accepted the trade-off:
clearing the browser's site data or changing phone loses history unless a
backup was exported. They also want a better-looking, more pleasant UI.

## Goals

- All data stored in the phone's browser (IndexedDB). No backend at runtime.
- Installable to the Home Screen (web app manifest + icons), opens full
  screen, works fully offline (service worker caches the app shell).
- Same rules as today: streaks, rates, heatmap levels, weekday misses,
  schedules, validation. Ported from Go to TypeScript with the Go tests ported
  alongside, so numbers match.
- Export/import keeps the existing JSON format (version 1), so data moves
  between the old server build and the new app.
- `navigator.storage.persist()` requested; Data section shows "Last backup:
  N days ago" and nudges after 14 days (or never backed up with ≥ 1 habit).
- Hosted free as static files on GitHub Pages.

## UI changes (owner said yes to all)

- Today: larger cards that fill with the habit colour when done; a 7-day dot
  strip per card; a progress ring at the top instead of the thin bar; a short
  tick animation plus `navigator.vibrate` where supported; an "All done"
  state when every scheduled habit is done.
- Habit detail: stats and heatmap use the habit's colour; three tiles in one
  row (current streak, best streak, 30-day rate) with 7/90-day rates as a
  smaller line; heatmap starts at the later of start_date's week or 12
  months ago (minimum ~8 weeks so it never looks empty).
- Habits list: drag to reorder (pointer events, works with touch) instead of
  ↑/↓ arrows; tapping a habit opens an action sheet with Edit / Archive /
  View; backup status line in Data.
- Keep light and dark modes. Login screen and Log out button removed.

## Non-goals / anti-goals

- No sync, no accounts, no server. Not a native/app-store app.
- Must not change any rule's result vs. the Go implementation.
- Must not lose data silently: import still validates the whole file before
  replacing anything, in one IndexedDB transaction.

## Approaches considered

1. **TypeScript port + IndexedDB (chosen).** Small bundle, simple build, rules
   kept honest by porting the Go test cases.
2. Go compiled to WebAssembly for the rules: reuses Go code but adds ~2 MB and
   a more complex build. Rejected.
3. Native wrapper (Capacitor): app-store friction, not needed. Rejected.

## Constraints and calls (mine, owner can correct)

- The Go server code and its tests stay in the repo unchanged, but the web
  app no longer calls it. The Go binary will still build and serve the new
  frontend as static files (harmless). README makes the phone app the way to
  run it and keeps the Go server documented as the earlier version.
- GitHub Pages on the free plan requires the repo to stay public.
- iPhone: Safari can evict data after 7 days without use unless the app is
  added to the Home Screen; the app shows a one-time hint to install.
- Deploy via a GitHub Actions workflow building `habit-tracker/web` with Vite
  `base: './'` and publishing `dist` to Pages.
