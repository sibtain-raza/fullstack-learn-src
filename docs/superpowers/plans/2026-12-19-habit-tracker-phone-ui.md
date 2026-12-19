# Habit Tracker: Phone-only Storage and UI Refresh — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the web frontend into a self-contained, installable, offline app that keeps all data in the phone's browser, and refresh its UI.

**Architecture:** The Go rules (`internal/habit`) are ported to `web/src/rules.ts`; a small IndexedDB layer (`web/src/db.ts`) replaces SQLite; `web/src/api.ts` keeps its `api` object and types so pages change little, but every method now runs locally. A hand-written service worker caches the app shell. The Go server stays in the repo, untouched, but nothing calls it.

**Tech Stack:** React 19, TypeScript 5, Vite 6, Vitest 3, `fake-indexeddb` (dev only, for tests), Playwright (pre-installed) for e2e, GitHub Actions + GitHub Pages.

**Spec:** `docs/superpowers/specs/2026-12-19-habit-tracker-phone-ui-design.md`

## Global Constraints

- No runtime dependencies beyond react and react-dom. Dev-only additions: `fake-indexeddb`.
- Rules must give the same results as the Go code. Values: `MaxValue = 10000`, note ≤ 280 characters (runes), name 1–80 characters, weekdays 0 = Monday … 6 = Sunday, weeks start Monday, heatmap level = ceil(4 × min(v, target) ÷ target).
- Export/import JSON: `{version: 1, exported_at, habits, entries}`, same field names as the Go `dump`.
- Import validates the whole file before replacing anything; replacement is one IndexedDB transaction.
- Dates stay `YYYY-MM-DD` local-day strings; arithmetic on UTC midnights (reuse `web/src/dates.ts`).
- Vite `base: './'` so the build works under `https://<user>.github.io/fullstack-learn-src/`.
- Do not modify anything under `internal/` or `cmd/`.
- Backup nudge threshold: 14 days.

## Review Focus

1. **IndexedDB unavailable or blocked** (old private-mode browsers, storage disabled): the app must show a plain message ("This browser won't let the app store data…"), not a blank screen. Test in Task 3 (`App` boot path via `openDB` rejection → `StorageError`).
2. **Importing an export from the old server build** (ids like 3, 7, 50): ids are kept, and a habit created afterwards gets an id above the largest imported one. Test in Task 2.
3. **New version deployed while the phone has the old one cached:** navigations are network-first, so the next online open shows the new build; offline still opens. Checked in Task 8 e2e (offline reload works) and by the SW strategy in Task 4.
4. **Export from the iPhone Home Screen app:** `<a download>` with a blob is unreliable in iOS standalone mode; use `navigator.share({files})` when `navigator.canShare?.({files})` is true, otherwise the download link. Test in Task 3 (`exportFile` chooses share when available).
5. **Dragging to reorder vs scrolling the list on touch:** drag starts only from the ⠿ handle (`touch-action: none` on the handle only), so scrolling the list elsewhere still works. Covered in Task 7 e2e step.

---

### Task 1: Port the rules to TypeScript

**Files:**
- Create: `habit-tracker/web/src/rules.ts`
- Test: `habit-tracker/web/src/rules.test.ts`

**Interfaces:**
- Consumes: `addDays`, `weekdayIndex` from `dates.ts`; types `Habit` from `api.ts`.
- Produces:
  - `isDate(s: string): boolean` (move from `habitRules.ts`; `habitRules.ts` imports it)
  - `weekStart(date: string): string`
  - `isScheduled(h: Habit, date: string): boolean`
  - `isDone(h: Habit, value: number): boolean`
  - `type Values = Record<string, number>` (date → value)
  - `currentStreak(h: Habit, v: Values, today: string): number`
  - `bestStreak(h: Habit, v: Values, today: string): number`
  - `rate(h: Habit, v: Values, today: string, days: number): number`
  - `heatmap(h: Habit, v: Values, today: string, days: number): HeatCell[]`
  - `missedByWeekday(h: Habit, v: Values, today: string, days: number): number[]` (length 7)

