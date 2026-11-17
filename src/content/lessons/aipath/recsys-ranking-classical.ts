import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const recsysRankingClassical: LessonSource = {
  id: 'aip-recsys-ranking-classical',
  title: 'Recommenders, ranking, classical text models and forecasting: the rest of applied ML',
  level: 'Intermediate',
  summary:
    'The applied-ML topics that interviews and many real products still rely on, even in the LLM era: the recommendation funnel (candidate generation, ranking, re-ranking), collaborative filtering and matrix factorisation with implicit feedback, ranking metrics (recall at k, nDCG), position bias and inverse propensity weighting, TF-IDF and linear text classifiers as baselines, and time-series forecasting with time-based splits and seasonal baselines. Runnable examples on synthetic data throughout.',
  objectives: [
    'Describe the recommendation funnel and train a matrix-factorisation recommender that beats a popularity baseline on held-out interactions',
    'Compute recall at k and nDCG, and explain position bias and how inverse propensity weighting corrects click data',
    'Build a TF-IDF plus linear classifier and explain why it is the baseline to beat before using a language model',
    'Split time series by time, and use naive and seasonal-naive baselines to judge any forecasting model',
  ],
  sections: [
    {
      heading: 'Recommenders and the ranking funnel',
      paragraphs: [
        'Large language models dominate attention, but a great deal of applied machine learning at product companies is still **recommendation and ranking**: which products to show, which feed items next, which search results first, which ads. Interviewers ask about it because it combines modelling, data pitfalls, metrics and system design. The usual architecture is a **funnel** that narrows millions of items to a handful, because scoring everything with a heavy model is far too slow. **Candidate generation** (retrieval) quickly produces a few hundred to a few thousand candidates from several sources: collaborative filtering, embedding nearest neighbours (the same ANN indexes as in the RAG lessons), popular or trending items, recently viewed items, and rules. **Ranking** scores those candidates with a richer model (gradient-boosted trees or a neural network) over features of the user, the item and the context, optimising a target such as click, purchase or a weighted blend. **Re-ranking** applies business and quality logic to the ranked list: diversity (not ten near-identical items), freshness, fairness constraints, inventory, de-duplication and sponsored slots. Each stage has its own latency budget (for example a hundred milliseconds in total), its own metrics and its own failure modes.',
        '**Collaborative filtering** uses the behaviour of many users to recommend: people who interacted with the items you did also liked these. The classic model is **matrix factorisation**: learn a vector (a few to a few hundred numbers) for each user and each item so that their dot product predicts the interaction. It is an embedding model like the ones in the RAG lessons, trained on interactions instead of text. Most real data is **implicit feedback** (clicks, views, purchases, watch time), not star ratings: you observe positives, and the absence of an interaction does not mean dislike, it often means the user never saw the item. So training samples **negatives** (random items, or hard negatives such as items shown but not clicked) and optimises a logistic or ranking loss; the runnable example below does this on synthetic data and compares it with the baseline that every recommender must beat, **most popular**. Modern systems use **two-tower** neural models (a user tower and an item tower producing embeddings for fast retrieval), sequence models over a user\'s history, and feature-rich rankers, but the logic of the funnel, the negatives and the evaluation are the same.',
        '**Cold start** is the standing difficulty: a new user has no history and a new item has no interactions, so collaborative signals are absent. Remedies: content-based features (item text, image and category embeddings, user attributes), popularity and context-based defaults, exploration (showing new items to a few users to gather data, with **bandit** algorithms balancing exploration and exploitation), and asking the user for preferences. **Evaluation** has two layers. **Offline**: hold out interactions (per user, or by time), recommend from training data only and measure **recall at k** (what fraction of held-out items appear in the top k), **precision at k**, **MAP** and **nDCG** (graded relevance with a discount by rank), always excluding items the user already interacted with, and compared against the popularity baseline. **Online**: an A/B test with business metrics (conversion, retention, revenue) and guardrails (diversity, complaint rate), because offline metrics often fail to predict online results. Beware **leakage** (using future interactions in features, or random splits that put a user\'s later actions in training for an earlier test), **popularity bias** (the system recommends what is already popular, starving the long tail) and **feedback loops** (the model only learns about what it chose to show).',
      ],
      code: [
        {
          lang: 'python',
          file: 'matrix_factorisation.py',
          code: `import numpy as np

rng = np.random.default_rng(0)

# synthetic implicit-feedback data: 2 hidden "tastes" drive who interacts with which item
n_users, n_items, k_true = 120, 60, 2
U_true = rng.normal(size=(n_users, k_true)); V_true = rng.normal(size=(n_items, k_true))
affinity = U_true @ V_true.T
interactions = (affinity + 0.5 * rng.normal(size=affinity.shape) > 1.0).astype(float)      # 1 = clicked or bought


def split_per_user(R, n_test=2, seed=1):
    """Hold out n_test positive interactions per user. Evaluating on the training positives would be leakage."""
    r = np.random.default_rng(seed)
    train, test = R.copy(), {}
    for u in range(R.shape[0]):
        pos = np.flatnonzero(R[u])
        if len(pos) > n_test + 2:
            held = r.choice(pos, n_test, replace=False)
            train[u, held] = 0
            test[u] = set(held.tolist())
    return train, test


def fit_mf(R, k=4, lr=0.05, reg=0.05, epochs=200, neg_ratio=3, seed=0):
    """Matrix factorisation with SGD and sampled negatives (implicit feedback): score(u, i) = U[u] . V[i]."""
    r = np.random.default_rng(seed)
    U = 0.1 * r.normal(size=(R.shape[0], k)); V = 0.1 * r.normal(size=(R.shape[1], k))
    users, items = np.nonzero(R)
    for _ in range(epochs):
        for idx in r.permutation(len(users)):
            u, i = users[idx], items[idx]
            samples = [(i, 1.0)] + [(int(r.integers(R.shape[1])), 0.0) for _ in range(neg_ratio)]   # a positive plus random negatives
            for j, y in samples:
                p = 1 / (1 + np.exp(-U[u] @ V[j]))
                g = p - y
                gu, gv = g * V[j] + reg * U[u], g * U[u] + reg * V[j]
                U[u] -= lr * gu; V[j] -= lr * gv
    return U, V


def recall_at_k(U, V, train, test, k=10):
    hits = total = 0
    for u, held in test.items():
        scores = U[u] @ V.T
        scores[np.flatnonzero(train[u])] = -np.inf                  # never recommend what the user already interacted with
        top = set(np.argsort(-scores)[:k].tolist())
        hits += len(top & held); total += len(held)
    return hits / total


train, test = split_per_user(interactions)
popularity = train.sum(axis=0)
pop_scores = np.tile(popularity, (n_users, 1))
hits = total = 0
for u, held in test.items():
    s = pop_scores[u].astype(float).copy(); s[np.flatnonzero(train[u])] = -np.inf
    hits += len(set(np.argsort(-s)[:10].tolist()) & held); total += len(held)
print("most-popular baseline recall@10:", round(hits / total, 3))      # the baseline any recommender must beat

U, V = fit_mf(train, epochs=40)
print("matrix factorisation recall@10:", round(recall_at_k(U, V, train, test), 3))


def ndcg_at_k(relevances: list[float], k: int) -> float:
    """relevances in ranked order (graded: 0, 1, 2...). Rewards putting the most relevant items first."""
    dcg = sum((2 ** r - 1) / np.log2(i + 2) for i, r in enumerate(relevances[:k]))
    ideal = sorted(relevances, reverse=True)
    idcg = sum((2 ** r - 1) / np.log2(i + 2) for i, r in enumerate(ideal[:k]))
    return dcg / idcg if idcg else 0.0

print(round(ndcg_at_k([0, 2, 1, 0], 4), 3), "vs perfect order", round(ndcg_at_k([2, 1, 0, 0], 4), 3))`,
        },
      ],
    },
    {
      heading: 'Position bias, classical text models and forecasting',
      paragraphs: [
        'Training a ranker from logs hides a trap: **position bias**. Users click what they see, and they see the top of the list far more than the bottom, so an item shown first gets clicks partly because of where it was, not because it is better. If you train on raw clicks you teach the model to reproduce the old ranking: the item that was shown first gets a higher score, is shown first again, and a feedback loop locks in. The remedy in the learning-to-rank literature is **counterfactual** correction. Estimate the **propensity** that a user examines each rank (from randomised experiments such as occasionally shuffling results, from intervention harvesting, or from a click model), and weight each observed click by the **inverse of its examination probability** (**inverse propensity weighting, IPW**): a click at a rarely examined rank counts for more. The example below shows five equally good items, with a fixed display order making the first look more than six times better than the last by raw click-through rate (0.30 against 0.045), and IPW recovering equal quality for all five. Propensities must be estimated well, high weights increase variance (clip them), and randomisation is the most reliable fix: even a small randomised slice of traffic gives unbiased data. Ranking models are trained with **pointwise** (predict relevance per item), **pairwise** (prefer the clicked item over a skipped one) or **listwise** (optimise a list metric such as nDCG) losses, and gradient-boosted tree implementations such as LightGBM and XGBoost both offer ranking objectives (named from memory; check the current documentation).',
        'In the LLM era, **classical text models** are still the right first step for many tasks, and interviewers still expect you to know them. **TF-IDF** represents a document as a sparse vector of term frequencies weighted by how rare each term is across documents, and a **linear classifier** (logistic regression or a linear SVM) on top often gives a strong, fast, cheap, interpretable baseline for topic classification, intent detection, spam and routing. Its weaknesses are no notion of meaning beyond shared words (synonyms and paraphrases fail), no word order beyond n-grams and sensitivity to vocabulary shift. The professional habit, consistent with the evaluation track, is to **run the TF-IDF baseline first**: if it reaches 92 percent and an LLM reaches 94 percent at a hundred times the cost and latency, that is a product decision, not an obvious win; and a fine-tuned small transformer or an embedding plus logistic regression sits between them. Related classical tools include **naive Bayes**, **n-gram language models**, **word embeddings** (word2vec and GloVe, the ancestors of today\'s embeddings), and **named-entity recognition** and **sequence labelling**, now mostly handled by transformers but worth knowing as concepts.',
        '**Time series and forecasting** (demand, traffic, load, sales) differ from i.i.d. data in one crucial way: **order matters, and the future must never leak into the past**. Split by **time** (train on earlier data, validate on a later window), never randomly, and for model selection use **rolling-origin (walk-forward) validation**: train on the first N periods, test on the next, slide forward, repeat. Always benchmark against **naive baselines**: repeat the last value, and the **seasonal naive** forecast (repeat the value from the same hour last week). These baselines are surprisingly hard to beat, and any model that cannot beat them is not worth deploying; the example below shows seasonal naive cutting error by about four times against the plain naive forecast on data with daily and weekly cycles. Typical modelling steps: decompose trend, seasonality and holidays (Indian forecasting problems need festival calendars such as Diwali and regional holidays as features), add lag features and calendar features to a gradient-boosted model, or use dedicated methods (ETS and ARIMA families, Prophet-style additive models, and neural forecasters), then evaluate with MAE, RMSE or MAPE and, when it matters, **prediction intervals**, since decisions such as stock levels depend on the uncertainty, not the point estimate. Watch for **non-stationarity** (a promotion or a new product changes the level), and monitor forecast error in production with the drift practices of the MLOps lesson.',
      ],
      code: [
        {
          lang: 'python',
          file: 'bias_text_time.py',
          code: `import numpy as np

# --- 1. position bias: clicks depend on WHERE an item was shown, not only on whether it is good -------------------
rng = np.random.default_rng(0)
examine = np.array([1.0, 0.6, 0.4, 0.25, 0.15])             # probability that a user even looks at rank 1..5 (the 'propensity')
quality = {"A": 0.30, "B": 0.30, "C": 0.30, "D": 0.30, "E": 0.30}   # every item is equally good
clicks, shows = {k: 0.0 for k in quality}, {k: 0 for k in quality}
for _ in range(20000):
    order = list(rng.permutation(list(quality)))
    for rank, item in enumerate(order):
        shows[item] += 1
        clicks[item] += rng.random() < examine[rank] * quality[item]
print("raw CTR per item (all equally good):", {k: round(float(clicks[k] / shows[k]), 3) for k in quality})

# the problem appears when the SHOWN order is not random: the item always shown first collects clicks and looks best
fixed = ["A", "B", "C", "D", "E"]
c2, n2, w2 = {k: 0.0 for k in quality}, {k: 0 for k in quality}, {k: 0.0 for k in quality}
for _ in range(20000):
    for rank, item in enumerate(fixed):
        n2[item] += 1
        clicked = rng.random() < examine[rank] * quality[item]
        c2[item] += clicked
        w2[item] += clicked / examine[rank]                  # inverse propensity weighting: a click at a rarely-examined rank counts for more
print("naive CTR with a fixed order:", {k: round(float(c2[k] / n2[k]), 3) for k in quality})
print("IPW-corrected CTR:           ", {k: round(float(w2[k] / n2[k]), 3) for k in quality})

# --- 2. a classical text baseline: TF-IDF + logistic regression (always run it before a language model) ---------------
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

texts = ["refund not received", "money not credited after cancellation", "app crashes on login", "cannot sign in to my account",
         "wrong item delivered", "package arrived damaged", "refund still pending", "login page shows error",
         "parcel broken on arrival", "received a different product"]
labels = ["payment", "payment", "account", "account", "delivery", "delivery", "payment", "account", "delivery", "delivery"]
clf = make_pipeline(TfidfVectorizer(ngram_range=(1, 2)), LogisticRegression(max_iter=1000)).fit(texts, labels)
print(clf.predict(["refund pending since a week", "login error again"]))

# --- 3. time series: split by TIME, and beat the naive baselines first ----------------------------------------------
t = np.arange(24 * 7 * 6)                                     # six weeks of hourly demand
series = 100 + 30 * np.sin(2 * np.pi * t / 24) + 15 * (t % (24 * 7) >= 24 * 5) + rng.normal(0, 4, len(t))   # daily cycle + weekend lift
train, test = series[:-24 * 7], series[-24 * 7:]              # the LAST week is the test set: a random split would leak the future
mae = lambda a, b: float(np.mean(np.abs(a - b)))
naive = np.full(len(test), train[-1])                         # repeat the last value
seasonal_naive = np.tile(train[-24 * 7:], 1)                  # repeat the same hour of the previous week
print("MAE naive:", round(mae(test, naive), 1), "| seasonal naive:", round(mae(test, seasonal_naive), 1))`,
        },
      ],
      walkthrough: {
        title: 'Improving a "you may also like" widget on an e-commerce site',
        steps: [
          '**Baseline:** the widget shows the 10 most popular items in the product\'s category. Offline, recall@10 on held-out purchases is 0.37 and the A/B baseline conversion is the reference. The team writes down that any new model must beat popularity offline first and then in an experiment.',
          '**Candidate generation.** Item-to-item co-purchase neighbours, an embedding retrieval from a two-tower model, and trending items each contribute candidates, merged and deduplicated to about 500 per request within 15 milliseconds. Recall of the candidate set against held-out purchases is measured separately: if the purchased item is not a candidate, no ranker can show it.',
          '**Ranking and the click-log trap.** A gradient-boosted ranker trained on clicks improves offline AUC, but online results are flat. Investigation shows that training clicks came from a layout where position 1 gets about three times the clicks of position 5, so the model learned the old ordering. They run a one percent randomised-position slice to estimate propensities, retrain with inverse propensity weights (clipped at 10), and offline nDCG measured on the randomised slice rises where the naive model had not moved.',
          '**Re-ranking.** A diversity rule limits any brand to two items in the top ten, in-stock and margin rules apply, and previously purchased items are removed. Cold-start items get a small exploration budget of 5 percent of impressions, so that new items collect data.',
          '**Online test.** The A/B test shows a conversion lift of 3.1 percent with a confidence interval that excludes zero, a small drop in long-tail diversity that the diversity rule limits, and p95 latency of 62 milliseconds against a 100 millisecond budget. The team keeps the popularity widget as a fallback for outages and for new users with no signals.',
          '**Operate.** They monitor click-through by position, candidate recall, feature drift and the share of impressions on new items. A weekly review reads recommendations for 30 random users, and the retraining job uses time-based splits and the randomised slice for evaluation.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Never evaluate a recommender or forecaster on a random split of time-ordered data',
        body: 'Split by time (and by user for recommendation hold-outs) so that nothing from the future is visible during training. Compare every model with the popularity or seasonal-naive baseline before celebrating a gain.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'For recommenders, the Google Developers machine-learning course on recommendation systems, the Netflix Prize papers on matrix factorisation (Koren, Bell and Volinsky), and the Implicit and LightFM libraries are standard starting points; for production architecture, the YouTube two-tower and deep-candidate-generation papers describe the funnel (all named from memory and not fetched, so verify titles and identifiers). The counterfactual learning-to-rank literature (Joachims and colleagues on unbiased learning to rank) is the source for propensity weighting. For forecasting, *Forecasting: Principles and Practice* by Hyndman and Athanasopoulos is free online and the standard text. Chip Huyen\'s machine-learning systems-design material (verified to exist) includes recommendation and ranking questions. The system-design practice lesson of this track uses these ideas in an interview setting.',
      ],
    },
  ],
  takeaways: [
    'Recommendation uses a funnel: candidate generation, ranking, then re-ranking for diversity and business rules, each with its own latency budget and metrics.',
    'Matrix factorisation learns user and item embeddings from implicit feedback with sampled negatives; always compare with the most-popular baseline and exclude items already seen.',
    'Offline metrics (recall at k, nDCG) are necessary but not sufficient; confirm with A/B tests, and watch leakage, popularity bias and feedback loops.',
    'Click logs are biased by position; inverse propensity weighting (with clipping) or randomised slices correct it.',
    'TF-IDF plus a linear classifier is the fast, cheap, interpretable text baseline to beat before reaching for a language model.',
    'For time series, split by time, use walk-forward validation, and beat naive and seasonal-naive baselines before trusting any model.',
  ],
  recall: [
    {
      prompt: 'Name the stages of the recommendation funnel.',
      answer: 'Candidate generation (fast retrieval of hundreds of items), ranking (a richer model over features) and re-ranking (diversity, freshness, business rules).',
    },
    {
      prompt: 'Why are negatives sampled in implicit-feedback recommendation?',
      answer: 'Only positive interactions are observed, and a missing interaction is not a dislike, so negatives are sampled (random or shown-but-not-clicked) to train the model.',
    },
    {
      prompt: 'What is position bias and how does inverse propensity weighting address it?',
      answer: 'Items at higher ranks are examined and clicked more regardless of quality; IPW weights each click by one over its examination probability, with clipping, to correct it.',
    },
    {
      prompt: 'Why run a TF-IDF classifier before an LLM?',
      answer: 'It is a fast, cheap, interpretable baseline; the extra accuracy of an LLM must justify its cost and latency.',
    },
    {
      prompt: 'How should time-series data be split?',
      answer: 'By time, training on earlier data and validating on a later window, ideally with walk-forward validation, and compared against naive and seasonal-naive baselines.',
    },
  ],
  exercises: [
    {
      title: 'Beat the baselines on three problems',
      prompt:
        '(1) Run the matrix-factorisation example, then change the number of factors, the negatives per positive and the regularisation, and report recall@10 for each against the popularity baseline. (2) Add a time-based split (train on earlier interactions, test on later ones) and compare it with the random per-user hold-out. (3) Reproduce the position-bias experiment with different examination probabilities and show where IPW breaks (very small propensities give high variance) and how clipping helps. (4) Take a text classification task of your own with 200 or more labelled examples, build the TF-IDF baseline, report accuracy and the top weighted terms per class, and compare with an embedding plus logistic regression. (5) Take an hourly or daily series (public data or synthetic), split by time, report MAE for naive, seasonal naive and a gradient-boosted model with lag and calendar features, and use walk-forward validation across at least three folds.',
      hints: [
        'Exclude already-seen items when you compute recall.',
        'With a time-based split, make sure no future interactions leak into user or item features.',
        'Clip IPW weights at a sensible maximum such as 10 and report the effect.',
        'A forecasting model must beat the seasonal-naive MAE to be worth keeping.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'walk_forward.py',
          code: `import numpy as np

def walk_forward(series: np.ndarray, season: int, horizon: int, folds: int = 3):
    """Rolling-origin evaluation: each fold trains on everything before the test window, then the window slides forward."""
    maes = []
    for f in range(folds, 0, -1):
        end = len(series) - f * horizon
        train, test = series[:end], series[end:end + horizon]
        seasonal_naive = train[-season:][:horizon] if horizon <= season else np.tile(train[-season:], horizon // season + 1)[:horizon]
        maes.append(float(np.mean(np.abs(test - seasonal_naive))))
    return maes

t = np.arange(24 * 7 * 6)
series = 100 + 30 * np.sin(2 * np.pi * t / 24) + np.random.default_rng(0).normal(0, 4, len(t))
print(walk_forward(series, season=24, horizon=24, folds=4))     # error stays low and stable across folds: the baseline to beat`,
        },
      ],
      explanation:
        'Walk-forward validation shows whether a method is stable across periods, not just on one lucky window, and the seasonal baseline sets the bar that any learned forecaster must clear.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A recommender that beats the popularity baseline on a held-out split, a demonstration and correction of position bias with IPW, a TF-IDF text baseline compared with an embedding model, and a walk-forward forecasting comparison against seasonal naive.',
    minutes: 180,
    steps: [
      'Run and extend the matrix-factorisation experiment, recording recall@10 against the popularity baseline for several settings and for a time-based split.',
      'Reproduce the position-bias experiment, apply IPW with clipping and explain the variance trade-off.',
      'Build the TF-IDF classifier for a labelled task of your own, inspect the top terms and compare with an embedding plus logistic regression on accuracy, latency and cost.',
      'Run walk-forward validation on a time series with naive, seasonal naive and a lag-feature model and report MAE per fold.',
      'Write a one-page summary of which baseline each model had to beat and by how much, with the leakage risks you checked.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why does a recommender use a funnel instead of scoring every item with the best model?',
      [
        'Scoring millions of items with a heavy model is too slow for the latency budget',
        'Heavy models are unable to read the features that describe a single item',
        'Candidate generation removes the need for any evaluation on held-out data',
        'The funnel guarantees that every user sees an identical list of items',
      ],
      0,
      'Cheap retrieval narrows the set so that the expensive ranker only scores a few hundred candidates within the latency budget.',
    ),
    q(
      'Predict the output',
      'The ranked relevances are [0, 2, 1, 0]. Is the nDCG@4 equal to 1.0?',
      [
        'No, it is about 0.66 because the most relevant item is not first',
        'Yes, because the relevant items are all inside the first four places',
        'No, it is exactly 0.5 because half of the items are relevant',
        'Yes, because nDCG ignores the order of the items in the list',
      ],
      0,
      'nDCG discounts by rank, and the best item is second instead of first, so the value is below 1 (about 0.659).',
      `print(round(ndcg_at_k([0, 2, 1, 0], 4), 3))`,
    ),
    q(
      'Spot the bug',
      'A recommender is evaluated by recall at 10, and the list includes items the user already bought. Scores look excellent. What is wrong?',
      [
        'Items already interacted with must be excluded, or recall is inflated',
        'Recall at 10 cannot be computed whenever a user has bought some items',
        'The model should recommend only items that nobody has ever bought',
        'The list should be shuffled so that no item appears at a fixed rank',
      ],
      0,
      'Recommending what the user already has is trivially right and says nothing about discovery. Exclude seen items.',
      `scores = U[u] @ V.T\ntop = np.argsort(-scores)[:10]   # includes training positives`,
    ),
    q(
      undefined,
      'Why does training a ranker on raw click logs reproduce the old ranking?',
      [
        'Items at top positions get clicks because they are seen more, not only because they are better',
        'Click logs contain no information about which items were displayed to users',
        'Clicks are always random, so a model can learn nothing from them at all',
        'Raw logs are too large to be used for training any ranking model',
      ],
      0,
      'Position bias makes clicks reflect exposure. Without correction the model learns that old top-ranked items are best.',
    ),
    q(
      'Which is better',
      'You are forecasting hourly demand. Which validation setup is right?',
      [
        'Train on earlier weeks and test on a later week, rolling forward',
        'Shuffle all hours randomly and keep 20 percent of them for testing',
        'Train on the latest week and test on the earliest weeks of data',
        'Test on the same hours that were used to fit the model',
      ],
      0,
      'Time order matters. Random splits leak future patterns into training and overstate accuracy.',
    ),
    q(
      undefined,
      'A TF-IDF logistic regression reaches 92 percent and an LLM 94 percent at a hundred times the cost. What is the sensible conclusion?',
      [
        'It is a product decision weighing two points against cost, latency and interpretability',
        'The LLM is clearly better, so the baseline should never have been built',
        'The baseline is better, because cheaper models are always more accurate',
        'The comparison is invalid, since linear models cannot classify text',
      ],
      0,
      'Baselines exist to reveal whether extra complexity earns its cost. Two points may or may not justify a hundred times the spend.',
    ),
  ],
};
