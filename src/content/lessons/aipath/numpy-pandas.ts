import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const numpyPandas: LessonSource = {
  id: 'aip-numpy-pandas',
  title: 'NumPy, pandas and vectors: shapes, broadcasting and dot products',
  level: 'Beginner',
  summary:
    'The array toolkit behind every ML library, with the first piece of maths taught beside it: vectors and matrices as arrays of numbers, shapes and broadcasting, the dot product as a similarity measure, matrix multiplication as a shape rule, vectorisation instead of loops, and the pandas habits for tabular data.',
  objectives: [
    'Predict the shape of an array operation and apply the broadcasting rules',
    'Explain the dot product, cosine similarity and matrix multiplication in terms of shapes',
    'Replace Python loops with vectorised NumPy operations and measure the speed-up',
    'Load, clean, group and plot tabular data with pandas without leaking mistakes into later steps',
  ],
  sections: [
    {
      heading: 'Arrays, shapes and why loops are slow',
      paragraphs: [
        'A **NumPy array** is a block of numbers of one type laid out contiguously in memory, with a **shape** that says how to read it: shape `(5,)` is a vector of 5 numbers, `(3, 4)` a matrix of 3 rows and 4 columns, `(32, 224, 224, 3)` a batch of 32 colour images. Everything in machine learning is arrays of this kind: a dataset is a matrix with one row per example, a neural network layer is a matrix of weights, a sentence embedding is a vector, and a batch of token embeddings is a three-dimensional array. Being fluent with shapes is the single most useful skill for debugging ML code, because most errors are shape errors.',
        'The reason NumPy exists is speed. A Python `for` loop over a million numbers runs through the interpreter a million times, doing type checks and object handling for each step, while `a + b` on two NumPy arrays runs one loop in optimised C over contiguous memory. This is **vectorisation**: express the computation as whole-array operations, and let the library do the loop. A typical conversion from a loop to a vectorised expression is 50 to 100 times faster, and on GPUs (later) the same style is what makes training possible. The rule of thumb is that a Python loop over array elements in numerical code is a bug waiting to be rewritten.',
        'Three details prevent most confusion. **Dtypes**: arrays have one element type (`float64`, `float32`, `int64`), and mixing types upcasts silently; deep learning mostly uses `float32` or lower precision to save memory. **Views versus copies**: slicing (`a[1:3]`) returns a **view** that shares memory with the original, so writing through the slice changes `a`, while fancy indexing with a list or boolean mask returns a copy. **Axes**: reductions such as `sum`, `mean` and `max` take an `axis` argument naming the dimension to collapse: for a `(rows, cols)` matrix, `axis=0` collapses the rows (giving one value per column), and `axis=1` collapses the columns (one value per row). Draw the shape before and after, and you will not mix them up.',
      ],
      code: [
        {
          lang: 'python',
          file: 'arrays.py',
          code: `import numpy as np
import time

a = np.arange(12).reshape(3, 4)          # shape (3, 4): 3 rows, 4 columns
print(a.shape, a.dtype)                  # (3, 4) int64 (platform dependent)
print(a.sum(axis=0))                     # collapse rows -> one value per column, shape (4,)
print(a.sum(axis=1))                     # collapse columns -> one value per row, shape (3,)

# views share memory, copies do not
v = a[0, :2]                             # a view
v[0] = 100                               # changes a[0, 0] too
c = a[a > 5].copy()                      # boolean indexing already copies; copy() makes the intent explicit

# vectorised versus loop
x = np.random.default_rng(0).random(1_000_000)
t = time.perf_counter()
slow = sum(v * v for v in x)             # Python loop over a million numbers
t_loop = time.perf_counter() - t
t = time.perf_counter()
fast = float(np.dot(x, x))               # one call into optimised C
t_vec = time.perf_counter() - t
print(f"loop {t_loop:.3f}s, vectorised {t_vec:.5f}s, same answer: {np.isclose(slow, fast)}")`,
        },
      ],
    },
    {
      heading: 'Broadcasting, the dot product and matrix multiplication',
      paragraphs: [
        '**Broadcasting** is the rule for combining arrays of different shapes without copying. Compare the shapes from the **right**, one dimension at a time. Two dimensions are compatible if they are equal or one of them is 1 (or missing), and a dimension of 1 is stretched to match the other. Adding a vector of shape `(4,)` to a matrix of shape `(3, 4)` works, because `4 = 4` and the missing leading dimension is treated as 1, so the vector is added to every row. Adding a `(3,)` vector to a `(3, 4)` matrix fails, since the last dimensions `3` and `4` are neither equal nor 1; reshaping the vector to `(3, 1)` makes it a column that is added across each row. Broadcasting is how you subtract the mean from every column, or add a bias to every example in a batch, in one line.',
        'The **dot product** of two vectors multiplies them element by element and adds the results: `[1, 2, 3] · [4, 5, 6] = 1×4 + 2×5 + 3×6 = 32`. Geometrically it equals `|a| |b| cos θ`, where θ is the angle between them, so it is large when the vectors point the same way, zero when they are perpendicular, and negative when they point apart. Dividing by the two lengths gives **cosine similarity**, `a·b / (|a||b|)`, a number between -1 and 1 that measures direction regardless of length. This is the similarity measure behind embeddings and retrieval later in the path: two texts with similar meaning have embedding vectors with high cosine similarity, and a search over a million documents is a matrix of dot products.',
        '**Matrix multiplication** is many dot products at once. Multiplying `A` of shape `(n, k)` by `B` of shape `(k, m)` gives a `(n, m)` result whose entry in row `i`, column `j` is the dot product of row `i` of `A` with column `j` of `B`. The one rule to memorise: **the inner dimensions must match, and they disappear**: `(n, k) @ (k, m) -> (n, m)`. A neural-network layer is `X @ W + b`, where `X` is a batch of shape `(batch, features_in)`, `W` has shape `(features_in, features_out)` and `b` of shape `(features_out,)` is broadcast over the batch. Attention, in the deep-learning track, is two such multiplications with a softmax between them. In NumPy the operator is `@` (or `np.matmul`), and `*` is the element-wise product, a mix-up that produces wrong numbers without an error when the shapes happen to broadcast.',
        'When a computation has more dimensions than a plain matrix product expresses, **`np.einsum`** names the axes: `np.einsum("bij,bjk->bik", A, B)` is a batch of matrix products. You will see this notation in transformer code, and reading it is easy once you know the rule: letters that appear in both inputs and not in the output are summed over. Write the shapes in a comment next to every line of array code you write for the next few tracks, and most of your shape bugs will disappear before you run the code.',
      ],
      code: [
        {
          lang: 'python',
          file: 'similarity.py',
          code: `import numpy as np

# broadcasting: shapes are compared from the right
X = np.arange(12, dtype=float).reshape(3, 4)    # (3, 4)
col_means = X.mean(axis=0)                      # (4,)  one mean per column
centered = X - col_means                        # (3,4) - (4,) -> (3,4): the vector is applied to every row
row_means = X.mean(axis=1, keepdims=True)       # (3,1): keepdims keeps the axis so it broadcasts the other way
row_centered = X - row_means                    # (3,4) - (3,1) -> (3,4)

# dot product and cosine similarity
a = np.array([1.0, 2.0, 3.0])
b = np.array([4.0, 5.0, 6.0])
dot = a @ b                                     # 32.0
cos = dot / (np.linalg.norm(a) * np.linalg.norm(b))   # about 0.9746

# a whole similarity matrix in one multiplication: 1000 documents, 384-dimensional embeddings
rng = np.random.default_rng(0)
docs = rng.normal(size=(1000, 384))             # (1000, 384)
docs /= np.linalg.norm(docs, axis=1, keepdims=True)    # normalise each row to length 1
query = docs[0]                                 # (384,)
scores = docs @ query                           # (1000, 384) @ (384,) -> (1000,): one cosine per document
top5 = np.argsort(-scores)[:5]                  # indices of the 5 most similar documents (document 0 is first)

# a neural-network layer is a matrix multiply plus a broadcast bias
batch = rng.normal(size=(32, 10))               # (batch, features_in)
W = rng.normal(size=(10, 4))                    # (features_in, features_out)
bias = np.zeros(4)                              # (features_out,)
out = batch @ W + bias                          # (32,10) @ (10,4) -> (32,4), then + (4,) broadcasts over the batch
assert out.shape == (32, 4)`,
        },
      ],
      walkthrough: {
        title: 'Predicting shapes before running anything',
        steps: [
          '`X` has shape `(3, 4)` and `v` has shape `(4,)`. `X + v`: compare from the right, `4` and `4` are equal, and `v` has no more dimensions, so it is treated as `(1, 4)` and stretched across the 3 rows. The result has shape `(3, 4)`.',
          '`X` of shape `(3, 4)` plus `w` of shape `(3,)` fails: the rightmost dimensions are `4` and `3`, which are neither equal nor 1, so NumPy raises a broadcasting error. The fix is `w[:, None]` (shape `(3, 1)`), which broadcasts across the 4 columns.',
          '`A` of shape `(5, 3)` and `B` of shape `(3, 2)`: `A @ B` has inner dimensions `3` and `3` that match and disappear, so the result is `(5, 2)`. Entry `[i, j]` is the dot product of row `i` of `A` with column `j` of `B`, three multiplications added together.',
          '`B @ A` has inner dimensions `2` and `5`, which differ, so it raises an error. Matrix multiplication is not commutative, and checking the inner dimensions tells you which order is legal.',
          '`A * B` is the element-wise product, which would also need compatible shapes: `(5, 3)` and `(3, 2)` fail to broadcast. A common silent bug is using `*` instead of `@` on square matrices, where both run and give different numbers.',
          'For `docs` of shape `(1000, 384)` and `query` of shape `(384,)`, `docs @ query` treats the vector as a column. The inner dimensions `384` match, so the output has shape `(1000,)`, one dot product per document. With rows normalised to length 1, each value is a cosine similarity, and `np.argsort(-scores)` ranks the documents.',
        ],
      },
    },
    {
      heading: 'pandas for tabular data, and the mistakes that leak into models',
      paragraphs: [
        '**pandas** adds labelled, mixed-type tables on top of NumPy. A `DataFrame` has named columns, an index, and per-column dtypes. The operations you will use daily are loading (`pd.read_csv`, `pd.read_parquet`), inspecting (`df.head()`, `df.info()`, `df.describe()`), selecting (`df["col"]`, `df.loc[mask, ["a", "b"]]`), cleaning (`df.dropna()`, `df.fillna(...)`, `df.astype(...)`), combining (`pd.merge` for joins, `pd.concat`), and aggregating (`df.groupby("key")["value"].agg(["mean", "count"])`). If you know SQL, `groupby` is `GROUP BY`, `merge` is `JOIN`, and boolean masks are `WHERE`; the same instinct for thinking in sets and aggregates applies, and large data should be filtered and aggregated in the database before it reaches pandas.',
        'Treat the first look at a dataset as an investigation. Check the number of rows and columns, the dtypes (a numeric column read as `object` usually contains a stray string), missing values per column, duplicate rows, the range of every numeric column (negative ages, prices of zero) and the distribution of the target. Plot with **matplotlib** (`df["x"].hist()`, `df.plot.scatter("x", "y")`): a histogram reveals skew, outliers and impossible values that summary statistics hide. Write down what you find and what you did about each, because those cleaning decisions are part of the model.',
        'Two pandas habits protect you later. **Avoid chained assignment**: `df[df.a > 0]["b"] = 1` modifies a temporary copy and silently does nothing (pandas warns with `SettingWithCopyWarning`); use `df.loc[df.a > 0, "b"] = 1`. And **never compute statistics on the whole dataset before splitting it** into training and test sets: filling missing values with the column mean, scaling to zero mean and unit variance, or choosing categories using all rows lets information from the test set leak into training, which inflates every metric and is the most common mistake in beginner ML. The next track covers this properly; the habit to start now is to do cleaning that depends on data statistics **after** the split, inside a pipeline, and to do deterministic fixes (parsing dates, removing impossible values) before it.',
      ],
      code: [
        {
          lang: 'python',
          file: 'pandas_basics.py',
          code: `import pandas as pd
import numpy as np

rng = np.random.default_rng(0)
df = pd.DataFrame({
    "city": rng.choice(["Pune", "Delhi", "Chennai"], size=200),
    "age": rng.integers(18, 70, size=200).astype(float),
    "spend": rng.gamma(2.0, 50.0, size=200),
})
df.loc[rng.choice(200, 10, replace=False), "age"] = np.nan        # inject missing values

print(df.info())                                                   # dtypes and non-null counts
print(df.isna().sum())                                             # missing values per column
print(df.describe())                                               # ranges: spot impossible values here

summary = df.groupby("city")["spend"].agg(["mean", "count"])       # GROUP BY city
big = df.loc[df["spend"] > 150, ["city", "spend"]]                 # WHERE, selecting two columns

df.loc[df["age"] < 0, "age"] = np.nan                              # GOOD: .loc assignment modifies df
# df[df["age"] < 0]["age"] = np.nan                                # BAD: chained assignment edits a temporary copy

# Cleaning that uses data statistics belongs AFTER the train/test split (next track).
# Deterministic fixes (parsing, removing impossible values) can happen before it.
print(pd.cut(df["spend"], 6).value_counts().sort_index())          # always look at the distribution (a text histogram: df["spend"].hist() draws it if matplotlib is installed)`,
        },
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [NumPy documentation](https://numpy.org/doc/stable/) has a broadcasting guide and an absolute-beginners tutorial, and the [pandas documentation](https://pandas.pydata.org/docs/) has "10 minutes to pandas". Aurélien Géron\'s `handson-ml3` repository ([GitHub](https://github.com/ageron/handson-ml3), verified to exist and run on Colab) has tool notebooks for NumPy, pandas and matplotlib. 3Blue1Brown\'s *Essence of Linear Algebra* is the usual visual introduction to vectors and matrices, and Kaggle Learn has short pandas and data-visualisation micro-courses. The last two were not verified in the research for this path, so check them. The next lesson adds the calculus you need before training.',
      ],
    },
  ],
  takeaways: [
    'A NumPy array is a typed block of numbers with a shape; most ML bugs are shape bugs, so write the shapes in comments.',
    'Vectorise: whole-array operations run in optimised C and are typically orders of magnitude faster than Python loops.',
    'Broadcasting compares shapes from the right: dimensions must be equal or 1, and a 1 is stretched.',
    'The dot product measures alignment; dividing by lengths gives cosine similarity, the basis of embedding search.',
    'Matrix multiplication needs matching inner dimensions, which disappear: `(n, k) @ (k, m) -> (n, m)`; `*` is element-wise.',
    'In pandas, inspect before modelling, use `.loc` for assignment, and never compute statistics on the full data before the train and test split.',
  ],
  recall: [
    {
      prompt: 'What is the shape of `A @ B` for `A` of shape (5, 3) and `B` of shape (3, 2)?',
      answer: '(5, 2). The inner dimensions (3 and 3) must match and they disappear; entry [i, j] is the dot product of row i of A with column j of B.',
    },
    {
      prompt: 'State the broadcasting rule.',
      answer: 'Compare the shapes from the rightmost dimension. Each pair must be equal or one of them must be 1 (or missing); a dimension of 1 is stretched to match.',
    },
    {
      prompt: 'What does the dot product measure, and what is cosine similarity?',
      answer: 'The dot product measures how aligned two vectors are (|a||b|cos θ). Cosine similarity divides by both lengths, giving a value from -1 to 1 that compares direction only.',
    },
    {
      prompt: 'What is the difference between `axis=0` and `axis=1` for a sum over a (rows, cols) matrix?',
      answer: 'axis=0 collapses the rows and gives one value per column, shape (cols,). axis=1 collapses the columns and gives one value per row, shape (rows,).',
    },
    {
      prompt: 'Why compute fill values and scaling statistics after the train and test split?',
      answer: 'Computing them on the full dataset lets information from the test set influence training (leakage), which makes the evaluation look better than real performance.',
    },
  ],
  exercises: [
    {
      title: 'A similarity search from scratch, and a shape quiz',
      prompt:
        'Without any ML library: (1) generate 5,000 random 64-dimensional "embeddings" and a query; (2) return the top 10 by cosine similarity using one matrix multiplication and `argsort`; (3) write the same ranking with a Python loop and time both; (4) for each of these, state the result shape or the error before running: `(8,5)+(5,)`, `(8,5)+(8,)`, `(8,5)@(5,3)`, `(8,5)@(8,3)`, `(8,1)+(1,5)`; (5) fix a pandas snippet that uses chained assignment.',
      hints: [
        'Normalise the rows to length 1 first, so a dot product is a cosine.',
        'argsort of the negated scores gives the best first.',
        'Write each shape and compare from the right before you run it.',
        '(8,1)+(1,5) stretches both dimensions of size 1.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'solution.py',
          code: `import numpy as np, time

rng = np.random.default_rng(1)
docs = rng.normal(size=(5000, 64))
docs /= np.linalg.norm(docs, axis=1, keepdims=True)
q = rng.normal(size=64); q /= np.linalg.norm(q)

t = time.perf_counter()
scores = docs @ q                                # (5000,64) @ (64,) -> (5000,)
top_vec = np.argsort(-scores)[:10]
t_vec = time.perf_counter() - t

t = time.perf_counter()
slow = [sum(d[i] * q[i] for i in range(64)) for d in docs]      # Python loops: thousands of times slower
top_loop = np.argsort([-s for s in slow])[:10]
t_loop = time.perf_counter() - t
assert list(top_vec) == list(top_loop)
print(f"vectorised {t_vec:.4f}s, loop {t_loop:.2f}s")

# shapes
# (8,5)+(5,)   -> (8,5)   ok: (5,) matches the last dimension
# (8,5)+(8,)   -> error   : last dimensions 5 and 8 differ; use w[:, None] to make (8,1)
# (8,5)@(5,3)  -> (8,3)   ok: inner 5 and 5 match and disappear
# (8,5)@(8,3)  -> error   : inner 5 and 8 differ
# (8,1)+(1,5)  -> (8,5)   ok: both size-1 dimensions stretch

# pandas: replace  df[df.age < 0]["age"] = np.nan   with   df.loc[df.age < 0, "age"] = np.nan`,
        },
      ],
      explanation:
        'One matrix-vector product replaces thousands of Python-level multiplications, which is why the vectorised version is far faster. The shape answers follow from comparing dimensions from the right and from the rule that inner matrix dimensions must match. `.loc` assigns on the real frame, while chained assignment edits a temporary copy.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A notebook or script that implements cosine-similarity search over 5,000 random embeddings in one matrix multiplication, proves it matches a loop version, and cleans a small pandas dataset without leakage.',
    minutes: 50,
    steps: [
      'Create the similarity search from the exercise. Time the vectorised and loop versions at 1,000, 5,000 and 20,000 documents and plot time against size.',
      'For ten shape expressions of your own, write the predicted shape in a comment, run each, and note any you got wrong.',
      'Load any small CSV (or generate the lesson\'s DataFrame), run `info`, `isna` and `describe`, and plot a histogram of one column. Write two sentences on what you would clean and why.',
      'Demonstrate the chained-assignment bug on a copy of your data, then fix it with `.loc` and assert that the value changed.',
      'Fill missing values with the column mean computed on all rows, then again on a training split only. Write down why the two differ and which one is safe to report.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'What is the shape of the result?',
      [
        '(3, 4)',
        '(4, 3)',
        '(3,)',
        'It raises a broadcasting error',
      ],
      0,
      'The vector of shape (4,) matches the last dimension of the matrix, so it is stretched across the 3 rows. The result keeps the matrix shape (3, 4).',
      `import numpy as np\nX = np.ones((3, 4))\nv = np.arange(4)\nprint((X + v).shape)`,
    ),
    q(
      'Spot the bug',
      'The second line raises an error. What is the cause?',
      [
        'The last dimensions 4 and 3 are neither equal nor 1, so they cannot broadcast',
        'NumPy cannot add arrays that have different numbers of dimensions',
        'The vector holds integers while the matrix holds floating point numbers',
        'The matrix is too small for the operation to be applied to it',
      ],
      0,
      'Broadcasting compares from the right: 4 against 3 fails. Reshaping the vector to (3, 1) with `w[:, None]` makes it broadcast across the columns.',
      `X = np.ones((3, 4))\nw = np.arange(3)\nX + w`,
    ),
    q(
      undefined,
      'Which expression is a valid matrix product, and what is its shape?',
      [
        '(6, 2) @ (2, 9) gives (6, 9)',
        '(6, 2) @ (6, 9) gives (2, 9)',
        '(6, 2) @ (9, 2) gives (6, 9)',
        '(6, 2) @ (2, 9) gives (2, 2)',
      ],
      0,
      'The inner dimensions must match (2 and 2) and disappear, leaving the outer dimensions (6, 9).',
    ),
    q(
      'Which is better',
      'You need the dot product of a vector with each of 100,000 rows of a matrix. What is the best approach?',
      [
        'One matrix-vector product, matrix @ vector, computed in optimised C',
        'A Python for loop that computes np.dot for each row in turn',
        'A list comprehension that multiplies elements one pair at a time',
        'A pandas apply call that runs a Python function on every row',
      ],
      0,
      'A single matrix-vector product does all dot products inside one optimised loop. The alternatives run Python-level code once per row and are far slower.',
    ),
    q(
      undefined,
      'Two embedding vectors have cosine similarity close to 1. What does that mean?',
      [
        'They point in nearly the same direction',
        'They have nearly the same length as each other',
        'They are exactly the same vector in every position',
        'They are perpendicular, so they share no information',
      ],
      0,
      'Cosine similarity compares direction only (length is divided out). A value near 1 means the angle between the vectors is small.',
    ),
    q(
      undefined,
      'Why is it wrong to fill missing values with the mean of the whole dataset before splitting into train and test?',
      [
        'The test rows influence the mean used in training, which leaks information',
        'The mean of a whole dataset is always smaller than the mean of any split',
        'Pandas cannot compute a mean over rows that are still missing a value',
        'The split would no longer be random after the missing values are filled',
      ],
      0,
      'The statistic uses test data, so the model has indirectly seen it. Compute fill values on the training split only, ideally inside a pipeline.',
    ),
  ],
};
