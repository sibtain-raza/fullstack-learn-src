import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const pythonForEngineers: LessonSource = {
  id: 'aip-python-for-engineers',
  title: 'Python for engineers who already code: the parts that matter for AI work',
  level: 'Beginner',
  summary:
    'A fast, honest tour of Python for someone fluent in another language: dynamic typing and type hints, the data structures you will use daily, comprehensions and generators, dataclasses, context managers, async for concurrent API calls, reproducible environments, and the traps (mutable defaults, aliasing, late binding) that bite experienced engineers.',
  objectives: [
    'Write idiomatic Python using comprehensions, generators, dataclasses and context managers',
    'Use type hints and a type checker to keep a dynamic language honest',
    'Run many API calls concurrently with asyncio, bounded by a semaphore',
    'Create a reproducible project environment and avoid the classic mutable-default and aliasing bugs',
  ],
  sections: [
    {
      heading: 'What carries over, and what is different',
      paragraphs: [
        'If you can write Java or TypeScript, you can write Python in an afternoon, and the difference between code that works and code other Python engineers want to read is a short list of habits. Python is **dynamically typed**: names are bound to objects, and a name has no type. Types are checked when an operation runs, not when you write it, so a typo in a rarely executed branch survives until production. Modern Python narrows the gap with **type hints** (`def f(x: int) -> str`), which the interpreter ignores but tools such as **mypy** and **pyright** check before you run anything. The practical rule for AI work, where scripts grow into services, is to annotate function signatures and run a checker in CI, and to skip annotating every local variable.',
        'Everything is an object, indentation is syntax, and there are no braces or semicolons. Truthiness is broad: empty lists, empty strings, `0`, `None` and empty dicts are all falsy, which is convenient and sometimes surprising (`if not x` cannot tell `0` from `None`, so use `is None` when the difference matters). Equality `==` compares values, `is` compares identity, and the two disagree more often than people expect. Strings are immutable Unicode sequences, f-strings (`f"{name}: {score:.2f}"`) are the standard way to format, and `pathlib.Path` is the standard way to handle file paths.',
        'The **global interpreter lock** (GIL) in the standard CPython interpreter means that threads do not run Python bytecode in parallel. For AI work this matters less than it sounds: numerical libraries release the lock inside their C code, waiting on network calls is I/O (where threads and `asyncio` help), and CPU-bound pure Python is usually replaced by vectorised NumPy. When you genuinely need parallel CPU work, use `multiprocessing` or a process pool. Free-threaded builds of Python exist in recent versions, but they are not the default you will meet in most environments, so check what your version supports before relying on them.',
      ],
    },
    {
      heading: 'Data structures, comprehensions and generators',
      paragraphs: [
        'Four built-in containers cover most needs. A **list** is a growable array, a **tuple** an immutable sequence (hashable if its elements are, so it can be a dict key), a **dict** an insertion-ordered hash map, and a **set** an unordered collection of unique hashable items with fast membership tests. Choosing the right one is a performance decision: `x in some_list` scans the list, while `x in some_set` is a hash lookup, and turning a large list into a set before many membership tests is a standard fix for slow loops. `collections` adds `Counter` (counting), `defaultdict` (a dict that creates missing values) and `deque` (a queue with fast operations at both ends).',
        '**Comprehensions** build a list, dict or set from an iterable in one expression: `[len(w) for w in words if w]`, `{w: len(w) for w in words}`, `{w.lower() for w in words}`. They are faster and clearer than a loop that appends, as long as they stay short. A **generator expression** (`(len(w) for w in words)`) or a function with `yield` produces values **lazily**, one at a time, which is how you process a dataset larger than memory: reading a 50 GB file line by line and yielding cleaned records uses constant memory, while building a list of the same records would not fit. Generators are one-shot (iterating a second time yields nothing), a common source of confusing bugs when the same generator is reused.',
        'Three traps deserve a name because they appear in code review constantly. **Mutable default arguments**: `def add(item, bucket=[])` creates the list once, when the function is defined, so every call that omits `bucket` shares and mutates the same list. Use `None` as the default and create a new list inside the function. **Aliasing**: `b = a` does not copy a list, it makes a second name for the same object, so mutating through one name changes the other; use `a.copy()`, `list(a)`, or `copy.deepcopy(a)` for nested structures. **Late binding in closures**: `[lambda: i for i in range(3)]` creates three functions that all see the final value of `i`, because the variable is looked up when the function runs, not when it is created; bind the value with a default argument (`lambda i=i: i`).',
      ],
      code: [
        {
          lang: 'python',
          file: 'basics.py',
          code: `from collections import Counter, defaultdict
from dataclasses import dataclass, field
from typing import Iterator


# --- comprehensions and lazy generators -----------------------------------
words = ["Model", "model", "Tensor", "", "tensor", "Gradient"]
lengths = {w.lower(): len(w) for w in words if w}            # dict comprehension, skips the empty string
unique = {w.lower() for w in words if w}                     # set comprehension
counts = Counter(w.lower() for w in words if w)              # generator expression feeding a Counter

def clean_lines(path: str) -> Iterator[str]:
    """Yield one cleaned line at a time: constant memory however large the file is."""
    with open(path, encoding="utf-8") as f:                  # context manager closes the file even on an error
        for line in f:
            line = line.strip()
            if line:
                yield line.lower()


# --- dataclasses: the default way to write a plain data holder ------------
@dataclass(frozen=True)                                      # immutable and hashable, with __init__, __repr__, __eq__ for free
class Example:
    text: str
    label: int
    tags: tuple[str, ...] = ()

@dataclass
class Dataset:
    name: str
    items: list[Example] = field(default_factory=list)       # NEVER "items: list = []": that is the mutable-default trap

    def add(self, ex: Example) -> None:
        self.items.append(ex)


# --- the three classic traps, fixed ---------------------------------------
def append_to(item: int, bucket: list[int] | None = None) -> list[int]:
    if bucket is None:                                       # a fresh list per call, not one shared forever
        bucket = []
    bucket.append(item)
    return bucket

a = [[1, 2], [3, 4]]
shallow = list(a)                                            # new outer list, SAME inner lists
deep = [row.copy() for row in a]                             # truly independent
shallow[0].append(99)                                        # a[0] changes too; deep[0] does not

fns = [lambda i=i: i for i in range(3)]                      # default argument captures the value now
assert [f() for f in fns] == [0, 1, 2]`,
        },
      ],
    },
    {
      heading: 'Async for concurrent API calls, and a reproducible environment',
      paragraphs: [
        'LLM applications spend most of their time waiting for HTTP responses, so concurrency of I/O is the performance lever. **`asyncio`** runs many coroutines on one thread, switching whenever one awaits. `await asyncio.gather(*tasks)` runs a batch of calls concurrently and returns their results in order. Left unbounded, a thousand concurrent requests will trip the provider\'s rate limits, so bound them with an **`asyncio.Semaphore`**, and give every call a **timeout** (`asyncio.timeout` in recent Python, or `asyncio.wait_for`). An async function that calls a blocking library (a synchronous HTTP client, a slow file read) blocks the whole event loop, which is the most common async bug: use an async client, or run the blocking call in a thread with `asyncio.to_thread`.',
        'Reproducibility is the other habit that separates experiments from engineering. Create an isolated environment per project (`python -m venv .venv`, or a tool such as **uv**, which also resolves and locks dependencies quickly), declare dependencies in `pyproject.toml`, and **pin** exact versions in a lock file or `requirements.txt`, because a model result that changes when a library updates is a bug you cannot find. Keep notebooks for exploration and move working logic into importable modules with tests, since a 400-cell notebook cannot be code-reviewed, diffed or run in CI. Set random seeds (`random`, NumPy and later PyTorch each have their own) and record them with the results.',
        'Two more tools complete the baseline. **pytest** is the standard test runner, with plain `assert` statements and fixtures, and testing small pure functions (a tokenizer, a metric, a chunking function) pays off enormously in AI code, where the model itself is hard to test. **Ruff** (lint and format) and a type checker in CI catch most mistakes before review. The same discipline applies to data: put a schema on external inputs with **pydantic**, which validates and converts at the boundary and is also how most LLM libraries describe structured output, as the applications track shows.',
      ],
      code: [
        {
          lang: 'python',
          file: 'concurrent_calls.py',
          code: `import asyncio
import random


async def call_model(prompt: str) -> str:
    """Stand-in for an HTTP call to a model API."""
    await asyncio.sleep(random.uniform(0.1, 0.3))            # pretend network latency; await lets other calls run
    return f"answer to: {prompt}"


async def bounded(sem: asyncio.Semaphore, prompt: str) -> str:
    async with sem:                                          # at most N calls in flight at once
        return await asyncio.wait_for(call_model(prompt), timeout=5)   # every external call gets a timeout


async def run_all(prompts: list[str], limit: int = 8) -> list[str]:
    sem = asyncio.Semaphore(limit)
    return await asyncio.gather(*(bounded(sem, p) for p in prompts))   # results come back in input order


if __name__ == "__main__":
    prompts = [f"question {i}" for i in range(100)]
    results = asyncio.run(run_all(prompts))                  # about 100 * 0.2 / 8 seconds, not 100 * 0.2
    print(len(results), results[0])`,
        },
        {
          lang: 'bash',
          file: 'setup.sh',
          code: `# one isolated environment per project
python -m venv .venv && source .venv/bin/activate
python -m pip install numpy pandas pytest ruff mypy
python -m pip freeze > requirements.txt        # pin what actually ran (or use uv and a lock file)

ruff check . && mypy src/ && pytest -q          # lint, types and tests: the same three commands in CI`,
        },
      ],
      walkthrough: {
        title: 'Why 100 concurrent calls take 3 seconds, not 20',
        steps: [
          'Each fake call sleeps about 0.2 seconds, so running 100 of them one after another with ordinary blocking code would take about 20 seconds.',
          '`run_all` creates a semaphore with 8 permits and builds 100 coroutines. `asyncio.gather` schedules them all on the event loop, which runs on one thread.',
          'Each coroutine enters `async with sem`. The first 8 acquire a permit and start; the other 92 suspend at the `async with` line without using a thread or any CPU.',
          'A started coroutine reaches `await asyncio.sleep(...)` and suspends. The event loop is now free to run other coroutines, and it resumes each one when its sleep ends.',
          'When a coroutine finishes it releases its permit, and one of the waiting coroutines proceeds. At any instant about 8 calls are in flight, so the total time is about `100 * 0.2 / 8`, roughly 2.5 seconds.',
          '`gather` collects the 100 return values in the order the coroutines were passed, regardless of which finished first. If one call exceeds the 5-second timeout, `wait_for` raises `TimeoutError` there, which you should handle per call in real code, so one slow request does not discard the whole batch.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'One blocking call freezes every coroutine',
        body: 'Calling `requests.get` or `time.sleep` inside an async function stops the entire event loop. Use an async client, `await asyncio.sleep`, or wrap the blocking call in `asyncio.to_thread`.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The official [Python tutorial](https://docs.python.org/3/tutorial/) and the [`asyncio` documentation](https://docs.python.org/3/library/asyncio.html) are the authoritative references, and the [typing documentation](https://docs.python.org/3/library/typing.html) covers type hints. The [`pytest` documentation](https://docs.pytest.org/) and the [`uv` documentation](https://docs.astral.sh/uv/) cover testing and environments. The research behind this path found no verified source for Python-language learning, so these links are the standard documentation, cited from memory and **unverified** against the live pages. Karpathy-style from-scratch projects in the next tracks are the best practice for the language itself.',
      ],
    },
  ],
  takeaways: [
    'Python is dynamically typed: annotate function signatures and run a type checker in CI to catch what the interpreter will not.',
    'Use comprehensions for short transformations and generators to process data larger than memory, remembering that generators are one-shot.',
    'Avoid the three classic traps: mutable default arguments, aliasing instead of copying, and late binding in closures.',
    'Run many network calls concurrently with asyncio, bounded by a semaphore, with a timeout on every call, and never block the event loop.',
    'Use an isolated environment with pinned dependencies, keep logic in tested modules, and set and record random seeds.',
    'Use dataclasses for plain data, pydantic at input boundaries, and pytest for the small pure functions around the model.',
  ],
  recall: [
    {
      prompt: 'Why is `def add(item, bucket=[])` a bug?',
      answer: 'The default list is created once when the function is defined, so every call that omits it shares and mutates the same list. Use `None` and create a new list inside the function.',
    },
    {
      prompt: 'What is the difference between `shallow = list(a)` and a deep copy for a list of lists?',
      answer: 'A shallow copy makes a new outer list that still shares the same inner lists, so changing an inner list changes both. A deep copy duplicates the nested structure too.',
    },
    {
      prompt: 'How do you run 1,000 API calls concurrently without exceeding a rate limit?',
      answer: 'Use asyncio with an asyncio.Semaphore to bound how many are in flight, gather the coroutines, and put a timeout on each call.',
    },
    {
      prompt: 'Why can a blocking call inside an async function be so harmful?',
      answer: 'It stops the single event-loop thread, so every other coroutine is frozen until it returns. Use an async client or asyncio.to_thread.',
    },
    {
      prompt: 'Why pin dependency versions and set random seeds?',
      answer: 'So that results are reproducible: a library update or a different random draw can change a metric, and you cannot debug a change you cannot reproduce.',
    },
  ],
  exercises: [
    {
      title: 'Fix the five bugs and bound the calls',
      prompt:
        'The starter has five bugs: a mutable default argument, an aliasing bug, a late-binding closure, a generator reused twice, and a blocking `time.sleep` inside an async function. Fix each, then rewrite the final function so that it makes 50 simulated calls with at most 5 in flight and a 2-second timeout per call, returning results in input order. Write a pytest test for each fix.',
      starter: {
        lang: 'python',
        file: 'bugs.py',
        code: `import asyncio, time

def collect(x, acc=[]):
    acc.append(x)
    return acc

def scaled(rows):
    out = rows                      # meant to be a copy
    for r in out:
        r.append(r[0] * 2)
    return out

handlers = [lambda: n * 10 for n in range(3)]     # expected 0, 10, 20

evens = (n for n in range(10) if n % 2 == 0)
total = sum(evens)
count = len(list(evens))            # expected 5

async def fetch(i):
    time.sleep(0.2)                 # pretend network call
    return i`,
      },
      hints: [
        'The default list must be created inside the function, using None as the sentinel.',
        'A copy of a list of lists needs the inner lists copied as well.',
        'Bind the loop variable as a default argument, or use functools.partial.',
        'A generator is consumed by the first pass: build a list once if you need two passes.',
        'await asyncio.sleep instead of time.sleep, then use a semaphore and wait_for.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'bugs_fixed.py',
          code: `import asyncio

def collect(x, acc=None):
    if acc is None:
        acc = []
    acc.append(x)
    return acc

def scaled(rows):
    out = [list(r) for r in rows]          # new outer list AND new inner lists
    for r in out:
        r.append(r[0] * 2)
    return out

handlers = [lambda n=n: n * 10 for n in range(3)]
assert [h() for h in handlers] == [0, 10, 20]

evens = [n for n in range(10) if n % 2 == 0]   # a list can be iterated twice
total = sum(evens)
count = len(evens)

async def fetch(i):
    await asyncio.sleep(0.2)                   # does not block the event loop
    return i

async def fetch_all(n: int = 50, limit: int = 5):
    sem = asyncio.Semaphore(limit)
    async def one(i):
        async with sem:
            return await asyncio.wait_for(fetch(i), timeout=2)
    return await asyncio.gather(*(one(i) for i in range(n)))

# tests (pytest): each bug gets one
def test_collect_does_not_share():
    assert collect(1) == [1] and collect(2) == [2]

def test_scaled_does_not_mutate_input():
    rows = [[1], [2]]
    scaled(rows)
    assert rows == [[1], [2]]

def test_fetch_all_order_and_speed():
    import time
    t = time.time()
    assert asyncio.run(fetch_all()) == list(range(50))
    assert time.time() - t < 4                  # about 50 * 0.2 / 5 = 2 seconds`,
        },
      ],
      explanation:
        'Each fix removes shared hidden state: a fresh default, a real copy, a captured value, a reusable list, and a non-blocking sleep. The final function bounds concurrency with a semaphore, puts a timeout on each call, and gather returns results in input order, so 50 calls of 0.2 seconds finish in about 2 seconds.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A small Python project with a pinned environment, a typed module, pytest tests that pass, and an async script that makes 100 simulated calls concurrently within a bound.',
    minutes: 45,
    steps: [
      'Create a project folder with a virtual environment (or uv), install pytest, ruff and mypy, and freeze the versions into `requirements.txt`.',
      'Write the five bug examples from the exercise in `bugs.py`, run them to see each failure, then fix them and add one pytest test per fix.',
      'Add type hints to every function signature and run `mypy` until it is clean. Introduce a deliberate type error and confirm the checker catches it.',
      'Write the concurrent-call script from the lesson. Time it with 8 permits and with 1 permit, and write down the speed-up you measured.',
      'Replace `asyncio.sleep` with a blocking `time.sleep` in the call function and re-time it. Explain the result in a comment, then restore the fix.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What does this print?',
      [
        '[1, 2]',
        '[2]',
        '[1]',
        '[]',
      ],
      0,
      'The default list is created once, so the first call appends 1 to it and the second call appends 2 to the same list, which now holds [1, 2].',
      `def add(x, bucket=[]):\n    bucket.append(x)\n    return bucket\n\nadd(1)\nprint(add(2))`,
    ),
    q(
      'Spot the bug',
      'The second line prints 0 instead of 5. What is wrong?',
      [
        'A generator is exhausted by the first pass, so the second has nothing left',
        'The sum function modifies the generator so that it becomes empty',
        'The len function cannot be applied to a list built from a range',
        'The condition n % 2 == 0 makes the generator skip every other value twice',
      ],
      0,
      'Generators are one-shot. `sum` consumes all values, so `list(evens)` is empty. Build a list if you need two passes.',
      `evens = (n for n in range(10) if n % 2 == 0)\nprint(sum(evens))\nprint(len(list(evens)))`,
    ),
    q(
      undefined,
      'You need many fast membership tests over a large collection of strings. Which structure is best?',
      [
        'A set, which gives a hash lookup for each test',
        'A list, which is scanned from the start for each test',
        'A tuple, which is faster than a list for every operation',
        'A string, joined with commas and searched for each test',
      ],
      0,
      'Membership in a set is a hash lookup, while `in` on a list scans every element, so converting a large list to a set before many tests is a standard speed-up.',
    ),
    q(
      'Which is better',
      'You must call a model API 1,000 times and the provider enforces a rate limit. Which approach is best?',
      [
        'asyncio with a semaphore bounding concurrency, and a timeout on each call',
        'One thread per call, started all at once with no upper limit set',
        'A for loop that calls the API one request at a time and waits',
        'asyncio.gather over all 1,000 calls with no limit and no timeouts',
      ],
      0,
      'A semaphore keeps the in-flight count under the limit and still overlaps the waiting, and a timeout prevents one slow call from hanging the batch. An unbounded gather would trip the rate limit.',
    ),
    q(
      undefined,
      'Which statement about type hints in Python is true?',
      [
        'The interpreter ignores them; a tool such as mypy or pyright checks them',
        'The interpreter raises an error at runtime if an argument has the wrong type',
        'They make the code run faster because the types are known in advance',
        'They are required for a function to be accepted by the interpreter',
      ],
      0,
      'Hints are metadata. Python does not enforce them at runtime, which is why a type checker in CI is how you get the benefit.',
    ),
    q(
      'Fill the blank',
      'Which change makes each lambda return its own value 0, 1 and 2 instead of 2 for all three?',
      [
        'Bind the value with a default argument: lambda i=i: i',
        'Wrap the list comprehension in an additional pair of parentheses',
        'Replace range(3) with a list containing the numbers 0, 1 and 2',
        'Call each lambda twice so that the variable is looked up again',
      ],
      0,
      'Closures look up the variable when called, after the loop has finished. A default argument captures the current value when the lambda is created.',
      `fns = [lambda: i for i in range(3)]\nprint([f() for f in fns])   # prints [2, 2, 2]`,
    ),
  ],
};
