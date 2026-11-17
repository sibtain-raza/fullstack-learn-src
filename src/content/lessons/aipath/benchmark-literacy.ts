import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const benchmarkLiteracy: LessonSource = {
  id: 'aip-benchmark-literacy',
  title: 'Benchmark literacy: what leaderboards and model cards do and do not tell you',
  level: 'Intermediate',
  summary:
    'How to read model announcements and leaderboards without being misled: what a benchmark measures, contamination, saturation, prompt and harness sensitivity, human-preference arenas and their biases, selection of cherry-picked results, statistical noise, and a practical procedure for choosing a model for your product using your own evaluation set.',
  objectives: [
    'Explain what a benchmark score represents and list the main ways it can mislead (contamination, saturation, harness differences, cherry-picking)',
    'Interpret leaderboards and human-preference arenas, including their biases and noise',
    'Apply a checklist to a model announcement or paper before trusting a claimed result',
    'Select a model for a product by running your own task-specific evaluation with cost and latency',
  ],
  sections: [
    {
      heading: 'What a benchmark score is, and how it goes wrong',
      paragraphs: [
        'A **benchmark** is a fixed set of tasks with a scoring rule, used to compare models: multiple-choice knowledge questions, maths word problems, code-generation problems checked by unit tests, reading comprehension, or tool-use scenarios. Benchmarks are useful because they are repeatable and cheap, and they have driven real progress. They are also easy to misread, so the rest of this lesson is about what a number such as "87.2" actually licenses you to conclude. A candid note on sources: unlike the other tracks, the research for this path found no verified, fetched source for this topic, so the lesson relies on well-established general principles that I recall from the literature (named benchmarks and papers are given from memory and flagged as such). Treat specific names and figures as leads to verify, and treat the reasoning as the durable part.',
        '**What a score measures.** It measures performance on **that task format, with that prompt, scored that way**. A model that scores well on multiple-choice medical questions has not been shown to be a safe medical assistant. A model that solves competition maths problems has not been shown to do your finance team\'s spreadsheets. The gap between a benchmark task and your task is called **construct validity** (does the test measure the thing you care about?), and it is usually the largest source of disappointment when a model that topped a leaderboard underperforms in a product. Always ask what skill the benchmark is really exercising, and how far it is from your use case.',
        '**Contamination.** Models are trained on enormous web crawls. If benchmark questions (or their answers, or discussions of them) appear in the training data, the model can score well by memorisation, not ability. Public benchmarks are exposed on the web for years, so contamination is a standing risk, and it is hard to rule out because training data is rarely disclosed. Mitigations in the literature include **private held-out test sets**, **dynamic benchmarks** built from fresh material (for example, coding problems released after the model\'s training cutoff), and **perturbation tests** (rewording questions or changing numbers: a model that memorised the original fails on variants). For your own evaluation sets, the same principle applies: keep a part of them out of any prompt, repository or fine-tuning data that a model might see.',
        '**Saturation and ceiling effects.** When the best models score above 90% on a benchmark, differences are small, label errors in the benchmark itself become significant (some well-known benchmarks have been found to contain a noticeable share of wrong or ambiguous items), and the benchmark stops discriminating. The field responds by publishing harder benchmarks, which saturate in turn. A leaderboard difference of one or two points on a saturated benchmark is usually **noise plus label errors**, not capability.',
      ],
    },
    {
      heading: 'Harnesses, arenas, announcements and statistics',
      paragraphs: [
        '**Harness and prompt sensitivity.** The same model can score differently depending on the prompt template, the number of few-shot examples, the answer-extraction rule, whether chain-of-thought reasoning is allowed, the sampling settings and the number of attempts. Published numbers from different organisations are often **not comparable** because the harnesses differ: one lab reports a score with five-shot prompting and a majority vote over many samples, another with zero-shot and a single attempt. Open evaluation harnesses (EleutherAI\'s `lm-evaluation-harness` is a widely used one, named here from memory, so verify its current state) exist partly to make results reproducible. When you read a comparison, check that the setup is identical, and be sceptical of tables whose footnotes show different settings for different rows.',
        '**Human-preference arenas.** Arena-style leaderboards (the LMSYS Chatbot Arena is the best-known example, cited from memory) collect votes from people comparing two anonymous model answers and compute rankings from the votes, which captures qualities that automatic benchmarks miss (tone, helpfulness, formatting). They have their own biases: voters prefer **longer, more confident, better-formatted** answers; the **prompt distribution** reflects who visits (often developers and enthusiasts, mostly English), not your users; and a model tuned to win votes can drift from being accurate. Analyses of arenas have discussed style-controlled rankings to correct for length and formatting; verify the current methodology before relying on a ranking. An arena rank says "people liked this model\'s chat answers on average", not "this model will do your task best".',
        '**Reading an announcement or paper.** A short checklist helps. **Who ran the evaluation**: the vendor, or an independent party? **Which version of the benchmark** and which split? **Comparable settings** across rows? **Which numbers are missing**: is a competitor\'s best result left out, or are only the benchmarks where the new model wins shown? **Sample size and uncertainty**: are there error bars? On a benchmark of 500 questions, a score near 70% has a 95% interval of about plus or minus 4 points, so two models 2 points apart are not distinguishable. **Contamination discussion**: does the report address it? **Cost and latency**: a model that is 2 points better but five times slower or pricier may be the wrong choice. **Safety and robustness**: is anything said about refusals, injection resistance or non-English performance? A number reported without these is a marketing claim, not a measurement.',
        '**Choosing a model for your product** therefore comes down to your own evaluation. Use public benchmarks and arenas only to **shortlist** candidates (and to know roughly the size and price tier). Then run your golden set (from the earlier lessons) on each candidate with **your prompts**, measuring quality per category, **cost per task**, latency at the 95th percentile, refusal behaviour, and performance on your languages. Include the **cheaper and smaller** models, since the best model for a simple classification step is usually a small one. Repeat runs to estimate noise, compute intervals, and decide with a rule written beforehand (for example, "the cheapest model that passes all hard gates and is within 3 points of the best overall"). Rerun when providers release updates, as the CI lesson described. This is less glamorous than reading a leaderboard, and it is the only evidence that predicts your outcome.',
      ],
      code: [
        {
          lang: 'python',
          file: 'compare_models.py',
          code: `import math
import random


def wilson(passes: int, n: int, z: float = 1.96):
    p = passes / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return round(centre - half, 3), round(centre + half, 3)


def paired_bootstrap(a: list[int], b: list[int], iters: int = 5000, seed: int = 0) -> float:
    """a, b: per-question 0/1 results of two models on the SAME questions. Returns P(model A beats B) under resampling.
    Paired comparison is more sensitive than comparing two separate intervals."""
    rng = random.Random(seed)
    n, wins = len(a), 0
    for _ in range(iters):
        idx = [rng.randrange(n) for _ in range(n)]
        diff = sum(a[i] - b[i] for i in idx)
        wins += diff > 0
    return wins / iters


# 500-question benchmark: 350 vs 360 correct (70.0% vs 72.0%)
print(wilson(350, 500), wilson(360, 500))                    # intervals overlap heavily: a two-point gap is not clearly real

random.seed(1)
a = [1 if random.random() < 0.70 else 0 for _ in range(500)]
b = [1 if random.random() < 0.72 else 0 for _ in range(500)]
print(paired_bootstrap(b, a))                                # far from 0.95 or 0.05: the data cannot settle which model is better


def choose(candidates: list[dict], max_gap_to_best: float = 0.03) -> dict:
    """candidates: [{"name", "quality", "hard_gates_ok", "usd_per_1k_tasks", "p95_s"}]. A rule decided BEFORE seeing results."""
    ok = [c for c in candidates if c["hard_gates_ok"]]
    best = max(c["quality"] for c in ok)
    near = [c for c in ok if best - c["quality"] <= max_gap_to_best]
    return min(near, key=lambda c: c["usd_per_1k_tasks"])    # the cheapest model that is good enough`,
        },
      ],
      walkthrough: {
        title: 'Picking a model for a ticket-classification step',
        steps: [
          'A team must choose a model to classify support tickets into twelve categories. A colleague says "use whichever tops the leaderboard", pointing to a general-knowledge benchmark and a chat arena ranking.',
          '**Question the proxy.** Neither measures twelve-way classification of Indian e-commerce tickets with Hinglish text. The arena favours long chatty answers, and the knowledge benchmark is saturated at the top, where differences of a point or two are within noise. They use these only to shortlist five models across three price tiers.',
          '**Own evaluation.** They label 300 real tickets (kept out of every prompt) and run each model with the same prompt and a constrained output format, three repeats each. They record accuracy per category, accuracy on Hinglish tickets, p95 latency and cost per 1,000 tickets.',
          '**Results.** The top-ranked model gets 91.0% accuracy at 11 dollars per 1,000 tickets. A mid-tier model gets 89.7% at 2 dollars, and a small model gets 86.3% at 0.40 dollars, but falls to 71% on Hinglish. The intervals for the first two overlap, and a paired bootstrap shows that the 1.3-point gap is not reliable on 300 tickets.',
          '**Decision by prewritten rule.** "The cheapest model within 3 points of the best that passes the Hinglish floor of 85%": the mid-tier model wins. They add a router that sends low-confidence tickets to the top model, and document the rule and the numbers, with a scheduled rerun when providers release new versions.',
          '**Postscript.** Three months later a leaderboard shows a new model ahead by two points on a public benchmark. The team runs its own set, finds no gain on its task, and keeps the current model without further debate.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Use leaderboards to shortlist, your data to decide',
        body: 'Public benchmarks tell you roughly which models are worth testing. Only a labelled set from your own task, with cost and latency recorded, tells you which one to ship.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Everything specific here (the MT-Bench and Chatbot Arena work, EleutherAI\'s evaluation harness, the contamination and label-error literature) is cited from memory and was not fetched in this research, so look each up on arXiv and the project pages before quoting it. For a rigorous treatment of evaluation design and its pitfalls, Chip Huyen\'s *AI Engineering* (paid, not read in this research) has a chapter on evaluating foundation models, and the HELM project from Stanford CRFM documents a broad, transparent evaluation methodology (also cited from memory). The earlier lessons of this track give you the tools to run your own comparison.',
      ],
    },
  ],
  takeaways: [
    'A benchmark score measures one task format with one prompt and one scoring rule; construct validity is the gap to your task.',
    'Contamination, saturation and label errors mean small leaderboard differences are often noise.',
    'Harness differences (prompting, few-shot, voting, extraction) make numbers from different sources hard to compare.',
    'Human-preference arenas reward length and style and reflect their voters\' prompts, not yours.',
    'Check who ran an evaluation, comparable settings, missing results, error bars, contamination handling, and cost and latency.',
    'Shortlist with public numbers, decide with your own labelled set and a prewritten rule, and rerun when models change.',
  ],
  recall: [
    {
      prompt: 'What is construct validity for a benchmark?',
      answer: 'Whether the test measures the skill you actually care about; the larger the gap between the benchmark task and your task, the less the score predicts your results.',
    },
    {
      prompt: 'What is contamination and how is it mitigated?',
      answer: 'Benchmark items appearing in training data so that a model memorises them; mitigations include private held-out sets, fresh dynamic benchmarks and perturbation tests.',
    },
    {
      prompt: 'Why can a two-point difference on a 500-question benchmark be meaningless?',
      answer: 'The 95% interval is about plus or minus four points near 70%, and label errors add noise, so the models are not distinguishable.',
    },
    {
      prompt: 'What biases do human-preference arenas have?',
      answer: 'Voters favour longer, more confident, better formatted answers, and the prompts come from the arena\'s audience, which differs from your users.',
    },
    {
      prompt: 'How should you choose a model for a product?',
      answer: 'Shortlist from public numbers, then evaluate candidates on your own labelled set with cost and latency, applying a decision rule written in advance.',
    },
  ],
  exercises: [
    {
      title: 'Compare three models on your own task',
      prompt:
        '(1) Choose a narrow task from an earlier lesson (classification, extraction, or RAG answering) and a labelled set of at least 100 cases. (2) Shortlist three models from different price tiers. (3) Run each with an identical prompt and three repeats, recording accuracy, per-category accuracy, p95 latency and cost per 1,000 tasks. (4) Compute Wilson intervals and a paired bootstrap for each pair. (5) Write the decision rule first, then apply it with `choose`. (6) Write a one-page note on what a public leaderboard would have told you and where it would have misled you.',
      hints: [
        'Use the same cases for every model so that a paired comparison is valid.',
        'Write the rule in a file and commit it before running the models.',
        'Include a Hinglish or other language slice if your users need it.',
        'If you have no API access to several models, compare prompt versions or small local models instead.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'decision.py',
          code: `results = {
    "large":  {"name": "large",  "quality": 0.91, "hard_gates_ok": True,  "usd_per_1k_tasks": 11.0, "p95_s": 2.4},
    "mid":    {"name": "mid",    "quality": 0.897, "hard_gates_ok": True,  "usd_per_1k_tasks": 2.0,  "p95_s": 1.1},
    "small":  {"name": "small",  "quality": 0.863, "hard_gates_ok": False, "usd_per_1k_tasks": 0.4,  "p95_s": 0.5},   # fails the Hinglish floor
}
print(choose(list(results.values()))["name"])      # "mid": cheapest model within 3 points of the best that passes the hard gates`,
        },
      ],
      explanation:
        'The decision is mechanical because the rule was written before the numbers. It uses your quality metric, your hard gates, and cost, instead of a general leaderboard rank.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A three-model comparison on your own labelled task with intervals and paired tests, a prewritten decision rule, and a note on how public benchmarks would have helped or misled.',
    minutes: 120,
    steps: [
      'Define the task, the 100+ case labelled set, the hard gates and the decision rule in a committed file.',
      'Run all candidates with identical prompts and three repeats, logging cost and latency per call.',
      'Compute per-category accuracy, Wilson intervals and pairwise paired-bootstrap results.',
      'Apply the rule and record the decision and the evidence.',
      'Write the comparison note, including any contamination or harness concerns about the public numbers you looked at.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A model tops a general knowledge benchmark but underperforms in your product. What is the most likely explanation?',
      [
        'The benchmark task differs from yours, so its score has limited construct validity',
        'The benchmark scores were randomly generated by the vendor for the launch',
        'The model forgets its training data after being deployed into an application',
        'Your product has too many users for any model to answer accurately',
      ],
      0,
      'A benchmark measures a specific task and format. The further your task is from it, the less the score predicts your results.',
    ),
    q(
      'Predict the output',
      'Two models score 70.0% and 72.0% on a 500-question benchmark. What does the Wilson interval for each show?',
      [
        'Heavily overlapping intervals, so the two-point gap is not clearly real',
        'Non-overlapping intervals, so the second model is clearly the better one',
        'Intervals of zero width, because 500 questions removes all uncertainty',
        'Intervals that exclude both scores, since scores are never inside them',
      ],
      0,
      'At n = 500 each interval is roughly plus or minus four points, so 70 and 72 overlap substantially.',
      `print(wilson(350, 500), wilson(360, 500))`,
    ),
    q(
      'Spot the bug',
      'A comparison table shows Model A with a zero-shot single attempt and Model B with five-shot and majority voting over many samples, and concludes that B is better. What is wrong?',
      [
        'The rows use different settings, so the numbers are not comparable',
        'Five-shot prompting is not allowed for any published benchmark result',
        'Majority voting always lowers a score, which makes B look worse than A',
        'The table should show only the zero-shot results for the better model',
      ],
      0,
      'Prompting, few-shot count and sampling strategy change scores. Valid comparisons need identical settings across rows.',
      `A: zero-shot, 1 attempt -> 71.0\nB: 5-shot, majority of 32 -> 78.4`,
    ),
    q(
      undefined,
      'Which is a known bias of human-preference arena leaderboards?',
      [
        'Voters tend to prefer longer, more confident and better formatted answers',
        'They reward the shortest answer, whatever the question is about',
        'They only compare models of exactly the same parameter count',
        'They measure latency alone and do not look at answer quality',
      ],
      0,
      'Style and length influence votes, which is why some analyses control for them.',
    ),
    q(
      'Which is better',
      'You must pick a model for a narrow classification step. What is the best process?',
      [
        'Shortlist with public numbers, then test on your labelled set with cost and latency',
        'Pick whichever model currently has the highest overall leaderboard rank',
        'Pick the largest model, since size always predicts accuracy on any task',
        'Pick the newest release, since new models are better at every task',
      ],
      0,
      'Only your own data answers whether a model suits your task, and cost and latency belong in the decision.',
    ),
    q(
      undefined,
      'What does a perturbation test help detect?',
      [
        'Memorisation of benchmark items, since reworded or renumbered variants break it',
        'Network failures between the application and the model provider',
        'Typing errors in the prompt files kept in the repository',
        'Differences in the colour themes used by evaluation dashboards',
      ],
      0,
      'A model that memorised the original questions fails when wording or numbers change, while a capable one does not.',
    ),
  ],
};