- [ ] **Step 1: Write the failing tests** — port every case of `internal/habit/schedule_test.go` (except `TestValidate` and `TestParseDateStrict`, already covered by `habitRules.test.ts`), `streak_test.go` and `stats_test.go` one-to-one into `rules.test.ts`, same inputs, same expected numbers, same test names in camel-case (e.g. `streakDailyTodayOpen`). `today = '2026-12-19'` (a Saturday). `TestStreakBadToday` becomes: `currentStreak` with `today = 'nope'` throws.
- [ ] **Step 2: Run** `cd habit-tracker/web && npx vitest run src/rules.test.ts` — Expected: FAIL, module `./rules` not found.
- [ ] **Step 3: Implement `rules.ts`** as a line-for-line port of `schedule.go`, `streak.go`, `stats.go` and `IsDone`/`target` from `habit.go`. Comparisons on date strings are safe (`YYYY-MM-DD` sorts lexically). Invalid `today` throws `Error('… is not a date in the form YYYY-MM-DD')`.
- [ ] **Step 4: Run** the same command — Expected: PASS. Then `npm test` — all pass.
- [ ] **Step 5: Commit** `habit-tracker: port streak and stats rules to TypeScript`.

### Task 2: IndexedDB storage

**Files:**
- Create: `habit-tracker/web/src/db.ts`
- Test: `habit-tracker/web/src/db.test.ts`
- Modify: `habit-tracker/web/package.json` (dev dep `fake-indexeddb`), `habit-tracker/web/vite.config.ts` (add `test: { setupFiles: ['fake-indexeddb/auto'] }`)

**Interfaces:**
- Consumes: `Habit`, `NewHabit`, `Entry` types.
- Produces:
  - `class StorageError extends Error`
  - `openDB(name = 'habits'): Promise<DB>` — database version 1, stores: `habits` (keyPath `id`, autoIncrement), `entries` (keyPath `['habit_id','date']`, index `by_habit` on `habit_id`), `meta` (out-of-line keys). Rejects with `StorageError` when `indexedDB` is missing or `open` errors.
  - `interface DB { listHabits(archived: boolean): Promise<Habit[]>; getHabit(id: number): Promise<Habit>; createHabit(h: NewHabit): Promise<Habit>; updateHabit(h: Habit): Promise<Habit>; deleteHabit(id: number): Promise<void>; reorder(ids: number[]): Promise<void>; putEntry(e: Entry): Promise<Entry>; entries(habitId: number): Promise<Entry[]>; entriesOn(date: string): Promise<Entry[]>; exportAll(): Promise<{habits: Habit[]; entries: Entry[]}>; replace(habits: Habit[], entries: Entry[]): Promise<void>; getMeta(key: string): Promise<string | null>; setMeta(key: string, value: string): Promise<void>; }`
  - Semantics copied from `internal/store/store.go`: `listHabits(false)` returns non-archived only, `true` returns all; both sorted by `position` then `id`. `createHabit` sets `position = max + 1` and ignores any passed `id`. `updateHabit` keeps the stored `position`. `getHabit`/`updateHabit`/`deleteHabit`/`putEntry` on an unknown id reject with `NotFoundError` (exported class). `deleteHabit` removes its entries. `putEntry` with `value 0` and empty note deletes the entry. `entries` is sorted by date ascending.

- [ ] **Step 1: Write failing tests** (each test opens a fresh DB with a unique name):
  - `createAssignsIdAndPosition`: two creates → ids 1, 2; positions 1, 2.
  - `listHidesArchived`: archived habit absent from `listHabits(false)`, present in `listHabits(true)`.
  - `reorderSetsPositions`: `reorder([2,1])` → `listHabits(true)` ids `[2,1]`.
  - `putEntryZeroDeletes`: put value 3, then value 0 with note '' → `entries(id)` is `[]`; value 0 with note 'x' is kept.
  - `putEntryUnknownHabit`: rejects with `NotFoundError`.
  - `deleteCascades`: delete habit → `entriesOn(date)` has none of its entries.
  - `replaceKeepsIdsAndContinues` (Review Focus 2): `replace([{…id: 50}], [])`, then `createHabit` → id 51.
  - `replaceIsAtomic`: `replace` with an entry whose `habit_id` is missing must reject and leave the earlier data intact. (Validation happens in Task 3, but `replace` itself must abort its transaction if any put fails — force a failure by passing an entry with `date: undefined`.)
  - `openWithoutIndexedDB` (Review Focus 1): temporarily `delete globalThis.indexedDB` → `openDB` rejects with `StorageError`.
