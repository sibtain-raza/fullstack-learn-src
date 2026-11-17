import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const trainingWorks: LessonSource = {
  id: 'aip-training-works',
  title: 'Making training work: initialisation, normalisation, optimisers and schedules',
  level: 'Intermediate',
  summary:
    'Why deep networks are hard to train and the small set of techniques that fixed it: softmax and cross-entropy in practice, weight initialisation, activation functions, vanishing and exploding gradients, normalisation (batch norm and layer norm), residual connections, dropout, weight decay, momentum and Adam, learning-rate schedules with warmup, gradient clipping, and a debugging recipe built on sanity checks.',
  objectives: [
    'Explain vanishing and exploding gradients and how initialisation, activations, normalisation and residuals address them',
    'Choose an optimiser (SGD with momentum, Adam, AdamW) and a learning-rate schedule with warmup',
    'Use dropout and weight decay as regularisers, and gradient clipping for stability',
    'Apply a systematic recipe: check the initial loss, overfit one batch, then scale up',
  ],
  sections: [
    {
      heading: 'Why deep networks are hard to train',
      paragraphs: [
        'Backpropagation multiplies local derivatives along the depth of a network, and a long product of numbers tends to go to zero or to infinity. If each layer scales the gradient by a factor slightly below 1, after 50 layers it is vanishingly small (**vanishing gradients**), and the early layers barely learn. If each factor is slightly above 1, the gradient explodes and the loss turns into `nan`. A network can also have a bad starting point: if the initial outputs are extreme, the first steps are dominated by large, uninformative gradients. For a long time this limited neural networks to a few layers. The techniques in this lesson, introduced over about a decade, are what make networks with hundreds of layers, including every large language model, trainable, and each addresses one part of the problem.',
        '**Initialisation** sets the starting weights so that signals neither shrink nor grow as they pass through layers. Drawing weights from a distribution with variance `1/fan_in` (**Xavier/Glorot** for tanh or linear layers) or `2/fan_in` (**He/Kaiming**, for ReLU, which zeroes half the signal) keeps the variance of activations roughly constant from layer to layer. PyTorch\'s `nn.Linear` already uses a sensible default, and the practical rules are to never start all weights at the same value (every neuron would learn the same thing), to scale random weights with the layer size, and to initialise the last layer small, so that the starting prediction is close to uniform. A useful check follows: for a classifier with `C` classes and a near-uniform start, the **initial loss should be about `ln C`** (about 2.30 for 10 classes, 3.30 for 27 characters). A first loss of 25 means the last layer started too large, and the first hundred steps are spent undoing it.',
        '**Activation functions** matter too. A sigmoid or `tanh` saturates for large inputs (its derivative approaches zero), which causes vanishing gradients in deep stacks. **ReLU** `max(0, x)` has a derivative of 1 for positive inputs and cheap computation, which made deep networks practical, at the cost of "dead" units that output zero forever. Modern transformers mostly use **GELU** or **SwiGLU**, smooth relatives of ReLU that train well at scale. Together with good initialisation, a non-saturating activation keeps gradients in a workable range through the early stages of training, and normalisation then keeps them there.',
      ],
    },
    {
      heading: 'Normalisation, residual connections and regularisers',
      paragraphs: [
        '**Normalisation layers** rescale the activations inside the network so that each layer sees inputs with a stable distribution. **Batch normalisation** (BatchNorm) standardises each feature using the mean and variance across the **batch**, then applies a learned scale and shift. It speeds up training considerably in convolutional networks, but it ties examples in a batch together, behaves differently in training (batch statistics) and evaluation (running averages, hence `model.eval()`), and works poorly for small batches and sequence models. **Layer normalisation** (LayerNorm) standardises across the **features of each example**, independently of the batch and identical in training and inference, which is why transformers use it. **RMSNorm**, a simpler variant that only rescales by the root mean square, is common in recent language models. The position of the normalisation matters too: modern transformers use **pre-norm** (normalise the input to each sub-block), which trains more stably than the original post-norm arrangement.',
        '**Residual connections** (skip connections) compute `y = x + f(x)` instead of `y = f(x)`. The identity path gives gradients a direct route to earlier layers (the derivative of `x + f(x)` is `1 + f\'(x)`, which cannot vanish through the "1"), so very deep networks train, and each block can learn a small refinement of its input instead of a whole transformation. Residual streams are the backbone of the transformer architecture you will build, and a useful way to read one is as a shared channel to which each block adds information.',
        '**Regularisation** fights overfitting. **Dropout** randomly zeroes a fraction `p` of activations during training (scaling the rest by `1/(1 − p)`), which prevents co-adaptation of units; it is off in evaluation. Small language models often use a little dropout; the largest, trained on far more data than they can memorise, use little or none. **Weight decay** shrinks weights toward zero at each step. Plain L2 regularisation and weight decay are equivalent for SGD but **not** for Adam, which is why **AdamW** (decoupled weight decay) is the standard choice. **Data augmentation** (flips, crops, noise, back-translation), **early stopping** on validation loss, and **more data** are the other levers, and more data is usually the strongest.',
      ],
      code: [
        {
          lang: 'python',
          file: 'init_and_norm.py',
          code: `import math
import torch
from torch import nn

torch.manual_seed(0)

# 1. the initial loss check: with C classes and a near-uniform start, loss should be about ln(C)
C = 10
x = torch.randn(256, 20)
y = torch.randint(0, C, (256,))
model = nn.Sequential(nn.Linear(20, 64), nn.ReLU(), nn.Linear(64, C))
print("initial loss", nn.CrossEntropyLoss()(model(x), y).item(), "expected about", math.log(C))   # about 2.3

# a last layer initialised too large makes the starting loss huge
big = nn.Linear(64, C); nn.init.normal_(big.weight, std=5.0)
bad = nn.Sequential(nn.Linear(20, 64), nn.ReLU(), big)
print("bad initial loss", nn.CrossEntropyLoss()(bad(x), y).item())                                # much larger than 2.3

# 2. activations flow through 30 layers: vanishing versus healthy scale
def final_std(init_std, depth=30):
    h = torch.randn(512, 128)
    for _ in range(depth):
        w = torch.randn(128, 128) * init_std
        h = torch.relu(h @ w)
    return h.std().item()
print("std 0.01 :", final_std(0.01))                       # collapses towards 0: signal vanishes
print("std 0.5  :", final_std(0.5))                        # explodes
print("He init  :", final_std(math.sqrt(2 / 128)))         # stays near 1: He initialisation for ReLU

# 3. a pre-norm residual block, the shape of every transformer block
class Block(nn.Module):
    def __init__(self, d):
        super().__init__()
        self.norm = nn.LayerNorm(d)
        self.mlp = nn.Sequential(nn.Linear(d, 4 * d), nn.GELU(), nn.Linear(4 * d, d))
        self.drop = nn.Dropout(0.1)
    def forward(self, x):
        return x + self.drop(self.mlp(self.norm(x)))        # residual: gradient always has the identity path`,
        },
      ],
    },
    {
      heading: 'Optimisers, learning-rate schedules and stability',
      paragraphs: [
        'Plain gradient descent uses the same step size for every parameter and ignores history. **SGD with momentum** keeps a running average of past gradients (`v ← μ v + g`, `w ← w − η v`), which smooths noise and speeds travel along consistent directions, and it remains strong for convolutional networks. **Adam** adds a second running average of squared gradients and divides each parameter\'s step by its square root, giving every parameter its own effective learning rate, which makes it robust to badly scaled problems and the default for transformers. Its two moment estimates (typically `β₁ = 0.9`, `β₂ = 0.999`, or 0.95 for large language models) are bias-corrected at the start of training. **AdamW** applies weight decay directly to the weights rather than folding it into the gradient, and it is what most training recipes use, with typical weight decay around 0.01 to 0.1.',
        'The **learning rate** remains the most important setting, and a constant value is rarely best. Training usually starts with a short **warmup** (a few hundred to a few thousand steps in which the rate rises linearly from near zero), because the network and the optimiser\'s statistics are unreliable at the start, and large early steps can destabilise the run. After warmup the rate **decays**, commonly following a **cosine** curve to about 10% of the peak, or linearly, so that the late steps are small and the model settles into a good region. Typical peak rates are around `1e-3` for small models trained from scratch with Adam, `3e-4` for medium ones, and `1e-5` to `1e-4` for fine-tuning pretrained models (small, so as not to destroy what they know); these are starting points, not rules, and the **learning-rate range test** (increase the rate exponentially over a short run and find where the loss starts to rise) finds a good value quickly.',
        '**Gradient clipping** limits the norm of the gradient (commonly to 1.0) with `torch.nn.utils.clip_grad_norm_` before `optimizer.step()`, preventing a single bad batch from throwing the weights far away; it is standard in transformer training. **Mixed precision** (`bfloat16` or `float16` for most operations, `float32` for sensitive ones such as the loss and optimiser states) roughly halves memory and speeds up training on modern GPUs, but `float16` needs **loss scaling** to avoid underflow; `bfloat16` has the range of `float32` and usually does not. Watch for `nan`s: they arise from a learning rate that is too high, `log(0)`, division by zero, or overflow, and a few cheap defences are a lower rate, gradient clipping, and the numerically stable fused functions (`log_softmax`, `BCEWithLogitsLoss`, `cross_entropy` on logits).',
        '**Batch size** interacts with all of this. Larger batches give less noisy gradients and better hardware use but need a proportionally larger learning rate (a rough rule is to scale it with the square root, or linearly with warmup, but test it), and very large batches can generalise slightly worse. When memory is limited, **gradient accumulation** (running several small batches and stepping once) simulates a large batch.',
      ],
      code: [
        {
          lang: 'python',
          file: 'schedule.py',
          code: `import math
import torch
from torch import nn


def lr_at(step, max_lr=3e-4, warmup=200, total=5000, min_ratio=0.1):
    """Linear warmup, then cosine decay to min_ratio * max_lr."""
    if step < warmup:
        return max_lr * (step + 1) / warmup
    progress = (step - warmup) / max(1, total - warmup)
    cosine = 0.5 * (1 + math.cos(math.pi * progress))              # goes from 1 to 0
    return max_lr * (min_ratio + (1 - min_ratio) * cosine)

print([round(lr_at(s) * 1e4, 3) for s in (0, 100, 199, 200, 2500, 4999)])   # rises to 3.0 then decays towards 0.3 (units of 1e-4)


model = nn.Linear(10, 1)
opt = torch.optim.AdamW(model.parameters(), lr=3e-4, betas=(0.9, 0.95), weight_decay=0.1)

for step in range(5000):
    for group in opt.param_groups:
        group["lr"] = lr_at(step)                                  # set the schedule by hand: three lines, no magic
    x = torch.randn(32, 10)
    loss = ((model(x).squeeze() - x.sum(dim=1)) ** 2).mean()
    opt.zero_grad()
    loss.backward()
    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)        # clip BEFORE the step; also returns the pre-clip norm to log
    opt.step()`,
        },
      ],
      walkthrough: {
        title: 'Debugging a network that will not train: the recipe, step by step',
        steps: [
          '**Check the initial loss.** A 10-class classifier should start near `ln 10 ≈ 2.30`. You measure 4.1, so the last layer or the label handling is wrong. You shrink the last layer\'s initial weights, and the loss now starts at 2.31. This check costs one forward pass and catches many bugs.',
          '**Overfit one tiny batch.** Take 8 examples, turn off dropout and weight decay, and train for 200 steps. The loss reaches 0.003. If it had stayed at 0.8, the training step (missing `zero_grad`, wrong loss inputs) or the model would have a bug. This test separates "the code is wrong" from "the model is hard to train".',
          '**Train on the full data with a learning-rate sweep.** Run short trials at `1e-4`, `1e-3` and `1e-2`. At `1e-2` the loss spikes and becomes `nan`; at `1e-4` it falls slowly; `1e-3` falls smoothly. You choose `1e-3` for the peak and add 100 steps of warmup and cosine decay.',
          '**Watch both curves.** Training loss keeps falling but validation loss turns upward at epoch 12: overfitting. You add dropout 0.1, increase weight decay to 0.05 and enable early stopping on validation loss, and the validation curve flattens near its minimum instead of rising.',
          '**Add stability aids.** Gradient clipping at 1.0 removes occasional loss spikes caused by rare large batches. You log the gradient norm each step, and it is stable around 0.5 to 2, so clipping is only occasionally active.',
          '**Change one thing at a time.** The final step is discipline: every change is recorded with its effect on validation loss, so that when something regresses you know which change to revert. Most real training failures are found by this order of checks, not by cleverness.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Two cheap checks catch most bugs',
        body: 'Before any real training, confirm that the initial loss is close to ln(number of classes), and that the model can overfit eight examples to near-zero loss. If either fails, fix the code before touching hyperparameters.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Karpathy\'s Zero to Hero lectures 3 to 5 (*makemore* parts 2 to 4: MLP, activations and BatchNorm, and a manual backprop exercise) work through exactly these topics in code (the course page was verified in the research for this path, the videos were not). His blog post *A Recipe for Training Neural Networks* is the source of the debugging order above, from memory and unverified. *Understanding Deep Learning* by Simon Prince and the free *Little Book of Deep Learning* by François Fleuret cover the theory (neither was verified). The PyTorch documentation for [`torch.optim`](https://pytorch.org/docs/stable/optim.html) and [learning-rate schedulers](https://pytorch.org/docs/stable/optim.html#how-to-adjust-learning-rate) lists the built-in options.',
      ],
    },
  ],
  takeaways: [
    'Deep networks multiply many local derivatives, so gradients can vanish or explode; initialisation, activations, normalisation and residuals keep them workable.',
    'Scale random weights with layer size (Xavier for tanh, He for ReLU), and check that the initial loss is about ln(number of classes).',
    'LayerNorm normalises per example and is used in transformers; BatchNorm uses batch statistics and needs eval mode at inference.',
    'Residual connections give gradients an identity path, which is what makes very deep networks, including transformers, trainable.',
    'AdamW with warmup, cosine decay and gradient clipping at 1.0 is the standard recipe; the learning rate is the most important hyperparameter.',
    'Debug in order: initial loss, overfit one batch, learning-rate sweep, watch train and validation curves, and change one thing at a time.',
  ],
  recall: [
    {
      prompt: 'What should the initial loss be for a classifier with C classes, and what does a larger value suggest?',
      answer: 'About ln C for a near-uniform start (2.30 for 10 classes). A much larger value suggests the final layer was initialised too large or the labels or loss are wired wrongly.',
    },
    {
      prompt: 'How do residual connections help deep networks train?',
      answer: 'y = x + f(x) gives the gradient an identity path (derivative 1 + f\'(x)), so it cannot vanish through depth, and each block only needs to learn a refinement.',
    },
    {
      prompt: 'Why is AdamW preferred to Adam with L2 regularisation?',
      answer: 'For Adam, L2 regularisation is not equivalent to weight decay because the per-parameter scaling distorts it. AdamW decouples weight decay from the gradient update.',
    },
    {
      prompt: 'Describe a typical learning-rate schedule for transformer training.',
      answer: 'A short linear warmup to the peak rate, then cosine (or linear) decay to a fraction of the peak, usually with gradient clipping at about 1.0.',
    },
    {
      prompt: 'How do BatchNorm and LayerNorm differ?',
      answer: 'BatchNorm normalises each feature across the batch and behaves differently in training and evaluation. LayerNorm normalises across the features of each example, independent of the batch, and behaves the same in both, which suits transformers.',
    },
  ],
  exercises: [
    {
      title: 'A diagnostic notebook',
      prompt:
        'Using the digits dataset (`load_digits`) and an MLP: (1) check the initial loss and show what a mis-scaled last layer does; (2) run the single-batch overfit test; (3) sweep learning rates `1e-4` to `1e-1` for 100 steps each and plot the loss curves, marking divergence; (4) implement warmup plus cosine decay and compare it with a constant rate at the best constant value; (5) add dropout and weight decay and plot train and validation loss to show their effect on overfitting; (6) log the gradient norm and show a step where clipping engages.',
      hints: [
        'The digits data has 10 classes, so the initial loss should be near 2.3.',
        'Use the same seed and the same initial weights for each learning-rate trial.',
        'clip_grad_norm_ returns the total norm before clipping: log it.',
        'To see overfitting use a small training subset (200 examples) so that the gap opens quickly.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'diagnostics.py',
          code: `import math, copy, torch
from torch import nn
from sklearn.datasets import load_digits
from sklearn.model_selection import train_test_split

torch.manual_seed(0)
X, y = load_digits(return_X_y=True)
X = torch.tensor(X / 16.0, dtype=torch.float32); y = torch.tensor(y)
Xtr, Xva, ytr, yva = train_test_split(X, y, test_size=0.3, random_state=0)

def make(p_drop=0.0):
    return nn.Sequential(nn.Linear(64, 128), nn.ReLU(), nn.Dropout(p_drop), nn.Linear(128, 10))

crit = nn.CrossEntropyLoss()
base = make()
print("initial loss", crit(base(Xtr), ytr).item(), "ln10 =", math.log(10))

def run(model, lr, steps=100, schedule=None, clip=None, wd=0.0, X=Xtr, y=ytr):
    opt = torch.optim.AdamW(model.parameters(), lr=lr, weight_decay=wd)
    losses, norms = [], []
    for s in range(steps):
        if schedule: [g.__setitem__("lr", schedule(s)) for g in opt.param_groups]
        model.train(); loss = crit(model(X), y)
        opt.zero_grad(); loss.backward()
        norms.append(torch.nn.utils.clip_grad_norm_(model.parameters(), clip or 1e9).item())   # logs the pre-clip norm
        opt.step(); losses.append(loss.item())
    return losses, norms

# overfit one batch
small = copy.deepcopy(base); l, _ = run(small, 1e-2, steps=300, X=Xtr[:8], y=ytr[:8]); assert l[-1] < 0.01

# learning-rate sweep (same initial weights for each trial)
for lr in (1e-4, 1e-3, 1e-2, 1e-1):
    l, _ = run(copy.deepcopy(base), lr); print(lr, round(l[0], 3), "->", round(l[-1], 3))

# overfitting on a small subset, with and without regularisation
def val_loss(m): m.eval(); return crit(m(Xva), yva).item()
for p, wd in ((0.0, 0.0), (0.3, 0.05)):
    m = make(p); run(m, 3e-3, steps=400, wd=wd, X=Xtr[:200], y=ytr[:200]); print("dropout", p, "wd", wd, "val loss", round(val_loss(m), 3))`,
        },
      ],
      explanation:
        'The initial loss check and the one-batch test catch wiring errors; the sweep shows divergence at a large rate and slow progress at a small one; regularisation narrows the gap between training and validation loss on a small subset; and logging the pre-clip norm shows when clipping engages.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A diagnostics notebook that demonstrates initial-loss checks, vanishing activations with bad initialisation, a learning-rate sweep, warmup plus cosine decay, regularisation effects and gradient clipping on one dataset.',
    minutes: 90,
    steps: [
      'Run the 30-layer activation experiment with several initial standard deviations, and plot the standard deviation of the activations at every layer for each one. Explain what He initialisation changes.',
      'Replicate the diagnostics from the exercise on `load_digits`, and save the plots: loss curves per learning rate, schedule shape, and train versus validation loss.',
      'Implement LayerNorm by hand (mean and variance over the last dimension, then scale and shift) and check that it matches `nn.LayerNorm` to 1e-6.',
      'Train the same MLP with and without a residual connection and with depth 2, 8 and 20 layers. Plot validation accuracy against depth for each variant.',
      'Write a one-page "training checklist" for yourself with the order of checks from the lesson, and use it on a model you break on purpose.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A freshly initialised 27-class character model gives an initial loss of about 25. What does that suggest, given that the expected value is ln 27 ≈ 3.3?',
      [
        'The final layer weights started too large, so predictions are confidently wrong',
        'The learning rate is too small, so the model has not yet started to learn',
        'The dataset is too small, so the model cannot estimate any probabilities',
        'The model has too many layers, so the gradients have already vanished',
      ],
      0,
      'A near-uniform start gives about ln C. A much larger loss means very confident wrong logits, typically from an oversized last layer or a labelling mistake.',
      `# C = 27 classes\nprint(math.log(27))                       # 3.296\nprint(criterion(model(x), y).item())      # 25.4`,
    ),
    q(
      undefined,
      'Why do residual connections make very deep networks trainable?',
      [
        'The identity path gives gradients a direct route, so they do not vanish with depth',
        'They reduce the number of parameters so that fewer weights have to be learned',
        'They remove the need for a loss function by copying the input to the output',
        'They make every layer linear, so the gradient is the same at every layer',
      ],
      0,
      'In y = x + f(x) the derivative is 1 + f\'(x), so the gradient always has a path of magnitude 1 back to earlier layers.',
    ),
    q(
      'Spot the bug',
      'The same model gives different validation accuracy on every run, even with fixed data and weights. What is the likely cause?',
      [
        'model.eval() was not called, so dropout is still active during evaluation',
        'The validation set is a different size from the training set for the model',
        'The learning rate was set too high for the validation pass to be stable',
        'The weights were saved with torch.save before the training had finished',
      ],
      0,
      'Dropout randomly zeroes activations in train mode. eval() switches it off so the evaluation is deterministic.',
      `model.train()\n... training ...\nlogits = model(X_val)   # no model.eval() before measuring`,
    ),
    q(
      'Which is better',
      'You are training a transformer from scratch. Which optimiser and schedule is the usual choice?',
      [
        'AdamW with linear warmup then cosine decay, and gradient clipping',
        'Plain SGD with a constant learning rate and no warmup at the start',
        'Adam with L2 regularisation and a learning rate that grows each step',
        'SGD with momentum and a learning rate that is reset every epoch',
      ],
      0,
      'AdamW with warmup and decay plus clipping is the standard recipe. Warmup avoids early instability and decay settles the model late in training.',
    ),
    q(
      undefined,
      'How does LayerNorm differ from BatchNorm?',
      [
        'It normalises across the features of each example, independent of the batch',
        'It normalises across the batch, using running averages at inference time',
        'It normalises the labels so that the loss is on a consistent scale',
        'It normalises the gradients instead of normalising the activations',
      ],
      0,
      'LayerNorm computes statistics per example over the feature dimension, so it behaves identically in training and evaluation and works with any batch size, which suits transformers.',
    ),
    q(
      undefined,
      'A model cannot reduce the loss on 8 examples to near zero, even after many steps. What should you do first?',
      [
        'Look for a bug in the loss, the model, or the training step',
        'Collect a much larger dataset so the model has more to learn from',
        'Add dropout and weight decay to make the model generalise better',
        'Increase the batch size so that the gradient estimates are smoother',
      ],
      0,
      'A model with enough capacity should memorise a tiny batch. Failure points to a bug, and regularisation or more data would only make memorisation harder.',
    ),
  ],
};
