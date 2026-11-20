// Lists the Go code blocks of the Marketplace lessons, with the key an explanation must use.
//   node scripts/go-blocks.mjs                 blocks of the covered phases that still have no explanation
//   node scripts/go-blocks.mjs --all           every block of the covered phases
//   node scripts/go-blocks.mjs --code <lesson> print the code of one lesson's blocks
import { build } from 'esbuild';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = mkdtempSync(join(tmpdir(), 'go-blocks-'));
const bundle = join(out, 'content.mjs');
await build({ entryPoints: [join(root, 'scripts/check-entry.ts')], bundle: true, format: 'esm', outfile: bundle, logLevel: 'error' });
const content = await import(pathToFileURL(bundle).href);
rmSync(out, { recursive: true, force: true });

const { tracks, goExplanations, codeKey, GO_EXPLAINED_TRACKS, goBlocksOf } = content;
const all = process.argv.includes('--all');
const codeOf = process.argv.includes('--code') ? process.argv[process.argv.indexOf('--code') + 1] : null;

for (const track of tracks.filter((t) => GO_EXPLAINED_TRACKS.includes(t.id))) {
  for (const lesson of track.lessons) {
    if (codeOf && lesson.id !== codeOf) continue;
    for (const [i, sample] of goBlocksOf(lesson).entries()) {
      const key = codeKey(sample.code);
      const done = Boolean(goExplanations[key]);
      if (!codeOf && done && !all) continue;
      console.log(`${lesson.id} #${i} key=${key} ${done ? '[done]' : '[missing]'} file=${sample.file ?? '-'} lines=${sample.code.split('\n').length}`);
      if (codeOf) console.log(sample.code + '\n----');
    }
  }
}