- [ ] **Step 2: Run** `npx vitest run src/db.test.ts` — Expected: FAIL (module missing).
- [ ] **Step 3: Implement `db.ts`** with promise wrappers around `IDBRequest`/`IDBTransaction` (no library). `replace` clears `habits` and `entries` and puts everything in one `readwrite` transaction over both stores.
- [ ] **Step 4: Run** — Expected: PASS; `npm test` all pass.
- [ ] **Step 5: Commit** `habit-tracker: store habits and entries in IndexedDB`.

### Task 3: Local `api`, no login, export/import on the phone

**Files:**
- Modify: `habit-tracker/web/src/api.ts` (replace `request`-based implementation), `habit-tracker/web/src/App.tsx`, `habit-tracker/web/src/pages/Habits.tsx` (export button, remove Log out)
- Create: `habit-tracker/web/src/backup.ts`
- Delete: `habit-tracker/web/src/pages/Login.tsx`
- Test: `habit-tracker/web/src/api.test.ts`, `habit-tracker/web/src/backup.test.ts`

**Interfaces:**
- Consumes: Task 1 rules, Task 2 `openDB`/`DB`/`StorageError`/`NotFoundError`, `validateHabit` from `habitRules.ts`.
- Produces (pages rely on these):
  - Types unchanged, plus `TodayRow.recent: { date: string; done: boolean; scheduled: boolean }[]` — the 7 days ending on the viewed date, oldest first.
  - `ApiError(status, message)` kept: 400 for validation, 404 for not found.
  - `api.today(date)`, `api.habits(archived)`, `api.createHabit`, `api.updateHabit`, `api.deleteHabit`, `api.reorder`, `api.putEntry`, `api.stats(id, date)` — same signatures and return shapes as today (stats: streaks, `rate_7/30/90`, 365-cell `heatmap`, 90-day `missed_by_weekday`, latest 20 notes newest first). `createHabit`/`updateHabit` trim the name, normalise check habits to `target 1, unit ''`, and throw `ApiError(400, msg)` with `validateHabit`'s message. `putEntry` validates value 0–10000 integer and note ≤ 280 characters. `today` sorts scheduled rows first (stable), as the Go `today` handler does.
  - `api.exportJSON(now: Date): Promise<{ filename: string; json: string }>` — filename `habits-YYYY-MM-DD.json` (local day).
  - `api.importFile(file: File | Blob): Promise<void>` — `validateDump` ported from `internal/api/stats.go` with the same messages; drops entries with value 0 and no note; then `db.replace`.
  - `exportFile(now = new Date()): Promise<void>` in `backup.ts` — calls `api.exportJSON`, then `navigator.share({ files: [file] })` if `navigator.canShare?.({ files: [file] })`, else a blob `<a download>` click; on success `setMeta('last_backup', localToday(now))`.
  - `backupStatus(lastBackup: string | null, habitCount: number, today: string): { text: string; nudge: boolean }` in `backup.ts`.
  - `api.lastBackup(): Promise<string | null>`; `api.ready(): Promise<void>` (opens the DB and calls `navigator.storage?.persist?.()`, ignoring its result).
  - Removed: `login`, `logout`, `session`, `exportUrl`, `setOnUnauthorized`.

- [ ] **Step 1: Write failing tests** in `api.test.ts` (fresh DB per test via an exported `useDatabase(name)` test hook in `api.ts`):
  - `createRejectsInvalid`: empty name → `ApiError` status 400, message `Give the habit a name.`
  - `checkHabitNormalised`: create check habit with target 5, unit 'x' → stored target 1, unit ''.
  - `todaySortsScheduledFirstAndHasRecent`: a Mon/Wed/Fri habit created before a daily one, `today('2026-12-19')` (Saturday) → daily row first; each row `recent.length === 7`, `recent[6].date === '2026-12-19'`.
  - `statsMatchRules`: daily habit started 2026-12-01, done 12-16..12-19 → `current_streak 4`, `heatmap.length 365`, `missed_by_weekday.length 7`.
  - `putEntryRejectsBadValue`: value 10001 → 400; note of 281 characters → 400.
  - `exportImportRoundTrip`: create 2 habits + entries, `exportJSON`, `importFile(new Blob([json]))` into an empty DB → same habits and entries.
  - `importRejectsBadFile` (one assertion each, message text from `validateDump`): version 2; duplicate habit id; entry for missing habit; duplicate habit/date; and the store is unchanged after each rejection.
  - `importOldServerExport` (Review Focus 2): file with habit ids 3 and 50 → afterwards `createHabit` returns id 51.
