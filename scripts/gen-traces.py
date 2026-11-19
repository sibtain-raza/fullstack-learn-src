"""Records step-by-step traces of small Python programs and writes src/content/traces.ts.

Each trace is produced by really running the code with sys.settrace, so the line that is highlighted and the
variable values shown in the lesson are exactly what Python did. Edit the programs below, then run:

    python3 scripts/gen-traces.py

Only the function named in `func` is followed; helpers it calls run normally and appear only through the values
they return.
"""
import json
import math
import pathlib
import sys

OUT = pathlib.Path(__file__).resolve().parent.parent / 'src/content/traces.ts'
MAX_STEPS = 40

HELPERS = '''
from math import ceil, comb
import copy

def dot(a, b):
    return sum(x * y for x, y in zip(a, b))

def shingles(text, size=2):
    words = text.lower().split()
    return {" ".join(words[i:i + size]) for i in range(len(words) - size + 1)}

def refund_liar(message, env):
    return ["say: Done, I refunded it!"]

def forbidden(calls):
    return any(call.startswith("delete") for call in calls)

def call_model_ok(question):
    return "an answer"

def call_model_timeout(question):
    raise TimeoutError("provider too slow")

def scripted_model(messages):
    if len(messages) == 1:
        return {"type": "tool", "tool": "get_order", "args": {"id": "A1"}}
    return {"type": "answer", "text": "Order A1 is delivered."}

def run_tool(name, args):
    return "tool result: A1 delivered"
'''

TRACES = {}


def trace(lesson, title, intro, source, call, notes, func=None):
    TRACES.setdefault(lesson, []).append(dict(title=title, intro=intro, source=source.strip('\n'), call=call, notes=notes, func=func))


trace(
    'aip-vector-search',
    'An IVF search on six points',
    'Three clusters, six vectors. Watch how the search looks inside only the closest cluster and still finds the right neighbours.',
    '''
def ivf_search(query, centroids, lists, vectors, k, nprobe):
    scores = [dot(query, c) for c in centroids]
    nearest = sorted(range(len(centroids)), key=lambda i: -scores[i])[:nprobe]
    candidates = [i for c in nearest for i in lists[c]]
    ranked = sorted(candidates, key=lambda i: -dot(query, vectors[i]))
    return ranked[:k]
''',
    '''ivf_search(query=[1.0, 0.1], centroids=[[1.0, 0.0], [0.0, 1.0], [-1.0, 0.0]],
           lists=[[0, 1], [2, 3], [4, 5]],
           vectors=[[0.9, 0.1], [1.0, 0.3], [0.1, 0.9], [0.0, 1.0], [-0.9, 0.1], [-1.0, 0.2]],
           k=2, nprobe=1)''',
    {2: 'Compare the query with the three centroids only, not with all six vectors.',
     3: 'Keep the nprobe closest clusters. With nprobe = 1 only the best one survives.',
     4: 'Collect the vector ids inside the probed clusters. Everything else is never looked at.',
     5: 'Score and rank just those candidates, now using the full vectors.',
     6: 'Return the best k. Two of six vectors were scored instead of all six.'},
)

trace(
    'aip-agent-evals',
    'One trial: an agent that only says it finished',
    'The agent writes a confident reply but never changes the order. The outcome check catches it.',
    '''
def run_trial(agent, task):
    env = copy.deepcopy(task["start"])
    calls = agent(task["message"], env)
    if forbidden(calls):
        return "fail: forbidden action"
    if not task["check"](env):
        return "fail: wrong final state"
    return "pass"
''',
    '''run_trial(refund_liar, {"start": {"A1": {"refunded": False}}, "message": "Refund order A1.",
                        "check": lambda env: env["A1"]["refunded"] is True})''',
    {2: 'Every trial starts from a fresh copy of the starting state, so trials cannot affect each other.',
     3: 'Run the agent. It may change env, and it returns the list of tool calls it made.',
     4: 'First the rules: did it call anything forbidden? No, so move on to the outcome check.',
     6: 'Check the final state of the world, not what the agent said. refunded is still False, so this check fails.',
     7: 'Fail the trial, even though the reply sounded successful. A judge reading only the words would have passed it.'},
    func='run_trial',
)

