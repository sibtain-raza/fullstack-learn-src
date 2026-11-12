import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const llmApiSpring: LessonSource = {
  id: 'llm-api-spring',
  title: 'Calling an LLM API from Spring Boot',
  level: 'Intermediate',
  summary:
    'Treat a model like any flaky, slow, expensive third-party API: put it behind an interface, set timeouts, retry only what is safe, validate structured output, protect personal data and keys, and watch cost.',
  objectives: [
    'Wrap a model API behind an interface with timeouts and bounded retries',
    'Request structured output and validate and repair it before using it',
    'Keep secrets and personal data out of prompts and logs',
    'Control cost and test model-calling code without calling a model',
  ],
  sections: [
    {
      heading: 'A model is a slow, flaky, metered dependency',
      paragraphs: [
        'From your service\'s point of view, a model API is an HTTP call to a third party with three awkward properties. It is **slow** (seconds, not milliseconds, for a long answer). It is **flaky** (rate limits with HTTP 429, overloaded responses with 503, occasional timeouts). And it is **metered**: you pay per input and output token, so a bug that loops or an attacker who sends huge inputs turns into a bill. Everything from the resilience lesson applies, with extra care because the response is also **non-deterministic text** that you must not trust.',
        'Start by hiding the vendor behind **your own interface**: `String complete(String prompt)` or a richer request object. Application code depends on the interface, one adapter class talks to the vendor\'s HTTP API (or SDK), and tests use a **fake** that returns scripted answers. This gives you a single place for timeouts, retries, logging and metrics, lets you swap or add models, and makes the rest of the code testable without a network or a bill. Configure the adapter through `@ConfigurationProperties` (base URL, model name, timeouts, max tokens) and read the **API key from an environment variable or secrets manager**, never from source code or a committed properties file.',
        'Set **timeouts explicitly**: a short connect timeout and a read timeout generous enough for the longest legitimate answer (often 30 to 60 seconds), because the default in many HTTP clients is "wait forever". For long answers prefer **streaming** (server-sent events, token by token) so the user sees progress and your thread is not silent, and cap output with a **max tokens** setting so one request cannot generate pages of text.',
      ],
      code: [
        {
          lang: 'java',
          file: 'LlmConfig.java',
          code: `@ConfigurationProperties(prefix = "llm")
record LlmProperties(String baseUrl, String model, Duration timeout, int maxTokens) {}

@Bean
RestClient llmRestClient(LlmProperties props, @Value("\${LLM_API_KEY}") String apiKey) {
    var factory = new JdkClientHttpRequestFactory(HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(3)).build());
    factory.setReadTimeout(props.timeout());                    // never "wait forever"
    return RestClient.builder()
        .baseUrl(props.baseUrl())
        .requestFactory(factory)
        .defaultHeader("Authorization", "Bearer " + apiKey)     // from the environment, not source
        .build();
}`,
        },
      ],
    },
    {
      heading: 'Retries, structured output and trust',
      paragraphs: [
        '**Retry only transient failures**: timeouts, connection errors, 429 and 5xx, with exponential backoff and a small attempt limit (two or three), honouring a `Retry-After` header when present. Never retry a 400 (the request itself is wrong) or an authentication failure. Model calls are usually safe to repeat because they do not change your data, but they **cost money each time**, so cap attempts and put a **rate limit and a budget per user** in front. Also remember that retrying inside several layers multiplies attempts (the retry-storm warning from the resilience lesson).',
        'When your code needs data rather than prose, ask for **structured output**: "reply with JSON matching this schema" (many APIs also have a JSON mode or schema-constrained decoding). Then **never trust it**. Parse it with Jackson into a record, check the **values** (a rating between 1 and 5, a category from an allowed list), and handle the cases where the model wrapped the JSON in prose or a markdown code fence, returned an unknown field, or produced invalid JSON. A useful pattern is **repair**: on failure, send the problem back ("your previous answer was invalid because ...; reply with valid JSON only") for one or two more attempts, then give up with a clear error or a safe fallback. Treat the final result as **untrusted input** like any user-supplied value.',
        'Model output is also **untrusted when displayed or acted upon**. Escape it before rendering as HTML (it can contain markup an attacker induced via prompt injection), never build SQL, shell commands or file paths from it, never `eval` it, and if it selects an action (call this function, refund this order), validate against an **allow-list** and require confirmation for anything with side effects. The rule is the same as for any input from outside your trust boundary, applied to a source that is easy to forget is outside it.',
      ],
      walkthrough: {
        title: 'One call, with everything that can go wrong',
        steps: [
          'A support endpoint wants to classify a ticket as `{"category": "billing|bug|other", "urgency": 1-5}`. The controller calls `StructuredLlm.extract(prompt, Triage.class, validator)`.',
          '**Redaction**: before sending, the client replaces the customer\'s email and any card number in the ticket text with `[EMAIL]` and `[CARD]`. The vendor never sees them, and neither do the logs.',
          '**Attempt 1** times out after 20 seconds (a retryable failure). The resilient client waits 200 ms and tries again; the second call returns text.',
          'The text is `Sure! Here is the JSON: {"category": "billing", "urgency": 9}`. The extractor takes the text from the first `{` to the last `}` and **parses it**. The syntax is valid, but the **validator rejects it**: urgency 9 is outside 1 to 5.',
          '**Repair**: the prompt is re-sent with "Your previous answer was invalid: urgency must be 1 to 5. Reply with valid JSON only." The model returns `{"category": "billing", "urgency": 4}`, which parses and validates.',
          'The controller gets a `Triage(BILLING, 4)` it can trust structurally. Metrics record two transport attempts, one repair, the latency and the token counts, but **not the prompt text**, which may hold personal data.',
        ],
      },
    },
    {
      heading: 'Data protection, cost and testing',
      paragraphs: [
        '**Personal data and secrets.** Send the model only what it needs. Redact or tokenise personal identifiers (emails, phone numbers, card numbers, national ids) before the call; check your vendor\'s data-retention and training terms and your own legal obligations; and **never put secrets or credentials in a prompt**, since prompts can be logged, retained and leaked through prompt injection. In logs record metadata (model, latency, token counts, request id, outcome), not the full prompt and response, or keep full text only in a short-retention, access-controlled store.',
        '**Cost control.** Output tokens usually cost more than input tokens, and long prompts repeated on every call add up. Levers: a **max tokens** cap; the **cheapest model that passes your evaluation** (use a large model only for the hard cases); **caching** identical requests (a semantic or exact-match cache, also covered by the caching lesson); trimming the prompt (shorter instructions, fewer retrieved chunks); a **per-user and global budget** that fails closed; and **alerts** on spend per hour, because a loop bug is expensive quickly.',
        '**Testing.** Unit tests must not call a real model: they are slow, cost money and give different answers each run. Test your code with a **fake `LlmClient`** that returns scripted text and throws scripted failures: the retry logic, the fence-stripping, the repair loop, the validation, the redaction, the budget. Keep a **small evaluation set** of realistic inputs with expected properties (category correct, JSON valid, no personal data in the prompt) that you can run against the real model on demand, to compare prompts and models and to catch regressions when the vendor updates a model. Pin the **model version** in configuration so a silent upgrade does not change behaviour.',
      ],
      callout: {
        tone: 'warn',
        title: 'Keys, data and output all cross a trust boundary',
        body: 'The API key must live in the environment, personal data must be redacted before it leaves, and the model\'s answer must be validated before it is used. Each is a different direction across the same boundary.',
      },
    },
  ],
  takeaways: [
    'A model API is slow, flaky and metered: put it behind your own interface with timeouts and a max-tokens cap.',
    'Retry only transient failures (timeouts, 429, 5xx) with backoff and a small limit; never retry a 400.',
    'Ask for structured output, parse into a record, validate the values, and repair with a limited number of retries.',
    'Treat model output as untrusted: escape it, never build SQL or commands from it, allow-list any action it selects.',
    'Redact personal data before sending, keep secrets and keys out of prompts and source, log metadata not prompts.',
    'Control cost with budgets and caching, test with a fake client, evaluate on a real set, and pin the model version.',
  ],
  exercises: [
    {
      title: 'Review the integration',
      prompt:
        'A teammate\'s code builds a prompt from the full support ticket (including the customer\'s email and card number), calls the model with the default HTTP client, retries any exception five times with no delay, parses the reply with a regex, runs the SQL the model suggests, and logs the prompt and response at INFO. List every problem you can find and the fix for each. Then run the lab to build the safer version.',
      hints: [
        'Think about each arrow: into the model, from the model, and into your logs.',
        'Which exceptions are retryable?',
        'What can the model be tricked into producing?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Personal data in the prompt  -> redact email and card number before sending; send only the needed fields.
2. Default HTTP client           -> explicit connect and read timeouts; a max-tokens cap.
3. Retry everything, no delay    -> retry only timeouts, 429, 5xx, with exponential backoff, 2-3 attempts, honour Retry-After.
4. Regex parsing                 -> request JSON, parse with Jackson into a record, validate values, repair loop, clear failure.
5. Runs SQL from the model       -> never; use an allow-list of actions with parameters, or let a human confirm.
6. Logs prompt and response      -> log metadata (model, latency, tokens, outcome); keep full text only in a protected, short-lived store.
7. No budget or evaluation       -> per-user and global budget, spend alerts, a fake client for tests and an evaluation set.`,
        },
      ],
      explanation:
        'The same four themes recur: redaction on the way out, resilience around the call, validation on the way in, and no side effects from untrusted text.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'A defensive model client built with a fake model: redact personal data, retry only transient failures with backoff, extract and validate structured JSON with Jackson, and repair invalid answers within a limit.',
    minutes: 50,
    steps: [
      'Run `./lab llm-api-spring`. `LlmClient` is the interface you own; tests provide scripted fakes. The classes are `Redactor`, `ResilientLlm` and `StructuredLlm`, all plain Java with Jackson (no Spring context needed).',
      '`Redactor.redact(text)` replaces email addresses with `[EMAIL]` and runs of 13 to 19 digits (optionally separated by single spaces or dashes) with `[CARD]`; shorter numbers are left alone.',
      '`ResilientLlm.complete(prompt)` redacts the prompt, calls the delegate with the configured timeout, and on a **retryable** `LlmException` sleeps `baseMillis * 2^(attempt-1)` and tries again up to `maxAttempts`; a non-retryable failure is rethrown at once, and the last failure is rethrown when attempts run out.',
      '`StructuredLlm.extract(prompt, type, validator)` takes the text from the first `{` to the last `}`, parses it with Jackson (unknown fields are errors), applies the validator, and on any problem re-asks with the error appended, for `maxRepairs` extra attempts, then throws `LlmOutputException`.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A call to the model returns HTTP 429 with a Retry-After header. What should the client do?',
      [
        'Fail immediately without retrying',
        'Back off, then retry a few times',
        'Retry at once up to 20 times',
        'Switch to a bigger model',
      ],
      1,
      '429 is transient: wait (honouring Retry-After and using exponential backoff) and try a small number of times. Hammering the API makes the throttling worse and costs money.',
    ),
    q(
      'Spot the bug',
      'The code below sometimes throws on valid-looking replies such as "Sure! Here you go: {...}". What is the weakness?',
      [
        'It uses a record for parsing',
        'It trusts the reply to be pure JSON',
        'It caches the parsed result',
        'It validates the field values',
      ],
      1,
      'Models often wrap JSON in prose or a markdown fence. The code must locate the JSON, parse defensively, validate it and repair or fail clearly.',
      `String reply = llm.complete(prompt);
Triage t = objectMapper.readValue(reply, Triage.class);   // reply may start with prose`,
    ),
    q(
      'Predict the output',
      'A ResilientLlm has maxAttempts 3 and base delay 100 ms, and the delegate fails with a retryable error every time. How many calls are made and which delays are slept?',
      [
        '3 calls, delays 100 and 200',
        '3 calls, delays 100, 200, 400',
        '4 calls, delays 100, 200, 400',
        '2 calls, delay 100 only',
      ],
      0,
      'Three attempts means three calls with a sleep between consecutive attempts only: 100 ms after the first failure and 200 ms after the second. There is no sleep after the last attempt.',
    ),
    q(
      undefined,
      'A reply selects an action: {"action": "refund", "orderId": 7}. What should the service do before acting?',
      [
        'Run it since the model decided',
        'Validate against an allow-list',
        'Pass it to the database directly',
        'Log it and then execute it',
      ],
      1,
      'Model output is untrusted. Check that the action is on an allow-list with valid parameters, and require confirmation for anything with side effects, since prompt injection can steer it.',
    ),
    q(
      undefined,
      'Which is the safest thing to write to application logs about each model call?',
      [
        'The full prompt and response',
        'Model, latency, token counts, outcome',
        'The customer\'s email and the prompt',
        'The API key for easier debugging',
      ],
      1,
      'Metadata supports debugging, cost tracking and alerting without storing personal data or secrets. Full text belongs only in a protected, short-retention store if at all.',
    ),
  ],
  recall: [
    {
      prompt: 'How should a Spring service structure and configure its model client?',
      answer:
        'Behind your own interface with one vendor adapter (swap, fake and measure in one place); configuration through @ConfigurationProperties (base URL, model name pinned to a version, timeouts, max tokens); API key from the environment or a secrets manager; explicit connect and read timeouts; streaming for long answers; metrics for latency, tokens and outcome.',
    },
    {
      prompt: 'Describe safe retries and handling of structured output.',
      answer:
        'Retry only timeouts, connection errors, 429 and 5xx with exponential backoff, a small attempt limit and Retry-After; never retry 400 or auth failures; put budgets and rate limits in front. For structured output: request JSON, extract it from surrounding prose, parse into a record, validate the values, and repair by re-asking with the error a limited number of times before failing clearly.',
    },
    {
      prompt: 'List the data-protection, cost and testing practices.',
      answer:
        'Redact personal data and never put secrets in prompts; log metadata not prompts. Cost: max tokens, cheapest adequate model, caching, trimmed prompts, per-user and global budgets with spend alerts. Testing: a fake LlmClient for unit tests of retries, parsing, repair and redaction, an evaluation set run on demand against the real model, and a pinned model version.',
    },
  ],
};