- [ ] **Step 2: Write failing tests** in `backup.test.ts`:
  - `backupStatus(null, 0, t)` → `{ text: 'No backups yet.', nudge: false }`
  - `backupStatus(null, 2, t)` → `{ text: 'No backups yet.', nudge: true }`
  - `backupStatus('2026-12-12', 2, '2026-12-19')` → `{ text: 'Last backup: 7 days ago.', nudge: false }`
  - `backupStatus('2026-12-05', 2, '2026-12-19')` → `{ text: 'Last backup: 14 days ago.', nudge: true }`
  - `backupStatus('2026-12-19', 2, '2026-12-19')` → text `'Last backup: today.'`; one day → `'Last backup: yesterday.'`
  - `exportFileUsesShareWhenAvailable` (Review Focus 4): stub `navigator.canShare = () => true`, `navigator.share = vi.fn()` → `share` called once with one `File` named `habits-…json`; `api.lastBackup()` now equals today. With `canShare` undefined → `share` not called and an anchor with `download` attribute was clicked (spy on `HTMLAnchorElement.prototype.click`; set `environment: 'jsdom'` for this file via `// @vitest-environment jsdom`, adding `jsdom` as a dev dependency).
- [ ] **Step 3: Run** `npx vitest run src/api.test.ts src/backup.test.ts` — Expected: FAIL.
- [ ] **Step 4: Implement** `api.ts`, `backup.ts`. In `App.tsx`: drop login state; on mount `await api.ready()`; on `StorageError` render `<p className="error">This browser won't let the app store data, so it can't run here. Try another browser, or turn off private browsing.</p>`. In `Habits.tsx`: "Export backup" button calls `exportFile()`; import keeps its confirm dialog; remove Log out.
- [ ] **Step 5: Run** `npm test` and `npm run build` — Expected: all pass, build succeeds with no TypeScript errors.
- [ ] **Step 6: Commit** `habit-tracker: run entirely in the browser with local storage`.

### Task 4: Installable and offline

**Files:**
- Create: `habit-tracker/web/public/manifest.webmanifest`, `habit-tracker/web/public/sw.js`, `habit-tracker/web/public/icon.svg`, `habit-tracker/web/public/icon-192.png`, `habit-tracker/web/public/icon-512.png`, `habit-tracker/web/public/apple-touch-icon.png`, `habit-tracker/web/scripts/icons.mjs`, `habit-tracker/web/src/install.ts`, `habit-tracker/web/src/install.test.ts`
- Modify: `habit-tracker/web/index.html`, `habit-tracker/web/vite.config.ts` (`base: './'`, drop the `/api` proxy), `habit-tracker/web/src/main.tsx`, `habit-tracker/web/src/pages/Today.tsx` (install hint slot)

**Interfaces:**
- Produces: `shouldShowInstallHint(ua: string, standalone: boolean, dismissed: boolean): boolean` in `install.ts` — true only for iPhone/iPad Safari UAs (`/iPhone|iPad/` and not `CriOS|FxiOS`), not standalone, not dismissed.

- [ ] **Step 1: Write failing test** `install.test.ts`: iPhone Safari UA, not standalone, not dismissed → true; same with `standalone = true` → false; dismissed → false; Android Chrome UA → false; iPhone `CriOS` → false.
- [ ] **Step 2: Run** — FAIL. **Step 3:** implement `install.ts`; Today shows a dismissible card "Add to Home Screen: tap Share, then 'Add to Home Screen', so your data stays safe." when true (dismissal stored in `localStorage['install_hint_dismissed']`). **Step 4: Run** — PASS.
- [ ] **Step 5: Manifest** — `name: "Habits"`, `short_name: "Habits"`, `start_url: "./"`, `scope: "./"`, `display: "standalone"`, `background_color: "#f8fafc"`, `theme_color: "#4f46e5"`, icons 192 and 512 (`purpose: "any maskable"`). `index.html` links manifest, `apple-touch-icon.png`, `icon.svg`, adds `<meta name="apple-mobile-web-app-capable" content="yes">`.
- [ ] **Step 6: Icons** — `icon.svg`: rounded indigo square with a white check mark. `scripts/icons.mjs` renders it with Playwright to the three PNGs (180, 192, 512). Run once, commit the PNGs.
- [ ] **Step 7: Service worker** `public/sw.js` — cache name `habits-v1`; `install`: cache `./` and `./index.html`, `skipWaiting()`; `activate`: delete other caches, `clients.claim()`; `fetch` (same-origin GET only): navigations network-first with cache fallback (and update cache), everything else cache-first then network-and-store. `main.tsx` registers `./sw.js` only when `import.meta.env.PROD`.
- [ ] **Step 8: Verify** `npm run build && npx vite preview --port 4173` and confirm `curl -s localhost:4173/manifest.webmanifest` returns the JSON and the built `index.html` references `./assets/…` (relative).
- [ ] **Step 9: Commit** `habit-tracker: installable and works offline`.