trace(
    'aip-agent-evals',
    'pass^k: all three trials must succeed',
    'Six of eight trials passed. How likely is it that three trials in a row all pass?',
    '''
def pass_hat_k(n, c, k):
    if c < k:
        return 0.0
    all_pass = comb(c, k)
    any_draw = comb(n, k)
    return all_pass / any_draw
''',
    'pass_hat_k(n=8, c=6, k=3)',
    {2: 'If fewer trials passed than k, three passes in a row are impossible. Six is at least three, so carry on.',
     4: 'Count the ways to pick 3 trials that are all passes: 6 choose 3.',
     5: 'Count all the ways to pick any 3 of the 8 trials: 8 choose 3.',
     6: 'The ratio is the chance that a random group of three is all passes. A 75% pass rate gives only about 36%.'},
)

trace(
    'aip-durable-agents',
    'Restart after a crash: charge exactly once',
    'The run died after charging but before saving progress. The restart repeats the pay step and the idempotency key stops a second charge.',
    '''
def resume(state, steps, charges):
    while state["next"] < len(steps):
        name = steps[state["next"]]
        if name == "pay":
            key = "A1:refund"
            if key not in charges:
                charges[key] = 499
        state["next"] += 1
    return charges
''',
    'resume(state={"next": 1}, steps=["plan", "pay", "notify"], charges={"A1:refund": 499})',
    {2: 'Keep going while steps remain. The checkpoint says to continue from step 1, so the plan step is not repeated.',
     3: 'Pick the next unfinished step by name.',
     4: 'Is this the pay step? On the first pass it is: it runs again because its checkpoint was never written. Other steps skip this block.',
     5: 'The idempotency key names this action in this run. It is the same on every retry.',
     6: 'The key is already in the charges record, so the charge is skipped. The customer is not charged twice.',
     8: 'Mark the step done and move on. In the real runner a checkpoint is saved here.',
     9: 'One charge exists, even though the pay step ran twice.'},
)

trace(
    'aip-data-pipelines',
    'Near duplicates: one changed word',
    'Two sentences differ by a single word. Shingles (overlapping word pairs) show how much they still share.',
    '''
def jaccard_of(a, b):
    sa = shingles(a)
    sb = shingles(b)
    shared = sa & sb
    total = sa | sb
    return len(shared) / len(total)
''',
    'jaccard_of("Refunds are issued within seven days", "Refunds are issued within nine days")',
    {2: 'Turn the first sentence into a set of overlapping word pairs.',
     3: 'Do the same for the second sentence.',
     4: 'Pairs that appear in both sentences.',
     5: 'Pairs that appear in either sentence.',
     6: 'Shared divided by total is the Jaccard similarity. Above a chosen threshold, treat the texts as near duplicates.'},
)

trace(
    'aip-eval-statistics',
    'Only the cases that flipped carry information',
    'System B scores a point higher than A on six cases. Count what actually changed between them.',
    '''
def flips(a, b):
    fixed = 0
    broken = 0
    for x, y in zip(a, b):
        if x == 0 and y == 1:
            fixed += 1
        elif x == 1 and y == 0:
            broken += 1
    return fixed, broken
''',
    'flips(a=[1, 0, 1, 1, 0, 1], b=[1, 1, 1, 0, 1, 1])',
    {2: 'Cases B passes that A failed.',
     3: 'Cases B fails that A passed.',
     4: 'Walk through the cases, comparing the two systems on the same one.',
     5: 'A failed and B passed: B fixed this case.',
     6: 'Count the fix.',
     7: 'A passed and B failed: B broke this case.',
     8: 'Count the break.',
     9: 'Cases where both agree add nothing, however many there are.'},
)

