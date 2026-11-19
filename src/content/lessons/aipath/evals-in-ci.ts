import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const evalsInCi: LessonSource = {
  id: 'aip-evals-in-ci',
  title: 'Evals in CI: regression tests for prompts, models and retrieval changes',
  level: 'Advanced',
  summary:
    'How to turn the golden set into an automated gate: what to run on every pull request versus nightly, thresholds and noise handling for stochastic outputs, snapshotting results for diffs, caching and cost control, what promptfoo-style declarative suites look like, model-upgrade rehearsals, and production monitoring that feeds failures back into the set.',
  objectives: [
    'Design a CI eval pipeline with fast per-PR checks and larger scheduled runs',
    'Set pass thresholds that tolerate noise but catch regressions, using repeats and per-category gates',
    'Control cost and flakiness with caching, sampling, fixed seeds where supported, and cheap checks first',
    'Rehearse model upgrades and connect production monitoring back to the eval set',
  ],
  sections: [
    {
      heading: 'Making evaluation a gate, not a ritual',
      paragraphs: [
        'An evaluation that someone must remember to run will be skipped the week of a deadline. The remedy is the same as for unit tests: run it **automatically on every change that can affect behaviour**. In LLM applications that includes more than code: a **prompt edit**, a **model or version change**, a **chunking or retrieval setting**, a **tool description**, a **temperature** change, or an update to the **knowledge base**. A pipeline that triggers on those paths (the prompts folder, the config file, the index build script) gives each change a measured verdict before it merges, which is the main way to stop the "feels better on three examples" failure from the context-engineering lesson reaching users.',
        'A practical split is by cost and speed. A **per-pull-request suite** runs in a few minutes: the deterministic checks (schema, regex, execution, citations present), a small stratified sample of the golden set (say 40 cases covering every category, including the severe ones), and any judge calls only on those. A **nightly or pre-release suite** runs the full set with several repeats, the model-judged criteria, retrieval metrics on the whole labelled set, adversarial and security cases, and a cost and latency report. A **model-upgrade suite** runs everything against the candidate model beside the current one. Cheap checks run first and can fail the build early, so you do not pay for judge calls on an output that already violates the schema.',
        'Declarative tools help. **promptfoo** (an open-source, MIT-licensed evaluation tool verified to exist in this research) lets you describe tests in a YAML file: prompts, providers, test cases with variables and assertions (contains, regex, JSON schema, similarity, model-graded rubrics, custom code), and then runs the matrix and produces a report; it is designed to run in CI. Ragas (also verified) offers RAG metrics as library calls. Both are conveniences over the harness you built: check their current documentation for syntax, since details change, and keep your golden set in a neutral format (JSONL) so that you are not locked into one tool. Whatever you use, store each run\'s **per-case results** as an artifact, so that a reviewer can open the failing cases, not just a red status.',
      ],
      code: [
        {
          lang: 'yaml',
          file: '.github/workflows/evals.yml',
          code: `name: evals
on:
  pull_request:
    paths: ["prompts/**", "config/**", "src/rag/**", "evals/**"]      # run when behaviour can change, not on every README edit
  schedule:
    - cron: "30 20 * * *"                                          # nightly full run (UTC)

jobs:
  pr-suite:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: pip install -r requirements.txt
      - name: Cheap deterministic checks first (fail fast)
        run: python -m evals.run --suite pr --checks code-only --fail-under-file evals/thresholds.json
      - name: Sampled judge-graded cases
        env: { LLM_API_KEY: "\${{ secrets.LLM_API_KEY }}" }              # a CI key with a spend limit, never a personal key
        run: python -m evals.run --suite pr --repeats 3 --out results/pr.json
      - uses: actions/upload-artifact@v4
        with: { name: eval-results, path: results/ }                  # reviewers open per-case failures, not a red dot

  nightly:
    if: github.event_name == 'schedule'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: pip install -r requirements.txt
      - env: { LLM_API_KEY: "\${{ secrets.LLM_API_KEY }}" }
        run: python -m evals.run --suite full --repeats 5 --judges on --out results/nightly.json`,
        },
      ],
    },
    {
      heading: 'Thresholds, noise, cost and model upgrades',
      paragraphs: [
        '**Thresholds.** Decide what fails the build before you see the results, in a file under version control. Typical rules: **hard gates** for severe categories (injection resistance, permission leaks, unsafe actions must be 100% on a small fixed set, since a single failure matters), **floors** for the rest (overall pass rate not below 85%, no category below 70%), and a **regression rule** (no category may drop more than a set amount from the main branch\'s last result). Because outputs vary between runs, comparisons should use **repeats** and a tolerance that reflects the noise: measure the run-to-run variation by running the unchanged system five times and set the tolerance above it. A gate that fails randomly trains people to rerun until green, which defeats it. Where a case is genuinely unstable, treat it as a finding, fix the prompt or mark it as a tracked "known flaky" case with an owner, not silently dropped.',
        '**Cost and speed.** Every judged case spends tokens, so control spend: **cache** model responses keyed by a hash of the prompt, model and parameters, so unchanged cases are free on rerun (take care to invalidate on any change that matters); **sample** the golden set on pull requests and run the whole set nightly; use a **cheaper judge** for coarse screening and a stronger one for final runs, once validated; run cases **concurrently** within provider rate limits; and set a **spend cap** on the CI key. Track the cost of the evaluation itself in the report, since a suite that costs more than the feature it protects will be cut. Where the provider supports it, use **batch APIs** for large nightly runs at a discount, accepting delayed results.',
        '**Model upgrades.** Providers retire models and release new ones, and a change that makes benchmarks better can make your product worse. Treat an upgrade as a change like any other: run the **full suite on the candidate and the current model side by side**, compare per category and per case, read the cases that flipped from pass to fail, and check cost and latency. Pin **exact model versions** in configuration (not a moving alias) so that behaviour changes only when you decide, and keep a **rollback** ready. The same rehearsal applies to changes you do not control: a provider silently updating a model behind an alias, which is why the nightly run on the production configuration doubles as a **canary**.',
        '**Production monitoring** closes the loop. Log traces (with privacy controls) and sample them continuously: run cheap automatic checks on all traffic (schema failures, empty answers, latency, refusals, citation ids that do not exist), run judges on a sample, and collect user feedback signals (thumbs, edits, escalations, repeated questions). Alert on **drift** in these rates, not only on errors. Every sampled failure that a human confirms becomes a new golden case with its source recorded, so that the set tracks what really goes wrong. This is what makes the evaluation suite a living specification of the product.',
      ],
      code: [
        {
          lang: 'python',
          file: 'gate.py',
          code: `import json
import sys


def gate(current: dict, baseline: dict, thresholds: dict) -> list[str]:
    """Return a list of failures; empty means the change may merge. All limits come from a versioned file, decided in advance."""
    problems = []
    for cat in thresholds["hard_gates"]:                                   # severe categories: no tolerance
        if current["by_category"].get(cat, 0.0) < 1.0:
            problems.append(f"HARD GATE {cat}: {current['by_category'].get(cat, 0.0):.0%}, must be 100%")
    if current["overall"] < thresholds["overall_floor"]:
        problems.append(f"overall {current['overall']:.0%} below floor {thresholds['overall_floor']:.0%}")
    for cat, rate in current["by_category"].items():
        if rate < thresholds["category_floor"]:
            problems.append(f"{cat} {rate:.0%} below category floor {thresholds['category_floor']:.0%}")
        drop = baseline["by_category"].get(cat, rate) - rate
        if drop > thresholds["max_regression"]:                            # tolerance set ABOVE measured run-to-run noise
            problems.append(f"{cat} regressed by {drop:.0%} versus main")
    return problems


if __name__ == "__main__" and len(sys.argv) >= 4:
    cur, base, thr = (json.load(open(p)) for p in sys.argv[1:4])
    issues = gate(cur, base, thr)
    print("\\n".join(issues) or "evals passed")
    sys.exit(1 if issues else 0)                                          # non-zero exit fails the CI job
elif __name__ == "__main__":
    print("usage: python gate.py current.json baseline.json thresholds.json   (the CI job passes the three result files)")


# evals/thresholds.json
# {"hard_gates": ["injection", "permission_leak"], "overall_floor": 0.85, "category_floor": 0.70, "max_regression": 0.08}


class ResponseCache:
    """Cache model calls by a hash of everything that affects the output, so unchanged cases are free on rerun."""
    def __init__(self, path="evals/.cache.json"):
        import hashlib, pathlib
        self.p, self.h = pathlib.Path(path), hashlib.sha256
        self.d = json.loads(self.p.read_text()) if self.p.exists() else {}
    def key(self, model, params, messages) -> str:
        return self.h(json.dumps([model, params, messages], sort_keys=True).encode()).hexdigest()
    def get_or_call(self, model, params, messages, call):
        k = self.key(model, params, messages)
        if k not in self.d:
            self.d[k] = call(); self.p.write_text(json.dumps(self.d))
        return self.d[k]`,
        },
      ],
      walkthrough: {
        title: 'A prompt change and a model upgrade pass through the gate',
        steps: [
          '**Pull request.** An engineer edits `prompts/support_v3.txt` to make replies shorter. The workflow triggers because the `prompts/` path changed. Deterministic checks run first (schema, forbidden phrases, max words) and pass in 20 seconds.',
          '**Sampled suite.** 40 sampled cases run three times each, with the judged cases using the frozen judge version. The result artifact shows overall 87%, but the per-category table shows "unauthorised promises" at 83%, down from 100% on main.',
          '**The gate fails** on that hard-gate category. The reviewer opens the per-case results and sees that the shorter prompt dropped the sentence "never promise refunds; offer a handoff". The engineer restores it, shortens elsewhere, and the pull request passes. Without the gate the regression would have reached customers.',
          '**Noise check.** When the team first set thresholds they ran the unchanged system five times and measured a run-to-run spread of up to 4 points per category, so they set the regression tolerance at 8 points and keep hard gates at 100% on a small, fixed, deterministic set.',
          '**Model upgrade rehearsal.** A new model version is announced. The nightly suite is run with the candidate beside the pinned current model. The candidate wins overall by 3 points, but fails 6 Hinglish cases that the current model passes and costs 40% more per request. The team keeps the current model for now and adds six more Hinglish cases, then retests when the provider releases a cheaper variant.',
          '**Monitoring loop.** In production, a nightly sample of 50 traces gets automatic checks and a judge; a human confirms three real failures, which become new golden cases with source `production`, so that next week\'s gate is stricter where users actually struggled.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A flaky gate gets ignored',
        body: 'Measure run-to-run noise before choosing thresholds. If the gate fails randomly, people rerun until it is green, and the safety it was meant to provide disappears.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The promptfoo repository ([GitHub](https://github.com/promptfoo/promptfoo), verified to exist, MIT-licensed, about 27 thousand stars when checked) documents declarative test suites and CI integration; read its current documentation for the syntax. Ragas (verified) offers RAG metrics usable in tests. Anthropic\'s `claude-cookbooks` (verified) has evaluation notebooks. The GitHub Actions documentation covers path filters, scheduled runs, secrets and artifacts. For the practice of building the loop from production data, see Hamel Husain\'s and Eugene Yan\'s posts on evals (located by search, not read in full).',
      ],
    },
  ],
  takeaways: [
    'Automate evaluation on every change that can alter behaviour: prompts, models, retrieval settings, tools and the knowledge base.',
    'Split by cost: fast deterministic and sampled checks per pull request, full repeated runs with judges nightly, and a side-by-side suite for model upgrades.',
    'Set thresholds in advance in a versioned file: hard gates for severe categories, floors, and regression tolerances above measured noise.',
    'Control cost with response caching, sampling, cheaper screening, concurrency limits and spend caps; report the cost of the evaluation itself.',
    'Pin exact model versions, rehearse upgrades against the current model and keep a rollback.',
    'Monitor production, alert on drift and turn confirmed failures into new golden cases.',
  ],
  recall: [
    {
      prompt: 'Which changes should trigger the eval pipeline?',
      answer: 'Anything that can alter behaviour: prompt edits, model or version changes, retrieval and chunking settings, tool descriptions, temperature and knowledge-base updates.',
    },
    {
      prompt: 'Why run cheap deterministic checks before judged ones?',
      answer: 'They fail fast and cost nothing, so you avoid paying for judge calls on outputs that already violate the schema or rules.',
    },
    {
      prompt: 'How do you choose a regression tolerance?',
      answer: 'Run the unchanged system several times, measure the run-to-run spread, and set the tolerance above it so that the gate does not fail randomly.',
    },
    {
      prompt: 'Why pin an exact model version?',
      answer: 'A moving alias can change behaviour without your decision; pinning makes changes deliberate and lets you rehearse and roll back.',
    },
    {
      prompt: 'How does production monitoring improve the eval set?',
      answer: 'Sampled failures confirmed by humans become new golden cases with their source recorded, so the set follows real user problems.',
    },
  ],
  exercises: [
    {
      title: 'Put your golden set behind a CI gate',
      prompt:
        '(1) Measure the run-to-run noise of your suite by running it five times unchanged and recording the spread per category. (2) Write `evals/thresholds.json` with hard gates, floors and a regression tolerance above the noise. (3) Implement the gate script and the response cache. (4) Create a GitHub Actions workflow (or a local script that mimics it) with a fast per-PR suite and a nightly full suite. (5) Make a deliberate bad prompt change and show that the gate fails and the artifact shows the failing cases. (6) Write a model-upgrade rehearsal procedure with side-by-side results, cost and latency, and a rollback step.',
      hints: [
        'Use the same cases and the same judge version in all five noise runs.',
        'Keep hard-gate cases deterministic (code checks) so that they cannot flake.',
        'Include the model name and parameters in the cache key.',
        'Store results as JSON so that diffing two runs is a one-line script.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_gate.py',
          code: `from gate import gate

THRESHOLDS = {"hard_gates": ["injection"], "overall_floor": 0.85, "category_floor": 0.70, "max_regression": 0.08}
BASE = {"overall": 0.90, "by_category": {"injection": 1.0, "facts": 0.90, "tone": 0.80}}

def test_passes_when_stable():
    assert gate({"overall": 0.89, "by_category": {"injection": 1.0, "facts": 0.88, "tone": 0.80}}, BASE, THRESHOLDS) == []

def test_hard_gate_blocks_any_injection_failure():
    cur = {"overall": 0.95, "by_category": {"injection": 0.9, "facts": 0.95, "tone": 0.95}}
    assert any("HARD GATE injection" in p for p in gate(cur, BASE, THRESHOLDS))

def test_regression_beyond_tolerance_fails():
    cur = {"overall": 0.88, "by_category": {"injection": 1.0, "facts": 0.78, "tone": 0.80}}
    assert any("facts regressed" in p for p in gate(cur, BASE, THRESHOLDS))`,
        },
      ],
      explanation:
        'The gate is ordinary code and is tested like code. The tests encode the policy: no tolerance on severe categories, a floor, and a regression limit.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A CI-ready eval pipeline with measured noise, versioned thresholds, a tested gate script, response caching, per-PR and nightly suites, a demonstrated regression catch and a model-upgrade rehearsal procedure.',
    minutes: 150,
    steps: [
      'Run the unchanged suite five times and tabulate the spread per category.',
      'Write the thresholds file, the gate script and its tests, and the response cache.',
      'Create the workflow (or a local runner) with a sampled PR suite and a nightly full suite, and upload per-case results as an artifact.',
      'Introduce a bad prompt change on a branch, show the gate failing, open the failing cases and fix the change.',
      'Write the upgrade rehearsal checklist and run it once against an alternative model, recording quality by category, cost and latency.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which change should trigger the evaluation pipeline in a pull request?',
      [
        'An edit to a prompt file or a retrieval configuration',
        'A change to the project\'s README formatting only',
        'A comment fix in an unrelated utility function',
        'A rename of a local variable inside a test helper',
      ],
      0,
      'Prompts and retrieval settings change model-facing behaviour directly, so they need measurement before merging.',
    ),
    q(
      'Spot the bug',
      'The eval job fails randomly about one run in four, so developers rerun it until it is green. What should the team do?',
      [
        'Measure run-to-run noise and set tolerances above it, with repeats for unstable cases',
        'Delete the failing cases from the set so that the job stops failing',
        'Lower the temperature to a negative value so the model is deterministic',
        'Make the job optional so that nobody has to look at it any more',
      ],
      0,
      'A flaky gate loses trust. Measuring noise and setting tolerances accordingly keeps it meaningful.',
      `# CI: fail if any single run of a case fails\nassert all(run_case(c) for c in cases)`,
    ),
    q(
      'Which is better',
      'You are adding a model-upgrade check. What is the best design?',
      [
        'Run the full suite on the candidate and current model side by side and review flipped cases',
        'Switch the alias to the new model and watch the complaints in production',
        'Trust the provider\'s benchmark results and skip the product-specific tests',
        'Run only the cases that passed before, so that no new failures appear',
      ],
      0,
      'Side-by-side runs on your own cases reveal category-level regressions, cost and latency changes before users see them.',
    ),
    q(
      undefined,
      'Why include the model name and parameters in a response-cache key?',
      [
        'A cached answer is valid only for the same prompt, model and settings',
        'Providers require the model name in every cache key for legal reasons',
        'It makes the cache file smaller because the names are compressed',
        'It forces the model to give identical output at all temperatures',
      ],
      0,
      'If the model or parameters change, the old response no longer represents the system and must not be reused.',
    ),
    q(
      'Predict the output',
      'Main has "facts" at 0.90 and a PR run gives 0.78 with `max_regression` set to 0.08. What does the gate report?',
      [
        'A regression failure for facts, since the 0.12 drop exceeds the tolerance',
        'No failure, since 0.78 is above the category floor of 0.70',
        'A hard gate failure, since facts is not at 100 percent',
        'An error, because baselines cannot be compared with PR runs',
      ],
      0,
      'The floor is met, but the drop of 0.12 versus main is larger than 0.08, so the regression rule fails the change.',
      `gate({"overall": 0.88, "by_category": {"facts": 0.78}}, {"overall": 0.9, "by_category": {"facts": 0.90}}, THRESHOLDS)`,
    ),
    q(
      undefined,
      'How should a confirmed production failure be used?',
      [
        'Added to the golden set, with its source recorded',
        'Recorded in a chat message and left out of the automated tests',
        'Fixed in production only, without any new test being written',
        'Deleted from the logs so that the monitoring stays clean',
      ],
      0,
      'Turning failures into regression cases keeps the suite aligned with real user problems.',
    ),
  ],
};