### Task 5: Today screen redesign

**Files:**
- Modify: `habit-tracker/web/src/pages/Today.tsx`, `habit-tracker/web/src/styles.css`
- Create: `habit-tracker/web/src/components/ProgressRing.tsx`, `habit-tracker/web/src/feedback.ts`, `habit-tracker/web/src/feedback.test.ts`

**Interfaces:**
- Consumes: `TodayRow.recent` (Task 3).
- Produces: `ProgressRing({ done: number; total: number })`; `celebrate(): void` in `feedback.ts` — calls `navigator.vibrate?.(15)` and does nothing if unsupported or `prefers-reduced-motion: reduce`.

- [ ] **Step 1: Failing test** `feedback.test.ts`: with `navigator.vibrate = vi.fn()` → called with 15; with no `vibrate` → no throw; with `matchMedia('(prefers-reduced-motion: reduce)').matches === true` → not called.
- [ ] **Step 2: Run** — FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: UI** —
  - Header: date nav as now; right below it a `ProgressRing` (SVG, 64 px, stroke in `--accent`, centre text `done/total`) beside "N of M done".
  - Habit card: min-height 72 px; whole card is the tap target for check habits; when done the card background is the habit colour at ~15% (dark mode ~25%) with a solid-colour check circle; tick runs a 200 ms scale "pop" on the check (disabled under `prefers-reduced-motion`), and `celebrate()` fires when a habit goes from not done to done.
  - Under the name, a 7-dot strip from `row.recent`: filled = done, ring = scheduled & missed, faint = not scheduled; today's dot slightly larger. `aria-label` on the strip: "Last 7 days: 5 done".
  - Count habits keep −/+ and tap-to-type; progress bar uses the habit colour.
  - When every scheduled habit is done: a card "All done for today 🎉" above the list.
- [ ] **Step 6: Verify** `npm test`, `npm run build`, then screenshot at iPhone 13 size (light and dark) and look at both.
- [ ] **Step 7: Commit** `habit-tracker: redesign the Today screen`.

### Task 6: Habit detail redesign

**Files:**
- Modify: `habit-tracker/web/src/pages/HabitDetail.tsx`, `habit-tracker/web/src/components/Heatmap.tsx`, `habit-tracker/web/src/heatmap.ts`, `habit-tracker/web/src/heatmap.test.ts`, `habit-tracker/web/src/styles.css`

**Interfaces:**
- Produces: `trimHeatmap(cells: HeatCell[], startDate: string, today: string): HeatCell[]` in `heatmap.ts` — keeps cells from `weekStart(max(startDate, today − 364))`, but never fewer than the last 56 days.

- [ ] **Step 1: Failing tests**: start 2026-12-01, today 2026-12-19, 365 cells → first kept cell is 56 days back ('2026-10-25'); start 2026-06-01 → first kept cell is `weekStart('2026-06-01')` = '2026-06-01'; start 2024-01-01 → all 365 kept.
- [ ] **Step 2: Run** — FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: UI** — three tiles in one row: current streak, best streak, 30-day rate (value in the habit colour); below them one muted line "Last 7 days 86% · Last 90 days 73%". Heatmap gets `trimHeatmap(...)` and heading "Since {formatShort(start)}" when trimmed, else "Last 12 months". Weekday miss bars use the habit colour. Add an "Edit" link to `#/habits` with the habit's edit form opened (`#/habits?edit={id}` handled in Task 7).
- [ ] **Step 6: Verify** `npm test`, `npm run build`, screenshot detail page for a habit started this month and one started a year ago.
- [ ] **Step 7: Commit** `habit-tracker: redesign the habit page`.

