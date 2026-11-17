import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const servingOpenModels: LessonSource = {
  id: 'aip-serving-open-models',
  title: 'Serving open models: continuous batching, PagedAttention, quantisation and an OpenAI-compatible server',
  level: 'Advanced',
  summary:
    'How inference engines such as vLLM turn the memory and bandwidth constraints into throughput: static versus continuous batching, KV-cache fragmentation and PagedAttention, prefix caching, quantised formats (GPTQ, AWQ, GGUF, FP8) and their trade-offs, speculative decoding, running an OpenAI-compatible server, load testing, and when to self-host instead of paying per token.',
  objectives: [
    'Explain continuous batching and PagedAttention and the problems each solves',
    'Choose between serving options (hosted API, vLLM, llama.cpp or Ollama, managed endpoints) for a requirement',
    'Describe common quantisation formats, their quality and speed trade-offs, and how to test them on your task',
    'Run and load-test an OpenAI-compatible server, and compute break-even between self-hosting and API pricing',
  ],
  sections: [
    {
      heading: 'What a serving engine adds',
      paragraphs: [
        'Calling `model.generate()` in a notebook works for one user. It wastes the GPU under real traffic, for reasons the previous lesson quantified: decode is bandwidth-bound, so each step reads all the weights to produce one token, and throughput comes from **sharing those reads across many requests at once**. A **serving engine** is the software that does this well: it queues requests, forms batches, manages KV-cache memory, runs optimised kernels, streams tokens back and exposes an HTTP API. **vLLM** is a widely used open-source engine (the repository was verified to exist in this research, with a very large star count, around 97 thousand when checked, and active development); alternatives include Hugging Face **Text Generation Inference (TGI)**, NVIDIA **TensorRT-LLM** and Triton, **SGLang**, and, for laptops and edge devices, **llama.cpp** and **Ollama** (the latter two named from memory and not checked here). Feature sets and performance leadership change quickly, so benchmark candidates on your own workload before choosing.',
        '**Continuous batching.** In naive **static batching** a group of requests starts together and the batch cannot finish until the longest one completes, so short requests wait and the GPU idles on finished slots. **Continuous** (or in-flight) batching schedules at the granularity of a single decode step: when a sequence finishes, its slot is released immediately and a waiting request joins the next step. The batch is always as full as memory allows, which raises throughput and cuts queueing delay, and it is the central idea of modern engines. A related choice is how to schedule **prefill** (compute-heavy, long) against **decode** (latency-sensitive): engines split long prompts into chunks (**chunked prefill**) so that a new 30,000-token prompt does not stall everyone else\'s token stream.',
        '**KV-cache memory management.** A request\'s KV cache grows token by token and its final length is unknown in advance. Allocating a contiguous block for the maximum possible length wastes memory (internal fragmentation) and leaves gaps between sequences (external fragmentation), which limits how many requests fit in the batch. **PagedAttention**, the technique introduced with vLLM, borrows the idea of virtual memory: the cache is divided into fixed-size **blocks**, a sequence\'s blocks need not be contiguous, and a table maps the sequence to its blocks, so memory is allocated on demand with little waste. The paper reports large memory savings and throughput gains over earlier systems; the figures I saw in secondary sources (a majority of KV memory wasted in older systems, and speedups of "up to" a couple of dozen times) are best-case numbers from the authors\' benchmarks that I could not verify, so read the paper (arXiv 2309.06180) and measure your own case. Paging also enables **sharing**: sequences that begin with the same tokens can point to the same blocks.',
        '**Prefix caching** uses that sharing across requests: if many requests start with the same long system prompt, few-shot examples or document, the engine keeps the computed KV blocks for that prefix and skips the prefill for it, cutting TTFT and compute. It works when the shared part is **identical and at the start**, which is the same prompt-structure advice as for provider-side prompt caching in the model-API lesson: put stable content first. Other techniques you will meet: **speculative decoding** (a small draft model proposes several tokens and the large model verifies them in one pass, speeding up decode without changing the output distribution when implemented correctly), **tensor parallelism** (splitting each layer across GPUs so that models too big for one GPU can be served), and **LoRA multiplexing** (serving many fine-tuned adapters over one base model, which the adaptation track set up).',
      ],
    },
    {
      heading: 'Quantisation, running a server and the build-versus-buy decision',
      paragraphs: [
        '**Quantisation** stores weights (and sometimes activations or the KV cache) in fewer bits. The previous lesson showed why that matters: less memory, so a model fits a smaller GPU or leaves more room for KV cache, and less data read per decode step, so faster tokens. Common formats, as I recall them (verify current support in your engine): **GPTQ** and **AWQ** are post-training methods that produce 4-bit weights with small quality loss, AWQ protecting the weight channels that matter most for activations; **GGUF** is the file format of llama.cpp with a family of quantisation levels (Q4, Q5, Q8 and so on) suited to CPUs and consumer GPUs; **FP8** (8-bit floating point) is supported on newer GPUs with hardware acceleration and generally preserves quality well; **bitsandbytes** 8-bit and 4-bit (as used in the QLoRA lesson) are convenient for experimentation. Typically 8-bit loses very little quality, 4-bit loses a little more, especially on reasoning, coding and non-English tasks, and 2- and 3-bit lose noticeably. **Do not trust a generic claim: test the quantised model on your golden set**, including long outputs and your languages, and compare cost and latency, as in the benchmark-literacy lesson.',
        'Running an engine is straightforward. With vLLM, a typical command starts an **OpenAI-compatible HTTP server** for a model from the Hugging Face Hub, so that existing client code needs only a different `base_url`. I am writing the command from memory of vLLM\'s interface; flag names change between versions, so check the current documentation. The compatible API means your application keeps its thin `LLM` interface from the model-API lesson, and you can switch between a hosted model and your own by configuration, which is a good way to compare quality and cost on the same evaluation set. Production serving also needs health checks, request timeouts, rate limits and authentication in front (a gateway or reverse proxy), GPU monitoring, autoscaling or capacity planning, and a plan for model updates.',
        '**Build versus buy.** Hosted APIs charge per token and make capacity, scaling and updates someone else\'s problem, with no upfront cost and the strongest models. Self-hosting an open model costs per GPU-hour, so its cost per token falls as **utilisation** rises, and it is attractive when volume is high and steady, when data cannot leave your environment (privacy or regulation), when you need a fine-tuned or specialised model, when latency must be tightly controlled, or when per-token API prices make a cheap task expensive. It is unattractive at low or spiky volume (idle GPUs cost money), when you need frontier capabilities that open models lack, or when you lack the operations capacity. Compute the **break-even**: `GPU cost per hour / tokens per hour at your realistic utilisation` against the API price per token, and include the engineering time, monitoring and redundancy that self-hosting needs. Prices change often, so the figures in the code below are placeholders for you to replace.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'serve_and_test.sh',
          code: `# 1) install and start an OpenAI-compatible server (flag names from memory: check 'vllm serve --help' for your version)
pip install vllm
vllm serve Qwen/Qwen2.5-7B-Instruct \\
  --max-model-len 8192 \\
  --gpu-memory-utilization 0.90 \\
  --enable-prefix-caching \\
  --port 8000

# 2) any OpenAI-style client can now talk to it (the model-API lesson's thin interface only needs a different base_url)
curl http://localhost:8000/v1/chat/completions -H "Content-Type: application/json" -d '{
  "model": "Qwen/Qwen2.5-7B-Instruct",
  "messages": [{"role": "user", "content": "Explain KV cache in one sentence."}],
  "max_tokens": 80
}'

# 3) the Python side: same code path as for a hosted provider
# from openai import OpenAI
# client = OpenAI(base_url="http://localhost:8000/v1", api_key="not-needed-locally")`,
        },
        {
          lang: 'python',
          file: 'breakeven.py',
          code: `def cost_per_million_tokens(gpu_usd_per_hour: float, gpus: int, tokens_per_second_per_gpu: float, utilisation: float) -> float:
    """Self-hosted cost per million OUTPUT tokens. Utilisation is the fraction of time the GPUs do useful work."""
    tokens_per_hour = tokens_per_second_per_gpu * gpus * 3600 * utilisation
    return gpu_usd_per_hour * gpus / tokens_per_hour * 1e6


# PLACEHOLDER numbers: replace with current GPU prices, your measured throughput and the API price you would pay
api_usd_per_m = 0.60
for util in (0.1, 0.3, 0.6):
    c = cost_per_million_tokens(gpu_usd_per_hour=2.0, gpus=1, tokens_per_second_per_gpu=2500, utilisation=util)
    verdict = "cheaper than the API" if c < api_usd_per_m else "MORE expensive than the API"
    print(f"utilisation {util:.0%}: self-hosted \${c:.2f} per M tokens, {verdict}")

# Engineering time, on-call, redundancy (at least two replicas for availability) and idle capacity usually matter more than the headline GPU price.`,
        },
      ],
      walkthrough: {
        title: 'Moving a classification workload from an API to a self-hosted model',
        steps: [
          '**Situation:** a marketplace classifies 40 million product listings a month with a hosted model, and the bill is growing. Privacy review also prefers not to send seller data outside the company. The team considers a self-hosted 8B-class open model.',
          '**Quality first.** On their labelled set of 600 listings (kept out of any fine-tuning), the hosted model scores 94.1% and the open model with the same prompt scores 90.3%. A LoRA fine-tune on 6,000 labelled listings (adaptation track) lifts it to 93.4%, within their 1-point tolerance on the hard-gate categories.',
          '**Quantisation test.** The FP8 version scores 93.2% and the 4-bit AWQ version 91.9%, below tolerance on two categories, so they choose FP8 and note that 4-bit would double concurrency but fails their gate.',
          '**Throughput.** They serve with vLLM, prefix caching on (every request starts with the same 700-token instruction block) and a load test replaying real listing lengths. One GPU sustains about 60 requests per second at p95 latency under 400 ms, since inputs are short and outputs are a single label.',
          '**Economics.** At 40 million requests a month (about 15 per second on average, with peaks of 50), two GPUs with a replica for availability handle peak load. Their measured utilisation averages 28%, so cost per million requests is only moderately lower than the API, and the saving comes mainly from avoiding per-token fees on a high steady volume. After adding engineering time they estimate break-even at about nine months.',
          '**Decision:** proceed in stages: route 10% of traffic to the self-hosted model, compare outputs with the API on live data using the golden set and a sampled review, keep the API as a fallback behind the same interface, and revisit the numbers each quarter as API prices and open models change.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Utilisation decides the economics',
        body: 'A GPU costs the same whether it is busy or idle. Self-hosting beats per-token pricing only at sustained, high utilisation. Measure real throughput with your own request shapes before comparing prices.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read the vLLM repository ([GitHub](https://github.com/vllm-project/vllm), verified to exist) and its documentation for the current features and flags, and the PagedAttention paper (arXiv 2309.06180, cited from a secondary source; read it directly). The Runpod introduction to vLLM and PagedAttention is a readable explainer (located by search, not fetched). For quantisation, the AutoAWQ, GPTQ and llama.cpp documentation describe the formats (named from memory, so verify). Hugging Face\'s TGI documentation and SGLang\'s repository are alternatives to evaluate. Nothing in this lesson replaces benchmarking an engine on your hardware and prompts.',
      ],
    },
  ],
  takeaways: [
    'A serving engine turns bandwidth-bound decoding into high throughput by batching many requests and managing the KV cache.',
    'Continuous batching schedules per decode step so finished slots are refilled immediately; chunked prefill keeps long prompts from stalling streams.',
    'PagedAttention stores the KV cache in non-contiguous blocks, reducing fragmentation and enabling sharing; prefix caching reuses an identical shared prompt prefix.',
    'Quantisation (GPTQ, AWQ, GGUF, FP8) saves memory and speeds decode at some quality cost; test on your own golden set.',
    'An OpenAI-compatible server lets your application switch between hosted and self-hosted models by configuration.',
    'Self-hosting pays off at high, steady utilisation or for privacy and customisation needs; compute break-even with measured throughput and engineering costs.',
  ],
  recall: [
    {
      prompt: 'What problem does continuous batching solve?',
      answer: 'In static batching short requests wait for the longest and slots sit idle; continuous batching refills a slot at every decode step so the batch stays full.',
    },
    {
      prompt: 'What does PagedAttention do?',
      answer: 'It stores the KV cache in fixed-size blocks that need not be contiguous, mapped by a table, which cuts fragmentation, allows on-demand allocation and lets sequences share blocks.',
    },
    {
      prompt: 'When does prefix caching help?',
      answer: 'When many requests start with the same long, identical prefix such as a system prompt or document, so its KV blocks are reused and prefill is skipped.',
    },
    {
      prompt: 'Why test a quantised model on your own data?',
      answer: 'Quality loss varies by task, language and output length, so only your golden set shows whether 8-bit or 4-bit meets your quality gates.',
    },
    {
      prompt: 'What determines whether self-hosting is cheaper than an API?',
      answer: 'Sustained utilisation and measured throughput against GPU cost, plus engineering, monitoring and redundancy costs, compared with the per-token price.',
    },
  ],
  exercises: [
    {
      title: 'Serve a small model and load-test it',
      prompt:
        '(1) Start an OpenAI-compatible server for a small open model (a 1B to 8B model on a rented GPU, or a small model with llama.cpp or Ollama on a laptop). (2) Point your thin `LLM` client at it and run your golden set. (3) Write a load test that replays 200 realistic requests at concurrency 1, 8 and 32 and records TTFT, tokens per second per user, total tokens per second and p95 latency. (4) Compare two quantisation levels on quality (golden set) and speed. (5) Turn on prefix caching with a shared prompt prefix and measure TTFT before and after. (6) Compute break-even against an API price using your measured throughput and an honest utilisation assumption.',
      hints: [
        'Use streaming to measure time to first token precisely.',
        'Replay realistic prompt and output lengths, not a single fixed prompt.',
        'Warm the server before measuring and report medians and p95s.',
        'Keep the same sampling parameters for every configuration you compare.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'loadtest.py',
          code: `import statistics
import time
from concurrent.futures import ThreadPoolExecutor

from openai import OpenAI                                       # works against any OpenAI-compatible server

client = OpenAI(base_url="http://localhost:8000/v1", api_key="local")


def one_request(prompt: str, model: str, max_tokens: int = 200) -> dict:
    t0 = time.perf_counter()
    first, n = None, 0
    stream = client.chat.completions.create(model=model, messages=[{"role": "user", "content": prompt}],
                                            max_tokens=max_tokens, stream=True)
    for chunk in stream:
        if chunk.choices and chunk.choices[0].delta.content:
            n += 1                                              # roughly one token per chunk
            if first is None:
                first = time.perf_counter() - t0                # time to first token
    total = time.perf_counter() - t0
    return {"ttft": first or total, "tokens": n, "total_s": total}


def run(prompts, model, concurrency):
    t0 = time.perf_counter()
    with ThreadPoolExecutor(max_workers=concurrency) as pool:
        rs = list(pool.map(lambda p: one_request(p, model), prompts))
    wall = time.perf_counter() - t0
    ttfts = sorted(r["ttft"] for r in rs)
    return {"concurrency": concurrency,
            "p50_ttft": round(statistics.median(ttfts), 3),
            "p95_ttft": round(ttfts[int(0.95 * len(ttfts)) - 1], 3),
            "total_tokens_per_s": round(sum(r["tokens"] for r in rs) / wall, 1)}

# for c in (1, 8, 32): print(run(realistic_prompts, "Qwen/Qwen2.5-7B-Instruct", c))`,
        },
      ],
      explanation:
        'Streaming gives TTFT, and sweeping concurrency shows the throughput-versus-latency trade-off that batching creates. Using the same prompts and settings for each configuration keeps comparisons fair.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A self-hosted OpenAI-compatible endpoint, a concurrency sweep with TTFT and throughput numbers, a quantisation comparison on your golden set, a prefix-caching measurement and a break-even note.',
    minutes: 150,
    steps: [
      'Start the server for a small open model and verify it with curl and with your thin client.',
      'Run your golden set against it and record quality, then against a quantised variant and compare.',
      'Run the load test at three concurrency levels with realistic lengths and tabulate TTFT, p95 and total tokens per second.',
      'Enable prefix caching with a long shared prefix and report the change in TTFT.',
      'Write the build-versus-buy note with measured throughput, an honest utilisation figure and the assumptions you would revisit.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What is the main advantage of continuous batching over static batching?',
      [
        'Finished slots are refilled at once, so the batch stays full',
        'Every request in a batch is forced to finish at the same moment',
        'Weights are loaded again from disk for every request in the batch',
        'The KV cache is removed, so memory is no longer a constraint',
      ],
      0,
      'Scheduling at each decode step lets new requests join as soon as others finish, raising utilisation and cutting waiting time.',
    ),
    q(
      undefined,
      'What problem does PagedAttention address?',
      [
        'Wasted KV-cache memory from contiguous allocation and fragmentation',
        'The inability of GPUs to run attention on sequences longer than 512 tokens',
        'The need to retrain a model whenever the prompt changes at all',
        'The cost of tokenising the text before it reaches the model',
      ],
      0,
      'Block-based allocation avoids reserving large contiguous regions, so more sequences fit and blocks can be shared.',
    ),
    q(
      'Which is better',
      'Every request begins with the same 2,000-token instruction block. How can a self-hosted engine reduce time to first token?',
      [
        'Enable prefix caching and keep the shared block first and unchanged',
        'Put the shared block at the end of each prompt so it varies less',
        'Change a few words of the instruction in every request to test it',
        'Disable batching so that each request is processed completely alone',
      ],
      0,
      'Prefix caching reuses the computed KV blocks for an identical starting prefix, so prefill for that part is skipped.',
    ),
    q(
      'Spot the bug',
      'A team compares self-hosting cost using the GPU\'s peak throughput from a benchmark and assumes 100 percent utilisation. Their real traffic is spiky. What is wrong?',
      [
        'Real cost uses measured throughput and utilisation, far below peak',
        'GPUs cost nothing when idle, so utilisation does not affect the comparison',
        'Peak throughput is always below real throughput, so the estimate is too high',
        'API prices are fixed by law, so no comparison with them is needed',
      ],
      0,
      'Idle GPUs still cost money. With spiky traffic, effective cost per token can be several times higher than the peak-based figure.',
      `cost_per_m = gpu_usd_per_hour / (peak_tokens_per_s * 3600) * 1e6`,
    ),
    q(
      undefined,
      'A 4-bit quantised model is faster and smaller but loses quality on your hardest categories. What should you do?',
      [
        'Compare 8-bit or FP8 on your golden set and pick what meets your gates',
        'Use it anyway, since a published average score says that the loss is small',
        'Reject all quantisation, since every quantised model is unusable in production',
        'Retrain the base model from scratch before comparing any quantisation levels',
      ],
      0,
      'Quality loss is task-specific. Your own gates decide which precision is acceptable, trading cost against accuracy.',
    ),
    q(
      undefined,
      'Why is an OpenAI-compatible server useful for your application design?',
      [
        'Clients can switch between hosted and self-hosted by changing the base URL',
        'It guarantees that the open model will give the same answers as a hosted model',
        'It removes the need for authentication, timeouts or rate limits in front of it',
        'It makes the server run on CPUs as fast as on the largest data-centre GPUs',
      ],
      0,
      'A compatible API keeps your integration stable, so you can compare models and fall back without rewriting application code.',
    ),
  ],
};
