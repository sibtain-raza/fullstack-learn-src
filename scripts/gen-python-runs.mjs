// Runs every Python file of every lesson with the local Python and records what it printed, so a lesson can show real
// output when someone presses Run, with no Python in the browser.
//   node scripts/gen-python-runs.mjs          run everything and write src/content/pythonRuns.ts
//   node scripts/gen-python-runs.mjs --check  fail if a lesson's Python changed since it was recorded (needs no Python)
// A file that cannot run here (it needs a download, an API key, a server or the reader's own data) is listed under
// pythonSkips with the reason, and its Run button is hidden.
import { build } from 'esbuild';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const target = join(root, 'src/content/pythonRuns.ts');
const check = process.argv.includes('--check');
const only = process.argv.find((arg) => arg.startsWith('--lesson='))?.slice('--lesson='.length);
const MAX_OUTPUT = 6000;
const TIMEOUT_MS = 90_000;

const work = mkdtempSync(join(tmpdir(), 'jvm-path-python-'));
const bundle = join(work, 'entry.mjs');
await build({ entryPoints: [join(root, 'scripts/notebooks-entry.ts')], bundle: true, format: 'esm', outfile: bundle, logLevel: 'error' });
const { lessons, lessonFiles } = await import(pathToFileURL(bundle).href);

const isTest = (name) => /^test_.*\.py$/.test(name);
const pythonFileNames = (files) => Object.keys(files).filter((name) => name.endsWith('.py'));
const hashOf = (files) => createHash('sha1').update(JSON.stringify(Object.entries(files).sort())).digest('hex').slice(0, 12);

const lessonsWithPython = lessons
  .map((lesson) => ({ lesson, files: lessonFiles(lesson) }))
  .filter(({ files }) => pythonFileNames(files).length > 0);

// ---------- --check: only compares hashes, so it works on any machine ----------
function existingModule() {
  if (!existsSync(target)) return { runs: {}, skips: {} };
  const text = readFileSync(target, 'utf8');
  const grab = (name) => {
    const match = text.match(new RegExp(`export const ${name}[^=]*= (\\{[\\s\\S]*?\\n\\});`));
    return match ? JSON.parse(match[1]) : {};
  };
  return { runs: grab('pythonRuns'), skips: grab('pythonSkips') };
}

if (check) {
  const { runs, skips } = existingModule();
  const problems = [];
  const expected = new Set();
  for (const { lesson, files } of lessonsWithPython) {
    const hash = hashOf(files);
    for (const name of pythonFileNames(files)) {
      const key = `${lesson.id}/${name}`;
      expected.add(key);
      const entry = runs[key] ?? skips[key];
      if (!entry) problems.push(`${key}: not recorded`);
      else if (entry.hash !== hash) problems.push(`${key}: the lesson's Python changed after it was recorded`);
    }
  }
  for (const key of [...Object.keys(runs), ...Object.keys(skips)]) if (!expected.has(key)) problems.push(`${key}: no longer in any lesson`);
  if (problems.length) {
    console.error(`Recorded Python runs are out of date (${problems.length}):\n  ${problems.slice(0, 12).join('\n  ')}\nRun: npm run gen:python-runs`);
    process.exit(1);
  }
  console.log(`${Object.keys(runs).length} recorded Python runs and ${Object.keys(skips).length} skipped files are up to date.`);
  rmSync(work, { recursive: true, force: true });
  process.exit(0);
}

// ---------- recording ----------
if (spawnSync('python3', ['--version']).error) {
  console.error('python3 not found: install Python (and the libraries the lessons import) to record runs.');
  process.exit(1);
}
const pythonVersion = spawnSync('python3', ['-c', 'import platform;print(platform.python_version())'], { encoding: 'utf8' }).stdout.trim();
const hasPytest = spawnSync('python3', ['-c', 'import pytest']).status === 0;

