// A local stand-in for the Vercel functions, so the sign-in and sync can be tried with `npm run dev`.
// It keeps data in memory (gone when you stop it) and uses its own password, shown below.
// Start it next to Vite:   npm run dev:api     then in another terminal:   npm run dev
import http from 'node:http';
import { hashPassword } from '../api/_lib/crypto.js';
import { createSessionHandler, createStateHandler } from '../api/_lib/handlers.js';
import { createMemoryStore } from '../api/_lib/store.js';

const password = process.env.DEV_ROOT_PASSWORD ?? 'dev-password-123';
const deps = {
  env: { ROOT_PASSWORD_HASH: await hashPassword(password), FULL_SUPABASE_JWT_SECRET: 'local-development-secret' },
  store: createMemoryStore(),
  now: () => Date.now(),
  delay: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
const routes = { '/api/session': createSessionHandler(deps), '/api/state': createStateHandler(deps) };

http
  .createServer((req, res) => {
    const handler = routes[new URL(req.url, 'http://local').pathname];
    if (!handler) {
      res.statusCode = 404;
      return res.end('Not found');
    }
    handler(req, res);
  })
  .listen(3001, () => console.log(`Local API on http://localhost:3001 (in-memory). Dev password: ${password}`));
