import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const streamingChatUi: LessonSource = {
  id: 'ai-streaming-chat-ui',
  title: 'Building a streaming chat interface',
  level: 'Advanced',
  summary:
    'Stream a model reply from a server route to the browser and render it as it arrives: the stream plumbing, cancellation, the states a chat needs, scrolling and accessibility, and where a library such as the AI SDK helps.',
  objectives: [
    'Stream a reply from a route handler and read it in the browser with fetch, a reader and a decoder',
    'Model the chat states (idle, submitted, streaming, error, stopped) and support stop and retry with AbortController',
    'Render a growing message efficiently and accessibly, including scroll behaviour and live-region announcements',
  ],
  sections: [
    {
      heading: 'Two halves of one stream',
      paragraphs: [
        'A streaming chat has a **server half** and a **browser half**, connected by an ordinary HTTP response whose body is delivered in pieces instead of all at once. On the server, the route calls the model with streaming turned on and, for every text fragment that arrives, writes it into the response. In the browser, `fetch` returns a response whose `body` is a **`ReadableStream`**. You read it chunk by chunk, decode the bytes to text and append the text to the message in state. Nothing here is specific to AI: it is the same streaming a large download or a server-sent event uses.',
        'Two details trip people up. First, chunks are **bytes, not characters**: a multi-byte character such as an emoji can be split across two chunks, so decode with a single `TextDecoder` and pass `{ stream: true }`, which keeps the partial bytes until the rest arrive. Second, a chunk is **not a message**: it is whatever the network delivered, so never assume it ends at a word, a line or a JSON boundary. If you send structured events, use a framing format with explicit delimiters (such as server-sent events or newline-delimited JSON) and buffer until a full record has arrived.',
        'Between the model and the browser there may be proxies, CDNs and platform limits that **buffer** responses, which makes a stream arrive in one lump. Send the right headers (`Content-Type: text/plain; charset=utf-8` or `text/event-stream`, and `Cache-Control: no-store`), check that your host supports streaming responses for the runtime you use, and test on the deployed site, not only on localhost. Also remember that a stream can be cut at any moment, so the client must handle an incomplete message as a normal case.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'app/api/chat/route.ts',
          code: `import Anthropic from '@anthropic-ai/sdk';

const client = new Anthropic();

export async function POST(request: Request) {
  const { messages } = (await request.json()) as { messages: Anthropic.MessageParam[] };
  // Authenticate, rate-limit and validate length here before spending any tokens.

  const stream = client.messages.stream(
    { model: 'claude-opus-5-5', max_tokens: 4000, system: 'You are a concise assistant.', messages },
    { signal: request.signal },                       // stop generating when the browser disconnects or aborts
  );

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      try {
        for await (const event of stream) {
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        controller.close();
      } catch (error) {
        controller.error(error);                      // the client sees a failed stream, not a half-finished success
      }
    },
    cancel() {
      stream.abort();
    },
  });

  return new Response(body, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}`,
        },
        {
          lang: 'tsx',
          file: 'useChat.ts',
          code: `import { useRef, useState } from 'react';

type Message = { id: string; role: 'user' | 'assistant'; content: string };
type Status = 'idle' | 'submitted' | 'streaming' | 'error';

export function useChat() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const controller = useRef<AbortController | null>(null);

  async function send(text: string) {
    const user: Message = { id: crypto.randomUUID(), role: 'user', content: text };
    const reply: Message = { id: crypto.randomUUID(), role: 'assistant', content: '' };
    const history = [...messages, user];
    setMessages([...history, reply]);
    setStatus('submitted');

    controller.current = new AbortController();
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history.map(({ role, content }) => ({ role, content })) }),
        signal: controller.current.signal,
      });
      if (!response.ok || !response.body) throw new Error('Request failed');

      setStatus('streaming');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const piece = decoder.decode(value, { stream: true });   // keeps split multi-byte characters intact
        setMessages((current) =>
          current.map((m) => (m.id === reply.id ? { ...m, content: m.content + piece } : m)),
        );
      }
      setStatus('idle');
    } catch (error) {
      if ((error as Error).name === 'AbortError') setStatus('idle');   // the user pressed Stop; keep the partial text
      else setStatus('error');
    }
  }

  const stop = () => controller.current?.abort();
  return { messages, status, send, stop };
}`,
        },
      ],
    },
    {
      heading: 'States, stop and retry',
      paragraphs: [
        'A chat is a small state machine, and naming the states removes a class of bugs. **Idle** accepts input. **Submitted** means the request is sent and nothing has arrived yet, which is when you show a "thinking" indicator. **Streaming** means text is arriving, which is when the send button becomes **Stop**. **Error** keeps what has been received and offers a retry. Disable sending while a reply is in progress or queue the message deliberately, and never let two replies stream into the same bubble. A string status union like the one in the hook is enough, and it makes the rendering code a simple switch.',
        '**Stop** is `AbortController`: calling `abort()` makes `fetch` and the pending `read()` reject with an `AbortError`, and on the server the request signal fires, so you stop paying for tokens nobody will read. Treat an abort as a normal outcome, **keep the partial text** and mark the message as stopped. **Retry** needs care: resend the same history, replace the failed reply instead of adding another, and use an idempotency approach on the server if the request has side effects. Also handle **navigation away** by aborting in an effect cleanup, or the stream keeps running in the background.',
        'Persisting the conversation is a design decision. Keeping it in component state is fine for a demo, but a real product stores messages on the server (so a refresh or another device does not lose them) and sends only what the model needs. Give every message a stable `id` for keys and for features such as feedback and regeneration, and store the **final** text when the stream completes, not every fragment. If a request is interrupted, decide whether the partial message is saved, shown as incomplete, or discarded, and make that choice visible.',
      ],
      walkthrough: {
        title: 'What happens when the user presses Stop',
        steps: [
          'The user sends a question. The status moves to `submitted`, an empty assistant message is added and the indicator appears.',
          'The first chunk arrives after about a second. The status becomes `streaming`, text starts to grow in the bubble and the send button turns into Stop.',
          'After a few sentences the user realises the answer is going the wrong way and presses Stop, which calls `controller.abort()`.',
          'The pending `reader.read()` rejects with an `AbortError`. The catch block treats it as normal, leaves the partial text in place and sets the status back to `idle`.',
          'On the server, the request signal fires, the SDK stream is aborted and the model stops generating, so the remaining tokens are never produced or billed.',
          'The message is marked as stopped, and a Regenerate action lets the user ask again. The next question starts a clean request with the partial answer in the history.',
        ],
      },
    },
    {
      heading: 'Rendering, scrolling and accessibility',
      paragraphs: [
        'Appending a token to state many times a second makes React re-render the message list constantly. Keep it cheap: update **only the streaming message** (as the hook does by mapping on `id`), memoise finished messages so that they do not re-render, and avoid re-parsing the whole history each time. If rendering still lags, **batch** updates by collecting incoming text and flushing it once per animation frame, which looks identical to the reader and costs far less. Render the message as **plain text** while it streams. Parsing markdown on every fragment is slow and shows half-formed syntax, and the safe-rendering lesson covers how to do it correctly.',
        '**Scrolling** needs a rule: keep the view pinned to the bottom while the user has not scrolled up, and stop following as soon as they scroll away to read, with a "jump to latest" button to return. Respect `prefers-reduced-motion` and avoid smooth-scrolling on every token. Keep the **input and Stop button reachable**, preserve the draft if the request fails, and make Enter send while Shift+Enter inserts a new line, with a visible hint.',
        '**Accessibility** is easy to get wrong with streaming content. A screen reader should not announce every token, so do not put the growing text itself in an `aria-live` region. Instead announce **state changes** ("Assistant is responding", "Response complete" or "Response stopped") in a polite live region, and let users move through the finished messages as normal text. Give the log a role and label (a `role="log"` container or a labelled list), make the input labelled, keep focus in the input after sending, and make sure every control, including Stop, Copy and Retry, works with the keyboard.',
        'Libraries can remove the plumbing. The **Vercel AI SDK** provides a `useChat` hook and server helpers that handle streaming, message state, stop and retry, and it supports several model providers. Use one when it fits, but know what it does underneath, because you will debug streams, aborts and partial messages, and its API changes between major versions, so read the current docs and pin the version instead of copying examples from older posts.',
      ],
      callout: {
        tone: 'tip',
        title: 'Test streaming on the deployed site',
        body: 'A stream that looks perfect on localhost can arrive as one lump in production when a proxy or runtime buffers it. Check the headers, the hosting limits and the first-token time on the real deployment.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'MDN explains [using readable streams](https://developer.mozilla.org/en-US/docs/Web/API/Streams_API/Using_readable_streams) and [server-sent events](https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events). The Anthropic guide to [streaming messages](https://platform.claude.com/docs/en/build-with-claude/streaming) lists the event types, and the AI SDK documentation covers its [chatbot UI](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot).',
      ],
    },
  ],
  takeaways: [
    'A streaming chat is a chunked HTTP response: the server writes fragments and the browser reads them with a reader and decoder.',
    'Chunks are bytes and not messages; decode with `stream: true` and use explicit framing for structured data.',
    'Model the states (idle, submitted, streaming, error) and make the button switch between Send and Stop.',
    'AbortController stops the stream on both sides, and the partial text is kept.',
    'Update only the streaming message, keep it as plain text, and batch updates if rendering lags.',
    'Announce state changes in a live region, not every token, and pin scrolling only while the user is at the bottom.',
  ],
  recall: [
    {
      prompt: 'Why call `decoder.decode(value, { stream: true })`?',
      answer: 'A multi-byte character can be split across chunks, and `stream: true` holds the partial bytes until the rest arrive.',
    },
    {
      prompt: 'How do you stop a streaming reply on both client and server?',
      answer: 'Abort the fetch with an AbortController. The server sees the request signal fire and aborts the model stream, so generation and billing stop.',
    },
    {
      prompt: 'What should the live region announce in a streaming chat?',
      answer: 'State changes such as responding, complete or stopped, not every token of the growing text.',
    },
    {
      prompt: 'Why test a stream on the deployed site?',
      answer: 'Proxies, CDNs or the runtime can buffer the response so it arrives in one piece, even though it streams on localhost.',
    },
  ],
  exercises: [
    {
      title: 'Find the streaming bugs',
      prompt:
        'This chat hook has at least six problems with streaming, state, stopping or rendering. List them and write the corrected version of the read loop and the catch block.',
      starter: {
        lang: 'ts',
        file: 'badChat.ts',
        code: `async function send(text: string) {
  const res = await fetch('/api/chat', { method: 'POST', body: JSON.stringify({ text }) });
  const reader = res.body!.getReader();
  let answer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    answer += new TextDecoder().decode(value);
    setMessages([...messages, { role: 'assistant', content: answer }]);
  }
}`,
      },
      hints: [
        'What happens to an emoji split across two chunks?',
        'What is `messages` when the loop runs a second later?',
        'What can the user do if the answer is wrong, or the network fails?',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'goodChat.ts',
          code: `const controller = new AbortController();           // kept in a ref so Stop can call controller.abort()
try {
  const res = await fetch('/api/chat', { method: 'POST', body: JSON.stringify({ text }), signal: controller.signal });
  if (!res.ok || !res.body) throw new Error('Request failed');
  const reader = res.body.getReader();
  const decoder = new TextDecoder();                  // one decoder for the whole stream
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const piece = decoder.decode(value, { stream: true });
    setMessages((current) => current.map((m) => (m.id === replyId ? { ...m, content: m.content + piece } : m)));
  }
} catch (error) {
  if ((error as Error).name !== 'AbortError') setStatus('error');
}`,
        },
      ],
      explanation:
        'The original creates a new decoder per chunk and so can corrupt split characters, uses a stale messages value, has no status, abort, response check or error handling, and re-renders the entire list each chunk.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A working streaming chat against a real model with Stop, Retry, correct states, sensible scrolling and keyboard and screen reader support.',
    minutes: 120,
    steps: [
      'Create a route handler that streams model text to the browser, with the key on the server, input validation and the request signal passed to the SDK.',
      'Write the `useChat` hook and the UI with the four states, a Send and Stop button, a retry on error and a stopped marker. Test Stop, an offline error and a reload.',
      'Add scroll behaviour that follows the stream only while the user is at the bottom, with a jump-to-latest button, and a polite live region that announces state changes only.',
      'Deploy it and check that the first token arrives quickly and the text streams in pieces. Record the first-token time, then measure render cost in the Performance panel and batch updates per animation frame if needed.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why use a single TextDecoder with the stream option for a streamed response?',
      [
        'To keep characters split across chunks intact',
        'To make the network faster',
        'To compress the text before display',
        'To avoid needing the fetch API',
      ],
      0,
      'Chunks are bytes. A character can straddle two chunks, and a stream-mode decoder holds the partial bytes until the rest arrive.',
    ),
    q(
      undefined,
      'What does calling abort() on the AbortController do for the user?',
      [
        'Stops the read and the server\'s generation',
        'Deletes the whole stored conversation for the user',
        'Retries the request automatically with the same input',
        'Switches over to a cheaper model for the next reply',
      ],
      0,
      'Aborting makes the pending read reject and fires the request signal on the server, which stops generation and therefore the cost.',
    ),
    q(
      'Spot the bug',
      'After a few chunks the message list shows only the latest piece of text. What is the cause?',
      [
        'The update uses a stale messages value',
        'The decoder is created only once',
        'The loop reads until done is true',
        'The fetch call includes a signal',
      ],
      0,
      'Inside the long-lived loop, messages is the value from the render that started it. Use the functional update form so that each chunk builds on the current state.',
      `for (;;) {\n  const { done, value } = await reader.read();\n  if (done) break;\n  answer += decoder.decode(value, { stream: true });\n  setMessages([...messages, { id, role: 'assistant', content: answer }]);\n}`,
    ),
    q(
      undefined,
      'What should an aria-live region announce for a streaming reply?',
      [
        'State changes, such as complete or stopped',
        'Every new token as soon as it appears on screen',
        'Nothing at all, in any situation whatsoever',
        'The model name and version used for the reply',
      ],
      0,
      'Announcing every token makes a screen reader unusable. Announce the states and let people read the finished text normally.',
    ),
    q(
      'Which is better',
      'The stream is smooth locally but arrives in one block in production. What should you check first?',
      [
        'Buffering by a proxy, CDN or runtime',
        'The colour of the message bubble',
        'The length of the system prompt',
        'The version of TypeScript',
      ],
      0,
      'Intermediaries often buffer responses. Check headers, hosting streaming support and time to first byte on the deployed site.',
    ),
    q(
      undefined,
      'The user presses Stop halfway through a reply. What is the best behaviour?',
      [
        'Keep the partial text and mark it stopped',
        'Remove the message completely',
        'Show a generic error page',
        'Restart the answer from the beginning',
      ],
      0,
      'A stop is a normal outcome. The partial answer is still useful, so keep it, show that it was stopped and offer a way to regenerate.',
    ),
  ],
};
