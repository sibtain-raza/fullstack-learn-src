// Content check: fails the build when a lesson is thin, a quiz can be guessed from the shape
// of its options, or a reference points at a lesson that does not exist.
//   node scripts/check-content.mjs            check and summarise
//   node scripts/check-content.mjs --verbose  also list every warning
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MIN_WORDS = 800;
const MAX_LENGTH_RATIO = 1.3;     // correct answer vs the longest wrong one
const LENGTH_SLACK = 12;          // characters: short options may differ by this much regardless
const MAX_LONGEST_SHARE = 0.35;   // share of questions whose correct answer is the longest option
const CODE_QUESTION_TRACKS = { java: 2, spring: 2, data: 2, testing: 2 };

const root = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'jvm-path-check-'));
const bundle = join(out, 'content.mjs');
await build({
  entryPoints: [join(root, 'scripts/check-entry.ts')],
  bundle: true,
  format: 'esm',
  outfile: bundle,
  logLevel: 'error',
});
const content = await import(pathToFileURL(bundle).href);
rmSync(out, { recursive: true, force: true });

const { tracks, migratedIds, lessonWords, prerequisites, roadmapCoverage, primerCoverage, diagrams, projects, goExplanations, GO_EXPLAINED_TRACKS, goBlocksOf, goGuide, codeKey } = content;
const errors = [];
const warnings = [];
const verbose = process.argv.includes('--verbose');

