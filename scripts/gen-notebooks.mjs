// Writes one Colab notebook per lesson that has Python code into notebooks/, straight from the lesson text.
//   node scripts/gen-notebooks.mjs          write the notebooks
//   node scripts/gen-notebooks.mjs --check  fail if the files on disk are out of date
import { build } from 'esbuild';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'jvm-path-notebooks-'));
const bundle = join(out, 'entry.mjs');
await build({ entryPoints: [join(root, 'scripts/notebooks-entry.ts')], bundle: true, format: 'esm', outfile: bundle, logLevel: 'error' });
const { lessons, buildNotebook, hasNotebook } = await import(pathToFileURL(bundle).href);
rmSync(out, { recursive: true, force: true });

const dir = join(root, 'notebooks');
const check = process.argv.includes('--check');
if (!check) mkdirSync(dir, { recursive: true });

const wanted = new Map();
for (const lesson of lessons) if (hasNotebook(lesson)) wanted.set(`${lesson.id}.ipynb`, `${JSON.stringify(buildNotebook(lesson), null, 1)}\n`);

const stale = [];
for (const [name, text] of wanted) {
  const path = join(dir, name);
  if (!existsSync(path) || readFileSync(path, 'utf8') !== text) stale.push(name);
  if (!check) writeFileSync(path, text);
}
const extra = existsSync(dir) ? readdirSync(dir).filter((name) => name.endsWith('.ipynb') && !wanted.has(name)) : [];
if (!check) for (const name of extra) rmSync(join(dir, name));

if (check) {
  if (stale.length || extra.length) {
    console.error(`Notebooks are out of date (${stale.length} changed, ${extra.length} extra). Run: npm run gen:notebooks`);
    process.exit(1);
  }
  console.log(`${wanted.size} notebooks are up to date.`);
} else {
  console.log(`Wrote ${wanted.size} notebooks to notebooks/ (${stale.length} changed, ${extra.length} removed).`);
}
