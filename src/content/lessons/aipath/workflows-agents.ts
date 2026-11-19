import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const workflowsAgents: LessonSource = {
  id: 'aip-workflows-agents',
  title: 'Workflows before agents: patterns, when autonomy is worth it, and how to keep it reliable',
  level: 'Advanced',
  summary:
    'The difference between a workflow (fixed code paths that call a model) and an agent (the model decides the steps), the five workflow patterns from Anthropic\'s "Building effective agents" (prompt chaining, routing, parallelisation, orchestrator-workers, evaluator-optimiser), when a true agent is justified, and the engineering practices that make either dependable: state, checkpoints, budgets, guardrails and human review.',
  objectives: [
    'Distinguish workflows from agents and choose the simplest design that meets the requirement',
    'Implement prompt chaining, routing, parallelisation and evaluator-optimiser loops in plain Python',
    'Decide when an autonomous agent is justified and what it costs in latency, money and predictability',
    'Add budgets, checkpoints, guardrails and human review so that long-running LLM systems fail safely',
  ],
  sections: [
    {
      heading: 'Workflow or agent: start with the simplest thing',
      paragraphs: [
        'Anthropic\'s post *Building effective agents* (read in full for the research behind this path) draws a distinction worth adopting. A **workflow** is a system where **your code** defines the path: a fixed sequence or branching of steps, some of which call a model. An **agent** is a system where the **model dynamically directs its own process**, deciding which tools to use and when it is done, as in the tool loop of the previous lesson. Workflows are more **predictable, cheaper, faster and easier to test**; agents are more **flexible** and can handle open-ended problems where the steps cannot be listed in advance, at the price of higher cost and latency, compounding errors over many steps, and harder debugging. The post\'s advice, which is sound engineering regardless of its source, is to **find the simplest solution that works** and add complexity only when measured results show it is needed. That often means a single well-prompted call with retrieval, not an agent.',
        'A useful test for whether you need an agent: **can you write down the steps?** If a task is "extract fields, validate, look up the customer, draft a reply", that is a workflow, and encoding it as code gives you control, testability and lower cost. If the steps depend on what is discovered along the way ("find why this build is failing and fix it", "research this market and write a report"), a model-directed loop may earn its cost. Even then, you give the agent **clear tools, a bounded budget and checkpoints**. Many production systems are **hybrids**: a deterministic workflow whose individual steps may use a small agent loop, with the autonomy confined to where it helps.',
        'Frameworks (LangGraph, the OpenAI Agents SDK, the Claude Agent SDK, CrewAI, LlamaIndex and others) offer abstractions for these patterns: graphs, state, memory, handoffs and tracing. They can speed up a first build, but the same post warns that layers of abstraction hide the prompts and responses and make debugging harder, and suggests starting by calling the model API directly, since many patterns take a few lines of code. A sensible stance for learning is to **write each pattern by hand first** (as below) so that you understand what the framework automates, then adopt a framework deliberately for what it gives you (state persistence, tracing, human-in-the-loop support), after reading its current documentation, since all of these libraries change quickly (not verified in this research).',
      ],
      code: [
        {
          lang: 'python',
          file: 'patterns.py',
          code: `from concurrent.futures import ThreadPoolExecutor


def ask(llm, prompt: str, **kw) -> str:
    return llm.complete([{"role": "user", "content": prompt}], **kw).text


# 1. PROMPT CHAINING: a fixed sequence; each step is a focused call, with a programmatic GATE between steps
def write_report(llm, topic: str) -> str:
    outline = ask(llm, f"Write a 5-bullet outline for a short report on: {topic}")
    if outline.count("-") < 3 and outline.count("•") < 3:                       # gate: check before spending more tokens
        raise ValueError("outline too short; stop or retry")
    draft = ask(llm, f"Write the report following this outline:\\n{outline}")
    return ask(llm, f"Edit for clarity and cut 20 percent of the words:\\n{draft}")


# 2. ROUTING: classify the input, then send it to a specialised handler (cheaper models for easy cases)
def route(llm_small, llm_big, message: str) -> str:
    label = ask(llm_small, f"Classify as one of: faq, complaint, technical. Reply with one word.\\n\\n{message}", max_tokens=5).strip().lower()
    handlers = {
        "faq": lambda: ask(llm_small, f"Answer briefly: {message}"),
        "complaint": lambda: ask(llm_big, f"Reply empathetically and offer a next step: {message}"),
        "technical": lambda: ask(llm_big, f"Diagnose step by step: {message}"),
    }
    return handlers.get(label, handlers["technical"])()                           # unknown label: safe default, never crash


# 3. PARALLELISATION: independent subtasks at once (sectioning), or the same task several times (voting)
def review_in_parallel(llm, code: str) -> dict:
    aspects = ["security issues", "performance problems", "readability"]
    with ThreadPoolExecutor(max_workers=3) as pool:
        results = pool.map(lambda a: ask(llm, f"Review this code ONLY for {a}:\\n{code}"), aspects)
    return dict(zip(aspects, results))


# 4. EVALUATOR-OPTIMISER: one call generates, another critiques against explicit criteria, loop with a hard cap
def refine(llm, task: str, criteria: str, rounds: int = 3) -> str:
    draft = ask(llm, task)
    for _ in range(rounds):
        verdict = ask(llm, f"Criteria: {criteria}\\nDraft:\\n{draft}\\nReply PASS, or list the specific problems.")
        if verdict.strip().upper().startswith("PASS"):
            break
        draft = ask(llm, f"{task}\\nFix these problems in your previous draft:\\n{verdict}\\nPrevious draft:\\n{draft}")
    return draft`,
        },
      ],
    },
    {
      heading: 'The five patterns, and orchestrator-workers',
      paragraphs: [
        '**Prompt chaining** splits a task into steps where each call processes the previous output, with optional **gates** (programmatic checks) in between. It trades latency for accuracy by making each call easier: write an outline, check it, then write the document; or generate marketing copy, then translate it. Use it when the task decomposes cleanly. **Routing** classifies an input and directs it to a specialised prompt, tool or model: customer questions sorted into refunds, technical and general; easy questions sent to a small cheap model and hard ones to a large one. It works when categories are distinct and classification is accurate, and it keeps one prompt from becoming a thicket of special cases. **Parallelisation** has two forms: **sectioning** (independent subtasks run concurrently, such as separate guardrail checks or reviews of different aspects) and **voting** (the same task run several times for confidence, such as multiple code reviews or majority vote on a classification). It cuts latency or raises confidence at the price of more calls.',
        '**Orchestrator-workers** has a central model that **dynamically breaks a task into subtasks**, delegates them to worker calls and **synthesises** the results. It differs from parallelisation in that the subtasks are not known in advance: a coding task touching an unknown set of files, or a research question needing an unknown set of searches. **Evaluator-optimiser** pairs a generator with a critic in a loop, effective when clear evaluation criteria exist and iteration measurably improves the result (literary translation, a search that needs several rounds, code that must pass tests). The loop must have a **hard cap** and an objective stopping criterion, preferably something checkable (tests pass, a schema validates) rather than a model\'s opinion, because model critics can be lenient, repeat themselves, or reward their own style.',
        'All of these share the engineering requirements that decide whether a system is dependable. **State**: keep an explicit record of what has been done (inputs, intermediate outputs, decisions) so that a run can be inspected and resumed. **Checkpoints and idempotency**: persist progress after each step so that a failure at step 7 does not repeat steps 1 to 6 or repeat side effects. **Budgets**: cap steps, tokens, time and money per run, and alert on outliers. **Guardrails**: validate inputs and outputs (schema, policy, safety classifiers, regular expressions for secrets), ideally in parallel with the main work, and enforce permissions in code. **Human in the loop**: place review where errors are costly (approvals before sending, publishing or paying). And **observability**: trace every step with its prompt, output, tokens and latency, which the serving track develops. The arithmetic of **compounding error** is the reason to prefer short, checkable chains: if each step succeeds 95% of the time, a 10-step autonomous run succeeds about 60% of the time (0.95 to the power 10), so each step needs validation, retries or a human, not hope.',
      ],
      code: [
        {
          lang: 'python',
          file: 'durable_run.py',
          code: `import json
import time
from pathlib import Path


class Budget:
    def __init__(self, max_steps=20, max_usd=1.0, max_seconds=300):
        self.steps, self.usd, self.t0 = 0, 0.0, time.time()
        self.max_steps, self.max_usd, self.max_seconds = max_steps, max_usd, max_seconds

    def charge(self, usd: float):
        self.steps += 1; self.usd += usd
        if self.steps > self.max_steps or self.usd > self.max_usd or time.time() - self.t0 > self.max_seconds:
            raise RuntimeError(f"budget exceeded: {self.steps} steps, {self.usd:.2f} USD")       # fail loudly, never loop on


class Run:
    """A resumable workflow run: state is saved after every step, so a crash at step 7 resumes at step 7."""
    def __init__(self, run_id: str, root="runs"):
        self.path = Path(root) / f"{run_id}.json"
        self.path.parent.mkdir(exist_ok=True)
        self.state = json.loads(self.path.read_text()) if self.path.exists() else {"done": {}}

    def step(self, name: str, fn):
        if name in self.state["done"]:                              # already completed in an earlier attempt: reuse, do not repeat
            return self.state["done"][name]
        result = fn()
        self.state["done"][name] = result
        self.path.write_text(json.dumps(self.state))               # checkpoint BEFORE moving on
        return result


# usage sketch
# run = Run("ticket-8841"); budget = Budget()
# fields = run.step("extract", lambda: extract_ticket(llm, text))
# draft  = run.step("draft",   lambda: write_reply(llm, fields))
# run.step("approval", lambda: wait_for_human(draft))              # side effects only AFTER a recorded approval

print(round(0.95 ** 10, 3), "chance a 10-step run succeeds if each step is 95% reliable")           # 0.599`,
        },
      ],
      walkthrough: {
        title: 'Choosing a design for an expense-report assistant',
        steps: [
          '**Requirement:** employees forward receipts; the assistant extracts the data, checks it against policy, files the report and flags problems. First reaction: "build an agent with tools for OCR, policy lookup and the finance API".',
          '**Can you write down the steps?** Yes: extract fields, validate against the schema, look up the policy, decide approve, reject or escalate, file. That is a **workflow**, not an open-ended search, so you choose code-defined paths.',
          '**Design:** a chain. Step 1 extracts structured fields (the model-API lesson\'s validate-and-repair pattern). A gate checks the totals and rejects blurry receipts. Step 2 **routes**: meals, travel and equipment each have a different policy prompt, and an unknown category goes to a human. Step 3 runs two **parallel guardrails** (a duplicate-receipt check and a policy check) while step 4 drafts the filing.',
          '**Where autonomy might help:** unusual receipts with unclear categories. The team adds a small bounded agent for only that branch (three steps maximum, read-only tools, results always reviewed by a person) instead of making the whole system an agent.',
          '**Reliability:** each step is checkpointed with the receipt id as an idempotency key, so that a retry cannot file twice. A budget of 8 model calls and 0.20 USD caps each report, and the filing step requires a recorded approval for amounts above a threshold.',
          '**Measurement:** a labelled set of 100 past receipts gives field accuracy, correct routing and policy decisions. The workflow reaches 94% end-to-end, and the team compares an agent prototype on the same set: 91% accuracy, 4 times the cost and a wide spread in latency, so the workflow stays and the agent handles only the unclear branch.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read Anthropic\'s *Building effective agents* (read in full in the research for this path) and the `12-factor-agents` repository ([GitHub](https://github.com/humanlayer/12-factor-agents), verified to exist), which collects principles for reliable LLM applications. The Hugging Face agents course (`huggingface/agents-course`, verified to exist) and the framework documentation (LangGraph, OpenAI Agents SDK, Claude Agent SDK; not verified) show the same patterns in libraries. Chip Huyen\'s *AI Engineering* (paid) covers agents and their failure modes. The multi-agent lesson that follows examines when splitting work across several agents pays off and what it costs.',
      ],
    },
  ],
  takeaways: [
    'A workflow has code-defined paths; an agent lets the model decide the steps. Start with the simplest design that meets the requirement.',
    'If you can write the steps down, build a workflow: it is cheaper, faster, more predictable and easier to test.',
    'The core patterns are prompt chaining with gates, routing, parallelisation (sectioning and voting), orchestrator-workers and evaluator-optimiser with a hard cap.',
    'Errors compound: a 10-step run at 95% per step succeeds about 60% of the time, so validate steps, retry and add human review.',
    'Add state, checkpoints, idempotency, budgets, guardrails and tracing to any long-running LLM system.',
    'Write patterns by hand before adopting a framework, and adopt one deliberately for what it provides.',
  ],
  recall: [
    {
      prompt: 'What is the difference between a workflow and an agent?',
      answer: 'In a workflow your code defines the sequence of steps and the model fills in some of them; in an agent the model decides dynamically which steps and tools to use and when to stop.',
    },
    {
      prompt: 'When is an agent justified?',
      answer: 'When the steps cannot be listed in advance because they depend on what is discovered, and the extra cost, latency and unpredictability are acceptable and measured.',
    },
    {
      prompt: 'What is the purpose of a gate in a prompt chain?',
      answer: 'A programmatic check between steps that stops or retries early when an intermediate output is unacceptable, saving cost and preventing errors from propagating.',
    },
    {
      prompt: 'Why use a hard cap in an evaluator-optimiser loop?',
      answer: 'Model critics can loop forever or stay lenient or picky; a cap and a checkable stopping criterion bound cost and time.',
    },
    {
      prompt: 'What is compounding error and how is it handled?',
      answer: 'Per-step success rates multiply (0.95 to the 10th is about 60%); handle it with short chains, step validation, retries and human checkpoints.',
    },
  ],
  exercises: [
    {
      title: 'Build a workflow, then test whether an agent beats it',
      prompt:
        'Choose a task with identifiable steps (triage and reply to support emails, or process expense receipts). (1) Build it as a workflow with at least one gate, one routing step and one parallel check. (2) Add a `Run` checkpoint class and a `Budget`, and show that killing the process mid-run and restarting resumes without repeating completed steps. (3) Build an agent version with a tool loop for the same task. (4) Compare both on 30 labelled cases for accuracy, cost per case and latency spread. (5) Write a recommendation, including which part (if any) deserves autonomy.',
      hints: [
        'Use a FakeLLM to test the resume behaviour deterministically.',
        'Record tokens and wall time for every run; report the median and the 95th percentile, not only the mean.',
        'Make the gate an objective check (schema, arithmetic), not another model call.',
        'Count a run as failed if it exceeds the budget.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_resume.py',
          code: `from durable_run import Run

import tempfile

def test_resume_does_not_repeat_completed_steps():
    calls = {"extract": 0, "draft": 0}
    root = tempfile.mkdtemp()

    def extract():
        calls["extract"] += 1; return {"total": 120}
    def draft_fails():
        calls["draft"] += 1; raise RuntimeError("crash")
    def draft_ok():
        calls["draft"] += 1; return "reply text"

    run = Run("t1", root)
    run.step("extract", extract)
    try:
        run.step("draft", draft_fails)
    except RuntimeError:
        pass

    run2 = Run("t1", root)                         # a new process: state is read from disk
    run2.step("extract", extract)                  # reused from the checkpoint
    assert run2.step("draft", draft_ok) == "reply text"
    assert calls == {"extract": 1, "draft": 2}     # extraction was NOT repeated`,
        },
      ],
      explanation:
        'Checkpointing makes retries cheap and safe. The test proves the key property: after a crash, completed steps are reused and only the failed step runs again, which also prevents repeated side effects.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A checkpointed, budgeted workflow with gates, routing and parallel guardrails, an agent baseline on the same task, and a measured comparison with a written recommendation.',
    minutes: 150,
    steps: [
      'Pick the task and write 30 labelled cases with expected outcomes that can be checked by code.',
      'Implement the workflow with a gate, a router and two parallel checks, plus the Run and Budget classes and the resume test.',
      'Implement the agent version using your tool loop and the same tools.',
      'Run both on all cases, record accuracy, cost and latency (median and 95th percentile), and the number of budget failures.',
      'Write the recommendation and decide which single step, if any, should be given bounded autonomy.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A task always follows the same five steps: extract, validate, look up, decide, file. What should you build first?',
      [
        'A workflow with code-defined steps and gates',
        'An autonomous agent that plans its own steps each time',
        'A multi-agent system with one agent per step',
        'A single long prompt that asks for everything at once',
      ],
      0,
      'When the steps are known, code-defined paths are cheaper, faster and easier to test than an agent that rediscovers them every run.',
    ),
    q(
      'Predict the output',
      'A 10-step autonomous run has a 95% success rate at each step, independently. What is the approximate chance the whole run succeeds?',
      [
        'About 60 percent',
        'About 95 percent',
        'About 90 percent',
        'About 5 percent',
      ],
      0,
      'Probabilities multiply: 0.95 to the power 10 is about 0.599. This is why long chains need validation and human checkpoints.',
      `print(round(0.95 ** 10, 3))`,
    ),
    q(
      undefined,
      'Which pattern fits "send easy questions to a small cheap model and hard ones to a large model"?',
      [
        'Routing',
        'Voting',
        'Orchestrator-workers',
        'Evaluator-optimiser',
      ],
      0,
      'Routing classifies an input and directs it to a specialised handler or model.',
    ),
    q(
      'Spot the bug',
      'An evaluator-optimiser loop sometimes runs for dozens of rounds and the cost explodes. What is missing?',
      [
        'A hard cap on rounds and an objective stopping criterion',
        'A higher temperature for the generator so that drafts vary more',
        'A longer critic prompt so that the critic writes more detail',
        'A larger context window so that every draft fits in the prompt',
      ],
      0,
      'Without a cap, a critic that never says PASS keeps the loop running. A checkable criterion such as passing tests is better than a model\'s opinion.',
      `while True:\n    verdict = critic(draft)\n    if verdict == "PASS": break\n    draft = generator(draft, verdict)`,
    ),
    q(
      undefined,
      'What does checkpointing after every step give a long LLM workflow?',
      [
        'A crash resumes where it stopped, without repeating side effects',
        'A guarantee that every model answer in the workflow is correct',
        'A reduction in the price per token charged by the provider',
        'A way to avoid validating outputs because saved results are trusted',
      ],
      0,
      'Persisted state makes runs resumable and idempotent, which saves cost and prevents duplicated side effects such as sending a message twice.',
    ),
    q(
      undefined,
      'How does orchestrator-workers differ from parallelisation?',
      [
        'The subtasks are decided dynamically by a model, not known in advance',
        'The workers run one after the other, while parallel tasks never do',
        'It needs no model calls, since the orchestrator is only plain code',
        'It is limited to exactly three workers, whatever the task requires',
      ],
      0,
      'In parallelisation the subtasks are fixed in advance. An orchestrator decides them from the input, such as which files to change or which searches to run.',
    ),
  ],
};
