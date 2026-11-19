import type { LessonSource } from '../content/types';
import { importsOf, isTestFile, lessonFiles, pythonSamples } from './pythonFiles';

/** Where the generated notebooks live. Colab opens them straight from GitHub. */
export const NOTEBOOK_REPO = 'sibtain-raza/fullstack-learn-src';
export const NOTEBOOK_BRANCH = 'master';

export const colabUrl = (lessonId: string) =>
  `https://colab.research.google.com/github/${NOTEBOOK_REPO}/blob/${NOTEBOOK_BRANCH}/notebooks/${lessonId}.ipynb`;

/** Colab preinstalls most of the scientific stack; these are the imports it does not have. */
const PIP_NAMES: Record<string, string> = {
  fastapi: 'fastapi',
  uvicorn: 'uvicorn',
  httpx: 'httpx',
  transformers: 'transformers',
  datasets: 'datasets',
  peft: 'peft',
  trl: 'trl',
  accelerate: 'accelerate',
  bitsandbytes: 'bitsandbytes',
  openai: 'openai',
  anthropic: 'anthropic',
  faiss: 'faiss-cpu',
  sentence_transformers: 'sentence-transformers',
  tiktoken: 'tiktoken',
  safetensors: 'safetensors',
};

export const hasNotebook = (lesson: LessonSource) => pythonSamples(lesson).length > 0;

interface Cell {
  cell_type: 'markdown' | 'code';
  metadata: Record<string, never>;
  source: string[];
  outputs?: [];
  execution_count?: null;
}

const lines = (text: string) => text.split('\n').map((line, index, all) => (index < all.length - 1 ? `${line}\n` : line));
const markdown = (text: string): Cell => ({ cell_type: 'markdown', metadata: {}, source: lines(text) });
const code = (text: string): Cell => ({ cell_type: 'code', metadata: {}, source: lines(text), outputs: [], execution_count: null });

/** A Colab notebook for a lesson: each Python file is written to disk, then run, so files can import each other. */
export function buildNotebook(lesson: LessonSource) {
  const samples = pythonSamples(lesson);
  const files = lessonFiles(lesson);
  const local = new Set(Object.keys(files).map((name) => name.replace(/\.py$/, '')));
  const needed = new Set<string>();
  for (const text of Object.values(files)) {
    for (const module of importsOf(text)) if (!local.has(module) && PIP_NAMES[module]) needed.add(PIP_NAMES[module]);
  }

  const cells: Cell[] = [
    markdown(
      `# ${lesson.title}\n\nCode from this lesson, ready to run. Run the cells from top to bottom: each file is written to Colab's disk, then run, so later files can import earlier ones.\n\n*Generated from the lesson text by \`npm run gen:notebooks\`. Edit the lesson, not this file.*`,
    ),
  ];
  if (needed.size > 0) cells.push(markdown('## Setup'), code(`%pip install -q ${[...needed].sort().join(' ')}`));

  const written = new Set<string>();
  for (const sample of samples) {
    const file = sample.file as string;
    if (written.has(file)) continue;
    written.add(file);
    cells.push(markdown(`## \`${file}\``), code(`%%writefile ${file}\n${sample.code}`));
    if (isTestFile(file)) cells.push(code(`!python -m pytest -q ${file}`));
    else if (/__main__|^\s*print\(/m.test(sample.code)) cells.push(code(`%run ${file}`));
  }

  const exercises = lesson.exercises ?? [];
  if (exercises.length > 0) {
    cells.push(markdown('## Exercises\n\nTry each one in the cell below it before you open the solution on the lesson page.'));
    for (const exercise of exercises) {
      cells.push(markdown(`### ${exercise.title}\n\n${exercise.prompt}`));
      cells.push(code(exercise.starter && exercise.starter.lang === 'python' ? exercise.starter.code : '# your solution here'));
    }
  }

  return {
    cells,
    metadata: {
      colab: { provenance: [], name: `${lesson.id}.ipynb` },
      kernelspec: { name: 'python3', display_name: 'Python 3' },
      language_info: { name: 'python' },
    },
    nbformat: 4,
    nbformat_minor: 4,
  };
}
