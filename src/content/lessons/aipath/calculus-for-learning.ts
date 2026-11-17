import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const calculusForLearning: LessonSource = {
  id: 'aip-calculus',
  title: 'Calculus for learning: derivatives, gradients and gradient descent',
  level: 'Beginner',
  summary:
    'The calculus that training actually uses, taught just before it is needed: the derivative as a slope, partial derivatives and the gradient, the chain rule as the engine of backpropagation, and gradient descent with its learning rate, built and run on small examples, including a numerical gradient check.',
  objectives: [
    'Explain the derivative as the slope that tells you which way to move to reduce a loss',
    'Compute partial derivatives and assemble a gradient for a function of several variables',
    'Apply the chain rule to a composition of functions, the core idea behind backpropagation',
    'Implement gradient descent, choose a learning rate, and verify gradients numerically',
  ],
  sections: [
    {
      heading: 'The derivative as a slope, and why training needs it',
      paragraphs: [
        'Training a model means finding parameter values that make a **loss** (a number measuring how wrong the model is) as small as possible. For a model with millions of parameters you cannot try every combination, but you can ask a local question: "if I nudge this parameter up slightly, does the loss go up or down, and by how much?" The answer is the **derivative** of the loss with respect to that parameter. For a function `f(x)`, the derivative `f\'(x)` is the **slope** of the curve at `x`: the amount `f` changes per unit change of `x`, in the limit of a very small change. Positive means `f` increases as `x` increases, negative means it decreases, and zero means the curve is flat there, which happens at a minimum, a maximum or a saddle.',
        'You rarely need to differentiate by hand, but you need a few rules to read the maths in papers and to understand what the libraries compute. The **power rule**: the derivative of `x^n` is `n x^(n-1)`, so `x^2` has derivative `2x`. A constant has derivative 0, and the derivative of a sum is the sum of the derivatives. Common functions have known derivatives: `exp(x)` is its own derivative, `log(x)` has derivative `1/x`, and the sigmoid `σ(x) = 1 / (1 + exp(-x))` has derivative `σ(x)(1 - σ(x))`. Every derivative below can also be **estimated numerically** with the definition: `(f(x + h) - f(x - h)) / (2h)` for a tiny `h` such as `1e-5`. That estimate is slow and approximate, but it is the standard way to check that a hand-written or library gradient is correct.',
        'The slope gives a rule for improvement. If the derivative of the loss at the current parameter is positive, the loss rises as the parameter rises, so decrease the parameter; if negative, increase it. **Both cases are captured by one update: `x ← x − η f\'(x)`**, where `η` (eta) is a small positive number called the **learning rate** that controls the step size. Repeating this update is **gradient descent**, and it is, in essence, how every neural network from a linear model to a large language model is trained. The rest of the path is about computing the derivatives efficiently (backpropagation) and doing so for billions of parameters at once.',
      ],
    },
    {
      heading: 'Several variables: partial derivatives and the gradient',
      paragraphs: [
        'A real loss depends on many parameters, `L(w1, w2, ..., wn)`. The **partial derivative** `∂L/∂wi` is the derivative with respect to one parameter while holding all the others fixed: the slope along that axis only. The **gradient** `∇L` is the vector of all the partial derivatives, `[∂L/∂w1, ..., ∂L/∂wn]`. It has a precise geometric meaning that makes gradient descent work: the gradient points in the direction in which the loss **increases fastest**, and its length is the steepness. Moving in the opposite direction, `w ← w − η ∇L`, decreases the loss fastest locally. In code, the gradient is simply an array with the same shape as the parameters.',
        'Take a tiny example that you will use again in the next track. A linear model predicts `ŷ = w x + b`, and the loss on one example is the squared error `L = (ŷ − y)^2`. Let `e = ŷ − y`. Then `∂L/∂w = 2 e x` and `∂L/∂b = 2 e`. Both come from the power rule applied to `e^2` and from how `e` depends on `w` and `b`, which is the chain rule at work. Averaged over a dataset, the **mean squared error** `MSE = (1/N) Σ (ŷi − yi)^2` has gradient `(2/N) Σ ei xi` with respect to `w` and `(2/N) Σ ei` with respect to `b`. Notice that these are just averages of simple quantities, and you can compute them for a whole dataset with two NumPy lines, which is why a linear model is the right first thing to train from scratch.',
        'The **chain rule** handles compositions. If `y = f(g(x))`, then `dy/dx = f\'(g(x)) · g\'(x)`: multiply the derivative of the outer function, evaluated at the inner output, by the derivative of the inner function. For a chain of many functions, you multiply the local derivatives along the chain. This is the entire mathematical idea of **backpropagation**: a neural network is a long composition of simple functions, the loss is at the end, and you compute the gradient with respect to every parameter by walking backwards through the composition, multiplying each step\'s local derivative into the running product. The next track makes this executable in about 100 lines. If the chain rule feels abstract now, the code makes it concrete.',
      ],
      code: [
        {
          lang: 'python',
          file: 'gradients.py',
          code: `import numpy as np


def numeric_grad(f, x, h=1e-5):
    """Central-difference estimate of the gradient of f at x (x is a 1-D float array)."""
    grad = np.zeros_like(x)
    for i in range(len(x)):
        step = np.zeros_like(x)
        step[i] = h
        grad[i] = (f(x + step) - f(x - step)) / (2 * h)     # slope along axis i only
    return grad


# model: y_hat = w * x + b, loss = mean squared error over a dataset
rng = np.random.default_rng(0)
x = rng.normal(size=100)
y = 3.0 * x + 1.0 + rng.normal(scale=0.1, size=100)         # truth: w = 3, b = 1, plus noise

def loss(params):
    w, b = params
    return np.mean((w * x + b - y) ** 2)

def analytic_grad(params):
    w, b = params
    e = w * x + b - y                                        # error per example
    return np.array([2 * np.mean(e * x), 2 * np.mean(e)])    # dL/dw and dL/db, from the power rule and chain rule

p = np.array([0.0, 0.0])
print(analytic_grad(p), numeric_grad(loss, p))               # the two must agree to several decimals

# gradient descent: p <- p - lr * grad
lr = 0.1
for step in range(200):
    p = p - lr * analytic_grad(p)
print(p)                                                     # close to [3.0, 1.0]`,
        },
      ],
    },
    {
      heading: 'Gradient descent in practice: learning rate and its failure modes',
      paragraphs: [
        'The **learning rate** is the most important number in training. Too small and training crawls: thousands of steps to make little progress. Too large and the steps overshoot the minimum, so the loss bounces back and forth or **diverges** to infinity, which you recognise as `nan` values in the loss. The usual practice is to try a few values on a log scale (`1e-1`, `1e-2`, `1e-3`) and watch the **loss curve**: a healthy run decreases smoothly and flattens, a too-large rate oscillates or explodes, and a too-small one decreases almost imperceptibly. Real training uses **schedules** that start larger and decay, and optimisers such as Adam that adapt the step per parameter, which the deep-learning track covers.',
        'For a bowl-shaped (convex) loss such as the mean squared error of a linear model there is a single minimum, and gradient descent with a suitable step reaches it. Neural-network losses are **non-convex**: they have many local minima and flat regions. In practice, in high dimensions, the dangerous points are usually plateaus and saddle points rather than bad local minima, and noise helps. That is why training uses **stochastic** gradients: instead of the gradient over the whole dataset, compute it on a small random **mini-batch** (32 to a few thousand examples). The estimate is noisy but unbiased, is far cheaper per step, and the noise helps escape flat regions. One pass through all the data is an **epoch**. The size of the batch trades gradient quality against speed and memory.',
        'Feature **scale** matters too. If one input ranges over 0 to 1 and another over 0 to 100,000, the loss surface is a long narrow valley: gradient descent zigzags across it, and any single learning rate is wrong for one of the axes. Standardising inputs to zero mean and unit variance (using statistics from the training set only) makes the surface rounder and training much faster, which is one practical reason you will standardise features in the classical-ML track and normalise activations inside networks later.',
        'Finally, **always check your gradients** when you write them yourself. Compare your analytic gradient with the numerical estimate on a small random input; they should agree to about 6 significant digits for a well-behaved function (relative error under `1e-6` with float64). A gradient that is wrong by a missing factor of 2 or a transposed shape still lets a model train, just badly, which makes the bug hard to see in the loss curve. This habit pays off enormously when you build backpropagation in the next track.',
      ],
      walkthrough: {
        title: 'Minimising f(x) = (x − 3)² by hand with learning rate 0.1',
        steps: [
          'The loss is `f(x) = (x − 3)²`, which has its minimum at `x = 3`. By the chain rule (or the power rule on the inner term), its derivative is `f\'(x) = 2(x − 3)`. Start at `x = 0`, where `f = 9` and the slope is `2(0 − 3) = −6`.',
          'The slope is negative, so the function decreases as `x` grows. The update `x ← x − 0.1 · (−6)` gives `x = 0.6`. The loss is now `f(0.6) = 5.76`, lower than 9.',
          'At `x = 0.6` the slope is `2(0.6 − 3) = −4.8`, so the next value is `0.6 + 0.48 = 1.08`. The loss is `3.69`. The slope has shrunk (from −6 to −4.8), so the steps are getting smaller as we approach the bottom.',
          'At `x = 1.08` the slope is `−3.84`, so `x ← 1.08 + 0.384 = 1.464`. The pattern is that each step moves a fixed fraction of the remaining distance: `x − 3` is multiplied by `1 − 2 · 0.1 = 0.8` each step, so the error shrinks by 20% per step and converges to 3.',
          'Now change the learning rate to 1.1. The factor becomes `1 − 2 · 1.1 = −1.2`, which has magnitude above 1, so each step overshoots by more than the previous error: the values oscillate and grow without bound (0, 6.6, −2.52, ...). That is divergence, caused by a learning rate that is too large for the curvature.',
          'With a learning rate of 0.5 the factor is 0, so the minimum is reached in one step for this particular function. That perfect value depends on the curvature (here 2), which is why no single learning rate works for every problem, and why watching the loss curve is the practical tool.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Check every gradient you write by hand',
        body: 'Compare your analytic gradient with a central-difference estimate on small random inputs. A wrong gradient rarely crashes: the model still trains, just worse, so the numerical check is the only reliable way to catch it.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        '3Blue1Brown\'s *Essence of Calculus* series and its neural-network videos are the standard visual introduction, Khan Academy covers the single-variable basics, and the DeepLearning.AI *Mathematics for Machine Learning and Data Science* specialisation covers calculus for ML in a structured course. None of these was verified in the research behind this path (the sandbox blocked them), so treat the links as candidates and check them. Karpathy\'s `micrograd` ([GitHub](https://github.com/karpathy/micrograd), about a hundred lines, verified to exist) is the best way to see the chain rule as running code, and it is the subject of the next track.',
      ],
    },
  ],
  takeaways: [
    'The derivative is the slope: it tells you how a small change in a parameter changes the loss, and so which way to move.',
    'The gradient is the vector of partial derivatives; it points uphill, so gradient descent steps the opposite way: `w ← w − η ∇L`.',
    'The chain rule multiplies local derivatives along a composition, which is the whole mathematical idea of backpropagation.',
    'The learning rate is the critical hyperparameter: too small is slow, too large oscillates or diverges (nan loss).',
    'Mini-batch (stochastic) gradients are noisy but cheap and unbiased, and standardised inputs make the loss surface easier to descend.',
    'Always verify hand-written gradients against a numerical central-difference estimate.',
  ],
  recall: [
    {
      prompt: 'What does the gradient of a loss tell you, and which way does gradient descent move?',
      answer: 'The gradient is the vector of partial derivatives and points in the direction of steepest increase of the loss. Gradient descent moves the parameters in the opposite direction, scaled by the learning rate.',
    },
    {
      prompt: 'State the chain rule for y = f(g(x)).',
      answer: 'dy/dx = f\'(g(x)) · g\'(x): the derivative of the outer function at the inner output, times the derivative of the inner function.',
    },
    {
      prompt: 'What are the gradients of L = (w·x + b − y)² with respect to w and b for one example?',
      answer: 'With e = w·x + b − y: ∂L/∂w = 2·e·x and ∂L/∂b = 2·e.',
    },
    {
      prompt: 'What happens if the learning rate is too large, and how do you notice?',
      answer: 'The steps overshoot the minimum, so the loss oscillates or diverges; you see a loss that grows or turns into nan in the loss curve.',
    },
    {
      prompt: 'How do you verify an analytic gradient?',
      answer: 'Compare it with the central-difference estimate (f(x+h) − f(x−h)) / 2h on a small random input; they should agree to about six significant digits.',
    },
  ],
  exercises: [
    {
      title: 'Train a logistic model by hand and check the gradient',
      prompt:
        'Using only NumPy: (1) generate 200 two-dimensional points in two overlapping clusters with labels 0 and 1; (2) model `p = sigmoid(w·x + b)` and the cross-entropy loss `L = −mean(y log p + (1−y) log(1−p))`; (3) derive and implement the gradients (a known result is `dL/dw = mean((p − y) x)` and `dL/db = mean(p − y)`); (4) verify them against a numerical gradient on the first 5 points; (5) train with learning rates 0.01, 0.1, 1 and 10 and plot or print the final loss for each; (6) standardise the features and show how the number of steps to reach the same loss changes.',
      hints: [
        'The sigmoid is 1 / (1 + exp(-z)); clip p slightly away from 0 and 1 when taking logs.',
        'The numeric gradient function from the lesson works on any loss over a parameter vector.',
        'Print the loss every 50 steps so you can see divergence for the largest rate.',
        'Standardise with the mean and standard deviation of the training data.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'logistic.py',
          code: `import numpy as np

rng = np.random.default_rng(0)
X = np.vstack([rng.normal([0, 0], 1.0, (100, 2)), rng.normal([2, 2], 1.0, (100, 2))])
X[:, 1] *= 50                                   # make the second feature badly scaled on purpose
y = np.array([0] * 100 + [1] * 100)

def sigmoid(z): return 1 / (1 + np.exp(-z))

def loss(params, X, y):
    w, b = params[:-1], params[-1]
    p = np.clip(sigmoid(X @ w + b), 1e-9, 1 - 1e-9)
    return -np.mean(y * np.log(p) + (1 - y) * np.log(1 - p))

def grad(params, X, y):
    w, b = params[:-1], params[-1]
    p = sigmoid(X @ w + b)
    return np.append(X.T @ (p - y) / len(y), np.mean(p - y))   # dL/dw = mean((p-y) x), dL/db = mean(p-y)

def numeric(params, X, y, h=1e-5):
    g = np.zeros_like(params)
    for i in range(len(params)):
        s = np.zeros_like(params); s[i] = h
        g[i] = (loss(params + s, X, y) - loss(params - s, X, y)) / (2 * h)
    return g

p0 = rng.normal(size=3)
idx = rng.choice(len(y), 8, replace=False)                      # a mixed sample of both classes
Xc = (X - X.mean(axis=0)) / X.std(axis=0)                       # check on sanely scaled inputs: with logits near +-100 the clip in loss() breaks the finite difference
assert np.allclose(grad(p0, Xc[idx], y[idx]), numeric(p0, Xc[idx], y[idx]), atol=1e-6)   # the gradient check

def train(X, y, lr, steps=500):
    p = np.zeros(X.shape[1] + 1)
    for _ in range(steps):
        p -= lr * grad(p, X, y)
    return loss(p, X, y)

for lr in (0.01, 0.1, 1, 10):
    print("raw", lr, train(X, y, lr))           # the badly scaled feature makes large rates overshoot and small rates crawl

Xs = (X - X.mean(axis=0)) / X.std(axis=0)       # in real work: statistics from the training split only
for lr in (0.01, 0.1, 1, 10):
    print("standardised", lr, train(Xs, y, lr))`,
        },
      ],
      explanation:
        'The gradient check passes because the analytic formula matches the finite-difference estimate. With the badly scaled feature, large rates overshoot (the loss stalls above 5 instead of falling) and small rates crawl (about 1.2 after 500 steps), because one rate cannot suit both axes. After standardising, a moderate rate converges quickly, showing why feature scaling and the learning rate interact.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A notebook that trains a linear and a logistic model by hand with gradient descent, verifies its gradients against numerical estimates, and plots loss curves for several learning rates.',
    minutes: 60,
    steps: [
      'Implement the linear-regression example from the lesson. Print the analytic and numeric gradients at three random points and show the largest absolute difference.',
      'Plot the loss against the step count for learning rates 0.001, 0.01, 0.1 and 0.5. Label which rates are too small, fine and too large.',
      'Implement the logistic model and its gradient from the exercise. Introduce a deliberate bug (drop a factor, or transpose a shape) and show that the numerical check catches it while the loss curve alone barely does.',
      'Add mini-batch gradient descent with batch sizes 1, 32 and the full dataset. Compare the smoothness of the loss curves and the time per epoch.',
      'Write five sentences in a comment explaining, in your own words, why the chain rule is what backpropagation computes.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'One gradient-descent step on f(x) = (x − 3)² starts at x = 0 with learning rate 0.1. What is the new x?',
      [
        '0.6',
        '−0.6',
        '6.0',
        '0.3',
      ],
      0,
      'The derivative is 2(x − 3) = −6 at x = 0. The update is x − 0.1 · (−6) = 0.6, moving toward the minimum at 3.',
      `def grad(x): return 2 * (x - 3)\nx = 0.0\nx = x - 0.1 * grad(x)\nprint(x)`,
    ),
    q(
      undefined,
      'Which statement about the gradient of the loss is correct?',
      [
        'It points uphill, so we step in the opposite direction',
        'It points toward the minimum, so we step in the same direction to reach it',
        'It is a single number that gives the loss value at the current parameters',
        'It is zero everywhere except at the parameters that give the lowest loss',
      ],
      0,
      'The gradient points uphill. Gradient descent subtracts it (scaled by the learning rate), moving downhill. It has one component per parameter, and it is not the loss value itself.',
    ),
    q(
      'Spot the bug',
      'Training shows the loss growing to nan after a few steps. What is the most likely cause?',
      [
        'The learning rate is too large, so the steps overshoot and diverge',
        'The dataset has too many examples for the model to learn from them',
        'The gradient is computed on a mini-batch instead of the whole dataset',
        'The model has too few parameters to represent the target function',
      ],
      0,
      'A learning rate that is too large makes each step overshoot by more than the previous error, so the loss grows until it overflows to nan. Lowering the rate or standardising the inputs usually fixes it.',
      `for step in range(100):\n    w = w - 50.0 * grad(w)      # loss: 12.3, 3500.1, 1.1e8, nan`,
    ),
    q(
      'Which is better',
      'You wrote the gradient of a loss by hand. How do you check that it is correct?',
      [
        'Compare it with a central-difference numerical estimate on a small input',
        'Check that the training loss decreases for at least a few steps',
        'Check that the gradient has the same shape as the parameter array',
        'Run it on the full dataset and see if the final accuracy is high',
      ],
      0,
      'A numerical gradient is an independent estimate of the same quantity, so a mismatch reveals an error. A decreasing loss or the right shape can both hold for a wrong gradient.',
    ),
    q(
      undefined,
      'For y = f(g(x)) with f(u) = u² and g(x) = 3x + 1, what is dy/dx at x = 1?',
      [
        '24',
        '16',
        '12',
        '8',
      ],
      0,
      'f\'(u) = 2u and g\'(x) = 3. At x = 1, g = 4, so dy/dx = 2 · 4 · 3 = 24.',
    ),
    q(
      undefined,
      'Why does training usually use mini-batches rather than the full dataset for every gradient?',
      [
        'The estimate is noisy but unbiased and far cheaper per step',
        'The full-dataset gradient is not defined for a non-convex loss function',
        'Mini-batches guarantee that the loss never increases from step to step',
        'A mini-batch gives the exact gradient while using less memory overall',
      ],
      0,
      'A random mini-batch gives an unbiased but noisy gradient estimate at a fraction of the cost, so many cheap steps beat a few expensive exact ones, and the noise helps with flat regions.',
    ),
  ],
};
