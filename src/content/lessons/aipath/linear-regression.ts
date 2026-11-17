import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const linearRegression: LessonSource = {
  id: 'aip-linear-regression',
  title: 'Linear regression and gradient descent from scratch',
  level: 'Beginner',
  summary:
    'The simplest model that contains the whole training story: a line fitted by least squares, derived two ways (the normal equation and gradient descent), implemented in NumPy, compared with scikit-learn, extended to many features and polynomial curves, and used to meet underfitting and overfitting for the first time.',
  objectives: [
    'State the least-squares objective and derive the normal equation and the gradient',
    'Implement linear regression with gradient descent and with the closed-form solution, and show they agree',
    'Extend the model to many features with a design matrix and to curves with polynomial features',
    'Recognise underfitting and overfitting from training and validation error',
  ],
  sections: [
    {
      heading: 'A model, a loss and a way to improve',
      paragraphs: [
        'Machine learning problems share one structure, and linear regression shows it in its plainest form. There is a **model** that makes predictions from inputs using adjustable **parameters**, a **loss** that scores how wrong the predictions are on known examples, and an **optimiser** that adjusts the parameters to reduce the loss. For linear regression the model is `ŷ = w·x + b`: a weighted sum of the input features plus a constant. With one feature this is a straight line with slope `w` and intercept `b`. The loss is the **mean squared error**, `MSE = (1/N) Σ (ŷi − yi)²`, the average of the squared gaps between prediction and truth. Squaring makes every error positive, punishes large errors more than small ones, and gives a smooth bowl-shaped surface with a single minimum, which is why it is easy to optimise.',
        'Fitting the model means choosing `w` and `b` to minimise the loss on the **training data**. Because the MSE of a linear model is a convex quadratic, there are two routes to the same answer. **Gradient descent**, from the calculus lesson, starts anywhere and repeatedly steps against the gradient: with `e = ŷ − y`, the gradient is `∂L/∂w = (2/N) Σ ei xi` and `∂L/∂b = (2/N) Σ ei`. The **normal equation** solves for the minimum directly by setting the gradient to zero. Writing the data as a matrix `X` of shape `(N, d)` with a column of ones appended to carry the intercept, the optimal parameter vector is `w = (XᵀX)⁻¹ Xᵀ y`. This is exact and takes no learning rate, but inverting `XᵀX` costs roughly `d³` operations and is numerically fragile when features are highly correlated, so libraries solve the least-squares problem with a stable factorisation (QR or SVD) instead of an explicit inverse.',
        'Why teach both? The closed form works only for this special case, while gradient descent works for every model whose loss you can differentiate, including a neural network with billions of parameters. Seeing them agree on a problem where you can check the answer is the best argument that the optimiser works. The **residuals** `y − ŷ` are also worth a look after fitting: if they show a pattern (a curve, growing spread), the model is missing structure, and a plot of residuals against predictions is the quickest diagnostic you have.',
      ],
      code: [
        {
          lang: 'python',
          file: 'linreg.py',
          code: `import numpy as np
from sklearn.linear_model import LinearRegression

rng = np.random.default_rng(0)
N = 200
X_raw = rng.uniform(-3, 3, size=(N, 1))
y = 2.0 * X_raw[:, 0] + 1.0 + rng.normal(scale=0.5, size=N)     # truth: w = 2, b = 1, plus noise

# design matrix: append a column of ones so the intercept is just another weight
X = np.hstack([X_raw, np.ones((N, 1))])                          # shape (N, 2)

# 1. closed form: solve the least-squares problem (lstsq is stabler than inverting X.T @ X)
w_closed, *_ = np.linalg.lstsq(X, y, rcond=None)

# 2. gradient descent on MSE
w = np.zeros(2)
lr = 0.05
for step in range(500):
    e = X @ w - y                                                # (N,) errors
    grad = 2 * X.T @ e / N                                       # (2,) gradient of the MSE
    w -= lr * grad

# 3. the library, as a check
sk = LinearRegression().fit(X_raw, y)

print("closed form      :", w_closed)                            # about [2.0, 1.0]
print("gradient descent :", w)                                   # the same, up to optimisation error
print("scikit-learn     :", sk.coef_, sk.intercept_)

def r2(y_true, y_pred):
    """Coefficient of determination: 1 is perfect, 0 is no better than predicting the mean."""
    return 1 - np.sum((y_true - y_pred) ** 2) / np.sum((y_true - y_true.mean()) ** 2)
print("R^2:", r2(y, X @ w_closed))`,
        },
      ],
    },
    {
      heading: 'Many features, curves, and the first encounter with overfitting',
      paragraphs: [
        'With `d` features the model is `ŷ = w1 x1 + ... + wd xd + b`, and nothing in the machinery changes: `X` has `d` columns plus the column of ones, `w` has `d + 1` entries, and the same two lines compute predictions and gradients. The interpretation changes: each weight is the effect of its feature **holding the others fixed**, which is only meaningful if the features are on comparable scales (so **standardise** them) and not strongly correlated with each other (when two features carry nearly the same information, their individual weights become unstable and can be large with opposite signs).',
        'A "linear" model is linear in its **parameters**, not in the raw input. You can fit a curve by adding transformed columns such as `x²` and `x³` (**polynomial features**), or `log(x)`, or interaction terms `x1·x2`, and then running the same linear regression. This is the first example of **feature engineering**, and it also introduces the central tension of the field. A degree-1 polynomial cannot capture a curved relationship: the model **underfits**, with high error on both the training data and new data. A degree-15 polynomial can wiggle through every training point: the training error is tiny, but on new data the error is huge, because the model has fitted the noise. That is **overfitting**.',
        'The diagnostic is to hold some data back. Fit on a **training set**, measure the error on a **validation set** the model has never seen, and plot both errors against model complexity (the degree). Training error falls steadily as complexity rises; validation error falls, then rises again. The sweet spot is the lowest validation error. This single plot is the most important picture in classical machine learning, and the next lessons build the tools around it: honest splits, cross-validation, regularisation to rein in complexity, and metrics that suit the problem. Notice what the demonstration needs: fresh data. A model evaluated on the data it was trained on tells you almost nothing about how it will behave in use.',
      ],
      code: [
        {
          lang: 'python',
          file: 'overfit.py',
          code: `import numpy as np
from sklearn.model_selection import train_test_split
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import PolynomialFeatures, StandardScaler
from sklearn.linear_model import LinearRegression
from sklearn.metrics import mean_squared_error

rng = np.random.default_rng(1)
x = rng.uniform(-3, 3, size=(60, 1))
y = np.sin(x[:, 0]) + rng.normal(scale=0.3, size=60)             # a curved truth with noise

x_tr, x_va, y_tr, y_va = train_test_split(x, y, test_size=0.3, random_state=0)

for degree in (1, 3, 5, 10, 15):
    model = make_pipeline(PolynomialFeatures(degree), StandardScaler(), LinearRegression())
    model.fit(x_tr, y_tr)                                         # scaling statistics come from the training data only
    tr = mean_squared_error(y_tr, model.predict(x_tr))
    va = mean_squared_error(y_va, model.predict(x_va))
    print(f"degree {degree:2d}  train MSE {tr:.3f}   validation MSE {va:.3f}")
# typical pattern: train MSE keeps falling; validation MSE falls to a minimum around degree 3-5,
# then climbs for degree 10-15 as the model fits the noise (exact numbers depend on the seed)`,
        },
      ],
      walkthrough: {
        title: 'The normal equation by hand on three points',
        steps: [
          'Take three points on an exact line: `(x, y) = (0, 1), (1, 3), (2, 5)`. The truth is `y = 2x + 1`. Build the design matrix with a ones column: rows `[0, 1]`, `[1, 1]`, `[2, 1]`, so `X` is `3×2`, and `y = [1, 3, 5]ᵀ`.',
          'Compute `XᵀX`. The first diagonal entry is `0² + 1² + 2² = 5`. The off-diagonals are `0·1 + 1·1 + 2·1 = 3`. The last diagonal is `1 + 1 + 1 = 3`. So `XᵀX = [[5, 3], [3, 3]]`.',
          'Compute `Xᵀy`. The first entry is `0·1 + 1·3 + 2·5 = 13`. The second is `1 + 3 + 5 = 9`. So `Xᵀy = [13, 9]ᵀ`.',
          'Invert `XᵀX`. Its determinant is `5·3 − 3·3 = 6`, so the inverse is `(1/6) [[3, −3], [−3, 5]]`.',
          'Multiply: `w = (1/6) [[3, −3], [−3, 5]] · [13, 9]ᵀ = (1/6) [39 − 27, −39 + 45]ᵀ = (1/6) [12, 6]ᵀ = [2, 1]ᵀ`. The slope is 2 and the intercept is 1, recovered exactly, with zero loss.',
          'Gradient descent reaches the same point without an inverse: starting from `w = [0, 0]`, each step moves against the gradient `(2/N) Xᵀ(Xw − y)`, and the loss falls toward zero. With noisy data neither method reaches zero loss, but both reach the same minimum of the squared error, up to the optimiser\'s tolerance.',
        ],
      },
    },
    {
      heading: 'Where linear regression is used, and its limits',
      paragraphs: [
        'Linear regression is far from a toy. It is the first baseline for any regression problem (house prices, demand forecasting, latency prediction), because it is fast, deterministic, has no hyperparameters, and its weights are interpretable. A beginner mistake is to skip it: if a complicated model cannot beat a linear baseline by a margin that matters, the complicated model is not earning its cost. Many production systems at companies of all sizes are regularised linear models over carefully engineered features, because they are cheap to serve and easy to debug.',
        'Know its limits. It assumes the relationship is linear in the features you supplied (so it needs your feature engineering to bend), it is sensitive to **outliers** because errors are squared (one wild point can drag the line; robust losses such as Huber exist for this), it extrapolates linearly beyond the data (a price model can predict a negative price), and it gives a poor fit when the noise is not roughly uniform across inputs. Classification needs a different output: predicting a probability from a linear score requires squashing the score into the range 0 to 1, which is **logistic regression**, the subject of the next lesson, and it uses exactly the training loop you have just built, with a different loss.',
        'The habits to take from this lesson matter more than the algorithm. Always fit against a baseline. Always evaluate on data the model did not train on. Check the gradient or the closed form against a library on a small case. Standardise features before interpreting weights or running gradient descent. And plot: a scatter with the fitted line, and a residual plot, find problems that a single number hides.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Andrew Ng\'s *Machine Learning Specialization* (Coursera, paid, price unverified) teaches this material from the start, and *An Introduction to Statistical Learning with Python* (free at statlearning.com) covers it rigorously. The `homemade-machine-learning` repository ([GitHub](https://github.com/trekhleb/homemade-machine-learning), verified to exist; the author says it is not production code) has a maths page and a notebook for each algorithm, and Géron\'s `handson-ml3` repository ([GitHub](https://github.com/ageron/handson-ml3), verified) has the scikit-learn version. The statlearning and Coursera pages were not verified in the research for this path. The scikit-learn user guide on [linear models](https://scikit-learn.org/stable/modules/linear_model.html) is the reference for regularised variants.',
      ],
    },
  ],
  takeaways: [
    'Every ML problem has a model, a loss and an optimiser; linear regression with MSE is the simplest complete example.',
    'The normal equation `w = (XᵀX)⁻¹Xᵀy` and gradient descent reach the same minimum; libraries use stable factorisations instead of explicit inverses.',
    'Gradient descent generalises to any differentiable model, which is why it is the engine of deep learning.',
    'A model is linear in its parameters, so polynomial and engineered features let it fit curves.',
    'Compare training and validation error against complexity: underfitting is high error on both, overfitting is low training error and high validation error.',
    'Always start with a simple baseline, standardise features, and evaluate on unseen data.',
  ],
  recall: [
    {
      prompt: 'What are the three parts every supervised model shares?',
      answer: 'A model that maps inputs to predictions using parameters, a loss that scores the predictions against known answers, and an optimiser that adjusts the parameters to reduce the loss.',
    },
    {
      prompt: 'State the normal equation and when it is not a good choice.',
      answer: 'w = (XᵀX)⁻¹Xᵀy solves least squares exactly. It costs about d³ operations, is fragile when features are highly correlated, and only applies to this special case, so libraries use QR or SVD factorisations.',
    },
    {
      prompt: 'What are the MSE gradients for ŷ = w x + b?',
      answer: 'With e = ŷ − y: ∂MSE/∂w = (2/N) Σ eᵢ xᵢ and ∂MSE/∂b = (2/N) Σ eᵢ.',
    },
    {
      prompt: 'How do you fit a curve with linear regression?',
      answer: 'Add transformed feature columns (x², x³, log x, interactions). The model stays linear in its parameters, so the same fitting method works.',
    },
    {
      prompt: 'How do training and validation error behave under overfitting?',
      answer: 'Training error keeps falling as complexity grows, while validation error falls to a minimum and then rises, because the model starts fitting noise.',
    },
  ],
  exercises: [
    {
      title: 'Fit, diagnose and break a regression',
      prompt:
        'Generate `y = 4x₁ − 2x₂ + 3 + noise` with 300 points. (1) Fit it with the normal equation, with gradient descent, and with scikit-learn, and show the three weight vectors agree. (2) Add a third feature that is `x₁` plus tiny noise, refit with the closed form, and show how the weights behave (large, opposite-signed) and why. (3) Add one extreme outlier and show how the fitted line moves; fit again with scikit-learn\'s `HuberRegressor`. (4) Repeat the polynomial-degree experiment on `y = sin(x)` and report the degree with the lowest validation error.',
      hints: [
        'Use np.linalg.lstsq with a ones column for the closed form.',
        'Two nearly identical columns make XᵀX almost singular, so the weights are poorly determined.',
        'An outlier at a large x has high leverage on the slope.',
        'Use random_state in the split so that your result is reproducible.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'solution.py',
          code: `import numpy as np
from sklearn.linear_model import LinearRegression, HuberRegressor

rng = np.random.default_rng(0)
X = rng.normal(size=(300, 2))
y = 4 * X[:, 0] - 2 * X[:, 1] + 3 + rng.normal(scale=0.3, size=300)

def closed(X, y):
    A = np.hstack([X, np.ones((len(X), 1))])
    return np.linalg.lstsq(A, y, rcond=None)[0]

def gd(X, y, lr=0.05, steps=2000):
    A = np.hstack([X, np.ones((len(X), 1))]); w = np.zeros(A.shape[1])
    for _ in range(steps):
        w -= lr * 2 * A.T @ (A @ w - y) / len(y)
    return w

print(closed(X, y), gd(X, y), LinearRegression().fit(X, y).coef_)        # all about [4, -2, 3]

# (2) near-duplicate feature: the weights split unpredictably between the two copies
X3 = np.hstack([X, X[:, [0]] + rng.normal(scale=1e-3, size=(300, 1))])
print(closed(X3, y))             # weights for the two copies of x1 are large and of opposite sign; their SUM is still about 4

# (3) an outlier with high leverage drags the least-squares fit; Huber is robust
Xo = np.vstack([X[:, :1], [[15.0]]]); yo = np.append(4 * X[:, 0] + 3, -200.0)
print(LinearRegression().fit(Xo, yo).coef_, HuberRegressor().fit(Xo, yo).coef_)    # OLS slope is pulled far below 4; Huber stays near 4`,
        },
      ],
      explanation:
        'The three solvers agree on clean data. With a near-duplicate feature, only the sum of the two weights is well determined, so each can drift to large opposite values. A high-leverage outlier pulls the squared-error fit because squaring amplifies it, while the Huber loss limits its influence.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A notebook that fits a regression three ways and shows they agree, then demonstrates collinearity, an outlier and overfitting with training and validation curves.',
    minutes: 60,
    steps: [
      'Implement the closed-form and gradient-descent solutions on the synthetic data from the lesson, and compare them with scikit-learn. Print the largest difference in the weights.',
      'Add the near-duplicate feature and show the unstable weights. Then standardise the features and add an L2 penalty (`Ridge`) and show how the weights calm down.',
      'Add a high-leverage outlier and compare `LinearRegression` and `HuberRegressor`. Plot both fitted lines over the data.',
      'Run the polynomial-degree experiment with a fixed split and plot training and validation MSE against degree. Mark the best degree.',
      'Plot the residuals against the predictions for the degree-1 and best-degree models, and write two sentences on what each plot shows.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'For the three points (0, 1), (1, 3), (2, 5), what weight vector [slope, intercept] does least squares find?',
      [
        '[2, 1]',
        '[1, 2]',
        '[3, 0]',
        '[2, 0]',
      ],
      0,
      'The points lie exactly on y = 2x + 1, so the least-squares line fits them perfectly with slope 2 and intercept 1 and zero loss.',
      `X = np.array([[0, 1], [1, 1], [2, 1]], float)   # second column carries the intercept\ny = np.array([1, 3, 5], float)\nprint(np.linalg.lstsq(X, y, rcond=None)[0])`,
    ),
    q(
      'Spot the bug',
      'A polynomial model has near-zero training error but a large validation error. What is the diagnosis?',
      [
        'Overfitting: the model has fitted noise in the training data',
        'Underfitting: the model is too simple to capture the pattern',
        'Data leakage: the validation set was used to fit the model',
        'Regularisation: the penalty is too strong for the model to learn',
      ],
      0,
      'Low training error with high validation error is the signature of overfitting. Underfitting shows high error on both sets.',
      `train MSE: 0.01\nvalidation MSE: 4.70   # polynomial degree 15 on 40 points`,
    ),
    q(
      undefined,
      'Why does one extreme outlier affect a least-squares fit so strongly?',
      [
        'The errors are squared, so a large error dominates the total loss',
        'The outlier is counted once for each feature that the model has',
        'The optimiser stops before it has seen all of the training data',
        'The normal equation ignores every point except the extreme ones',
      ],
      0,
      'Squaring turns a large residual into a very large loss term, so the line moves toward the outlier. Robust losses such as Huber grow more slowly for large errors.',
    ),
    q(
      'Which is better',
      'You need regression weights that are stable and interpretable, but two features are nearly duplicates. What helps most?',
      [
        'Remove one of the features, or add an L2 penalty to the fit',
        'Add more polynomial features so the model has more freedom',
        'Train for more epochs so the weights have time to settle down',
        'Evaluate on the training set so the weights look more consistent',
      ],
      0,
      'Near-duplicate features make the weights individually ill-determined. Dropping one or adding a ridge penalty makes them stable, whereas more freedom or more training makes it worse or does nothing.',
    ),
    q(
      undefined,
      'What is the main advantage of gradient descent over the normal equation?',
      [
        'It works for any model with a differentiable loss, including neural networks',
        'It always reaches the exact minimum in a single iteration of the loop',
        'It never needs a learning rate or any other tuning of its settings',
        'It is guaranteed to be faster for a dataset with only a few rows',
      ],
      0,
      'The normal equation exists only for this special case. Gradient descent needs just a gradient, so it scales to models where no closed form exists.',
    ),
    q(
      undefined,
      'The model is `ŷ = w₁x + w₂x² + b`. Is it a linear regression model?',
      [
        'Yes: it is linear in the parameters, with x and x² as the two features',
        'No: it contains a squared term, so it needs a nonlinear solver',
        'No: linear regression allows only one input feature in the model',
        'Yes, but only if the weight w₂ is fixed to the value zero',
      ],
      0,
      'Linearity refers to the parameters. With the columns x and x² as features, the least-squares machinery applies unchanged.',
    ),
  ],
};
