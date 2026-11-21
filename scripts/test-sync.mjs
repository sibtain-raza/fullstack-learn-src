// Tests for how two devices' data is combined. Run with:  npm run test:sync
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const dir = mkdtempSync(join(tmpdir(), 'sync-test-'));
const outfile = join(dir, 'merge.mjs');
await build({
  entryPoints: ['src/lib/syncMerge.ts'],
  bundle: true,
  format: 'esm',
  platform: 'node',
  outfile,
  logLevel: 'error',
  define: { 'process.env.NODE_ENV': '"test"' },
  banner: { js: "import {createRequire as __cr} from 'node:module'; const require = __cr(import.meta.url);" },
});
const { mergeProgress, mergeHealth, planSync, stable } = await import(outfile);

let passed = 0;
const test = (name, fn) => {
  try {
    fn();
    passed += 1;
  } catch (error) {
    console.error(`FAIL  ${name}\n      ${error.message}`);
    process.exitCode = 1;
  }
};

const empty = () => ({ completed: {}, quiz: {}, bookmarks: {}, missed: {}, exercises: {}, srs: {}, attempts: {}, projectSteps: {}, notes: {}, activity: {}, labs: {}, builds: {}, buildSteps: {}, stickies: {} });
const progress = (patch) => ({ ...empty(), ...patch });

