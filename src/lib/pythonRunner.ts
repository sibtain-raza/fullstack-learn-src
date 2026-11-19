import { isTestFile } from './pythonFiles';

/** Python in the browser (Pyodide, WebAssembly). It is downloaded from jsDelivr the first time someone presses Run. */
const VERSION = '0.26.4';
const BASE = `https://cdn.jsdelivr.net/pyodide/v${VERSION}/full/`;

interface Pyodide {
  FS: { mkdirTree: (path: string) => void; writeFile: (path: string, data: string) => void };
  loadPackagesFromImports: (code: string) => Promise<void>;
  loadPackage: (names: string | string[]) => Promise<void>;
  setStdout: (options: { raw: (byte: number) => void }) => void;
  setStderr: (options: { raw: (byte: number) => void }) => void;
  runPythonAsync: (code: string) => Promise<unknown>;
  globals: { set: (name: string, value: unknown) => void };
}

declare global {
  interface Window {
    loadPyodide?: (options: { indexURL: string }) => Promise<Pyodide>;
  }
}

let loading: Promise<Pyodide> | undefined;

function load(): Promise<Pyodide> {
  loading ??= new Promise<Pyodide>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `${BASE}pyodide.js`;
    script.onload = () => window.loadPyodide!({ indexURL: BASE }).then(resolve, reject);
    script.onerror = () => reject(new Error('Could not download Python. Check your connection and try again.'));
    document.head.appendChild(script);
  });
  loading.catch(() => {
    loading = undefined;
  });
  return loading;
}

export interface RunResult {
  ok: boolean;
  output: string;
}

const RUNNER = `
import os, sys, runpy, traceback

def run(entry, as_tests):
    os.chdir('/lesson')
    if '/lesson' not in sys.path:
        sys.path.insert(0, '/lesson')
    for name in [n for n, m in list(sys.modules.items()) if str(getattr(m, '__file__', '') or '').startswith('/lesson')]:
        del sys.modules[name]
    try:
        if as_tests:
            import pytest
            return pytest.main(['-q', '-p', 'no:cacheprovider', entry]) == 0
        runpy.run_path(entry, run_name='__main__')
        return True
    except SystemExit as exit_:
        return exit_.code in (None, 0)
    except BaseException:
        traceback.print_exc()
        return False

# The page already runs an event loop, so asyncio.run() fails with "cannot be called from a running event loop".
# For scripts that call it at the top level, rewrite those calls into top-level awaits and run the script on the page's loop.
import ast, inspect

class _Awaitify(ast.NodeTransformer):
    def visit_FunctionDef(self, node):
        return node
    visit_AsyncFunctionDef = visit_FunctionDef
    visit_ClassDef = visit_FunctionDef
    visit_Lambda = visit_FunctionDef
    def visit_Call(self, node):
        self.generic_visit(node)
        f = node.func
        if isinstance(f, ast.Attribute) and f.attr == 'run' and isinstance(f.value, ast.Name) and f.value.id == 'asyncio' and len(node.args) == 1:
            return ast.copy_location(ast.Await(value=node.args[0]), node)
        return node

async def run_async(entry, as_tests):
    os.chdir('/lesson')
    with open(entry) as handle:
        source = handle.read()
    if as_tests or 'asyncio.run(' not in source:
        return run(entry, as_tests)
    if '/lesson' not in sys.path:
        sys.path.insert(0, '/lesson')
    try:
        tree = _Awaitify().visit(ast.parse(source, entry))
        code = compile(ast.fix_missing_locations(tree), entry, 'exec', flags=ast.PyCF_ALLOW_TOP_LEVEL_AWAIT)
        result = eval(code, {'__name__': '__main__', '__file__': entry})
        if inspect.isawaitable(result):
            await result
        return True
    except SystemExit as exit_:
        return exit_.code in (None, 0)
    except BaseException:
        traceback.print_exc()
        return False
`;

// One run at a time: the interpreter and its file system are shared.
let queue: Promise<unknown> = Promise.resolve();

export function runPython(entry: string, files: Record<string, string>, onStatus: (text: string) => void): Promise<RunResult> {
  const job = queue.then(async (): Promise<RunResult> => {
    onStatus('Loading Python (about 10 MB the first time)…');
    const py = await load();
    // Raw bytes keep partial lines together, so pytest's progress dots stay on one line like in a terminal.
    const out: number[] = [];
    py.setStdout({ raw: (byte) => out.push(byte) });
    py.setStderr({ raw: (byte) => out.push(byte) });
    py.FS.mkdirTree('/lesson');
    for (const [name, code] of Object.entries(files)) {
      const folder = name.includes('/') ? name.slice(0, name.lastIndexOf('/')) : '';
      if (folder) py.FS.mkdirTree(`/lesson/${folder}`);
      py.FS.writeFile(`/lesson/${name}`, code);
    }
    const tests = isTestFile(entry);
    onStatus('Loading libraries…');
    await py.loadPackagesFromImports(Object.values(files).join('\n'));
    if (tests) await py.loadPackage('pytest');
    onStatus(tests ? 'Running tests…' : 'Running…');
    await py.runPythonAsync(RUNNER);
    py.globals.set('entry_name', entry);
    py.globals.set('entry_is_test', tests);
    const ok = Boolean(await py.runPythonAsync('await run_async(entry_name, entry_is_test)'));
    return { ok, output: new TextDecoder().decode(new Uint8Array(out)).trim() };
  });
  queue = job.catch(() => undefined);
  return job;
}
