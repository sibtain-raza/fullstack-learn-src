import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const durableAgents: LessonSource = {
  id: 'aip-durable-agents',
  title: 'Long-running agents: durable state, human approval and when a framework helps',
  level: 'Advanced',
  summary:
    'What changes when an agent runs for minutes or days instead of seconds: explicit state saved after every step, side effects protected by idempotency keys, human approval bound to the exact action, budgets that stop crash loops, and a plain decision rule for graph frameworks and workflow engines. The runner is built from scratch in under sixty lines and tested through a crash.',
  objectives: [
    'Explain why long-running agents need explicit, checkpointed state instead of a conversation held in memory',
    'Make side effects safe to repeat with idempotency keys, and survive a crash between an action and its checkpoint',
    'Pause for human approval that is bound to the exact action, and resume later',
    'Decide when a graph framework or workflow engine earns its complexity, and when plain code is better',
  ],
  sections: [
    {
      heading: 'Why a long-running agent needs its state written down',
      paragraphs: [
        'The agent loops you have written so far keep their state in memory: the message list lives inside a running function. That is fine for a request that takes five seconds, and it fails in four ordinary ways once an agent does real work. The process can **crash or be redeployed** halfway through a twenty-step task. A step can **wait for a person** (an approval, an answer to a clarifying question) for hours, longer than any request timeout. A provider can **rate-limit or time out**, so the run must pause and retry later. And you may want to **inspect, replay or branch** a run that went wrong. Each of these needs the same thing: the run\'s state must live somewhere durable and explicit, not only inside a function call.',
        'The pattern is the one used for any reliable workflow. Model the run as a **list of steps** and a **state object** (what has been done, the data gathered, anything pending). After every completed step, **save a checkpoint** (write to a temporary file or row, then atomically swap it in, so a crash never leaves half a checkpoint). On start, **load the checkpoint and continue from the next step**. The state is plain data you can print, diff, test and ship to a database. This is also the honest definition of what agent frameworks sell you: persistence, resumption and the ability to pause. You can build the core in under sixty lines, and doing it once is the best way to judge whether a framework\'s version is worth its weight.',
        'There is one subtle trap, and it is the reason this lesson uses a crash in its test. If a step performs a side effect (charge a card, send an email, call a ticketing API) and the process dies **after the effect but before the checkpoint**, the restart will run the step again and repeat the effect. Checkpointing alone gives you at-least-once execution. The fix is an **idempotency key**: a stable identifier for "this action in this run" that you send with the side effect, so the other system recognises the repeat and ignores it. Many payment and ticketing APIs accept such a key, and for systems that do not, you record the key in your own store and check it before acting.',
      ],
      code: [
        {
          lang: 'python',
          file: 'durable.py',
          code: `import hashlib
import json
import os
from pathlib import Path
from typing import Callable


class NeedsApproval(Exception):
    """Raised to pause the run. The pending action is already saved, so nothing is lost while a person decides."""


def digest(action: dict) -> str:
    return hashlib.sha256(json.dumps(action, sort_keys=True).encode()).hexdigest()[:16]


def load(path: Path) -> dict:
    if path.exists():
        return json.loads(path.read_text())
    return {"next_step": 0, "data": {}, "pending": None, "approved": []}


def save(path: Path, state: dict) -> None:
    temp = path.with_suffix(".tmp")
    temp.write_text(json.dumps(state))
    os.replace(temp, path)                       # atomic: a crash never leaves half a checkpoint


def require_approval(state: dict, action: dict) -> None:
    key = digest(action)
    if key in state["approved"]:                 # approval is bound to this exact action, not to "the next step"
        return
    state["pending"] = {"action": action, "key": key}
    raise NeedsApproval(key)


def approve(path: Path, key: str) -> None:
    state = load(path)
    if not state["pending"] or state["pending"]["key"] != key:
        raise ValueError("nothing pending with that key (the action may have changed)")
    state["approved"].append(key)
    state["pending"] = None
    save(path, state)


Step = Callable[[dict], None]


def run(path: Path, steps: list[tuple[str, Step]]) -> dict:
    state = load(path)
    while state["next_step"] < len(steps):
        name, step = steps[state["next_step"]]
        try:
            step(state)                          # a step must be safe to run twice: use idempotency keys for side effects
        except NeedsApproval:
            save(path, state)                    # checkpoint the pending action, then stop; resume later
            return state
        state["next_step"] += 1
        save(path, state)                        # checkpoint after every completed step
    return state`,
        },
        {
          lang: 'python',
          file: 'test_durable.py',
          code: `import pytest

from durable import NeedsApproval, approve, load, require_approval, run

PAYMENTS: dict[str, float] = {}


def charge(key: str, amount: float) -> None:
    PAYMENTS.setdefault(key, amount)             # the payment system dedups by idempotency key


def make_steps(crash_once: list):
    def plan(state):
        state["data"]["refund"] = {"order": "A1", "amount": 499.0}

    def pay(state):
        action = {"type": "refund", **state["data"]["refund"]}
        require_approval(state, action)          # a human must approve this exact refund
        charge(f"A1:refund", action["amount"])
        if crash_once:
            crash_once.pop()
            raise RuntimeError("process killed after charging, before the checkpoint")   # worst moment to die

    def notify(state):
        state["data"]["notified"] = True

    return [("plan", plan), ("pay", pay), ("notify", notify)]


def test_pause_resume_and_crash_charges_exactly_once(tmp_path):
    PAYMENTS.clear()
    path = tmp_path / "run.json"
    crash = [1]
    state = run(path, make_steps(crash))
    assert state["pending"] and state["next_step"] == 1       # paused at the approval gate
    assert PAYMENTS == {}                                      # nothing happened without approval

    approve(path, state["pending"]["key"])
    with pytest.raises(RuntimeError):
        run(path, make_steps(crash))                           # dies right after the charge
    assert PAYMENTS == {"A1:refund": 499.0}

    state = run(path, make_steps(crash))                       # restart: the step reruns, the idempotency key blocks a double charge
    assert PAYMENTS == {"A1:refund": 499.0}
    assert state["next_step"] == 3 and state["data"]["notified"] is True


def test_approval_does_not_carry_over_to_a_changed_action(tmp_path):
    path = tmp_path / "run.json"
    state = run(path, make_steps([]))
    key = state["pending"]["key"]
    state = load(path)
    state["data"]["refund"]["amount"] = 4999.0                 # the action changed after it was shown to the reviewer
    from durable import save
    save(path, state)
    approve(path, key)
    state = run(path, make_steps([]))
    assert state["pending"] is not None and state["pending"]["key"] != key   # asks again for the new action`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'At-least-once is the default',
        body: 'A checkpoint tells you which steps finished. It cannot tell you whether a step that was running when the process died had already done its side effect. Make every step safe to run twice.',
      },
    },
    {
      heading: 'Human approval that means something',
      paragraphs: [
        'The security lesson later in this path says that consequential actions need human approval, and that the approval screen must show the actual action. A durable run makes this practical: the step **computes the action, saves it as pending, and stops**. Nothing is held in memory, so the reviewer can answer in a minute or in two days, and a redeploy in between does no harm. When the decision arrives, the run resumes. In the sample, `require_approval` raises `NeedsApproval` after recording the pending action and a short **digest of its exact contents**; `approve` records that digest as approved; and when the step runs again, it proceeds only if the digest of the action it now wants to perform is in the approved list.',
        'Binding the approval to a **digest of the exact action** is the detail that matters. An approval for "refund 499 to order A1" must not authorise "refund 4999 to order A1" if the data changed between the review and the resume, whether through a bug, a retry that recomputed the amount, or an attacker steering the model. The second test in the sample covers precisely that case: after the amount is edited, the old approval no longer matches, so the run asks again. Add an **expiry** for approvals on sensitive actions and record who approved what and when, because that record is the audit trail.',
        'Also bound the run itself. A step that crashes every time would be retried forever by a naive supervisor, burning tokens and money. Keep a counter of step executions **across restarts**, increment it before each attempt so a crash mid-step still counts, and halt with a clear reason when the budget is spent. Halting is not failing: the state is intact, and a person can raise the budget, fix the step or cancel. The exercise below builds exactly this guard.',
      ],
      walkthrough: {
        title: 'A refund run that is approved, crashes, and still charges once',
        steps: [
          '**Start.** `run` loads no checkpoint, so the state is fresh. Step 0, `plan`, writes the proposed refund (order A1, amount 499.0) into the state and the run saves a checkpoint with `next_step` at 1.',
          '**Pause.** Step 1, `pay`, builds the action and calls `require_approval`. The action\'s digest is not in the approved list, so it is saved as pending and `NeedsApproval` stops the run. Nothing has been charged, and the process can exit.',
          '**Approval.** Later, a reviewer sees the exact action and approves its digest. `approve` appends the digest to the approved list and clears the pending marker.',
          '**Crash.** The run is started again. `pay` now passes the approval check, charges with the idempotency key `A1:refund`, and the process is killed before the checkpoint is written. The payment system holds one charge.',
          '**Restart.** `run` loads the checkpoint, which still says step 1, and runs `pay` again. The approval still matches, the charge is sent with the same key, and the payment system recognises the repeat and does nothing. Exactly one charge exists.',
          '**Finish.** `pay` completes, the checkpoint moves on, and `notify` runs. The final state records `notified` and `next_step` equal to 3. The tests assert each of these facts, including the single charge.',
        ],
      },
    },
    {
      heading: 'Frameworks and workflow engines: a decision rule',
      paragraphs: [
        '**Graph frameworks** such as LangGraph (and similar libraries for agents) describe a run as a graph: a shared **state schema**, **nodes** that read and update it, **edges** that decide what runs next, including conditional routing, plus built-in **checkpointing**, **interrupts** for human input, streaming and tracing hooks. That list should look familiar: it is the machinery you just wrote, packaged. **Durable workflow engines** (Temporal is the best-known example) go further and make whole programs resumable, with retries, timers and signals handled by the platform. They suit processes that run for days across many services.',
        'What do they cost? Abstraction that can hide the prompts and the exact messages sent to the model, which makes debugging harder; a vocabulary and an upgrade path to follow (these libraries change quickly); and a pull towards the framework\'s way of structuring the problem even when a simple loop would do. Anthropic\'s guidance on building agents makes the same point: start with direct API calls, because many patterns need only a few lines, and add a framework only when you understand what it does for you. So use a simple rule. **Stay with plain code** when the run is short, linear or a fixed workflow. **Adopt a framework** when you need several of these at once: persistence across restarts, pauses for people, branching and loops with shared state, and replay for debugging, and when the framework\'s primitives match your problem. **Adopt a workflow engine** when the process is long-lived, crosses services and needs strong guarantees on retries and timers.',
        'For your career the practical point is this. In one 2026 analysis of 390 AI engineer postings, framework names such as LangChain, LangGraph and LlamaIndex appeared in about one posting in ten, while agents and evals each appeared in about half. The concepts transfer, the specific library may not. Learn the ideas here (state, checkpoints, idempotency, approvals, budgets), build one agent twice if you can (plain code, then a framework), and you will be able to read any framework\'s documentation quickly and judge it.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Anthropic\'s "Building effective agents" ([anthropic.com](https://www.anthropic.com/engineering/building-effective-agents), read for this lesson) argues for simple composable patterns, human checkpoints and stopping conditions. The LangGraph documentation ([langchain-ai.github.io/langgraph](https://langchain-ai.github.io/langgraph/)) and the Temporal documentation ([docs.temporal.io](https://docs.temporal.io)) describe checkpointing, interrupts and durable execution in their own terms; check the current versions, since APIs change. The idempotency-key pattern is documented by most payment providers, so read your provider\'s guide before relying on it.',
      ],
    },
  ],
  takeaways: [
    'Long-running agents need explicit state saved after every step; memory inside a running function cannot survive crashes, redeploys or waits for people.',
    'Checkpoint atomically (write to a temporary file, then swap it in) and resume from the next unfinished step.',
    'Checkpointing alone gives at-least-once execution; protect every side effect with an idempotency key so a repeat does nothing.',
    'Bind human approval to a digest of the exact action, so a changed amount or target must be approved again, and add expiry and an audit record.',
    'Budget step executions across restarts and halt with a reason instead of retrying forever.',
    'Stay with plain code for short or linear runs; adopt a graph framework when you need persistence, pauses, branching and replay; use a workflow engine for long-lived, cross-service processes.',
  ],
  recall: [
    {
      prompt: 'Why is a checkpoint alone not enough to avoid a double charge?',
      answer: 'A crash can happen after the side effect but before the checkpoint, so the restart repeats the step. An idempotency key makes the repeat harmless.',
    },
    {
      prompt: 'Why write the checkpoint to a temporary file and swap it in?',
      answer: 'The swap is atomic, so a crash never leaves a half-written checkpoint that cannot be loaded.',
    },
    {
      prompt: 'What does binding approval to a digest of the action protect against?',
      answer: 'A changed amount or target after review. The old approval no longer matches, so the run asks again.',
    },
    {
      prompt: 'When is a graph framework worth adopting?',
      answer: 'When you need several of persistence, pauses for people, branching with shared state and replay, and the framework\'s primitives fit the problem.',
    },
    {
      prompt: 'Why count step executions before running the step?',
      answer: 'A crash mid-step still uses budget, so a step that always crashes cannot loop forever.',
    },
  ],
  exercises: [
    {
      title: 'Add an execution budget that survives restarts',
      prompt:
        'Write `run_with_budget(path, steps, max_executions)`, a version of the runner that counts every step execution in the saved state (including retries after a crash) and halts with a readable reason once the count reaches the limit. The counter must be saved before the step runs, so a crash mid-step still counts. Test that a step which always crashes is stopped after three attempts, and that a healthy run finishes.',
      hints: [
          'Store the counter in the same state dictionary and call `save` right after incrementing it, before running the step.',
          'When the budget is used up, record a `halted` message in the state and return instead of raising.',
          'In the crash test, call the runner four times; the last call should return a halted state rather than raise.',
        ],
      solution: [
          {
            lang: 'python',
            file: 'ex_budget.py',
            code: `from pathlib import Path

from durable import load, save, NeedsApproval


def run_with_budget(path: Path, steps, max_executions: int) -> dict:
    """Like run(), but stops with a reason once the whole run (across restarts) has executed too many steps."""
    state = load(path)
    while state["next_step"] < len(steps):
        if state.get("executions", 0) >= max_executions:
            state["halted"] = f"budget of {max_executions} step executions used"
            save(path, state)
            return state                          # a person decides whether to raise the budget; nothing is lost
        name, step = steps[state["next_step"]]
        state["executions"] = state.get("executions", 0) + 1     # counts retries too, so a crash loop cannot spin forever
        save(path, state)                                        # count BEFORE running: a crash mid-step still uses budget
        try:
            step(state)
        except NeedsApproval:
            save(path, state)
            return state
        state["next_step"] += 1
        save(path, state)
    return state`,
          },
          {
            lang: 'python',
            file: 'test_ex_budget.py',
            code: `import pytest

from ex_budget import run_with_budget


def test_a_crash_loop_halts_instead_of_spinning(tmp_path):
    path = tmp_path / "run.json"

    def always_crashes(state):
        raise RuntimeError("boom")

    for _ in range(3):
        with pytest.raises(RuntimeError):
            run_with_budget(path, [("bad", always_crashes)], max_executions=3)
    state = run_with_budget(path, [("bad", always_crashes)], max_executions=3)     # 4th start: budget is used up
    assert "budget" in state["halted"] and state["executions"] == 3


def test_a_healthy_run_finishes_within_budget(tmp_path):
    path = tmp_path / "run.json"
    state = run_with_budget(path, [("a", lambda s: None), ("b", lambda s: None)], max_executions=5)
    assert state["next_step"] == 2 and "halted" not in state`,
          },
        ],
      explanation:
        'Counting before running is the key detail: a crash cannot dodge the budget. Returning a halted state, instead of raising, leaves the run intact so that a person can raise the limit or fix the step.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A resumable agent runner with atomic checkpoints, idempotency keys on every side effect, approval bound to an action digest, an execution budget, a test that kills the process between an action and its checkpoint, and a written note comparing it with one framework version of the same agent.',
    minutes: 150,
    steps: [
      'Take a multi-step agent you already have (the support agent works) and turn its steps into a list of named functions over a state dictionary.',
      'Add atomic checkpointing, and prove resume by stopping the process after step two and restarting it.',
      'Give every side-effecting step an idempotency key and write the crash test that kills the process after the effect and before the checkpoint.',
      'Add the approval gate for the one risky action, bound to a digest of the exact action, and test that an edited action needs a new approval.',
      'Add the execution budget, then rebuild the same agent in one graph framework and write half a page on what it saved, what it hid and whether you would adopt it.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A process is killed after a step sends an email but before its checkpoint is written. What happens on restart?',
      [
        'The step runs again and the email goes twice unless a key stops it',
        'The sent email is recalled automatically by the checkpoint file on restart',
        'The run restarts from step zero with a clean state',
        'The step is skipped because the email was sent once',
      ],
      0,
      'Checkpointing records finished steps only, so the interrupted step repeats. An idempotency key lets the receiver ignore the second send.',
    ),
    q(
      'Which is better',
      'An agent must wait for a manager to approve a large refund, possibly for days. Which design fits?',
      [
        'Save the pending action, stop, and resume when approved',
        'Keep the loop sleeping in memory until the answer arrives',
        'Approve automatically after a short timeout expires',
        'Ask the model whether the refund looks acceptable',
      ],
      0,
      'A durable pending action survives restarts and long waits. Sleeping in memory is lost on a deploy, and auto-approval defeats the purpose.',
    ),
    q(
      'Spot the bug',
      'Approval is stored as a single boolean, approved = True. What can go wrong?',
      [
        'A later changed amount still counts as approved',
        'The approval can never be revoked afterwards',
        'The boolean cannot be saved to a file',
        'Reviewers cannot see the pending action before deciding',
      ],
      0,
      'A bare flag is not tied to what was reviewed. Binding approval to a digest of the exact action forces a new approval when the action changes.',
      `if state["approved"]:
    charge(state["refund"]["amount"])   # amount may have changed since review`,
    ),
    q(
      'Predict the output',
      'The step below crashes on every attempt and max_executions is 3. What does the fourth call return?',
      [
        'A halted state, with executions equal to 3',
        'An endless loop that never returns at all',
        'A completed state with next_step equal to 1',
        'A RuntimeError raised for the fourth attempt',
      ],
      0,
      'The counter is saved before each attempt, so after three crashes the budget is used and the runner returns a halted state instead of trying again.',
      `def always_crashes(state):
    raise RuntimeError("boom")

for _ in range(3):
    try:
        run_with_budget(path, [("bad", always_crashes)], 3)
    except RuntimeError:
        pass
state = run_with_budget(path, [("bad", always_crashes)], 3)
print(state["halted"])`,
    ),
    q(
      undefined,
      'Which situation most clearly justifies adopting a graph framework for an agent?',
      [
        'Pauses for people, branching, shared state and replay together',
        'A single prompt that returns a fixed JSON object with two fields',
        'A linear chain of two model calls with no state',
        'A script that runs once a year on a laptop',
      ],
      0,
      'Frameworks earn their weight when several of persistence, interrupts, branching and replay are needed at once, not for short linear flows.',
    ),
    q(
      'Which is better',
      'Why write the checkpoint to a temporary file and then rename it over the real one?',
      [
        'The rename is atomic, so a crash never leaves a broken file',
        'The rename makes the file smaller on disk afterwards',
        'Temporary files are encrypted by the operating system automatically',
        'It lets two runs write the same file safely together',
      ],
      0,
      'An atomic replace means a reader sees either the old complete checkpoint or the new complete one, never a half-written file.',
    ),
  ],
};