test('lessons completed on either device stay completed, with the earliest time', () => {
  const merged = mergeProgress(
    progress({ completed: { a: '2026-01-02T00:00:00Z', c: '2026-01-05T00:00:00Z' } }),
    progress({ completed: { a: '2026-01-01T00:00:00Z', b: '2026-01-03T00:00:00Z' } }),
  );
  assert.deepEqual(merged.completed, { a: '2026-01-01T00:00:00Z', b: '2026-01-03T00:00:00Z', c: '2026-01-05T00:00:00Z' });
});
test('exercises, labs, project steps and bookmarks are unions too', () => {
  const t = '2026-01-01T00:00:00Z';
  const merged = mergeProgress(progress({ exercises: { 'x:0': t }, labs: { l1: t }, projectSteps: { 'p:1': t }, bookmarks: { b1: t } }), progress({ exercises: { 'x:1': t }, labs: { l2: t }, projectSteps: { 'p:2': t }, bookmarks: { b2: t } }));
  assert.equal(Object.keys(merged.exercises).length, 2);
  assert.equal(Object.keys(merged.labs).length, 2);
  assert.equal(Object.keys(merged.projectSteps).length, 2);
  assert.equal(Object.keys(merged.bookmarks).length, 2);
});
const sticky = (patch) => ({ id: 's1', text: 'hello', color: 'yellow', x: 10, y: 20, w: 240, h: 180, pinned: false, collapsed: false, page: '/', updatedAt: '2026-01-01T00:00:00.000Z', ...patch });
test('sticky notes from both devices are kept, and the one edited last wins', () => {
  const merged = mergeProgress(
    progress({ stickies: { s1: sticky({ text: 'older', updatedAt: '2026-01-01T00:00:00.000Z' }), s2: sticky({ id: 's2', text: 'only here' }) } }),
    progress({ stickies: { s1: sticky({ text: 'newer', updatedAt: '2026-02-01T00:00:00.000Z' }), s3: sticky({ id: 's3', text: 'only there' }) } }),
  );
  assert.equal(merged.stickies.s1.text, 'newer');
  assert.equal(merged.stickies.s2.text, 'only here');
  assert.equal(merged.stickies.s3.text, 'only there');
});
test('a sticky note deleted later than the other device edit stays deleted', () => {
  const merged = mergeProgress(
    progress({ stickies: { s1: sticky({ text: '', deleted: true, updatedAt: '2026-03-01T00:00:00.000Z' }) } }),
    progress({ stickies: { s1: sticky({ text: 'edited', updatedAt: '2026-02-01T00:00:00.000Z' }) } }),
  );
  assert.equal(merged.stickies.s1.deleted, true);
});
test('the better quiz score wins, and a tie goes to the newer one', () => {
  const merged = mergeProgress(
    progress({ quiz: { a: { correct: 3, total: 5, at: '2026-02-01' }, b: { correct: 4, total: 5, at: '2026-01-01' }, c: { correct: 5, total: 5, at: '2026-01-01' } } }),
    progress({ quiz: { a: { correct: 5, total: 5, at: '2026-01-01' }, b: { correct: 4, total: 5, at: '2026-03-01' }, d: { correct: 1, total: 5, at: '2026-01-01' } } }),
  );
  assert.equal(merged.quiz.a.correct, 5);
  assert.equal(merged.quiz.b.at, '2026-03-01');
  assert.equal(merged.quiz.c.correct, 5);
  assert.equal(merged.quiz.d.correct, 1);
});
test('the most recently answered review slot wins', () => {
  // box 2 is due 3 days after it was answered; box 1 is due 1 day after
  const answeredLongAgo = { box: 3, due: '2026-02-08T00:00:00Z' }; // answered 2026-02-01 (7 day interval)
  const answeredRecently = { box: 1, due: '2026-03-02T00:00:00Z' }; // answered 2026-03-01
  assert.deepEqual(mergeProgress(progress({ srs: { q: answeredLongAgo } }), progress({ srs: { q: answeredRecently } })).srs.q, answeredRecently);
  assert.deepEqual(mergeProgress(progress({ srs: { q: answeredRecently } }), progress({ srs: { q: answeredLongAgo } })).srs.q, answeredRecently);
  const missed = { box: 0, due: '2026-03-10T00:00:00Z' };
  assert.deepEqual(mergeProgress(progress({ srs: { q: answeredRecently } }), progress({ srs: { q: missed } })).srs.q, missed, 'a later miss beats an earlier success');
});
test('notes and attempts keep the longer text, and keep text only one side has', () => {
  const merged = mergeProgress(progress({ notes: { a: 'short', b: 'only local' } }), progress({ notes: { a: 'a much longer note', c: 'only remote' } }));
  assert.deepEqual(merged.notes, { a: 'a much longer note', b: 'only local', c: 'only remote' });
  assert.equal(mergeProgress(progress({ attempts: { a: 'xx' } }), progress({ attempts: { a: 'xx' } })).attempts.a, 'xx');
});
test('activity takes the larger count for each day', () => {
  assert.deepEqual(mergeProgress(progress({ activity: { d1: 3, d2: 1 } }), progress({ activity: { d1: 2, d3: 4 } })).activity, { d1: 3, d2: 1, d3: 4 });
});
test('missed questions keep the later time; lastLesson prefers the local one', () => {
  const merged = mergeProgress(progress({ missed: { q: '2026-01-01' }, lastLesson: 'mine' }), progress({ missed: { q: '2026-02-01', r: '2026-01-01' }, lastLesson: 'theirs' }));
  assert.deepEqual(merged.missed, { q: '2026-02-01', r: '2026-01-01' });
  assert.equal(merged.lastLesson, 'mine');
  assert.equal(mergeProgress(progress({}), progress({ lastLesson: 'theirs' })).lastLesson, 'theirs');
});
test('merging never changes its inputs, and merging a thing with itself changes nothing', () => {
  const a = progress({ completed: { a: '2026-01-01' }, notes: { n: 'hello' }, quiz: { q: { correct: 1, total: 2, at: 'x' } } });
  const b = progress({ completed: { b: '2026-01-02' } });
  const snapshotA = JSON.stringify(a);
  mergeProgress(a, b);
  assert.equal(JSON.stringify(a), snapshotA);
  assert.deepEqual(mergeProgress(a, a), a);
});
test('the additive parts are the same whichever device merges', () => {
  const a = progress({ completed: { a: '2026-01-02' }, activity: { d: 1 } });
  const b = progress({ completed: { a: '2026-01-01', b: '2026-01-03' }, activity: { d: 5 } });
  assert.deepEqual(mergeProgress(a, b).completed, mergeProgress(b, a).completed);
  assert.deepEqual(mergeProgress(a, b).activity, mergeProgress(b, a).activity);
});

