// Checks the 60-day plan: it fits the time budget, ramps gradually and varies day to day. Run with `npm run test:plan`.
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';

const out = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'plan-')), 'plan.mjs');
await build({ entryPoints: ['src/lib/healthPlan.ts'], bundle: true, format: 'esm', outfile: out, logLevel: 'silent' });
const { planOverview, planDayFor, PLAN_DAYS } = await import(pathToFileURL(out).href);

let failed = 0;
const test = (name, ok, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`);
  if (!ok) failed += 1;
};

// A Monday start and a Thursday start, so the weekday logic is exercised both ways.
for (const start of ['2026-11-16', '2026-11-19']) {
  const days = planOverview(start);
  test(`${start}: 60 days`, days.length === PLAN_DAYS);
  test(`${start}: nothing before or after`, !planDayFor(start, '2026-11-01') && !planDayFor(start, '2027-03-01'));
  test(`${start}: tests on days 1, 30 and 60`, days.filter((d) => d.test).map((d) => d.day).join() === '1,30,60');

  const minutes = (d) => d.tasks.filter((t) => t.unit === 'min').reduce((sum, t) => sum + t.target, 0);
  const over = days.filter((d) => !d.test && d.dungeon?.kind === 'strength' && minutes(d) > 10);
  test(`${start}: strength days keep the walk to 10 minutes`, over.length === 0, over.map((d) => d.day).join());
  const longCardio = days.filter((d) => d.tasks.some((t) => t.id === 'cardio' && t.target > 30));
  test(`${start}: no cardio session over 30 minutes`, longCardio.length === 0, longCardio.map((d) => d.day).join());

  const sig = (d) => JSON.stringify([d.title, d.tasks.map((t) => t.target), d.dungeon?.exercises.map((e) => e.dose)]);
  const mondays = days.filter((d) => d.title === 'Upper-body strength');
  test(`${start}: the same session changes between weeks`, new Set(mondays.map(sig)).size >= 4, `${new Set(mondays.map(sig)).size} variants`);
  const adjacent = days.slice(1).filter((d, i) => sig(d) === sig(days[i]));
  test(`${start}: no two days in a row are identical`, adjacent.length === 0);

  const steps = [...new Set(days.map((d) => d.stepsGoal))];
  test(`${start}: step goal climbs then eases`, days[0].stepsGoal < days[40].stepsGoal && steps.length >= 5);
  const recovery = days.filter((d) => d.deload).map((d) => d.week);
  test(`${start}: recovery in weeks 4, 8 and 9`, [4, 8, 9].every((w) => recovery.includes(w)) && !recovery.includes(3) && !recovery.includes(7));
}
process.exit(failed ? 1 : 0);
