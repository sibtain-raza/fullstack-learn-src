import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const treesClusteringPca: LessonSource = {
  id: 'aip-trees-clustering-pca',
  title: 'Trees, boosting, clustering and PCA (with eigenvectors and SVD)',
  level: 'Intermediate',
  summary:
    'The rest of the classical toolbox that you will meet in real projects: decision trees and how a split is chosen with Gini impurity, random forests and gradient boosting (why boosted trees dominate tabular data), k-means clustering, and principal component analysis explained through the singular value decomposition, with the linear algebra needed for embeddings later.',
  objectives: [
    'Compute Gini impurity and the information gain of a split by hand',
    'Explain bagging (random forests) and boosting (gradient boosting), and when each helps',
    'Run k-means and understand its assumptions and failure modes',
    'Explain PCA as the SVD of centred data, choose the number of components, and read explained variance',
  ],
  sections: [
    {
      heading: 'Decision trees: asking the best question first',
      paragraphs: [
        'A **decision tree** predicts by asking a sequence of yes or no questions about the features: "is income above 40,000? is age below 30?". Each internal node tests one feature against a threshold, each leaf holds a prediction (a class, or the mean of a regression target), and growing the tree means choosing, at each node, the split that best separates the labels. "Best" is measured by how much a split reduces **impurity**. The **Gini impurity** of a node is `1 − Σ pₖ²`, where `pₖ` are the class proportions: it is 0 for a pure node (all one class) and 0.5 for a 50/50 binary node. **Entropy** `−Σ pₖ log pₖ` is the alternative and behaves very similarly. The **gain** of a split is the parent\'s impurity minus the size-weighted average impurity of the two children, and the algorithm greedily picks the feature and threshold with the largest gain, then repeats on each child until a stopping rule applies (maximum depth, minimum samples per leaf, no gain).',
        'Trees have attractive properties: no scaling of features is needed (splits depend only on order), they handle mixed numeric and categorical data and missing values (in some implementations), they capture **interactions** and non-linear effects automatically, and a shallow tree can be read and explained. Their weakness is **variance**. A tree grown to full depth memorises the training data, and a small change in the data can change the whole structure. Pruning (limiting depth or leaf size) controls overfitting for a single tree, but the larger fix is to combine many trees, which is the idea behind the two ensemble methods that dominate practice.',
        'The two ensembles attack error in different ways. **Bagging**, as in a **random forest**, trains many deep trees, each on a random bootstrap sample of the rows and a random subset of the features at each split, and averages their predictions (or takes a vote). Averaging many high-variance, roughly independent models **cuts variance** while keeping low bias; random forests are robust, need little tuning, and give a useful out-of-bag error estimate. **Boosting** builds trees **sequentially**: each new shallow tree is fitted to the **errors** (residuals, more precisely the negative gradient of the loss) of the ensemble so far, and its prediction is added with a small weight called the learning rate. This steadily **reduces bias**. **Gradient-boosted decision trees** (the XGBoost, LightGBM and CatBoost libraries) are the standard winners on **tabular data**: in many practical benchmarks and in the industry, they outperform neural networks on spreadsheet-like data, train quickly, and handle messy features. Their main hyperparameters are the number of trees, the learning rate (smaller needs more trees), the tree depth (shallow, often 3 to 8), and subsampling and regularisation settings, tuned with cross-validation and early stopping on a validation set.',
      ],
      code: [
        {
          lang: 'python',
          file: 'trees.py',
          code: `import numpy as np
from sklearn.datasets import make_classification
from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier
from sklearn.model_selection import train_test_split
from sklearn.tree import DecisionTreeClassifier
from sklearn.metrics import average_precision_score


def gini(counts):
    p = np.array(counts) / np.sum(counts)
    return 1 - np.sum(p ** 2)

# a node with 6 positives and 4 negatives, split into (5 pos, 1 neg) and (1 pos, 3 neg)
parent = gini([6, 4])                                        # 0.48
left, right = gini([5, 1]), gini([1, 3])                     # 0.278 and 0.375
weighted = (6 / 10) * left + (4 / 10) * right                # 0.3167
print("gain:", parent - weighted)                            # 0.1633

X, y = make_classification(n_samples=5000, n_features=30, n_informative=8, flip_y=0.05, random_state=0)
X_tr, X_te, y_tr, y_te = train_test_split(X, y, test_size=0.25, random_state=0, stratify=y)

models = {
    "single deep tree": DecisionTreeClassifier(random_state=0),                              # high variance
    "random forest": RandomForestClassifier(n_estimators=300, n_jobs=-1, random_state=0),    # bagging: lower variance
    "gradient boosting": HistGradientBoostingClassifier(max_depth=4, learning_rate=0.1,
                                                        early_stopping=True, random_state=0),   # boosting: lower bias
}
for name, m in models.items():
    m.fit(X_tr, y_tr)
    print(f"{name:18s} train {m.score(X_tr, y_tr):.3f}  test {m.score(X_te, y_te):.3f}  "
          f"PR-AUC {average_precision_score(y_te, m.predict_proba(X_te)[:, 1]):.3f}")
# typical: the single tree has train accuracy 1.0 and a much lower test score (overfit); the ensembles generalise better`,
        },
      ],
    },
    {
      heading: 'Clustering with k-means',
      paragraphs: [
        '**Unsupervised learning** finds structure in data that has no labels. **K-means** is the workhorse of clustering: choose the number of clusters `k`, then alternate two steps until nothing changes. **Assign** each point to its nearest centroid (by Euclidean distance), then **update** each centroid to the mean of the points assigned to it. Each iteration cannot increase the within-cluster sum of squared distances (the **inertia**), so the procedure converges, but only to a **local** optimum that depends on the starting centroids, so libraries run it several times with the smart **k-means++** initialisation and keep the best result.',
        'K-means makes strong assumptions that you should check. It assumes clusters are roughly **spherical** and of **similar size and density**, because it uses plain distance to a centre; elongated or nested clusters (two crescents, concentric rings) are split wrongly, and density-based methods such as **DBSCAN** handle those. It needs `k` in advance: the **elbow** method (plot inertia against `k` and look for the bend) and the **silhouette score** (how much closer a point is to its own cluster than to the nearest other one) give guidance, but there is rarely one right answer. And it is sensitive to **feature scale**, so standardise first, otherwise the feature with the largest range decides everything. Clustering is evaluated by usefulness more than by any single metric: do the segments make business sense, are they stable across runs and samples, and can you act on them?',
        'Typical uses are customer segmentation, grouping similar documents or images by their embeddings, compressing data into a few representative prototypes (vector quantisation), and finding anomalies as points far from every centroid. The same idea of grouping vectors by distance reappears in vector databases that cluster embeddings to speed up approximate nearest-neighbour search, which the applications track covers.',
      ],
    },
    {
      heading: 'PCA, the SVD and why embeddings are low-dimensional',
      paragraphs: [
        '**Principal component analysis** finds the directions in which the data varies most, and rotates the data to use them as axes. This is a way to **compress** features (keep the few directions that carry most of the variance), to **denoise**, and to **visualise** high-dimensional data in two or three dimensions. The linear algebra behind it is worth knowing because it explains how embeddings work. First **centre** the data by subtracting the column means (and standardise if features have different units). For a centred matrix `X` of shape `(N, d)`, the **singular value decomposition** factors it as `X = U Σ Vᵀ`: `Vᵀ` has orthonormal rows (the **principal directions**, in feature space), `Σ` is diagonal with non-negative **singular values** in decreasing order, and `U` holds the coordinates of each example along those directions (scaled). The **projection** onto the first `k` components is `X V[:, :k]`, an `(N, k)` matrix.',
        'The singular values tell you how much each direction matters: the variance along component `i` is `σᵢ² / (N − 1)`, and the **explained variance ratio** is `σᵢ² / Σ σⱼ²`. Plot the cumulative ratio and choose the smallest `k` that keeps, say, 95% of the variance. Equivalently, the principal directions are the **eigenvectors** of the covariance matrix `XᵀX / (N − 1)`, and the eigenvalues are the variances; the SVD is the numerically stable way to compute them. A key fact is that **truncating the SVD to `k` components gives the best rank-`k` approximation** of the matrix (in the least-squares sense). That is the mathematical reason that high-dimensional data (images, user-item tables, text) can often be summarised by a few dozen numbers, and it is the same reason that a model\'s learned embeddings can be small yet useful.',
        'Limits to keep in mind: PCA is **linear**, so curved structure needs other methods (t-SNE and UMAP produce good 2D pictures of embeddings, but their distances and cluster sizes should not be over-interpreted); principal components are directions of maximal **variance**, which is not the same as maximal **usefulness** for predicting a target (a low-variance direction can be the informative one); and components are hard to name. Use PCA before a model only when you have evidence it helps in cross-validation, always fit it on the training data inside a pipeline, and remember that it is sensitive to feature scaling.',
      ],
      code: [
        {
          lang: 'python',
          file: 'pca_kmeans.py',
          code: `import numpy as np
from sklearn.cluster import KMeans
from sklearn.datasets import make_blobs
from sklearn.decomposition import PCA
from sklearn.metrics import silhouette_score
from sklearn.preprocessing import StandardScaler

# PCA by hand with the SVD
rng = np.random.default_rng(0)
latent = rng.normal(size=(500, 2))                                   # data really lives near a 2-D plane
X = latent @ rng.normal(size=(2, 10)) + 0.1 * rng.normal(size=(500, 10))   # embedded in 10 dimensions plus noise

Xc = X - X.mean(axis=0)                                              # 1. centre
U, S, Vt = np.linalg.svd(Xc, full_matrices=False)                    # 2. SVD: Xc = U @ diag(S) @ Vt
explained = S ** 2 / np.sum(S ** 2)                                  # 3. explained variance ratio
print(np.round(explained[:4], 3))                                    # two components carry almost everything
Z = Xc @ Vt[:2].T                                                    # 4. project to 2 dimensions: (500, 2)
print(np.allclose(Z, PCA(2).fit_transform(X), atol=1e-6) or "differs only by sign")   # sklearn gives the same up to sign

# the best rank-2 approximation of the data, and its error
X2 = (U[:, :2] * S[:2]) @ Vt[:2]
print("reconstruction error:", np.linalg.norm(Xc - X2) / np.linalg.norm(Xc))

# k-means, scaled features, choosing k by silhouette
Xb, _ = make_blobs(n_samples=600, centers=4, cluster_std=1.2, random_state=0)
Xb = StandardScaler().fit_transform(Xb)
for k in (2, 3, 4, 5, 6):
    km = KMeans(n_clusters=k, n_init=10, random_state=0).fit(Xb)
    print(k, round(km.inertia_, 1), round(silhouette_score(Xb, km.labels_), 3))   # inertia always falls; silhouette peaks near the true k`,
        },
      ],
      walkthrough: {
        title: 'Choosing the best split with Gini impurity, by hand',
        steps: [
          'A node holds 10 examples: 6 positive and 4 negative. The class proportions are 0.6 and 0.4, so its Gini impurity is `1 − (0.6² + 0.4²) = 1 − (0.36 + 0.16) = 0.48`.',
          'Candidate split A sends 6 examples left (5 positive, 1 negative) and 4 right (1 positive, 3 negative). The left child has proportions 5/6 and 1/6, so its impurity is `1 − (25/36 + 1/36) = 10/36 ≈ 0.278`. The right child has proportions 1/4 and 3/4, so its impurity is `1 − (1/16 + 9/16) = 6/16 = 0.375`.',
          'The weighted impurity after the split is `(6/10) × 0.278 + (4/10) × 0.375 = 0.167 + 0.150 = 0.317`. The **gain** is `0.48 − 0.317 = 0.163`.',
          'Candidate split B sends 5 examples left (3 positive, 2 negative) and 5 right (3 positive, 2 negative): both children look like the parent. Each has impurity `1 − (0.36 + 0.16) = 0.48`, so the weighted impurity is 0.48 and the gain is 0, a useless question.',
          'The tree picks split A, since 0.163 beats 0. It would try every feature and every sensible threshold, and take the best. The same procedure then runs recursively inside each child until a stopping rule triggers.',
          'A boosted ensemble would then fit a new small tree to the current residuals and add it with a small weight, again and again, so each tree fixes what the earlier trees got wrong, while a random forest would grow many full trees on resampled data and average them.',
        ],
      },
    },
    {
      heading: 'Choosing among them, and what to carry forward',
      paragraphs: [
        'A reliable workflow for a new tabular problem: start with a trivial baseline, then a regularised linear or logistic model, then a gradient-boosted tree model, and compare them with the same cross-validation and metric. Gradient boosting is the model to beat on tabular data. If it does not beat the linear model, your features probably carry little signal, or the relationship is simple. Neural networks, which the next track builds from scratch, shine on unstructured data (images, text, audio) and when you have a great deal of data, and they are the foundation of everything that follows.',
        'Take three ideas forward. **Ensembles of weak learners** beat single strong ones, a theme that returns in model averaging and in sampling several answers from an LLM and voting. **Low-rank structure** (the SVD) explains why embeddings work and underlies LoRA fine-tuning, which adds a low-rank update to a weight matrix. And **unsupervised structure** (clusters, directions of variance) is what you explore before you have labels, a common situation with real text and user data.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The scikit-learn user guide has chapters on [decision trees](https://scikit-learn.org/stable/modules/tree.html), [ensembles](https://scikit-learn.org/stable/modules/ensemble.html), [clustering](https://scikit-learn.org/stable/modules/clustering.html) and [decomposition](https://scikit-learn.org/stable/modules/decomposition.html). Géron\'s *Hands-On Machine Learning* (repository `handson-ml3` verified; the book is paid) covers all four topics, and `ML-From-Scratch` ([GitHub](https://github.com/eriklindernoren/ML-From-Scratch), verified to exist, maintenance unconfirmed) has from-scratch implementations of trees, k-means and PCA. StatQuest and 3Blue1Brown explain the SVD visually, but the research for this path could not verify those sites. The XGBoost and LightGBM documentation cover the boosting libraries in depth.',
      ],
    },
  ],
  takeaways: [
    'A decision tree greedily picks the split that most reduces impurity (Gini or entropy), and needs no feature scaling.',
    'A single deep tree overfits (high variance); a random forest averages many bagged trees to cut variance.',
    'Gradient boosting fits each new shallow tree to the current errors, reducing bias, and is the usual best model for tabular data.',
    'K-means alternates assignment and centroid updates, assumes round, similar-sized clusters, needs standardised features and a chosen k.',
    'PCA is the SVD of centred data: singular values give the explained variance, and truncation gives the best rank-k approximation.',
    'Start tabular problems with a baseline, a linear model, then boosted trees, comparing them with the same cross-validation.',
  ],
  recall: [
    {
      prompt: 'How is the Gini impurity of a node computed?',
      answer: '1 − Σ pₖ², where pₖ are the class proportions. It is 0 for a pure node and 0.5 for a balanced binary node.',
    },
    {
      prompt: 'How do bagging and boosting differ in what they reduce?',
      answer: 'Bagging (random forests) averages many independent high-variance trees and reduces variance. Boosting adds trees sequentially, each fitted to the current errors, and reduces bias.',
    },
    {
      prompt: 'Name two assumptions or failure modes of k-means.',
      answer: 'It assumes round clusters of similar size and density (it splits crescents and rings wrongly), needs k chosen in advance, is sensitive to feature scale, and converges only to a local optimum.',
    },
    {
      prompt: 'What are the steps of PCA with the SVD?',
      answer: 'Centre (and usually standardise) the data, compute X = UΣVᵀ, take the first k rows of Vᵀ as principal directions, project with X·V[:, :k], and use σ² for the explained variance.',
    },
    {
      prompt: 'What does the truncated SVD give you?',
      answer: 'The best rank-k approximation of the matrix in the least-squares sense, which explains why high-dimensional data and embeddings can be compressed into few numbers.',
    },
  ],
  exercises: [
    {
      title: 'Compare the models and compress the features',
      prompt:
        'Using one tabular dataset (generate one, or load a scikit-learn dataset): (1) compare a baseline, logistic regression, a random forest and a histogram gradient-boosting model with stratified 5-fold cross-validation and PR-AUC; (2) plot validation score against `max_depth` for the boosted model; (3) fit PCA inside a pipeline and plot cumulative explained variance, choosing k for 95%; (4) run k-means with silhouette on the PCA-reduced data and report the best k; (5) explain, in three sentences, which model you would ship and why.',
      hints: [
        'DummyClassifier(strategy="prior") is a good baseline for probability scores.',
        'Put the scaler, PCA and model in one Pipeline so the PCA is refit in each fold.',
        'Use the same cv object for every model so the comparison is fair.',
        'Silhouette needs at least 2 clusters, and it can be slow on very large data (sample it).',
      ],
      solution: [
        {
          lang: 'python',
          file: 'solution.py',
          code: `import numpy as np
from sklearn.cluster import KMeans
from sklearn.datasets import make_classification
from sklearn.decomposition import PCA
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier, HistGradientBoostingClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import silhouette_score
from sklearn.model_selection import StratifiedKFold, cross_val_score
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

X, y = make_classification(n_samples=3000, n_features=25, n_informative=6, n_redundant=8, weights=[0.85], random_state=0)
cv = StratifiedKFold(5, shuffle=True, random_state=0)

candidates = {
    "baseline": DummyClassifier(strategy="prior"),
    "logistic": make_pipeline(StandardScaler(), LogisticRegression(max_iter=2000)),
    "forest": RandomForestClassifier(n_estimators=200, n_jobs=-1, random_state=0),
    "boosting": HistGradientBoostingClassifier(random_state=0),
}
for name, model in candidates.items():
    s = cross_val_score(model, X, y, cv=cv, scoring="average_precision")
    print(f"{name:9s} PR-AUC {s.mean():.3f} +/- {s.std():.3f}")

for depth in (1, 2, 3, 5, 8, None):
    s = cross_val_score(HistGradientBoostingClassifier(max_depth=depth, random_state=0), X, y, cv=cv, scoring="average_precision")
    print("max_depth", depth, round(s.mean(), 3))

cum = np.cumsum(PCA().fit(StandardScaler().fit_transform(X)).explained_variance_ratio_)
k95 = int(np.searchsorted(cum, 0.95) + 1)
print("components for 95% variance:", k95)

Z = make_pipeline(StandardScaler(), PCA(n_components=k95)).fit_transform(X)
for k in range(2, 8):
    labels = KMeans(k, n_init=10, random_state=0).fit_predict(Z)
    print(k, round(silhouette_score(Z, labels, sample_size=1500, random_state=0), 3))`,
        },
      ],
      explanation:
        'All models share the same folds, so the comparison is fair, and PR-AUC suits the 15% positive class. The boosted model usually leads on tabular data, and the depth sweep shows the bias-variance curve. PCA on a standardised copy is used here only to choose k for the exploration; inside a real model it belongs in the pipeline so each fold refits it.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A notebook that implements a Gini split, PCA by SVD and k-means from scratch, and compares a baseline, a linear model, a random forest and gradient boosting under identical cross-validation.',
    minutes: 80,
    steps: [
      'Implement Gini impurity and a function that finds the best threshold split for one numeric feature. Check it against the hand calculation in the lesson, then against `DecisionTreeClassifier` with `max_depth=1`.',
      'Implement PCA with `np.linalg.svd` and confirm that it matches `sklearn.decomposition.PCA` up to the sign of each component.',
      'Implement k-means (assign and update steps, k-means++ style initialisation) and plot the clusters and inertia for several k on blob data. Run it on two crescents (`make_moons`) and describe the failure.',
      'Run the model comparison from the exercise and plot the boosted model\'s validation score against `max_depth` and against `learning_rate`.',
      'Write a half-page note, in your own words, on when you would reach for each method and what evidence you would need to prefer a neural network.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A node has 8 positive and 2 negative examples. What is its Gini impurity?',
      [
        '0.32',
        '0.50',
        '0.20',
        '0.64',
      ],
      0,
      'Proportions 0.8 and 0.2 give 1 − (0.64 + 0.04) = 0.32.',
      `p = np.array([8, 2]) / 10\ngini = 1 - np.sum(p ** 2)`,
    ),
    q(
      undefined,
      'A single deep decision tree reaches 100% training accuracy but only 78% test accuracy. What is the most effective general remedy?',
      [
        'Use an ensemble, or limit depth and leaf size, to reduce variance',
        'Add more levels to the tree so that it can fit the data better',
        'Remove the test set so that the reported score looks more stable',
        'Scale all features to the range zero to one before fitting a tree',
      ],
      0,
      'The tree overfits (high variance). Pruning, a random forest or boosting reduce variance. Feature scaling does not matter for trees.',
    ),
    q(
      'Which is better',
      'You have a 50,000-row spreadsheet-style dataset with mixed numeric and categorical features. Which model family is the usual strong first choice?',
      [
        'Gradient-boosted decision trees, compared against a linear baseline',
        'A large transformer trained from scratch on the table of values',
        'K-means clustering followed by predicting the label of each cluster',
        'PCA to two components, followed by a decision tree of depth one',
      ],
      0,
      'On tabular data, boosted trees are typically the strongest, fast to train and tolerant of messy features. Always compare with a simple baseline.',
    ),
    q(
      'Spot the bug',
      'K-means gives poor clusters, and one feature (annual income in rupees) seems to decide everything. What is the likely cause?',
      [
        'The features were not standardised, so the largest-range feature dominates distances',
        'The value of k is odd, which makes the centroid updates unstable',
        'The clusters were initialised with k-means++ instead of random points',
        'The algorithm was run for too few iterations to compute any mean',
      ],
      0,
      'K-means uses Euclidean distance, so a feature with a range of millions swamps one with a range of tens. Standardise features first.',
      `km = KMeans(n_clusters=4, n_init=10).fit(df[["income", "age", "visits"]])`,
    ),
    q(
      undefined,
      'In PCA, what do the singular values of the centred data matrix tell you?',
      [
        'How much variance lies along each principal direction, through σ² / Σσ²',
        'How many features can be removed without changing the predictions',
        'Which original feature has the strongest link with the target label',
        'The number of clusters that the data contains in its natural form',
      ],
      0,
      'The squared singular values are proportional to the variance along each principal direction, so their ratios give the explained variance.',
    ),
    q(
      undefined,
      'A rank-k truncation of the SVD of a matrix is useful because:',
      [
        'It is the best rank-k approximation in the least-squares sense',
        'It exactly reproduces the original matrix whenever k is above one',
        'It guarantees that every retained component is easy to interpret',
        'It makes all of the retained singular values equal to each other',
      ],
      0,
      'The Eckart-Young result says no other rank-k matrix is closer to the original in the Frobenius norm. That is why low-dimensional embeddings can retain most of the information.',
    ),
  ],
};