/* ---------- health ---------- */

const profile = { startDate: '2026-01-01', startWeight: 85, targetWeight: 78, heightCm: 176 };
const day = (patch) => ({ counts: {}, dungeon: {}, habits: {}, penalty: {}, ritual: {}, ...patch });
const health = (days, extra = {}) => ({ profile, days, ...extra });

test('health: days from both devices are kept', () => {
  const merged = mergeHealth(health({ '2026-01-01': day({ water: 2 }) }), health({ '2026-01-02': day({ water: 1 }) }));
  assert.deepEqual(Object.keys(merged.days).sort(), ['2026-01-01', '2026-01-02']);
});
test('health: for the same day numbers take the larger, flags are OR-ed, local scalars win', () => {
  const local = day({ counts: { pushups: 20, squats: 5 }, habits: { sugar: true }, water: 1.5, weight: 84 });
  const remote = day({ counts: { pushups: 10, squats: 20 }, habits: { protein: true, sugar: false }, water: 3, weight: 85 });
  const merged = mergeHealth(health({ d: local }), health({ d: remote })).days.d;
  assert.deepEqual(merged.counts, { pushups: 20, squats: 20 });
  assert.deepEqual(merged.habits, { sugar: true, protein: true });
  assert.equal(merged.water, 3);
  assert.equal(merged.weight, 84, 'a weight number is a measurement, so the local one is kept');
});
test('health: logged protein and lift sets keep the longer list', () => {
  const local = day({ protein: [{ food: 'egg', grams: 6 }], lifts: { Row: [{ w: 10, r: 8 }, { w: 10, r: 8 }] } });
  const remote = day({ protein: [{ food: 'egg', grams: 6 }, { food: 'dal', grams: 12 }], lifts: { Row: [{ w: 10, r: 8 }], Squat: [{ w: 20, r: 10 }] } });
  const merged = mergeHealth(health({ d: local }), health({ d: remote })).days.d;
  assert.equal(merged.protein.length, 2);
  assert.equal(merged.lifts.Row.length, 2);
  assert.equal(merged.lifts.Squat.length, 1);
});
test('health: the 60-day plan start survives a merge from either side', () => {
  const started = health({}, { plan: { startDate: '2026-11-17' } });
  assert.equal(mergeHealth(started, health({})).plan?.startDate, '2026-11-17');
  assert.equal(mergeHealth(health({}), started).plan?.startDate, '2026-11-17');
});

test('health: the boss result keeps local values and fills in the rest', () => {
  const merged = mergeHealth(health({ d: day({ boss: { pushups: 30 } }) }), health({ d: day({ boss: { pushups: 25, plank: 90 } }) })).days.d;
  assert.deepEqual(merged.boss, { pushups: 30, plank: 90 });
});
test('health: skills keep the further stage list, deloads are a union, the profile is the local one', () => {
  const local = health({}, { skills: { pullup: ['a', 'b'] }, deloads: ['2026-03-01'], profile: { ...profile, targetWeight: 80 } });
  const remote = health({}, { skills: { pullup: ['a'], run: ['x'] }, deloads: ['2026-02-01', '2026-03-01'] });
  const merged = mergeHealth(local, remote);
  assert.deepEqual(merged.skills, { pullup: ['a', 'b'], run: ['x'] });
  assert.deepEqual(merged.deloads, ['2026-02-01', '2026-03-01']);
  assert.equal(merged.profile.targetWeight, 80);
});
test('health: merging never changes its inputs', () => {
  const a = health({ d: day({ counts: { pushups: 1 } }) });
  const b = health({ d: day({ counts: { pushups: 9 } }) });
  const before = JSON.stringify([a, b]);
  mergeHealth(a, b);
  assert.equal(JSON.stringify([a, b]), before);
});

/* ---------- deciding what a sync does ---------- */

const T = '2026-01-01T00:00:00Z';
const plan = (local, remote, meta, editedMeanwhile = false) => planSync({ local, remote, meta, editedMeanwhile });