### Task 7: Habits list: drag to reorder, action sheet, backup status

**Files:**
- Modify: `habit-tracker/web/src/pages/Habits.tsx`, `habit-tracker/web/src/route.ts`, `habit-tracker/web/src/styles.css`
- Create: `habit-tracker/web/src/reorder.ts`, `habit-tracker/web/src/reorder.test.ts`, `habit-tracker/web/src/components/ActionSheet.tsx`

**Interfaces:**
- Consumes: `exportFile`, `backupStatus`, `api.lastBackup` (Task 3).
- Produces: `moveItem<T>(list: T[], from: number, to: number): T[]` (pure, returns a new array; out-of-range indexes return a copy unchanged). Route `#/habits?edit={id}` → `{ name: 'habits', edit?: number }`.

- [ ] **Step 1: Failing tests** `reorder.test.ts`: `moveItem([a,b,c],0,2)` → `[b,c,a]`; `(…,2,0)` → `[c,a,b]`; same index → equal copy (not same reference); out of range → unchanged copy. `route` test: `#/habits?edit=3` parses to `{name:'habits', edit:3}`.
- [ ] **Step 2: Run** — FAIL. **Step 3:** implement. **Step 4:** PASS.
- [ ] **Step 5: UI** —
  - Each row: ⠿ handle on the left (`touch-action: none` on the handle only — Review Focus 5), emoji, name, schedule line. Pointer-events drag from the handle; on drop call `moveItem` then `api.reorder(ids)`. Keyboard fallback: handle is a button; ArrowUp/ArrowDown move the row.
  - Tapping the row (not the handle) opens `ActionSheet` (bottom sheet, backdrop closes it, Escape closes it) with: View stats, Edit, Archive, Cancel.
  - Data card: `backupStatus` text; when `nudge` it is shown as a highlighted warning; buttons "Export backup" and "Import backup…". Archived section unchanged (Restore / Delete).
- [ ] **Step 6: Verify** `npm test`, `npm run build`, screenshot the list and the open sheet.
- [ ] **Step 7: Commit** `habit-tracker: drag to reorder, habit actions sheet, backup status`.

### Task 8: End-to-end test, hosting, docs

**Files:**
- Modify: `habit-tracker/e2e/smoke.mjs`, `habit-tracker/Makefile`, `habit-tracker/README.md`
- Create: `.github/workflows/habit-tracker-pages.yml` (repository root)

- [ ] **Step 1: Rewrite `e2e/smoke.mjs`** to serve `web/dist` with `npx vite preview --port <free> --strictPort` (from `web/`), using an iPhone 13 context. Steps: no login screen; create "Drink water" (count 8 glasses); tap + three times; reload → "3/8 glasses" (data survived reload); keep the fast-tap (5 taps → 8/8), typed-count (12 → "12/8") and midnight-rollover checks; detail page heatmap present; drag "Drink water" below a second habit via its handle and reload → order kept (Review Focus 5); export → downloaded JSON has `version: 1`; wait for `navigator.serviceWorker.ready`, `context.setOffline(true)`, reload → Today still renders with "Drink water" (Review Focus 3). Fail on any `pageerror`.
- [ ] **Step 2: Makefile** — `e2e` target depends on `web` (not the Go build); `test` unchanged.
- [ ] **Step 3: Run** `make test && make e2e` — Expected: Go tests pass (untouched), web tests pass, e2e prints its pass lines and exits 0.
- [ ] **Step 4: Workflow** — on push to `master` touching `habit-tracker/web/**` and on `workflow_dispatch`: checkout, setup-node 22, `npm ci && npm run build` in `habit-tracker/web`, `actions/upload-pages-artifact` with `habit-tracker/web/dist`, `actions/deploy-pages`; permissions `pages: write`, `id-token: write`; concurrency group `pages`.
- [ ] **Step 5: README** — the phone app is the main way to use it: URL `https://sibtain-raza.github.io/fullstack-learn-src/`, how to add to Home Screen on iPhone and Android, where data lives and the risk (clearing site data / new phone = gone unless exported), backups, that the repo must stay public for free Pages, and one-time setup (Settings → Pages → Source: GitHub Actions). Keep the Go server section, labelled as the earlier server version.
- [ ] **Step 6: Commit** `habit-tracker: e2e for the phone app, GitHub Pages deploy, docs`.
