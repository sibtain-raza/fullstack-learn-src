import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const toolsRagAgents: LessonSource = {
  id: 'ai-tools-rag-agents',
  title: 'Tools, retrieval and agents from the interface side',
  level: 'Advanced',
  summary:
    'How models call tools, how retrieval grounds answers in your data, what MCP is for and when an agent is worth its cost, with a focus on what the frontend must show: sources, progress, approvals and recoverable failures.',
  objectives: [
    'Explain the tool-use loop and where your code, not the model, executes the action',
    'Describe retrieval-augmented generation and design an interface that shows sources and handles missing context',
    'Decide between a single call, a workflow and an agent, and design progress, approval and failure states for agentic features',
  ],
  sections: [
    {
      heading: 'Tool use: the model asks, your code acts',
      paragraphs: [
        'A model on its own only produces text. **Tool use** lets it request an action: you describe a set of tools (a name, a description and a JSON schema for the arguments), and when the model decides one is needed it replies with a **tool call** instead of a final answer, such as `search_orders` with `{ "customerId": "c_42" }`. The key point is that **the model never runs anything**. Your server receives the request, validates the arguments, performs the action with the **current user\'s permissions**, and sends the result back so that the model can continue. The loop repeats until the model produces a final answer.',
        'This has direct consequences for the frontend. Each tool call is a **visible event** that you can show ("Searching orders...", "Reading the document...") so that a long task does not look frozen, and so that people can see what the assistant did. Arguments come from a model that can be wrong or manipulated, so they are **untrusted input**: validate them with a schema, check authorisation for the real user, apply limits, and make destructive tools require explicit **confirmation** with a readable summary. Keep the tool set **small and well described**, because a clear name and description lets the model choose correctly and a vague one leads to the wrong call.',
        'Streaming and tools combine: the reply arrives as a sequence of blocks (text, then a tool call, then more text after the result), and your UI renders each kind differently. Give each tool a **display component**, a status (running, done, failed) and, for failures, a message that a person can act on. Store tool calls and results with the conversation so that a reload shows the same history, and be careful about which tool results you reveal to the user, since a result may contain data they should not see in full.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'lib/agentTurn.ts',
          code: `import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';

const client = new Anthropic();

const LookupArgs = z.object({ orderId: z.string().regex(/^ord_[a-z0-9]+$/) });

const tools: Anthropic.Tool[] = [
  {
    name: 'lookup_order',
    description: 'Look up the status of one order that belongs to the current customer.',
    input_schema: {
      type: 'object',
      properties: { orderId: { type: 'string', description: 'Order id such as ord_abc123' } },
      required: ['orderId'],
    },
  },
];

export async function answer(userId: string, messages: Anthropic.MessageParam[]) {
  for (let step = 0; step < 5; step++) {                        // a hard cap on loop length
    const response = await client.messages.create({
      model: 'claude-opus-5-5', max_tokens: 2000, tools, messages,
    });
    if (response.stop_reason !== 'tool_use') return response;   // final answer (or refusal, or cut-off)

    messages.push({ role: 'assistant', content: response.content });
    const results: Anthropic.ToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;
      const args = LookupArgs.safeParse(block.input);           // model arguments are untrusted
      results.push(
        args.success
          ? { type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(await lookupOrder(userId, args.data.orderId)) }
          : { type: 'tool_result', tool_use_id: block.id, is_error: true, content: 'Invalid order id' },
      );
    }
    messages.push({ role: 'user', content: results });          // all results in one message
  }
  throw new Error('Too many tool steps');
}`,
        },
      ],
    },
    {
      heading: 'Retrieval: grounding answers in your data',
      paragraphs: [
        'A model knows nothing about your product, your documents or last week\'s changes. **Retrieval-augmented generation (RAG)** supplies that knowledge at question time: split your documents into passages, store them in a **search index** (often using **embeddings**, numeric vectors that make "similar meaning" searchable, sometimes combined with keyword search), find the passages most relevant to the question, and include them in the prompt with an instruction to answer **only from those passages**. It is cheaper and fresher than retraining, and it lets you control which documents each user may see.',
        'RAG\'s weaknesses are the interface\'s problem. If retrieval finds the wrong passages, the answer is wrong but fluent. If nothing relevant exists, a model may still produce something plausible. So the design shows its work: **citations** that link each claim to the passage and document, a visible list of **sources** used, a clear **"I could not find this in the documents"** state, and a way to open the source and check. Apply **access control at retrieval time** (filter by what this user is allowed to read), because a model will happily repeat anything placed in its context.',
        'Quality depends on unglamorous details: how documents are split, whether titles and dates travel with passages, how many passages are included, and whether results are re-ranked. Test retrieval **separately from generation** with the eval approach from the previous lesson: for each question, was the right passage retrieved? Many "model" failures turn out to be retrieval failures. Keep **freshness** in mind too, with a way to re-index when documents change, and show the document date so users can judge currency.',
      ],
    },
    {
      heading: 'MCP, agents and when they are worth it',
      paragraphs: [
        'Writing a custom integration for every tool and every assistant does not scale. The **Model Context Protocol (MCP)** is an open standard for connecting AI applications to tools and data: a server exposes tools, resources and prompts over a common protocol, and any compatible client (an editor, a chat app, your own product) can use them. As a frontend developer you meet it in two ways: using MCP servers to give your coding assistant access to things like your design files, docs or browser, and, less often, building one to expose your product\'s capabilities. Treat each server as **code with access**: install only trusted ones, grant least privilege, and be aware that tool descriptions and results are themselves text that can carry injection.',
        'An **agent** runs the tool loop with more freedom: it plans, calls tools repeatedly, reads results, adjusts and decides when it is finished. That suits open-ended tasks such as researching a topic, fixing a bug across files or preparing a report, and it costs more in tokens, time and variability. The rule from the first lesson holds: **use the simplest shape that works**. If the steps are known, a **workflow** in your own code (extract, validate, draft) is cheaper, faster and testable. Reach for an agent when you cannot know the steps in advance, and bound it with a **step cap, a time limit and a budget**.',
        'Agentic interfaces need their own patterns. Show a **live task view** with the plan, the current step and what has been done, and let the user **stop or redirect** at any point. Ask for **approval before irreversible steps** with a precise summary and an easy way to decline. Make results **reviewable**: a diff for changes, sources for facts, a log of tool calls. Handle **long runs** with background execution, notifications and resumable state instead of a tab that must stay open. And design the failure states: a tool error, a step limit reached or a budget exhausted should end in a clear partial result and a next action, not a spinner.',
      ],
      walkthrough: {
        title: 'A support assistant answering "where is my order?"',
        steps: [
          'The user asks about order ord_8841. The server calls the model with two tools, `lookup_order` and `search_help_articles`, and the signed-in user\'s id.',
          'The model replies with a tool call for `lookup_order`. The UI shows "Checking your order..." because the tool-call block streamed in.',
          'The server validates the id against the schema, confirms the order belongs to this user, fetches the status and returns it as the tool result.',
          'The model asks for `search_help_articles` with "delivery delay". Retrieval returns three passages filtered to public articles. The UI shows "Reading help articles...".',
          'The final answer streams: the order is delayed in transit, and the help article says what to do after seven days, with a citation link to that article.',
          'No refund tool was offered at all in this flow. If it had been, the UI would show the amount and order and ask the user to confirm before the server executed it.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Every tool is an attack surface',
        body: 'A tool the model can call is a tool an attacker can try to make it call. Offer the fewest tools that do the job, validate arguments, enforce permissions on the server and confirm anything irreversible.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Anthropic\'s [tool use overview](https://platform.claude.com/docs/en/agents-and-tools/tool-use/overview) explains the loop in detail, and [modelcontextprotocol.io](https://modelcontextprotocol.io/introduction) describes MCP. The [AI SDK documentation](https://ai-sdk.dev/docs/introduction) shows how tool calls and results appear in a chat UI, and the [OWASP LLM Top 10](https://genai.owasp.org/llm-top-10/) covers excessive agency and insecure tool handling.',
      ],
    },
  ],
  takeaways: [
    'In tool use the model requests an action and your server validates, authorises and executes it.',
    'Show tool calls as visible events with status, and treat their arguments as untrusted input.',
    'RAG puts relevant passages into the prompt; show citations, sources and a clear not-found state.',
    'Apply access control at retrieval time and test retrieval separately from generation.',
    'MCP standardises how assistants connect to tools; trust and permissions matter for every server.',
    'Prefer a workflow to an agent, cap agents by steps, time and budget, and ask approval for irreversible steps.',
  ],
  recall: [
    {
      prompt: 'Who executes a tool call: the model or your code?',
      answer: 'Your code. The model only requests it, and your server validates the arguments, checks permissions and runs the action.',
    },
    {
      prompt: 'Why should a RAG interface show citations?',
      answer: 'Retrieval can fetch the wrong passages and the answer will still read fluently, so users need sources to check claims.',
    },
    {
      prompt: 'When is a workflow better than an agent?',
      answer: 'When the steps are known in advance, because a workflow in your code is cheaper, faster, more predictable and easier to test.',
    },
    {
      prompt: 'What limits should an agent loop have?',
      answer: 'A maximum number of steps, a time limit and a token or cost budget, ending in a clear partial result.',
    },
  ],
  exercises: [
    {
      title: 'Design an agentic feature',
      prompt:
        'An assistant in a project-management app can search tasks, create tasks, reassign tasks and delete projects. Decide which tools to expose, which need confirmation, what the interface shows during a three-step request, and how you would limit and log it.',
      starter: {
        lang: 'text',
        file: 'design.txt',
        code: `Tools to expose (and why / why not):
Confirmation needed for:
UI during "move all my overdue tasks to next week":
Limits:
Logging:`,
      },
      hints: [
        'Which tool could cause the biggest harm if triggered by an attacker?',
        'What should the user see before 40 tasks are changed?',
        'What does the user see if step two fails?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Expose: search_tasks (read), create_task, update_task_due_date. Do not expose delete_project; deletion stays a manual action.
Confirmation: any bulk change. Show "Move 14 tasks from <dates> to <date>?" with a list and Confirm / Cancel; single creations
can run with an undo.
UI: a task view showing "Searching overdue tasks (14 found)", then the confirmation, then "Updating 14 tasks (6 of 14)", then a
result with an Undo and a link to the filtered view. A Stop button works throughout; a failure reports how many were updated.
Limits: at most 5 model steps, 50 task changes per request, a time limit, per-user rate limit; arguments validated by schema;
the server checks the user\'s project permissions on every call.
Logging: store each tool call with arguments, result, user and time; log refusals, confirmations and cancellations; alert on
unusual volumes.`,
        },
      ],
      explanation:
        'The design removes the most destructive tool, requires confirmation with an exact summary for bulk changes, bounds the loop and records every action so that mistakes are visible and reversible.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'An assistant with one read tool and one retrieval source, a chat UI that shows tool status and citations, and an eval of its tool and retrieval choices.',
    minutes: 150,
    steps: [
      'Implement the tool loop with a read-only tool (for example, looking up a record by id), a zod-validated argument check, a step cap and user-scoped permissions. Render tool calls with running, done and failed states.',
      'Add retrieval over a small set of markdown documents using embeddings or simple keyword search, filter by an access label, and show citations with links and a "not found in the documents" state.',
      'Create 20 questions, including five that have no answer in the documents and three injection attempts hidden in a document. Measure whether the right passage is retrieved and whether the answer cites it.',
      'Add one write tool that requires a confirmation dialog showing exactly what will change, and log every tool call. Write down which tools you refused to add and why.',
    ],
  },
  quiz: [
    q(
      undefined,
      'In a tool-use loop, who actually performs the requested action?',
      [
        'Your server code',
        'The model itself',
        'The user\'s browser',
        'The model provider\'s servers',
      ],
      0,
      'The model only asks for a tool call. Your code validates the arguments, applies permissions, runs the action and returns the result.',
    ),
    q(
      undefined,
      'Why should a retrieval-based answer show its sources?',
      [
        'So users can check the claims',
        'To make the reply longer',
        'To avoid using embeddings',
        'To hide the model name',
      ],
      0,
      'Retrieval can pick the wrong passages and the model can still sound sure. Sources make the answer checkable.',
    ),
    q(
      'Spot the bug',
      'What is the problem with this tool handler?',
      [
        'Model-supplied input is used without checks',
        'The function uses template strings',
        'The tool name is in lower case',
        'The query is too short',
      ],
      0,
      'Arguments come from a model that can be wrong or manipulated. Validate them with a schema and check the user\'s permission before touching data.',
      `async function runTool(block: { name: string; input: any }) {\n  if (block.name === 'run_sql') return db.query(block.input.sql);   // executes whatever the model wrote\n}`,
    ),
    q(
      undefined,
      'Steps are known: extract fields, validate, then draft a reply. Which shape fits?',
      [
        'A workflow written in your code',
        'An open-ended autonomous agent',
        'A single prompt with no checks',
        'A human doing every step by hand',
      ],
      0,
      'Known steps suit a deterministic workflow, which is cheaper, faster and easier to test than letting an agent decide the order.',
    ),
    q(
      'Which is better',
      'An agent may delete customer records. Which control is most important?',
      [
        'Approval with an exact summary',
        'A friendlier tone in replies',
        'A larger context window',
        'Faster streaming output',
      ],
      0,
      'Irreversible actions need a person to confirm exactly what will happen, backed by server-side permission checks.',
    ),
    q(
      undefined,
      'Where should access control for documents in RAG be applied?',
      [
        'At retrieval, before text reaches the model',
        'Only in the prompt wording',
        'After the answer has been shown',
        'Nowhere, since the model decides',
      ],
      0,
      'Anything placed in the context can appear in a reply. Filter passages by what the user may read before they are added to the prompt.',
    ),
  ],
};
