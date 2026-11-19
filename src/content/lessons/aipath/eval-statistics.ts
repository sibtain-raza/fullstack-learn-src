import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const evalStatistics: LessonSource = {
  id: 'aip-eval-statistics',
  title: 'Statistics for evals: is a three-point gain real or noise?',
  level: 'Advanced',
  summary:
    'The small amount of statistics that decides whether an eval result means anything: a pass rate is a sample with an error bar, how wide that bar is for 20, 100 or 1,000 cases, why two systems must be compared on the same cases with a paired bootstrap, how many cases you need, why repeats and more cases fix different noise, the multiple-comparison trap, and a decision rule written before the results arrive.',
  objectives: [
    'Put an interval around a pass rate with the Wilson formula and read it correctly',
    'Compare two systems on the same cases with a paired bootstrap, and explain why only the cases that flipped matter',
    'Estimate how many cases an eval needs for a chosen margin, and tell repeated runs from more cases',
    'Write a ship, reject or keep-testing rule in advance and avoid the multiple-comparison trap',
  ],
  sections: [
    {
      heading: 'A pass rate is a sample, not a fact',
      paragraphs: [
        'Your golden set has 100 cases and the new prompt passes 83 where the old one passed 80. Is the new prompt better? The honest answer is usually that you cannot tell, and the reason is not mysterious. The 100 cases are a **sample** of all the questions your users could ask, and a sample has sampling error: a different 100 cases would give a different pass rate. The standard error of a pass rate p measured on n independent cases is about the square root of p(1 − p)/n. For p = 0.8 and n = 100 that is 4 percentage points, so a 95% interval is roughly plus or minus 8. A system with a true pass rate of 80% will often score anywhere from 72% to 88% on a set of that size. A three-point change sits well inside that band.',
        'The textbook interval misbehaves for small samples and for rates near 0 or 1, where it can spill past 100%. Use the **Wilson interval**, implemented below, which stays inside 0 and 1 and is accurate for the sizes you will actually use. Two facts to remember: the interval narrows with the **square root** of the number of cases, so quadrupling the set only halves the width; and the worst case is a pass rate near 50%. A rough guide for one pass rate is that you need about 385 independent cases for plus or minus 5 points, and about 1,070 for plus or minus 3. The `cases_needed` function computes this, and it is worth running before you decide how much labelling to buy.',
        'Name the sources of noise, because each has a different cure. **Case sampling noise** comes from which cases happen to be in the set, and only **more cases** reduce it. **Model noise** comes from the model giving different outputs on the same input, and **repeated runs** average it out (as in the agent-evaluation lesson). **Judge noise** comes from an LLM grader varying or being biased, and is handled by calibration against human labels. Running the same 100 cases five times does not shrink the case-sampling error at all, which is the most common misunderstanding. If a result matters, say which noise your interval covers.',
      ],
      code: [
        {
          lang: 'python',
          file: 'evalstats.py',
          code: `import math
import random


def wilson_interval(passes: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% interval for a pass rate. Behaves sensibly for small n and for rates near 0 or 1, unlike the textbook normal formula."""
    if n == 0:
        return (0.0, 1.0)
    p = passes / n
    denom = 1 + z * z / n
    centre = (p + z * z / (2 * n)) / denom
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / denom
    return (max(0.0, centre - half), min(1.0, centre + half))


def paired_bootstrap(a: list[int], b: list[int], rounds: int = 5000, seed: int = 0) -> tuple[float, float, float]:
    """Compare two systems that ran on the SAME cases (1 = pass, 0 = fail).
    Resample the cases, recompute the difference in pass rate each time, and read off a 95% interval for B minus A."""
    assert len(a) == len(b) and a, "paired comparison needs the same cases for both systems"
    rng = random.Random(seed)
    n = len(a)
    diffs = []
    for _ in range(rounds):
        idx = [rng.randrange(n) for _ in range(n)]
        diffs.append(sum(b[i] - a[i] for i in idx) / n)
    diffs.sort()
    observed = (sum(b) - sum(a)) / n
    return observed, diffs[int(0.025 * rounds)], diffs[int(0.975 * rounds)]


def cases_needed(margin: float, p: float = 0.5, z: float = 1.96) -> int:
    """Rough number of independent cases so the 95% interval on one pass rate is about +/- margin (worst case at p = 0.5)."""
    return math.ceil(z * z * p * (1 - p) / (margin * margin))`,
        },
        {
          lang: 'python',
          file: 'test_evalstats.py',
          code: `import random

from evalstats import cases_needed, paired_bootstrap, wilson_interval


def test_small_sample_gives_a_wide_interval():
    low, high = wilson_interval(18, 20)                    # 90% on 20 cases
    assert low < 0.72 and high > 0.97                      # could easily be anywhere from ~70% to ~99%


def test_more_cases_narrow_the_interval():
    small = wilson_interval(90, 100)
    large = wilson_interval(900, 1000)
    assert (large[1] - large[0]) < (small[1] - small[0]) / 2


def test_extremes_stay_inside_zero_and_one():
    low, high = wilson_interval(20, 20)
    assert 0.0 <= low < 1.0 and high == 1.0
    assert wilson_interval(0, 0) == (0.0, 1.0)


def test_a_three_point_gain_on_100_cases_is_not_distinguishable_from_noise():
    rng = random.Random(1)
    a = [1 if rng.random() < 0.80 else 0 for _ in range(100)]
    b = list(a)
    flips = [i for i, v in enumerate(b) if v == 0][:5] + []
    for i in flips[:5]:
        b[i] = 1                                           # B fixes five failures...
    wins = [i for i, v in enumerate(a) if v == 1][:2]
    for i in wins:
        b[i] = 0                                           # ...but breaks two passes: net +3 points
    observed, low, high = paired_bootstrap(a, b)
    assert round(observed, 2) == 0.03
    assert low < 0 < high                                  # the interval includes "no improvement"


def test_a_consistent_gain_is_detected():
    a = [0] * 40 + [1] * 60
    b = [1] * 30 + [0] * 10 + [1] * 60                     # B fixes 30 failures and breaks none
    observed, low, high = paired_bootstrap(a, b)
    assert observed == 0.3 and low > 0


def test_cases_needed_for_a_five_point_margin():
    assert cases_needed(0.05) == 385`,
        },
      ],
    },
    {
      heading: 'Comparing two systems: pair them',
      paragraphs: [
        'Most eval questions are comparisons: old prompt against new, model A against model B. If both systems ran on the **same cases**, use that. Some cases are easy for both and some are hard for both, and that shared difficulty is not evidence about the change. What carries information is the cases where the two systems **disagree**: those B fixed and those B broke. A **paired** comparison looks only at them, and it is far more sensitive than comparing two pass rates as if they came from separate samples.',
        'The **paired bootstrap** is a simple, assumption-light way to get an interval. Resample the cases with replacement, recompute the difference in pass rate on each resample, repeat thousands of times, and read the 2.5th and 97.5th percentiles of those differences as a 95% interval for B minus A. If the interval contains zero, the data do not distinguish the systems. The function in the sample also guards against a classic bug by asserting that both result lists cover the same cases in the same order. Another standard tool for the same job is McNemar\'s test, which looks only at the counts of cases one system fixed and the other broke, and it tells the same story.',
        'Look at the worked case in the tests. System B fixes five failures and breaks two passes, a net gain of three points on 100 cases. Only seven cases flipped at all, and a split of five to two is entirely plausible when the two systems are equally good, so the interval comfortably includes zero. A different case: B fixes thirty failures and breaks none. That is a gain of thirty points and the interval sits well above zero. The lesson is that the **number of flipped cases** drives your power, so a small average gain on a small set is nearly always inconclusive, while a large consistent gain is obvious even on a modest set.',
      ],
    },
    {
      heading: 'Decide the rule first, and beware of many comparisons',
      paragraphs: [
        'Write the **decision rule before you look at results**, in a file, as the cost-frontier project does. A practical rule has three outcomes. **Ship** when the lower end of the interval is at or above the smallest gain that matters (say two points), so you are confident the gain is real and worth having. **Reject** when the upper end is at or below zero, so you are confident it is no better. **Keep testing** otherwise, which means the data are too thin to decide, so add cases rather than argue about the point estimate. The exercise implements exactly this. Notice that "no significant difference" is a statement about your data, not proof that the systems are equal: with 100 cases you could not have seen a small real gain.',
        'The **multiple-comparison trap** is the second great source of false wins. If you try twenty prompt variants against the same set and keep the best, some variant will look good by luck even if none is better. The remedies are simple: decide how many variants you will try, hold out a **test set** that you touch only once for the final comparison, and be sceptical of a winner picked from a long list. The same applies to slicing results by category until something looks interesting. Treat a surprising slice as a hypothesis for the next, independent set of cases.',
        'Finally, mind the assumptions. The formulas here treat cases as **independent**. If many cases come from the same document, user or template, they are correlated and the real uncertainty is larger than the interval says, so sample cases broadly and consider resampling by document or user instead of by case. If the cases were chosen because the old system failed on them (a set of known failures), the starting pass rate is unrepresentative, and improvements on that set will not carry over to all traffic. Say what population your cases represent.',
      ],
      walkthrough: {
        title: 'Prompt B against prompt A on 100 cases',
        steps: [
          '**The result.** Prompt A passes 80 of 100 cases and prompt B passes 83. The team wants to ship B because it is three points better.',
          '**One pass rate.** The Wilson interval for 83 of 100 is roughly 74% to 89%, and for 80 of 100 roughly 71% to 87%. The two intervals overlap almost completely.',
          '**Pair the cases.** Of the 100 cases, B fixed 5 failures and broke 2 passes. Only 7 cases flipped, and the net is plus 3.',
          '**Bootstrap.** The paired bootstrap resamples the cases and recomputes the difference 5,000 times. The 95% interval runs from below zero to above zero, so the data cannot separate B from A.',
          '**Apply the rule.** The prewritten rule says ship only if the lower bound is at least 2 points. It is not, and the upper bound is above zero, so the answer is keep testing.',
          '**Act.** The team adds 300 more cases from real traffic, reruns both prompts, and the interval narrows. If B\'s gain is real the lower bound will clear the bar, and if not they have saved themselves a regression.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Repeats do not add cases',
        body: 'Running the same 100 cases five times averages model randomness but leaves the case-sampling error unchanged. Only new, independent cases narrow that interval.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Evan Miller\'s essay "Adding Error Bars to Evals" (2024, on arXiv) argues for reporting standard errors and paired comparisons in language-model evaluations, and is a short, practical read. Any introductory text on the bootstrap (Efron and Tibshirani) covers the resampling idea in depth, and the Wilson interval is described in most statistics references. These methods assume independent cases, so check that assumption on your data. If you handle high-stakes decisions, involve someone with statistics training, because the choice of method matters more as the stakes rise.',
      ],
    },
  ],
  takeaways: [
    'A pass rate on n cases has a standard error of about the square root of p(1 − p)/n; at 80% on 100 cases the 95% interval is roughly plus or minus 8 points.',
    'Use the Wilson interval for pass rates; it stays inside 0 and 1 and works for small n.',
    'About 385 independent cases give plus or minus 5 points and about 1,070 give plus or minus 3; width shrinks with the square root of the number of cases.',
    'Compare two systems on the same cases with a paired bootstrap; only the cases that flipped carry information.',
    'More cases cut case-sampling noise; repeated runs cut model noise; calibration handles judge noise. They are not interchangeable.',
    'Write a ship, reject or keep-testing rule before seeing results, hold out a test set, and distrust a winner picked from a long list of variants.',
  ],
  recall: [
    {
      prompt: 'About how wide is the 95% interval for an 80% pass rate on 100 cases?',
      answer: 'Roughly plus or minus 8 percentage points, so 72% to 88%.',
    },
    {
      prompt: 'Why compare systems on the same cases?',
      answer: 'Shared easy and hard cases add noise that says nothing about the change. A paired comparison uses only the cases where the systems disagree.',
    },
    {
      prompt: 'Does running the same eval five times shrink the interval from case sampling?',
      answer: 'No. Repeats average model randomness. Only more independent cases reduce case-sampling error.',
    },
    {
      prompt: 'What are the three outcomes of a good decision rule?',
      answer: 'Ship, reject or keep testing, decided in advance from whether the interval clears the minimum useful gain.',
    },
    {
      prompt: 'What is the multiple-comparison trap?',
      answer: 'Trying many variants on one set and keeping the best, so a winner emerges by luck. Hold out a test set and limit the number of variants.',
    },
  ],
  exercises: [
    {
      title: 'A ship, reject or keep-testing rule',
      prompt:
        'Write `decide(a, b, min_gain)` using `paired_bootstrap`. Return `"ship"` when the lower end of the 95% interval is at least `min_gain`, `"reject"` when the upper end is at or below zero, and `"keep testing"` otherwise. Test all three outcomes, including a case where two systems have the same overall pass rate on different cases.',
      hints: [
          'Unpack the three values returned by the bootstrap: the observed difference, the lower bound and the upper bound.',
          'Check the ship condition first, then the reject condition, and fall through to keep testing.',
          'Build the third test from `[1, 0] * 20` and `[0, 1] * 20`: the rates match but every case flips.',
        ],
      solution: [
          {
            lang: 'python',
            file: 'ex_decide.py',
            code: `from evalstats import paired_bootstrap


def decide(a: list[int], b: list[int], min_gain: float = 0.02) -> str:
    """Ship only when we are confident the gain is real AND big enough to matter. Reject only when confident it is worse."""
    _, low, high = paired_bootstrap(a, b)
    if low >= min_gain:
        return "ship"
    if high <= 0:
        return "reject"
    return "keep testing"            # the interval is too wide to say: add cases before arguing`,
          },
          {
            lang: 'python',
            file: 'test_ex_decide.py',
            code: `from ex_decide import decide


def test_ship_when_a_clear_gain_beats_the_minimum():
    a = [0] * 40 + [1] * 60
    b = [1] * 30 + [0] * 10 + [1] * 60
    assert decide(a, b) == "ship"


def test_reject_when_clearly_worse():
    a = [1] * 100
    b = [0] * 30 + [1] * 70
    assert decide(a, b) == "reject"


def test_keep_testing_when_the_interval_straddles_zero():
    a = [1, 0] * 20
    b = [0, 1] * 20                               # same overall rate, different cases
    assert decide(a, b) == "keep testing"`,
          },
        ],
      explanation:
        'The rule uses the interval, not the point estimate, so a lucky three-point gain on a small set lands in keep testing. Writing it as code before the run removes the temptation to move the goalposts.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'Interval-aware reporting for your own eval: Wilson intervals on every pass rate, a paired bootstrap comparing two prompt or model versions, a computed case budget for the margin you need, and a decision rule committed before the comparison is run.',
    minutes: 90,
    steps: [
      'Take the golden set from your CI gate and report the pass rate for the current system with a Wilson interval, per category.',
      'Compute how many cases you would need for plus or minus 5 and plus or minus 3 points, and compare with what you have.',
      'Write the decision rule (minimum useful gain and the three outcomes) in a file and commit it.',
      'Run two versions of your prompt on the same cases, compare them with the paired bootstrap, and apply the rule.',
      'If the answer is keep testing, collect 100 more real cases and rerun; write down how the interval changed.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A system scores 80% on 100 independent cases. Roughly what is the 95% interval on its true pass rate?',
      [
        'About 72% to 88%, or plus or minus 8 points',
        'About 79% to 81%, or plus or minus 1 point',
        'About 60% to 100%, or plus or minus 20 points',
        'Exactly 80%, since 100 cases are enough',
      ],
      0,
      'The standard error is about 4 points, so the 95% interval is roughly twice that on each side.',
    ),
    q(
      'Which is better',
      'Prompts A and B ran on the same 100 cases. Which comparison is more sensitive?',
      [
        'A paired comparison of the cases where they differ',
        'Two separate intervals compared by eye afterwards, side by side',
        'The overall pass rates compared as single numbers',
        'The average length of the two sets of answers',
      ],
      0,
      'Shared difficulty adds noise that a paired comparison removes, so it detects smaller real differences.',
    ),
    q(
      'Predict the output',
      'How many independent cases does the rough formula give for a 95% interval of plus or minus 5 points at the worst case, p = 0.5?',
      [
        '385',
        '100',
        '1,070',
        '38',
      ],
      0,
      '1.96 squared times 0.25 divided by 0.05 squared is about 384.2, which rounds up to 385.',
      `import math
print(math.ceil(1.96**2 * 0.5 * 0.5 / 0.05**2))`,
    ),
    q(
      'Spot the bug',
      'A team reruns the same 100 cases ten times and reports a very narrow interval. What is wrong?',
      [
        'Repeats average model noise but not case-sampling noise',
        'Ten runs is too few to compute any interval at all',
        'The cases should be shuffled between every single run',
        'A narrow interval means the model temperature was too high',
      ],
      0,
      'The interval from repeated runs on one fixed set ignores the uncertainty from which cases were chosen. Only more cases reduce that.',
      `scores = [run_eval(cases) for _ in range(10)]
low, high = min(scores), max(scores)   # says nothing about the case sample`,
    ),
    q(
      undefined,
      'Twenty prompt variants are tried on one set and the best wins by four points. What is the main risk?',
      [
        'The winner may have won by luck among many tries',
        'The set is too large to compare variants fairly',
        'Twenty variants always produce the same pass rate',
        'The best variant must be rejected on principle',
      ],
      0,
      'With many comparisons on one set, some variant looks good by chance. A held-out test set touched once guards against this.',
    ),
    q(
      'Which is better',
      'The interval on B minus A runs from minus 1 to plus 6 points, and your minimum useful gain is 2. What does the rule say?',
      [
        'Keep testing, since the data cannot decide yet',
        'Ship it, because the average gain is above two',
        'Reject it, because the lower end is below two',
        'Stop testing, because the interval includes zero',
      ],
      0,
      'The lower bound does not clear the bar and the upper bound is above zero, so the evidence is too thin either way. Add cases.',
    ),
  ],
};
