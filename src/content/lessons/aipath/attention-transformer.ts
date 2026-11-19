import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const attentionTransformer: LessonSource = {
  id: 'aip-attention',
  title: 'Attention and the transformer: queries, keys, values and causal masks',
  level: 'Advanced',
  summary:
    'The mechanism behind every modern language model, derived from similarity: embeddings and positions, scaled dot-product attention as softmax(QKᵀ/√d)V with each tensor shape tracked, why the scaling and the causal mask exist, multi-head attention, how a transformer block combines attention, an MLP, residuals and normalisation, and a NumPy and PyTorch implementation you can run.',
  objectives: [
    'Derive scaled dot-product attention from the idea of a soft, content-based lookup and state the shape of every tensor',
    'Explain the √d scaling and the causal mask, and why positions must be added to embeddings',
    'Implement single-head and multi-head causal self-attention in NumPy and PyTorch',
    'Describe a transformer block and count where its computation and parameters live',
  ],
  sections: [
    {
      heading: 'Attention as a soft lookup',
      paragraphs: [
        'Start from the problem. To predict the next word in "The animal didn\'t cross the street because **it** was too tired", the model must work out that "it" refers to "animal", which appeared seven tokens earlier. Earlier sequence models (recurrent networks) passed information along one step at a time through a fixed-size state, so distant information was squeezed and diluted. **Attention** instead lets every position **look directly at every other position** and pull in whatever is relevant, weighted by relevance. It is a soft, differentiable version of a dictionary lookup: instead of finding the one entry whose key matches a query exactly, you compare the query to **all** keys, turn the similarities into weights that sum to 1, and return the **weighted average of the values**.',
        'Each token starts as an **embedding** vector (a row of the embedding table, of dimension `d_model`, for example 768), plus a **positional** signal, because attention by itself treats its inputs as an unordered set: without positions "dog bites man" and "man bites dog" would look identical. For each token, three learned linear projections produce a **query** `q` ("what am I looking for?"), a **key** `k` ("what do I contain?") and a **value** `v` ("what do I hand over if I am selected?"). Stacking the tokens gives matrices `Q`, `K`, `V` of shape `(T, d_k)`, where `T` is the number of tokens. The attention output is **`softmax(Q Kᵀ / √d_k) V`**. Track the shapes: `Q Kᵀ` is `(T, d_k) @ (d_k, T) = (T, T)`, a matrix of similarity **scores** between every pair of tokens; the softmax along each row turns a row of scores into weights summing to 1; multiplying by `V` of shape `(T, d_k)` gives `(T, d_k)`, a new vector for each token that is a weighted mix of all the value vectors.',
        'Two details in the formula are worth understanding. The **scaling by `√d_k`**: the dot product of two random vectors with unit-variance entries has variance `d_k`, so for a large `d_k` the scores are large in magnitude, the softmax saturates (one weight near 1, the rest near 0), and gradients through it vanish. Dividing by `√d_k` restores unit variance and keeps the softmax in its sensitive range. And the **causal mask**: a language model predicts the next token, so token `t` must not see tokens after `t`, or it could simply copy the answer. Before the softmax, the scores for future positions (the upper triangle of the `(T, T)` matrix) are set to `−∞`, which turns their weights into exactly 0. This lets the model train on all `T` positions of a sequence in parallel while each position behaves as if it were predicting from its own past only.',
      ],
      code: [
        {
          lang: 'python',
          file: 'attention_numpy.py',
          code: `import numpy as np


def softmax(x, axis=-1):
    x = x - x.max(axis=axis, keepdims=True)                # subtract the max for numerical stability
    e = np.exp(x)
    return e / e.sum(axis=axis, keepdims=True)


def causal_self_attention(x, Wq, Wk, Wv):
    """x: (T, d_model); W*: (d_model, d_k). Returns (T, d_k) and the attention weights (T, T)."""
    Q, K, V = x @ Wq, x @ Wk, x @ Wv                         # each (T, d_k)
    d_k = Q.shape[-1]
    scores = Q @ K.T / np.sqrt(d_k)                          # (T, T): similarity of every query with every key
    T = x.shape[0]
    mask = np.triu(np.ones((T, T), dtype=bool), k=1)         # True above the diagonal = the future
    scores = np.where(mask, -np.inf, scores)                 # future positions get weight exactly 0 after the softmax
    weights = softmax(scores, axis=-1)                       # each row sums to 1
    return weights @ V, weights                              # (T, T) @ (T, d_k) -> (T, d_k)


rng = np.random.default_rng(0)
T, d_model, d_k = 5, 16, 8
x = rng.normal(size=(T, d_model))
Wq, Wk, Wv = (rng.normal(size=(d_model, d_k)) / np.sqrt(d_model) for _ in range(3))
out, w = causal_self_attention(x, Wq, Wk, Wv)
print(out.shape)                                             # (5, 8)
print(np.round(w, 2))                                        # lower-triangular: row t only attends to positions <= t
assert np.allclose(w.sum(axis=1), 1.0)

# why scale: with large d_k the unscaled scores saturate the softmax
d = 512
q_, k_ = rng.normal(size=(1, d)), rng.normal(size=(8, d))
print("unscaled max weight:", softmax(q_ @ k_.T).max(), " scaled max weight:", softmax(q_ @ k_.T / np.sqrt(d)).max())`,
        },
      ],
      walkthrough: {
        title: 'Attention on three tokens, with numbers',
        steps: [
          'Let a tiny model have scores (before masking) for token 3 looking at tokens 1, 2 and 3 equal to `[2.0, 0.0, 1.0]`. Token 3 is the last, so all three positions are visible: nothing is masked in its row.',
          'Apply the softmax: `e² = 7.389`, `e⁰ = 1`, `e¹ = 2.718`, summing to 11.107. The weights are `[0.665, 0.090, 0.245]`. Token 3 pays most attention to token 1, whose key matched its query best.',
          'The output for token 3 is `0.665 × v₁ + 0.090 × v₂ + 0.245 × v₃`: a blend of the value vectors, dominated by the one it attended to. This blended vector is what flows on to the rest of the block.',
          'Now token 1, the first token, has the scores `[2.0, 0.5, 1.0]` in its raw row. The causal mask sets positions 2 and 3 to `−∞`, leaving `[2.0, −∞, −∞]`. Softmax gives `[1, 0, 0]`: the first token can only attend to itself, because it cannot see the future.',
          'Token 2\'s row is `[0.3, 1.1, −∞]`, which becomes `[0.31, 0.69, 0]` after the softmax (`e^0.3 = 1.35`, `e^1.1 = 3.00`, total 4.35). Each row is a probability distribution over the positions it is allowed to see, so the weights matrix is lower-triangular.',
          'The scaling check: if `d_k = 512` and the query and keys are random unit-variance vectors, the raw dot products have a standard deviation of about 22.6, so the softmax puts nearly all its weight on one key (a maximum weight close to 1) and its gradient is almost zero. Dividing by √512 returns the scores to a standard deviation of about 1 and a healthy spread of weights.',
        ],
      },
    },
    {
      heading: 'Multi-head attention and the transformer block',
      paragraphs: [
        'One attention pattern is limiting: a token may need to attend to its syntactic partner, to a recent token and to a distant referent at the same time. **Multi-head attention** runs `h` attention operations in parallel, each with its own `Wq`, `Wk`, `Wv` of a smaller dimension `d_head = d_model / h`, then **concatenates** the head outputs back to `d_model` and mixes them with a final linear projection `Wo`. The cost is the same as one big head, but the model can learn different relations in different heads, and interpretability research has found heads specialised for things like copying earlier tokens, matching brackets and attending to the previous token. In code, you compute `Q`, `K`, `V` once with one large matrix, reshape the last dimension to `(h, d_head)`, move the head dimension next to the batch dimension, run attention independently per head, and reshape back.',
        'A **transformer block** wraps attention with the other components from the training lesson. In the pre-norm form used by modern language models, for input `x`: `x = x + Attention(LayerNorm(x))`, then `x = x + MLP(LayerNorm(x))`. The **MLP** (feed-forward network) is applied to each token independently: a linear layer expanding from `d_model` to `4 × d_model`, a nonlinearity (GELU), and a linear layer back down. Attention is the only place where tokens exchange information; the MLP is where each token\'s representation is transformed, and it holds about two thirds of the block\'s parameters (`8 d_model²` for the MLP against `4 d_model²` for attention). The residual connections keep a clean path for gradients and form the **residual stream**, the shared vector to which each block adds its contribution. A model stacks `L` identical blocks (12 for GPT-2 small, 32 to 80 and beyond for larger models), preceded by the embedding and positional encoding and followed by a final normalisation and a linear layer that maps back to vocabulary-sized logits.',
        '**Positional information** must be added. The original transformer added fixed sinusoidal vectors; GPT-2 learned a position embedding per index (limited to a fixed maximum length); modern models mostly apply **rotary position embeddings** (RoPE), which rotate the query and key vectors by an angle that depends on position, so that attention scores depend on **relative** distance. The next lessons return to RoPE and other modern changes. The **cost** of attention is worth remembering: the `(T, T)` score matrix means compute and memory that grow with the **square** of the sequence length per layer and head, which is why long contexts are expensive and why techniques such as FlashAttention (which avoids materialising the full matrix in slow memory) matter for long sequences.',
      ],
      code: [
        {
          lang: 'python',
          file: 'attention_torch.py',
          code: `import math
import torch
from torch import nn
import torch.nn.functional as F


class CausalSelfAttention(nn.Module):
    def __init__(self, d_model: int, n_heads: int, dropout: float = 0.0):
        super().__init__()
        assert d_model % n_heads == 0
        self.h, self.d_head = n_heads, d_model // n_heads
        self.qkv = nn.Linear(d_model, 3 * d_model)           # one matmul produces Q, K and V for all heads
        self.proj = nn.Linear(d_model, d_model)              # Wo: mixes the concatenated heads
        self.dropout = dropout

    def forward(self, x):                                    # x: (B, T, d_model)
        B, T, C = x.shape
        q, k, v = self.qkv(x).split(C, dim=2)                # each (B, T, C)
        # (B, T, C) -> (B, h, T, d_head): the head dimension moves next to the batch dimension
        q, k, v = (t.view(B, T, self.h, self.d_head).transpose(1, 2) for t in (q, k, v))
        # explicit version of the formula, for understanding:
        scores = q @ k.transpose(-2, -1) / math.sqrt(self.d_head)            # (B, h, T, T)
        mask = torch.triu(torch.ones(T, T, dtype=torch.bool, device=x.device), diagonal=1)
        scores = scores.masked_fill(mask, float("-inf"))
        weights = F.softmax(scores, dim=-1)
        out = weights @ v                                                    # (B, h, T, d_head)
        # fused, memory-efficient equivalent used in practice:
        # out = F.scaled_dot_product_attention(q, k, v, is_causal=True, dropout_p=self.dropout if self.training else 0.0)
        out = out.transpose(1, 2).contiguous().view(B, T, C)                 # concatenate the heads
        return self.proj(out)


class Block(nn.Module):
    """Pre-norm transformer block: x + attn(norm(x)), then x + mlp(norm(x))."""
    def __init__(self, d_model, n_heads):
        super().__init__()
        self.ln1, self.ln2 = nn.LayerNorm(d_model), nn.LayerNorm(d_model)
        self.attn = CausalSelfAttention(d_model, n_heads)
        self.mlp = nn.Sequential(nn.Linear(d_model, 4 * d_model), nn.GELU(), nn.Linear(4 * d_model, d_model))
    def forward(self, x):
        x = x + self.attn(self.ln1(x))
        return x + self.mlp(self.ln2(x))


x = torch.randn(2, 10, 64)                                   # batch of 2 sequences, 10 tokens, d_model 64
y = Block(64, n_heads=4)(x)
print(y.shape)                                               # torch.Size([2, 10, 64]): shape in = shape out, so blocks stack

# causality check: changing a FUTURE token must not change earlier outputs
x2 = x.clone(); x2[:, 7:] += 1.0
with torch.no_grad():
    blk = Block(64, 4).eval()
    assert torch.allclose(blk(x)[:, :7], blk(x2)[:, :7], atol=1e-6)         # outputs before position 7 are unchanged`,
        },
      ],
    },
    {
      heading: 'What to hold on to',
      paragraphs: [
        'Six facts give you a working mental model of a transformer. Tokens become **vectors** and positions are added. **Attention** lets each token take a weighted mix of the **value** vectors of the tokens it may see, with weights from the similarity of its **query** to their **keys**. The **causal mask** prevents seeing the future, enabling parallel training on all positions. **Heads** run several attentions in parallel and are concatenated. A **block** is attention plus an MLP with residuals and normalisation, and the model is a **stack** of blocks with a final projection to vocabulary logits. Attention cost scales with the **square** of the sequence length, which drives the engineering of long contexts and the KV cache of the later lessons.',
        'Also keep the right level of humility about explanations. The "query, key, value" story is a useful analogy, and interpretability work shows that some heads implement recognisable algorithms, but trained transformers are not guaranteed to organise themselves according to a tidy story, and most of their behaviour is distributed. Attention weights are **not** a faithful explanation of why a model produced an answer, a point that matters when a product claims to "show what the model looked at".',
        'In the next lesson you assemble these parts, with an embedding table and the output layer, into a small GPT, train it on text, and watch it learn to produce plausible sequences.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Karpathy\'s *Let\'s build GPT: from scratch, in code, spelled out* (on the verified Zero to Hero page) builds exactly this module step by step, and Raschka\'s `LLMs-from-scratch` repository (verified) devotes chapter 3 to attention with runnable notebooks. Jay Alammar\'s *The Illustrated Transformer* and the Harvard NLP *Annotated Transformer* are the classic visual and code explainers, and 3Blue1Brown has a transformer series; none of these was fetched in the research for this path, so verify the links. The original paper is *Attention Is All You Need* (Vaswani and colleagues, 2017, arXiv 1706.03762, from memory, check it).',
      ],
    },
  ],
  takeaways: [
    'Attention is a soft, content-based lookup: queries are compared with keys, the similarities are softmaxed into weights, and the output is a weighted mix of values.',
    'The formula is softmax(QKᵀ/√d_k)V; QKᵀ is (T, T), and the output has the shape of V.',
    'Dividing by √d_k keeps the scores at unit variance so the softmax does not saturate and gradients survive.',
    'The causal mask sets future scores to −∞ so each position sees only its past, allowing parallel training of all positions.',
    'Multi-head attention runs several smaller attentions in parallel and concatenates them; a block adds an MLP, residuals and normalisation.',
    'Attention cost grows with the square of the sequence length; positions must be added because attention alone ignores order.',
  ],
  recall: [
    {
      prompt: 'Write the scaled dot-product attention formula and the shape of each tensor.',
      answer: 'softmax(Q Kᵀ / √d_k) V. Q, K, V are (T, d_k); QKᵀ is (T, T); the softmax acts along each row; the output is (T, d_k).',
    },
    {
      prompt: 'Why divide by √d_k?',
      answer: 'Dot products of d_k-dimensional vectors have variance proportional to d_k, so large d_k saturates the softmax and kills gradients. Dividing restores unit variance.',
    },
    {
      prompt: 'What does the causal mask do and why is it needed?',
      answer: 'It sets scores for future positions to −∞ so their weights are exactly 0. A next-token predictor must not see the future, and masking lets all positions be trained in parallel.',
    },
    {
      prompt: 'What does multi-head attention add?',
      answer: 'Several attention operations in parallel with separate projections of smaller dimension, concatenated and mixed by an output projection, so different heads can learn different relations at the same cost.',
    },
    {
      prompt: 'Where do a transformer block\'s parameters live?',
      answer: 'About 4·d_model² in the attention projections and 8·d_model² in the MLP (two linear layers with a 4x expansion), so the MLP holds about two thirds.',
    },
  ],
  exercises: [
    {
      title: 'Implement, verify and visualise attention',
      prompt:
        '(1) Implement the NumPy single-head causal attention yourself, and verify against `torch.nn.functional.scaled_dot_product_attention(is_causal=True)` on random inputs. (2) Write the multi-head version in PyTorch and check that output shape equals input shape. (3) Write a causality test: perturb a future token and assert earlier outputs are unchanged, then remove the mask and show that the test fails. (4) Plot the attention weight matrix (a heatmap) for a random input, with and without the mask. (5) Count the parameters of a block with `d_model = 768` and compare with `12 × d_model²`.',
      hints: [
        'Convert the NumPy inputs with torch.tensor and add batch and head dimensions of size 1 for the comparison.',
        'torch.allclose with atol around 1e-5 is a reasonable tolerance in float32.',
        'Each of the four attention projections is d×d (plus a bias), and the MLP has d×4d and 4d×d.',
        'Sum p.numel() over the block parameters, and ignore the small LayerNorm and bias terms when comparing with 12d².',
      ],
      solution: [
        {
          lang: 'python',
          file: 'verify.py',
          code: `from attention_numpy import causal_self_attention
from attention_torch import Block

import numpy as np, torch
import torch.nn.functional as F
# causal_self_attention comes from the lesson (NumPy), Block from the lesson (PyTorch)

rng = np.random.default_rng(0)
T, d_model, d_k = 6, 16, 8
x = rng.normal(size=(T, d_model))
Wq, Wk, Wv = (rng.normal(size=(d_model, d_k)) / 4 for _ in range(3))
mine, _ = causal_self_attention(x, Wq, Wk, Wv)

Q, K, V = (torch.tensor(x @ W)[None, None] for W in (Wq, Wk, Wv))        # add batch and head dimensions
ref = F.scaled_dot_product_attention(Q, K, V, is_causal=True)[0, 0].numpy()
assert np.allclose(mine, ref, atol=1e-6)                                    # NumPy implementation matches PyTorch

# parameter count of one block at d_model = 768
blk = Block(768, 12)
n = sum(p.numel() for p in blk.parameters())
print(n, 12 * 768 ** 2)                    # 7,087,872 versus 7,077,888: the small difference is biases and LayerNorm`,
        },
      ],
      explanation:
        'Matching the reference function on random inputs confirms the shapes, scaling and mask. The causality test is the key invariant for language models. The parameter count shows that the 12·d² rule of thumb (4d² attention plus 8d² MLP) is accurate to a fraction of a percent.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A tested multi-head causal self-attention module and transformer block in PyTorch, verified against the library function, with a causality test and attention heatmaps.',
    minutes: 90,
    steps: [
      'Implement NumPy single-head causal attention from the formula and verify it against PyTorch\'s `scaled_dot_product_attention` with `is_causal=True`.',
      'Implement the multi-head module with the reshape and transpose steps, writing the shape of every intermediate tensor in a comment. Check that the output shape equals the input shape.',
      'Write the causality test (change a future token, earlier outputs must not change), then temporarily remove the mask and confirm the test fails.',
      'Plot the attention weights as a heatmap with and without the causal mask, and as a function of `d_k` with and without the `√d_k` scaling (use the maximum weight per row as the statistic).',
      'Count parameters per block for several `d_model` values and fit them against `12 d_model²`. Estimate the attention-score memory for sequence lengths 1,024, 8,192 and 65,536 with 32 heads in float16, and write down what that implies.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Q has shape (10, 64) and K has shape (10, 64). What is the shape of Q @ Kᵀ?',
      [
        '(10, 10)',
        '(10, 64)',
        '(64, 64)',
        '(64, 10)',
      ],
      0,
      'Matrix multiplication of (10, 64) by (64, 10) gives (10, 10): a score for every pair of tokens.',
      `Q = torch.randn(10, 64)\nK = torch.randn(10, 64)\nprint((Q @ K.T).shape)`,
    ),
    q(
      undefined,
      'Why are future positions masked with −∞ before the softmax rather than being set to 0 after it?',
      [
        'exp(−∞) is 0, so those weights are exactly 0 and the rest still sum to 1',
        'Setting weights to 0 after the softmax would make the loss function undefined',
        'The softmax cannot be computed at all if any score in a row is a finite number',
        'Masking after the softmax would double the memory needed for the weight matrix',
      ],
      0,
      'Masking before the softmax makes the allowed weights renormalise to sum to 1. Zeroing afterwards would leave rows that no longer sum to 1.',
    ),
    q(
      'Spot the bug',
      'The language model trains to near-zero loss but produces nonsense when generating. What is the most likely bug in attention?',
      [
        'The causal mask is missing, so each position could see and copy the next token',
        'The attention uses multiple heads, so the heads cannot agree on an output',
        'The scaling by the square root of d_k was applied once instead of twice',
        'The embeddings are 64-dimensional, which is too small for any language task',
      ],
      0,
      'Without the mask, the model can read the answer in the future positions during training, so training loss is meaningless, and at generation time the answer is not available.',
      `scores = q @ k.transpose(-2, -1) / math.sqrt(d_head)\nweights = F.softmax(scores, dim=-1)   # no mask applied`,
    ),
    q(
      'Which is better',
      'Attention scores are huge for large d_k and the softmax outputs are nearly one-hot. What is the standard remedy?',
      [
        'Divide the scores by √d_k',
        'Multiply the scores by √d_k',
        'Remove the softmax and use the raw scores',
        'Increase the number of tokens in the input',
      ],
      0,
      'The dot product variance grows with d_k. Scaling by 1/√d_k restores unit variance, keeping the softmax in a range where gradients flow.',
    ),
    q(
      undefined,
      'What would happen if a transformer had no positional information at all?',
      [
        'It would treat the input as an unordered set, so word order would not matter to it',
        'It would be unable to compute attention weights because the queries would be zero',
        'It would only be able to attend to the tokens that are directly next to each token',
        'It would learn the order of words automatically from the causal mask alone',
      ],
      0,
      'Attention is permutation-equivariant on its inputs. The causal mask gives some implicit order signal, but explicit positions are needed for strong order sensitivity.',
    ),
    q(
      undefined,
      'How does attention cost scale with sequence length T, per layer and head?',
      [
        'Quadratically, because of the T × T score matrix',
        'Linearly, because each token is processed independently of the others',
        'Logarithmically, because the softmax prunes unlikely tokens early',
        'It is constant, because the weights are shared across all positions',
      ],
      0,
      'Every token is compared with every other, producing a (T, T) matrix. This quadratic cost is why long contexts are expensive.',
    ),
  ],
};