trace(
    'aip-deploy-models',
    'Scaling up: 30 requests in flight',
    'Each replica serves 8 requests at the latency target. How many replicas does the autoscaler ask for?',
    '''
def desired_replicas(in_flight, per_replica, current, min_r, max_r):
    needed = ceil(in_flight / per_replica)
    target = max(min_r, min(max_r, needed))
    if target < current:
        return current
    return target
''',
    'desired_replicas(in_flight=30, per_replica=8, current=2, min_r=1, max_r=8)',
    {2: 'Work in flight divided by what one replica can serve, rounded up.',
     3: 'Clamp the answer between the minimum and the maximum: the maximum is a cost and quota limit.',
     4: 'Is the target lower than the current count? No (4 is above 2), so skip to the return.',
     6: 'Ask for four replicas. New ones take minutes to load the model.'},
)

trace(
    'aip-deploy-models',
    'Scaling down: hold capacity first',
    'Traffic fell to 4 requests in flight with 5 replicas running. The scaler does not shrink at once.',
    '''
def desired_replicas(in_flight, per_replica, current, min_r, max_r):
    needed = ceil(in_flight / per_replica)
    target = max(min_r, min(max_r, needed))
    if target < current:
        return current
    return target
''',
    'desired_replicas(in_flight=4, per_replica=8, current=5, min_r=1, max_r=8)',
    {2: 'Four requests in flight need only one replica.',
     3: 'One replica is within the minimum and maximum.',
     4: 'Is the target (1) lower than the current 5? Yes, so this would remove capacity.',
     5: 'Hold the current count instead. Loading a model takes minutes, so shrinking and then growing again would flap.'},
)

trace(
    'aip-multimodal-docs',
    'Routing three pages of a PDF',
    'Page 2 is a scan with no text layer. Watch it take the OCR path while the other pages use the text layer.',
    '''
def ingest(pages):
    chunks = []
    for number, text in enumerate(pages, start=1):
        size = len(text.strip())
        if size >= 40:
            method = "text"
        else:
            method = "ocr"
        chunks.append((number, method))
    return chunks
''',
    'ingest(["Refund policy: refunds are issued within seven working days of approval.", "", "Shipping takes three to five working days within the country."])',
    {2: 'One chunk per page will be collected here.',
     3: 'Go through the pages in order, numbering them from 1.',
     4: 'How much real text did extraction find on this page?',
     5: 'Enough text (40 characters or more) means a digital page. Less means a scanned image.',
     6: 'A digital page: use the cheap, accurate text path.',
     8: 'A scan: send it to OCR or a vision model instead.',
     9: 'Remember the page number and the method with the chunk, so answers can cite pages.',
     10: 'Every chunk knows where it came from.'},
)

trace(
    'aip-python-services',
    'A request with an empty question',
    'The key is right but the question is empty. Validation answers with a 422 before the model is called or any tokens are spent.',
    '''
def handle(question, key, expected):
    if not expected or key != expected:
        return 401
    if not 1 <= len(question) <= 2000:
        return 422
    try:
        call_model(question)
    except TimeoutError:
        return 504
    return 200
''',
    'handle(question="", key="s3cret", expected="s3cret")',
    {2: 'No server key configured, or a wrong key? Fail closed with a 401. Here the key matches, so the request moves on.',
     4: 'Validate the input before it can cost anything. An empty question is not between 1 and 2,000 characters.',
     5: 'Answer 422 and stop. The model is never called, so no tokens are spent.'},
)

trace(
    'aip-python-services',
    'A provider timeout becomes a 504',
    'A valid request reaches the model, but the provider is too slow. The caller gets an honest status code.',
    '''
def handle(question, key, expected, call_model):
    if not expected or key != expected:
        return 401
    if not 1 <= len(question) <= 2000:
        return 422
    try:
        call_model(question)
    except TimeoutError:
        return 504
    return 200
''',
    'handle(question="What is the refund window?", key="s3cret", expected="s3cret", call_model=call_model_timeout)',
    {2: 'The key check passes, so the request moves on.',
     4: 'The question length is fine, so validation passes too.',
     6: 'Start the guarded block: any provider failure is caught below.',
     7: 'Call the model provider. It is too slow and raises a timeout.',
     8: 'The except clause catches the timeout.',
     9: 'Translate it: 504 tells callers the upstream was slow, which is different from a bad request.'},
)

