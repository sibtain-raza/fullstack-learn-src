// End-to-end smoke test: starts the built binary with a throwaway database and drives the app in
// a phone-sized Chromium window. Run with `make e2e` (which builds first).
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const port = await new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => resolve(p));
  });
});
const dir = mkdtempSync(join(tmpdir(), 'habit-e2e-'));
const server = spawn(join(root, 'bin', 'habit-tracker'), ['-addr', `127.0.0.1:${port}`, '-db', join(dir, 'e2e.db')], {
  env: { ...process.env, HABIT_PASSWORD: 'e2e-password', HABIT_SECRET: 'e2e-secret-e2e-secret-e2e-secret-0' },
  stdio: ['ignore', 'inherit', 'inherit'],
});
const base = `http://127.0.0.1:${port}`;

async function waitForServer() {
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(`${base}/api/session`);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  throw new Error('server did not start');
}

let browser;
let failed = false;
try {
  await waitForServer();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(base);
  await page.fill('input[type=password]', 'e2e-password');
  await page.click('button:has-text("Log in")');

  await page.click('a:has-text("Add your first habit")');
  await page.click('button:has-text("New habit")');
  await page.fill('input[placeholder="e.g. Read 20 pages"]', 'Drink water');
  await page.click('button:has-text("Count")');
  await page.fill('input[type=number]', '8');
  await page.fill('input[placeholder="glasses, pages, minutes"]', 'glasses');
  await page.click('button:has-text("Create habit")');
  await page.waitForSelector('.manage-row:has-text("Drink water")');

  await page.click('a:has-text("Today")');
  const plus = page.locator('button[aria-label^="One more"]');
  for (let i = 0; i < 3; i++) {
    await plus.click();
    await page.waitForResponse((r) => r.url().includes('/api/today'));
  }
  await page.reload();
  await page.waitForSelector('.count');
  const count = (await page.textContent('.count')).replace(/\s+/g, ' ').trim();
  const want = '3/8 glasses';
  if (count !== want) throw new Error(`expected "${want}" after reload, got "${count}"`);

  // Rapid taps must not lose increments, even when responses are slow.
  await page.route('**/api/**', async (route) => {
    await new Promise((r) => setTimeout(r, 150 + Math.random() * 150));
    await route.continue();
  });
  for (let i = 0; i < 5; i++) await plus.click();
  await page.waitForTimeout(2500);
  await page.unroute('**/api/**');
  await page.reload();
  await page.waitForSelector('.count');
  const afterBurst = (await page.textContent('.count')).replace(/\s+/g, ' ').trim();
  if (afterBurst !== '8/8 glasses') throw new Error(`expected "8/8 glasses" after 5 fast taps, got "${afterBurst}"`);

  // A count can be typed instead of tapped.
  await page.click('button.count');
  await page.fill('.count-edit input', '12');
  await page.click('.count-edit button');
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('.count');
  const typed = (await page.textContent('.count')).replace(/\s+/g, ' ').trim();
  if (typed !== '12/8 glasses') throw new Error(`expected "12/8 glasses" after typing 12, got "${typed}"`);

  await page.click('a:has-text("Habits")');
  await page.click('a.manage-name:has-text("Drink water")');
  await page.waitForSelector('text=Current streak');
  if ((await page.locator('.heatmap rect.heat-cell').count()) < 365) throw new Error('heatmap is missing cells');

  if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);

  // A Today page left open across midnight moves on to the new day.
  const late = await browser.newContext({ viewport: { width: 390, height: 844 }, storageState: await page.context().storageState() });
  const night = await late.newPage();
  await night.clock.install({ time: new Date(2026, 11, 19, 23, 59, 0) });
  await night.goto(base);
  await night.waitForSelector('.day-head h1');
  await night.clock.runFor(2 * 60_000);
  await night.waitForFunction(() => document.querySelector('.day-head .muted')?.textContent?.includes('20'), null, { timeout: 5000 })
    .catch(() => { throw new Error('the Today page did not move on to the new day after midnight'); });
  const heading = await night.textContent('.day-head h1');
  if (heading !== 'Today') throw new Error(`after midnight the header says "${heading}", not "Today"`);
  await late.close();
  console.log('smoke OK');
} catch (e) {
  failed = true;
  console.error('smoke FAILED:', e.message);
} finally {
  await browser?.close();
  server.kill();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
