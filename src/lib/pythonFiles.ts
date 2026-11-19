import type { CodeSample, LessonSource } from '../content/types';

/** Libraries the in-page Python cannot load, or that need a network service, a GPU or a real server. Colab handles these. */
export const NOT_IN_BROWSER = new Set([
  'torch', 'torchvision', 'torchaudio', 'transformers', 'datasets', 'peft', 'trl', 'accelerate', 'bitsandbytes',
  'sentence_transformers', 'safetensors', 'huggingface_hub', 'evaluate', 'tiktoken', 'vllm', 'tensorflow', 'keras', 'jax',
  'fastapi', 'uvicorn', 'starlette', 'httpx', 'requests', 'openai', 'anthropic', 'langchain', 'langgraph', 'faiss',
  'redis', 'psycopg', 'psycopg2', 'sqlalchemy', 'boto3', 'docker', 'flask', 'django', 'matplotlib', 'seaborn', 'wandb',
  'mlflow', 'spacy', 'nltk', 'sqlglot',
]);

export const isTestFile = (name: string) => /^test_.*\.py$/.test(name);

const isPython = (sample: CodeSample) => sample.lang === 'python' && Boolean(sample.file?.endsWith('.py'));

/** Python samples a reader sees in the lesson text and as exercise starters. */
export function pythonSamples(lesson: LessonSource): CodeSample[] {
  const fromSections = lesson.sections.flatMap((section) => section.code ?? []);
  const starters = (lesson.exercises ?? []).flatMap((exercise) => (exercise.starter ? [exercise.starter] : []));
  return [...fromSections, ...starters].filter(isPython);
}

/** Every Python file of a lesson, by name, including exercise solutions, so a file can import its neighbours. */
export function lessonFiles(lesson: LessonSource): Record<string, string> {
  const solutions = (lesson.exercises ?? []).flatMap((exercise) => exercise.solution);
  const files: Record<string, string> = {};
  for (const sample of [...pythonSamples(lesson), ...solutions.filter(isPython)]) files[sample.file as string] = sample.code;
  return files;
}

/** Top-level module names a piece of Python imports. */
export function importsOf(code: string): string[] {
  const names = new Set<string>();
  for (const match of code.matchAll(/^\s*(?:from\s+([\w.]+)\s+import|import\s+([\w., ]+))/gm)) {
    const raw = match[1] ?? match[2];
    for (const part of raw.split(',')) names.add(part.trim().split(/[.\s]/)[0]);
  }
  names.delete('');
  return [...names];
}

/** Whether a file, and the lesson files it imports, only need libraries the browser can load. */
export function canRunInBrowser(entry: string, files: Record<string, string>): boolean {
  const seen = new Set<string>();
  const visit = (name: string): boolean => {
    if (seen.has(name)) return true;
    seen.add(name);
    const code = files[name];
    if (code === undefined) return false;
    return importsOf(code).every((module) => {
      if (`${module}.py` in files) return visit(`${module}.py`);
      return !NOT_IN_BROWSER.has(module);
    });
  };
  return visit(entry);
}
