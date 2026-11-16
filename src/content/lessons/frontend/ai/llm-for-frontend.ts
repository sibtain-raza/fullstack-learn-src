import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const llmForFrontend: LessonSource = {
  id: 'ai-llm-for-frontend',
  title: 'LLMs for frontend developers: what the interface has to cope with',
  level: 'Intermediate',
  summary:
    'How a language model behaves when you call it from an app: stateless requests, tokens and context, latency, cost, variability and mistakes. What each of those properties means for the interface you build, and where the call must live.',
  objectives: [
    'Explain tokens, context windows, statelessness, streaming and non-determinism in terms of UI consequences',
    'Estimate the cost and latency of a feature, and see why chat history grows the bill each turn',
    'Place model calls on the server with typed error handling, and choose between a single call, a workflow and an agent',
  ],
  sections: [
    {
      heading: 'What a model call looks like from the app',
      paragraphs: [
        'A large language model reads text and produces text, one **token** at a time, where a token is a short piece of a word (roughly three quarters of an English word on average). You do not run it in the browser. You send a request to an API with the instructions, the conversation so far and some settings, and it returns the model\'s reply. Treat it as an unusually capable, unusually slow and occasionally wrong network service, and design the interface around those three properties.',
        'Four facts shape everything you build. First, the API is **stateless**: the model remembers nothing between requests, so for a chat your app sends the **whole conversation** every time. Second, there is a **context window**, a hard limit on how many tokens one request can hold (input plus output), and current models offer very large ones, but you still pay for every token you send. Third, replies take **seconds, not milliseconds**, and long answers take longer, so waiting is the default experience. Fourth, the output is **not deterministic**: the same prompt can give different answers, and on current Claude models you design for that variability instead of tuning sampling settings, some of which the newest models no longer accept.',
        'Add the model\'s limits. It can state falsehoods with total confidence (**hallucination**), it knows nothing after its training cutoff unless you provide the information or a search tool, it may **decline** a request for safety reasons, and a long reply can be **cut off** at the maximum output length. None of these are rare edge cases in production. They are the normal failure modes of the feature you are building, and the interface has to handle each one visibly.',
      ],
    },
    {
      heading: 'What that means for the UI',
      paragraphs: [
        '**Latency** is the first design problem. A reply may take five to thirty seconds, and a blank screen for that long feels broken. The answer is **streaming**: the API can send the reply as it is generated, and the interface shows text appearing, so the first words arrive in about a second and the user can start reading. Pair it with a visible "working" state, a way to **stop** generation, and for slow tasks, progress messages. Streaming is not decoration. It changes the perceived speed of the whole feature.',
        '**Cost** is the second. You pay per token, for input and output, at different rates, and output is several times more expensive than input. Because chat resends the whole history, **the cost of each turn grows with the length of the conversation**, so a long conversation costs far more than the sum of short ones. Managing it is a design task: trim or summarise old turns, cache the stable beginning of the prompt (prompt caching makes repeated prefixes much cheaper), cap output length, and show the user when a conversation is getting long. Choose the **smallest model that does the job** for simple tasks such as classification, and reserve the most capable model for hard ones.',
        '**Trust** is the third. The output is text from a system that can be wrong, and it may contain markup, links and instructions an attacker has planted. So the interface treats it as **untrusted input** (the safety lesson covers this), lets people **edit, copy, retry and give feedback**, shows **sources** when the answer depends on documents, and avoids presenting a guess as a fact. For anything with consequences, such as sending an email or changing data, the model **proposes** and a person **confirms**.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'app/api/summarise/route.ts',
          code: `import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic();                       // reads the key from the server environment, never the browser

export async function POST(request: Request) {
  const { text } = (await request.json()) as { text: string };
  if (!text || text.length > 20_000) return Response.json({ error: 'Text is missing or too long' }, { status: 400 });

  try {
    const response = await client.messages.create({
      model: 'claude-opus-5-5',                       // use a smaller model for simple, high-volume tasks
      max_tokens: 1000,                               // a deliberate cap on output cost and length
      system: 'Summarise the text in at most three sentences. Reply with the summary only.',
      messages: [{ role: 'user', content: text }],
    });

    if (response.stop_reason === 'refusal') {         // handle declines explicitly
      return Response.json({ error: 'The model could not process this text.' }, { status: 422 });
    }
    const block = response.content.find((b) => b.type === 'text');
    return Response.json({
      summary: block?.type === 'text' ? block.text : '',
      truncated: response.stop_reason === 'max_tokens',            // the reply hit the cap
      usage: response.usage,                                         // input and output tokens, for cost tracking
    });
  } catch (error) {
    if (error instanceof Anthropic.RateLimitError) return Response.json({ error: 'Busy, try again shortly' }, { status: 429 });
    if (error instanceof Anthropic.APIError) return Response.json({ error: 'The model is unavailable' }, { status: 502 });
    throw error;
  }
}`,
        },
      ],
    },
    {
      heading: 'Where the call lives, and what shape the feature takes',
      paragraphs: [
        '**Never call the model from the browser with your API key.** A key shipped to the client is public: anyone can copy it from the Network panel or the bundle and spend your money. The call goes through **your server**, a route handler, a server function or a backend-for-frontend, which holds the key, authenticates and authorises the user, **rate-limits** them, validates the input, adds the system prompt and logs usage. The browser only talks to your endpoint. A design that lets users supply their own key to a direct browser call is a separate, deliberate choice with its own risks.',
        'Keep the server code defensive. Check the **`stop_reason`** of every response: `end_turn` is a normal finish, `max_tokens` means the answer was cut off, and `refusal` means the model declined. Use the SDK\'s **typed error classes** to tell a rate limit, an authentication problem and an outage apart, return suitable status codes and show different messages. Record the **token usage** returned with each response so that you can see the cost per feature and per user. Set **timeouts** and decide what the user sees when the model is slow.',
        'Choose the **simplest shape** that works. A **single call** (classify a ticket, summarise a page, extract fields from an email, draft a reply) covers a large share of real features, is cheap, fast and easy to test. A **workflow** chains several calls in code you control, such as extract, then validate, then draft, and is predictable. An **agent**, where the model decides which tools to call in a loop, is for open-ended tasks and brings more cost, latency, variability and risk. Start at the left of that list, move right only when the task genuinely demands it, and put a human in the loop where mistakes are costly.',
      ],
      walkthrough: {
        title: 'Why a long chat gets expensive',
        steps: [
          'A support chat sends a 1,500-token system prompt and knowledge snippet on every turn, plus the conversation. Turn 1 sends about 1,600 input tokens and gets a 300-token answer.',
          'Turn 2 resends all of that, plus the first answer and the new question: roughly 2,200 input tokens. Turn 3 sends about 2,800.',
          'By turn 10 the request carries about 7,000 input tokens, although the new question is a single sentence. The input cost per turn has grown more than fourfold.',
          'You enable prompt caching on the stable beginning (the system prompt and snippet). Repeated prefix tokens are now billed at a small fraction of the normal input price, which removes most of the repeated cost.',
          'You also cap the output length, summarise turns older than a few exchanges, and show a "start a new conversation" suggestion when the history gets long.',
          'The usage numbers returned with each response are logged per conversation, so that you can verify the saving and spot runaway sessions.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'The API key belongs on the server',
        body: 'A key in browser code or a public environment variable is a key everyone has. Route every model call through your own backend, where you can authenticate users, rate-limit them and watch usage.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read the Anthropic documentation on [streaming](https://platform.claude.com/docs/en/build-with-claude/streaming), [prompt caching](https://platform.claude.com/docs/en/build-with-claude/prompt-caching), [refusals](https://platform.claude.com/docs/en/build-with-claude/refusals-and-fallback) and [prompt engineering](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview). The [Vercel AI SDK](https://ai-sdk.dev/docs/introduction) offers UI hooks for chat and streaming. The [OWASP Top 10 for LLM applications](https://genai.owasp.org/llm-top-10/) lists the main risks, which the safety lesson in this track covers.',
      ],
    },
  ],
  takeaways: [
    'The model API is stateless, so chat resends the whole conversation, and cost per turn grows with its length.',
    'Replies take seconds, so stream them, show a working state and offer a stop button.',
    'Output is variable and can be wrong, declined or cut off; handle each state visibly.',
    'Call the model only from your server, with authentication, rate limits, validation and usage logging.',
    'Check `stop_reason`, use typed errors, set output caps and record token usage.',
    'Prefer a single call, then a workflow, then an agent, and keep a human in the loop for costly actions.',
  ],
  recall: [
    {
      prompt: 'Why does a long chat cost more per turn than a short one?',
      answer: 'The API is stateless, so each request resends the whole conversation, and the input tokens grow with every turn.',
    },
    {
      prompt: 'Why should model calls not be made from the browser with an API key?',
      answer: 'The key would be readable by anyone in the bundle or Network panel, so they could spend your money. Calls go through a server that holds the key.',
    },
    {
      prompt: 'What are three `stop_reason` values to handle?',
      answer: '`end_turn` (finished normally), `max_tokens` (the answer was cut off) and `refusal` (the model declined).',
    },
    {
      prompt: 'Why stream a model reply?',
      answer: 'The first words arrive in about a second, so a slow answer feels fast and the user can start reading while it is still being generated.',
    },
  ],
  exercises: [
    {
      title: 'Review a first AI feature',
      prompt:
        'A team ships a "rewrite my email" feature: the browser calls the model API directly with a key from a public environment variable, sends the whole thread each time, waits with a spinner for the full reply, inserts the result with innerHTML and has no limits. List at least eight problems and write the improved design: where the call lives, limits, states, streaming, rendering and what you would log.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `Feature: "Rewrite my email"
- Browser calls the model API with NEXT_PUBLIC_API_KEY
- Sends the entire email thread, no length limit
- Spinner until the full reply arrives (often 20 seconds)
- result.innerHTML = reply
- No error handling, no rate limiting, no logging
- Uses the most capable model for every request`,
      },
      hints: [
        'Who can read the key, and what can they do with it?',
        'What happens on a refusal, a cut-off reply or a rate limit?',
        'What does it cost when thousands of users paste long threads?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Problems: the key is public, so anyone can spend it; no authentication or rate limiting; unbounded input and output cost;
the whole thread is sent even when a few messages suffice; the biggest model for a simple rewrite; a 20 second spinner with
no streaming or stop; reply inserted with innerHTML (XSS and injected content); no handling of refusal, truncation, rate
limit or outage; no usage logging; no feedback, edit or undo.

Design: a server route holds the key, authenticates the user, rate-limits per user, validates and caps the input (trim the
thread to the relevant messages), and calls a smaller model with a clear system prompt and a max_tokens cap. Stream the
reply to the browser and render it as text, with a Stop button and a visible state. Check stop_reason (refusal and
max_tokens get their own messages), map typed errors to status codes, set a timeout, and log token usage per user and
feature. The user can edit, copy, retry and rate the result, and the rewrite is a suggestion that they insert themselves.`,
        },
      ],
      explanation:
        'The original exposes the key, ignores cost and failure and renders unsafely. The design moves the call to the server, bounds cost, streams and handles each stop reason, and keeps the person in control of the result.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small server route that calls the model for one task with limits and typed errors, a page that shows its states, a usage log and a measured cost for one conversation.',
    minutes: 60,
    steps: [
      'Create a Next.js route handler that summarises a text using the Anthropic SDK with the key in a server environment variable. Add input validation, a `max_tokens` cap and a check of `stop_reason`.',
      'Build the page with a textarea, a button, a loading state, an error state for rate limit and outage, and a notice when the answer was truncated or declined. Trigger each state on purpose.',
      'Log `response.usage` per request. Write a script that holds a ten-turn conversation and records input tokens per turn, and plot how the input grows.',
      'Add prompt caching to the stable system prompt or document, repeat the conversation and compare the usage numbers. Write a one-page note on the cheapest model that is good enough for the task.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why does the chat history have to be sent with every request?',
      [
        'The API is stateless and remembers nothing',
        'Browsers delete the previous answers',
        'The model resets after one hour',
        'It makes the replies shorter',
      ],
      0,
      'Each request is independent, so the app resends the conversation so the model can use it. That is also why input cost grows with each turn.',
    ),
    q(
      undefined,
      'What is the main reason to stream a reply?',
      [
        'The user can read the answer as it is generated',
        'Streaming makes the model smarter',
        'It removes the need for error handling',
        'It reduces the number of tokens used',
      ],
      0,
      'Streaming shows the first words in about a second instead of waiting for the complete answer, which makes the feature feel much faster.',
    ),
    q(
      'Spot the bug',
      'Anyone can use the product\'s model quota for free. What is the cause?',
      [
        'The API key is exposed in browser code',
        'The response uses streaming',
        'The route checks stop_reason',
        'The system prompt is too long',
      ],
      0,
      'A key in client code is visible to every visitor. Keep it on the server and let the browser call your authenticated, rate-limited endpoint.',
      `const client = new Anthropic({ apiKey: process.env.NEXT_PUBLIC_API_KEY, dangerouslyAllowBrowser: true });`,
    ),
    q(
      undefined,
      'A reply stops in the middle of a sentence and the stop reason is max_tokens. What happened?',
      [
        'The output length cap was reached',
        'The user pressed the stop button',
        'The model refused to continue',
        'The network connection dropped',
      ],
      0,
      'max_tokens means the reply hit the configured output limit. Raise the cap, shorten the task, or tell the user that the answer was cut off.',
    ),
    q(
      'Which is better',
      'A feature classifies support tickets into five categories at high volume. Which approach fits best?',
      [
        'A single call to a smaller, cheaper model',
        'An autonomous agent with many tools',
        'The largest model with maximum output length',
        'A multi-step workflow with human review of each ticket',
      ],
      0,
      'A simple, well-defined task suits one call to a small model, which is cheap, fast and easy to test. Agents and workflows add cost and variability that the task does not need.',
    ),
    q(
      'Spot the bug',
      'Costs doubled when the product moved to long support conversations. What is the likely reason?',
      [
        'Every turn resends the whole growing history',
        'The model charges per character typed',
        'Streaming bills each token twice',
        'The system prompt is encrypted',
      ],
      0,
      'Input tokens grow with the conversation because the full history is sent each time. Cache the stable prefix, summarise old turns and cap output to control it.',
      `messages.push({ role: 'user', content: input });\nawait client.messages.create({ model, max_tokens: 4000, messages });   // the entire history, every turn`,
    ),
  ],
};
