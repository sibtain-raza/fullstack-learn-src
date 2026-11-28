// Checks every Go tour page with the real Go toolchain: the text is short (longer for go-backend and go-market), the code is gofmt-clean and,
// unless the page is read-only, it passes go vet and runs to completion.
//   node scripts/check-tour.mjs            all pages
//   node scripts/check-tour.mjs --show     also print each page's output
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadTour } from './gen-tour.mjs';

const show = process.argv.includes('--show');
const work = mkdtempSync(join(tmpdir(), 'go-tour-'));
writeFileSync(join(work, 'go.mod'), 'module tour\n\ngo 1.24\n');
const problems = [];
const pages = Object.values(loadTour()).flat();
let ran = 0;
const runnable = [];
for (const [i, p] of pages.entries()) {
  const words = p.text.join(' ').split(/\s+/).length;
  // Backend and Marketplace pages walk through real code, so they get more room than the short language pages.
  const limit = ['go-backend', 'go-market'].includes(p.mod) ? 260 : 110;
  if (words > limit) problems.push(`${p.id}: ${words} words of text, keep it under ${limit}`);
  if (p.title.length > 60) problems.push(`${p.id}: title too long`);
  const dirName = `p${String(i).padStart(3, '0')}`;
  mkdirSync(join(work, dirName));
  writeFileSync(join(work, dirName, 'main.go'), p.code);
  const fmt = spawnSync('gofmt', ['-l', '-e', join(work, dirName, 'main.go')], { encoding: 'utf8' });
  if (fmt.status !== 0) problems.push(`${p.id}: does not parse: ${fmt.stderr.split('\n')[0]}`);
  else if (fmt.stdout.trim()) problems.push(`${p.id}: not gofmt-formatted (run gofmt -w on the code)`);
  if (p.run !== false) runnable.push({ p, dirName });
  if (p.run !== false && !/^package main$/m.test(p.code)) problems.push(`${p.id}: runnable pages need package main`);
}
try { execFileSync('go', ['get', 'golang.org/x/sync/errgroup', 'github.com/google/uuid', 'github.com/go-chi/chi/v5', 'golang.org/x/crypto/bcrypt'], { cwd: work, stdio: 'pipe' }); } catch { /* offline: pages that import them fail below */ }
for (const { p, dirName } of runnable) {
  const vet = spawnSync('go', ['vet', `./${dirName}`], { cwd: work, encoding: 'utf8' });
  if (vet.status !== 0) { problems.push(`${p.id}: go vet: ${vet.stderr.trim().split('\n').slice(0, 3).join(' | ')}`); continue; }
  const run = spawnSync('go', ['run', `./${dirName}`], { cwd: work, encoding: 'utf8', timeout: 20000 });
  if (p.fails) {
    if (run.status === 0) problems.push(`${p.id}: marked fails: true but it ran cleanly`);
    else ran += 1;
    continue;
  }
  if (run.status !== 0) { problems.push(`${p.id}: go run failed: ${(run.stderr || run.error?.message || '').trim().split('\n').slice(0, 3).join(' | ')}`); continue; }
  ran += 1;
  if (show) console.log(`--- ${p.id}\n${run.stdout}`);
}
rmSync(work, { recursive: true, force: true });
if (problems.length) { console.error(`\n${problems.length} problems:`); for (const x of problems) console.error('  x ' + x); process.exit(1); }
console.log(`Go tour OK: ${pages.length} pages, ${ran} ran, ${pages.length - ran} read-only.`);
