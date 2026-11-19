import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const modelApis: LessonSource = {
  id: 'aip-model-apis',
  title: 'Calling model APIs: messages, streaming, structured output, retries and cost',
  level: 'Intermediate',
  summary:
    'The engineering of the call itself: the message and role model, key parameters, streaming, getting structured output you can trust (schema, validation and repair), timeouts and retries with backoff, rate limits and concurrency, prompt caching, token cost arithmetic, and how to keep your code testable with a thin client interface and a fake model.',
  objectives: [
    'Structure a request with system, user and assistant messages, and choose key parameters',
    'Get structured output reliably with a schema, validation and a bounded repair loop',
    'Handle timeouts, rate limits and transient errors with exponential backoff and jitter',
    'Estimate cost and latency, use caching and streaming, and write tests that never call a real model',
  ],
  sections: [
    {
      heading: 'The shape of a model call',
      paragraphs: [
        'Almost every provider exposes the same idea: you send a **list of messages** and receive a message back. Each message has a **role** (`system` for instructions that frame the whole conversation, `user` for what the person says, `assistant` for what the model said earlier) and content. The model is **stateless**: it remembers nothing between calls, so a conversation is just you re-sending the whole history each time (which is why a long chat gets more expensive per turn). Details differ between providers (some take the system prompt as a separate field, content may be a list of typed blocks for text, images and tool calls, and the model names change often), but if you keep your own code behind a **thin interface** of the form `complete(messages, **options) -> text`, switching providers or models becomes a small change, and your tests can use a fake implementation.',
        'The parameters that matter are few. **`max_tokens`** (the cap on output length) bounds cost and latency and prevents runaway generation; set it deliberately, since too low truncates answers mid-sentence and the response reports why it stopped (a stop reason such as "length" versus "end of turn" that you should check). **`temperature`** (and `top_p`) control randomness as in the GPT lesson: use a low value (0 to 0.3) for extraction, classification and code, and a higher one for creative text; note that even temperature 0 is not guaranteed to be bit-for-bit deterministic across calls on every provider. **Stop sequences** end generation on a marker you choose. **Streaming** returns tokens as they are produced, which makes a chat interface feel responsive (the time to first token matters more to users than total time), at the cost of more complicated error handling because a stream can fail midway.',
        'Treat the model as a **slow, expensive, occasionally failing, non-deterministic remote service**, because that is what it is. That framing gives you the right habits: set timeouts, retry transient failures, validate every response before trusting it, log requests and responses (with care for personal data), measure latency and cost per call, and never put an API key in client-side code or in a repository. Keep keys in environment variables or a secrets manager, and route calls through your own backend, which is also where you enforce per-user limits and logging.',
      ],
      code: [
        {
          lang: 'python',
          file: 'client.py',
          code: `from dataclasses import dataclass
from typing import Protocol


@dataclass
class Completion:
    text: str
    input_tokens: int
    output_tokens: int
    stop_reason: str                       # "end_turn" vs "length": a truncated answer is a bug to detect, not to display


class LLM(Protocol):
    """The ONLY thing the rest of your code knows about models. Swap providers or fake it in tests."""
    def complete(self, messages: list[dict], *, max_tokens: int = 512, temperature: float = 0.0) -> Completion: ...


class FakeLLM:
    """Deterministic stand-in for tests: replies from a script, records what it was sent."""
    def __init__(self, replies: list[str]):
        self.replies, self.calls = list(replies), []
    def complete(self, messages, *, max_tokens=512, temperature=0.0) -> Completion:
        self.calls.append(messages)
        text = self.replies.pop(0)
        return Completion(text, input_tokens=sum(len(m["content"].split()) for m in messages), output_tokens=len(text.split()), stop_reason="end_turn")


messages = [
    {"role": "system", "content": "You are a concise assistant."},
    {"role": "user", "content": "Name three uses of embeddings."},
]
llm: LLM = FakeLLM(["Search, clustering, recommendations."])
reply = llm.complete(messages, max_tokens=100, temperature=0.2)
messages.append({"role": "assistant", "content": reply.text})      # the model is stateless: YOU keep the history and resend it
messages.append({"role": "user", "content": "Which is cheapest to build?"})

# a real client would implement the same interface, e.g.
# class AnthropicLLM / OpenAILLM: build the provider request, call it with a timeout, map the response to Completion`,
        },
      ],
    },
    {
      heading: 'Structured output you can trust',
      paragraphs: [
        'Free text is hard to use in software, so most applications need the model to return **structured data**: a classification label, extracted fields, a list of actions. There is a ladder of techniques, from weakest to strongest guarantee. **Ask in the prompt** ("reply with JSON of this shape"): works most of the time and fails unpredictably (extra prose, a missing field, a trailing comma). **JSON mode** or **structured outputs** with a supplied **JSON Schema**, offered by several providers, constrain decoding so that the output conforms to the schema, which removes most format errors (check your provider\'s documentation for what is supported, since schema features and guarantees vary). **Tool or function calling** achieves a similar result by having the model emit arguments for a declared function. Whatever the guarantee, **validate on your side**: parse the text, validate it against a **pydantic** model (types, ranges, enums, required fields), and treat a failure as an expected event, not an exception that can never happen.',
        'The standard robust pattern is **validate, then repair, with a bound**. Parse and validate; if it fails, send the model its own output plus the **validation error message** and ask for a corrected version; allow one or two retries, then fall back (a default value, a human review queue, an error to the caller). The error message is the useful part: "field `priority` must be one of low, medium, high, got `urgent`" fixes most failures in one round. Also validate **semantics** that a schema cannot express (a date is not in the future, an amount is positive, a referenced id exists in your database), because a perfectly formatted answer can still be wrong or invented.',
        'Design schemas for the model\'s sake. Use **enums** instead of free strings for categories, include a short **description** on each field (models read them), keep objects shallow, make "unknown" an explicit option (`null` or a `"unknown"` enum value) so that the model need not invent an answer, and put **reasoning before the answer** when accuracy matters (a `reasoning` field first, then the `label`), because generation is left to right and a label chosen before any thinking cannot benefit from it. Keep the output small: every output token costs money and time.',
      ],
      code: [
        {
          lang: 'python',
          file: 'structured.py',
          code: `import json
from enum import Enum
from pydantic import BaseModel, Field, ValidationError


class Priority(str, Enum):
    low = "low"
    medium = "medium"
    high = "high"


class Ticket(BaseModel):
    reasoning: str = Field(description="One or two sentences explaining the choice, written BEFORE the label.")
    category: str = Field(description="One of: billing, bug, how_to, other.")
    priority: Priority
    needs_human: bool = Field(description="True if the message is angry, legal, or about safety.")


def extract_ticket(llm, text: str, max_repairs: int = 2) -> Ticket | None:
    schema = json.dumps(Ticket.model_json_schema())
    messages = [
        {"role": "system", "content": f"Classify the support message. Reply with ONLY JSON matching this schema:\\n{schema}"},
        {"role": "user", "content": text},
    ]
    for attempt in range(max_repairs + 1):
        out = llm.complete(messages, max_tokens=300, temperature=0.0).text
        try:
            return Ticket.model_validate_json(out)                          # types, enum values, required fields
        except ValidationError as e:                                         # an EXPECTED event: repair with the error message
            messages += [{"role": "assistant", "content": out},
                         {"role": "user", "content": f"That JSON was invalid: {e.errors()[0]['msg']} at {e.errors()[0]['loc']}. Reply with corrected JSON only."}]
    return None                                                              # bounded: fall back to a human queue, never loop forever


# test without a real model: the first reply is wrong, the second is repaired
from client import FakeLLM
fake = FakeLLM([
    '{"reasoning": "refund request", "category": "billing", "priority": "urgent", "needs_human": false}',   # 'urgent' is not allowed
    '{"reasoning": "refund request", "category": "billing", "priority": "high", "needs_human": false}',
])
print(extract_ticket(fake, "I was charged twice, please refund me today"))`,
        },
      ],
    },
    {
      heading: 'Reliability, cost and testing',
      paragraphs: [
        '**Retries with backoff.** Provider calls fail for transient reasons (timeouts, overload errors, rate limits with HTTP 429, occasional 5xx responses), and the right response is to retry with **exponential backoff and jitter**: wait about `base × 2^attempt` seconds with a random factor so that many clients do not retry in lockstep, honour a `Retry-After` header when given, and cap the number of attempts. Do not retry errors that will not change (an invalid request, an authentication failure, a content-policy refusal). Put a **timeout** on every call (a connect timeout and an overall read timeout) and decide in advance what the user sees when the call fails. For concurrent workloads, bound concurrency with a semaphore (as in the Python lesson) to stay under rate limits, and queue the rest. Use **idempotency** in your own code for operations that follow a model call (do not send the email twice because you retried the call that produced it).',
        '**Cost and latency** are first-class design constraints. Providers bill per token, usually at a lower price for input than for output, with output tokens also dominating latency (they are generated one at a time). The cost of a call is `input_tokens × price_in + output_tokens × price_out`, and for a conversation it grows with every turn because the whole history is re-sent. The main levers are: **shorter prompts** (cut boilerplate, retrieve only what is needed), **shorter outputs** (ask for concise answers, set `max_tokens`, request compact formats), a **smaller model** for easy steps (route by difficulty), **caching**, and **batch APIs** for non-urgent work, which some providers offer at a discount. **Prompt caching** lets a provider reuse the processing of a long, repeated prompt prefix (a system prompt, a document, tool definitions) across calls at a reduced input price and lower latency; the conditions (minimum prefix length, cache lifetime, price multipliers, whether you must mark cache breakpoints) are provider-specific and change, so read the current documentation and structure prompts with the stable content first and the variable content last. Anthropic\'s published contextual-retrieval post reports that prompt caching brought the one-time cost of contextualising a document corpus to about \$1.02 per million document tokens (a figure from that post as read in the research for this path; it depends on prices current when it was written).',
        '**Testing.** You cannot unit-test a model, but you can test everything around it. Keep the model behind an interface and use a **fake** that returns scripted replies, as above, to test parsing, validation, repair loops, fallbacks, retry logic and prompt construction (assert on the messages sent). Record real responses once as **fixtures** for regression tests of parsing. And run a separate **evaluation set** against the real model (the evaluation track) to measure quality, since a unit test cannot tell you whether the model\'s answers are good. Log token counts, latency, stop reasons and errors per call from day one: you will need them for the cost review and for debugging.',
      ],
      code: [
        {
          lang: 'python',
          file: 'reliability.py',
          code: `import random
import time


class TransientError(Exception):
    """Timeouts, overload, rate limits (429), 5xx: worth retrying."""
    def __init__(self, retry_after: float | None = None):
        self.retry_after = retry_after


def with_retries(call, *, max_attempts=5, base=0.5, cap=20.0, sleep=time.sleep):
    for attempt in range(max_attempts):
        try:
            return call()
        except TransientError as e:
            if attempt == max_attempts - 1:
                raise                                                     # out of attempts: let the caller decide
            delay = e.retry_after if e.retry_after is not None else min(cap, base * 2 ** attempt)
            sleep(delay * random.uniform(0.5, 1.5))                       # jitter: clients must not retry in lockstep
        # any other exception (bad request, auth failure) is NOT caught here: retrying will not help


def cost_usd(input_tokens, output_tokens, price_in_per_m, price_out_per_m):
    return input_tokens / 1e6 * price_in_per_m + output_tokens / 1e6 * price_out_per_m


# illustrative prices only (dollars per million tokens): look up the real, current prices for your model
print(cost_usd(2_000, 400, price_in_per_m=3.0, price_out_per_m=15.0))                    # one call: 0.012
print(cost_usd(2_000, 400, 3.0, 15.0) * 100_000, "per 100,000 calls")                    # 1,200: multiply by volume before launching


# a retry test with no network and no sleeping
calls = {"n": 0}
def flaky():
    calls["n"] += 1
    if calls["n"] < 3:
        raise TransientError()
    return "ok"
assert with_retries(flaky, sleep=lambda s: None) == "ok" and calls["n"] == 3`,
        },
      ],
      walkthrough: {
        title: 'One extraction request, from prompt to validated result',
        steps: [
          'A support message arrives: "I was charged twice, please refund me today." Your backend builds the messages: a system prompt that contains the JSON schema of `Ticket` and the instruction to reply with JSON only, and the user message with the text. The stable system prompt comes first, which helps prompt caching.',
          'The call goes through `with_retries` with a 20-second timeout. The first attempt hits a rate limit (HTTP 429 with `Retry-After: 2`), the wrapper waits about two seconds with jitter, and the second attempt succeeds.',
          'The model replies with JSON whose `priority` is `"urgent"`, which is not in the enum. `Ticket.model_validate_json` raises `ValidationError`. This is treated as an expected event, not a crash.',
          'The repair step sends the model its own invalid output and the validation message ("Input should be \'low\', \'medium\' or \'high\'" at location `priority`), asking for corrected JSON. The second reply validates. The loop is bounded at two repairs, so a stubborn failure would end in the human queue.',
          'Semantic checks run next: the category is one your system knows, and `needs_human` is false. The result is logged with input and output token counts (about 350 and 60), latency and the number of repairs used, so that a dashboard can show cost per ticket and the repair rate.',
          'In tests, the same code path runs against `FakeLLM` with the invalid-then-valid script, asserting that exactly two calls are made, that the second contains the error message, and that a model which keeps failing yields `None` after three attempts instead of looping.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The provider documentation is the authority for parameters, structured outputs, caching and rate limits, and it changes quickly; the research for this path could not read most of it (several provider docs hosts were blocked), so check it directly. Anthropic\'s `claude-cookbooks` repository ([GitHub](https://github.com/anthropics/claude-cookbooks), verified to exist, MIT-licensed, including cost and latency optimisation folders) and Microsoft\'s `generative-ai-for-beginners` ([GitHub](https://github.com/microsoft/generative-ai-for-beginners), verified, 22 lessons) are runnable references. The `pydantic` documentation covers validation, and Chip Huyen\'s *AI Engineering* (paid; its companion repository `chiphuyen/aie-book` is marked work in progress) covers production API usage. Check current prices on the provider\'s pricing page: the numbers in this lesson are illustrative.',
        'Related lessons in the other paths: [Calling LLM APIs from Spring](#/lesson/llm-api-spring) (backend) and [LLMs for frontend engineers](#/lesson/ai-llm-for-frontend) (frontend) show the same ideas in Java and TypeScript.',
      ],
    },
  ],
  takeaways: [
    'A model call is a list of role-tagged messages; the model is stateless, so you resend history and pay for it each turn.',
    'Keep models behind a thin interface so that providers can change and tests can use a fake.',
    'Set max_tokens deliberately, check the stop reason, use low temperature for extraction and code, and stream for responsiveness.',
    'Get structured output with a schema, validate with pydantic, repair using the error message within a bound, and fall back safely.',
    'Retry only transient errors, with exponential backoff and jitter, timeouts on every call, and bounded concurrency.',
    'Cost is input and output tokens times price, multiplied by volume; use shorter prompts, routing, caching and batching, and log tokens and latency from the start.',
  ],
  recall: [
    {
      prompt: 'Why does a chat get more expensive with every turn?',
      answer: 'The model is stateless, so the whole conversation history is resent as input tokens on each call, and input cost grows with it.',
    },
    {
      prompt: 'Describe a robust structured-output pattern.',
      answer: 'Ask for JSON that matches a schema (ideally with provider structured outputs), validate with pydantic, on failure send back the output and the validation error for a bounded number of repairs, then fall back to a default or a human queue.',
    },
    {
      prompt: 'Which errors should be retried, and how?',
      answer: 'Transient ones (timeouts, overload, 429, 5xx), with exponential backoff and jitter, honouring Retry-After and capping attempts. Do not retry invalid requests or authentication failures.',
    },
    {
      prompt: 'Why put reasoning before the answer in a schema?',
      answer: 'Generation is left to right, so a label chosen before any reasoning cannot benefit from it; putting the reasoning field first lets the model think before committing.',
    },
    {
      prompt: 'How do you test code that calls a model?',
      answer: 'Hide the model behind an interface and use a fake with scripted replies to test prompts, parsing, repair, retries and fallbacks; use a separate evaluation set against the real model to measure quality.',
    },
  ],
  exercises: [
    {
      title: 'Build a reliable extraction client',
      prompt:
        'Build `extract_invoice(llm, text)` that returns a validated pydantic `Invoice` (vendor, date, total as a non-negative decimal, currency from an enum, line items). (1) Use the `LLM` interface and a `FakeLLM`. (2) Add a semantic check (the line items must add up to the total within 0.01). (3) Implement the bounded repair loop that sends the validation error back. (4) Wrap calls in `with_retries` and test it with a fake that raises `TransientError` twice. (5) Log input and output tokens and latency per call, and compute the cost of 50,000 invoices at assumed prices. (6) Write five tests: success, repair success, repair exhaustion, retry success and a truncated response (stop reason "length") that must be rejected.',
      hints: [
        'Use Decimal rather than float for money.',
        'A truncated JSON string fails to parse: treat stop_reason == "length" as a distinct failure.',
        'Assert on the messages the fake received to prove that the error message was sent back.',
        'Compute the cost from the recorded token counts, not from estimates.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'invoice.py',
          code: `from reliability import with_retries, cost_usd

from decimal import Decimal
from enum import Enum
from pydantic import BaseModel, Field, ValidationError, model_validator


class Currency(str, Enum):
    inr = "INR"; usd = "USD"; eur = "EUR"

class Line(BaseModel):
    description: str
    amount: Decimal = Field(ge=0)

class Invoice(BaseModel):
    vendor: str
    date: str = Field(pattern=r"^\\d{4}-\\d{2}-\\d{2}$")
    currency: Currency
    lines: list[Line]
    total: Decimal = Field(ge=0)

    @model_validator(mode="after")
    def totals_match(self):                                   # semantic check a schema cannot express
        if abs(sum(l.amount for l in self.lines) - self.total) > Decimal("0.01"):
            raise ValueError("line items do not add up to the total")
        return self


def extract_invoice(llm, text, max_repairs=2, log=print):
    messages = [{"role": "system", "content": "Extract the invoice as JSON matching: " + str(Invoice.model_json_schema())},
                {"role": "user", "content": text}]
    for attempt in range(max_repairs + 1):
        r = with_retries(lambda: llm.complete(messages, max_tokens=600, temperature=0.0))
        log({"in": r.input_tokens, "out": r.output_tokens, "stop": r.stop_reason, "attempt": attempt})
        if r.stop_reason == "length":
            messages.append({"role": "user", "content": "Your reply was cut off. Reply again, more compactly."}); continue
        try:
            return Invoice.model_validate_json(r.text)
        except ValidationError as e:
            messages += [{"role": "assistant", "content": r.text}, {"role": "user", "content": f"Invalid: {e.errors()[0]['msg']}. Reply with corrected JSON only."}]
    return None

# cost for 50,000 invoices at 1,800 input and 250 output tokens, with assumed prices of 3 and 15 dollars per million:
print(cost_usd(1800, 250, 3.0, 15.0) * 50_000)                # 460.5 dollars before any repairs; repairs add roughly their rate times that`,
        },
      ],
      explanation:
        'The pydantic model enforces types and the model validator enforces the arithmetic. The loop is bounded, treats truncation as a failure of its own, and sends concrete errors back. Retries wrap only the network call, and the cost calculation uses recorded token counts, which is what a real budget review needs.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A tested extraction client with a provider-agnostic interface, a fake model, schema validation with semantic checks, a bounded repair loop, retries with jitter, and a cost report; optionally also run against one real provider.',
    minutes: 120,
    steps: [
      'Define the `LLM` protocol, a `FakeLLM`, and one real implementation for a provider you have access to (the real one may stay untested in CI). Put keys in environment variables.',
      'Implement the invoice extraction with pydantic and the totals check, plus the repair loop and the retry wrapper. Write the five tests from the exercise and make them pass.',
      'Run it against 30 sample invoices (real model if available), and record the first-attempt success rate, the repair rate, average tokens and latency per call.',
      'Compute the monthly cost for 50,000 invoices at your provider\'s current prices, and then recompute with a smaller model and with prompt caching of the instruction block. Note what quality evidence you would need before switching.',
      'Add streaming to a small chat function, and write down how you would handle a stream that fails after 40 tokens.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A call uses 2,000 input tokens and 400 output tokens, at 3 dollars per million input tokens and 15 dollars per million output tokens. What does it cost?',
      [
        '0.012 dollars',
        '0.12 dollars',
        '0.0012 dollars',
        '0.006 dollars',
      ],
      0,
      '2,000 / 1e6 × 3 = 0.006, and 400 / 1e6 × 15 = 0.006, so the call costs 0.012 dollars. Output tokens cost more per token and dominate latency.',
      `print(2000/1e6*3.0 + 400/1e6*15.0)`,
    ),
    q(
      undefined,
      'Why must you validate model output even when you use JSON mode or structured outputs?',
      [
        'A well-formed answer can still be semantically wrong, invented or outside your business rules',
        'JSON mode makes the model slower, so the output has to be checked for delays',
        'Validation is the only way to make the model produce a different answer',
        'Providers charge extra for outputs that were not validated by the caller',
      ],
      0,
      'A schema guarantees format, not truth. Checks such as ranges, referential integrity and arithmetic catch plausible but wrong answers.',
    ),
    q(
      'Spot the bug',
      'Under load the service sends thousands of retries at the same moment after a rate-limit error, making the outage worse. What is missing?',
      [
        'Exponential backoff with random jitter, and a cap on the number of attempts',
        'A larger max_tokens value so that each request finishes faster in total',
        'A higher temperature so that the retried requests differ from each other',
        'A longer system prompt so that the provider can recognise the repeated calls',
      ],
      0,
      'Retrying immediately and in lockstep creates a thundering herd. Backoff spreads retries over time, jitter desynchronises clients, and a cap bounds the work.',
      `for attempt in range(10):\n    try: return llm.complete(messages)\n    except RateLimitError: continue`,
    ),
    q(
      'Which is better',
      'A reply is cut off in the middle of a JSON object. What is the right handling?',
      [
        'Detect the "length" stop reason, treat it as a failure, and retry with a compact request or a higher limit',
        'Parse it anyway and fill in the missing closing brackets with a regular expression',
        'Ignore the problem, because most of the fields have already been generated correctly',
        'Lower the temperature to zero and send exactly the same request again immediately',
      ],
      0,
      'A truncated answer is incomplete, not slightly wrong. Check the stop reason and handle truncation explicitly instead of guessing the rest.',
    ),
    q(
      undefined,
      'Which ordering of a long prompt best supports prompt caching?',
      [
        'Stable content (system prompt, documents, tool definitions) first, variable content last',
        'The user\'s latest question first, followed by the stable instructions after it',
        'The content in random order, since the provider reorders it before caching',
        'The variable content first, so that the cache is refreshed on every request',
      ],
      0,
      'Caching reuses a repeated prefix, so the unchanging part must come first and the part that varies per request last.',
    ),
    q(
      undefined,
      'How can you unit-test code that depends on a model API?',
      [
        'Put the model behind an interface and test with a fake that returns scripted replies',
        'Call the real model in every test and compare the text with a stored sentence',
        'Avoid testing it, since model output is random and cannot be tested at all',
        'Set the temperature to 1 so that every test run covers different outputs',
      ],
      0,
      'Everything around the model (prompt building, parsing, repair, retries, fallbacks) is deterministic and testable with a fake. Quality is measured separately with an evaluation set.',
    ),
  ],
};
