import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const smallGpt: LessonSource = {
  id: 'aip-small-gpt',
  title: 'Build and pretrain a small GPT',
  level: 'Advanced',
  summary:
    'Assemble the parts into a complete decoder-only language model: token and position embeddings, a stack of pre-norm transformer blocks, a language-model head, the next-token cross-entropy loss with shifted targets, a training loop on character-level text, perplexity, and sampling with temperature and top-k. Includes a compact PyTorch implementation and the parameter and compute arithmetic that scales to large models.',
  objectives: [
    'Assemble embeddings, transformer blocks and an output head into a GPT and explain every shape',
    'Explain the next-token objective, why the targets are the inputs shifted by one, and the link between loss and perplexity',
    'Train a small model on text, monitor train and validation loss, and generate samples with temperature and top-k',
    'Estimate parameter counts and training compute for a given model size and token count',
  ],
  sections: [
    {
      heading: 'Architecture and objective',
      paragraphs: [
        'A **GPT-style** model is a **decoder-only transformer** trained for one task: predict the next token. The pipeline for a batch of token ids of shape `(B, T)` is: look up **token embeddings** `(B, T, d)`; add **position embeddings** `(T, d)` (broadcast over the batch); pass through `L` pre-norm transformer blocks, each `x = x + attn(ln(x))` then `x = x + mlp(ln(x))`; apply a final `LayerNorm`; and project with a linear **language-model head** to **logits** of shape `(B, T, vocab_size)`. Many models **tie weights**, using the transposed token-embedding matrix as the output projection, which saves `vocab × d` parameters and often helps. The logits at position `t` are scores for what token comes at position `t + 1`.',
        'The **training objective** is the cross-entropy between those logits and the actual next tokens. Given a chunk of text as token ids `[x₀, x₁, ..., x_T]`, the **inputs** are `x₀ ... x_{T−1}` and the **targets** are the same sequence **shifted by one**, `x₁ ... x_T`. Because of the causal mask, the logits at every position `t` depend only on tokens up to `t`, so a single forward pass supplies `T` independent training examples (predict `x₁` from `x₀`, `x₂` from `x₀ x₁`, and so on). The loss is the mean of `−log p(x_{t+1} | x_{≤t})` over all positions. This single self-supervised objective, on enough text, produces models that learn grammar, facts and patterns of reasoning, because predicting the next token well requires modelling all of them. No labels are needed beyond the text itself.',
        '**Perplexity** is `exp(loss)`, the effective number of equally likely choices the model is hesitating between at each step. A model that guessed uniformly over a 65-symbol character vocabulary has loss `ln 65 = 4.17` and perplexity 65; a decent small character-level model on English reaches a loss around 1.4 to 1.5 (perplexity about 4). It is comparable only between models that use the same tokeniser and data, because a token-level and a character-level perplexity measure different things. Always report **validation** loss on held-out text, since training loss on a small corpus keeps falling as the model memorises it.',
      ],
      code: [
        {
          lang: 'python',
          file: 'gpt.py',
          code: `import math
import torch
from torch import nn
import torch.nn.functional as F


class Block(nn.Module):
    def __init__(self, d, n_heads, dropout):
        super().__init__()
        self.ln1, self.ln2 = nn.LayerNorm(d), nn.LayerNorm(d)
        self.attn = nn.MultiheadAttention(d, n_heads, dropout=dropout, batch_first=True)
        self.mlp = nn.Sequential(nn.Linear(d, 4 * d), nn.GELU(), nn.Linear(4 * d, d), nn.Dropout(dropout))

    def forward(self, x, mask):
        h = self.ln1(x)
        a, _ = self.attn(h, h, h, attn_mask=mask, need_weights=False)   # mask: True above the diagonal = not allowed
        x = x + a
        return x + self.mlp(self.ln2(x))


class GPT(nn.Module):
    def __init__(self, vocab, block_size=128, d=128, n_layers=4, n_heads=4, dropout=0.1):
        super().__init__()
        self.block_size = block_size
        self.tok = nn.Embedding(vocab, d)                    # (vocab, d): one row per token id
        self.pos = nn.Embedding(block_size, d)               # learned positions, up to block_size
        self.blocks = nn.ModuleList(Block(d, n_heads, dropout) for _ in range(n_layers))
        self.ln_f = nn.LayerNorm(d)
        self.head = nn.Linear(d, vocab, bias=False)
        self.head.weight = self.tok.weight                   # weight tying: output projection = embedding matrix
        self.register_buffer("mask", torch.triu(torch.ones(block_size, block_size, dtype=torch.bool), diagonal=1))
        self.apply(self._init)

    @staticmethod
    def _init(m):
        if isinstance(m, (nn.Linear, nn.Embedding)):
            nn.init.normal_(m.weight, mean=0.0, std=0.02)    # small init keeps the starting loss near ln(vocab)
            if isinstance(m, nn.Linear) and m.bias is not None:
                nn.init.zeros_(m.bias)

    def forward(self, idx, targets=None):                    # idx: (B, T) long
        B, T = idx.shape
        x = self.tok(idx) + self.pos(torch.arange(T, device=idx.device))   # (B, T, d) + (T, d)
        for blk in self.blocks:
            x = blk(x, self.mask[:T, :T])
        logits = self.head(self.ln_f(x))                     # (B, T, vocab)
        loss = None
        if targets is not None:
            loss = F.cross_entropy(logits.view(B * T, -1), targets.view(B * T))   # average over every position
        return logits, loss

    @torch.no_grad()
    def generate(self, idx, max_new_tokens, temperature=1.0, top_k=None):
        for _ in range(max_new_tokens):
            ctx = idx[:, -self.block_size:]                  # crop to the context window
            logits, _ = self(ctx)
            logits = logits[:, -1, :] / max(temperature, 1e-6)          # only the last position predicts the next token
            if top_k is not None:
                kth = torch.topk(logits, top_k).values[:, [-1]]
                logits = logits.masked_fill(logits < kth, float("-inf"))   # keep only the k most likely tokens
            probs = F.softmax(logits, dim=-1)
            idx = torch.cat([idx, torch.multinomial(probs, 1)], dim=1)
        return idx


model = GPT(vocab=65)
x = torch.randint(0, 65, (4, 32))
logits, loss = model(x, x)                                   # (targets would normally be x shifted by one)
print(logits.shape, round(loss.item(), 2), "expected about", round(math.log(65), 2))
print(sum(p.numel() for p in model.parameters()) / 1e6, "M parameters (tied weights counted once)")`,
        },
      ],
    },
    {
      heading: 'Training on text',
      paragraphs: [
        'The data pipeline is simple. Read a text file (the tiny Shakespeare corpus of about 1 MB is the classic choice; any text of a few hundred KB works for a demonstration), build a **vocabulary** of the distinct characters (about 65), encode the whole text as one long tensor of ids, and split it **90/10** into train and validation. To make a batch, sample `B` random offsets, take `block_size` tokens starting at each as the inputs `x`, and the same window shifted by one as the targets `y`: `x = data[i : i + T]`, `y = data[i + 1 : i + T + 1]`. Training then follows the standard loop: forward, loss, `zero_grad`, backward, gradient clipping, `AdamW` step, with a learning rate around `1e-3` to `3e-4` for small models and a short warmup with cosine decay for longer runs. Evaluate by averaging the loss over a number of random validation batches in `eval()` mode under `no_grad()` every few hundred steps.',
        'What to expect, so you can tell whether it is working: the **initial loss** is about `ln(vocab)`, near 4.17 for 65 characters (if it is not, check initialisation and the targets). The loss falls quickly to about 2.5 (the model has learnt character frequencies and common bigrams), then more slowly toward 1.5 as it learns words, spelling and punctuation, and a model of a few million parameters trained for some minutes on a GPU, or an hour or two on a laptop CPU, produces text with plausible word shapes and line structure but no real meaning. With a 1 MB corpus the model will **overfit**: the training loss continues down while validation loss rises after a point, which is your cue for more dropout, smaller size or more data. If the loss stays flat near `ln(vocab)`, you almost certainly have a bug (the classic ones are targets not shifted, a missing causal mask that makes training too easy, or a learning rate that is far off).',
        'Generation samples one token at a time: feed the context, take the logits at the **last** position, convert to probabilities, **sample**, append, and repeat. **Temperature** divides the logits before the softmax: below 1 sharpens the distribution (more predictable, repetitive text), above 1 flattens it (more diverse, more errors), and as it tends to 0 sampling becomes greedy argmax. **Top-k** keeps only the `k` most likely tokens and **top-p** (nucleus) keeps the smallest set whose probability sums to `p`; both cut off the long tail of unlikely tokens that cause incoherence. Generation is **autoregressive** and therefore sequential, which is why each new token costs a full forward pass unless you cache the keys and values, the optimisation covered in the next lesson.',
      ],
      code: [
        {
          lang: 'python',
          file: 'train_gpt.py',
          code: `from gpt import GPT

import torch
# GPT is the class from the previous listing; "input.txt" is any text file of a few hundred KB or more

text = open("input.txt", encoding="utf-8").read()
chars = sorted(set(text))
stoi = {c: i for i, c in enumerate(chars)}
itos = {i: c for c, i in stoi.items()}
data = torch.tensor([stoi[c] for c in text], dtype=torch.long)
n = int(0.9 * len(data))
train_data, val_data = data[:n], data[n:]

block_size, batch_size = 128, 64
device = "cuda" if torch.cuda.is_available() else "cpu"

def get_batch(split):
    d = train_data if split == "train" else val_data
    ix = torch.randint(len(d) - block_size - 1, (batch_size,))
    x = torch.stack([d[i : i + block_size] for i in ix])                 # inputs
    y = torch.stack([d[i + 1 : i + block_size + 1] for i in ix])         # targets: the same window shifted by one token
    return x.to(device), y.to(device)

@torch.no_grad()
def estimate_loss(model, iters=50):
    model.eval()
    out = {}
    for split in ("train", "val"):
        out[split] = sum(model(*get_batch(split))[1].item() for _ in range(iters)) / iters
    model.train()
    return out

torch.manual_seed(0)
model = GPT(vocab=len(chars), block_size=block_size, d=192, n_layers=4, n_heads=6, dropout=0.2).to(device)
opt = torch.optim.AdamW(model.parameters(), lr=1e-3, betas=(0.9, 0.95), weight_decay=0.1)
for step in range(3000):
    xb, yb = get_batch("train")
    _, loss = model(xb, yb)
    opt.zero_grad(set_to_none=True)
    loss.backward()
    torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
    opt.step()
    if step % 300 == 0:
        print(step, estimate_loss(model))                                 # expect ~4.2 at step 0, falling towards ~1.5

start = torch.zeros((1, 1), dtype=torch.long, device=device)
sample = model.generate(start, 400, temperature=0.8, top_k=20)[0].tolist()
print("".join(itos[i] for i in sample))`,
        },
      ],
      walkthrough: {
        title: 'Tracing one training batch through the GPT, with shapes',
        steps: [
          '`get_batch` returns `x` of shape `(64, 128)` and `y` of shape `(64, 128)`. Row `r` of `y` is row `r` of `x` shifted by one character, so `y[r, t]` is the character that follows `x[r, t]`. Both are `long` tensors of token ids.',
          '**Embedding.** `tok(x)` gives `(64, 128, 192)` by indexing the embedding table; `pos(arange(128))` gives `(128, 192)`, broadcast over the batch when added. The result `(64, 128, 192)` is the **residual stream** entering block 1.',
          '**Blocks.** Each block normalises, applies causal multi-head attention (6 heads of dimension 32, with the `(128, 128)` boolean mask above the diagonal so position `t` cannot see later positions), adds the result back, then normalises and applies the MLP `192 → 768 → 192`, adding that back. The shape stays `(64, 128, 192)` throughout, which is what lets blocks stack.',
          '**Head.** After the final `LayerNorm`, the tied `head` projects each of the `64 × 128` vectors to `vocab` logits: shape `(64, 128, 65)`. The logits at `[r, t]` are the model\'s scores for the character at `t + 1`.',
          '**Loss.** `logits.view(64 * 128, 65)` and `y.view(64 * 128)` feed cross-entropy, which averages `−log p(correct character)` over all 8,192 predictions. At initialisation, with small weights, the predictions are near uniform and the loss is close to `ln 65 ≈ 4.17`. That is the first number to check.',
          '**Learning.** `backward()` computes gradients through all blocks and the tied embedding (which receives gradient from both uses), clipping bounds the norm, and AdamW updates the weights. After a few thousand steps the validation loss approaches 1.5 for this setup, and sampling at temperature 0.8 with top-k 20 produces text that looks like the training corpus in form.',
        ],
      },
    },
    {
      heading: 'Scaling arithmetic: parameters, tokens and compute',
      paragraphs: [
        'A few formulas let you reason about any transformer. The **non-embedding parameter count** is about `12 · L · d²` (from `4d²` in attention and `8d²` in the MLP per block, ignoring biases and norms). The **embedding** adds `vocab · d` (counted once if the output head is tied). For `L = 12`, `d = 768` and a vocabulary of 50,257, that is about 85 million non-embedding parameters plus 39 million embedding parameters, roughly the 124 million of GPT-2 small. The **training compute** is approximately `6 · N · D` floating-point operations for `N` parameters and `D` training tokens (about 2 for the forward pass and 4 for the backward pass per parameter per token), a rule of thumb from the scaling-laws literature that is widely used for budgeting. A 1 billion parameter model trained on 20 billion tokens costs about `6 × 10⁹ × 2 × 10¹⁰ = 1.2 × 10²⁰` FLOPs, which on one GPU sustaining about `10¹⁴` FLOPs per second (a realistic fraction of the peak of a modern accelerator) takes about `1.2 × 10⁶` seconds, or 14 days, which is why serious training uses many GPUs.',
        '**Scaling laws** are the empirical finding that loss falls smoothly and predictably as a power law in model size, data and compute. The Chinchilla paper (Hoffmann and colleagues, 2022, from memory, unverified here) argued that for a fixed compute budget, models were being trained on too few tokens: a compute-optimal model should see a number of tokens roughly proportional to its parameter count (a rule of thumb often quoted as about 20 tokens per parameter). Current practice often **overtrains** smaller models on far more tokens, because inference cost depends on model size, so a smaller model trained longer is cheaper to serve for the same quality. The next track returns to what scaling means in practice, and the nanochat repository (verified in the research for this path; its README gives about $48 and 2 hours on 8 H100 GPUs for a GPT-2-class run) shows a modern end-to-end recipe at small scale.',
        'What your small GPT teaches is the shape of the whole pipeline: **data, tokeniser, model, loss, optimiser, evaluation, sampling**. Real pretraining adds scale (billions of tokens, thousands of GPUs, mixed precision, data and model parallelism, careful data cleaning and deduplication, checkpointing and monitoring for loss spikes), but not a different idea. A pretrained model is a general next-token predictor, and the following track adapts it: supervised fine-tuning to follow instructions, preference tuning to be helpful and safe, and parameter-efficient methods that let you do this on a single GPU.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Karpathy\'s *Let\'s build GPT* lecture and the `nanochat` repository ([GitHub](https://github.com/karpathy/nanochat), MIT, verified; `nanoGPT` is marked deprecated by its own README in favour of nanochat) are the primary references, and Raschka\'s `LLMs-from-scratch` repository ([GitHub](https://github.com/rasbt/LLMs-from-scratch), verified) builds the same model in chapters 4 and 5 with code that runs on a laptop; the accompanying book is paid and the code is free. Stanford CS336 (*Language Modeling from Scratch*) has public assignments (verified to exist on GitHub). Scaling-law papers (Kaplan and colleagues 2020, Hoffmann and colleagues 2022) were not fetched, so confirm figures before quoting them.',
      ],
    },
  ],
  takeaways: [
    'A GPT is token plus position embeddings, a stack of pre-norm blocks with causal attention, a final norm, and a head projecting to vocabulary logits.',
    'Training predicts the next token: the targets are the inputs shifted by one, and each sequence yields T training examples in one pass.',
    'The initial loss should be about ln(vocab), and perplexity is exp(loss), comparable only with the same tokeniser and data.',
    'Always compare train and validation loss: small corpora overfit, and flat loss near ln(vocab) usually means a bug.',
    'Sampling uses the last position\'s logits with temperature and top-k or top-p, and costs one forward pass per token unless keys and values are cached.',
    'Rules of thumb: about 12·L·d² non-embedding parameters, and about 6·N·D FLOPs to train N parameters on D tokens.',
  ],
  recall: [
    {
      prompt: 'What are the inputs and targets for next-token training?',
      answer: 'Inputs are tokens x₀…x_{T−1} and targets are the same sequence shifted by one, x₁…x_T. The causal mask makes each position a separate prediction, giving T examples per sequence.',
    },
    {
      prompt: 'What should the loss be at initialisation, and what is perplexity?',
      answer: 'About ln(vocab_size). Perplexity is exp(loss), the effective number of equally likely choices at each step.',
    },
    {
      prompt: 'What do temperature and top-k do during sampling?',
      answer: 'Temperature divides the logits before the softmax (below 1 sharpens, above 1 flattens). Top-k restricts sampling to the k most likely tokens, cutting off the unlikely tail.',
    },
    {
      prompt: 'Estimate the non-embedding parameters of a model with L = 12 layers and d = 768.',
      answer: 'About 12·L·d² = 12 × 12 × 768² ≈ 85 million (4d² for attention and 8d² for the MLP per block).',
    },
    {
      prompt: 'Roughly how much compute does training take?',
      answer: 'About 6·N·D floating-point operations for N parameters and D tokens (2 for the forward pass and 4 for the backward pass per parameter per token).',
    },
  ],
  exercises: [
    {
      title: 'Train, diagnose and scale your GPT',
      prompt:
        'Train the GPT on any text file of at least 500 KB. (1) Verify the initial loss is near `ln(vocab)`. (2) Plot train and validation loss, find where overfitting begins, and fix it with dropout or a smaller model. (3) Remove the causal mask, observe the training loss, and then generate text; explain what you see. (4) Remove the target shift (use `y = x`) and describe the result. (5) Compare temperature 0.3, 0.8 and 1.5 with top-k 20 on the same prompt. (6) Compute the non-embedding parameter count by the formula and by summing `p.numel()`, and estimate the FLOPs of your training run with `6 N D`.',
      hints: [
        'Without the mask, each position can see its own target in later positions, so training loss collapses quickly.',
        'With y = x the model only learns to copy its input, which is trivial, so the loss falls very fast but generation is useless.',
        'Subtract the embedding parameters (vocab × d, plus positions) before comparing with 12·L·d².',
        'D is steps × batch_size × block_size tokens processed.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'diagnose.py',
          code: `from gpt import model

# parameter accounting for the small model (d=192, L=4, vocab=65, block_size=128)
d, L, vocab, T = 192, 4, 65, 128
formula = 12 * L * d ** 2                                    # about 1.77 million
emb = vocab * d + T * d                                      # token + position embeddings
total = sum(p.numel() for p in model.parameters())           # the tied head is counted once
print(formula, emb, total, total - emb)                      # total - emb is close to the formula (biases and norms add a little)

# compute for the run: steps * batch * block tokens processed
steps, B = 3000, 64
D = steps * B * T                                            # about 24.6 million tokens
N = total
print("training FLOPs ~", 6 * N * D)                         # about 1.4e14: minutes on a GPU

# symptoms of the deliberate bugs
# no causal mask : training loss drops far below ~1.5 (the model reads the answer), validation loss and generation stay poor
# y = x          : loss falls towards 0 almost immediately (copying), generation is repetitive nonsense
# temperature    : 0.3 repetitive and safe, 0.8 varied and mostly coherent, 1.5 noisy and error-prone`,
        },
      ],
      explanation:
        'The counts agree with the 12·L·d² rule once embeddings are removed, and the 6ND estimate shows this run is a tiny fraction of real pretraining. Removing the mask or the target shift lets the model cheat, which is why the validation loss and the generated text, not the training loss, show whether the model learned language.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A trained character-level GPT on a text corpus of your choice, with logged train and validation loss, saved samples at three temperatures, two deliberate bugs reproduced, and parameter and compute estimates compared with measurements.',
    minutes: 150,
    steps: [
      'Type out the model, data pipeline and training loop (you may refer to the lesson but not paste it). Check that the initial loss is close to `ln(vocab)` and that a one-batch overfit test succeeds before the full run.',
      'Train for at least 3,000 steps with logging every 300. Save the loss curves and a sample of 500 characters at temperature 0.3, 0.8 and 1.2.',
      'Reproduce the missing-mask bug and the unshifted-target bug. Record the training loss, validation loss and a sample for each, and write two sentences on why the training loss is misleading.',
      'Change the number of layers, width and dropout across at least four configurations. Plot the final validation loss against the parameter count.',
      'Estimate the training FLOPs and the memory for the weights and optimiser state (AdamW keeps two extra values per parameter) in float32, and compare with what `nvidia-smi` or `torch.cuda.max_memory_allocated` reports if you have a GPU.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A character-level model with a 65-symbol vocabulary is freshly initialised. What loss should the first batch show?',
      [
        'About 4.17, which is ln 65',
        'About 0.0, because the weights are small',
        'About 65, one unit per vocabulary symbol',
        'About 1.5, as for a well trained model',
      ],
      0,
      'Small weights give near-uniform predictions, and the cross-entropy of a uniform guess over 65 symbols is ln 65 ≈ 4.17.',
      `import math\nprint(math.log(65))`,
    ),
    q(
      undefined,
      'In next-token training, what is the target at position t?',
      [
        'The token at position t + 1 of the original sequence',
        'The token at position t of the original sequence itself',
        'The token at position t − 1 of the original sequence',
        'The average of all the tokens in the original sequence',
      ],
      0,
      'Targets are the inputs shifted by one position, so the model at position t is asked to predict what comes next.',
    ),
    q(
      'Spot the bug',
      'Training loss reaches almost zero within a few hundred steps, but generated text is nonsense. What is the likely bug?',
      [
        'The causal mask is missing, so positions see their own targets',
        'The batch size is too small, so the gradients are too noisy to be useful',
        'The learning rate is too large, so the loss oscillates around the minimum',
        'The vocabulary has too many tokens, so the softmax cannot be computed',
      ],
      0,
      'With no mask, attention at position t can read position t + 1, which is the target. The loss collapses, but nothing useful is learned for generation.',
      `scores = q @ k.transpose(-2, -1) / math.sqrt(d_head)\nweights = F.softmax(scores, dim=-1)    # future positions are visible`,
    ),
    q(
      'Which is better',
      'For sampling, you want text that stays coherent but is not repetitive. Which setting is a sensible start?',
      [
        'Temperature around 0.7 to 0.9 with top-k or top-p truncation',
        'Temperature 0 with no truncation so the model picks the most likely token',
        'Temperature 3 with no truncation so that every token has a fair chance',
        'Temperature 1 with the causal mask removed so that it sees more context',
      ],
      0,
      'Moderate temperature keeps diversity, and top-k or top-p removes the unlikely tail that causes incoherence. Greedy decoding is repetitive and very high temperature is noisy.',
    ),
    q(
      undefined,
      'Roughly how many non-embedding parameters does a transformer with 24 layers and d_model 1,024 have?',
      [
        'About 300 million',
        'About 25 million',
        'About 3 billion',
        'About 30 thousand',
      ],
      0,
      '12 · L · d² = 12 × 24 × 1,024² ≈ 302 million.',
    ),
    q(
      undefined,
      'What does perplexity of 4 mean for a language model?',
      [
        'On average it is as uncertain as choosing among four equally likely tokens',
        'It predicts the next token correctly for four of every five positions',
        'The model has four layers and each layer sees four tokens at a time',
        'The loss is four, so the model is four times worse than a perfect one',
      ],
      0,
      'Perplexity is exp(cross-entropy): the effective number of equally likely choices at each step. A value of 4 corresponds to a loss of ln 4 ≈ 1.39.',
    ),
  ],
};
