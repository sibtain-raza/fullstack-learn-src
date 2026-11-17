import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const probabilityLogistic: LessonSource = {
  id: 'aip-probability-logistic',
  title: 'Probability, maximum likelihood and logistic regression',
  level: 'Intermediate',
  summary:
    'The probability that machine learning actually uses, taught through one model: distributions and expectation, Bayes\' rule with a worked medical-test example, maximum likelihood estimation, and logistic regression derived as the maximum-likelihood fit of a Bernoulli model, which makes cross-entropy and KL divergence appear naturally and prepares the softmax of language models.',
  objectives: [
    'Use random variables, expectation, variance and Bayes\' rule on concrete numbers',
    'Explain maximum likelihood and show why minimising cross-entropy equals maximising likelihood',
    'Derive logistic regression and its gradient, and implement it with the sigmoid',
    'Define KL divergence and relate it to cross-entropy and to the loss used for language models',
  ],
  sections: [
    {
      heading: 'Random variables, expectation and Bayes\' rule',
      paragraphs: [
        'A **random variable** is a quantity whose value depends on chance, and a **distribution** says how likely each value is. A **Bernoulli** variable is a coin flip: 1 with probability `p`, 0 otherwise. A **Gaussian** (normal) variable has a bell-shaped density with a mean `μ` and standard deviation `σ`, and it shows up everywhere because sums of many small independent effects tend to look Gaussian. The **expectation** `E[X]` is the probability-weighted average (the long-run mean), and the **variance** `Var[X] = E[(X − E[X])²]` measures spread. For a Bernoulli variable, `E = p` and `Var = p(1 − p)`. A model\'s prediction can often be read as an expectation: a regression model estimates `E[y | x]`, the expected target given the input.',
        '**Conditional probability** `P(A | B)` is the probability of `A` once you know `B` happened. **Bayes\' rule** reverses a conditional: `P(A | B) = P(B | A) P(A) / P(B)`, where the denominator expands as `P(B) = P(B | A) P(A) + P(B | not A) P(not A)`. It is how a model should update a belief given evidence, and it exposes a mistake that even experts make: ignoring the **base rate**. Consider a disease with 1% prevalence and a test with 99% sensitivity (it detects 99% of sick people) and a 5% false-positive rate. A positive result feels conclusive, yet `P(disease | positive) = 0.99 × 0.01 / (0.99 × 0.01 + 0.05 × 0.99)`, which is about **17%**, because the many healthy people produce far more false positives than the few sick people produce true ones. The same reasoning governs spam filters, fraud alerts and any classifier on a rare class, and it is why the evaluation lesson will insist on precision and recall rather than accuracy.',
        'Two more ideas complete the vocabulary. **Independence** means `P(A, B) = P(A) P(B)`, and assuming it between many features is the (often wrong, often useful) basis of the Naive Bayes classifier. And the **law of large numbers** says averages of many samples approach the expectation, which is why a mini-batch average of gradients approximates the full-dataset gradient: the training procedure is statistics in disguise.',
      ],
    },
    {
      heading: 'Maximum likelihood and cross-entropy',
      paragraphs: [
        'Suppose you observe 7 heads in 10 flips and want to estimate the coin\'s `p`. The **likelihood** of a parameter is the probability of the observed data under it: `L(p) = p⁷ (1 − p)³`. **Maximum likelihood estimation** (MLE) picks the `p` that maximises it. Products of many small probabilities underflow and are awkward to differentiate, so we maximise the **log-likelihood** instead, which has the same maximiser: `log L = 7 log p + 3 log(1 − p)`. Setting the derivative to zero (`7/p − 3/(1 − p) = 0`) gives `p = 7/10`, the sample proportion, which matches intuition. MLE is the principle behind most model fitting: choose the parameters under which the observed training data is most probable.',
        'Now a classifier. For a binary label `y ∈ {0, 1}` and a model that outputs `p = P(y = 1 | x)`, the likelihood of one example is `p^y (1 − p)^(1 − y)` (a Bernoulli), and for independent examples the log-likelihood is `Σ [y log p + (1 − y) log(1 − p)]`. **Negating and averaging** it gives the **binary cross-entropy** loss, `L = −mean[y log p + (1 − y) log(1 − p)]`. So **minimising cross-entropy is exactly maximising likelihood**: it is not an arbitrary loss, it is the MLE objective. It also punishes confident mistakes severely (`−log` of a tiny probability is huge), which is the behaviour you want from a probabilistic classifier. For multiple classes, the same derivation gives `L = −mean log p(true class)`, with the probabilities coming from the **softmax** `p_k = exp(z_k) / Σ_j exp(z_j)`, and that is precisely the loss used to train language models, which predict a distribution over the next token.',
        'Cross-entropy has an information-theoretic reading. The **entropy** `H(p) = −Σ p log p` of a distribution is its average surprise. The **cross-entropy** `H(p, q) = −Σ p log q` is the average surprise when you use model `q` to describe data that really follows `p`. The **KL divergence** `KL(p ‖ q) = Σ p log(p/q)` is the extra surprise caused by using the wrong distribution, and the three are tied by `H(p, q) = H(p) + KL(p ‖ q)`. Since the entropy of the data does not depend on the model, minimising cross-entropy is the same as minimising the KL divergence between the data distribution and the model: training pulls the model\'s distribution toward the data\'s. KL is non-negative, zero only when the distributions match, and **not symmetric**. You will meet it again in preference tuning (a penalty keeping a tuned model close to a reference) and in the metrics of language models, where **perplexity** is `exp(cross-entropy)`.',
      ],
    },
    {
      heading: 'Logistic regression: a linear score squashed into a probability',
      paragraphs: [
        '**Logistic regression** is linear regression with a squashing function so that the output is a valid probability. Compute a linear score `z = w·x + b` (which can be any real number), then apply the **sigmoid** `σ(z) = 1 / (1 + e^(−z))`, which maps it into `(0, 1)`: large positive scores give probabilities near 1, large negative near 0, and `z = 0` gives 0.5. Train by minimising the binary cross-entropy above. The gradient is strikingly simple: `∂L/∂w = mean[(p − y) x]` and `∂L/∂b = mean[p − y]`. This is the **same form as linear regression\'s gradient** (error times input), with `p` in place of the linear prediction, and it is not a coincidence: both models are members of one family (generalised linear models) whose loss is a negative log-likelihood.',
        'The model\'s weights have a clean interpretation: `z` is the **log-odds** of the positive class, `log(p / (1 − p)) = w·x + b`, so increasing a feature by one unit changes the log-odds by its weight, and multiplies the odds by `e^w`. The decision boundary `w·x + b = 0` is a straight line (a hyperplane in higher dimensions), so logistic regression can only separate classes that are roughly linearly separable in the features you give it; feature engineering or a nonlinear model handles the rest. The output is a probability, and turning it into a decision means choosing a **threshold** (0.5 by default); that choice depends on the cost of each kind of mistake and is a business decision, as the next lesson discusses.',
        'Two practical points. First, **numerical stability**: computing `log(sigmoid(z))` naively overflows for large negative `z`, so libraries fuse the sigmoid and the loss (`log_softmax`, `BCEWithLogitsLoss`, `logaddexp`) into a stable computation, and you should feed the loss the raw score (the "logit") instead of a probability that you computed yourself. Second, **regularisation**: with separable data the maximum-likelihood weights grow without bound (the model becomes ever more confident), so scikit-learn applies an L2 penalty by default (`C` is the inverse of its strength).',
      ],
      code: [
        {
          lang: 'python',
          file: 'logistic_mle.py',
          code: `import numpy as np


# --- maximum likelihood for a coin: 7 heads in 10 flips -------------------
flips = np.array([1, 1, 1, 1, 1, 1, 1, 0, 0, 0])
grid = np.linspace(0.01, 0.99, 99)
log_lik = flips.sum() * np.log(grid) + (len(flips) - flips.sum()) * np.log(1 - grid)
print("MLE of p:", grid[np.argmax(log_lik)])           # 0.70, the sample proportion


# --- cross-entropy, entropy and KL for two discrete distributions ---------
p = np.array([0.7, 0.2, 0.1])                          # "data" distribution
q_ = np.array([0.5, 0.3, 0.2])                         # "model" distribution
entropy = -np.sum(p * np.log(p))
cross_entropy = -np.sum(p * np.log(q_))
kl = np.sum(p * np.log(p / q_))
assert np.isclose(cross_entropy, entropy + kl)         # H(p, q) = H(p) + KL(p || q)


# --- logistic regression from scratch -------------------------------------
def sigmoid(z):
    return 1 / (1 + np.exp(-z))

def fit_logistic(X, y, lr=0.1, steps=2000, l2=0.0):
    w = np.zeros(X.shape[1]); b = 0.0
    for _ in range(steps):
        p_hat = sigmoid(X @ w + b)
        w -= lr * (X.T @ (p_hat - y) / len(y) + l2 * w)   # gradient of cross-entropy (+ optional L2 penalty)
        b -= lr * np.mean(p_hat - y)
    return w, b

rng = np.random.default_rng(0)
X = np.vstack([rng.normal([-1, -1], 1.0, (200, 2)), rng.normal([1, 1], 1.0, (200, 2))])
y = np.array([0] * 200 + [1] * 200)
w, b = fit_logistic(X, y)
acc = np.mean((sigmoid(X @ w + b) > 0.5) == y)
print("weights", w, "bias", b, "training accuracy", acc)

# numerically safe loss from raw scores (logits): never compute log(sigmoid(z)) naively
def bce_from_logits(z, y):
    return np.mean(np.maximum(z, 0) - z * y + np.log1p(np.exp(-np.abs(z))))`,
        },
      ],
      walkthrough: {
        title: 'Bayes\' rule on a rare disease, and then a first logistic prediction',
        steps: [
          'Set 10,000 people with 1% prevalence: 100 are sick and 9,900 are healthy. The test detects 99% of sick people, so 99 true positives. It wrongly flags 5% of healthy people, so `0.05 × 9,900 = 495` false positives.',
          'Among everyone who tests positive (`99 + 495 = 594` people), only 99 are actually sick. So `P(disease | positive) = 99 / 594 ≈ 0.167`, about 17%, even though the test is 99% sensitive. The same number comes from the formula `0.99 × 0.01 / (0.99 × 0.01 + 0.05 × 0.99)`.',
          'The lesson for modelling is that a classifier\'s score depends on the **prevalence** of the class. If you train on a balanced sample and deploy on data where the positive class is 1%, the probabilities need recalibration, which is one reason calibration appears in the next lesson.',
          'Now the logistic model. A trained model has `w = [1.2, 0.8]` and `b = −0.5`. For the input `x = [1.0, 0.5]`, the score is `z = 1.2 × 1.0 + 0.8 × 0.5 − 0.5 = 1.1`.',
          'The probability is `σ(1.1) = 1 / (1 + e^(−1.1)) ≈ 0.75`. If the true label is 1, the loss for this example is `−log(0.75) ≈ 0.288`. If the true label were 0, the loss would be `−log(1 − 0.75) = −log(0.25) ≈ 1.386`, almost five times larger, because the model was confidently wrong.',
          'The gradient for the weights on this one example is `(p − y) x`: for a true label of 1 it is `(0.75 − 1) × [1.0, 0.5] = [−0.25, −0.125]`. Gradient descent subtracts it times the learning rate, so the weights increase, raising the score for similar inputs. The more wrong the prediction, the larger the update, which is how the model learns fastest from its confident mistakes.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'StatQuest\'s machine-learning playlist (YouTube, about 15 hours) explains MLE, logistic regression and entropy visually, and Seeing Theory (Brown University) is an interactive introduction to probability. Kevin Murphy\'s *Probabilistic Machine Learning* has a free draft online and is the rigorous reference, but it is not a first read. The research behind this path could not verify these sites (the sandbox blocked them), so the links are candidates to check. The scikit-learn user guide on [logistic regression](https://scikit-learn.org/stable/modules/linear_model.html#logistic-regression) documents the regularisation and solver options.',
      ],
    },
  ],
  takeaways: [
    'A distribution says how likely each value is; the expectation is the average and the variance the spread.',
    'Bayes\' rule updates beliefs, and ignoring the base rate is the classic mistake: a 99% sensitive test on a 1% disease gives about 17% certainty.',
    'Maximum likelihood chooses the parameters that make the training data most probable, usually by maximising the log-likelihood.',
    'Minimising cross-entropy is exactly maximising likelihood, and H(p, q) = H(p) + KL(p ‖ q), so training pulls the model\'s distribution toward the data\'s.',
    'Logistic regression is a linear score passed through a sigmoid, trained with cross-entropy, with the simple gradient mean[(p − y) x].',
    'Feed losses raw logits for numerical stability; the same cross-entropy over a softmax is the language-model loss.',
  ],
  recall: [
    {
      prompt: 'Why does a positive result from a 99%-sensitive test on a 1%-prevalence disease give only about 17% certainty?',
      answer: 'Healthy people vastly outnumber sick ones, so the 5% false-positive rate produces many more false positives (495 per 10,000) than the true positives (99). Bayes\' rule weights the evidence by the base rate.',
    },
    {
      prompt: 'Why maximise the log-likelihood instead of the likelihood?',
      answer: 'It has the same maximiser, turns products into sums (no underflow), and is easier to differentiate.',
    },
    {
      prompt: 'What is the relationship between cross-entropy, entropy and KL divergence?',
      answer: 'H(p, q) = H(p) + KL(p ‖ q). The entropy of the data is fixed, so minimising cross-entropy minimises the KL divergence between the data distribution and the model.',
    },
    {
      prompt: 'What are the gradients of binary cross-entropy for logistic regression?',
      answer: '∂L/∂w = mean[(p − y) x] and ∂L/∂b = mean[p − y], the same error-times-input form as linear regression.',
    },
    {
      prompt: 'What does the logistic regression score z represent?',
      answer: 'The log-odds of the positive class, log(p / (1 − p)) = w·x + b, so a feature increase of one unit multiplies the odds by e^w.',
    },
  ],
  exercises: [
    {
      title: 'Likelihood, Bayes and a calibrated logistic model',
      prompt:
        '(1) Estimate a coin\'s bias by maximum likelihood from 70 heads in 100 flips on a grid, and show that the log-likelihood is flatter (less certain) for 7 in 10 than 70 in 100. (2) Compute `P(spam | contains "free")` from `P(spam) = 0.2`, `P("free" | spam) = 0.6` and `P("free" | not spam) = 0.05`. (3) Train a logistic regression with scikit-learn on 1,000 examples where the positive class is 2%, and report accuracy, the positive-class precision and recall at threshold 0.5, and what happens at threshold 0.1. (4) Compute the KL divergence in both directions for two distributions of your choice and show it is not symmetric.',
      hints: [
        'The curvature of the log-likelihood around its maximum shows how well the data pins down the parameter.',
        'Bayes: P(spam | free) = 0.6 × 0.2 / (0.6 × 0.2 + 0.05 × 0.8).',
        'With a 2% positive class, always predicting negative already gives 98% accuracy.',
        'Use a small epsilon or ensure that no probability is exactly zero in the KL computation.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'solution.py',
          code: `import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import precision_score, recall_score, accuracy_score

# (1) the same estimate, very different certainty
grid = np.linspace(0.01, 0.99, 99)
for heads, n in ((7, 10), (70, 100)):
    ll = heads * np.log(grid) + (n - heads) * np.log(1 - grid)
    print(n, grid[np.argmax(ll)], "drop at p=0.5:", ll.max() - ll[np.argmin(abs(grid - 0.5))])   # larger drop = more certain

# (2) Bayes
p_spam = 0.6 * 0.2 / (0.6 * 0.2 + 0.05 * 0.8)
print(p_spam)                                                # 0.75

# (3) rare class: accuracy hides the problem
rng = np.random.default_rng(0)
n = 1000
y = (rng.random(n) < 0.02).astype(int)
X = rng.normal(size=(n, 3)) + y[:, None] * 1.5
clf = LogisticRegression().fit(X, y)
proba = clf.predict_proba(X)[:, 1]
for t in (0.5, 0.1):
    pred = (proba > t).astype(int)
    print(t, accuracy_score(y, pred), precision_score(y, pred, zero_division=0), recall_score(y, pred))
# a lower threshold raises recall and lowers precision: the threshold encodes the cost of each mistake

# (4) KL is not symmetric
p = np.array([0.8, 0.1, 0.1]); q = np.array([0.4, 0.3, 0.3])
kl = lambda a, b: np.sum(a * np.log(a / b))
print(kl(p, q), kl(q, p))                                    # two different numbers`,
        },
      ],
      explanation:
        'The same maximum-likelihood estimate carries far more certainty from 100 flips than from 10. Bayes\' rule gives 0.75 for the spam case. On a 2% positive class, accuracy is high even for a weak model, so precision and recall at a chosen threshold are the informative numbers. KL divergence differs by direction because it weights the log ratio by the first distribution.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A notebook that derives and checks maximum likelihood for a coin, verifies H(p, q) = H(p) + KL numerically, trains logistic regression from scratch, and compares it with scikit-learn on an imbalanced dataset.',
    minutes: 60,
    steps: [
      'Plot the log-likelihood of a coin for 7 of 10 and 70 of 100 heads on the same axes, and mark the maximum of each. Write two sentences on what the width of the peak means.',
      'Verify numerically that cross-entropy equals entropy plus KL for three random distributions, and that KL differs by direction.',
      'Train the from-scratch logistic regression and scikit-learn\'s model on the same data and compare weights. Add the numerically stable loss from logits and show that the naive version overflows for a large negative score.',
      'Build the 2%-positive dataset, plot the precision and recall for thresholds from 0.05 to 0.95, and choose a threshold for a made-up cost ratio (a miss costs 20 times a false alarm).',
      'Compute the Bayes example with your own prevalence and test rates, and tabulate how the posterior changes as prevalence goes from 0.1% to 20%.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A disease has 1% prevalence, the test has 99% sensitivity and a 5% false-positive rate. Roughly what is P(disease | positive)?',
      [
        '17%',
        '99%',
        '50%',
        '5%',
      ],
      0,
      'Out of 10,000 people there are 99 true positives and about 495 false positives, so P = 99 / 594, about 17%. The low base rate dominates.',
      `# per 10,000 people:\n#   sick: 100  -> 99 test positive\n#   healthy: 9,900 -> 495 test positive (5%)`,
    ),
    q(
      undefined,
      'Which statement about cross-entropy loss is correct?',
      [
        'Minimising it is the same as maximising the likelihood of the labels',
        'It measures the squared distance between the labels and the scores',
        'It equals the entropy of the data and does not depend on the model',
        'It is lowest when the model is confident about every prediction',
      ],
      0,
      'Binary cross-entropy is the negative average log-likelihood of a Bernoulli model, so minimising it is maximum likelihood. Confidence helps only when it is correct.',
    ),
    q(
      'Spot the bug',
      'The loss becomes nan for some training examples. What is the likely cause?',
      [
        'log is applied to a probability that is exactly 0 after the sigmoid saturates',
        'The learning rate is too small, so the weights never leave their start',
        'The labels are stored as integers instead of floating point numbers',
        'The sigmoid is applied to a vector instead of to a single scalar',
      ],
      0,
      'For large negative scores the sigmoid underflows to 0 or 1, and log(0) is -inf, giving nan. Compute the loss from logits with a stable formulation, or clip probabilities.',
      `p = 1 / (1 + np.exp(-z))\nloss = -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))`,
    ),
    q(
      'Which is better',
      'A fraud model has probabilities of 0.9 for a legitimate transaction and 0.1 for a fraud. What does a cross-entropy-trained model do about such an error?',
      [
        'Gives it a large loss, so training pushes strongly to fix it',
        'Gives it the same loss as every other wrong prediction in the batch',
        'Ignores it, because only the correct predictions contribute to the loss',
        'Gives it a small loss, because the probabilities are not exactly zero',
      ],
      0,
      'Cross-entropy is -log of the probability assigned to the true class, so confident mistakes are punished heavily. This is a desirable property for a probabilistic model.',
    ),
    q(
      undefined,
      'What does the weight w on a feature mean in a logistic regression model?',
      [
        'A one-unit increase changes the log-odds by w, multiplying the odds by e^w',
        'A one-unit increase changes the probability by exactly w for any input',
        'It is the correlation between that feature and the target label',
        'It is the fraction of examples for which the feature is non-zero',
      ],
      0,
      'The score is the log-odds of the positive class, so each feature contributes linearly to the log-odds. The effect on the probability itself depends on where you start.',
    ),
    q(
      undefined,
      'Which relation between cross-entropy H(p, q), entropy H(p) and KL divergence holds?',
      [
        'H(p, q) = H(p) + KL(p ‖ q)',
        'H(p, q) = H(p) − KL(p ‖ q)',
        'H(p, q) = KL(p ‖ q) − H(p)',
        'H(p, q) = H(p) × KL(p ‖ q)',
      ],
      0,
      'Cross-entropy is the entropy of the data plus the extra surprise from using the wrong model, which is the KL divergence. Since H(p) is fixed, minimising cross-entropy minimises KL.',
    ),
  ],
};
