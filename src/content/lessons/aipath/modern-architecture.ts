import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const modernArchitecture: LessonSource = {
  id: 'aip-modern-arch',
  title: 'Modern architecture details: RoPE, RMSNorm, SwiGLU, GQA, the KV cache and mixture of experts',
  level: 'Advanced',
  summary:
    'What changed between GPT-2 and the open models you will actually use: rotary position embeddings, RMSNorm and SwiGLU, grouped-query attention, how the KV cache turns generation from quadratic to linear work and what it costs in memory, mixture-of-experts with active versus total parameters, and long-context techniques, with the memory arithmetic you need for serving.',
  objectives: [
    'Explain how rotary position embeddings encode relative position in the attention score',
    'Describe RMSNorm, SwiGLU and grouped-query attention and why modern models use them',
    'Explain the KV cache, derive its size per token, and see why GQA and quantisation shrink it',
    'Explain mixture of experts, the difference between total and active parameters, and the basics of long-context methods',
  ],
  sections: [
    {
      heading: 'Position, normalisation and activation, updated',
      paragraphs: [
        'The architecture of recent open models (the Llama, Qwen, Mistral and Gemma families, among others) is recognisably the transformer you built, with a handful of replaced parts that each fix a specific weakness. **Rotary position embeddings (RoPE)** replace learned absolute positions. Instead of adding a position vector to the embedding, RoPE **rotates** each query and key vector, treating consecutive pairs of dimensions as 2D coordinates and rotating pair `i` by an angle `position × θᵢ`, with a spread of frequencies `θᵢ` from fast to slow. The dot product between a rotated query at position `m` and a rotated key at position `n` then depends only on the **relative offset `m − n`** (rotations compose: rotating by `m` and by `−n` is rotating by `m − n`), which gives attention a natural sense of distance, needs no learned position table, and can be extended to longer contexts than seen in training with scaling techniques (position interpolation, YaRN and similar). RoPE is applied to queries and keys only, not to values.',
        '**RMSNorm** replaces LayerNorm by dividing each vector by its root mean square and multiplying by a learned scale, dropping the mean subtraction and the bias: `y = x / sqrt(mean(x²) + ε) × g`. It is cheaper and works as well in practice. **SwiGLU** replaces the plain `Linear → GELU → Linear` MLP with a **gated** form: `MLP(x) = W₂ (silu(W₁ x) ⊙ (W₃ x))`, where `⊙` is element-wise multiplication and `silu(z) = z · sigmoid(z)`. One branch decides, element by element, how much of the other branch passes, and in comparisons this gating improves quality at the same parameter count. Because the gated MLP has three matrices instead of two, the hidden size is reduced to about `(8/3) d` rather than `4 d`, which keeps the parameters per block near `12 d²`. Most of these models also **drop biases** from the linear layers, and use **pre-normalisation**.',
        'None of these changes alters the central computation (attention plus an MLP, residual connections, normalisation), so everything you learned applies. When you read a model\'s configuration file, you are looking for exactly these choices: the number of layers, the hidden size, the number of attention heads and key-value heads, the MLP size, the RoPE base frequency and maximum positions, the vocabulary size, and whether input and output embeddings are tied. Those numbers are enough to compute the parameter count and the serving memory, which the arithmetic below does.',
      ],
      code: [
        {
          lang: 'python',
          file: 'modern_parts.py',
          code: `import torch
from torch import nn
import torch.nn.functional as F


class RMSNorm(nn.Module):
    def __init__(self, d, eps=1e-6):
        super().__init__()
        self.g = nn.Parameter(torch.ones(d))
        self.eps = eps
    def forward(self, x):
        return x * torch.rsqrt(x.pow(2).mean(-1, keepdim=True) + self.eps) * self.g     # no mean subtraction, no bias


class SwiGLU(nn.Module):
    def __init__(self, d, hidden):
        super().__init__()
        self.w1 = nn.Linear(d, hidden, bias=False)       # gate branch
        self.w3 = nn.Linear(d, hidden, bias=False)       # value branch
        self.w2 = nn.Linear(hidden, d, bias=False)       # back down
    def forward(self, x):
        return self.w2(F.silu(self.w1(x)) * self.w3(x))  # element-wise gating


def rope(x, base=10000.0):
    """x: (B, heads, T, d_head), d_head even. Rotates each consecutive pair of dimensions by position * theta_i."""
    B, H, T, D = x.shape
    half = D // 2
    theta = base ** (-torch.arange(0, half, dtype=torch.float32) / half)            # (half,) fast to slow frequencies
    angles = torch.arange(T, dtype=torch.float32)[:, None] * theta[None, :]          # (T, half)
    cos, sin = angles.cos(), angles.sin()
    x1, x2 = x[..., :half], x[..., half:]                                           # split-halves convention used by many implementations
    return torch.cat([x1 * cos - x2 * sin, x1 * sin + x2 * cos], dim=-1)


# relative-position property: the score between positions m and n depends only on m - n
q = torch.randn(1, 1, 1, 64); k = torch.randn(1, 1, 1, 64)
def score(m, n):
    qm = rope(q.expand(1, 1, m + 1, 64))[..., m, :]          # query vector placed at position m
    kn = rope(k.expand(1, 1, n + 1, 64))[..., n, :]
    return (qm * kn).sum().item()
print(round(score(5, 2), 5), round(score(13, 10), 5))        # equal: same offset (3), different absolute positions`,
        },
      ],
    },
    {
      heading: 'The KV cache, and grouped-query attention to shrink it',
      paragraphs: [
        'Generating text is **autoregressive**: to produce token `t + 1`, the model attends over tokens `1 … t`. A naive implementation re-runs the whole sequence through the network at every step, repeating almost all the work: the keys and values for the earlier tokens do not change when a new token is appended, because of the causal mask. The **KV cache** stores each layer\'s key and value tensors for the tokens already processed. At each new step the model computes `q`, `k`, `v` for just the **one new token**, appends `k` and `v` to the cache, and attends the new query over the cached keys. The work per generated token drops from quadratic in sequence length (reprocessing everything) to linear (one token against the cache), which is why every inference engine uses it. A request therefore has two phases with different characters: **prefill**, which processes the whole prompt in parallel (compute-bound, determines the time to first token), and **decode**, which generates one token at a time (memory-bandwidth-bound, since every step reads all the weights and the whole cache for a tiny amount of arithmetic).',
        'The price is **memory**. For every token in the context, each layer stores a key and a value vector per **KV head**. The size per token is **`2 × n_layers × n_kv_heads × head_dim × bytes_per_element`** (the 2 is for keys and values). Take a 7-billion-parameter-class model with 32 layers, 32 heads of dimension 128, in float16 (2 bytes) with standard multi-head attention: `2 × 32 × 32 × 128 × 2 = 524,288` bytes, half a megabyte per token. A 4,096-token context then needs 2 GiB of cache **per request**, so serving 32 simultaneous requests needs 64 GiB for caches alone, more than the weights of the model (about 14 GB in float16). The cache, not the weights, often limits how many users a GPU can serve and how long a context it can support, and it grows linearly with both.',
        '**Grouped-query attention (GQA)** attacks that cost. In standard multi-head attention every query head has its own key and value head. In GQA, several query heads **share** one key-value head: with 32 query heads and 8 KV heads, each KV head serves 4 query heads. Quality drops very little, but the cache shrinks by the sharing factor (4 times here): the same model needs `2 × 32 × 8 × 128 × 2 = 131,072` bytes, 128 KiB per token, and a 4,096-token request needs 0.5 GiB. **Multi-query attention** (MQA) is the extreme with a single KV head, and recent models mostly use GQA as the middle ground. Other levers reduce the cache further: **quantising the cache** to 8 or 4 bits, **sliding-window attention** (each token attends only to a recent window, bounding cache size, used by some models in some layers), and **paged cache management** (as in vLLM\'s PagedAttention, covered in the serving track) which avoids wasting memory on fragmentation and over-allocation.',
      ],
      code: [
        {
          lang: 'python',
          file: 'kv_cache_math.py',
          code: `def kv_bytes_per_token(n_layers, n_kv_heads, head_dim, bytes_per_elem=2):
    return 2 * n_layers * n_kv_heads * head_dim * bytes_per_elem      # 2 = keys and values


def weights_bytes(n_params, bytes_per_param=2):
    return n_params * bytes_per_param


GiB = 1024 ** 3

# a 7B-class configuration, float16
mha = kv_bytes_per_token(32, 32, 128)          # standard multi-head: 524,288 bytes per token
gqa = kv_bytes_per_token(32, 8, 128)           # grouped-query, 8 KV heads: 131,072 bytes per token
for name, b in (("MHA", mha), ("GQA-8", gqa)):
    ctx = 4096
    print(f"{name}: {b/1024:.0f} KiB per token, {b*ctx/GiB:.2f} GiB per 4k-token request, "
          f"{b*ctx*32/GiB:.1f} GiB for 32 concurrent requests")

print("weights in fp16:", round(weights_bytes(7e9) / GiB, 1), "GiB")   # about 13 GiB

# how many 4k-token requests fit next to the weights on an 80 GB card (ignoring activations and overhead)?
budget = 80e9 - weights_bytes(7e9)
print("MHA:", int(budget // (mha * 4096)), "requests;  GQA:", int(budget // (gqa * 4096)), "requests")   # roughly 30 versus 120

# cached decoding: work per new token is one token against the cache, not the whole sequence again
def decode_step_flops_ratio(seq_len):
    return seq_len        # recomputing everything does ~seq_len times the token-work of a cached step (attention aside)`,
        },
      ],
      walkthrough: {
        title: 'Generating three tokens with and without a KV cache',
        steps: [
          'The prompt has 5 tokens. **Prefill** runs all 5 through every layer in one parallel pass. For each layer, it stores the keys and values for those 5 positions in the cache, and it outputs logits for position 5, from which the first new token (token 6) is sampled.',
          '**Decode step 1 with the cache.** Only token 6 is fed in. The model computes its embedding, and in each layer computes `q₆, k₆, v₆`. It appends `k₆, v₆` to that layer\'s cache (now 6 entries) and attends `q₆` over the 6 cached keys. One token of computation, not six. The logits give token 7.',
          '**Decode step 2.** Feed token 7, compute `q₇, k₇, v₇`, append (7 cached entries), attend, sample token 8. Each step does a constant amount of weight-multiplication work, and attention work that grows linearly with the cache length.',
          '**Without the cache**, step 1 would re-run all 6 tokens through every layer, step 2 all 7, and so on, recomputing the same keys and values every time. The total work to generate `n` tokens grows quadratically instead of linearly in the number of layers\' token computations.',
          '**Memory check.** For the 7B-class model with GQA, each cached token costs 128 KiB. After this short example the cache holds 7 tokens, 0.9 MiB. For a 32,000-token conversation it holds 4 GiB, per request. The decode step must read the whole cache from memory at every step, so long contexts slow every generated token, not just the prompt.',
          '**Consequence for serving.** Because decode is bandwidth-bound and the cache is large, throughput is raised by **batching** many requests together (they share the weight reads), and the batch size is limited by cache memory. This is why GQA, cache quantisation and paged allocation matter, and why the serving track spends time on them.',
        ],
      },
    },
    {
      heading: 'Mixture of experts and long contexts',
      paragraphs: [
        'In a **mixture-of-experts (MoE)** model the MLP in each block is replaced by many parallel MLPs called **experts** (for example 8 or 64 or more), plus a small **router** (a linear layer) that scores the experts for each token. Only the **top-k** experts (commonly 2 for 8 experts, or more for finer-grained designs) are run for that token, with their outputs combined by the router\'s weights. The point is that **total parameters** (all experts, which determine memory and capacity) can be much larger than **active parameters** (those used per token, which determine compute per token). A model with 8 experts of which 2 are active may have about 47 billion total parameters but use roughly 13 billion per token, giving the quality of a larger model at the speed of a smaller one. Attention layers and embeddings are shared, not expert-specific. Several recent open models (Mixtral, DeepSeek and Qwen MoE variants, among others) use this design.',
        'MoE has costs. **All experts must be in memory** even though few are used per token, so serving needs the memory of the total parameter count, and experts are usually spread across GPUs with communication between them. Training needs a **load-balancing loss** so that the router does not send every token to a few favourite experts (leaving the rest untrained), and training can be less stable. Quality is not always better per parameter, and fine-tuning is more delicate. When comparing models, always look at both numbers: "47B total, 13B active" tells you the memory bill and the compute bill separately, and a dense 13B model and a 47B-total MoE with 13B active have the same per-token compute but very different memory needs.',
        '**Long contexts** stretch several of these pieces. RoPE needs rescaling to work beyond the length it was trained on, and models are then **further trained** at longer lengths. Attention cost is quadratic in length, mitigated by **FlashAttention**, an exact algorithm that computes attention in blocks without writing the full score matrix to slow GPU memory (making it faster and linear in memory), by **sliding-window** or sparse patterns in some layers, and by the KV-cache reductions above. Even with the capacity to accept a million tokens, models often use the middle of a long context less reliably than its start and end, and quality can degrade with distractors, so long context is not a replacement for good retrieval and context engineering, a theme the applications track develops.',
        'Read a config as a checklist. For any open model you meet, find: layers, hidden size, query heads and KV heads, head dimension, MLP size, vocabulary size, tie-embeddings flag, RoPE settings, and (if MoE) number of experts and active experts. From those you can compute parameters, weight memory, KV bytes per token, and whether a given GPU can serve it at the context length you need, which is the question every deployment starts with.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Raschka\'s `LLMs-from-scratch` repository has bonus folders implementing the KV cache and mixture of experts, and from-scratch notebooks for several recent model families (Llama 3.2, Qwen3, Gemma 3 and others), all verified to exist in the research for this path. The original papers are *RoFormer* (rotary embeddings), *GQA* (Ainslie and colleagues), the *Mixtral* paper, and the FlashAttention papers; their arXiv numbers were from memory and not checked, so look them up. The Hugging Face `transformers` source for a model such as Llama is readable and short, and its `config.json` files are the checklist described above.',
      ],
    },
  ],
  takeaways: [
    'RoPE rotates queries and keys by position-dependent angles so that attention scores depend on relative offset, and is applied to Q and K only.',
    'RMSNorm drops mean subtraction and bias; SwiGLU gates one MLP branch with another; modern models usually drop biases and use pre-norm.',
    'The KV cache stores past keys and values so each new token costs one token of computation, at a memory cost per request that grows with context length.',
    'KV bytes per token = 2 × layers × KV heads × head_dim × bytes per element; GQA shrinks it by sharing KV heads across query heads.',
    'Prefill is compute-bound and sets time to first token; decode is bandwidth-bound and generates one token per pass.',
    'MoE separates total parameters (memory) from active parameters (compute per token); all experts must still be held in memory.',
  ],
  recall: [
    {
      prompt: 'Why does RoPE give relative-position behaviour?',
      answer: 'It rotates query and key pairs by angle position × θ, and rotations compose, so the dot product of a rotated query at m and key at n depends only on m − n.',
    },
    {
      prompt: 'What is the formula for KV cache size per token?',
      answer: '2 × n_layers × n_kv_heads × head_dim × bytes_per_element, where the 2 counts keys and values.',
    },
    {
      prompt: 'How does grouped-query attention reduce memory?',
      answer: 'Several query heads share one key-value head, so there are fewer KV heads to cache, shrinking the cache by the sharing factor with little quality loss.',
    },
    {
      prompt: 'What is the difference between prefill and decode?',
      answer: 'Prefill processes the whole prompt in parallel (compute-bound, sets time to first token). Decode generates one token per pass reading the weights and cache (memory-bandwidth-bound).',
    },
    {
      prompt: 'What are total and active parameters in a mixture-of-experts model?',
      answer: 'Total includes all experts and sets the memory needed; active is the subset used per token (shared layers plus the top-k experts) and sets the compute per token.',
    },
  ],
  exercises: [
    {
      title: 'Read a config and compute the serving budget',
      prompt:
        'Take the published configuration of an open model of your choice (layers, hidden size, query heads, KV heads, head dimension, MLP size, vocabulary size, context length). (1) Compute the parameter count from the config and compare it with the published number. (2) Compute the weight memory in float16 and in 4-bit. (3) Compute the KV cache per token and per 8,192-token request, with and without GQA, and with an 8-bit cache. (4) Given an 80 GB GPU, how many concurrent 8,192-token requests fit after the weights? (5) For an MoE model with 8 experts and top-2 routing, compute total and active parameters from the config.',
      hints: [
        'Per block: attention is about (2 + 2 × kv_heads / heads) × d²; MLP with SwiGLU is 3 × d × hidden.',
        'Embedding parameters are vocab × d (twice if the output head is not tied).',
        'Bytes: float16 is 2 per parameter, 4-bit is about 0.5, and 8-bit is 1.',
        'Leave headroom (10 to 20 percent) for activations and framework overhead.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'budget.py',
          code: `def params(layers, d, heads, kv_heads, mlp_hidden, vocab, tied=False, swiglu=True, experts=1):
    head_dim = d // heads
    attn = d * d * 2 + 2 * d * (kv_heads * head_dim)                  # Wq and Wo are d x d; Wk and Wv are d x (kv_heads*head_dim)
    mlp = (3 if swiglu else 2) * d * mlp_hidden
    block = attn + mlp * experts
    emb = vocab * d * (1 if tied else 2)
    return layers * block + emb

# an example dense configuration in the 8B class: 32 layers, d=4096, 32 heads, 8 KV heads, MLP 14336, vocab 128256
N = params(32, 4096, 32, 8, 14336, 128256)
print(round(N / 1e9, 2), "B parameters")                              # about 8.0

GiB = 1024 ** 3
print("fp16 weights:", round(N * 2 / GiB, 1), "GiB;  4-bit:", round(N * 0.5 / GiB, 1), "GiB")

kv_tok = 2 * 32 * 8 * (4096 // 32) * 2                                # 131,072 bytes per token with GQA, fp16
print("KV per 8192-token request:", kv_tok * 8192 / GiB, "GiB;  int8 cache:", kv_tok * 8192 / 2 / GiB, "GiB")

budget = 0.85 * 80e9 - N * 2                                          # 85% of an 80 GB card, minus fp16 weights
print("concurrent 8k requests:", int(budget // (kv_tok * 8192)))      # on the order of 40

# MoE: 8 experts, top-2 active (attention and embeddings shared)
total = params(32, 4096, 32, 8, 14336, 128256, experts=8)
shared = total - 32 * 3 * 4096 * 14336 * 8
active = shared + 32 * 3 * 4096 * 14336 * 2
print("MoE total", round(total / 1e9, 1), "B, active", round(active / 1e9, 1), "B")`,
        },
      ],
      explanation:
        'The block formula separates attention (smaller with GQA) from the gated MLP, and adding the embedding matrix recovers the published size. Cache per request is tiny compared with the weights for one request but dominates at high concurrency, and for the MoE the total sets memory while the active count sets per-token compute.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A script that reads a Hugging Face model config, computes parameters, weight and KV-cache memory, and the number of concurrent requests per GPU, checked against the published parameter count, plus a working RoPE and a verified relative-position property.',
    minutes: 90,
    steps: [
      'Download the `config.json` of three open models of different sizes (one MoE if possible) and write the budget calculator from the exercise. Compare its parameter counts with the published sizes and explain any gap.',
      'Implement RoPE and verify that the score between positions m and n depends only on m − n, as in the lesson, using several random vectors.',
      'Add the KV cache to your small GPT from the previous lesson, check that cached and uncached generation produce identical tokens for greedy decoding, and time both for 500 new tokens.',
      'Modify your GPT\'s attention to use grouped-query attention with a smaller number of KV heads, and compare the cache size and the validation loss with the standard version on your corpus.',
      'Write a table of GPUs (16, 24, 40 and 80 GB) against models and context lengths showing the maximum concurrent requests, and note which cells are infeasible.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A model has 32 layers, 8 KV heads of dimension 128 and a float16 cache. What is the KV cache size per token?',
      [
        '131,072 bytes (128 KiB)',
        '524,288 bytes (512 KiB)',
        '65,536 bytes (64 KiB)',
        '8,192 bytes (8 KiB)',
      ],
      0,
      '2 (keys and values) × 32 layers × 8 KV heads × 128 dimensions × 2 bytes = 131,072 bytes.',
      `kv = 2 * 32 * 8 * 128 * 2\nprint(kv)`,
    ),
    q(
      undefined,
      'Why does the KV cache make generation much cheaper?',
      [
        'Keys and values of earlier tokens do not change, so they need not be recomputed at each step',
        'It stores the final answer so that the model does not need to run again',
        'It reduces the number of layers that the model has to run for each token',
        'It removes the need for the causal mask, since the cache hides the future',
      ],
      0,
      'Because of the causal mask, earlier tokens\' keys and values are fixed. Caching them leaves one token of new computation per step.',
    ),
    q(
      'Which is better',
      'You must serve many concurrent long-context requests on one GPU and memory is the limit. Which change helps most directly with the cache?',
      [
        'Use grouped-query attention or a quantised KV cache',
        'Use a larger vocabulary so that sequences have fewer tokens in them',
        'Use dropout in the attention layers so that fewer values are stored',
        'Use a higher temperature so that responses become shorter on average',
      ],
      0,
      'GQA shares KV heads and cache quantisation stores fewer bits per value; both cut the memory per token directly.',
    ),
    q(
      'Spot the bug',
      'A team plans to serve a "47B total, 13B active" mixture-of-experts model on a GPU budget sized for a 13B dense model. What is wrong?',
      [
        'All experts must be held in memory, so the memory need follows the 47B total',
        'Mixture-of-experts models cannot run on a GPU and need a different chip',
        'The active parameters are stored in float32 while the others use float16',
        'The router needs as much memory as the whole of the attention layers',
      ],
      0,
      'Only some experts run per token, but any may be chosen, so all must be resident. Compute follows the active count; memory follows the total.',
      `# memory budget\nmodel_total_params = 47e9\nmodel_active_params = 13e9\nplanned_gpu_memory = model_active_params * 2   # sized for 13B in fp16`,
    ),
    q(
      undefined,
      'What property does RoPE give the attention score between a query at position m and a key at position n?',
      [
        'It depends only on the relative offset m − n',
        'It depends only on the absolute position m of the query',
        'It is the same for every pair of positions in the sequence',
        'It is zero whenever the two positions are more than 100 apart',
      ],
      0,
      'Rotating the query by m and the key by n makes their dot product depend on the difference of angles, which is a function of m − n only.',
    ),
    q(
      undefined,
      'During decoding, why is generating each token typically memory-bandwidth-bound rather than compute-bound?',
      [
        'Each step reads all the weights and the cache to do very little arithmetic per byte',
        'The GPU has too few arithmetic units to multiply the small matrices quickly',
        'The softmax over the vocabulary is slower than every other layer in the model',
        'The tokeniser must run on the CPU between every pair of generated tokens',
      ],
      0,
      'With one token per step the work per byte read is small, so the speed is limited by how fast weights and cache can be streamed from memory, which is why batching requests helps.',
    ),
  ],
};
