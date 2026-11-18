// Checks the notebooks and the in-browser run rules. Run with `npm run test:notebooks`.
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'jvm-path-nbtest-'));
const bundle = join(out, 'entry.mjs');
await build({ entryPoints: [join(root, 'scripts/notebooks-entry.ts')], bundle: true, format: 'esm', outfile: bundle, logLevel: 'error' });
const { lessons, buildNotebook, hasNotebook, colabUrl, canRunInBrowser, lessonFiles } = await import(pathToFileURL(bundle).href);
rmSync(out, { recursive: true, force: true });

let failed = 0;
const test = (name, fn) => {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}\n     ${error.message}`);
  }
};

const withPython = lessons.filter(hasNotebook);
test('some lessons have notebooks', () => assert.ok(withPython.length >= 20, `${withPython.length}`));

test('every notebook is valid nbformat 4 with a title and runnable code', () => {
  for (const lesson of withPython) {
    const nb = buildNotebook(lesson);
    assert.equal(nb.nbformat, 4, lesson.id);
    assert.ok(nb.cells.length >= 3, lesson.id);
    assert.equal(nb.cells[0].cell_type, 'markdown');
    assert.ok(nb.cells[0].source.join('').includes(lesson.title), lesson.id);
    for (const cell of nb.cells) {
      assert.ok(['markdown', 'code'].includes(cell.cell_type));
      assert.ok(Array.isArray(cell.source) && cell.source.every((line) => typeof line === 'string'), lesson.id);
      if (cell.cell_type === 'code') assert.ok(Array.isArray(cell.outputs) && cell.execution_count === null, lesson.id);
    }
    JSON.parse(JSON.stringify(nb));
  }
});

test('files are written before they are run, and tests run with pytest', () => {
  const lesson = lessons.find((item) => item.id === 'aip-agent-evals');
  const cells = buildNotebook(lesson).cells.filter((cell) => cell.cell_type === 'code').map((cell) => cell.source.join(''));
  const written = cells.findIndex((text) => text.startsWith('%%writefile harness.py'));
  const tested = cells.findIndex((text) => text.startsWith('!python -m pytest -q test_harness.py'));
  assert.ok(written >= 0 && tested > written, `${written} ${tested}`);
});

test('libraries Colab lacks get a pip cell, and only those', () => {
  const lesson = lessons.find((item) => item.id === 'aip-python-services');
  const setup = buildNotebook(lesson).cells.map((cell) => cell.source.join('')).find((text) => text.startsWith('%pip install'));
  assert.ok(setup?.includes('fastapi') && setup.includes('httpx'), setup);
  const plain = lessons.find((item) => item.id === 'aip-vector-search');
  assert.ok(!buildNotebook(plain).cells.some((cell) => cell.source.join('').startsWith('%pip')));
});

test('in-browser rules: stdlib and NumPy run, torch, FastAPI and requests do not', () => {
  assert.equal(canRunInBrowser('a.py', { 'a.py': 'import json\nimport numpy as np\nprint(1)' }), true);
  assert.equal(canRunInBrowser('a.py', { 'a.py': 'import torch' }), false);
  assert.equal(canRunInBrowser('a.py', { 'a.py': 'from fastapi import FastAPI' }), false);
  assert.equal(canRunInBrowser('t.py', { 't.py': 'from h import f', 'h.py': 'import requests' }), false, 'follows local imports');
  assert.equal(canRunInBrowser('t.py', { 't.py': 'from h import f', 'h.py': 'import math' }), true);
  assert.equal(canRunInBrowser('missing.py', {}), false);
});

test('known lessons: the harness tests run in the browser and the FastAPI ones do not', () => {
  const evals = lessonFiles(lessons.find((item) => item.id === 'aip-agent-evals'));
  assert.equal(canRunInBrowser('test_harness.py', evals), true);
  const services = lessonFiles(lessons.find((item) => item.id === 'aip-python-services'));
  assert.equal(canRunInBrowser('test_app.py', services), false);
});

test('Colab links point at the notebooks directory of the repo', () => {
  assert.match(colabUrl('aip-vector-search'), /^https:\/\/colab\.research\.google\.com\/github\/[\w-]+\/[\w-]+\/blob\/master\/notebooks\/aip-vector-search\.ipynb$/);
});

test('notebooks on disk exist for every lesson with Python code (run npm run gen:notebooks)', () => {
  for (const lesson of withPython) assert.ok(existsSync(join(root, 'notebooks', `${lesson.id}.ipynb`)), `${lesson.id}.ipynb is missing`);
  const nb = JSON.parse(readFileSync(join(root, 'notebooks', 'aip-vector-search.ipynb'), 'utf8'));
  assert.equal(nb.nbformat, 4);
});

process.exit(failed ? 1 : 0);
