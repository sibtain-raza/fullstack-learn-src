# Sign-in and sync: setup

One password (the "root password") signs you in. Signed in, your learning progress and the Health log are the
same on every device. Nothing is stored for anyone else, and there are no email accounts.

## How it works

- **Sign-in** is checked on the server (`api/session.js`). The server holds only a salted scrypt *hash* of your
  password (`ROOT_PASSWORD_HASH`). Five wrong tries lock sign-in for 15 minutes. The session is an HttpOnly,
  SameSite=Strict cookie that lasts 30 days. Changing the password signs every device out.
- **Data** lives in one Supabase table, `app_state` (`supabase/migrations/001_app_state.sql`). Row level security is
  on with no policies, so the public Supabase key reads and writes nothing. Only the server, using the service key,
  touches it, and only after checking the session (`api/state.js`).
- **Progress** syncs by version: each device remembers the version it last saw. If only one side changed, the
  other takes that copy. If both changed, the two are merged (nothing is dropped) and saved
  (`src/lib/syncMerge.ts`). The server refuses a save made on top of an old version.
- **Health** is read from and saved to the server while signed in. The old browser-only encrypted log can be
  imported once, with its old password.
- The Health data is **not** end-to-end encrypted any more. It is protected by the login. You and Supabase's
  admin tools can read it.

## One-time setup

1. **Create the table.** In Supabase, open *SQL editor*, paste `supabase/migrations/001_app_state.sql`, press Run.
2. **Create the root password.** In a terminal: `npm run auth:set`. Type a password of 12+ characters twice (hidden).
   Only its hash is sent to Vercel, as a write-only variable (production and preview).
3. **Redeploy** so the functions see the new variable: `git push`, or `npx vercel deploy --prod --yes`.
4. **Sign in** at *Settings → Sync between devices*, or open the Health page.

To change the password, run `npm run auth:set` again and redeploy. Use a password you have not used for the old
Health page: its hash was public in earlier versions of the site.

## Variables the server reads

| Name | Where it comes from |
|---|---|
| `FULL_SUPABASE_URL` | the Supabase integration |
| `FULL_SUPABASE_SERVICE_ROLE_KEY` (or `FULL_SUPABASE_SECRET_KEY`) | the Supabase integration |
| `FULL_SUPABASE_JWT_SECRET` | the Supabase integration (mixed into the session signing key) |
| `ROOT_PASSWORD_HASH` | `npm run auth:set` |

None of these ever reaches the browser.

## Working on it locally

- `npm run test` runs the server tests (33) and the merge tests (27).
- `npm run dev:api` starts an in-memory stand-in for the server on port 3001 (password `dev-password-123`, or set
  `DEV_ROOT_PASSWORD`). Run `npm run dev` beside it; Vite forwards `/api` to it. Data is lost when it stops.
