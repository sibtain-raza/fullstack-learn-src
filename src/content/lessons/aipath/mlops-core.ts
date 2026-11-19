import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mlopsCore: LessonSource = {
  id: 'aip-mlops-core',
  title: 'MLOps core: reproducibility, experiment tracking, pipelines, model registry and drift monitoring',
  level: 'Advanced',
  summary:
    'The operational discipline around trained models, which still applies to the fine-tuned and classical models in an LLM product: reproducible data and code, experiment tracking, versioned datasets and artefacts, training and evaluation pipelines, a model registry with promotion gates, CI/CD for models, shadow and canary rollouts, and monitoring for data and concept drift with a population stability index you can compute.',
  objectives: [
    'Make a training run reproducible by pinning code, data, configuration, seeds and environment',
    'Track experiments and artefacts, and use a registry with promotion gates tied to evaluation results',
    'Design a pipeline from data validation to deployment with CI checks and staged rollout (shadow, canary, rollback)',
    'Detect data drift and prediction drift with simple statistics and decide when to retrain',
  ],
  sections: [
    {
      heading: 'Reproducibility and experiment tracking',
      paragraphs: [
        'Machine-learning code has an extra source of change compared with ordinary software: **the data**. Two runs of the same code on different data are different programs, and a model that cannot be reproduced cannot be debugged, audited or safely improved. **MLOps** (machine-learning operations) is the set of practices that treat the model, its data and its pipeline as engineered, versioned, testable assets. It matters for this path because even an LLM product contains trained artefacts: a LoRA adapter you fine-tuned, an embedding model, a reranker, a classifier used as a router, a judge prompt validated on labels. The research for this path verified two free courses that cover the subject (DataTalksClub\'s MLOps Zoomcamp and the Made With ML repository); the Zoomcamp page indicated it is self-paced, and Made With ML looked older and Ray-centric, so check how current each is before relying on it.',
        '**Reproducibility** needs five things pinned: the **code** (a git commit), the **data** (a dataset version or content hash, not "the latest export"), the **configuration** (hyperparameters, model name, preprocessing options, stored with the run), the **random seeds** (for splits, initialisation and shuffling; note that GPU kernels can still introduce nondeterminism, so aim for statistically reproducible results and record seeds anyway) and the **environment** (locked dependency versions, a container image, hardware type). Store a **run record** with these plus the **metrics** and the **artefacts** it produced (model weights, tokenizer, evaluation report). When someone asks "which data was the production model trained on", the answer should be one lookup.',
        '**Experiment tracking** tools automate this record. **MLflow** is a widely used open-source option, and Weights & Biases, Neptune, Comet and cloud-provider equivalents exist (named from memory, not verified here; check licences and hosting). A tracker logs parameters, metrics over time, artefacts and tags per run, and lets you compare runs in a table or chart. The habits matter more than the tool: **log everything that could explain a difference**, name runs meaningfully, keep a baseline run for comparison, evaluate on the **same held-out set** for every run (the golden-set discipline from the evaluation track), and write down what you learned from each experiment. Data and artefact versioning tools such as **DVC** (data version control, which stores pointers to large files in git and the files themselves in remote storage) and dataset hashes in your tracker handle the "data in git" problem; the Hugging Face Hub also versions datasets and models with git underneath.',
      ],
      code: [
        {
          lang: 'python',
          file: 'run_record.py',
          code: `import hashlib
import json
import platform
import random
import subprocess
import time
from pathlib import Path


def file_sha(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()[:16]


def git_commit() -> str:
    try:
        return subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], text=True).strip()
    except Exception:
        return "unknown"


def start_run(name: str, config: dict, data_path: str, seed: int = 42, root: str = "runs") -> dict:
    random.seed(seed)                                       # also seed numpy / torch in a real project
    run = {"name": name, "started": time.strftime("%Y-%m-%dT%H:%M:%S"), "git_commit": git_commit(),
           "data_sha": file_sha(data_path), "config": config, "seed": seed,
           "python": platform.python_version(), "metrics": {}, "artifacts": []}
    Path(root).mkdir(exist_ok=True)
    return run


def finish_run(run: dict, metrics: dict, artifacts: list[str], root: str = "runs") -> Path:
    run["metrics"], run["artifacts"] = metrics, artifacts
    path = Path(root) / f"{run['name']}-{run['git_commit']}-{run['data_sha']}.json"
    path.write_text(json.dumps(run, indent=2))               # one lookup answers: which code, which data, which config, which result
    return path


def compare(paths: list[str], metric: str) -> list[tuple[str, float]]:
    runs = [json.loads(Path(p).read_text()) for p in paths]
    return sorted(((r["name"], r["metrics"].get(metric, float("nan"))) for r in runs), key=lambda x: -x[1])`,
        },
      ],
    },
    {
      heading: 'Pipelines, registry, rollout and drift',
      paragraphs: [
        'A **pipeline** turns the manual notebook steps into an automated, repeatable sequence: **ingest** data, **validate** it (schema, ranges, null rates, duplicates, label distribution; a failed validation stops the pipeline), **transform** features, **train** (or fine-tune), **evaluate** on the held-out and golden sets with the **same gates** you use elsewhere (hard gates for severe categories, floors, regression versus the current production model), **register** the artefact if it passes, and **deploy** in stages. Orchestrators such as Airflow, Prefect, Dagster, Kubeflow Pipelines and cloud services schedule and run these steps with retries and lineage (named from memory; pick whichever your organisation already operates, as the concepts transfer). Make each step **idempotent** and parameterised, so that a re-run with the same inputs gives the same outputs, and cache expensive steps by input hash.',
        'A **model registry** is the catalogue of trained models: each entry has a version, the run that produced it, its metrics, its data and code references, a **stage** (staging, production, archived) and an owner. Promotion between stages is gated by tests, not by someone copying a file: automated evaluation, a human approval for sensitive systems, and a recorded reason. The registry makes **rollback** a one-step action (point production at the previous version) and **audit** possible ("which model made this decision on this date?"), which regulated sectors in finance and health need. **CI/CD for models** extends the CI lesson: tests for pipeline code, data-validation tests, a smoke training run on a tiny sample, the evaluation gate, a container build, and automated deployment to staging; production promotion adds the registry gate.',
        '**Staged rollout** limits the blast radius. **Shadow mode** runs the new model on live traffic without using its outputs, logging both answers so that you can compare them safely. **Canary release** sends a small share of real traffic (say 5%) to the new model while monitoring quality, latency and cost, with automatic rollback on breach. **A/B tests** compare business metrics between versions when the effect is measurable. For fine-tuned LLM adapters, the same scheme applies, and because the base model can be shared, adapters can be swapped quickly (the serving lesson\'s LoRA multiplexing). Keep the previous version warm for fast rollback.',
        '**Drift** is the reason models decay in production. **Data drift** (covariate shift) means the input distribution changes: a new product category, a festival season, a new app version, users switching to Hinglish. **Concept drift** means the relationship between inputs and the right answer changes: fraud tactics evolve, a policy changes, "good" reviews mean something different. **Prediction drift** shows up as a change in the distribution of model outputs. Because true labels often arrive late or never, monitor what you can: compare recent **feature or embedding distributions** with a reference window, using statistics such as the **population stability index (PSI)**, which sums over bins `(p_new − p_ref) × ln(p_new / p_ref)` (a common rule of thumb treats under 0.1 as stable, 0.1 to 0.25 as moderate shift and over 0.25 as a major shift; these cutoffs are conventions, not laws), the Kolmogorov–Smirnov test for continuous features, or a classifier that tries to tell old data from new. Monitor the **delayed ground truth** where it arrives (chargebacks, returns, human corrections) to measure real performance. A drift alert should open an investigation, and the response may be retraining on fresh data, fixing an upstream pipeline bug (often the true cause), updating a threshold, or doing nothing because the shift is harmless. Retraining on a schedule without evidence can degrade a model as easily as help it, so gate every retrained model through the same evaluation.',
      ],
      code: [
        {
          lang: 'python',
          file: 'drift_and_gate.py',
          code: `import math
from collections import Counter


def psi(reference: list[float], current: list[float], bins: int = 10, eps: float = 1e-4) -> float:
    """Population stability index between two samples of one numeric feature. Bins come from the REFERENCE quantiles."""
    ref_sorted = sorted(reference)
    edges = [ref_sorted[int(len(ref_sorted) * i / bins)] for i in range(1, bins)]       # interior cut points

    def share(sample):
        counts = Counter(sum(x > e for e in edges) for x in sample)                     # bin index = number of edges below x
        return [max(counts.get(i, 0) / len(sample), eps) for i in range(bins)]          # eps avoids log(0)

    ref, cur = share(reference), share(current)
    return sum((c - r) * math.log(c / r) for r, c in zip(ref, cur))


def promotion_gate(candidate: dict, production: dict, rules: dict) -> list[str]:
    """Registry promotion: decided by evidence, with limits written in advance."""
    problems = []
    for cat in rules["hard_gates"]:
        if candidate["by_category"].get(cat, 0) < 1.0:
            problems.append(f"hard gate failed: {cat}")
    if candidate["overall"] < production["overall"] - rules["max_regression"]:
        problems.append("overall quality regressed versus production")
    if candidate["p95_latency_s"] > rules["max_p95_latency_s"]:
        problems.append("latency above the budget")
    if candidate["usd_per_1k"] > production["usd_per_1k"] * rules["max_cost_ratio"]:
        problems.append("cost above the allowed ratio")
    return problems                                                                     # empty list means: eligible for canary, not for full rollout


import random
rng = random.Random(0)
ref = [rng.gauss(100, 15) for _ in range(5000)]            # e.g. basket value last quarter
same = [rng.gauss(100, 15) for _ in range(5000)]
shifted = [rng.gauss(125, 15) for _ in range(5000)]        # after a festival-season campaign
print(round(psi(ref, same), 3), "stable; ", round(psi(ref, shifted), 3), "major shift: investigate (is it real, or a pipeline bug?)")`,
        },
      ],
      walkthrough: {
        title: 'From a drift alert to a safe model update',
        steps: [
          '**Alert:** a nightly job computes PSI for the input features and for the model\'s predicted-class distribution of a ticket-routing classifier. PSI for "message length" is 0.04 (stable) but PSI for the language-script feature is 0.31, and the share of tickets routed to "other" rose from 8% to 17%.',
          '**Investigate before retraining.** A trace review shows a new app release added Hindi and Hinglish text in the support form. The change is real data drift, not a pipeline bug. The classifier was trained mostly on English, and accuracy on a sample of fresh labelled tickets is 71% against 90% earlier.',
          '**Reproducible retraining.** The team creates a dataset version that adds 4,000 newly labelled multilingual tickets, records its hash, and launches the pipeline: validate (label balance, duplicates), train with the logged config and seed, evaluate on the golden set and a new Hinglish slice.',
          '**Registry gate.** The candidate scores 91% overall and 88% on Hinglish; hard-gate categories (abuse, legal threats) are at 100%; latency and cost are unchanged. The promotion check passes, a reviewer approves and the version is registered as staging.',
          '**Staged rollout.** It runs in shadow for two days, logging disagreements with production (9% of tickets), which the team samples and finds to be improvements in 70% of cases. Then a 5% canary runs with automatic rollback if the "other" rate or the escalation rate worsens. After no breaches, traffic rises to 25%, 50% and 100% over four days, with the previous version kept warm.',
          '**Afterwards:** a retrain trigger is defined as "PSI above 0.25 on language-script for three days AND measured accuracy below 85% on the weekly labelled sample", so that retraining follows evidence, and the incident is written into the pipeline\'s runbook.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Investigate drift before you retrain',
        body: 'A drift alert is often an upstream bug (a changed field, a broken parser) rather than a real shift. Check the data pipeline first, and gate any retrained model through the same evaluation as the original.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Work through the DataTalksClub MLOps Zoomcamp ([GitHub](https://github.com/DataTalksClub/mlops-zoomcamp), verified to exist, self-paced per its page) and skim Made With ML ([GitHub](https://github.com/GokuMohandas/Made-With-ML), verified to exist, apparently older and Ray-centric). The MLflow, DVC and orchestrator documentation (named from memory) cover the tools, and the Google paper "Hidden Technical Debt in Machine Learning Systems" and the "ML Test Score" checklist are classic readings on why ML systems rot (cited from memory, so verify). Chip Huyen\'s writing on ML systems and her *Designing Machine Learning Systems* book (not read in this research) cover monitoring and drift in depth.',
      ],
    },
  ],
  takeaways: [
    'ML systems change through data as well as code, so pin code, data, config, seeds and environment, and record them with every run.',
    'Track experiments and artefacts, compare runs on the same held-out set, and version datasets (for example with DVC or content hashes).',
    'Pipelines validate data, train, evaluate against hard gates and register models; steps should be idempotent and cached by input hash.',
    'A registry with promotion gates and stages makes rollback and audit one-step operations.',
    'Roll out with shadow mode and canaries, keep the previous version warm and automate rollback on metric breach.',
    'Monitor data, prediction and (delayed) performance drift, for example with PSI, and investigate pipeline bugs before retraining.',
  ],
  recall: [
    {
      prompt: 'What five things must be pinned for a reproducible run?',
      answer: 'Code (commit), data (version or hash), configuration, random seeds and the software and hardware environment.',
    },
    {
      prompt: 'What does a model registry provide?',
      answer: 'Versioned models with their run, data and code references, metrics and stage, plus gated promotion, one-step rollback and an audit trail.',
    },
    {
      prompt: 'What is the difference between shadow mode and a canary?',
      answer: 'Shadow mode runs the new model on live traffic without using its outputs; a canary serves a small share of real traffic from the new model with monitoring and rollback.',
    },
    {
      prompt: 'Distinguish data drift from concept drift.',
      answer: 'Data drift is a change in the input distribution; concept drift is a change in the relationship between inputs and the correct output.',
    },
    {
      prompt: 'What is a common first check when a drift alert fires?',
      answer: 'Check for an upstream data or pipeline bug before retraining, since many alerts come from changed fields or broken parsers.',
    },
  ],
  exercises: [
    {
      title: 'A reproducible training pipeline with a gate and a drift check',
      prompt:
        '(1) Take a model you trained earlier (the classical ML or a LoRA adapter) and wrap training in `start_run` and `finish_run`, recording commit, data hash, config, seed and metrics. (2) Run three experiments with different settings and print the comparison table. (3) Implement `promotion_gate` with your own rules and show it accepting one candidate and rejecting another. (4) Simulate drift by shifting a feature and compute PSI for stable and shifted samples. (5) Write a retrain trigger rule that combines a drift statistic with measured performance. (6) Describe your rollout plan (shadow, canary percentages, rollback conditions) in a short runbook.',
      hints: [
        'Run the same experiment twice with the same seed and check that the metrics match closely.',
        'Keep the evaluation set fixed across all runs and out of training.',
        'Test PSI on identical samples and expect values near zero.',
        'Write the gate thresholds before you look at the candidate\'s results.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_mlops.py',
          code: `from drift_and_gate import psi, promotion_gate

def test_psi_is_small_for_same_distribution_and_large_for_shift():
    import random
    r = random.Random(1)
    ref = [r.gauss(0, 1) for _ in range(4000)]
    same = [r.gauss(0, 1) for _ in range(4000)]
    shifted = [r.gauss(1.5, 1) for _ in range(4000)]
    assert psi(ref, same) < 0.1
    assert psi(ref, shifted) > 0.25

def test_gate_blocks_hard_gate_failure():
    rules = {"hard_gates": ["abuse"], "max_regression": 0.02, "max_p95_latency_s": 1.0, "max_cost_ratio": 1.2}
    prod = {"overall": 0.90, "usd_per_1k": 1.0}
    cand = {"overall": 0.95, "by_category": {"abuse": 0.97}, "p95_latency_s": 0.4, "usd_per_1k": 1.0}
    assert "hard gate failed: abuse" in promotion_gate(cand, prod, rules)`,
        },
      ],
      explanation:
        'The tests check that drift statistics behave as expected on controlled data and that the gate refuses a candidate that is better overall but fails a severe category.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A reproducible training run with logged code, data hash, config and seed, a three-run comparison, a promotion gate with tests, a PSI drift check on simulated shift and a written rollout and retrain runbook.',
    minutes: 150,
    steps: [
      'Add run records to an existing training script and verify reproducibility by repeating a run.',
      'Run three experiments and produce the comparison table on a fixed evaluation set.',
      'Implement and test the promotion gate and a PSI drift monitor on simulated data.',
      'Write the retrain trigger and the rollout plan with shadow, canary stages and rollback conditions.',
      'List which artefacts in your LLM project (adapter, embedder, reranker, judge, router) need registry entries and who owns each.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why is "the latest data export" not enough to describe training data?',
      [
        'It changes over time, so the run cannot be reproduced',
        'Exports are always too large to be used for training any model',
        'Training only works if the export contains no columns with text',
        'Git refuses to store any reference to a dataset by name',
      ],
      0,
      'Without a pinned dataset version you cannot say which data produced a model or recreate the run.',
    ),
    q(
      'Which is better',
      'A candidate model is 3 points better overall but fails a severe-category hard gate. What should happen?',
      [
        'It is blocked from promotion until the hard gate passes',
        'It is promoted, since the overall improvement is larger than the gap',
        'It is promoted to production for one day and then reviewed',
        'It is accepted if the latency is below the production latency',
      ],
      0,
      'Hard gates guard severe failures, so an average gain cannot buy them back.',
    ),
    q(
      'Spot the bug',
      'A PSI alert fires on a key feature and the team immediately retrains on the last week of data. The model gets worse. What step was skipped?',
      [
        'Checking whether the shift was a pipeline bug and gating the retrained model',
        'Increasing the number of bins in the PSI calculation to at least 1,000',
        'Lowering the random seed so that the shift would be less visible',
        'Deleting the reference window so that the alert cannot fire again',
      ],
      0,
      'Drift often comes from upstream bugs. Retraining on corrupted data and skipping evaluation makes things worse.',
      `if psi(ref, current) > 0.25:\n    deploy(train(last_7_days))`,
    ),
    q(
      undefined,
      'What does shadow mode do?',
      [
        'Runs the new model on live traffic without using its answers',
        'Sends all real traffic to the new model for one hour',
        'Hides the model from the monitoring and logging systems',
        'Trains the model again each time a request is received',
      ],
      0,
      'Shadow mode lets you compare old and new outputs on real traffic with no user impact.',
    ),
    q(
      'Predict the output',
      'PSI is computed between a reference sample and a current sample that comes from the same distribution. What value do you expect?',
      [
        'Close to zero, well under 0.1',
        'Close to one, well above 0.5',
        'Exactly zero for every possible pair of samples',
        'A negative number, since the sums cancel out',
      ],
      0,
      'Sampling noise gives small positive values, and PSI is a sum of non-negative terms, so identical distributions give a value near zero.',
      `print(round(psi(ref, same), 3))`,
    ),
    q(
      undefined,
      'What is the main benefit of a model registry with stages?',
      [
        'Gated promotion, audit and one-step rollback to a previous version',
        'It trains the model faster, because versions share one set of weights',
        'It removes the need to evaluate a model before a deployment',
        'It stores the user conversations so the model can learn from them',
      ],
      0,
      'A registry records what each model is and enforces how it moves to production, which makes rollback and audit simple.',
    ),
  ],
};
