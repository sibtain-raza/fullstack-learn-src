import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const portfolioReadme: LessonSource = {
  id: 'aip-portfolio-readme',
  title: 'Portfolio and README: showing evidence of engineering, not another chatbot demo',
  level: 'Intermediate',
  summary:
    'How to turn the capstone projects into evidence a hiring team can trust: choosing projects that show evaluation, cost and failure handling, structuring a repository, writing a README that leads with results and honest limitations, building a small reproducible evaluation harness and report, a short architecture note, how to talk about the project in an interview, and what to avoid.',
  objectives: [
    'Choose and scope portfolio projects that demonstrate evaluation, operations and judgement',
    'Structure a repository with a reproducible evaluation harness, results table and cost and latency report',
    'Write a README that leads with the problem, results, method and honest limitations',
    'Explain a project in an interview using the framework: problem, design, evaluation, failures, trade-offs, next steps',
  ],
  sections: [
    {
      heading: 'What reviewers look for, and what saturates',
      paragraphs: [
        'A portfolio project is a **work sample**. A reviewer, who may spend three minutes on your repository before an interview, is asking: can this person build something that works, measure whether it works, and reason about its limits? The most common project, a chatbot that answers questions about an uploaded PDF, shows that you can call an API and has become so common that it distinguishes nobody. Practitioner articles on AI engineering projects that get people hired (located by search for this path, not read in full, and without hiring-manager data to confirm them) make the same point: projects stand out when they show **evaluation, cost and latency awareness, failure handling and deployment**, not when they show a longer feature list. That is consistent with what the earlier tracks emphasise, so the capstones of this path are built around those habits.',
        'Choose a project that has a **real, narrow problem** and a **measurable outcome**. Good candidates, each of which the capstone section of this path expands: **fix a broken RAG system** (start with a deliberately weak baseline, diagnose with retrieval metrics, improve with hybrid search, reranking and contextual chunking, and show the before and after numbers); a **prompt-injection test range** for an agent with tools (attacks, outcome-based assertions, defences, a CI gate); **text-to-SQL with a golden set** (execution accuracy, safe execution, error classes); a **cost and latency frontier** comparing a hosted API with a self-hosted model across quality, price and speed; and a **fine-tuning ablation** (SFT then preference tuning on a small model with a proper evaluation). Notice what they have in common: a baseline, a measured improvement, a written analysis and reproducibility, which together show engineering judgement that a demo cannot.',
        'Whatever you choose, aim for **depth over breadth**: two or three projects that you can discuss for twenty minutes are worth more than ten shallow ones. Pick at least one that **touches your domain** (finance, e-commerce, health, a regional-language problem) because domain insight is a differentiator that others cannot copy from a tutorial. Prefer **open data** or data you generate, never data that is confidential to a past employer, and respect licences and terms of service of anything you scrape or fine-tune on. Be honest about what is yours: if you built on a tutorial or an open repository, say so and state clearly what you added.',
      ],
    },
    {
      heading: 'Repository structure and the README',
      paragraphs: [
        'A reviewer should be able to understand and re-run your work from the repository alone. A sensible layout: `README.md` (the entry point, described below); `docs/architecture.md` (a one-page design note with a diagram, decisions and alternatives); `src/` (the application code, with the thin `LLM` interface and a fake for tests); `evals/` (the golden set as JSONL, the harness, thresholds, and a script that regenerates the results table); `reports/` (the results table, charts, and the cost and latency report with dates and model versions); `tests/` (unit tests using the fake model and the safety checks); `Makefile` or a short script with commands such as `make test`, `make eval`, `make demo`; a locked dependency file and a `.env.example` listing required variables (never commit keys); and a `LICENSE`. Keep **commit history honest and readable**: small commits with meaningful messages show how you work.',
        'The **README** is the most-read file, so it should **lead with results**. A structure that works: (1) one sentence on the problem and who it is for; (2) a **results table** near the top (baseline versus final: retrieval recall at 4, answer correctness, hard-gate pass, cost per 1,000 requests, p95 latency), with the date and model versions; (3) a short **demo** (a gif or a few commands) so a reader sees it work in a minute; (4) **how it works** in a few paragraphs with the architecture diagram; (5) **evaluation**: the dataset (size, how built, what it excludes), metrics, judges and how they were validated, and how to reproduce the numbers; (6) **what went wrong and what I learned**: three real failures you found in error analysis and how you fixed them, which is the most convincing section; (7) **limitations and risks**: be candid (small evaluation set, one language, no load test beyond 32 concurrent users, injection defences tested only against the range); (8) **cost and how to run**: setup steps, required keys, estimated cost of a full evaluation run; (9) **next steps**. Avoid unverifiable superlatives ("state of the art", "99% accurate") and vague claims; every number should link to a script or a report that produces it.',
        'Make the **evaluation reproducible and cheap**: cache model responses so that reviewers can re-run the harness without keys and see the same numbers (store the cache or recorded outputs in the repository with a note), provide a small mode that runs in a couple of minutes, and print a **results table** in the same format as the README. A short **architecture note** records the decisions: what you chose, what you rejected and why, what you would measure to revisit. For a deployed demo, host a small version (a free or low-cost tier, with a spend cap and rate limits, and no personal data), and say what it is: a live link that fails on first click hurts more than none, so test it from a fresh browser and keep a recorded video as a fallback.',
        '**Talking about it.** In an interview you will be asked to walk through the project. A structure that mirrors the design framework: the **problem** and why it was worth solving; the **baseline** and its measured weakness; the **design** and the alternatives you rejected; the **evaluation** (what set, what metrics, how you validated a judge); the **failures** you found and the fixes, with numbers; the **cost and latency** results; the **trade-offs and limitations**; and **what you would do next with more time or data**. Expect probing questions: "why this chunk size", "how do you know the judge is reliable", "what happens when the provider changes the model", "what would break at 100 times the traffic". Answers that refer to specific measurements from your repository are far more credible than general statements, which is the main reason to keep a real evaluation harness. Never claim work you cannot explain, and be ready to say "I did not test that, and this is how I would".',
      ],
      code: [
        {
          lang: 'markdown',
          file: 'README.md',
          code: `# Fixing a broken RAG assistant: from 61% to 88% recall on HR policy questions

A support-style assistant over 120 public HR-policy documents. I started with a deliberately naive pipeline,
diagnosed its failures with retrieval metrics and error analysis, and improved it step by step, measuring each change.

## Results (model: <name and version>, run on <date>, 60 labelled questions, 3 repeats)

| Version | Recall@4 | MRR | Answer correct (judge, validated) | Hard gates | p95 latency | Cost / 1k questions |
|---|---|---|---|---|---|---|
| v0 naive dense retrieval | 61% | 0.44 | 58% | fail (permissions) | 1.4 s | $6.10 |
| v1 + hybrid search (BM25 + RRF) | 74% | 0.55 | 69% | fail | 1.4 s | $6.10 |
| v2 + reranker | 83% | 0.71 | 78% | pass | 1.7 s | $6.40 |
| v3 + contextual chunks, 4 passages | 88% | 0.77 | 84% | pass | 1.6 s | $4.20 |

Reproduce: \`make eval\` (uses recorded model responses, no API key, about 2 minutes). Fresh run: \`make eval-live\` (about $3).

## What went wrong, and what I learned
1. Identifier questions ("policy HR-204") failed under dense search: recall 35%. BM25 fixed it (see \`reports/error_analysis.md\`).
2. The exception chunk lost its heading context, so refund questions missed it. Heading-path chunking fixed it.
3. v0 leaked a restricted document to the wrong user group: I added permission filtering at retrieval and a hard-gate test.

## How it works
(diagram) ingestion -> chunking with heading paths -> hybrid index -> rerank -> grounded answer with citations -> traces.
Design decisions and rejected alternatives: \`docs/architecture.md\`.

## Evaluation
60 questions I wrote from the documents, stratified by type (factual, identifier, exception, unanswerable, permission); gold chunk ids;
a faithfulness judge validated on 80 hand labels (TPR 0.93, TNR 0.88). Limits: English only, small set, synthetic share about 40%.

## Limitations and risks
No load test beyond 32 concurrent requests. Prompt-injection defences tested only against my 20-case range. Prices and model version change often.

## Run it
\`cp .env.example .env\`, then \`make setup test demo\`. Estimated cost of a full live evaluation: about $3.

## Next steps
Evaluate a fine-tuned reranker; add Hindi questions; add a production-style trace dashboard.`,
        },
        {
          lang: 'python',
          file: 'evals/report.py',
          code: `import json
from pathlib import Path


def results_table(runs: dict[str, dict]) -> str:
    """runs: {"v0 naive": {"recall4": .61, "mrr": .44, "correct": .58, "hard_gates": False, "p95_s": 1.4, "usd_per_1k": 6.1}, ...}
    Generates the markdown table for the README, so the numbers in the README can never drift from the code that produced them."""
    head = "| Version | Recall@4 | MRR | Answer correct | Hard gates | p95 latency | Cost / 1k |\\n|---|---|---|---|---|---|---|\\n"
    rows = []
    for name, r in runs.items():
        rows.append(f"| {name} | {r['recall4']:.0%} | {r['mrr']:.2f} | {r['correct']:.0%} | "
                    f"{'pass' if r['hard_gates'] else 'fail'} | {r['p95_s']:.1f} s | \${r['usd_per_1k']:.2f} |")
    return head + "\\n".join(rows)


def write_report(runs: dict, path: str = "reports/results.md", meta: dict | None = None) -> None:
    Path(path).parent.mkdir(exist_ok=True)
    meta_line = " | ".join(f"{k}: {v}" for k, v in (meta or {}).items())          # model version, date, number of questions, repeats
    Path(path).write_text(f"{meta_line}\\n\\n{results_table(runs)}\\n")`,
        },
      ],
      walkthrough: {
        title: 'Turning a weekend project into a convincing portfolio piece',
        steps: [
          '**Start state:** a repository with a Streamlit chat over uploaded PDFs, no tests, no README beyond "run the app", and a screenshot. It works on the author\'s three demo files and fails on anything else.',
          '**Pick a narrow problem:** "answer questions over public HR policy documents with citations". They collect 120 documents, write 60 labelled questions across five types and record the first baseline (recall 61%).',
          '**Add evidence:** error analysis on 40 traces gives three failure causes. Each fix is one commit with the metric before and after in the message. The harness caches model responses, so every table row can be reproduced without a key.',
          '**Add the missing engineering:** a thin `LLM` interface with a fake for tests, a permission filter with a hard-gate test, a cost and latency report from a 32-concurrency load test, and an `architecture.md` with two rejected alternatives and when they would be reconsidered.',
          '**Write the README last,** top-down: results table first, then what went wrong, then how to run. Every number links to a generating script. A reviewer sees in thirty seconds what was built, how well it works and what was learned.',
          '**Prepare the talk:** a ten-minute walkthrough following problem, baseline, design, evaluation, failures, cost, trade-offs and next steps, with answers prepared for "why this chunk size", "how reliable is the judge" and "what breaks at 100 times the traffic". They rehearse once with a friend who asks follow-ups.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Do not claim what you cannot explain',
        body: 'Every claim in your README is a possible interview question. Remove numbers that you cannot reproduce, say what you did not test, and credit the code and ideas that came from others.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The practitioner articles on AI engineering projects (for example the Towards AI piece on projects that get you hired and FACE Prep\'s guide to explaining a RAG project in an interview, both located by search in this research and not read in full, with no hiring-manager data behind them) are a starting point, read critically. Study well-regarded open repositories for structure: the LLM Engineer\'s Handbook (`PacktPublishing/LLM-Engineers-Handbook`), Made With ML and MLOps Zoomcamp (all verified to exist) show end-to-end layouts, though each has its own bias. The capstone projects that follow in this path give you five concrete briefs with acceptance criteria. Use them, adapt them to your domain, and finish at least two.',
      ],
    },
  ],
  takeaways: [
    'A portfolio project is a work sample; evaluation, cost, failure handling and honest limits distinguish it from another PDF chatbot.',
    'Choose a narrow real problem with a measurable outcome, a baseline and a written analysis; depth beats breadth.',
    'Structure the repository so that tests, evaluation and results are reproducible, with a fake model, cached responses and a locked environment.',
    'Write the README to lead with results, then what went wrong and what you learned, then limitations, with every number traceable to a script.',
    'Keep an architecture note recording decisions, rejected alternatives and what you would measure to revisit them.',
    'In interviews, walk through problem, baseline, design, evaluation, failures, cost and trade-offs, and never claim what you cannot explain.',
  ],
  recall: [
    {
      prompt: 'Why is a PDF chatbot a weak portfolio project?',
      answer: 'It is so common that it distinguishes nobody and usually shows no evaluation, cost awareness or failure handling.',
    },
    {
      prompt: 'What should a README lead with?',
      answer: 'The problem and a results table (baseline versus final with model versions and dates), followed by a demo, the design, evaluation, failures learned, limitations and how to run.',
    },
    {
      prompt: 'How do you make an evaluation reproducible for reviewers?',
      answer: 'Cache or record model responses, provide a fast mode that needs no key, lock dependencies and generate the results table from a script.',
    },
    {
      prompt: 'Which README section is the most convincing and why?',
      answer: 'What went wrong and what I learned, because real failures with fixes and numbers show engineering judgement.',
    },
    {
      prompt: 'How should you structure an interview walkthrough of a project?',
      answer: 'Problem, baseline, design and rejected alternatives, evaluation, failures and fixes, cost and latency, trade-offs and limitations, then next steps.',
    },
  ],
  exercises: [
    {
      title: 'Package one capstone as a portfolio piece',
      prompt:
        'Take one project from this path (or your own) and: (1) restructure the repository as described, with `src`, `evals`, `reports`, `tests`, `docs` and a Makefile. (2) Add a fake LLM and make `make test` pass with no network. (3) Add cached responses so that `make eval` reproduces your results table without keys. (4) Generate the README results table with `results_table`. (5) Write the README with all nine sections, including three real failures and honest limitations. (6) Write `docs/architecture.md` with two rejected alternatives. (7) Ask a friend to clone the repo on a fresh machine and follow the README; fix every problem they hit. (8) Rehearse a ten-minute walkthrough.',
      hints: [
        'Test the README commands in a fresh virtual environment or container.',
        'Put the date and model version next to every results table.',
        'Remove any claim in the README that no script reproduces.',
        'Keep secrets out of the history; check with a secret scanner before pushing.',
      ],
      solution: [
        {
          lang: 'bash',
          file: 'Makefile',
          code: `.PHONY: setup test eval eval-live demo

setup:
	python -m venv .venv && . .venv/bin/activate && pip install -r requirements.lock

test:                     # unit tests use the FakeLLM: no network, no keys
	pytest -q

eval:                     # replays recorded model responses: same numbers, no keys, about 2 minutes
	python -m evals.run --replay evals/recorded.jsonl --report reports/results.md

eval-live:                # fresh run against the real model (costs money, so state the estimate in the README)
	python -m evals.run --live --report reports/results-live.md

demo:
	python -m src.app`,
        },
      ],
      explanation:
        'A Makefile with a keyless replay mode lets a reviewer verify your numbers in minutes, which is stronger evidence than any screenshot.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'One capstone packaged as a portfolio repository with tests, a keyless reproducible evaluation, a generated results table, an honest README and architecture note, validated by an outsider cloning it fresh, plus a rehearsed ten-minute walkthrough.',
    minutes: 240,
    steps: [
      'Restructure the repository and add the Makefile, the fake model and the locked dependency file.',
      'Record model responses and implement the replay mode so that results reproduce without keys.',
      'Generate the results table and write the README and the architecture note.',
      'Have someone else clone the repository on a clean machine and follow the README; record and fix every obstacle.',
      'Rehearse the walkthrough, including five hard questions, and refine the README with anything that you could not answer.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which README opening is most persuasive to a reviewer with three minutes?',
      [
        'The problem and a results table comparing baseline with final',
        'A long list of every library the project imports',
        'A picture of the chat interface and a motivational quote',
        'A paragraph on how many hours the project took to build',
      ],
      0,
      'Results against a baseline show impact and rigour immediately, which a feature list or a screenshot cannot.',
    ),
    q(
      'Spot the bug',
      'A README says "state-of-the-art, 99% accurate" with no dataset, script or date. What is wrong?',
      [
        'The claims cannot be checked or reproduced, so they weaken credibility',
        'The README should say 100% accurate to match the confidence of the claim',
        'Superlatives are required by every hiring manager in the first line',
        'Dates in a README are forbidden because they make the file longer',
      ],
      0,
      'Unverifiable claims invite doubt. Every number should link to a script, dataset and model version.',
      `# MyProject\\nState-of-the-art RAG, 99% accurate!`,
    ),
    q(
      'Which is better',
      'A reviewer has no API key. How can the repository still let them verify your results?',
      [
        'Provide recorded responses and a replay mode that reproduces the table',
        'Ask them to request a key and pay for a full live run themselves',
        'Show only a screenshot of the table that was made on your laptop',
        'Remove the evaluation folder so that nothing needs to be verified',
      ],
      0,
      'A keyless replay mode turns your claims into something that a reviewer can check in minutes.',
    ),
    q(
      undefined,
      'Which section of a project README best shows engineering judgement?',
      [
        'Real failures with fixes and measured effects',
        'A list of technologies that were considered but never used',
        'A summary of the tutorial that the project was based on',
        'A description of the colour scheme chosen for the interface',
      ],
      0,
      'Concrete failures and fixes with numbers show how you diagnose and improve systems.',
    ),
    q(
      undefined,
      'An interviewer asks how reliable your LLM judge is. What is the strongest answer?',
      [
        'Cite its TPR and TNR against hand labels, and bias checks',
        'Say that the judge is a very large model, so it must be reliable',
        'Say that the judge agrees with itself when it is run several times',
        'Say that nobody has ever reported a problem with the judge scores',
      ],
      0,
      'Validation against human labels with error rates is the evidence that a judge deserves trust.',
    ),
    q(
      undefined,
      'Why should the project include a thin LLM interface with a fake model?',
      [
        'Tests and the replay mode can run without network access or keys',
        'It makes the real model produce more accurate answers in the demo',
        'It lets you avoid writing any evaluation code for the project',
        'It hides the model name so that reviewers cannot judge the quality',
      ],
      0,
      'The interface isolates the model, so unit tests, offline evaluation and model swaps are straightforward.',
    ),
  ],
};