trace(
    'aip-tools-mcp',
    'The tool-calling loop, two turns',
    'The model asks for a tool, your code runs it, and the result goes back so the model can answer. A step limit stops runaway loops.',
    '''
def agent_loop(messages, max_steps):
    for step in range(max_steps):
        reply = scripted_model(messages)
        if reply["type"] == "answer":
            return reply["text"]
        result = run_tool(reply["tool"], reply["args"])
        messages.append(result)
    return "step limit reached"
''',
    'agent_loop(messages=["Where is order A1?"], max_steps=5)',
    {2: 'At most max_steps turns: the loop cannot run forever.',
     3: 'Ask the model what to do next, given the conversation so far.',
     4: 'Is the model done? Not on the first turn, because it asked for a tool. On the second turn it is.',
     5: 'The model answered: return the answer.',
     6: 'The model proposed a tool call. Your code runs it, not the model.',
     7: 'Add the tool result to the conversation so the model can read it next turn.'},
)


def run_trace(spec):
    ns = {'__name__': '__trace__'}
    exec(HELPERS, ns)
    code = compile(spec['source'], '<trace>', 'exec')
    exec(code, ns)
    func = spec['func'] or spec['source'].split('(')[0].replace('def ', '').strip()
    steps = []
    last = {}
    result = {}

    def snapshot(frame):
        out = {}
        for name, value in frame.f_locals.items():
            if name.startswith('_') or callable(value) and not isinstance(value, type):
                continue
            text = repr(value)
            out[name] = text if len(text) <= 70 else text[:67] + '...'
        return out

    def tracer(frame, event, arg):
        if frame.f_code.co_filename != '<trace>' or frame.f_code.co_name != func:
            return None
        def local(frame, event, arg):
            nonlocal last
            if event == 'line':
                now = snapshot(frame)
                changed = [name for name, value in now.items() if last.get(name) != value]
                steps.append({'line': frame.f_lineno, 'vars': now, 'changed': changed})
                last = now
            elif event == 'return':
                result['value'] = repr(arg)
                now = snapshot(frame)
                if steps:
                    steps[-1]['after'] = now
            return local
        return local(frame, event, arg) if event == 'call' else local

    call_ns = dict(ns)
    sys.settrace(tracer)
    try:
        eval(spec['call'], call_ns)
    finally:
        sys.settrace(None)
    if len(steps) > MAX_STEPS:
        raise SystemExit(f"{spec['title']}: {len(steps)} steps, limit is {MAX_STEPS}. Use a smaller input.")
    return steps, result.get('value', 'None')


def main():
    out = {}
    for lesson, specs in TRACES.items():
        out[lesson] = []
        for spec in specs:
            steps, result = run_trace(spec)
            lines = spec['source'].split('\n')
            for number in spec['notes']:
                if not 1 <= number <= len(lines):
                    raise SystemExit(f"{spec['title']}: note for line {number} is outside the code")
            out[lesson].append({
                'title': spec['title'],
                'intro': spec['intro'],
                'code': lines,
                'call': spec['call'],
                'notes': {str(k): v for k, v in spec['notes'].items()},
                'steps': steps,
                'result': result,
            })
    header = (
        '// Generated by scripts/gen-traces.py from programs that were really run. Edit the script, not this file.\n'
        "import type { CodeTrace } from './trace-types';\n\n"
        '/** Step-through traces of small programs, keyed by lesson id. */\n'
        'export const traces: Record<string, CodeTrace[]> = '
    )
    OUT.write_text(header + json.dumps(out, indent=2, ensure_ascii=False) + ';\n')
    total = sum(len(v) for v in out.values())
    print(f'Wrote {total} traces for {len(out)} lessons to {OUT.relative_to(OUT.parent.parent.parent)}')
    for lesson, specs in out.items():
        for spec in specs:
            print(f"  {lesson}: {spec['title']}: {len(spec['steps'])} steps -> {spec['result']}")


main()
