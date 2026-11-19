import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const inferenceArithmetic: LessonSource = {
  id: 'aip-inference-arithmetic',
  title: 'Inference arithmetic: memory, the KV cache, compute versus bandwidth, and napkin estimates',
  level: 'Advanced',
  summary:
    'The back-of-the-envelope maths that lets you size a deployment before renting a GPU: weight memory from parameter count and precision, KV-cache memory per token from layers, KV heads and head dimension, why prefill is compute-bound and decoding is memory-bandwidth-bound, how to estimate time to first token and tokens per second, how batching changes the picture, and a calculator you can extend.',
  objectives: [
    'Compute weight memory for a model at different precisions and decide whether it fits a GPU',
    'Derive KV-cache bytes per token and per sequence, and see how grouped-query attention and context length change it',
    'Explain why prefill is compute-bound and decode is bandwidth-bound, and estimate TTFT and decode speed',
    'Use the numbers to reason about batch size, concurrency, quantisation and hardware choices',
  ],
  sections: [
    {
      heading: 'What must fit in GPU memory',
      paragraphs: [
        'Serving a language model is mostly a memory and bandwidth problem, and a few formulas get you surprisingly far. A caution on provenance: these formulas come from the architecture knowledge in the earlier lessons and my own derivation, the research for this path did not fetch a source that states them, and the hardware figures below are rounded illustrations. Derive each yourself (the code at the end does) and check against your model\'s configuration file and your GPU\'s data sheet.',
        '**Weights.** The memory for the parameters is `parameters × bytes per parameter`. A model with 8 billion parameters in 16-bit precision (fp16 or bf16, 2 bytes each) needs about 16 GB; in 8-bit (1 byte) about 8 GB; in 4-bit (0.5 byte, plus a little for quantisation scales) about 4 to 5 GB. A 70-billion-parameter model needs about 140 GB at 16-bit, which does not fit on one 80 GB GPU but fits when split across two or more, or at 4-bit (about 35 to 40 GB) on one. This is why quantisation (covered in the next lesson) is so important for deployment: it directly decides which hardware you need. Remember that fine-tuning needs much more than inference (gradients and optimiser states, as in the scaling lesson), so a model that serves on one GPU may not train on one.',
        '**KV cache.** During generation, each layer stores the key and value vectors of every previous token so that they need not be recomputed (the attention lessons explained why). The memory per token is `2 × layers × kv_heads × head_dim × bytes`, where the 2 counts keys and values. For a model in the Llama-3-8B class (32 layers, 8 KV heads under grouped-query attention, head dimension 128; I am recalling this configuration from memory, so check the model card) in 16-bit, that is `2 × 32 × 8 × 128 × 2 = 131,072` bytes, or 128 KiB per token. An 8,192-token sequence therefore holds 1 GiB of KV cache, and 32 concurrent sequences of that length hold 32 GiB, **more than the weights**. Had the model used full multi-head attention with 32 KV heads, the cache would be four times larger, which is the reason grouped-query attention exists. Long contexts and many concurrent users are expensive in KV memory, not just compute.',
        '**Everything else.** Activations during a forward pass need a modest working buffer, the runtime and CUDA context take a fraction of a gigabyte to a few, and serving engines reserve a fraction of GPU memory (often configurable, such as 90%) and give what remains after the weights to the KV cache pool. So the number of concurrent tokens that you can hold is roughly `(usable memory − weights − overhead) / KV bytes per token`. With an 80 GB GPU, a 16 GB model and a 128 KiB-per-token cache, that is about `(72 − 16 − 2) GB / 128 KiB`, roughly 410,000 tokens of cache, enough for about 50 sequences of 8,192 tokens at once, the figure that bounds your concurrency.',
      ],
      code: [
        {
          lang: 'python',
          file: 'inference_calc.py',
          code: `from dataclasses import dataclass

GIB = 1024 ** 3


@dataclass
class Model:
    name: str
    params_b: float          # billions of parameters
    layers: int
    kv_heads: int
    head_dim: int


@dataclass
class Gpu:
    name: str
    mem_gb: float
    bandwidth_gbs: float     # memory bandwidth, GB/s (rounded, ILLUSTRATIVE: check the data sheet)
    tflops: float            # usable dense half-precision TFLOPs (ILLUSTRATIVE; real utilisation is often 30-60% of peak)


def weight_gib(m: Model, bytes_per_param: float) -> float:
    return m.params_b * 1e9 * bytes_per_param / GIB


def kv_bytes_per_token(m: Model, bytes_per_elem: float = 2.0) -> float:
    return 2 * m.layers * m.kv_heads * m.head_dim * bytes_per_elem       # 2 = keys AND values


def max_concurrent_tokens(m: Model, g: Gpu, bytes_per_param=2.0, kv_bytes=2.0, util=0.90, overhead_gib=2.0) -> int:
    usable = g.mem_gb * (1e9 / GIB) * util - weight_gib(m, bytes_per_param) - overhead_gib
    return int(max(0.0, usable) * GIB / kv_bytes_per_token(m, kv_bytes))


llama8b = Model("8B-class (GQA)", 8.0, layers=32, kv_heads=8, head_dim=128)
mha8b = Model("8B-class (full MHA, 32 KV heads)", 8.0, layers=32, kv_heads=32, head_dim=128)
a80 = Gpu("80 GB GPU", 80, bandwidth_gbs=2000, tflops=300)

print(round(weight_gib(llama8b, 2.0), 1), "GiB weights at 16-bit")                  # 14.9
print(round(weight_gib(llama8b, 0.5), 1), "GiB weights at 4-bit (before scales)")    # 3.7
print(kv_bytes_per_token(llama8b) / 1024, "KiB of KV cache per token (GQA)")         # 128.0
print(kv_bytes_per_token(mha8b) / 1024, "KiB per token with full multi-head attention")   # 512.0
print(max_concurrent_tokens(llama8b, a80), "tokens of KV cache fit alongside the weights")`,
        },
      ],
    },
    {
      heading: 'Prefill, decode and why they behave differently',
      paragraphs: [
        'A request has two phases. **Prefill** processes the whole prompt in parallel: all prompt tokens go through the model together, producing the KV cache and the first output token. It performs about `2 × parameters` floating-point operations per token (each parameter takes part in one multiply and one add), so a 1,000-token prompt on an 8-billion-parameter model costs roughly `2 × 8e9 × 1000 = 1.6e13` FLOPs, 16 TFLOPs. Because many tokens share each weight read from memory, prefill keeps the arithmetic units busy: it is **compute-bound**. On a GPU delivering an effective 150 TFLOPs, that prompt takes about 0.1 second, which is the dominant part of **time to first token (TTFT)** for long prompts (plus queueing and network). TTFT therefore grows roughly linearly with prompt length, and a 30,000-token prompt (a stuffed RAG context) takes about thirty times as long as a 1,000-token one.',
        '**Decode** generates one token at a time, and each step needs the new token to attend over the whole cache and to pass through every layer. To produce one token for one sequence the GPU must read **all the weights** from memory (16 GB) plus that sequence\'s KV cache, but performs only about `2 × parameters` operations on them, a tiny amount of arithmetic per byte moved. Decode is therefore **memory-bandwidth-bound**: the time per token is about `(bytes read per step) / (memory bandwidth)`. With 16 GB of weights and 2,000 GB/s of bandwidth, one step takes at least 8 ms, so a single user sees at most about 125 tokens per second, whatever the GPU\'s arithmetic capacity, and less in practice because of overheads and the KV reads. Halving the weight bytes with 8-bit quantisation roughly doubles this ceiling, which is why quantisation speeds up decoding, not only saves memory.',
        '**Batching** is the lever that turns this into economics. In a decode step the weights are read once whatever the batch size, so serving 32 sequences in one step costs almost the same weight traffic as serving one, and throughput (tokens per second summed over users) rises nearly linearly with batch size until either the compute limit or the KV-cache traffic and memory capacity take over. That is why a well-batched GPU can serve tens of users at a fraction of the per-token cost of a single stream, and why **continuous batching** (adding new requests into the running batch each step) and **KV-cache memory management** (the next lesson) are central to serving engines. The trade-off is latency: larger batches raise each user\'s per-token time a little and throughput a lot, so you choose the batch size and concurrency limit that meet your latency target (for example, p95 TTFT under 1 second and at least 20 tokens per second per user) at the lowest cost per token.',
        'Use these estimates for **sizing and sanity checks**, never as a substitute for measurement: real engines achieve a fraction of peak numbers, vary by kernel quality and sequence length mix, and hardware figures differ by product. A sound workflow is to compute the napkin numbers, run a load test with your real prompt and output lengths (the cost and latency lesson uses these), and reconcile the two. If your measured tokens per second are far below the estimate, look for overheads: tiny batches, CPU-bound tokenisation, network, or an unoptimised runtime. If you are far above, check that you are measuring what you think.',
      ],
      code: [
        {
          lang: 'python',
          file: 'latency_model.py',
          code: `def prefill_seconds(prompt_tokens: int, params_b: float, effective_tflops: float) -> float:
    flops = 2 * params_b * 1e9 * prompt_tokens                 # about 2 FLOPs per parameter per token
    return flops / (effective_tflops * 1e12)


def decode_step_seconds(weight_bytes: float, kv_bytes_read: float, bandwidth_gbs: float) -> float:
    return (weight_bytes + kv_bytes_read) / (bandwidth_gbs * 1e9)       # bandwidth-bound: bytes moved / bytes per second


def napkin(params_b=8.0, bytes_per_param=2.0, prompt=1000, kv_per_token_kib=128, bandwidth_gbs=2000, eff_tflops=150, batch=1, ctx=1000):
    w = params_b * 1e9 * bytes_per_param
    kv = batch * ctx * kv_per_token_kib * 1024                          # KV bytes read per step across the batch
    step = decode_step_seconds(w, kv, bandwidth_gbs)
    return {"ttft_s": round(prefill_seconds(prompt, params_b, eff_tflops), 3),
            "decode_ms_per_step": round(step * 1000, 2),
            "tokens_per_s_per_user": round(1 / step, 1),
            "tokens_per_s_total": round(batch / step, 1)}


print(napkin(batch=1))          # ttft ~0.107 s, ~125 tokens/s for one user
print(napkin(batch=32))         # per-user speed drops a little (KV reads grow) but total throughput is ~25x higher
print(napkin(bytes_per_param=1.0))   # 8-bit weights: roughly double the single-user decode ceiling
print(napkin(prompt=30000)["ttft_s"], "s TTFT for a 30,000-token stuffed prompt")   # ~3.2 s: long prompts are expensive`,
        },
      ],
      walkthrough: {
        title: 'Sizing a deployment for 200 concurrent users',
        steps: [
          '**Requirement:** a support copilot with a model of the 8B class, prompts of about 3,000 tokens (instructions plus retrieved context) and answers of about 300 tokens, up to 200 concurrent conversations at peak, p95 time to first token under 1.5 seconds and at least 15 tokens per second per user.',
          '**Memory.** Weights at 16-bit are about 15 GiB. KV cache per token is 128 KiB, so each active sequence of about 3,300 tokens holds about 0.4 GiB. For 200 concurrent sequences that is 80 GiB, which does not fit on one 80 GB GPU alongside the weights, so you need at least two GPUs, or an 8-bit KV cache to halve it, or a lower concurrency per GPU.',
          '**Prefill.** A 3,000-token prompt costs `2 × 8e9 × 3000 = 4.8e13` FLOPs, about 0.32 seconds on an effective 150 TFLOPs. At peak, if 20 new requests arrive in the same second, the prefill work (about 6.4 seconds of GPU compute) queues, so p95 TTFT would break the 1.5 second target on one GPU. This is a compute issue, not a memory one.',
          '**Decode.** Per-step time at batch 100 is dominated by the weights (about 8 ms) plus KV reads (100 × 3,300 tokens × 128 KiB ≈ 43 GB, about 22 ms), around 30 ms, so each user sees about 34 tokens per second, comfortably above the 15 target; total throughput is about 3,400 tokens per second per GPU.',
          '**Decision.** Use two or three GPUs behind a router (so prefill compute and KV memory are spread), enable prefix caching for the shared instruction block (it shrinks prefill, next lesson), cap prompt length at 4,000 tokens by trimming retrieved context (the context-engineering lesson), and plan a load test that replays real prompt and output lengths.',
          '**Verification:** the napkin result gives a starting configuration and a hypothesis, not a promise. You run the load test, record p50 and p95 TTFT, tokens per second and GPU memory use, and adjust. If measurements differ from the estimates by more than 2 times, you investigate before committing to hardware.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Two numbers to remember',
        body: 'Prefill is about 2 × parameters FLOPs per prompt token and is compute-bound. Decode reads all the weights for every step and is bandwidth-bound, so tokens per second for one user is about bandwidth divided by weight bytes.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Sebastian Raschka\'s KV-cache bonus material in the `LLMs-from-scratch` repository (verified to exist) implements the cache so that you can see the memory growth, and the vLLM repository and its documentation (verified to exist) describe how a serving engine manages it. Lilian Weng\'s and Horace He\'s writing on inference and the "Transformer inference arithmetic" posts are well-known napkin-maths references (cited from memory, not fetched, so verify). Always take hardware numbers from the vendor data sheets, and layer counts, KV heads and head dimensions from the model\'s `config.json` on the Hugging Face Hub. The next lesson shows how serving engines turn these constraints into throughput.',
      ],
    },
  ],
  takeaways: [
    'Weight memory is parameters times bytes per parameter: 8B at 16-bit is about 16 GB, at 4-bit about 4 to 5 GB.',
    'KV cache per token is 2 × layers × KV heads × head dimension × bytes; it grows with context length and concurrent sequences and can exceed the weights.',
    'Grouped-query attention cuts KV memory by sharing KV heads, which is why modern models use it.',
    'Prefill costs about 2 × parameters FLOPs per token and is compute-bound; TTFT grows with prompt length.',
    'Decode reads all weights each step and is bandwidth-bound; quantisation raises its speed as well as saving memory.',
    'Batching raises total throughput nearly linearly until limits are hit; use napkin maths to size, then measure with a realistic load test.',
  ],
  recall: [
    {
      prompt: 'How much memory do the weights of an 8-billion-parameter model need at 16-bit and at 4-bit?',
      answer: 'About 16 GB at 16-bit (2 bytes per parameter) and about 4 to 5 GB at 4-bit (0.5 byte plus quantisation scales).',
    },
    {
      prompt: 'Give the KV cache bytes-per-token formula.',
      answer: '2 × layers × KV heads × head dimension × bytes per element, where the 2 counts keys and values.',
    },
    {
      prompt: 'Why is decode memory-bandwidth-bound?',
      answer: 'Each step must read all the weights and the KV cache but does little arithmetic per byte, so time per token is about bytes moved divided by memory bandwidth.',
    },
    {
      prompt: 'Why is prefill compute-bound?',
      answer: 'Many prompt tokens are processed in parallel, so each weight read is reused across many tokens and the arithmetic units are the limit.',
    },
    {
      prompt: 'Why does batching improve throughput in decode?',
      answer: 'The weights are read once per step regardless of batch size, so more sequences share the same memory traffic, raising total tokens per second.',
    },
  ],
  exercises: [
    {
      title: 'Build your own inference calculator and size a deployment',
      prompt:
        '(1) Read the `config.json` of two open models from the Hugging Face Hub (layers, KV heads, head dimension, parameters) and put them into the calculator. (2) Compute weight memory at 16-, 8- and 4-bit and KV bytes per token, then the maximum concurrent tokens on a GPU of your choice (use the data sheet). (3) Compute napkin TTFT and decode speed for batch sizes 1, 8 and 64. (4) Size a deployment for a requirement of your own (prompt length, output length, concurrency, latency targets). (5) If you can run a model locally or on a rented GPU, measure real tokens per second and TTFT and compute the ratio to the estimate. (6) Write down which assumption explains the gap.',
      hints: [
        'Check whether the model uses grouped-query attention: `num_key_value_heads` is smaller than `num_attention_heads`.',
        'Head dimension is often hidden_size divided by num_attention_heads, but check the config.',
        'Use effective, not peak, TFLOPs; 30 to 60 percent of peak is a common planning assumption.',
        'Include the KV bytes in the decode step estimate for batches above one.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'size_it.py',
          code: `from inference_calc import Model, max_concurrent_tokens

import json

def model_from_config(path: str, name: str) -> Model:
    c = json.load(open(path))
    heads = c["num_attention_heads"]
    return Model(name, params_b=c.get("_params_b", 8.0),                     # fill in params from the model card
                 layers=c["num_hidden_layers"],
                 kv_heads=c.get("num_key_value_heads", heads),
                 head_dim=c.get("head_dim", c["hidden_size"] // heads))

def sessions_that_fit(m, g, tokens_per_session, **kw) -> int:
    return max_concurrent_tokens(m, g, **kw) // tokens_per_session

# print(sessions_that_fit(m, a80, 3300))               # how many 3,300-token conversations fit alongside the weights
# print(sessions_that_fit(m, a80, 3300, kv_bytes=1))   # with an 8-bit KV cache: roughly twice as many`,
        },
      ],
      explanation:
        'Reading real configs avoids guessing layer and head counts, and the sessions-that-fit number connects memory maths to a concurrency decision. Comparing with a measurement shows where the napkin assumptions break.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'An inference calculator driven by real model configs, a sizing note for a deployment requirement, and (if hardware is available) a measured tokens-per-second and TTFT compared with the estimate.',
    minutes: 120,
    steps: [
      'Extend the calculator to read `config.json` and handle quantised weights and an 8-bit KV cache.',
      'Compute memory, concurrency, TTFT and decode speed for two models and two GPU types and tabulate them.',
      'Write a sizing note for a stated requirement with numbers for GPUs needed, TTFT at peak and per-user token speed.',
      'Measure real values with a local or rented setup, or with a small model on CPU for the shape of the curve, and compute the estimate-to-measurement ratio.',
      'List the assumptions that explain any gap larger than 2 times and what you would test next.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A model has 32 layers, 8 KV heads, head dimension 128 and a 16-bit cache. How many KiB of KV cache does one token use?',
      [
        '128 KiB',
        '64 KiB',
        '512 KiB',
        '16 KiB',
      ],
      0,
      '2 × 32 × 8 × 128 × 2 bytes = 131,072 bytes, which is 128 KiB per token.',
      `print(2 * 32 * 8 * 128 * 2 / 1024)`,
    ),
    q(
      undefined,
      'Why does 8-bit quantisation usually speed up single-user decoding?',
      [
        'Decoding is bandwidth-bound, and fewer weight bytes are read per token',
        'Decoding is compute-bound, and 8-bit arithmetic is always twice as fast',
        'The KV cache disappears when the weights are stored in eight bits',
        'The prompt is shortened automatically when the weights are quantised',
      ],
      0,
      'Each decode step must read all the weights, so halving their size roughly halves the time per token when bandwidth is the limit.',
    ),
    q(
      'Which is better',
      'A RAG assistant stuffs 30,000 tokens of context into every request and users complain about delay before the first word. What is the best first change?',
      [
        'Retrieve less and rerank, so the prompt is far shorter',
        'Add more output tokens so the answer starts streaming sooner',
        'Lower the decode temperature to make prefill run faster',
        'Disable streaming so that the first token waits for the whole answer',
      ],
      0,
      'Prefill cost and TTFT grow with prompt length, so cutting the prompt attacks the cause directly.',
    ),
    q(
      'Spot the bug',
      'An engineer sizes GPUs only from weight memory (16 GB for an 8B model) and promises 200 concurrent users on one 24 GB GPU. What was missed?',
      [
        'The KV cache for each concurrent sequence, which can exceed the weights',
        'The fact that 24 GB GPUs cannot load any model with parameters',
        'The tokenizer, which needs a separate GPU for every 16 users',
        'The temperature, which sets how much memory each user occupies',
      ],
      0,
      'At 128 KiB per token and a few thousand tokens each, 200 sequences need tens of GiB of cache on top of the weights.',
      `gpus = ceil(weights_gb / gpu_mem_gb)   # ignores the KV cache`,
    ),
    q(
      undefined,
      'Why does batching raise total decode throughput?',
      [
        'Weights are read once per step, so more sequences share the same traffic',
        'Each sequence in a batch gets its own copy of the weights for free',
        'Batching removes the need to compute attention for earlier tokens',
        'Batching reduces the number of parameters that the model has',
      ],
      0,
      'Memory traffic for weights does not grow with batch size, so throughput rises until compute or KV traffic becomes the limit.',
    ),
    q(
      undefined,
      'Why are napkin estimates not a substitute for a load test?',
      [
        'Real engines reach only a fraction of peak numbers and depend on workload shape',
        'Estimates are always too low, so a load test would be unnecessary anyway',
        'Load tests can only be run on CPUs, which behave the same as any GPU',
        'GPU specifications are secret, so estimates cannot be calculated at all',
      ],
      0,
      'Kernel efficiency, batch mix, sequence lengths and overheads change real performance, so measure with your own traffic shape.',
    ),
  ],
};