test('plan: nothing stored on the server yet -> upload this device as version 1', () => {
  const local = progress({ completed: { a: T } });
  assert.deepEqual(plan(local, { data: null, version: 0 }, { base: 0, dirty: true }), { kind: 'push', state: local, base: 0, merged: false });
});
test('plan: nothing changed anywhere -> idle', () => {
  assert.equal(plan(progress({ completed: { a: T } }), { data: { completed: { a: T } }, version: 3 }, { base: 3, dirty: false }).kind, 'idle');
});
test('plan: only this device changed -> upload on top of the version it saw', () => {
  const local = progress({ completed: { a: T, b: T } });
  const out = plan(local, { data: { completed: { a: T } }, version: 3 }, { base: 3, dirty: true });
  assert.deepEqual(out, { kind: 'push', state: local, base: 3, merged: false });
});
test('plan: only the server changed -> take its copy, so deletions travel too', () => {
  const remoteData = { completed: { a: T } }; // b was un-ticked on the other device
  const out = plan(progress({ completed: { a: T, b: T } }), { data: remoteData, version: 4 }, { base: 3, dirty: false });
  assert.equal(out.kind, 'adopt');
  assert.equal(out.version, 4);
  assert.deepEqual(Object.keys(out.state.completed), ['a']);
});
test('plan: both changed -> merge, keep everything from both, upload on the new version', () => {
  const out = plan(progress({ completed: { a: T, mine: T } }), { data: { completed: { a: T, theirs: T } }, version: 5 }, { base: 3, dirty: true });
  assert.equal(out.kind, 'push');
  assert.equal(out.merged, true);
  assert.equal(out.base, 5);
  assert.deepEqual(Object.keys(out.state.completed).sort(), ['a', 'mine', 'theirs']);
});
test('plan: a fresh device with nothing takes the server copy without uploading anything', () => {
  const out = plan(progress({}), { data: { completed: { a: T }, notes: { a: 'hi' } }, version: 7 }, { base: 0, dirty: false });
  assert.equal(out.kind, 'adopt');
  assert.equal(out.version, 7);
  assert.equal(out.state.notes.a, 'hi');
});
test('plan: a fresh device whose small history is already on the server also just adopts', () => {
  const out = plan(progress({ completed: { a: T } }), { data: { completed: { a: T, b: T } }, version: 2 }, { base: 0, dirty: true });
  assert.equal(out.kind, 'adopt');
});
test('plan: a fresh device with its own history merges with the server and uploads', () => {
  const out = plan(progress({ completed: { local: T } }), { data: { completed: { remote: T } }, version: 2 }, { base: 0, dirty: true });
  assert.equal(out.kind, 'push');
  assert.deepEqual(Object.keys(out.state.completed).sort(), ['local', 'remote']);
  assert.equal(out.base, 2);
});
test('plan: an edit made while the server was being asked is not thrown away by adopting', () => {
  const out = plan(progress({ completed: { a: T, fresh: T } }), { data: { completed: { a: T, theirs: T } }, version: 4 }, { base: 3, dirty: false }, true);
  assert.equal(out.kind, 'push');
  assert.deepEqual(Object.keys(out.state.completed).sort(), ['a', 'fresh', 'theirs']);
});
test('plan: an edit meanwhile on an unchanged server still uploads', () => {
  const out = plan(progress({ completed: { a: T, fresh: T } }), { data: { completed: { a: T } }, version: 3 }, { base: 3, dirty: false }, true);
  assert.equal(out.kind, 'push');
  assert.equal(out.merged, false);
});
test('plan: junk from the server is treated as empty, not a crash', () => {
  assert.equal(plan(progress({}), { data: { completed: 'nope', notes: [1, 2] }, version: 2 }, { base: 1, dirty: false }).kind, 'adopt');
});
test('stable() ignores key order', () => {
  assert.equal(stable({ a: 1, b: { y: 2, x: 3 } }), stable({ b: { x: 3, y: 2 }, a: 1 }));
  assert.notEqual(stable({ a: [1, 2] }), stable({ a: [2, 1] }));
});

console.log(process.exitCode ? `\n${passed} passed, some failed` : `all ${passed} sync tests pass`);
