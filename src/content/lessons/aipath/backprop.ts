import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const backprop: LessonSource = {
  id: 'aip-backprop',
  title: 'Backpropagation by hand: build a tiny autograd engine',
  level: 'Intermediate',
  summary:
    'Backpropagation is the chain rule applied to a computation graph. You build a scalar autograd engine in about sixty lines, in the spirit of Karpathy\'s micrograd, use it to construct a neuron and a small multi-layer network, train it on a toy problem, and check it against numerical gradients, so that nothing about neural-network training remains a black box.',
  objectives: [
    'Represent a computation as a graph and compute gradients by walking it backwards with the chain rule',
    'Implement a scalar Value class with forward operations, local derivatives and a backward pass',
    'Explain why gradients accumulate with += and why the graph must be processed in topological order',
    'Build and train a small multi-layer perceptron with your own autograd, and verify the gradients numerically',
  ],
  sections: [
    {
      heading: 'A neural network is a big composition of simple operations',
      paragraphs: [
        'In the calculus lesson you saw that the derivative of a composition is the product of the derivatives of its parts. A neural network is exactly a very long composition: multiply inputs by weights, add a bias, apply a nonlinearity, repeat for each layer, and finish with a loss. To train it you need `∂L/∂w` for **every** weight, which could be millions or billions of numbers. Computing each one separately would be hopeless. **Backpropagation** computes all of them in one backward sweep that costs about as much as the forward computation, by exploiting the structure of the chain rule: the derivative of the loss with respect to something early in the network reuses the derivatives already computed for everything later.',
        'The picture to hold is a **computation graph**. Every intermediate number is a node, and each operation (an addition, a multiplication, a `tanh`) is an edge pattern that connects its inputs to its output. The **forward pass** computes the value at each node from the leaves (inputs and parameters) to the final loss. The **backward pass** starts at the loss with the gradient `dL/dL = 1`, and moves back through the graph: for each node it knows `dL/d(node)`, and it pushes a contribution to each input using that operation\'s **local derivative**: `dL/d(input) += dL/d(node) × d(node)/d(input)`. Each operation therefore needs only to know its own local derivative, and the chain rule does the rest.',
        'Take a tiny example with `a = 2`, `b = −3`, `c = 10`, and `e = a·b + c`, then `L = e²`. Forward: `a·b = −6`, `e = 4`, `L = 16`. Backward: `dL/de = 2e = 8`. The sum node passes gradient through unchanged to both of its inputs (its local derivatives are 1), so `dL/d(a·b) = 8` and `dL/dc = 8`. The product node has local derivatives `∂(a·b)/∂a = b` and `∂(a·b)/∂b = a`, so `dL/da = 8 × b = −24` and `dL/db = 8 × a = 16`. Four gradients, from one pass, using only local rules. Everything a deep-learning framework does, from a fully connected layer to attention, is this idea with tensors in place of scalars.',
      ],
    },
    {
      heading: 'The Value class: forward, local derivatives and the backward pass',
      paragraphs: [
        'To implement it, wrap each number in a `Value` object that remembers its data, its gradient (initially 0), the `Value` objects it was computed from (its children), and a small function that, when called, pushes the node\'s gradient to its children. Each operator (`+`, `*`, `**`, `tanh`, `exp`) builds a new `Value` and defines that function with the operation\'s local derivative. Two details are essential. First, gradients **accumulate**: if a value is used twice (as in `a * a`, or a weight used for every example in a batch), it receives a contribution from each use, so the update is `child.grad += ...`, not `=`. Overwriting is the classic bug that makes gradients wrong exactly when a value is reused. Second, the backward pass must process nodes in an order in which a node\'s gradient is **complete** before it is pushed on: reverse **topological order**, found by a depth-first traversal that appends a node after all its children.',
        'With the engine in place, a **neuron** is `tanh(Σ wᵢ xᵢ + b)` built from `Value` operations, a **layer** is several neurons sharing the same inputs, and a **multi-layer perceptron** (MLP) is a list of layers. Calling `loss.backward()` fills `grad` on every parameter, and a training step is `p.data -= lr * p.grad` followed by resetting the gradients to zero (otherwise they would accumulate across steps). That is the whole training loop of every neural network: forward, loss, zero the gradients, backward, update. PyTorch automates every one of those lines for tensors, which is why the next lesson can be short.',
        'It is worth being clear about what the engine is not. It is slow (one Python object per number) and works on scalars, whereas real frameworks operate on tensors with optimised GPU kernels, so the same graph logic runs thousands of times faster. But the **algorithm is identical**. Karpathy\'s `micrograd` repository (about 100 lines for the engine and 50 for the network library, verified to exist in the research for this path) is the reference for this idea, and building your own version once is the most effective way to make backpropagation feel ordinary.',
      ],
      code: [
        {
          lang: 'python',
          file: 'autograd.py',
          code: `import math
import random


class Value:
    """A scalar that remembers how it was computed, so gradients can flow back through it."""

    def __init__(self, data, children=(), op=""):
        self.data = float(data)
        self.grad = 0.0                       # dL/d(this value), filled in by backward()
        self._children = children
        self._backward = lambda: None         # pushes this node's grad to its children
        self.op = op

    def __add__(self, other):
        other = other if isinstance(other, Value) else Value(other)
        out = Value(self.data + other.data, (self, other), "+")
        def _backward():                      # local derivative of a+b is 1 for both inputs
            self.grad += out.grad             # += because a value may be used many times
            other.grad += out.grad
        out._backward = _backward
        return out

    def __mul__(self, other):
        other = other if isinstance(other, Value) else Value(other)
        out = Value(self.data * other.data, (self, other), "*")
        def _backward():                      # d(a*b)/da = b, d(a*b)/db = a
            self.grad += other.data * out.grad
            other.grad += self.data * out.grad
        out._backward = _backward
        return out

    def __pow__(self, k):
        out = Value(self.data ** k, (self,), f"**{k}")
        def _backward():
            self.grad += k * self.data ** (k - 1) * out.grad
        out._backward = _backward
        return out

    def tanh(self):
        t = math.tanh(self.data)
        out = Value(t, (self,), "tanh")
        def _backward():                      # d tanh(x)/dx = 1 - tanh(x)^2
            self.grad += (1 - t ** 2) * out.grad
        out._backward = _backward
        return out

    def __neg__(self): return self * -1
    def __sub__(self, other): return self + (-other if isinstance(other, Value) else Value(-other))
    def __radd__(self, other): return self + other
    def __rmul__(self, other): return self * other

    def backward(self):
        order, seen = [], set()
        def visit(v):                         # depth-first: a node is appended after all its children
            if v not in seen:
                seen.add(v)
                for c in v._children:
                    visit(c)
                order.append(v)
        visit(self)
        self.grad = 1.0                       # dL/dL = 1
        for v in reversed(order):             # reverse topological order: a node's grad is complete before it is used
            v._backward()


# the worked example from the lesson: e = a*b + c, L = e**2
a, b, c = Value(2.0), Value(-3.0), Value(10.0)
L = (a * b + c) ** 2
L.backward()
print(L.data, a.grad, b.grad, c.grad)         # 16.0 -24.0 16.0 8.0


# neurons, layers and an MLP built from Values
class Neuron:
    def __init__(self, n_in):
        self.w = [Value(random.uniform(-1, 1)) for _ in range(n_in)]
        self.b = Value(0.0)
    def __call__(self, x):
        return (sum((wi * xi for wi, xi in zip(self.w, x)), self.b)).tanh()
    def parameters(self): return self.w + [self.b]

class MLP:
    def __init__(self, sizes):                # e.g. [2, 8, 8, 1]
        self.layers = [[Neuron(sizes[i]) for _ in range(sizes[i + 1])] for i in range(len(sizes) - 1)]
    def __call__(self, x):
        for layer in self.layers:
            x = [n(x) for n in layer]
        return x[0]
    def parameters(self): return [p for layer in self.layers for n in layer for p in n.parameters()]


random.seed(0)
xs = [[0, 0], [0, 1], [1, 0], [1, 1]]
ys = [-1, 1, 1, -1]                           # XOR: not solvable by a single linear layer
net = MLP([2, 6, 1])
for step in range(200):
    loss = sum(((net(x) - y) ** 2 for x, y in zip(xs, ys)), Value(0.0))      # forward
    for p in net.parameters():
        p.grad = 0.0                          # zero the gradients, or they accumulate across steps
    loss.backward()                           # backward
    for p in net.parameters():
        p.data -= 0.1 * p.grad                # gradient descent update
print(round(loss.data, 4), [round(net(x).data, 2) for x in xs])               # loss near 0; outputs near -1, 1, 1, -1`,
        },
      ],
      walkthrough: {
        title: 'Running the backward pass on e = a·b + c, L = e²',
        steps: [
          'Build the graph with `a = 2`, `b = −3`, `c = 10`. The product node `d = a·b` holds −6, the sum node `e = d + c` holds 4, and `L = e²` holds 16. Each node stores the nodes it came from and a `_backward` closure.',
          '`L.backward()` first creates the topological order by visiting children before parents: `a`, `b`, `d`, `c`, `e`, `L` (some leaves may come in a different order, but each node comes after everything it depends on). It sets `L.grad = 1`.',
          'Processing `L` (the power node, `k = 2`): `e.grad += 2 × e.data × L.grad = 2 × 4 × 1 = 8`. So `dL/de = 8`, as computed by hand earlier.',
          'Processing `e` (the sum node): `d.grad += e.grad = 8` and `c.grad += e.grad = 8`. Addition passes the gradient straight through, so `dL/dc = 8`.',
          'Processing `d` (the product node): `a.grad += b.data × d.grad = −3 × 8 = −24` and `b.grad += a.data × d.grad = 2 × 8 = 16`. All four leaf gradients are now in place: `−24`, `16`, `8` for `a`, `b`, `c`.',
          'Now reuse a value: for `L = (a·a)`, the node `a` appears twice as an input to the product. The backward closure runs once and executes `self.grad += other.data × out.grad` and `other.grad += self.data × out.grad` on the same object, adding two contributions `a + a = 2a`, which is correct for `d(a²)/da`. With `=` instead of `+=` the second assignment would overwrite the first and give `a`, half the true value.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Zero the gradients before every backward pass',
        body: 'Gradients accumulate with +=. If you do not reset them to zero before each step, they pile up across steps and the update becomes wrong. PyTorch has the same trap, and `optimizer.zero_grad()` exists for it.',
      },
    },
    {
      heading: 'Checking gradients, and what real frameworks add',
      paragraphs: [
        'Verify the engine the way you verified hand-written gradients earlier: compare against a **numerical gradient**. For a parameter `p`, nudge it by `±h`, recompute the loss, and take `(L(p + h) − L(p − h)) / 2h`. It should agree with `p.grad` to several decimal places. This takes only a few lines and finds the missing-factor and `=`-versus-`+=` bugs that otherwise let a network train badly without any error. Do this whenever you add a new operation, in any framework: PyTorch ships `torch.autograd.gradcheck` for exactly this purpose.',
        'What real frameworks add on top of this idea is mostly engineering. **Tensors** instead of scalars, so each node is a matrix operation with a matrix-shaped local derivative (the gradient of `Y = X @ W` with respect to `W` is `Xᵀ @ dY`, and with respect to `X` is `dY @ Wᵀ`, results you can derive from the scalar rule). **Efficient kernels** on GPUs. **Memory management**: the backward pass needs the forward activations, so they are kept in memory, and **activation checkpointing** trades extra computation for lower memory. **Higher-order derivatives**, **control flow** (loops and conditionals recorded as the graph is built, which is what "dynamic graph" means in PyTorch), and **mixed precision**. None of it changes the core algorithm you just wrote.',
        'Two conceptual points to carry on. Backpropagation computes the **gradient**, not the update: optimisers such as SGD with momentum and Adam, covered in the lesson on making training work, decide how to use it. And backpropagation does not require a particular loss or architecture, only that every operation is differentiable almost everywhere (a ReLU is not differentiable at zero, and implementations simply choose a sub-gradient there). Anything you can write as a graph of differentiable operations can be trained this way, which is why research moves so quickly: a new architecture needs only a forward pass.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Karpathy\'s *Neural Networks: Zero to Hero* (the course page on GitHub lists eight lectures, starting with `micrograd`; verified in the research for this path, with the videos hosted on YouTube) is the canonical walkthrough of this lesson, and `micrograd` ([GitHub](https://github.com/karpathy/micrograd)) is the code. 3Blue1Brown\'s neural-network videos give the visual intuition. Both 3Blue1Brown and the course videos were not verified directly (the hosts were blocked), so check them. The PyTorch documentation on [autograd mechanics](https://pytorch.org/docs/stable/notes/autograd.html) shows how the real implementation works.',
      ],
    },
  ],
  takeaways: [
    'Backpropagation is the chain rule on a computation graph: one backward sweep gives the gradient of the loss for every parameter.',
    'Each operation needs only its local derivative: addition passes the gradient through, and a product multiplies by the other input.',
    'Gradients accumulate with +=, because a value can be used many times; overwriting is a classic bug.',
    'Process nodes in reverse topological order so a node\'s gradient is complete before it is pushed to its children.',
    'A training step is forward, loss, zero the gradients, backward, update; frameworks automate each line with tensors.',
    'Verify any gradient code against a numerical central-difference estimate.',
  ],
  recall: [
    {
      prompt: 'What does the backward pass compute for each node?',
      answer: 'dL/d(node), by multiplying the gradient arriving from the node\'s output by the operation\'s local derivative, and adding the result to each input\'s gradient.',
    },
    {
      prompt: 'Why must gradients be accumulated with += rather than assigned?',
      answer: 'A value used more than once (a repeated variable, a shared weight) receives a contribution from each use, and the true gradient is their sum. Assignment keeps only the last.',
    },
    {
      prompt: 'Why does backward() use a topological order?',
      answer: 'So that every node\'s gradient has received all contributions from the nodes that use it before it is pushed to its own children.',
    },
    {
      prompt: 'What are the local derivatives of a + b and a * b?',
      answer: 'For a + b both are 1. For a * b, the derivative with respect to a is b, and with respect to b is a.',
    },
    {
      prompt: 'What is the gradient of Y = X @ W with respect to W and to X, given dY?',
      answer: 'dW = Xᵀ @ dY and dX = dY @ Wᵀ.',
    },
  ],
  exercises: [
    {
      title: 'Extend the engine and check it',
      prompt:
        'Extend the `Value` class with `exp`, `log`, `relu`, division and `sigmoid`. (1) Write a numerical gradient checker and test every operation on random inputs. (2) Build a binary classifier MLP for two interleaved half-moons (`sklearn.datasets.make_moons`), train it with your engine using binary cross-entropy built from `sigmoid` and `log`, and report the training accuracy. (3) Reproduce the "forgot to zero the gradients" bug and describe how the loss curve looks. (4) Compare the gradients of your MLP with PyTorch\'s on the same weights and inputs.',
      hints: [
        'd exp(x) = exp(x); d log(x) = 1/x; d relu(x) = 1 if x > 0 else 0; sigmoid(x)(1 − sigmoid(x)).',
        'Division a / b can be written as a * b ** -1.',
        'The checker perturbs p.data by ±h, recomputes the loss, and restores it.',
        'For the PyTorch comparison, copy the weights into tensors with requires_grad=True and run the same computation.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'extend.py',
          code: `from autograd import Value

import math, random

# add to Value:
def exp(self):
    out = Value(math.exp(self.data), (self,), "exp")
    def _backward(): self.grad += out.data * out.grad
    out._backward = _backward
    return out

def log(self):
    out = Value(math.log(self.data), (self,), "log")
    def _backward(): self.grad += (1 / self.data) * out.grad
    out._backward = _backward
    return out

def relu(self):
    out = Value(max(0.0, self.data), (self,), "relu")
    def _backward(): self.grad += (1.0 if self.data > 0 else 0.0) * out.grad
    out._backward = _backward
    return out

def sigmoid(self):
    s = 1 / (1 + math.exp(-self.data))
    out = Value(s, (self,), "sigmoid")
    def _backward(): self.grad += s * (1 - s) * out.grad
    out._backward = _backward
    return out

def __truediv__(self, other): return self * (other ** -1 if isinstance(other, Value) else Value(other) ** -1)
for f in (exp, log, relu, sigmoid, __truediv__): setattr(Value, f.__name__, f)

# numerical gradient checker
def check(make_loss, params, h=1e-5, tol=1e-6):
    loss = make_loss(); [setattr(p, "grad", 0.0) for p in params]; loss.backward()
    for p in params:
        old = p.data
        p.data = old + h; plus = make_loss().data
        p.data = old - h; minus = make_loss().data
        p.data = old
        num = (plus - minus) / (2 * h)
        assert abs(num - p.grad) < tol * max(1, abs(num)), (num, p.grad)

x = Value(0.7); check(lambda: (x.exp() * x.sigmoid() + (x * 3).log() + x.relu()) / (x + 2), [x])

# the "forgot to zero grads" bug: gradients from earlier steps pile up, so steps get larger and the loss oscillates or diverges
# (remove the "p.grad = 0.0" line from the training loop in the lesson and plot the loss per step)`,
        },
      ],
      explanation:
        'Each new operation needs only its local derivative; the central-difference checker verifies all of them together, including their composition. Without zeroing, every step adds the new gradient to all earlier ones, so the effective step size grows and the loss curve becomes erratic or diverges.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A working scalar autograd engine and MLP in your own repository, verified against numerical gradients and PyTorch, trained on XOR and on make_moons.',
    minutes: 90,
    steps: [
      'Type the `Value` class from the lesson from memory as far as you can (peek only when stuck), and run the `e = a*b + c`, `L = e**2` example. The four numbers must be 16, -24, 16, 8.',
      'Add `exp`, `log`, `relu`, `sigmoid` and division, and write the numerical gradient checker. Test each operation at several random points.',
      'Train the XOR network and then the make_moons classifier with binary cross-entropy. Plot the loss and the decision boundary.',
      'Install PyTorch, build the same network with the same initial weights as tensors, and show that the gradients match yours to 6 decimal places.',
      'Deliberately break the engine (use `=` instead of `+=` in `__mul__`) and show which test or check exposes it, and how the training behaviour changes.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'For a = 2, b = −3, c = 10, e = a·b + c and L = e², what is dL/da?',
      [
        '−24',
        '8',
        '16',
        '−6',
      ],
      0,
      'dL/de = 2e = 8, and de/da = b = −3, so dL/da = 8 × (−3) = −24.',
      `a, b, c = Value(2.0), Value(-3.0), Value(10.0)\nL = (a * b + c) ** 2\nL.backward()\nprint(a.grad)`,
    ),
    q(
      'Spot the bug',
      'For L = a * a, the engine reports a.grad = a instead of 2a. What is the defect?',
      [
        'The backward closure assigns to grad instead of accumulating with +=',
        'The graph was traversed in forward order instead of reverse order',
        'The local derivative of a product should be the sum of both inputs',
        'The value a should have been created with requires_grad switched on',
      ],
      0,
      'When a value is used twice, each use contributes a gradient and they must be summed. Assigning overwrites the first contribution with the second.',
      `def _backward():\n    self.grad = other.data * out.grad\n    other.grad = self.data * out.grad`,
    ),
    q(
      undefined,
      'Why does the backward pass visit nodes in reverse topological order?',
      [
        'So that a node\'s gradient is complete before it is passed to its children',
        'So that the forward values are recomputed in the order of the loss',
        'So that every node is visited exactly twice in the whole traversal',
        'So that the learning rate can be applied to the last layer first',
      ],
      0,
      'A node may feed several later nodes. Reverse topological order guarantees that all contributions to its gradient have arrived before it passes the gradient on.',
    ),
    q(
      'Which is better',
      'Your training loss gets worse and erratic after the first few steps, and the model code looks correct. What is a likely cause to check first?',
      [
        'The gradients are not zeroed between steps, so they accumulate',
        'The model has too few layers, so the loss cannot fall further',
        'The data has been shuffled, so the examples are in a new order',
        'The loss is computed before the forward pass has been completed',
      ],
      0,
      'Accumulated gradients make every step larger and wrong. Zero the gradients before each backward pass, with optimizer.zero_grad() in PyTorch.',
    ),
    q(
      undefined,
      'For Y = X @ W, where X has shape (32, 10) and W has shape (10, 4), what is the shape of the gradient with respect to W?',
      [
        '(10, 4)',
        '(32, 4)',
        '(32, 10)',
        '(4, 10)',
      ],
      0,
      'A gradient always has the shape of the thing it is the gradient of. dW = Xᵀ @ dY, which is (10, 32) @ (32, 4) = (10, 4).',
    ),
    q(
      undefined,
      'How do you verify that a hand-written backward function is correct?',
      [
        'Compare it with a numerical gradient on small random inputs',
        'Check that the training loss decreases for the first ten steps',
        'Check that the gradient values are all positive after a backward pass',
        'Run the model on the test set and compare the accuracy with a baseline',
      ],
      0,
      'A numerical gradient is an independent estimate, so a mismatch exposes the error. A falling loss or a good test score can occur with wrong gradients.',
    ),
  ],
};
