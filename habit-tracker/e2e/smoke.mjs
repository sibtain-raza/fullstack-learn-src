// End-to-end smoke test: serves the built app (web/dist) and drives it in an iPhone-sized Chromium
// window. Everything is stored in the browser, so there is no server to start. Run with `make e2e`.
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium, devices } = createRequire(import.meta.url)('playwright');
const web = join(dirname(fileURLToPath(import.meta.url)), '..', 'web');

const port = await new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => {
    const p = s.address().port;
    s.close(() => resolve(p));
  });
});
const server = spawn('npx', ['vite', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
  cwd: web,
  stdio: ['ignore', 'ignore', 'inherit'],
  detached: true,
});
const base = `http://127.0.0.1:${port}/`;

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('preview server did not start');
}

const phone = { ...devices['iPhone 13'] };
const quiet = () => localStorage.setItem('install_hint_dismissed', '1');
const text = async (page, sel) => (await page.textContent(sel)).replace(/\s+/g, ' ').trim();

let browser;
let failed = false;
try {
  await waitForServer();
  browser = await chromium.launch();
  const context = await browser.newContext({ ...phone, acceptDownloads: true });
  await context.addInitScript(quiet);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());

  // No login: the app opens straight onto Today.
  await page.goto(base);
  await page.waitForSelector('text=No habits yet.');

  await page.click('a:has-text("Add your first habit")');
  await page.click('button:has-text("New habit")');
  await page.fill('input[placeholder="e.g. Read 20 pages"]', 'Drink water');
  await page.click('button:has-text("Count")');
  await page.fill('input[type=number]', '8');
  await page.fill('input[placeholder="glasses, pages, minutes"]', 'glasses');
  await page.click('button:has-text("Create habit")');
  await page.waitForSelector('.manage-row:has-text("Drink water")');
  await page.click('button:has-text("New habit")');
  await page.fill('input[placeholder="e.g. Read 20 pages"]', 'Read');
  await page.click('button:has-text("Create habit")');
  await page.waitForSelector('.manage-row:has-text("Read")');

  await page.click('a:has-text("Today")');
  const plus = page.locator('button[aria-label^="One more"]');
  for (let i = 0; i < 3; i++) {
    await plus.click();
    await page.waitForTimeout(150);
  }
  await page.reload();
  await page.waitForSelector('.count');
  const count = await text(page, '.count');
  if (count !== '3/8 glasses') throw new Error(`expected "3/8 glasses" after reload, got "${count}"`);

  // Rapid taps must not lose increments.
  for (let i = 0; i < 5; i++) await plus.click();
  await page.waitForTimeout(800);
  await page.reload();
  await page.waitForSelector('.count');
  const afterBurst = await text(page, '.count');
  if (afterBurst !== '8/8 glasses') throw new Error(`expected "8/8 glasses" after 5 fast taps, got "${afterBurst}"`);

  // A count can be typed instead of tapped.
  await page.click('button.count');
  await page.fill('.count-edit input', '12');
  await page.click('.count-edit button');
  await page.waitForTimeout(500);
  await page.reload();
  await page.waitForSelector('.count');
  const typed = await text(page, '.count');
  if (typed !== '12/8 glasses') throw new Error(`expected "12/8 glasses" after typing 12, got "${typed}"`);

  // Ticking a check habit completes the day.
  await page.click('.habit-tap:has-text("Read")');
  await page.waitForSelector('text=All done for today');

  // Habit page, through the habit's action sheet.
  await page.click('a:has-text("Habits")');
  await page.click('.manage-name:has-text("Drink water")');
  await page.click('.sheet button:has-text("View stats")');
  await page.waitForSelector('text=Current streak');
  if ((await page.locator('.heatmap rect.heat-cell').count()) < 56) throw new Error('heatmap is missing cells');

  // Drag "Drink water" below "Read" by its handle; the order survives a reload.
  await page.click('a:has-text("Habits")');
  await page.waitForSelector('.manage-row:has-text("Read")');
  const handle = await page.locator('.manage-row:has-text("Drink water") .handle').boundingBox();
  const target = await page.locator('.manage-row:has-text("Read")').boundingBox();
  const x = handle.x + handle.width / 2;
  await page.mouse.move(x, handle.y + handle.height / 2);
  await page.mouse.down();
  // The finger drifts sideways off the handle while dragging; the drag must keep going.
  for (let y = handle.y + handle.height / 2, dx = 0; y <= target.y + target.height * 0.8; y += 6, dx = Math.min(dx + 12, 160)) {
    await page.mouse.move(x + dx, y);
  }
  await page.mouse.up();
  await page.waitForTimeout(300);
  await page.reload();
  await page.waitForSelector('.manage-row');
  const order = await page.locator('.manage-row .name').allInnerTexts();
  if (order.join(',') !== 'Read,Drink water') throw new Error(`expected order Read, Drink water after dragging, got ${order}`);

  // Export downloads a version-1 backup and the reminder resets.
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('button:has-text("Export backup")')]);
  const backup = JSON.parse(readFileSync(await download.path(), 'utf8'));
  if (backup.version !== 1 || backup.habits.length !== 2) throw new Error('export is not a version-1 backup of both habits');
  await page.waitForSelector('text=Last backup: today.');

  // Offline after a single visit: a fresh install, opened once online, must open with no network.
  const once = await browser.newContext(phone);
  await once.addInitScript(quiet);
  const first = await once.newPage();
  first.on('pageerror', (e) => errors.push(e.message));
  await first.goto(base);
  await first.waitForSelector('text=No habits yet.');
  const sw = await first.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then(() => true),
    new Promise((r) => setTimeout(() => r(false), 10_000)),
  ]));
  if (!sw) throw new Error('the service worker did not install');
  await first.waitForTimeout(500);
  await once.setOffline(true);
  await first.goto(base);
  await first.waitForSelector('text=No habits yet.', { timeout: 5000 })
    .catch(() => { throw new Error('the app did not open offline after a single visit'); });
  await once.close();

  if (errors.length) throw new Error(`page errors: ${errors.join('; ')}`);

  // A Today page left open across midnight moves on to the new day.
  const late = await browser.newContext(phone);
  await late.addInitScript(quiet);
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
  try {
    process.kill(-server.pid);
  } catch {
    server.kill();
  }
}
process.exit(failed ? 1 : 0);
