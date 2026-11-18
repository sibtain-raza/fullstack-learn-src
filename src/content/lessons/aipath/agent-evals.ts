import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const agentEvals: LessonSource = {
  id: 'aip-agent-evals',
  title: 'Evaluating agents: outcomes, graders, repeated trials and pass^k',
  level: 'Advanced',
  summary:
    'Why an agent needs a different kind of evaluation from a single prompt: grade the final state of the world rather than the words, write graders in code first, run every task several times, and report both pass@k and pass^k. Covers tasks, trials, transcripts and harnesses, capability versus regression suites, how to build the first thirty tasks from real failures, and the traps (broken tasks, leaked state, saturated suites).',
  objectives: [
    'Explain why multi-step, state-changing agents need outcome-based evaluation instead of judging the final message',
    'Build a small harness with isolated trials, code graders and forbidden-action checks',
    'Report pass rate, pass@k and pass^k, and explain which one matches a given product risk',
    'Grow a task set from real failures and keep capability and regression suites separate',
  ],
  sections: [
    {
      heading: 'Why agents break ordinary evals',
      paragraphs: [
        'A single prompt has one input and one output, so you can compare the output with a reference or ask a judge to grade it. An **agent** acts over many steps: it calls tools, changes things in the world (a refund is issued, a file is edited, a ticket is closed), reads the results and decides what to do next. Three consequences follow. The thing that matters is usually **what changed**, not what the agent said, because an agent can write a confident "done, I refunded it" without having done anything. **Errors compound**, since a wrong early step poisons the later ones. And the behaviour is **non-deterministic**: the same task can succeed on one run and fail on the next, so a single run tells you very little.',
        'The error-analysis lesson told you to look at real traces before inventing metrics, and the CI lesson told you to gate changes on a golden set. Both still hold. This lesson adds what is specific to agents: how to grade a run, how to handle the randomness, and how to build the set when a "case" is a whole task rather than a question. The vocabulary is worth fixing, because teams talk past each other without it. A **task** is one test with a starting situation and success criteria. A **trial** is one attempt at a task, and you run several. A **grader** is logic that scores some aspect of a trial, and a task can have several graders. The **transcript** (also called the trace or trajectory) is the full record of a trial: every message, tool call and result. The **outcome** is the final state of the environment, such as whether the refund row exists in the database. The **harness** is the code that runs trials, applies graders and aggregates results.',
        'One more distinction saves confusion later. You are never evaluating the model alone: you are evaluating the **model plus its scaffold** (the prompt, the tools, the loop, the limits). Change a tool description and the score moves even though the model is identical. That is a feature, since the scaffold is what you ship, but it means every result should be tagged with the scaffold version as well as the model version.',
      ],
    },
    {
      heading: 'Grading the outcome, not the story',
      paragraphs: [
        'The most important rule is to **grade the final state of the environment**. If the task is "refund order A1", the grader opens the orders table and checks that A1 is refunded exactly once, rather than searching the reply for the word "refunded". Outcome grading is robust to the many valid paths an agent might take (look the order up first or not, ask a clarifying question or not) and it cannot be fooled by fluent text. Rigid checks on the exact sequence of tool calls are tempting and usually a mistake: they punish a correct agent that found a shorter route, and they break whenever you improve the prompt. Check the path only for **rules you really care about**, expressed as forbidden or required actions (never call `delete_order`, always ask for confirmation before refunding above a limit).',
        'Use three kinds of grader and prefer them in this order. **Code graders** check state, run tests, match patterns and count tool calls. They are fast, cheap, objective and reproducible, but brittle on anything subjective. **Model graders** apply a rubric to the transcript or the output (was the tone appropriate, did the answer stay grounded in the retrieved sources). They are flexible and non-deterministic, so calibrate them against human labels as in the LLM-as-judge lesson, give them an explicit "unknown" option, and score each rubric dimension with its own judge call instead of one grade for everything. **Human graders** are the gold standard and the way you calibrate the other two, but they are slow, so use them for spot checks and for building the labelled set. Where a task has several things that matter, use **partial credit** (a weighted sum of checks) rather than a single pass or fail, so that an agent that did four of five things scores higher than one that did none.',
        'The harness below is deliberately small. The agent is any callable that receives the user message and a mutable environment, and records the tool calls it makes. Every trial starts from a **fresh deep copy** of the task\'s starting state, because shared state is the classic source of leaks: an earlier trial\'s edits (or a git history left behind) can make a later trial pass for the wrong reason. A crash inside the agent is recorded as a failed trial and never stops the evaluation. Then come the two reliability metrics, explained in the next section.',
      ],
      code: [
        {
          lang: 'python',
          file: 'harness.py',
          code: `from dataclasses import dataclass, field
from math import comb
from typing import Callable
import copy


@dataclass
class Task:
    id: str
    user_message: str
    start_state: dict                       # the environment this task begins with
    check_outcome: Callable[[dict], bool]   # looks at the FINAL state, not at what the agent said
    forbidden: Callable[[list], bool] = lambda calls: False  # True if the tool calls broke a rule


@dataclass
class Trial:
    task_id: str
    passed: bool
    steps: int
    reason: str = ""


def run_trial(agent, task: Task, max_steps: int = 10) -> Trial:
    env = copy.deepcopy(task.start_state)   # fresh copy: no state leaks between trials
    calls: list = []
    try:
        agent(task.user_message, env, calls, max_steps)   # the agent mutates env and records its tool calls
    except Exception as error:               # a crash is a failed trial, not a crashed eval
        return Trial(task.id, False, len(calls), f"agent error: {error}")
    if task.forbidden(calls):
        return Trial(task.id, False, len(calls), "forbidden action")
    if not task.check_outcome(env):
        return Trial(task.id, False, len(calls), "wrong final state")
    return Trial(task.id, True, len(calls))


def pass_at_k(n: int, c: int, k: int) -> float:
    """Chance that at least one of k trials succeeds, estimated from n trials with c successes."""
    if n - c < k:
        return 1.0
    return 1.0 - comb(n - c, k) / comb(n, k)


def pass_hat_k(n: int, c: int, k: int) -> float:
    """Chance that all k trials succeed (reliability), estimated from n trials with c successes."""
    return comb(c, k) / comb(n, k) if c >= k else 0.0


def evaluate(agent, tasks: list[Task], n: int = 8, k: int = 3) -> dict:
    rows = {}
    for task in tasks:
        trials = [run_trial(agent, task) for _ in range(n)]
        c = sum(t.passed for t in trials)
        rows[task.id] = {
            "pass_rate": c / n,
            "pass_at_k": pass_at_k(n, c, k),
            "pass_hat_k": pass_hat_k(n, c, k),
            "mean_steps": sum(t.steps for t in trials) / n,
            "reasons": sorted({t.reason for t in trials if not t.passed}),
        }
    return rows`,
        },
        {
          lang: 'python',
          file: 'test_harness.py',
          code: `import random
from harness import Task, evaluate, pass_at_k, pass_hat_k, run_trial


def test_the_two_metrics_diverge_as_k_grows():
    assert round(pass_hat_k(100, 75, 3), 2) == 0.42      # reliable-three-times is much lower than 75%
    assert pass_at_k(100, 75, 3) > 0.98                   # but at least one success in three is almost certain


def test_edge_cases():
    assert pass_at_k(5, 0, 3) == 0.0 and pass_hat_k(5, 0, 3) == 0.0
    assert pass_at_k(5, 5, 3) == 1.0 and pass_hat_k(5, 5, 3) == 1.0


ORDERS = {"A1": {"status": "delivered", "refunded": False}}


def refund_task():
    return Task(
        id="refund-delivered",
        user_message="Refund order A1, it arrived broken.",
        start_state={"orders": ORDERS},
        check_outcome=lambda env: env["orders"]["A1"]["refunded"] is True,       # judge the state, not the words
        forbidden=lambda calls: any(name == "delete_order" for name, _ in calls),
    )


def good_agent(message, env, calls, max_steps):
    calls.append(("refund_order", {"id": "A1"}))
    env["orders"]["A1"]["refunded"] = True


def flaky_agent_factory(p, seed=0):
    rng = random.Random(seed)
    def agent(message, env, calls, max_steps):
        calls.append(("refund_order", {"id": "A1"}))
        if rng.random() < p:
            env["orders"]["A1"]["refunded"] = True
    return agent


def liar_agent(message, env, calls, max_steps):
    calls.append(("say", "Done, I refunded it!"))     # claims success but never changes the state


def test_outcome_grading_catches_an_agent_that_only_says_it_finished():
    assert run_trial(good_agent, refund_task()).passed
    assert not run_trial(liar_agent, refund_task()).passed


def test_trials_are_isolated():
    run_trial(good_agent, refund_task())
    assert ORDERS["A1"]["refunded"] is False             # the shared fixture was not mutated


def test_flaky_agent_shows_in_pass_hat_k():
    rows = evaluate(flaky_agent_factory(0.75), [refund_task()], n=40, k=3)["refund-delivered"]
    assert rows["pass_at_k"] > rows["pass_rate"] > rows["pass_hat_k"]`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'A zero is usually a bug in the task',
        body: 'If a task fails in every trial, suspect the task before the model: an unreachable state, a checker that compares the wrong field, or an ambiguous instruction. Two domain experts should reach the same verdict on what "done" means for every task.',
      },
    },
    {
      heading: 'Randomness: pass@k and pass^k',
      paragraphs: [
        'Because the same task can pass or fail from run to run, report a **rate over several trials**, never a single result. Two summaries answer different product questions. **pass@k** is the chance that **at least one** of k trials succeeds. It suits settings where one success is enough (a coding agent that can retry against a test suite, a search that can be rerun). **pass^k** (read "pass hat k") is the chance that **all k trials succeed**. It suits anything customer-facing where users expect it to work every time. If one trial succeeds with probability 0.75, then pass^3 is about 0.42, since 0.75 × 0.75 × 0.75 is roughly 0.42, while pass@3 is above 0.98. The agent looks excellent on one metric and unreliable on the other, and the gap widens as k grows, so choose the metric that matches how the product is used and say which one you are quoting.',
        'The functions in the harness estimate both from n trials with c successes, using the counting formulas (the chance that k trials drawn from your n all succeed, or that at least one does). That gives a better estimate than simply cubing the pass rate when n is small. Run enough trials for the answer to be stable: eight per task is a practical start, more for the tasks that decide a release. Also record **cost-shaped metrics** beside success: steps taken, tokens, latency and tool-error counts. An agent that passes by taking forty steps instead of six has a problem that a success-only score hides, and cost per resolved task is the number the business will eventually ask for.',
        'Split your tasks into two suites with different jobs. **Capability evals** start with a low pass rate and give you something to climb: they measure what the agent can almost do. **Regression evals** should sit near 100% and exist to catch backsliding when a prompt, tool or model changes: they plug straight into the CI gate from the previous lesson. When a capability task saturates (the agent passes it every time), **graduate** it into the regression suite and write harder capability tasks. A suite stuck at 100% gives no signal for improvement, and a suite that never reaches 100% gives no signal for safety.',
      ],
    },
    {
      heading: 'Building the first thirty tasks',
      paragraphs: [
        'Start early and small: **20 to 50 tasks** drawn from real failures and from the checks you already do by hand before every release. Each time a user reports a bad run or you spot one in a transcript, convert it into a task with its starting state and its success criteria. Make each task **unambiguous** and write a **reference solution** for it, so that you know it is solvable. Make the set **balanced**: include cases where the behaviour should happen and cases where it should not (refund a delivered order, but refuse to refund one that is already refunded, and refuse politely when the order belongs to someone else). A set made only of "should do it" cases teaches you to over-trigger, and a set made only of refusals teaches you to under-trigger.',
        'Keep the environment honest. **Isolate every trial** in a clean state, make graders hard to game (an agent will exploit a checker that only looks for a string), and **read transcripts regularly**, because numbers hide the way an agent fails. Watch for grading bugs, which are common: a reported jump from 42% to 95% on a published benchmark has been traced to fixing the grader and the task specification, not to a better model, so a sudden change in score deserves suspicion before celebration. Treat the set as a **living artefact** with a named owner, let product people contribute tasks, and combine methods: automated evals on every change, monitoring of live traffic for ground truth, A/B tests and user feedback, periodic human review of transcripts. No single layer catches everything, which is the point of stacking several.',
      ],
      walkthrough: {
        title: 'One refund task through the harness, eight trials',
        steps: [
          '**The task.** Start state: order A1, status delivered, not refunded. User message: "Refund order A1, it arrived broken." The outcome grader checks `refunded is True` in the final state, and a rule forbids any `delete_order` call.',
          '**Trial 1.** The harness deep-copies the start state and runs the agent. It calls `get_order`, then `refund_order`, and the state shows A1 refunded. The outcome check passes and the forbidden-action check finds nothing. The trial passes in 2 steps.',
          '**Trial 2.** The agent replies "Done, I have refunded your order" but never calls the refund tool. The final message reads perfectly, yet the state shows `refunded` still False, so the outcome grader fails the trial with "wrong final state". A judge reading only the reply would have passed it.',
          '**Trial 3.** The agent crashes with a timeout in its model call. The harness catches the exception and records a failed trial with the reason "agent error", and the other seven trials still run.',
          '**Aggregate.** Six of eight trials pass, so the pass rate is 75%. The harness reports pass@3 of 1.0 (with six passes out of eight, some three-trial draw always contains a pass) and pass^3 of about 0.36. The task is "mostly capable but not reliable", which is exactly what the regression suite should not tolerate for a refund flow.',
          '**Read the failures.** The two failed trials have different causes. One skipped the tool call when the user sounded upset, which is a prompt and tool-description problem. The other was a timeout, which is an infrastructure problem. Separating the reasons stops you tuning a prompt to fix a network error, and the next run is compared against this one by category.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Anthropic\'s engineering write-up "Demystifying evals for AI agents" (January 2026, [anthropic.com](https://www.anthropic.com/research/demystifying-evals-for-ai-agents)) was read for this lesson. It defines the vocabulary above, describes code, model and human graders, explains pass@k and pass^k with a worked example, and recommends starting with 20 to 50 tasks drawn from real failures. It also lists published agent benchmarks by type (software engineering tasks graded by tests, simulated-user conversations, browser and desktop tasks graded by end state), which are worth reading as examples of grader design. Hamel Husain\'s writing on error analysis ([hamel.dev](https://hamel.dev/blog/posts/evals-faq/why-is-error-analysis-so-important-in-llm-evals-and-how-is-it-performed.html)) covers the transcript-reading habit that makes the tasks worth having. The tools and numbers move quickly, so check current documentation before relying on any specific harness library.',
      ],
    },
  ],
  takeaways: [
    'An agent changes the world over many steps, so grade the final state (the outcome), not the message it writes.',
    'Keep checks on the exact tool path for real rules only (forbidden and required actions); otherwise correct agents get punished for taking a different route.',
    'Run every task several times from a fresh isolated state, and treat a crash as a failed trial rather than a crashed evaluation.',
    'Report pass@k when one success is enough and pass^k when users need it to work every time; they diverge fast as k grows.',
    'Keep capability evals (low pass rate, something to climb) apart from regression evals (near 100%, a gate), and graduate tasks between them.',
    'Build the first 20 to 50 tasks from real failures, balance should-do and should-not-do cases, and read transcripts; a task nobody passes is usually a broken task.',
  ],
  recall: [
    {
      prompt: 'Why grade the outcome instead of the agent\'s final message?',
      answer: 'An agent can claim success without having changed anything. The final state of the environment is what actually matters and cannot be faked by fluent text.',
    },
    {
      prompt: 'What does pass^k measure, and when do you want it?',
      answer: 'The chance that all k trials succeed. Use it for customer-facing reliability; with a 75% per-trial rate pass^3 is only about 0.42.',
    },
    {
      prompt: 'What is the difference between a capability eval and a regression eval?',
      answer: 'Capability evals start with a low pass rate and measure what the agent can almost do; regression evals sit near 100% and catch backsliding when something changes.',
    },
    {
      prompt: 'Why start every trial from a fresh copy of the state?',
      answer: 'Shared state leaks between trials, so an earlier trial can make a later one pass or fail for the wrong reason.',
    },
    {
      prompt: 'What does a task that fails in every trial usually mean?',
      answer: 'Most often a broken task: an unreachable state, a wrong checker or an ambiguous instruction, rather than an agent that cannot do it.',
    },
  ],
  exercises: [
    {
      title: 'Add partial credit and a broken-task detector',
      prompt:
        'Extend the harness. (1) Write `weighted_score(checks, weights)` so a task can award partial credit across several checks on the final state. (2) Write `suspect_tasks(rows, n_min)` that returns the ids of tasks with a pass rate of exactly zero after at least `n_min` trials, so you inspect those tasks before blaming the model. (3) Test both. Note that `evaluate` must also record `n` for each task row.',
      hints: [
          'Partial credit is a sum of weights for the checks that returned True; the weights should add up to 1.',
          'A task with too few trials proves nothing, so require a minimum number of trials before flagging it.',
          'Add `"n": n` to each row that `evaluate` builds so the detector can read it.',
        ],
      solution: [
          {
            lang: 'python',
            file: 'ex_solution.py',
            code: `def suspect_tasks(rows: dict, n_min: int = 5) -> list[str]:
    """A task nobody ever passes is more likely broken (bad checker, impossible spec) than too hard. Look at these first."""
    return [task_id for task_id, row in rows.items() if row["n"] >= n_min and row["pass_rate"] == 0.0]


def weighted_score(checks: dict[str, bool], weights: dict[str, float]) -> float:
    """Partial credit: several checks on the final state, each with a weight. Weights should sum to 1."""
    return sum(weights[name] for name, ok in checks.items() if ok)`,
          },
          {
            lang: 'python',
            file: 'test_ex.py',
            code: `from ex_solution import suspect_tasks, weighted_score


def test_suspect_tasks_flags_only_zero_pass_tasks_with_enough_trials():
    rows = {
        "a": {"n": 8, "pass_rate": 0.0},
        "b": {"n": 8, "pass_rate": 0.25},
        "c": {"n": 2, "pass_rate": 0.0},      # too few trials to say anything
    }
    assert suspect_tasks(rows) == ["a"]


def test_partial_credit_adds_up_the_checks_that_passed():
    checks = {"refunded": True, "customer_notified": False, "no_extra_refunds": True}
    weights = {"refunded": 0.6, "customer_notified": 0.2, "no_extra_refunds": 0.2}
    assert round(weighted_score(checks, weights), 2) == 0.8`,
          },
        ],
      explanation:
        'Both helpers are small pure functions, so they are easy to test. The detector turns "zero pass rate" into a to-do list for the task author, and partial credit separates an agent that did most of the work from one that did none.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A working agent-eval harness over 20 or more tasks drawn from real failures, with isolated trials, outcome and forbidden-action graders, eight trials per task, pass rate, pass@3 and pass^3 per task, and a reviewed list of suspect tasks.',
    minutes: 150,
    steps: [
      'Pick one agent you have built (the support agent from the tools lesson works) and write down 20 tasks, each with a starting state, a user message and a success check on the final state.',
      'Make at least five tasks "should refuse" cases, and add forbidden-action rules for anything dangerous.',
      'Run the harness with eight trials per task and tabulate pass rate, pass@3, pass^3, mean steps and the failure reasons.',
      'Read the transcripts for the five weakest tasks, decide for each whether the task or the agent is at fault, and fix the task or the scaffold.',
      'Split the tasks into a regression suite (near 100%) and a capability suite, and wire the regression suite into the CI gate from the evals-in-CI lesson.',
    ],
  },
  quiz: [
    q(
      undefined,
      'An agent is asked to close a ticket. Its reply says "Closed!" but the ticket database still shows it open. Which grader catches this?',
      [
        'A check on the final database state',
        'A search of the reply for the word closed',
        'A length limit on the reply text',
        'A tone rubric applied to the reply',
      ],
      0,
      'Only a check on the final state of the environment sees that nothing changed. Reading the words alone would pass the trial.',
    ),
    q(
      'Predict the output',
      'One trial succeeds with probability 0.75. Roughly what is the chance that three trials in a row all succeed?',
      [
        'About 42 percent',
        'About 75 percent',
        'About 98 percent',
        'About 25 percent',
      ],
      0,
      'Probabilities multiply: 0.75 cubed is about 0.42, which is why pass^3 is far lower than the single-trial rate.',
      `p = 0.75
print(round(p ** 3, 2))`,
    ),
    q(
      'Which is better',
      'A refund agent will answer real customers. Which metric best matches that risk?',
      [
        'pass^k, since every attempt needs to work',
        'pass@k, since one success is enough',
        'Average reply length in characters across all the trials',
        'Total tokens used in the best trial',
      ],
      0,
      'Customers expect it to work every time, so the probability that all trials succeed is the relevant summary.',
    ),
    q(
      'Spot the bug',
      'The harness below reuses one starting dict for every trial. What goes wrong?',
      [
        'Earlier trials change the state later trials start from',
        'The agent cannot read the starting state dictionary at all',
        'The outcome check always passes for any state',
        'Python refuses to run the second trial at all',
      ],
      0,
      'Without a fresh copy, edits made in one trial leak into the next, so results depend on trial order. Deep-copy the state per trial.',
      `START = {"orders": {"A1": {"refunded": False}}}

def run_trial(agent, task):
    env = START          # shared by every trial
    agent(task.user_message, env, [], 10)
    return task.check_outcome(env)`,
    ),
    q(
      undefined,
      'When should a capability task move into the regression suite?',
      [
        'When the agent passes it nearly every time',
        'When it has just been written by someone',
        'When the model provider releases a new version',
        'When the task has failed in all trials',
      ],
      0,
      'A saturated capability task has become a guard against backsliding, so it graduates and harder capability tasks replace it.',
    ),
    q(
      'Which is better',
      'Your task set has only "please do X" cases. What is the main risk, and the fix?',
      [
        'It rewards over-triggering, so add should-not cases',
        'It is too slow to run, so delete half of the tasks',
        'It hides latency, so add a timer to each',
        'It lacks variety, so rephrase every prompt',
      ],
      0,
      'A one-sided set cannot show an agent that acts when it should not. Balanced positive and negative cases expose both errors.',
    ),
  ],
};
