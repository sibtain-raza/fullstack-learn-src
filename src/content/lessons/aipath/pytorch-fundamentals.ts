import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const pytorchFundamentals: LessonSource = {
  id: 'aip-pytorch',
  title: 'PyTorch fundamentals: tensors, autograd, modules and the training loop',
  level: 'Intermediate',
  summary:
    'The framework that most deep-learning code is written in, learned as the tensor version of what you just built by hand: tensors and devices, autograd, nn.Module, the standard training loop, data loading, evaluation mode, saving models, and the short list of bugs (missing zero_grad, wrong loss input, forgotten eval mode, shape and dtype errors) that cause most failures.',
  objectives: [
    'Create and manipulate tensors, move them between devices, and relate them to NumPy arrays',
    'Use autograd, and explain what requires_grad, backward, zero_grad and no_grad do',
    'Define a model with nn.Module and write the five-line training step from memory',
    'Evaluate, save and reload a model correctly, and avoid the common training-loop bugs',
  ],
  sections: [
    {
      heading: 'Tensors, devices and autograd',
      paragraphs: [
        'A PyTorch **tensor** is a multi-dimensional array like a NumPy array, with two extras: it can live on a **GPU** (or another accelerator), and it can **track operations** so that gradients can be computed. The shape rules, broadcasting and matrix-multiplication rules from the NumPy lesson carry over almost unchanged (`torch.matmul` or `@`, `.sum(dim=0)` where NumPy says `axis=0`). Tensors have a **dtype** (`float32` is the default for floats, `int64` for integers) and a **device** (`"cpu"`, `"cuda"` for NVIDIA GPUs, `"mps"` for Apple silicon). Operations need all their tensors on the same device and, for most, the same dtype, so "expected all tensors to be on the same device" and dtype mismatch errors are the first errors every learner meets. A common pattern is to choose a device once (`cuda` if available, otherwise `mps`, otherwise `cpu`) and move both the model and each batch to it.',
        'Autograd is the engine you built in the previous lesson, applied to tensors. Set `requires_grad=True` on a tensor (parameters have it by default) and PyTorch records every operation on it in a graph as the forward pass runs. Calling `loss.backward()` walks the graph backwards and **accumulates** the gradient into each parameter\'s `.grad` attribute, so you must clear them between steps. Three facts prevent most confusion. `loss.backward()` requires `loss` to be a **scalar**. A tensor that has been converted with `.detach()` or computed inside `torch.no_grad()` is **excluded** from the graph, which is what you want for evaluation (it saves memory and time). And `.item()` extracts a Python number from a single-element tensor, which you use for logging, while keeping the loss as a tensor (not a number) is what lets `backward()` work.',
        'PyTorch builds the graph **dynamically**, as the code runs, so ordinary Python control flow (loops, `if` statements) works inside a model and can differ from one example to the next. That makes debugging pleasant: you can print shapes, set breakpoints and use a normal Python debugger anywhere in the forward pass. The cost is some per-operation overhead, which is why production systems may compile models with `torch.compile` for speed; this is an optimisation to learn later, after the model works.',
      ],
      code: [
        {
          lang: 'python',
          file: 'tensors.py',
          code: `import numpy as np
import torch

# choose a device once
device = "cuda" if torch.cuda.is_available() else ("mps" if torch.backends.mps.is_available() else "cpu")

x = torch.arange(12, dtype=torch.float32).reshape(3, 4)       # shape (3, 4)
print(x.sum(dim=0).shape, x.sum(dim=1).shape)                 # torch.Size([4]) torch.Size([3]): dim is NumPy's axis
a = x.numpy()                                                 # shares memory with the tensor on CPU (a view, not a copy)
t = torch.from_numpy(np.ones((2, 2)))                         # float64 here: watch dtypes when mixing libraries

# autograd on a tiny function: L = (w*x + b - y)^2 with w=2, b=1, x=3, y=10
w = torch.tensor(2.0, requires_grad=True)
b = torch.tensor(1.0, requires_grad=True)
loss = (w * 3.0 + b - 10.0) ** 2                              # (6 + 1 - 10)^2 = 9
loss.backward()                                               # populates w.grad and b.grad
print(loss.item(), w.grad.item(), b.grad.item())              # 9.0, -18.0 (2*e*x = 2*-3*3), -6.0 (2*e)

w.grad.zero_(); b.grad.zero_()                                # gradients ACCUMULATE: clear them before the next backward pass

with torch.no_grad():                                         # no graph: use for evaluation and for manual parameter updates
    w -= 0.1 * 18.0                                           # in-place update, not tracked by autograd

x_gpu = x.to(device)                                          # move data to the device the model lives on`,
        },
      ],
    },
    {
      heading: 'nn.Module and the training loop',
      paragraphs: [
        'A model is a subclass of **`nn.Module`**. In `__init__` you create layers (`nn.Linear(in, out)` is `X @ W + b` with learnable parameters, `nn.Embedding`, `nn.LayerNorm`, `nn.Dropout`), and `forward` defines how an input flows through them. You call the model like a function (`model(x)`), never `model.forward(x)` directly, so that hooks and mode handling run. `model.parameters()` yields every learnable tensor (registered automatically when assigned as attributes of the module or created with `nn.Parameter`), which you hand to an **optimiser**: `torch.optim.SGD`, or more often `torch.optim.AdamW` with a learning rate around `1e-3` for small models. Modules nest, so a transformer is a module containing blocks that contain attention and MLP modules.',
        'The training step is the same five lines in nearly every project, and you should be able to write it from memory: (1) **forward**: `logits = model(x)`; (2) **loss**: `loss = criterion(logits, y)`; (3) **zero gradients**: `optimizer.zero_grad()`; (4) **backward**: `loss.backward()`; (5) **update**: `optimizer.step()`. Wrap it in loops over epochs and **mini-batches**. A **`Dataset`** gives one example by index and a **`DataLoader`** batches, shuffles and (optionally) loads in parallel worker processes. For classification, use `nn.CrossEntropyLoss`, which takes **raw logits** (not probabilities) of shape `(batch, classes)` and **integer class labels** of shape `(batch,)` (dtype `long`), and applies a numerically stable log-softmax internally. Applying `softmax` yourself first, or passing one-hot labels, are the two classic mistakes. For binary problems, `nn.BCEWithLogitsLoss` takes logits and float targets.',
        'Models have two modes. **`model.train()`** enables training-time behaviour (dropout is active, batch normalisation uses batch statistics), and **`model.eval()`** disables it (dropout off, normalisation uses stored running statistics). Forgetting `model.eval()` before measuring validation performance gives noisy, pessimistic numbers, and forgetting to switch back with `model.train()` silently breaks training. Evaluate inside `torch.no_grad()`. Save a model with `torch.save(model.state_dict(), path)` (the weights only, not the class), and restore it by creating the model with the same architecture and calling `model.load_state_dict(torch.load(path))`. Also save the optimiser state and the epoch if you want to resume training.',
        'Set **random seeds** (`torch.manual_seed`, plus `random` and NumPy) for reproducibility, and understand that exact bit-for-bit determinism on a GPU needs extra settings and can be slower. Log the training loss, the validation loss and a task metric each epoch, and plot them. A model whose training loss does not fall below roughly `ln(number of classes)` is not learning; one whose training loss falls while validation loss rises is overfitting; one whose loss is `nan` has a numerical problem (a learning rate that is too high, a log of zero, an exploding gradient).',
      ],
      code: [
        {
          lang: 'python',
          file: 'train_moons.py',
          code: `import torch
from torch import nn
from torch.utils.data import DataLoader, TensorDataset
from sklearn.datasets import make_moons
from sklearn.model_selection import train_test_split

torch.manual_seed(0)
device = "cuda" if torch.cuda.is_available() else "cpu"

X, y = make_moons(n_samples=2000, noise=0.25, random_state=0)
X_tr, X_va, y_tr, y_va = train_test_split(X, y, test_size=0.25, random_state=0, stratify=y)
to_t = lambda a, dtype: torch.tensor(a, dtype=dtype)
train_dl = DataLoader(TensorDataset(to_t(X_tr, torch.float32), to_t(y_tr, torch.long)), batch_size=64, shuffle=True)
X_va_t, y_va_t = to_t(X_va, torch.float32).to(device), to_t(y_va, torch.long).to(device)


class MLP(nn.Module):
    def __init__(self, d_in=2, d_hidden=32, n_classes=2):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(d_in, d_hidden), nn.ReLU(),
            nn.Linear(d_hidden, d_hidden), nn.ReLU(),
            nn.Linear(d_hidden, n_classes),                 # raw logits: no softmax here
        )
    def forward(self, x):
        return self.net(x)

model = MLP().to(device)
criterion = nn.CrossEntropyLoss()                           # expects logits (batch, classes) and long labels (batch,)
optimizer = torch.optim.AdamW(model.parameters(), lr=1e-2, weight_decay=1e-2)

for epoch in range(30):
    model.train()
    for xb, yb in train_dl:
        xb, yb = xb.to(device), yb.to(device)
        logits = model(xb)                                  # 1. forward
        loss = criterion(logits, yb)                        # 2. loss
        optimizer.zero_grad()                               # 3. clear old gradients
        loss.backward()                                     # 4. backward
        optimizer.step()                                    # 5. update

    model.eval()                                            # evaluation mode: dropout off, running stats on
    with torch.no_grad():                                   # no graph needed
        logits = model(X_va_t)
        val_loss = criterion(logits, y_va_t).item()
        val_acc = (logits.argmax(dim=1) == y_va_t).float().mean().item()
    if epoch % 5 == 0:
        print(f"epoch {epoch:2d}  train loss {loss.item():.3f}  val loss {val_loss:.3f}  val acc {val_acc:.3f}")

torch.save(model.state_dict(), "moons.pt")                  # weights only; recreate MLP() and load_state_dict to reuse`,
        },
      ],
      walkthrough: {
        title: 'One training step, with shapes, for a batch of 64 two-dimensional points',
        steps: [
          'The `DataLoader` yields `xb` of shape `(64, 2)` (float32) and `yb` of shape `(64,)` (int64). Both are moved to the same device as the model.',
          '**Forward.** `model(xb)` runs `Linear(2→32)`, ReLU, `Linear(32→32)`, ReLU, `Linear(32→2)`. The output `logits` has shape `(64, 2)`: one raw score per class for each example. The autograd graph is recorded as these operations run.',
          '**Loss.** `CrossEntropyLoss` applies a log-softmax to each row and picks the log-probability of the true class from `yb`, averaging over the batch. Early in training, with two classes and random weights, this is close to `ln 2 ≈ 0.693`; if the initial loss is wildly different, something is wrong.',
          '**Zero grads.** `optimizer.zero_grad()` sets every parameter\'s `.grad` to zero (or to `None`, in recent versions, which has the same effect). Without it, this step\'s gradients would be added to the previous step\'s.',
          '**Backward.** `loss.backward()` walks the recorded graph in reverse and fills `.grad` for all six parameter tensors (three weights, three biases). Shapes mirror the parameters, for example `(32, 2)` for the first layer\'s weight, because PyTorch stores `Linear` weights as `(out, in)`.',
          '**Update.** `optimizer.step()` applies AdamW to each parameter using its gradient. Then the next batch begins. After each epoch, `model.eval()` and `torch.no_grad()` give a clean validation measurement, and `model.train()` at the top of the next epoch switches back.',
        ],
      },
    },
    {
      heading: 'The bugs that account for most failures',
      paragraphs: [
        'Almost every beginner problem in PyTorch is one of a short list. **Missing `zero_grad`**: gradients accumulate and training becomes unstable. **Wrong loss inputs**: probabilities or one-hot labels into `CrossEntropyLoss`, or `float` labels where `long` class indices are needed (the error message is clear about dtypes). **Forgotten `eval()`**: validation numbers that jump around, or a model that behaves differently at inference. **Forgotten `no_grad()` at evaluation**: memory use grows with every batch, because each result keeps its graph alive; the related error "trying to backward through the graph a second time" usually means you kept a tensor with history across iterations (accumulate `loss.item()`, not `loss`). **Device mismatch**: model on the GPU and data on the CPU. **Shape bugs**: `(batch,)` versus `(batch, 1)` silently broadcasting in a loss and producing a wrong but plausible number, which is why you print shapes and compare them with the ones you wrote in comments. **In-place operations** on tensors needed for the backward pass (`x += 1` on an activation), which raise an error about a modified variable.',
        'A systematic debugging recipe, popularised by Karpathy\'s widely cited training advice, is to build up from the simplest case. Check the **initial loss** against the value you expect (for a classifier with `C` equally likely classes, about `ln C`). **Overfit a single small batch** to near-zero loss: if a model cannot memorise 8 examples, it has a bug (wrong loss, no gradient flow, a learning rate far too small or large), and no amount of data will fix it. Then train on the full set, check that validation loss falls, and only then scale up or add regularisation. Visualise the inputs after any preprocessing, because a bug in a data pipeline (shuffled labels, an unnormalised channel) looks exactly like a modelling failure. Make changes one at a time and keep a log.',
        'Finally, the ecosystem. **`torch.compile`** and mixed precision (`torch.autocast`) speed up training once it is correct. **PyTorch Lightning** and Hugging Face **Accelerate** reduce loop boilerplate and handle multiple GPUs; **Hugging Face `transformers`** provides pretrained models with a consistent interface, which the adaptation track uses heavily. Learn the plain loop first: when a library behaves unexpectedly, you debug it by understanding what the loop underneath is doing, which is exactly the five lines above.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The official PyTorch tutorials ([pytorch.org/tutorials](https://pytorch.org/tutorials/)) and the documentation on [autograd](https://pytorch.org/docs/stable/notes/autograd.html) are the reference, unverified in the research for this path. Appendix A of Sebastian Raschka\'s *Build a Large Language Model (From Scratch)* is an introduction to PyTorch that ships in the `LLMs-from-scratch` repository ([GitHub](https://github.com/rasbt/LLMs-from-scratch), verified; the book is paid, the code is free and runs on a laptop). fast.ai\'s *Practical Deep Learning* and the free *Dive into Deep Learning* book are alternatives, but their currency and links were not verified. Karpathy\'s Zero to Hero lectures move from `micrograd` to PyTorch in their later parts.',
      ],
    },
  ],
  takeaways: [
    'A tensor is an array with a dtype, a device and optional gradient tracking; most early errors are device, dtype or shape mismatches.',
    'Autograd records the forward pass, `backward()` fills `.grad` on parameters, gradients accumulate, and `no_grad()` turns tracking off for evaluation.',
    'A model is an nn.Module; call it like a function and hand `model.parameters()` to an optimiser such as AdamW.',
    'The training step is forward, loss, zero_grad, backward, step, repeated over mini-batches from a DataLoader.',
    'CrossEntropyLoss takes raw logits and integer (long) class labels; do not apply softmax first or pass one-hot labels.',
    'Use model.eval() and no_grad() for evaluation, check the initial loss, and overfit one small batch to find bugs.',
  ],
  recall: [
    {
      prompt: 'Write the five steps of a PyTorch training step.',
      answer: 'logits = model(x); loss = criterion(logits, y); optimizer.zero_grad(); loss.backward(); optimizer.step().',
    },
    {
      prompt: 'What inputs does nn.CrossEntropyLoss expect?',
      answer: 'Raw logits of shape (batch, classes) and integer class labels of shape (batch,) with dtype long. It applies log-softmax internally, so do not apply softmax first.',
    },
    {
      prompt: 'What do model.eval() and torch.no_grad() each do?',
      answer: 'eval() switches layers like dropout and batch norm to inference behaviour. no_grad() stops autograd recording, which saves memory and time. Use both when evaluating.',
    },
    {
      prompt: 'Why does zero_grad exist?',
      answer: 'Gradients accumulate in .grad on every backward pass. Without clearing them, each step would add to earlier steps\' gradients and the update would be wrong.',
    },
    {
      prompt: 'How do you check that a model and training loop are wired correctly?',
      answer: 'Check the initial loss (about ln C for C classes) and verify the model can overfit a single tiny batch to near zero loss before training on the full data.',
    },
  ],
  exercises: [
    {
      title: 'Break and fix a training loop',
      prompt:
        'Take the moons training script and introduce each of these bugs one at a time, observe the symptom, and fix it: (1) remove `zero_grad`; (2) apply `softmax` to the logits before `CrossEntropyLoss`; (3) skip `model.eval()` and add `nn.Dropout(0.5)` to the model; (4) accumulate `total += loss` instead of `loss.item()` over an epoch and watch memory; (5) put the model on the GPU (or simulate with a dtype mismatch) but leave the data on the CPU. Then (6) write a function `overfit_one_batch(model, xb, yb)` that trains on 8 examples for 200 steps and asserts that the loss falls below 0.01, and use it to test the model.',
      hints: [
        'Print the loss every few steps and compare the curves with and without the bug.',
        'Softmax before cross-entropy applies the softmax twice, so gradients are squashed and learning is slow.',
        'Dropout stays active unless model.eval() is called, so validation accuracy is noisy and lower.',
        'Keeping the tensor keeps its whole graph alive; .item() gives a plain number.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'overfit_one_batch.py',
          code: `import torch
from torch import nn

def overfit_one_batch(model, xb, yb, steps=200, lr=1e-2):
    """If a model cannot memorise 8 examples, the model, loss or training step has a bug."""
    model.train()
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=0.0)   # no weight decay: we WANT to memorise
    crit = nn.CrossEntropyLoss()
    for _ in range(steps):
        loss = crit(model(xb), yb)
        opt.zero_grad()
        loss.backward()
        opt.step()
    assert loss.item() < 0.01, f"cannot overfit one batch (loss {loss.item():.3f}): look for a bug"
    return loss.item()

# symptoms of the bugs
# 1. no zero_grad        -> loss oscillates or rises as gradients pile up
# 2. softmax then CE     -> trains, but slowly and to a worse loss (the softmax is applied twice)
# 3. no model.eval()     -> validation accuracy is lower and varies between runs because dropout is still on
# 4. total += loss       -> memory grows each iteration (every graph is kept alive); use loss.item()
# 5. device mismatch     -> RuntimeError: Expected all tensors to be on the same device`,
        },
      ],
      explanation:
        'Each bug has a distinctive symptom, and the one-batch overfit test catches wiring errors that would otherwise hide behind a slowly improving loss. Weight decay is turned off in that test because the goal is to prove the model can memorise.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A PyTorch project that trains a classifier with a clean loop, logs train and validation loss and accuracy, saves and reloads the model, and includes an overfit-one-batch test plus three deliberate bugs that you find and fix.',
    minutes: 75,
    steps: [
      'Reproduce the moons training script. Plot train and validation loss and accuracy against the epoch, and save the model with `state_dict`.',
      'Reload the weights in a fresh process with a new `MLP()`, evaluate on the validation set, and show that the accuracy matches what you logged.',
      'Introduce the five bugs from the exercise one by one, record the symptom of each in a table, and fix each.',
      'Write and run the `overfit_one_batch` test on your model, and on a deliberately broken version (for example with the softmax bug) to show that it can fail.',
      'Switch the dataset to `sklearn.datasets.load_digits` (flattened 8x8 images, 10 classes). Check that the initial loss is near `ln 10 ≈ 2.30`, then train to above 95% validation accuracy.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A classifier trains but reaches poor accuracy, and the logits go through softmax before the loss. What is wrong?',
      [
        'CrossEntropyLoss applies log-softmax itself, so softmax is applied twice',
        'The loss should be computed on the labels before the forward pass is run',
        'The logits should be moved to the CPU before the loss is computed on them',
        'The learning rate must be set to zero while the loss function is created',
      ],
      0,
      'CrossEntropyLoss expects raw logits. A softmax beforehand squashes the scores, weakens the gradients and trains badly.',
      `logits = torch.softmax(model(x), dim=1)\nloss = nn.CrossEntropyLoss()(logits, y)`,
    ),
    q(
      undefined,
      'What does `optimizer.zero_grad()` prevent?',
      [
        'Gradients from earlier steps being added to this step\'s gradients',
        'The parameters from being updated more than once per epoch',
        'The model from being evaluated while it is still in training mode',
        'The loss from becoming nan when the learning rate is too large',
      ],
      0,
      'Gradients accumulate in .grad on each backward pass, so they must be cleared between steps.',
    ),
    q(
      'Predict the output',
      'What does this print?',
      [
        '(9.0, -18.0, -6.0)',
        '(9.0, 18.0, 6.0)',
        '(3.0, -6.0, -2.0)',
        '(9.0, -6.0, -18.0)',
      ],
      0,
      'e = w·3 + b − 10 = −3, so L = 9. dL/dw = 2·e·x = 2·(−3)·3 = −18 and dL/db = 2·e = −6.',
      `w = torch.tensor(2.0, requires_grad=True)\nb = torch.tensor(1.0, requires_grad=True)\nloss = (w * 3.0 + b - 10.0) ** 2\nloss.backward()\nprint((loss.item(), w.grad.item(), b.grad.item()))`,
    ),
    q(
      'Which is better',
      'You evaluate on the validation set after each epoch. Which code is right?',
      [
        'model.eval() and a torch.no_grad() block around the evaluation',
        'model.train() so that the evaluation uses the same mode as training',
        'optimizer.step() after the evaluation so the metrics are included',
        'loss.backward() on the validation loss to see how it changes',
      ],
      0,
      'eval() turns off dropout and uses running statistics, and no_grad() avoids building graphs. Switch back with model.train() before the next training epoch.',
    ),
    q(
      undefined,
      'Memory use grows every iteration of the training loop. The loop contains `total_loss += loss`. What is the fix?',
      [
        'Use total_loss += loss.item() so that the graph is not kept alive',
        'Call torch.save on the loss tensor at the end of each epoch',
        'Wrap the loss in model.eval() before it is added to the total',
        'Use a larger batch size so that fewer graphs are stored in memory',
      ],
      0,
      'Adding the tensor keeps the whole computation graph of every step alive. .item() converts it to a plain Python number.',
    ),
    q(
      undefined,
      'A model cannot get its loss near zero when trained on just 8 examples. What does that most likely indicate?',
      [
        'A bug in the model, loss, learning rate or training step',
        'That the model needs far more training data to learn anything',
        'That the validation set is too small to be a reliable measure',
        'That weight decay should be increased to simplify the model more',
      ],
      0,
      'A working model with enough capacity can memorise a tiny batch. If it cannot, something is wired wrong, and more data will not fix it.',
    ),
  ],
};
