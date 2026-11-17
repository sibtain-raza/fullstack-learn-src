import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const generalisationMetrics: LessonSource = {
  id: 'aip-generalisation-metrics',
  title: 'Generalisation, metrics and leakage: knowing whether a model is any good',
  level: 'Intermediate',
  summary:
    'The discipline that separates machine learning from curve fitting: train, validation and test splits, cross-validation, the bias-variance trade-off, regularisation, the metrics that suit imbalanced problems (precision, recall, F1, ROC-AUC, PR-AUC), calibration, and data leakage, with scikit-learn pipelines as the tool that keeps evaluation honest.',
  objectives: [
    'Split data correctly into train, validation and test sets, and use cross-validation for model selection',
    'Explain bias and variance, and use regularisation (L2 and L1) to control complexity',
    'Choose and compute metrics for imbalanced classification and set a decision threshold from costs',
    'Identify and prevent data leakage using pipelines and time-aware splits',
  ],
  sections: [
    {
      heading: 'Why evaluation is the hard part',
      paragraphs: [
        'Fitting a model is easy, and judging it honestly is the difficult part of applied machine learning. The goal is **generalisation**: good performance on data the model has not seen, because that is how it will be used. A model can memorise its training data perfectly and still be useless, so the measurement that matters is on held-out data. The standard protocol uses three disjoint sets. The **training set** fits the parameters. The **validation set** is used to compare models and choose hyperparameters (the degree of a polynomial, the strength of a penalty, the learning rate). The **test set** is touched **once**, at the end, to report the final number. If you tune against the test set repeatedly, you are effectively training on it, and the reported score becomes optimistic. Typical splits are 60/20/20 or 70/15/15, and they should be random for independent examples and **chronological** for time-ordered data, where the test period must come after the training period, as it will in deployment.',
        'When data is scarce, a single validation split is noisy, so use **k-fold cross-validation**: split the training data into k parts (often 5), train on k−1 and validate on the remaining one, rotate through all the parts, and average the scores. The spread across folds also tells you how stable the estimate is. For classification with rare classes use **stratified** folds, which keep the class proportions the same in every fold, and for data with groups (several rows per user or per patient) use **grouped** folds, so that the same group never appears in both training and validation, which would leak. After choosing hyperparameters by cross-validation, refit on the full training set and evaluate once on the test set.',
        'The conceptual frame for what goes wrong is the **bias-variance trade-off**. **Bias** is error from a model that is too simple to capture the real pattern (it underfits: high error everywhere). **Variance** is error from a model that is so flexible that it changes a lot with the particular training sample (it overfits: low training error, high validation error). Increasing complexity lowers bias and raises variance, and the validation curve from the previous lesson is this trade-off made visible. More data reduces variance without raising bias, which is why collecting data often beats switching algorithms. **Regularisation** reduces variance by penalising complexity: **L2 (ridge)** adds `λ Σ w²` to the loss, shrinking all weights smoothly; **L1 (lasso)** adds `λ Σ |w|`, which drives some weights exactly to zero and so selects features. The strength `λ` is a hyperparameter chosen on the validation set, and features must be standardised first so that the penalty treats them equally.',
      ],
      code: [
        {
          lang: 'python',
          file: 'evaluation.py',
          code: `import numpy as np
from sklearn.datasets import make_classification
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split, StratifiedKFold, cross_val_score
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

X, y = make_classification(n_samples=2000, n_features=20, n_informative=5, weights=[0.95], random_state=0)

# 1. hold out a test set FIRST and do not touch it until the very end
X_dev, X_test, y_dev, y_test = train_test_split(X, y, test_size=0.2, stratify=y, random_state=0)

# 2. a Pipeline fits the scaler on the training folds only, inside every cross-validation split: no leakage
def make_model(C):
    return Pipeline([("scale", StandardScaler()), ("clf", LogisticRegression(C=C, max_iter=1000))])

cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=0)
for C in (0.001, 0.01, 0.1, 1, 10):                      # C is the INVERSE of the L2 penalty strength
    scores = cross_val_score(make_model(C), X_dev, y_dev, cv=cv, scoring="average_precision")
    print(f"C={C:<6} PR-AUC {scores.mean():.3f} +/- {scores.std():.3f}")

# 3. refit the best setting on all development data, then evaluate ONCE on the test set
best = make_model(C=0.1).fit(X_dev, y_dev)
print("test accuracy:", best.score(X_test, y_test))`,
        },
      ],
    },
    {
      heading: 'Metrics that fit the problem',
      paragraphs: [
        '**Accuracy** (the fraction correct) is misleading whenever classes are imbalanced. If 1% of transactions are fraudulent, a model that always says "not fraud" scores 99% accuracy and catches nothing. For binary classification, work from the **confusion matrix**: true positives (TP), false positives (FP), false negatives (FN) and true negatives (TN). **Precision** `= TP / (TP + FP)` answers "when the model says positive, how often is it right?". **Recall** (sensitivity) `= TP / (TP + FN)` answers "of the real positives, how many did it find?". They trade off against each other through the **decision threshold**: lowering the threshold finds more positives (higher recall) at the price of more false alarms (lower precision). The **F1 score** `= 2PR / (P + R)` is their harmonic mean, a single number that punishes a large gap between them; **F-beta** weights recall more (beta above 1) or precision more.',
        'Threshold-free summaries rank the model across all thresholds. The **ROC curve** plots recall against the false-positive rate, and **ROC-AUC** is the probability that a randomly chosen positive is scored above a randomly chosen negative (0.5 is chance, 1.0 perfect). With a rare positive class ROC-AUC can look excellent while precision is poor, because the false-positive *rate* is divided by a huge number of negatives. The **precision-recall curve** and its area (**average precision**, PR-AUC) are more informative on imbalanced data, because they focus on the positive class. For regression, report **MAE** (mean absolute error, in the units of the target and robust to outliers), **RMSE** (penalises large errors) and **R²**, and always compare with a trivial baseline such as predicting the mean.',
        'The threshold is a **business decision**, not a modelling detail. If a missed fraud costs 200 and a false alarm costs 5, the best threshold is well below 0.5: compute the expected cost on the validation set for each threshold and choose the minimum. A related requirement is **calibration**: when a model says 0.8, is the event true about 80% of the time? Logistic regression is usually reasonably calibrated; random forests and boosted trees often are not, and a model trained on a rebalanced sample is not calibrated to the real prevalence. Check with a **reliability diagram** (`sklearn.calibration.calibration_curve`) and fix it with Platt scaling or isotonic regression on held-out data. Calibration matters whenever probabilities feed a decision, such as ranking, risk thresholds or expected-value calculations.',
      ],
      code: [
        {
          lang: 'python',
          file: 'metrics.py',
          code: `import numpy as np
from sklearn.metrics import (confusion_matrix, precision_score, recall_score, f1_score,
                             roc_auc_score, average_precision_score)

rng = np.random.default_rng(0)
y = (rng.random(10_000) < 0.01).astype(int)                       # 1% positives
scores = np.clip(0.2 * rng.random(10_000) + 0.5 * y * rng.random(10_000), 0, 1)   # a weakly informative score

print("always-negative accuracy:", np.mean(y == 0))               # about 0.99, and useless
print("ROC-AUC:", roc_auc_score(y, scores))
print("PR-AUC :", average_precision_score(y, scores))             # much lower: the honest number for a rare class

# choose the threshold from costs: a miss costs 200, a false alarm costs 5
def expected_cost(threshold, miss=200, alarm=5):
    pred = scores >= threshold
    fn = np.sum((y == 1) & ~pred)
    fp = np.sum((y == 0) & pred)
    return miss * fn + alarm * fp

thresholds = np.linspace(0.01, 0.9, 90)
best = min(thresholds, key=expected_cost)
pred = (scores >= best).astype(int)
print("best threshold", round(best, 2), "precision", precision_score(y, pred, zero_division=0), "recall", recall_score(y, pred))
print(confusion_matrix(y, pred))`,
        },
      ],
      walkthrough: {
        title: 'Precision, recall and F1 on a 1% positive class',
        steps: [
          'A dataset has 10,000 transactions, of which 100 are fraudulent. A model that always predicts "not fraud" has TP = 0, FP = 0, FN = 100 and TN = 9,900, so its accuracy is 99% and its recall is 0. Accuracy alone would call it excellent.',
          'A real model produces TP = 40, FP = 10, FN = 60 and TN = 9,890. Accuracy is `(40 + 9,890) / 10,000 = 99.3%`, barely above the useless baseline, which shows how little accuracy says here.',
          'Precision is `40 / (40 + 10) = 0.80`: when it raises an alarm, it is right 80% of the time. Recall is `40 / (40 + 60) = 0.40`: it finds only 40% of the real fraud.',
          'F1 is `2 × 0.8 × 0.4 / (0.8 + 0.4) = 0.64 / 1.2 ≈ 0.533`. The harmonic mean is pulled down toward the weaker of the two numbers, so a high precision cannot hide a poor recall.',
          'Lower the threshold so the model flags more cases. Suppose TP rises to 70 and FP to 70, with FN = 30. Precision falls to `70 / 140 = 0.50` and recall rises to `70 / 100 = 0.70`. Whether this is better depends on costs: with a miss costing 200 and a false alarm 5, the cost drops from `60×200 + 10×5 = 12,050` to `30×200 + 70×5 = 6,350`.',
          'The lesson is that the "best" operating point is a property of the business costs, not of the model alone. Evaluate with the full precision-recall curve and then pick the threshold from the cost function on validation data, and keep the test set for a single final report.',
        ],
      },
    },
    {
      heading: 'Data leakage: the silent killer',
      paragraphs: [
        '**Leakage** is when information from outside the training data (above all from the test set or from the future) influences the model, so evaluation scores look better than real-world performance. It is the most common serious mistake in applied ML, and it rarely causes an error: the numbers are simply too good. The forms to know are these. **Preprocessing leakage**: scaling, imputing, selecting features or choosing categories using statistics from the whole dataset before splitting. **Target leakage**: a feature that encodes the answer, such as a "refund issued" column when predicting fraud, or a field recorded after the outcome. **Duplicate and group leakage**: the same user, patient or near-identical rows in both training and test sets. **Temporal leakage**: shuffling time-ordered data so the model trains on the future and is tested on the past. **Tuning leakage**: choosing hyperparameters by repeatedly looking at the test score.',
        'The practical defence is structural. Put every step that learns from data (scalers, encoders, imputers, feature selection, resampling, the model) inside a **scikit-learn `Pipeline`**, and pass the pipeline to cross-validation, so each fold fits the preprocessing on its own training portion only. Split **before** exploring statistics. For time series, use `TimeSeriesSplit` or a hard date cut-off. For grouped data use `GroupKFold`. For imbalanced data, apply resampling (such as SMOTE from `imbalanced-learn`) only inside the training folds, via its own pipeline, never before the split, which is a classic cause of absurdly high scores. And be suspicious of results that are too good: when a first model reaches 99.9% accuracy on a hard problem, look for leakage before celebrating.',
        'A last habit is to define the evaluation **before** modelling: the metric, the split, the baseline and the minimum improvement that matters. Compare against a trivial baseline (the majority class, the mean, last period\'s value) and a simple model (logistic or linear regression) first. Report uncertainty (the spread over folds, or a confidence interval from bootstrapping the test set), not a single number, since a difference of one point on a small test set is often noise. These habits transfer directly to LLM evaluation later in the path, where leakage appears as benchmark contamination and where the same discipline of a held-out set, a baseline and an honest metric applies.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The scikit-learn documentation pages on [common pitfalls](https://scikit-learn.org/stable/common_pitfalls.html) (leakage and pipelines, seen in the research for this path), [cross-validation](https://scikit-learn.org/stable/modules/cross_validation.html) and [metrics](https://scikit-learn.org/stable/modules/model_evaluation.html) are the practical reference. The `imbalanced-learn` pitfalls page explains why resampling must sit inside the pipeline. Géron\'s *Hands-On Machine Learning* (paid; its repository `handson-ml3` is verified) and the free *Introduction to Statistical Learning* cover the theory, and Google\'s *Rules of Machine Learning* has advice on evaluation in production. The pricing and some page contents were not verified in the research for this path.',
      ],
    },
  ],
  takeaways: [
    'Evaluate on data the model has not seen: fit on train, choose on validation or cross-validation, and report once on a test set.',
    'Use stratified folds for imbalanced classes, grouped folds for repeated entities, and chronological splits for time-ordered data.',
    'High bias means underfitting and high variance means overfitting; regularisation (L2, L1) and more data reduce variance.',
    'Accuracy misleads on imbalanced data: use the confusion matrix, precision, recall, F1 and PR-AUC, and choose the threshold from business costs.',
    'Check calibration whenever probabilities drive decisions, and recalibrate on held-out data if needed.',
    'Prevent leakage structurally with pipelines, early splits and time-aware or grouped validation, and distrust results that are too good.',
  ],
  recall: [
    {
      prompt: 'What are the roles of the training, validation and test sets?',
      answer: 'Training fits the parameters; validation compares models and tunes hyperparameters; the test set is used once at the end for the final, unbiased estimate.',
    },
    {
      prompt: 'Why is accuracy a poor metric for a 1% positive class, and what do you use instead?',
      answer: 'Always predicting the majority class scores 99%. Use the confusion matrix, precision, recall, F1 and PR-AUC, and pick a threshold from the costs.',
    },
    {
      prompt: 'Define precision and recall.',
      answer: 'Precision = TP / (TP + FP): how often a positive prediction is right. Recall = TP / (TP + FN): the share of real positives that were found.',
    },
    {
      prompt: 'Name three forms of data leakage and one structural defence.',
      answer: 'Preprocessing on the full dataset, target leakage from a feature that encodes the answer, and group or temporal leakage. Defence: put all learned steps inside a Pipeline evaluated with cross-validation, and use grouped or time-aware splits.',
    },
    {
      prompt: 'What do L2 and L1 regularisation do?',
      answer: 'L2 adds λΣw² and shrinks weights smoothly; L1 adds λΣ|w| and drives some weights to exactly zero, selecting features. Both reduce variance; standardise features first.',
    },
  ],
  exercises: [
    {
      title: 'Find the leak and set the threshold',
      prompt:
        'The starter code reports 99% accuracy on a hard problem. (1) Identify at least two leaks in it. (2) Rewrite it with a `Pipeline`, a test set held out first, and stratified 5-fold cross-validation scored with PR-AUC. (3) Report precision, recall and F1 on the test set at the default threshold and at a threshold chosen on validation data to minimise cost when a miss costs 50 and a false alarm costs 2. (4) Add a duplicate-row check and a time-ordered variant using `TimeSeriesSplit`.',
      starter: {
        lang: 'python',
        file: 'leaky.py',
        code: `import numpy as np
from sklearn.datasets import make_classification
from sklearn.preprocessing import StandardScaler
from sklearn.feature_selection import SelectKBest
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split

X, y = make_classification(n_samples=500, n_features=300, n_informative=3, weights=[0.9], random_state=0)

X = StandardScaler().fit_transform(X)                 # fitted on all rows
X = SelectKBest(k=20).fit_transform(X, y)             # chooses features using all labels
X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2, random_state=0)
print(LogisticRegression().fit(X_tr, y_tr).score(X_te, y_te))`,
      },
      hints: [
        'Both the scaler and the feature selector learn from the data, and they ran before the split.',
        'Put them in a Pipeline so that cross-validation refits them per fold.',
        'Choose the threshold on a validation split or on out-of-fold predictions, never on the test set.',
        'cross_val_predict with method="predict_proba" gives out-of-fold probabilities.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'fixed.py',
          code: `import numpy as np
from sklearn.datasets import make_classification
from sklearn.preprocessing import StandardScaler
from sklearn.feature_selection import SelectKBest
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split, StratifiedKFold, cross_val_score, cross_val_predict
from sklearn.pipeline import Pipeline
from sklearn.metrics import precision_score, recall_score, f1_score

X, y = make_classification(n_samples=500, n_features=300, n_informative=3, weights=[0.9], random_state=0)
X_dev, X_te, y_dev, y_te = train_test_split(X, y, test_size=0.2, stratify=y, random_state=0)   # test set held out first

pipe = Pipeline([("scale", StandardScaler()), ("select", SelectKBest(k=20)), ("clf", LogisticRegression(max_iter=1000))])
cv = StratifiedKFold(5, shuffle=True, random_state=0)
print("CV PR-AUC:", cross_val_score(pipe, X_dev, y_dev, cv=cv, scoring="average_precision").mean())   # honest, and much lower than 0.99

# out-of-fold probabilities on the development data choose the threshold, so the test set stays untouched
oof = cross_val_predict(pipe, X_dev, y_dev, cv=cv, method="predict_proba")[:, 1]
def cost(t):
    pred = oof >= t
    return 50 * np.sum((y_dev == 1) & ~pred) + 2 * np.sum((y_dev == 0) & pred)
t_best = min(np.linspace(0.02, 0.9, 89), key=cost)

pipe.fit(X_dev, y_dev)
proba = pipe.predict_proba(X_te)[:, 1]
for t in (0.5, t_best):
    pred = (proba >= t).astype(int)
    print(round(t, 2), precision_score(y_te, pred, zero_division=0), recall_score(y_te, pred), f1_score(y_te, pred))

# duplicates and time: for repeated rows use GroupKFold(groups=ids); for time use TimeSeriesSplit on rows sorted by date`,
        },
      ],
      explanation:
        'The scaler and the selector saw all labels before the split, so the test rows influenced the model (preprocessing leakage), and with 300 mostly noise features, selecting on all labels makes accuracy look excellent. The pipeline refits both inside each fold, the threshold is chosen on out-of-fold predictions, and the test set is used only once, giving a lower but honest score.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A notebook that reproduces a leaky evaluation, fixes it with a pipeline and a held-out test set, and chooses a threshold from costs using out-of-fold predictions.',
    minutes: 70,
    steps: [
      'Run the leaky code and record the score. Then fix it step by step (scaler in a pipeline, selector in a pipeline, test set first), recording the score after each fix to see where the inflation came from.',
      'Plot the precision-recall curve and the ROC curve for the fixed model on the test set, and write down why PR-AUC is the more informative number for a 10% positive class.',
      'Choose a threshold by minimising a cost function on out-of-fold predictions and report the test-set confusion matrix at that threshold.',
      'Draw a calibration curve for logistic regression and a random forest on the same data, and calibrate the forest with `CalibratedClassifierCV`. Compare the Brier scores.',
      'Create a time-ordered dataset with a drifting feature and compare `KFold(shuffle=True)` with `TimeSeriesSplit`. Explain the difference in the scores.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The reported test accuracy is unrealistically high. What is the most likely flaw?',
      [
        'The scaler was fitted on all rows before the split, so test statistics leaked in',
        'The model is logistic regression, which cannot be evaluated on a test set',
        'The split uses 80% of the data for training, which is too much for a model',
        'The labels were converted to integers before the split was made at all',
      ],
      0,
      'Fitting the scaler on the full dataset lets the test rows influence the transformation the model is trained on. Fit it inside a pipeline on the training data only.',
      `X = StandardScaler().fit_transform(X)\nX_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.2)\nmodel.fit(X_tr, y_tr); print(model.score(X_te, y_te))`,
    ),
    q(
      'Predict the output',
      'A confusion matrix has TP = 40, FP = 10, FN = 60. What are precision and recall?',
      [
        'Precision 0.80, recall 0.40',
        'Precision 0.40, recall 0.80',
        'Precision 0.67, recall 0.67',
        'Precision 0.50, recall 0.40',
      ],
      0,
      'Precision is 40 / (40 + 10) = 0.8, and recall is 40 / (40 + 60) = 0.4.',
      `precision = TP / (TP + FP)\nrecall    = TP / (TP + FN)`,
    ),
    q(
      undefined,
      'Only 1% of cases are positive. Which metric is the most informative single summary of ranking quality?',
      [
        'Average precision (area under the precision-recall curve)',
        'Accuracy at the default threshold of 0.5 for the classifier',
        'Mean squared error between the scores and the true labels',
        'The fraction of predictions that match the majority class',
      ],
      0,
      'On rare classes accuracy is dominated by the negatives, and ROC-AUC can look good while precision is poor. PR-AUC focuses on the positive class.',
    ),
    q(
      'Which is better',
      'You are choosing the decision threshold for a fraud model where a miss costs 200 and a false alarm costs 5. What is the best method?',
      [
        'Minimise the expected cost over thresholds on validation or out-of-fold data',
        'Use 0.5, because it is the threshold that the model was trained with',
        'Pick the threshold that maximises accuracy on the test set itself',
        'Choose the threshold that gives exactly equal precision and recall',
      ],
      0,
      'The right operating point depends on the costs of each error. Choose it on data that is not the test set, then report the test result once.',
    ),
    q(
      undefined,
      'A dataset has several rows per customer. Which validation scheme avoids leakage?',
      [
        'Grouped k-fold, so that one customer never appears in both train and validation',
        'Plain shuffled k-fold, because each row is an independent example of data',
        'Stratified k-fold on the label only, ignoring which customer a row has',
        'A single random split where the rows are sorted by customer first',
      ],
      0,
      'If rows from the same customer are on both sides, the model can recognise the customer and the score is inflated. GroupKFold keeps each group on one side.',
    ),
    q(
      undefined,
      'What does L1 regularisation do that L2 does not?',
      [
        'It can drive some weights exactly to zero, performing feature selection',
        'It shrinks every weight by the same constant factor at each step',
        'It removes the need to standardise features before the model is fitted',
        'It guarantees that the model will not overfit any training dataset',
      ],
      0,
      'The absolute-value penalty has a corner at zero, so optimisation can set weights exactly to zero. L2 shrinks weights smoothly but rarely to exactly zero.',
    ),
  ],
};
