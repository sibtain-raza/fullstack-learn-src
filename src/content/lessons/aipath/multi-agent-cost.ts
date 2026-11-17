import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const multiAgentCost: LessonSource = {
  id: 'aip-multi-agent-cost',
  title: 'Multi-agent systems and the economics of agents: when more agents pay for themselves',
  level: 'Advanced',
  summary:
    'When splitting work across several model-driven agents helps and when it just multiplies cost, using the published account of Anthropic\'s multi-agent research system (about 15 times the tokens of a chat) as the main evidence; orchestrator and sub-agent design, handing work over with clear briefs, memory and shared state, failure modes, and a cost model you can compute before building.',
  objectives: [
    'Explain the lead-agent and sub-agent architecture and what problems it suits (breadth-first, parallelisable, context-hungry)',
    'Write sub-agent briefs that state objective, output format, tools and boundaries, and avoid duplicated work',
    'Estimate the token cost of agent designs and compare it with the value of the task',
    'Recognise failure modes (coordination overhead, error propagation, runaway spawning) and the controls that contain them',
  ],
  sections: [
    {
      heading: 'Why split work across agents, and what it costs',
      paragraphs: [
        'There are two honest reasons to use more than one agent. The first is **context isolation**: each sub-agent works in its own fresh context window, explores widely (reading dozens of pages or files), and returns only a short, condensed result to the lead agent, so the lead\'s window holds conclusions, not the raw material. That is the sub-agent technique of the context-engineering lesson turned into an architecture. The second is **parallelism**: independent branches of work run at the same time, reducing wall-clock time. These benefits are real for tasks that are **breadth-first** ("find all the board members of every company in this index"), **parallelisable** and **too large for one context**. They are weak for tasks that are **tightly interdependent** (most coding changes, where every edit depends on the others), because the agents spend their effort coordinating, and one agent\'s unseen change breaks another\'s assumption.',
        'The best published account of the economics comes from Anthropic\'s engineering post on how it built its multi-agent research system (read in full for the research behind this path). A **lead agent** analyses the question, writes a plan, and spawns several **sub-agents** that search in parallel and report back; a separate step handles citations. In the authors\' internal research evaluation, the multi-agent system with a stronger lead model and smaller sub-agents outperformed a single stronger agent by a wide margin (they report about 90% on their evaluation), and they found that token usage alone explained a large share of the performance difference in their browsing evaluation. The cost side is explicit: agents used about **4 times** the tokens of a chat interaction, and multi-agent systems about **15 times**. Their conclusion is the one to remember: multi-agent systems need tasks whose **value is high enough to pay for the extra tokens**, and they are a poor fit where agents must share a lot of context or have many dependencies. These figures are the authors\' measurements on their own system and tasks, not universal constants.',
        'So the decision is economic and empirical, not fashionable. Before building a multi-agent design, ask: does the task decompose into **mostly independent** parts? Is the work **breadth-heavy**? Would a single agent\'s context overflow? Is the answer **worth** roughly an order of magnitude more tokens (research reports for analysts, yes; routine customer replies, no)? If the answers are mixed, try the cheaper design first: a workflow, or a single agent with good tools and context management, and **measure** whether adding agents improves the result on your evaluation set enough to justify the cost. Many "multi-agent" demos are a single task wearing several role-play prompts (a "manager", a "coder", a "tester") that add tokens and handoffs without adding real parallelism or isolation.',
      ],
      code: [
        {
          lang: 'python',
          file: 'cost_model.py',
          code: `from dataclasses import dataclass


@dataclass
class Design:
    name: str
    llm_calls: int
    avg_input_tokens: int
    avg_output_tokens: int


def cost_usd(d: Design, price_in_per_m: float, price_out_per_m: float) -> float:
    return d.llm_calls * (d.avg_input_tokens * price_in_per_m + d.avg_output_tokens * price_out_per_m) / 1e6


# ILLUSTRATIVE numbers, not measurements: replace with your own traces and your provider's current prices
PRICES = (3.0, 15.0)            # dollars per million input / output tokens
designs = [
    Design("single call + retrieval", llm_calls=1, avg_input_tokens=6_000, avg_output_tokens=500),
    Design("workflow (5 steps)", llm_calls=5, avg_input_tokens=3_000, avg_output_tokens=400),
    Design("single agent (12 steps, history grows)", llm_calls=12, avg_input_tokens=18_000, avg_output_tokens=600),
    Design("lead + 5 sub-agents (each ~10 steps)", llm_calls=55, avg_input_tokens=14_000, avg_output_tokens=600),
]
value_per_task_usd = 40.0        # what a good answer is worth to the business: the number most teams forget to estimate

for d in designs:
    c = cost_usd(d, *PRICES)
    print(f"{d.name:42s} \${c:7.3f} per task | {c / value_per_task_usd:6.1%} of task value | per 10,000 tasks: \${c * 10_000:,.0f}")

# The point is the shape: cost grows with calls AND with context size per call (history is resent), so agent designs
# cost orders of magnitude more than a single call. Is the accuracy gain worth it? That is an evaluation question, not a design preference.`,
        },
      ],
    },
    {
      heading: 'Designing the lead and the sub-agents',
      paragraphs: [
        'The lead agent\'s job is **decomposition and delegation**, and its most important output is the **brief** it hands each sub-agent, because a sub-agent starts with an empty context and knows only what the brief says. Anthropic\'s account reports early failures from vague briefs: with an instruction as short as "research the semiconductor shortage", sub-agents duplicated each other\'s work or searched for the wrong thing. A good brief states the **objective**, the **output format** (a list of facts with source urls, under 300 words), **which tools and sources** to prefer, and the **task boundaries** (what others are covering, so as not to overlap), and gives guidance on **effort** ("a simple fact-check needs three to ten tool calls; a comparison may need more"). The same post describes embedding **scaling rules** in the prompt, since models otherwise tend to over-invest in simple queries.',
        '**Shared state and memory.** Sub-agents return **summaries**; the lead keeps the plan. For long tasks, save the plan and findings to **external storage** (a file, a database) so that they survive a context reset, and let sub-agents write artifacts to storage and return references instead of copying large outputs through the lead (a game of "telephone" loses information and costs tokens). Give the lead a way to **check** results: a verification step (a separate citation or fact check), or cross-checking the claims of different sub-agents, since a sub-agent that reports "no results found" may simply have searched badly. **Tools** matter even more than in a single agent: tool descriptions must be distinct (the previous lesson), and sub-agents should get only the tools they need.',
        '**Failure modes and controls.** Coordination overhead (agents waiting on, duplicating or contradicting one another); **error propagation** (a wrong early finding is passed to later steps as fact); **runaway spawning** (the lead creates fifty sub-agents for a simple question); **endless searching** for a source that does not exist; **source bias** (favouring search-engine-optimised pages over authoritative ones, which the Anthropic authors noted and addressed with prompt heuristics); and the **stateful-error** problem, where small failures in a long run compound and are expensive to reproduce. Controls: hard limits on the number of sub-agents and steps, a total budget, explicit effort guidance, **checkpoints** so that a failed run resumes (the previous lesson), full **tracing** (so you can see each agent\'s decisions without needing to read private conversations), a regular **evaluation set** (the authors started with about 20 representative queries, enough to see large effects early, then added model-graded and human evaluation), and **rainbow deployments** (gradually shifting traffic) because agents mid-run cannot be restarted when you push a prompt change.',
      ],
      code: [
        {
          lang: 'python',
          file: 'lead_subagents.py',
          code: `import json
from concurrent.futures import ThreadPoolExecutor

BRIEF = """You are a research sub-agent. You have an empty context: everything you need is below.

OBJECTIVE: {objective}
OUTPUT FORMAT: a JSON list of at most 8 objects {{"claim": str, "source_url": str, "confidence": "high"|"medium"|"low"}}.
SOURCES: prefer primary sources (official documents, papers, company filings) over summaries and blogs.
BOUNDARIES: other agents are covering: {others}. Do NOT research those.
EFFORT: this is a {effort} task. Stop when you have enough evidence; do not keep searching for completeness.
"""


def plan(llm, question: str, max_subagents: int = 5) -> list[dict]:
    """The lead decomposes the question. Hard cap on the number of subtasks, enforced in CODE."""
    out = llm.complete([{"role": "user", "content":
        f"Split this research question into at most {max_subagents} independent subtopics. "
        f'Reply with JSON: [{{"objective": str, "effort": "simple"|"moderate"|"deep"}}].\\n\\n{question}'}], max_tokens=600).text
    return json.loads(out)[:max_subagents]


def research(llm, subagent_llm, question: str) -> str:
    tasks = plan(llm, question)
    def run_one(i_task):
        i, task = i_task
        others = "; ".join(t["objective"] for j, t in enumerate(tasks) if j != i)
        return subagent_llm.complete([{"role": "user", "content": BRIEF.format(objective=task["objective"], others=others, effort=task["effort"])}],
                                     max_tokens=900).text
    with ThreadPoolExecutor(max_workers=len(tasks)) as pool:
        findings = list(pool.map(run_one, enumerate(tasks)))              # sub-agents run in isolated contexts, in parallel
    # the lead sees only condensed findings, never the sub-agents' raw exploration
    return llm.complete([{"role": "user", "content":
        "Write a cited report from these findings. Flag claims that conflict.\\n\\n" + "\\n\\n".join(findings)}], max_tokens=1500).text`,
        },
      ],
      walkthrough: {
        title: 'Deciding whether a research assistant should be multi-agent',
        steps: [
          'An analyst team wants a tool that answers questions like "which listed Indian EV companies have announced battery cell plants, and at what capacity?" in under ten minutes. The first idea is a lead plus five sub-agents.',
          '**Test the fit.** The question is breadth-first (many companies), mostly independent (each company can be researched alone), and too big for one context (dozens of filings and articles). It is valuable (an analyst hour costs far more than a few dollars of tokens). This matches the profile where the published account saw gains.',
          '**Baseline first.** The team builds a single agent with a search tool and measures it on 20 representative questions with expected facts, scoring recall of facts, citation accuracy and source quality. It scores 52% on facts and often stops after covering a handful of companies.',
          '**Multi-agent version.** The lead plans up to six subtopics with briefs (objective, output format, boundaries, effort), sub-agents run in parallel with a smaller, cheaper model, and a verification step checks citations. Facts recall rises to 78% and wall-clock time falls from fourteen minutes to five.',
          '**Cost check.** Tokens per question rise from about 150,000 to about 1.4 million (about nine times), costing roughly 4 dollars per question at the assumed prices. The team compares that with the analyst time saved and decides it pays for deep questions, but routes simple lookups to the cheap single-agent path using a classifier (the routing pattern).',
          '**Controls.** A cap of six sub-agents and 25 steps each, a per-question budget, tracing of every sub-agent, checkpoints, and a nightly run of the 20-question set before any prompt change goes live. They also record the cases where sub-agents duplicated work, and fix those by sharpening the boundaries in the brief.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Measure the single agent first',
        body: 'Build the simplest version that could work, evaluate it, and add agents only where the evaluation shows a gap that parallelism or context isolation would close. Then compute the cost per task and compare it with what a good answer is worth.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The primary source for this lesson is Anthropic\'s engineering post on its multi-agent research system (read in full in the research for this path, which is also where the 4 times and 15 times token figures come from). Pair it with *Building effective agents* and *Effective context engineering* from the same engineering blog. Cognition\'s post "Don\'t Build Multi-Agents" argues the opposite view for tightly coupled tasks such as coding (I did not read it in this research, so check it directly and weigh both). The `12-factor-agents` repository (verified to exist) and the Hugging Face agents course (verified to exist) cover practical agent design. For production practice, see the next lesson\'s case studies.',
      ],
    },
  ],
  takeaways: [
    'Multi-agent designs help for breadth-first, parallelisable tasks too large for one context, by isolating contexts and running work in parallel.',
    'They cost a lot: Anthropic reports about 4 times the tokens of chat for agents and about 15 times for multi-agent systems, so the task value must justify it.',
    'They are a poor fit for tightly interdependent work such as most coding changes, where agents must share lots of context.',
    'Sub-agents start empty: briefs must state objective, output format, sources, boundaries and effort.',
    'Contain the risks with caps on agents and steps, budgets, checkpoints, tracing, external state and a regular evaluation set.',
    'Measure a single agent or a workflow first, then add agents only where the data shows a gain worth the cost.',
  ],
  recall: [
    {
      prompt: 'What are the two main benefits of sub-agents?',
      answer: 'Context isolation (each explores in its own window and returns a short summary) and parallelism (independent work runs at once).',
    },
    {
      prompt: 'What token multipliers did Anthropic report for agents and multi-agent systems?',
      answer: 'About 4 times a chat interaction for agents and about 15 times for multi-agent systems, measured on its own research system.',
    },
    {
      prompt: 'What should a sub-agent brief contain?',
      answer: 'Objective, output format, preferred tools and sources, task boundaries (what other agents cover), and guidance on how much effort to spend.',
    },
    {
      prompt: 'Which tasks are a poor fit for multi-agent designs?',
      answer: 'Tightly interdependent tasks that need much shared context, such as most coding changes, and tasks whose value is too low to justify the extra tokens.',
    },
    {
      prompt: 'Name controls that contain multi-agent failure modes.',
      answer: 'Caps on sub-agents and steps, per-run budgets, effort guidance in prompts, checkpoints, tracing, external storage of state, and an evaluation set run before changes.',
    },
  ],
  exercises: [
    {
      title: 'Compare single-agent and multi-agent designs on cost and quality',
      prompt:
        '(1) Choose a breadth-first research task (for example, summarising the pricing of ten SaaS tools from their public pages) and write 15 questions with expected facts. (2) Build a single agent with a search or fetch tool (a stub is acceptable) and measure fact recall and tokens. (3) Build the lead and sub-agent version with proper briefs and a cap on sub-agents. (4) Use the cost model to compute cost per question for both, and measure wall-clock time. (5) Introduce one deliberately vague brief and show the duplicated work it causes, then fix it. (6) Decide, with numbers, which design to ship, and for which kinds of question.',
      hints: [
        'Record input and output tokens per call in a trace and sum them per question.',
        'Use the same total tool budget for both designs when comparing quality.',
        'Score duplication by counting overlapping claims across sub-agent outputs.',
        'Express cost as a fraction of the value of a good answer, not only in dollars.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'compare.py',
          code: `def duplication(findings: list[list[dict]]) -> float:
    """Fraction of claims that appear in more than one sub-agent's output (rough: exact text match after lowercasing)."""
    seen, dup, total = {}, 0, 0
    for i, claims in enumerate(findings):
        for c in claims:
            key = c["claim"].strip().lower()
            total += 1
            if key in seen and seen[key] != i:
                dup += 1
            seen.setdefault(key, i)
    return dup / total if total else 0.0

def fact_recall(answer: str, expected: list[str]) -> float:
    return sum(f.lower() in answer.lower() for f in expected) / len(expected)

# For each design: run all 15 questions, then report
#   mean fact_recall, median and p95 latency, tokens per question, cost per question (cost_usd), duplication (multi-agent only).
# Ship the multi-agent path only for questions where its recall gain per extra dollar clears the value of a better answer.`,
        },
      ],
      explanation:
        'The comparison needs the same questions, a fixed scoring rule and recorded tokens for each design. Duplication shows whether the briefs are doing their job, and the cost-per-value framing turns a design preference into a decision.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A single-agent baseline and a lead plus sub-agents system on a breadth-first task, evaluated for fact recall, cost, latency and duplication, with a routing rule for which questions use which design.',
    minutes: 150,
    steps: [
      'Write the 15 questions and expected facts. Build the single-agent baseline with a bounded loop and trace tokens.',
      'Implement `plan`, briefs and parallel sub-agents with a cap, plus a final synthesis step. Trace tokens per agent.',
      'Run both designs, compute recall, cost per question with the cost model, latency, and duplication.',
      'Deliberately weaken one brief, measure the duplication, and repair it. Record the before and after.',
      'Write a short decision memo: when to use each design, the cap values, the budget per run and what evaluation runs before prompt changes.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which task profile is best suited to a multi-agent design?',
      [
        'Breadth-first work that splits into independent parts and exceeds one context window',
        'A tightly coupled refactor where every edit depends on all of the others',
        'A one-line classification that a single call answers correctly in a second',
        'A task with low value per answer and a very strict cost ceiling per request',
      ],
      0,
      'Isolation and parallelism pay off for breadth-first, separable, context-hungry tasks. Interdependent or low-value tasks do not justify the overhead.',
    ),
    q(
      'Predict the output',
      'A chat answer uses 10,000 tokens. Using the reported ratio of about 15 times for a multi-agent system, roughly how many tokens would the same question use?',
      [
        'About 150,000 tokens',
        'About 15,000 tokens',
        'About 1,500 tokens',
        'About 1,500,000 tokens',
      ],
      0,
      '10,000 multiplied by 15 is 150,000. The ratio is Anthropic\'s measurement on its own system, so use your own traces for real estimates.',
      `print(10_000 * 15)`,
    ),
    q(
      'Spot the bug',
      'Several sub-agents return overlapping results and miss an important subtopic. The brief given to each was "research the topic". What is wrong?',
      [
        'The brief has no objective, boundaries or output format, and the sub-agent starts with an empty context',
        'The sub-agents ran in parallel, which always causes them to repeat each other\'s work',
        'The sub-agents were given too few tools, so every one of them searched in the same way',
        'The lead used a larger model, which makes sub-agents imitate its search behaviour',
      ],
      0,
      'A sub-agent knows only what the brief says. Without a specific objective, an output format and boundaries, work overlaps and gaps appear.',
      `subagent.run("research the topic")`,
    ),
    q(
      'Which is better',
      'You are considering a multi-agent design for a customer-reply task that costs a cent as a single call. What should you do first?',
      [
        'Measure the single-call or workflow baseline and compare the cost per task with the value of a better answer',
        'Build the multi-agent system first, since it is certain to improve the reply quality',
        'Add more agents until the cost per task is as high as the cost of a human reply',
        'Skip the evaluation, because multi-agent systems always beat the simpler designs',
      ],
      0,
      'Multi-agent designs multiply cost. For low-value tasks the baseline is usually the right answer unless measurements show a gain worth paying for.',
    ),
    q(
      undefined,
      'Why have sub-agents save large outputs to storage and return references instead of copying them through the lead agent?',
      [
        'It avoids losing information and wasting tokens in a chain of copies',
        'It lets the sub-agents ignore the brief that the lead gave them',
        'It makes the lead agent unable to read the findings, which saves cost',
        'It removes the need for any budgets, since stored files are free of charge',
      ],
      0,
      'Passing large outputs through several contexts is lossy and costly. Artifacts in storage with short references keep the lead\'s context small.',
    ),
    q(
      undefined,
      'Which control most directly prevents a lead agent from spawning fifty sub-agents for a trivial question?',
      [
        'A hard cap on sub-agents enforced in code, plus effort guidance in the prompt',
        'A polite request in the prompt that asks the lead to use as few agents as it can',
        'A higher temperature so that the lead plans a smaller number of subtopics',
        'A longer final answer limit so that all fifty reports can be included at the end',
      ],
      0,
      'Limits enforced in code cannot be talked around by the model. Prompt guidance about effort helps it choose sensibly within the cap.',
    ),
  ],
};
