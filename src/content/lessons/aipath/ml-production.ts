import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mlProduction: LessonSource = {
  id: 'aip-ml-production',
  title: 'Models in production: skew, offline versus online metrics and experiments',
  level: 'Intermediate',
  summary:
    'What changes when a model leaves the notebook: training-serving skew and feature parity, the gap between offline and online metrics, A/B testing a model, monitoring for drift, latency and cost as first-class metrics, and the engineering principles from Google\'s Rules of ML and the hidden-technical-debt paper that keep ML systems maintainable.',
  objectives: [
    'Explain training-serving skew and design for feature parity between training and serving',
    'Distinguish offline metrics from online business metrics, and run a sound A/B test of a model',
    'Monitor a deployed model for data drift and quality problems with a simple drift statistic',
    'Describe why ML systems accumulate technical debt and how to keep them maintainable',
  ],
  sections: [
    {
      heading: 'Skew: the model sees different data in production',
      paragraphs: [
        'A model is trained on a table, but it is served on live requests, and the two are produced by different code paths. **Training-serving skew** is any difference between the features the model saw in training and the features it sees in production, and it is among the most common reasons a model that looked excellent offline performs badly online. Its sources are mundane: a feature computed in a SQL job for training and reimplemented in application code for serving (with a different time zone, rounding or null handling), a lookup table that was current at training time and stale at serving time, a categorical value that exists in production but was never seen in training, or a library version difference. Google\'s *Rules of Machine Learning* lists skew prevention among its central rules and recommends logging the features actually used at serving time, then training on those logged values, so the training data is by construction what the model will see.',
        'The structural defences are well known. Use **one implementation** of feature computation for both paths, by packaging preprocessing with the model (a scikit-learn `Pipeline` or a feature-transform graph exported with the model), or by a **feature store**, a system that defines each feature once and serves it consistently for offline training and low-latency online lookup (Uber\'s Michelangelo Palette and Airbnb\'s Zipline are published examples, which the research for this path saw only through secondary summaries). Add **tests** that run the same raw example through the training path and the serving path and assert the features match. And watch for the related problem of **point-in-time correctness**: when building training data from history, each feature must be the value that was known **at the time of the prediction**, not the value as of today, or you leak the future into training.',
        'Skew is also a data-quality problem in disguise. Validate inputs at the serving boundary: schema, types, ranges, missing-value rates and categorical values. Reject or flag impossible inputs rather than letting the model produce a confident wrong answer, and log what was rejected. The habit of treating a model as one component with an input contract, as you would treat any service, prevents a large class of production incidents.',
      ],
      code: [
        {
          lang: 'python',
          file: 'serving_parity.py',
          code: `import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

rng = np.random.default_rng(0)
df = pd.DataFrame({
    "age": rng.integers(18, 75, 2000).astype(float),
    "plan": rng.choice(["free", "pro", "team"], 2000),
    "sessions_7d": rng.poisson(5, 2000).astype(float),
})
y = ((df["sessions_7d"] < 3) & (df["plan"] == "free")).astype(int)         # churn-like label

# ONE object holds both the preprocessing and the model, so training and serving cannot drift apart
pre = ColumnTransformer([
    ("num", StandardScaler(), ["age", "sessions_7d"]),
    ("cat", OneHotEncoder(handle_unknown="ignore"), ["plan"]),            # an unseen category at serving time does not crash
])
model = Pipeline([("pre", pre), ("clf", HistGradientBoostingClassifier(random_state=0))]).fit(df, y)
joblib.dump(model, "model.joblib")                                         # ship this single artefact (and record library versions)

# serving: load the same artefact and validate inputs at the boundary
loaded = joblib.load("model.joblib")
def predict(request: dict) -> float:
    row = pd.DataFrame([request])
    if not (0 <= row.loc[0, "age"] <= 120):
        raise ValueError("age out of range")                               # reject impossible input; log it; do not guess
    return float(loaded.predict_proba(row)[0, 1])

print(predict({"age": 31, "plan": "free", "sessions_7d": 1}))
print(predict({"age": 31, "plan": "enterprise", "sessions_7d": 1}))       # new category: handled, not a crash`,
        },
      ],
    },
    {
      heading: 'Offline metrics, online metrics and experiments',
      paragraphs: [
        'Offline metrics (accuracy, PR-AUC, RMSE on a held-out set) tell you whether a model fits historical data. **Online metrics** (click-through, conversion, revenue, retention, fraud losses, support tickets) tell you whether it changes outcomes in the real system, and the two often disagree. A recommender with better offline accuracy may lower engagement because the held-out set was generated by the old system\'s recommendations (a feedback loop that biases the data), because latency rose, or because the metric rewarded the wrong thing. Booking.com\'s paper on lessons from many deployed models, as summarised in a secondary source seen in the research for this path, reported that gains in an offline metric did not reliably translate into business value and that every model was validated with a randomised experiment. Treat that as a reported practitioner finding, not a law, but the discipline it describes is standard: **a model is a hypothesis about the business, and an online experiment tests it**.',
        'The standard tool is the **A/B test** (a randomised controlled experiment). Randomly assign users (not requests, to avoid one user seeing both variants) to control (the current system) and treatment (the new model), run for long enough, and compare a pre-chosen **primary metric** with a statistical test. Sound practice has a few rules. Decide the metric, the minimum effect worth detecting and the sample size **before** starting, using a power calculation (detecting a 1% relative change in a 5% conversion rate needs hundreds of thousands of users per arm). Do not **peek** and stop when the result looks significant, which inflates false positives. Watch **guardrail metrics** (latency, error rate, cost, complaints) that must not get worse. Check for **sample-ratio mismatch** (the split should match the design, otherwise assignment is broken). And remember that statistical significance is not business significance: a tiny but "significant" lift may not justify the added complexity.',
        'Sometimes a full A/B test is too slow or risky, so use staged rollouts. **Shadow mode** runs the new model on live traffic and logs its predictions without acting on them, so you can compare them with the incumbent safely. A **canary** sends a small percentage of traffic to the new model while monitoring guardrails, and **interleaving** (for ranking) mixes results from two rankers in one list and measures which gets the clicks, needing far less traffic than a split test. For LLM features the same ideas apply, with the additional difficulty that outputs are text: the later evaluation track shows how to build offline evals that predict online quality, and online experiments still decide.',
      ],
    },
    {
      heading: 'Monitoring and drift: models decay',
      paragraphs: [
        'A deployed model\'s world keeps changing, so its performance decays even if the code never does. **Data drift** (covariate shift) is a change in the distribution of the inputs: a new user segment, a changed upstream data format, a seasonal pattern. **Concept drift** is a change in the relationship between inputs and the target: customers\' behaviour after a price change, fraud tactics adapting to your detector. **Label delay** complicates monitoring: for fraud or churn you may only learn the true outcome weeks later, so by the time accuracy visibly drops, a great deal of damage is done. That is why monitoring covers several layers: **system health** (latency, errors, throughput, resource use), **data quality** (missing values, out-of-range values, schema changes, volume), **input drift** (distribution shifts, detectable without labels), **prediction drift** (the distribution of the model\'s outputs shifting), and, when labels arrive, **performance** against the delayed truth.',
        'A simple, widely used drift statistic is the **population stability index** (PSI): bin a feature using the training distribution, compare the share of production data in each bin, and compute `PSI = Σ (actual% − expected%) × ln(actual% / expected%)`. A common rule of thumb reads below 0.1 as stable, 0.1 to 0.25 as a moderate shift to investigate, and above 0.25 as a significant shift; these thresholds are conventions from credit-risk practice, not laws, so calibrate them on your data. Alternatives are the Kolmogorov-Smirnov test for continuous features and the chi-squared test or Jensen-Shannon divergence for categorical ones. With many features, alerts become noisy, so monitor the most important features and the prediction distribution first, and tune thresholds to avoid alert fatigue.',
        'Monitoring is only useful if it triggers a response. Decide in advance what happens on drift: investigate, **retrain** on recent data (on a schedule, or on a trigger), roll back to the previous model, or fall back to a simple rule. This needs the infrastructure covered later in the path: versioned data and models in a registry, reproducible training pipelines, automated evaluation gates before deployment, and the ability to roll back in minutes. Keep a **champion** model in production and evaluate each **challenger** against it before promotion.',
      ],
      code: [
        {
          lang: 'python',
          file: 'psi.py',
          code: `import numpy as np


def psi(expected: np.ndarray, actual: np.ndarray, bins: int = 10, eps: float = 1e-6) -> float:
    """Population stability index of one numeric feature: training distribution vs production."""
    edges = np.quantile(expected, np.linspace(0, 1, bins + 1))            # bin edges from the TRAINING data
    edges[0], edges[-1] = -np.inf, np.inf                                  # cover values outside the training range
    e = np.histogram(expected, edges)[0] / len(expected)
    a = np.histogram(actual, edges)[0] / len(actual)
    e, a = np.clip(e, eps, None), np.clip(a, eps, None)                    # avoid log(0)
    return float(np.sum((a - e) * np.log(a / e)))


rng = np.random.default_rng(0)
train = rng.normal(50, 10, 20_000)
print("same distribution :", round(psi(train, rng.normal(50, 10, 5_000)), 4))   # about 0.00 to 0.01
print("mean shifted by 3 :", round(psi(train, rng.normal(53, 10, 5_000)), 4))   # moderate, roughly 0.05 to 0.15
print("mean shifted by 10:", round(psi(train, rng.normal(60, 10, 5_000)), 4))   # large: investigate or retrain`,
        },
      ],
      walkthrough: {
        title: 'A churn model that was great offline and mediocre online',
        steps: [
          'A team trains a churn model with 0.92 PR-AUC offline on last year\'s data. It goes live and the retention team reports that targeted offers are not reducing churn as predicted. Nobody suspects the model because the offline numbers were strong.',
          '**First check, skew.** Replaying ten production requests through the training code shows that `sessions_7d` was computed in training as sessions over the previous 7 calendar days in UTC, but the serving code computes it over the last 7 days in the user\'s local time, and counts a different event type. The feature values differ for about a third of users: classic training-serving skew.',
          '**Second check, point-in-time correctness.** Training data was built from a snapshot table that included a `support_tickets_30d` column computed at export time, so for old rows it included tickets raised **after** the prediction date. The model had leaked the future, which explains the inflated offline score.',
          '**Fix.** The team moves feature computation into one shared module used by both paths, rebuilds training data with features as of each prediction date, logs the exact serving features, and retrains. Offline PR-AUC falls to a realistic 0.71.',
          '**Experiment.** A randomised A/B test assigns users to the old rule-based targeting or the new model for four weeks, with a pre-registered primary metric (30-day retention among treated users), guardrails (offer cost per user) and a sample size from a power calculation. The model wins by a modest, statistically credible margin.',
          '**Monitoring.** After launch, PSI on the top ten features and on the score distribution runs daily. Three months later the score PSI rises above 0.25 after a pricing change, an alert fires, the team confirms concept drift, retrains on recent data, validates the challenger against the champion offline and in a canary, and promotes it. The lesson is that the offline metric was the beginning of the evidence, not the end.',
        ],
      },
    },
    {
      heading: 'Technical debt and the habits that prevent it',
      paragraphs: [
        'The paper *Hidden Technical Debt in Machine Learning Systems* (Sculley and colleagues, NeurIPS 2015, seen in the research for this path via a secondary listing) argues that an ML model is a small part of a larger system, and that ML adds its own kinds of maintenance cost to ordinary code. Among the issues it describes are **entanglement** (changing one input feature changes the importance and behaviour of all the others, so "changing anything changes everything"), **undeclared consumers** (other systems silently depend on your model\'s output, so improving it can break them), **data dependencies** that are unstable or unversioned, **feedback loops** (the model\'s decisions influence the data it is later trained on), **glue code** and pipeline jungles that surround a library, and configuration debt. The practical lessons are to version data and models, declare consumers, test the whole pipeline and not just the model, and keep the system simple.',
        'Google\'s *Rules of Machine Learning* complements it with advice that experienced teams repeat: launch a good **heuristic or a simple model first** and gather feedback before sophistication; make the **first model simple** and spend effort on the data pipeline and infrastructure; turn heuristics into features; keep **metrics** and the **evaluation** the same through time; treat **latency and cost as metrics**, not afterthoughts; and measure the **delta between training and serving** continuously. Many teams find that the second and third rules save more time than any clever algorithm.',
        'Put together, the production habits are: a reproducible training pipeline, a model registry with versions and lineage, input validation, a single feature implementation, offline evaluation gates, shadow or canary rollout, an online experiment for the metric that matters, monitoring of inputs, outputs and (eventually) performance, a rollback plan, and a clear owner. They are the same engineering discipline you apply to services, extended to data and statistical behaviour, and the later serving and operations track develops them for LLM systems.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Google\'s [Rules of Machine Learning](https://developers.google.com/machine-learning/guides/rules-of-ml/) and the [Hidden Technical Debt](https://papers.nips.cc/paper/5656-hidden-technical-debt-in-machine-learning-systems.pdf) paper are short and free, and the MLOps Zoomcamp repository ([GitHub](https://github.com/DataTalksClub/mlops-zoomcamp), verified; free, no live cohort in 2026) walks through tracking, deployment and monitoring. Evidently and WhyLabs-style drift tools are options for monitoring, but were not researched for this path. The Booking.com paper, *150 Successful Machine Learning Models*, was seen only through a secondary summary, so read the original before quoting it. These links were not all re-checked.',
      ],
    },
  ],
  takeaways: [
    'Training-serving skew, from different code paths or stale data, is a leading cause of models that look good offline and fail in production.',
    'Prevent skew with one implementation of the features (a pipeline or feature store), logged serving features, parity tests and point-in-time correct training data.',
    'Offline metrics test fit to history; online experiments test the effect on the business, and the two can disagree.',
    'A sound A/B test fixes the metric, effect size and sample size in advance, randomises by user, watches guardrails and does not peek.',
    'Monitor system health, data quality, input drift (such as PSI) and prediction drift, and plan the response: retrain, roll back or fall back.',
    'ML systems accrue entanglement, hidden consumers and feedback loops; version data and models, keep the system simple and start with a heuristic or simple model.',
  ],
  recall: [
    {
      prompt: 'What is training-serving skew, and how do you prevent it?',
      answer: 'A difference between the features seen in training and in production, often because they are computed by different code. Prevent it with one implementation (pipeline or feature store), logged serving features, parity tests and input validation.',
    },
    {
      prompt: 'What is point-in-time correctness?',
      answer: 'When building training data from history, each feature must be the value known at the time of the prediction, not a later value, or the model leaks the future.',
    },
    {
      prompt: 'Why can offline gains fail to appear online?',
      answer: 'The held-out data may reflect the old system (a feedback loop), the metric may not match the business goal, latency may increase, or the training data may have skew or leakage. Only a randomised online experiment shows the real effect.',
    },
    {
      prompt: 'Name four rules of a sound A/B test.',
      answer: 'Decide the metric, effect size and sample size beforehand; randomise by user; do not peek and stop early; watch guardrail metrics and check for sample-ratio mismatch.',
    },
    {
      prompt: 'What does PSI measure and how is it read?',
      answer: 'The shift of a feature\'s distribution relative to the training distribution: Σ (actual% − expected%) ln(actual% / expected%). Roughly below 0.1 stable, 0.1 to 0.25 moderate, above 0.25 large, as conventions to calibrate.',
    },
  ],
  exercises: [
    {
      title: 'Build a parity test and a drift monitor',
      prompt:
        '(1) Write a training feature function in pandas and a separate serving feature function that takes a single dict, with a deliberate difference (for example integer division versus float). Write a test that runs the same 100 raw examples through both and reports the features that differ. (2) Fix it by routing both through one function and make the test pass. (3) Implement PSI and apply it to three features of a dataset where you shift one feature after a "deployment date". (4) Decide thresholds and write the runbook for what happens when each feature crosses them. (5) Design an A/B test for this model: metric, minimum detectable effect, approximate sample size per arm (use a normal approximation), and two guardrails.',
      hints: [
        'Use np.allclose, per column, and print which columns fail and by how much.',
        'The shared function should be imported by both the training script and the serving code.',
        'PSI needs bin edges from the training data, applied to production data.',
        'For a conversion rate p and a relative lift d, n per arm is about 16 p (1 − p) / (p d)² at 80% power and 5% significance.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'solution.py',
          code: `import numpy as np
import pandas as pd

# (1) deliberate skew: pandas float division in training, integer division in serving
def train_features(df: pd.DataFrame) -> pd.DataFrame:
    return pd.DataFrame({"sessions_per_day": df["sessions_7d"] / 7})

def serve_features(row: dict) -> dict:
    return {"sessions_per_day": row["sessions_7d"] // 7}              # BUG: integer division

raw = pd.DataFrame({"sessions_7d": np.random.default_rng(0).integers(0, 40, 100)})
train = train_features(raw)
serve = pd.DataFrame([serve_features(r) for r in raw.to_dict("records")])
bad = [c for c in train.columns if not np.allclose(train[c], serve[c])]
print("columns that differ:", bad)                                     # ['sessions_per_day']

# (2) the fix: one function used by both paths
def features(sessions_7d):
    return {"sessions_per_day": sessions_7d / 7}
def test_parity():
    train2 = pd.DataFrame(features(raw["sessions_7d"]))
    serve2 = pd.DataFrame([features(s) for s in raw["sessions_7d"]])
    assert np.allclose(train2, serve2)
test_parity()

# (5) sample size per arm for a conversion rate of 5% and a 5% relative lift (80% power, alpha 0.05)
p, d = 0.05, 0.05
n = 16 * p * (1 - p) / (p * d) ** 2
print(int(n), "users per arm")                                         # about 121,600
# guardrails: p99 latency must not rise by more than 10%; cost per user must not rise by more than 5%.
# runbook: PSI > 0.25 on a top-10 feature -> page the owner, check upstream changes, compare with the champion on fresh labels,
# retrain or roll back if live precision drops below the agreed floor.`,
        },
      ],
      explanation:
        'The parity test catches the integer-division bug immediately because it compares the two code paths on the same raw rows, and routing both through one function removes the class of bug. The sample-size formula shows why small relative lifts on low base rates need very large experiments. The runbook turns a drift number into a decision.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A small project with a single packaged model and preprocessing artefact, input validation, a feature parity test, a PSI drift monitor on simulated data, and a written A/B test plan.',
    minutes: 75,
    steps: [
      'Train a pipeline (preprocessing plus model) on synthetic data, save it with joblib, and write a `predict` function that validates inputs. Test it with an unseen category and an impossible age.',
      'Create a deliberate skew between a training feature and a serving feature, and write the parity test that catches it. Fix it and keep the test in the repository.',
      'Simulate 30 days of production data in which one feature drifts after day 10. Compute daily PSI for each feature and the model score, plot them, and mark the day an alert would fire at 0.25.',
      'Write a one-page A/B plan: primary metric, minimum detectable effect, sample size per arm, duration, guardrails, and the rollback rule.',
      'Write a rollout checklist (offline gate, shadow, canary, A/B, full rollout, monitoring, owner) and a short note on which item would have caught each bug in the walkthrough.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The model scores 0.93 offline but performs poorly in production. A feature is computed with float division in training and integer division in serving. What is this called?',
      [
        'Training-serving skew',
        'Concept drift in the target',
        'Label noise in the data',
        'Regularisation failure',
      ],
      0,
      'The same feature is computed differently in the two paths, so the model sees different values in production than it was trained on. Use one shared implementation.',
      `# training\ndf["per_day"] = df["sessions_7d"] / 7\n# serving\nper_day = sessions_7d // 7`,
    ),
    q(
      undefined,
      'When building training data from history, what does point-in-time correctness require?',
      [
        'Each feature must be the value known at the time of the prediction',
        'Each feature must be computed with the latest data available today',
        'Each row must be sorted by the order in which the labels arrived',
        'Each feature must be standardised using the whole dataset first',
      ],
      0,
      'Using later values leaks the future into training and inflates offline metrics. Features need to be reconstructed as of each prediction date.',
    ),
    q(
      'Which is better',
      'A new ranking model beats the old one offline. What is the most reliable way to decide whether to launch it?',
      [
        'A randomised online experiment on the business metric, with guardrails',
        'Compare the average of the two models\' offline scores more carefully',
        'Ask the team whether the new model feels better in a few examples',
        'Replace the old model for a day and check if complaints increase',
      ],
      0,
      'Offline metrics reflect historical data and can disagree with real outcomes. A randomised test of the real metric, with guardrails, is the standard evidence.',
    ),
    q(
      'Predict the output',
      'A feature\'s PSI between training and production data is 0.4. How should it be read?',
      [
        'A large distribution shift that needs investigation',
        'A stable feature that needs no further attention',
        'A sign that the model accuracy has fallen below 40%',
        'A proof that the labels in production are incorrect',
      ],
      0,
      'By the common convention, PSI above 0.25 is a significant shift. It signals a changed input distribution, not directly the model\'s accuracy or the labels.',
      `psi_value = psi(train_feature, prod_feature)   # 0.4`,
    ),
    q(
      undefined,
      'Why should an A/B test fix its sample size and primary metric before it starts?',
      [
        'Peeking and stopping when the result looks significant inflates false positives',
        'Statistical tests cannot be calculated until the full sample has been collected',
        'A larger sample always produces a larger effect for the new model',
        'Metrics must be chosen before the model is trained, not before the test',
      ],
      0,
      'Repeatedly checking and stopping at the first significant result greatly increases the chance of a false win. Pre-registration controls it.',
    ),
    q(
      undefined,
      'A model is run on live traffic and its predictions are logged but not acted on. What is this?',
      [
        'Shadow mode',
        'A canary release',
        'Interleaving',
        'A champion rollback',
      ],
      0,
      'Shadow mode lets you compare a new model with the incumbent on real inputs with no user impact. A canary actually serves a small share of traffic.',
    ),
  ],
};