const plain = (text) => text.replace(/[`*]/g, '').trim();
const wordSet = (text) => new Set(plain(text).toLowerCase().match(/[a-z0-9@_]{3,}/g) ?? []);
function overlap(a, b) {
  const [x, y] = [wordSet(a), wordSet(b)];
  const shared = [...x].filter((word) => y.has(word)).length;
  // Very short questions share most of their words by accident, so never divide by less than 6.
  return shared / Math.max(6, Math.min(x.size, y.size));
}

const ids = new Set();
const stats = { migrated: { questions: 0, longest: 0 }, legacy: { questions: 0, longest: 0 } };
let migratedLessons = 0;
let tourPages = 0;
let totalWords = 0;

for (const track of tracks) {
  for (const lesson of track.lessons) {
    const at = `${track.id}/${lesson.id}`;
    if (ids.has(lesson.id)) errors.push(`${at}: duplicate lesson id`);
    ids.add(lesson.id);
    if (lesson.tour) {
      // Tour-style pages are short on purpose; scripts/check-tour.mjs checks their text and runs their code.
      if (!lesson.tour.code.includes('package ')) errors.push(`${at}: tour page has no Go program`);
      totalWords += lessonWords(lesson);
      tourPages += 1;
      continue;
    }
    const strict = migratedIds.has(lesson.id);
    const report = (message) => (strict ? errors : warnings).push(`${at}: ${message}`);
    const words = lessonWords(lesson);
    totalWords += words;
    if (strict) migratedLessons += 1;

    if (words < MIN_WORDS) report(`${words} words of prose, needs ${MIN_WORDS}`);
    if (!lesson.sections.some((section) => section.walkthrough)) report('no step-by-step walkthrough');
    if ((lesson.recall ?? []).length < 3) report('fewer than 3 recall cards');
    if (!lesson.lab) report('no lab');
    if (lesson.build) {
      if (lesson.build.steps.length < 3 || lesson.build.steps.length > 7) errors.push(`${at}: build task needs 3 to 7 steps`);
      if (lesson.build.brief.length < 40 || lesson.build.check.length < 20) errors.push(`${at}: build brief or check too short`);
    }
    if ((lesson.exercises ?? []).length === 0) report('no exercise');
    if (lesson.quiz.length < 5) report(`${lesson.quiz.length} quiz questions, needs 5`);
    const withCode = lesson.quiz.filter((question) => question.code).length;
    const needCode = CODE_QUESTION_TRACKS[track.id] ?? 1;
    if (withCode < needCode) report(`${withCode} questions with code, needs ${needCode}`);

    lesson.quiz.forEach((question, index) => {
      const label = `Q${index + 1}`;
      const lengths = question.options.map((option) => plain(option).length);
      const correct = lengths[question.answer];
      const longestWrong = Math.max(...lengths.filter((_, option) => option !== question.answer));
      const bucket = strict ? stats.migrated : stats.legacy;
      bucket.questions += 1;
      if (correct > longestWrong) bucket.longest += 1;
      if (verbose && strict && correct > longestWrong) console.log(`longest: ${lesson.id} ${label} +${correct - longestWrong} ${JSON.stringify(question.options[lengths.indexOf(longestWrong)])}`);

      if (question.answer < 0 || question.answer >= question.options.length) errors.push(`${at} ${label}: answer index out of range`);
      if (question.options.length !== 4) report(`${label}: ${question.options.length} options, expected 4`);
      if (new Set(question.options.map(plain)).size !== question.options.length) errors.push(`${at} ${label}: repeated option`);
      if (correct > longestWrong * MAX_LENGTH_RATIO && correct > longestWrong + LENGTH_SLACK) {
        report(`${label}: correct answer (${correct} chars) is much longer than every wrong one (max ${longestWrong})`);
      }
      if (!question.explanation || plain(question.explanation).length < 30) report(`${label}: explanation too short`);
    });

    for (let a = 0; a < lesson.quiz.length; a += 1) {
      for (let b = a + 1; b < lesson.quiz.length; b += 1) {
        const [first, second] = [lesson.quiz[a], lesson.quiz[b]];
        const same =
          overlap(first.question, second.question) > 0.7 ||
          plain(first.options[first.answer]) === plain(second.options[second.answer]);
        if (same) report(`Q${a + 1} and Q${b + 1} test the same thing`);
      }
    }
  }
}

function checkRefs(source, lessonIds) {
  for (const id of lessonIds) if (!ids.has(id)) errors.push(`${source}: unknown lesson id "${id}"`);
}
for (const [id, needs] of Object.entries(prerequisites)) checkRefs(`prereqs.ts (${id})`, [id, ...needs]);
for (const id of Object.keys(diagrams)) checkRefs('diagrams.ts', [id]);
for (const group of [...roadmapCoverage, ...primerCoverage]) {
  for (const topic of group.topics) checkRefs(`coverage.ts (${topic.topic})`, topic.lessons);
}
const trackIds = new Set(tracks.map((track) => track.id));
for (const project of projects) {
  if (!trackIds.has(project.afterTrack)) errors.push(`projects.ts (${project.id}): unknown track "${project.afterTrack}"`);
  for (const step of project.steps) checkRefs(`projects.ts (${project.id})`, step.lessons);
}

const share = (bucket) => (bucket.questions === 0 ? 0 : bucket.longest / bucket.questions);
if (share(stats.migrated) > MAX_LONGEST_SHARE) {
  errors.push(
    `correct answer is the longest option in ${Math.round(share(stats.migrated) * 100)}% of rewritten questions (limit ${MAX_LONGEST_SHARE * 100}%)`,
  );
}

const pct = (bucket) => `${Math.round(share(bucket) * 100)}% of ${bucket.questions}`;
console.log(`Lessons: ${ids.size} (${migratedLessons} rewritten, ${tourPages} short tour pages, ${ids.size - migratedLessons - tourPages} still in the old format)`);
console.log(`Prose: ${totalWords.toLocaleString()} words`);
console.log(`Correct answer is the longest option: rewritten ${pct(stats.migrated)}, old ${pct(stats.legacy)}`);
if (warnings.length > 0) {
  console.log(`${warnings.length} warnings in lessons not yet rewritten${verbose ? ':' : ' (--verbose to list)'}`);
  if (verbose) for (const warning of warnings) console.log(`  - ${warning}`);
}
// Go explanations: every Go block of the covered phases has one, none points at code that no longer exists,
// every guide link resolves, and every quoted snippet still appears in its code block.
{
  const guideIds = new Set(goGuide.map((topic) => topic.id));
  const seen = new Set();
  const blockOf = new Map();
  for (const track of tracks) {
    for (const lesson of track.lessons) {
      for (const sample of goBlocksOf(lesson)) {
        const key = codeKey(sample.code);
        blockOf.set(key, sample);
        if (GO_EXPLAINED_TRACKS.includes(track.id)) {
          seen.add(key);
          if (!goExplanations[key]) {
            errors.push(`${lesson.id}: the Go block ${sample.file ?? ''} (key ${key}) has no explanation; run node scripts/go-blocks.mjs`);
          }
        }
      }
    }
  }
  for (const [key, item] of Object.entries(goExplanations)) {
    const sample = blockOf.get(key);
    if (!sample) {
      errors.push(`go explanation ${key} (${item.starts}) matches no Go block: the code changed or the key is wrong`);
      continue;
    }
    if (!sample.code.trim().startsWith(item.starts)) errors.push(`go explanation ${key}: starts "${item.starts}" does not match the code`);
    if (item.points.length < 2) errors.push(`go explanation ${key}: fewer than two points`);
    for (const point of item.points) {
      if (point.guide && !guideIds.has(point.guide)) errors.push(`go explanation ${key}: unknown guide topic "${point.guide}"`);
      if (point.why.trim().split(/\s+/).length < 12) errors.push(`go explanation ${key}: a point is too short to explain anything: "${point.snippet.split('\n')[0]}"`);
      for (const line of point.snippet.split('\n')) {
        for (const piece of line.split('...').map((x) => x.trim()).filter((x) => x.length > 3)) {
          if (!sample.code.includes(piece)) errors.push(`go explanation ${key}: the snippet text "${piece}" is not in the code block`);
        }
      }
    }
  }
}

if (errors.length > 0) {
  console.error(`\n${errors.length} content errors:`);
  for (const error of errors) console.error(`  x ${error}`);
  process.exit(1);
}
console.log('Content check passed.');
