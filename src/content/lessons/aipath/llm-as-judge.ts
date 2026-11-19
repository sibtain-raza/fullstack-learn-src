import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const llmAsJudge: LessonSource = {
  id: 'aip-llm-as-judge',
  title: 'LLM-as-judge: using a model to grade outputs without fooling yourself',
  level: 'Advanced',
  summary:
    'When a criterion needs judgement, a model can grade at scale, but only if you design and validate the judge: binary criteria with written rubrics, one criterion per judge, position and verbosity bias controls, agreement with human labels measured with a confusion matrix, correction of the judge\'s error rates, and the limits of self-preference and over-trust.',
  objectives: [
    'Write a judge prompt with a narrow binary criterion, a rubric, examples and a reasoning-then-verdict format',
    'Identify judge biases (position, verbosity, self-preference) and apply controls such as order swapping',
    'Validate a judge against human labels using agreement, true-positive and true-negative rates',
    'Decide when to use a judge, when to use code, and when a human must decide',
  ],
  sections: [
    {
      heading: 'What a judge is for, and how to write one',
      paragraphs: [
        'Some quality criteria cannot be checked by code: "does this reply address the customer\'s actual question", "is the tone appropriate for an angry customer", "is the summary faithful to the source". A person can judge these, but people are slow and expensive, so teams use a **language model as a judge**: a prompt that shows the model an input, an output and a criterion and asks for a verdict. The judge is itself an LLM application, with all the usual failure modes, so it must be **evaluated like any other component**. A judge that nobody has checked against human labels is an unvalidated metric: it produces numbers that look scientific and may mean little.',
        'Good judges share design habits. **One criterion per judge**: "is the answer factually supported by the passages" is one judge, "is it polite" is another; asking for an overall quality score mixes unrelated things and gives unactionable numbers. **Binary verdicts** (pass or fail, with a definition of each) are more consistent and easier to validate than 1-to-10 scales, where the difference between a 6 and a 7 is noise. Practitioners such as Hamel Husain and Eugene Yan recommend this (their posts were located by search in this research and not read in full, so verify). **Write a rubric** that defines the criterion precisely, with examples of pass and fail, including borderline cases drawn from your error analysis. **Ask for reasoning before the verdict** (a short explanation first, then `PASS` or `FAIL`), which usually improves accuracy and gives you something to read when you disagree. Give the judge **only what it needs** (the question, the output and, for faithfulness, the retrieved passages), and use a **strong model at low temperature**, since judging is a smaller number of calls than generation and quality matters more than speed.',
        'Judges also allow **reference-based** and **reference-free** forms. With a reference answer, the judge compares the output with it ("does the answer contain the same facts as the reference?"), which is easier and more reliable. Without one, the judge assesses against the criterion alone (tone, safety, groundedness in the supplied context). A third form is **pairwise comparison** ("which of A and B is better for this criterion"), useful for choosing between two prompts or models, where relative judgement is easier than absolute scoring, but subject to the position bias described next.',
      ],
      code: [
        {
          lang: 'python',
          file: 'judge.py',
          code: `import json

FAITHFUL = """You are grading whether an ANSWER is fully supported by the PASSAGES.

Definition:
- PASS: every factual claim in the answer is stated in or directly follows from the passages.
- FAIL: the answer contains at least one claim not supported by the passages, or contradicts them.
Ignore style and length. Do not use outside knowledge.

Example of FAIL: passages say "refunds within 14 days"; answer says "refunds within 30 days".
Example of PASS: passages say "refunds within 14 days"; answer says "you have two weeks to ask for a refund".

PASSAGES:
{passages}

ANSWER:
{answer}

First write two sentences of reasoning. Then on a new line write exactly VERDICT: PASS or VERDICT: FAIL."""


def judge_faithful(llm, passages: str, answer: str) -> dict:
    out = llm.complete([{"role": "user", "content": FAITHFUL.format(passages=passages, answer=answer)}],
                       max_tokens=250, temperature=0.0).text
    last = out.strip().splitlines()[-1].upper()
    if "VERDICT: PASS" in last:   return {"pass": True, "reason": out}
    if "VERDICT: FAIL" in last:   return {"pass": False, "reason": out}
    return {"pass": None, "reason": out}                      # unparsable: count and inspect, never silently treat as pass


PAIRWISE = """Which reply is better at ACKNOWLEDGING THE CUSTOMER'S PROBLEM before offering a fix? Reply with exactly A or B.
Customer: {customer}
A: {a}
B: {b}"""

def compare(llm, customer: str, x: str, y: str) -> str:
    """Run BOTH orders. Position bias: models often favour the first (or last) option. Only trust a consistent winner."""
    r1 = llm.complete([{"role": "user", "content": PAIRWISE.format(customer=customer, a=x, b=y)}], max_tokens=3, temperature=0.0).text.strip()
    r2 = llm.complete([{"role": "user", "content": PAIRWISE.format(customer=customer, a=y, b=x)}], max_tokens=3, temperature=0.0).text.strip()
    if r1 == "A" and r2 == "B": return "x"
    if r1 == "B" and r2 == "A": return "y"
    return "tie"                                              # the verdict flipped with order, so it reflects position, not quality`,
        },
      ],
    },
    {
      heading: 'Biases, validation and correcting the judge',
      paragraphs: [
        'Research on LLM judges (the MT-Bench and Chatbot Arena work from LMSYS is the well-known study; I am citing it from memory and it was not fetched in this research, so check it) and practitioner experience point to recurring biases. **Position bias**: in pairwise comparisons the judge often prefers the first (or the last) answer, so run both orders and accept only consistent verdicts. **Verbosity bias**: longer, more elaborate answers are rated higher regardless of correctness, so state "ignore length" in the rubric and test with a deliberately padded wrong answer. **Self-preference**: a model may favour text written by itself or by a similar model, so avoid using the same model as both generator and judge when comparing models. **Style over substance**: confident, well-formatted wrong answers can pass. **Sensitivity to prompt wording**: small changes to the rubric change verdicts, which is why the rubric is versioned and the judge is re-validated when it changes.',
        '**Validation** is the step that separates a metric from a guess. Take 50 to 100 cases and have a domain expert label each one as pass or fail for the criterion, ideally including the hard borderline cases. Run the judge on the same cases and build a **confusion matrix**. The overall agreement rate alone is misleading when classes are imbalanced (if 90% of outputs are good, a judge that always says PASS agrees 90% of the time), so compute the **true positive rate** (of the truly good outputs, how many does the judge pass) and the **true negative rate** (of the truly bad ones, how many does it catch). For a regression detector, the true negative rate matters most: a judge that misses real failures gives false comfort. Read the **disagreements** one by one, and revise the rubric or add examples until the judge\'s behaviour matches the expert\'s on cases that matter. Then **freeze** the judge version, and re-validate whenever the judge model or prompt changes.',
        'Even a validated judge has error rates, so treat its aggregate numbers with care. If the judge passes 90% of outputs, the real pass rate depends on its true positive and true negative rates: the observed rate is `TPR × p + (1 − TNR) × (1 − p)`, where `p` is the true rate, so you can solve for `p` (the correction used in the practitioner literature on judge-based measurement; check the algebra on your own numbers). Use **confidence intervals**, since a pass rate on 50 cases has wide uncertainty (about ±14 percentage points at 95% confidence near 50%). And remember the limits: use **code checks** for anything computable, **humans** for high-stakes decisions and for periodic audits of the judge itself (sample 20 judged cases a month), and be wary of optimising the application directly against the judge, which invites exploiting its quirks (**Goodhart\'s law**: when a measure becomes a target it stops being a good measure).',
      ],
      code: [
        {
          lang: 'python',
          file: 'validate_judge.py',
          code: `import math


def confusion(human: list[bool], judge: list[bool]) -> dict:
    tp = sum(h and j for h, j in zip(human, judge))                 # truly good, judge says pass
    tn = sum((not h) and (not j) for h, j in zip(human, judge))     # truly bad, judge catches it
    fp = sum((not h) and j for h, j in zip(human, judge))           # truly bad, judge MISSES it: the dangerous error for regression tests
    fn = sum(h and (not j) for h, j in zip(human, judge))
    return {"tp": tp, "tn": tn, "fp": fp, "fn": fn,
            "agreement": (tp + tn) / len(human),
            "tpr": tp / (tp + fn) if tp + fn else float("nan"),
            "tnr": tn / (tn + fp) if tn + fp else float("nan")}


def corrected_pass_rate(observed: float, tpr: float, tnr: float) -> float:
    """Solve observed = tpr*p + (1 - tnr)*(1 - p) for the true pass rate p, clipped to [0, 1]."""
    p = (observed - (1 - tnr)) / (tpr + tnr - 1)
    return min(1.0, max(0.0, p))


def wilson_interval(passes: int, n: int, z: float = 1.96) -> tuple[float, float]:
    """95% confidence interval for a pass rate; wide when n is small."""
    p = passes / n
    centre = (p + z * z / (2 * n)) / (1 + z * z / n)
    half = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / (1 + z * z / n)
    return centre - half, centre + half


# 80 human-labelled cases, 64 truly good (80% good). The lazy judge that always says PASS:
human = [True] * 64 + [False] * 16
lazy = [True] * 80
print(confusion(human, lazy))                         # agreement 0.80 looks fine, but tnr = 0.0: it catches NO failures

# a judge with tpr 0.95 but tnr only 0.70 (it lets 30% of bad outputs through). It passes 78% of outputs in production:
print(round(corrected_pass_rate(0.78, 0.95, 0.70), 3))   # 0.738: the true rate is lower than the observed 78%
print([round(x, 2) for x in wilson_interval(35, 50)])    # 35/50 passes: roughly 0.56 to 0.81, so do not over-read small differences`,
        },
      ],
      walkthrough: {
        title: 'Building and validating a tone judge for support replies',
        steps: [
          'The product team wants to know whether replies "acknowledge the customer\'s problem before offering a fix". Code cannot check this, so a judge is justified. The criterion is narrow and binary: PASS if the first two sentences recognise the specific problem, FAIL otherwise.',
          '**Rubric.** From error analysis you pick 12 real examples (6 pass, 6 fail, including borderline replies that apologise generically without naming the problem) and put four of them in the prompt, with explanations. The format is two sentences of reasoning, then a verdict line.',
          '**Human labels.** A support lead labels 80 replies pass or fail in about 40 minutes, without seeing the judge\'s answers. Those labels are the ground truth for this criterion.',
          '**First validation.** The judge agrees on 85% of cases, but the confusion matrix shows a true negative rate of only 60%: it passes replies that apologise generically ("sorry for the inconvenience") because they sound empathetic. This is a verbosity and style bias in action.',
          '**Fix.** You read the 8 missed failures, add two of them as FAIL examples with the reason ("apology does not name the delayed refund"), and add the line "a generic apology without the specific problem is FAIL". Rerunning on the remaining cases (the examples you added are removed from the validation set) gives TNR 0.85 and TPR 0.93.',
          '**Use and audit.** The judge is frozen as version 2 and used in CI on the golden set, always with the code checks. Each month you sample 20 judged replies for the lead to re-label, and you re-run the validation whenever the judge model changes. The team reports pass rates with intervals and does not celebrate a two-point change on 50 cases.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Agreement can hide a useless judge',
        body: 'A judge that always says PASS agrees with humans whenever most outputs are good. Report the true positive and true negative rates separately, and read the disagreements.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The MT-Bench and Chatbot Arena paper from LMSYS studies LLM judges and their biases (cited from memory here; look it up on arXiv and verify). Hamel Husain\'s and Shreya Shankar\'s writing on evals, and Eugene Yan\'s product-evals post, give the practitioner recipe for binary judges and validation (located by search in this research but not read in full). The Ragas repository (verified to exist) implements judge-based metrics for RAG, and promptfoo (verified, MIT) supports model-graded assertions, which the next lessons use. Treat any off-the-shelf judge as a draft to validate on your own labels.',
      ],
    },
  ],
  takeaways: [
    'Use a judge only for criteria that code cannot check, and treat the judge as an application that needs its own evaluation.',
    'Write one narrow binary criterion per judge, with a rubric, examples, reasoning before the verdict and a strong model at low temperature.',
    'Control biases: swap order in pairwise comparisons, state that length is irrelevant, and avoid self-judging when comparing models.',
    'Validate against 50 to 100 expert labels using true positive and true negative rates, not only overall agreement, and read the disagreements.',
    'Report pass rates with confidence intervals and correct for judge error where it matters; small samples give wide uncertainty.',
    'Audit the judge regularly, freeze its version, and do not optimise directly against it.',
  ],
  recall: [
    {
      prompt: 'Why use binary verdicts instead of 1-to-10 scores?',
      answer: 'They are more consistent across runs and judges, easier to validate against human labels and easier to act on than scales whose neighbouring scores differ by noise.',
    },
    {
      prompt: 'What is position bias and how do you control it?',
      answer: 'The judge tends to prefer the first (or last) option in a comparison; run both orders and accept only verdicts that stay the same.',
    },
    {
      prompt: 'Why is overall agreement a poor judge metric?',
      answer: 'With imbalanced classes a judge that always passes can agree often while catching no failures; true positive and true negative rates expose that.',
    },
    {
      prompt: 'Which rate matters most when the judge guards against regressions?',
      answer: 'The true negative rate: of the truly bad outputs, how many the judge catches, since missed failures give false comfort.',
    },
    {
      prompt: 'What is Goodhart\'s law in this context?',
      answer: 'If you optimise the application directly against the judge\'s score, it learns the judge\'s quirks and the score stops reflecting real quality.',
    },
  ],
  exercises: [
    {
      title: 'Build, validate and correct a judge',
      prompt:
        '(1) Pick one criterion from your error analysis and write a binary rubric with four examples. (2) Have a person label 60 outputs for it (or label them yourself first, then re-label after a day to measure your own consistency). (3) Implement the judge and compute the confusion matrix, TPR and TNR. (4) Read every disagreement, revise the rubric, remove added examples from the validation set, and rerun. (5) Test position bias with a pairwise judge in both orders and verbosity bias with a padded wrong answer. (6) Compute the corrected pass rate and a Wilson interval for the pass rate on your golden set.',
      hints: [
        'Keep the examples used in the prompt out of the validation cases.',
        'Label first, then look at the judge, so that its answers do not anchor you.',
        'Count unparsable judge outputs as a separate category.',
        'Check that the correction does not divide by zero when TPR plus TNR is near 1.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'judge_report.py',
          code: `from judge import judge_faithful
from validate_judge import confusion, corrected_pass_rate, wilson_interval

human = [bool(x) for x in human_labels]                      # from your annotation sheet
judge = [judge_faithful(llm, p, a)["pass"] for p, a in cases]
unparsable = sum(j is None for j in judge)
judge = [bool(j) for j in judge]                              # treat None as fail while you investigate

m = confusion(human, judge)
print(m, "unparsable:", unparsable)
observed = sum(judge) / len(judge)
print("corrected pass rate:", round(corrected_pass_rate(observed, m["tpr"], m["tnr"]), 3))
print("95% interval for observed:", [round(x, 2) for x in wilson_interval(sum(judge), len(judge))])`,
        },
      ],
      explanation:
        'The report separates agreement from the two error rates, flags unparsable outputs and states uncertainty. Reading disagreements is the step that improves the rubric.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A frozen, validated binary judge with measured TPR and TNR on 60+ expert labels, bias tests for order and verbosity, and a pass-rate report with intervals and correction.',
    minutes: 120,
    steps: [
      'Choose one criterion and write the rubric and four examples in a versioned prompt file.',
      'Collect 60 or more expert labels without showing judge outputs, and keep them in the repository.',
      'Run the judge, compute the confusion matrix, read all disagreements and improve the rubric. Record versions and metrics.',
      'Run the position and verbosity bias tests and write down the observed effects and mitigations.',
      'Apply the judge to the golden set and report the pass rate with an interval and the corrected estimate.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Eighty outputs are 80% good in truth. A judge always answers PASS. What are its agreement and true negative rate?',
      [
        'Agreement 0.80 and true negative rate 0.0',
        'Agreement 1.0 and true negative rate 1.0',
        'Agreement 0.20 and true negative rate 0.0',
        'Agreement 0.80 and true negative rate 0.8',
      ],
      0,
      'It is right on all good outputs (80%) and wrong on all bad ones, so agreement is 0.8 while it catches none of the failures.',
      `human = [True]*64 + [False]*16\njudge = [True]*80\nprint(confusion(human, judge))`,
    ),
    q(
      undefined,
      'In pairwise judging, a model prefers A when the pair is (x, y) and prefers A again when the pair is swapped to (y, x). What does that suggest?',
      [
        'Position bias, so the verdict should be treated as a tie',
        'That x is clearly better than y, because x was first once',
        'That y is clearly better than x, because it was first once',
        'That both answers are perfect and need no further review',
      ],
      0,
      'The verdict followed the position, not the content. Only a verdict that is stable under swapping reflects quality.',
    ),
    q(
      'Which is better',
      'You need to grade whether answers are supported by retrieved passages. Which judge design is better?',
      [
        'A binary faithfulness rubric with examples and reasoning first',
        'One prompt that rates helpfulness, tone, accuracy and style together from 1 to 10',
        'A prompt that only says "is this good?" and returns a single word to the caller',
        'A judge that sees only the answer and never the passages that supported it',
      ],
      0,
      'Narrow binary criteria with rubrics are consistent and validatable. Faithfulness needs the passages, and mixed scores cannot be acted on.',
    ),
    q(
      'Spot the bug',
      'A team says "our judge is 92% accurate" after testing on a set where 92% of outputs were good. What did they miss?',
      [
        'An always-pass judge scores the same; report TPR and TNR',
        'Accuracy cannot be computed for a judge unless the outputs are all different',
        'The set should have contained only bad outputs so that errors are visible',
        'The judge must be run at a high temperature to be measured fairly',
      ],
      0,
      'On imbalanced data overall accuracy hides the failure-catching rate. The true negative rate is what shows whether failures are detected.',
      `agreement = sum(h == j for h, j in zip(human, judge)) / len(human)   # 0.92`,
    ),
    q(
      undefined,
      'Why should the judge model usually differ from the model under test when comparing models?',
      [
        'Models can favour their own style, so a different judge reduces self-preference',
        'A model cannot read text that it generated itself on an earlier request',
        'Providers forbid sending a model\'s answers back to the same model',
        'Different models use different tokenisers, which makes judging impossible',
      ],
      0,
      'Self-preference is a documented tendency. Using a separate judge, validated against human labels, reduces that bias.',
    ),
    q(
      undefined,
      'A pass rate measured on 50 cases moves from 70% to 72%. How should you read it?',
      [
        'As within the noise, since the interval on 50 cases is about ten points or more wide',
        'As proof that the change is an improvement worth deploying immediately',
        'As proof that the judge is biased toward the newer prompt version',
        'As a sign that the set should be reduced to ten cases to be stable',
      ],
      0,
      'With 50 cases the 95% interval spans roughly ±13 points, so a two-point difference is not distinguishable from noise.',
    ),
  ],
};
