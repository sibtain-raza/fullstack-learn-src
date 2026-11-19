import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const costLatencyControl: LessonSource = {
  id: 'aip-cost-latency-control',
  title: 'Controlling cost and latency: caching, routing, batching, streaming and gateways',
  level: 'Advanced',
  summary:
    'A practical toolkit for making an LLM feature cheaper and faster without breaking quality: finding where tokens and time go, shortening prompts and outputs, prompt caching and semantic caching, model routing and cascades, batch APIs, streaming and parallel calls, a gateway for limits and fallbacks, and the discipline of checking every optimisation against the golden set.',
  objectives: [
    'Break down cost and latency per request using traces and find the largest contributors',
    'Apply the main levers (shorter context, output limits, caching, routing, batching, streaming, parallelism) and know their risks',
    'Design a model router or cascade and validate that it keeps quality above the gate',
    'Set up a gateway with budgets, rate limits, retries and fallbacks, and verify each optimisation with evals',
  ],
  sections: [
    {
      heading: 'Measure first: where do the tokens and seconds go?',
      paragraphs: [
        'Optimisation without measurement tends to polish the wrong part. The traces from the previous lesson show, per request and per step, the input and output tokens, the latency and the cost, so start by drawing the **cost and latency budget** of your busiest route: perhaps 6,000 input tokens (a 700-token instruction block, 4,500 tokens of retrieved context, 800 tokens of history), 300 output tokens, one retrieval call of 80 ms, one rerank of 150 ms and one model call of 2.4 seconds, of which 0.6 seconds is time to first token. The arithmetic from the model-API lesson turns that into dollars: input and output tokens times their prices, times daily volume. Usually a **few levers dominate**: the retrieved context (the largest input), the output length (which dominates generation time because tokens are produced one by one), the number of sequential model calls in a chain, and the choice of model tier.',
        'Latency has two components that users feel differently. **Time to first token (TTFT)** depends on queueing, network and prefill, which grows with prompt length (the inference-arithmetic lesson). **Generation time** is roughly output tokens divided by decode speed. For chat-style interfaces, TTFT and streaming matter most, since a reply that starts in 400 ms and streams at reading speed feels fast even if it takes six seconds to finish. For background jobs and APIs, total time and throughput matter and streaming does not. Define a **target for each route** (for example, p95 TTFT under 1.2 seconds, p95 total under 6 seconds, cost under 0.8 cents per request) before optimising, so that you know when to stop.',
        'Keep one rule above all the techniques: **every optimisation is a change that can lower quality**, so it passes through the same golden set and CI gate as any other change, with cost and latency recorded beside quality. A trimmed prompt that saves 30% but fails the hard-gate cases is not an optimisation. The sections below list the levers roughly in order of how often they pay off and how little risk they carry.',
      ],
    },
    {
      heading: 'The levers: less, cached, cheaper, parallel',
      paragraphs: [
        '**Send less.** Retrieve fewer, better passages (rerank and keep 4 instead of 10, the retrieval lessons), compress or summarise history (the context-engineering lesson), remove boilerplate from instructions, and send only the fields a tool needs. **Ask for less.** Set `max_tokens`, request concise formats (a label and a one-sentence reason instead of an essay), use structured output with short field names and avoid asking the model to repeat the input. Output tokens usually cost several times as much as input tokens per token and dominate latency, so trimming output often beats trimming input. Reasoning models add hidden thinking tokens that are billed and slow things down, so use them only where the task needs reasoning and cap their budget where the provider allows.',
        '**Cache.** **Provider prompt caching** reuses the processed prefix of a repeated prompt at a lower price and lower latency, if you put stable content (instructions, tool definitions, documents) first and variable content last; conditions and prices vary by provider, so read the current documentation (Anthropic\'s cookbook folders on cost and latency optimisation were verified to exist in this research and are a good starting point). **Self-hosted prefix caching** does the same in your own engine. **Response caching** stores the full answer for an identical request (key it by a hash of model, parameters and messages), which is safe for deterministic, non-personalised queries such as classification of the same text. **Semantic caching** returns a stored answer for a question whose embedding is close to a previous one; it can save a great deal on repetitive traffic (FAQs) but risks serving a wrong answer for a question that is similar yet different ("refund for sale items" versus "refund for regular items"), so use a high similarity threshold, restrict it to low-risk routes, scope the cache by user permissions and tenant, expire entries when documents change, and measure the wrong-hit rate on your golden set.',
        '**Route to the cheapest model that passes.** Models come in tiers: a small model costs a fraction of a large one and is often good enough for classification, extraction, rewriting and simple questions. A **router** picks the tier per request, using rules (the route or intent), a small classifier, or the request\'s features (length, presence of code or numbers). A **cascade** tries the small model first and escalates to the large one when a confidence signal is weak: the small model\'s own stated uncertainty, a failed validation, a low judge score, or disagreement between samples. Both save money only if the cheap path handles most traffic with quality above the gate, so measure the **fraction escalated** and the **quality of the combined system** on the golden set, including the hard cases, and watch for the router itself failing silently (sending hard questions to the small model). **Batch APIs**, offered by several providers at a discount for work that can wait (typically results within hours), suit nightly evaluations, bulk classification and embedding jobs.',
        '**Reduce waiting.** **Stream** responses to improve perceived latency (and handle mid-stream failures). **Parallelise independent calls** (retrieval and a guardrail check at once, several sub-questions, the same prompt on several documents) with bounded concurrency under rate limits; remember that a sequential chain of four calls pays four times the TTFT, so combine steps where one well-designed call can do the job, or run cheap pre-steps (classification, query rewriting) on a small, fast model. **Speculative or optimistic execution** starts likely next steps early (prefetching documents the user is likely to open). Keep the **connection pool warm** and deploy close to the provider\'s region, since network round trips add up in multi-call flows. For self-hosted models, the serving lesson\'s tools (continuous batching, prefix caching, quantisation, speculative decoding) apply.',
      ],
      code: [
        {
          lang: 'python',
          file: 'router_cache.py',
          code: `import hashlib
import json


class ResponseCache:
    """Exact-match cache: safe for deterministic, non-personalised requests. Key covers EVERYTHING that changes the output."""
    def __init__(self):
        self.store, self.hits, self.misses = {}, 0, 0
    def key(self, model: str, params: dict, messages: list[dict]) -> str:
        return hashlib.sha256(json.dumps([model, params, messages], sort_keys=True).encode()).hexdigest()
    def get_or_call(self, model, params, messages, call):
        k = self.key(model, params, messages)
        if k in self.store:
            self.hits += 1
            return self.store[k]
        self.misses += 1
        self.store[k] = call()
        return self.store[k]


def cascade(small, large, messages, validate, min_conf: float = 0.7):
    """Try the cheap model first; escalate when validation fails or confidence is low. Returns (answer, tier_used)."""
    r = small(messages)
    if validate(r["text"]) and r.get("confidence", 1.0) >= min_conf:
        return r["text"], "small"
    return large(messages)["text"], "large"                      # escalation: you pay for both calls, so measure the escalation rate


def blended_cost(p_small_ok: float, cost_small: float, cost_large: float) -> float:
    """Expected cost per request: always pay the small call; pay the large call too when the small answer is rejected."""
    return cost_small + (1 - p_small_ok) * cost_large


# illustrative per-request costs in dollars: small 0.0004, large 0.011
for p in (0.5, 0.7, 0.9):
    print(f"small handles {p:.0%}: blended \${blended_cost(p, 0.0004, 0.011):.4f} vs always-large \${0.011:.4f}")
# Savings are real only if (a) the validator/confidence check is reliable and (b) combined quality stays above the gate on the golden set.`,
        },
        {
          lang: 'python',
          file: 'gateway.py',
          code: `import time


class Gateway:
    """One choke point for model calls: budgets, rate limits, retries and fallbacks live here, not scattered through the app."""
    def __init__(self, primary, fallback, daily_budget_usd: float, max_rpm: int):
        self.primary, self.fallback = primary, fallback
        self.budget, self.spent = daily_budget_usd, 0.0
        self.max_rpm, self.window = max_rpm, []

    def call(self, messages, *, route: str, est_cost_usd: float):
        now = time.time()
        self.window = [t for t in self.window if now - t < 60]
        if len(self.window) >= self.max_rpm:
            raise RuntimeError("rate limit: shed load or queue")           # protects both the provider quota and your wallet
        if self.spent + est_cost_usd > self.budget:
            raise RuntimeError("daily budget exhausted: degrade gracefully")
        self.window.append(now)
        try:
            out = self.primary(messages)
        except Exception:                                                 # provider outage or timeout: switch to the fallback model
            out = self.fallback(messages)
        self.spent += est_cost_usd
        return out`,
        },
      ],
      walkthrough: {
        title: 'Halving the cost of a support copilot without losing quality',
        steps: [
          '**Baseline:** 30,000 requests a day at an average of 6,000 input and 320 output tokens on a large model, costing about 0.9 cents per request (270 dollars a day). The golden set scores 88% overall with all hard gates passing, and p95 TTFT is 1.9 seconds, above the 1.2 second target.',
          '**Trace review:** 73% of input tokens are retrieved passages, 12% are the instruction block and 15% history. Average output is 320 tokens, but half of the answers contain a restated question and a closing paragraph that the product does not need.',
          '**Change 1: retrieval.** Rerank and keep 4 passages instead of 10. Average input falls from 6,000 to 3,300 tokens. The golden set stays at 88% (retrieval recall at 4 is unchanged for 96% of cases), and TTFT drops to 1.3 seconds.',
          '**Change 2: output and caching.** Ask for a direct answer with no restatement (average output 190 tokens) and put the instruction block first so that the provider\'s prompt caching applies to the 700-token prefix. Cost falls by another 25%, quality unchanged.',
          '**Change 3: routing.** A small classifier sends the 55% of requests that are simple FAQ-type questions to a smaller, cheaper model, with cascade-to-large when validation fails. On the golden set the combined quality is 87.4%, inside the 1-point tolerance, and the hard-gate cases all go to the large model by rule. 11% of small-model answers escalate, so the blended saving is smaller than the list-price ratio suggests.',
          '**Result:** cost per request falls from 0.9 to 0.40 cents (about 55%) and p95 TTFT to 1.05 seconds. The team records each step in a table with quality, cost and latency, adds a budget alert and a daily check of the escalation rate, and sets a reminder to repeat the exercise when prices or models change.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Cheap and wrong is not cheaper',
        body: 'Run each optimisation through the golden set and hard gates. A saving that quietly lowers quality on the hard cases just moves the cost to support tickets and lost trust.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The `claude-cookbooks` repository has cost-optimisation and latency-optimisation folders (verified to exist in this research; read their current contents), and Anthropic\'s contextual-retrieval post reports how prompt caching changed the cost of a large preprocessing job (read in full). LiteLLM is a widely used open-source gateway and proxy for many providers, and Portkey and similar products offer hosted gateways (named from memory and not verified, so check their current licences and features). Each provider\'s documentation covers its own caching, batch and rate-limit rules, which change often. Chip Huyen\'s *AI Engineering* (paid, not read here) covers inference optimisation in depth.',
      ],
    },
  ],
  takeaways: [
    'Draw the cost and latency budget of your busiest route from traces; a few levers (context size, output length, sequential calls, model tier) usually dominate.',
    'Optimise for TTFT and streaming in interactive flows, and for throughput and total time in background jobs; set targets before you start.',
    'Send less (rerank, trim history), ask for less (max tokens, concise formats), and cache stable prefixes; use semantic caching only on low-risk routes with a high threshold.',
    'Route or cascade to cheaper models only when the cheap path handles most traffic and combined quality stays above the gate; track the escalation rate.',
    'Use batch APIs for non-urgent work, stream and parallelise independent calls, and combine sequential steps where possible.',
    'Centralise budgets, rate limits, retries and fallbacks in a gateway, and verify every optimisation against the golden set.',
  ],
  recall: [
    {
      prompt: 'Which levers usually dominate LLM cost and latency?',
      answer: 'Retrieved context size, output length, the number of sequential model calls and the model tier chosen.',
    },
    {
      prompt: 'What is the difference between prompt caching and semantic caching?',
      answer: 'Prompt caching reuses the processed prefix of an identical prompt prefix; semantic caching returns a stored answer for a similar question, which is cheaper but can be wrong.',
    },
    {
      prompt: 'How does a model cascade work?',
      answer: 'Try a small model first and escalate to a larger one when validation fails or confidence is low, then measure the escalation rate and combined quality.',
    },
    {
      prompt: 'Why can trimming output beat trimming input?',
      answer: 'Output tokens cost more per token and are generated sequentially, so they dominate generation latency.',
    },
    {
      prompt: 'Why check each optimisation against the golden set?',
      answer: 'Every optimisation can reduce quality, especially on hard cases, so savings count only if hard gates and overall quality still pass.',
    },
  ],
  exercises: [
    {
      title: 'Cut cost and latency on your own pipeline, with evidence',
      prompt:
        '(1) From traces, produce the token and latency budget of your main route and rank the contributors. (2) Set cost and latency targets. (3) Apply three optimisations in order of expected gain (for example, fewer passages after reranking, an output-length change, prompt prefix reorganisation or a router). (4) After each change, run the golden set and record quality, hard-gate status, cost per request and p95 latency in a table. (5) Implement a cascade with a validator and report the escalation rate and blended cost. (6) Add a gateway with a daily budget and a rate limit, and test that it refuses calls after the budget is spent.',
      hints: [
        'Change one thing at a time so that you can attribute the effect.',
        'Use the same golden set and settings for every run.',
        'Report the escalation rate next to the blended cost, since cost depends on it.',
        'Use a fake model in the gateway test so that no real calls are made.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_gateway.py',
          code: `from gateway import Gateway

import pytest

def test_budget_is_enforced():
    gw = Gateway(primary=lambda m: "ok", fallback=lambda m: "fallback", daily_budget_usd=0.02, max_rpm=100)
    assert gw.call([{"role": "user", "content": "hi"}], route="faq", est_cost_usd=0.01) == "ok"
    assert gw.call([{"role": "user", "content": "hi"}], route="faq", est_cost_usd=0.01) == "ok"
    with pytest.raises(RuntimeError):
        gw.call([{"role": "user", "content": "hi"}], route="faq", est_cost_usd=0.01)      # third call exceeds the budget

def test_fallback_on_provider_error():
    def broken(m): raise TimeoutError()
    gw = Gateway(primary=broken, fallback=lambda m: "fallback", daily_budget_usd=1.0, max_rpm=100)
    assert gw.call([{"role": "user", "content": "hi"}], route="faq", est_cost_usd=0.001) == "fallback"`,
        },
      ],
      explanation:
        'The gateway enforces policy in code and is tested with fakes. The optimisation table is the evidence: each row shows that a saving did not cost quality.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A documented cost and latency reduction of at least 30 percent on your own pipeline, with a per-change table of quality, cost and latency, a cascade with a measured escalation rate and a tested budget-enforcing gateway.',
    minutes: 150,
    steps: [
      'Compute the budget of tokens, latency and cost per step from your traces and set targets.',
      'Apply three single-variable optimisations, running the golden set after each and recording the results.',
      'Implement the cascade and report the escalation rate, blended cost and combined quality.',
      'Build the gateway with a daily budget, rate limit, retries and a fallback, and test it with fakes.',
      'Write a one-page summary of what worked, what hurt quality and what you would revisit when prices change.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A small model costs 0.0004 dollars per request and a large one 0.011. The small model\'s answer is accepted 70% of the time. What is the blended cost per request?',
      [
        'About 0.0037 dollars',
        'About 0.0004 dollars',
        'About 0.0077 dollars',
        'About 0.0110 dollars',
      ],
      0,
      'The small call is always paid, and 30% of requests also pay for the large call: 0.0004 + 0.3 × 0.011 = 0.0037.',
      `print(0.0004 + (1 - 0.7) * 0.011)`,
    ),
    q(
      undefined,
      'Which change most directly reduces both cost and generation time for a verbose assistant?',
      [
        'Asking for concise answers and setting a max token limit',
        'Raising the temperature so that responses become more varied',
        'Adding more examples to the prompt to teach a longer style',
        'Disabling streaming so that the answer arrives all at once',
      ],
      0,
      'Output tokens cost more and are generated one at a time, so shorter outputs cut cost and time.',
    ),
    q(
      'Spot the bug',
      'A semantic cache returns an answer about regular-item refunds for a question about sale-item refunds, because the questions are 0.94 similar. What is the problem?',
      [
        'The similarity threshold is too loose for a high-risk distinction',
        'The cache stores too few answers to cover the question types',
        'The embeddings are too short to represent a refund policy at all',
        'The cache key includes the model name, which blocks near matches',
      ],
      0,
      'Similar is not identical. Use a high threshold, limit semantic caching to low-risk routes and measure the wrong-hit rate.',
      `if cosine(embed(q), cached_embedding) > 0.90:\n    return cached_answer`,
    ),
    q(
      'Which is better',
      'You want to cut cost with a router that sends easy questions to a small model. What must you verify before shipping?',
      [
        'Combined quality on the golden set, hard gates and the escalation rate',
        'That the small model has the shortest name among the available models',
        'That the router runs on the same GPU as the large model does',
        'That the cheaper model was released more recently than the larger one',
      ],
      0,
      'A router saves money only when the cheap path is good enough. Quality, hard gates and escalation rate show whether it is.',
    ),
    q(
      undefined,
      'For which workload are batch APIs a good fit?',
      [
        'Nightly bulk classification where results can wait for hours',
        'A live chat where users expect the first word in under a second',
        'A voice assistant that must respond in real time to a caller',
        'A payment confirmation that blocks the checkout until it returns',
      ],
      0,
      'Batch APIs trade latency for a discount, so they suit work that is not interactive.',
    ),
    q(
      undefined,
      'Why centralise rate limits, budgets and fallbacks in a gateway?',
      [
        'One place enforces policy, so applications cannot bypass or duplicate it',
        'It makes every model call faster by removing the network round trip',
        'It lets every application use a different budget with no oversight',
        'It removes the need to measure cost, as the gateway sets prices',
      ],
      0,
      'A choke point makes budgets, limits, retries and failover consistent and auditable across the whole product.',
    ),
  ],
};