const tidy = (text, dir) =>
  text
    .split(dir).join('.')
    .replace(/\/tmp\/[\w.-]+\//g, './')
    .replace(/ in \d+(\.\d+)?s\b/g, '')                       // pytest's timing line changes on every run
    .replace(/0x[0-9a-f]{6,}/g, '0x…')                        // object addresses
    .trimEnd();

function execute(dir, name) {
  const env = { ...process.env, PYTHONHASHSEED: '0', PYTHONDONTWRITEBYTECODE: '1', PYTHONPATH: dir, OMP_NUM_THREADS: '1', TOKENIZERS_PARALLELISM: 'false', HF_HUB_OFFLINE: '1', NO_COLOR: '1' };
  const script = isTest(name)
    ? ['-m', 'pytest', '-q', '-p', 'no:cacheprovider', '--rootdir', dir, name]
    : ['-c', `import runpy, sys; sys.path.insert(0, ${JSON.stringify(dir)}); runpy.run_path(${JSON.stringify(name)}, run_name='__main__')`];
  // One pipe for both streams keeps the lines in the order the program printed them.
  const run = spawnSync('sh', ['-c', 'python3 "$@" 2>&1', 'sh', ...script], { cwd: dir, env, encoding: 'utf8', timeout: TIMEOUT_MS, maxBuffer: 20 * 1024 * 1024 });
  const timedOut = run.error?.code === 'ETIMEDOUT';
  return { ok: !timedOut && run.status === 0, output: tidy(timedOut ? 'timed out' : run.stdout ?? '', dir), timedOut };
}

const lastLine = (text) => text.trim().split('\n').filter(Boolean).slice(-1)[0] ?? 'failed with no output';
const runs = {};
const skips = {};
let ran = 0;

try {
  for (const { lesson, files } of lessonsWithPython) {
    if (only && lesson.id !== only) continue;
    const dir = mkdtempSync(join(work, `${lesson.id}-`));
    for (const [name, code] of Object.entries(files)) {
      if (!name.endsWith('.py')) continue;
      mkdirSync(dirname(join(dir, name)), { recursive: true });
      writeFileSync(join(dir, name), code);
    }
    const hash = hashOf(files);
    for (const name of pythonFileNames(files)) {
      const key = `${lesson.id}/${name}`;
      if (isTest(name) && !hasPytest) {
        skips[key] = { reason: 'pytest is not installed here', hash };
        continue;
      }
      process.stdout.write(`${key} … `);
      const first = execute(dir, name);
      ran += 1;
      if (!first.ok) {
        skips[key] = { reason: lastLine(first.output).slice(0, 160), hash };
        console.log('skipped:', skips[key].reason);
        continue;
      }
      // Run twice: if the output differs the lesson says the numbers can change from run to run.
      const second = execute(dir, name);
      const volatile = !second.ok || second.output !== first.output;
      const output = first.output.length > MAX_OUTPUT ? `${first.output.slice(0, MAX_OUTPUT)}\n… (output cut)` : first.output;
      runs[key] = {
        command: isTest(name) ? `pytest ${name}` : `python ${name}`,
        output: output || '(finished with no output)',
        python: pythonVersion,
        hash,
        ...(volatile ? { volatile: true } : {}),
      };
      console.log(volatile ? 'recorded (output varies)' : 'recorded');
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}

if (only) {
  console.log(`Ran only ${only}; not writing ${target}.`);
  process.exit(0);
}

const text = `// Generated by scripts/gen-python-runs.mjs from the lessons' Python files, really run with Python ${pythonVersion}. Edit the lesson, not this file.

export interface PythonRun {
  /** The command that runs the file. */
  command: string;
  /** Everything the program printed. */
  output: string;
  /** The Python version that produced it. */
  python: string;
  /** Fingerprint of the lesson's Python when this was recorded, so a stale recording is caught. */
  hash: string;
  /** True when two runs printed different text (random numbers, timings), so the figures will vary. */
  volatile?: boolean;
}

/** Recorded output of each Python file, keyed by "lessonId/file.py". */
export const pythonRuns: Record<string, PythonRun> = ${JSON.stringify(runs, null, 2)};

/** Files that could not run where the output was recorded, with the reason. Their Run button is hidden. */
export const pythonSkips: Record<string, { reason: string; hash: string }> = ${JSON.stringify(skips, null, 2)};
`;
writeFileSync(target, text);
console.log(`\nRan ${ran} files: ${Object.keys(runs).length} recorded, ${Object.keys(skips).length} skipped. Wrote src/content/pythonRuns.ts.`);
