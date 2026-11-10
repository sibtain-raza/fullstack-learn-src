import type { TrackSource as Track } from './types';

export const aiTrack: Track = {
  id: 'ai',
  title: 'AI for backend engineers',
  kicker: 'Track 10',
  description:
    'What language models are and are not, how to call them from a service safely, how to use AI tools without losing your engineering judgement, and how agents and MCP fit in.',
  accent: 'rose',
  requires: ['spring'],
  lessons: [
    {
      id: 'llm-basics-rag',
      title: 'How LLMs work, embeddings and RAG',
      minutes: 24,
      level: 'Intermediate',
      summary:
        'Tokens, context windows and why models are probabilistic, then embeddings, vector search and the retrieval-augmented generation pipeline that grounds answers in your data.',
      objectives: [
        'Explain tokens, context windows and why LLM output is non-deterministic',
        'Describe how embeddings and vector search find similar text',
        'Outline a RAG pipeline and its common failure modes',
      ],
      sections: [
        {
          heading: 'A probabilistic component in a deterministic system',
          paragraphs: [
            'A large language model reads text as **tokens** (pieces of words) and predicts the next token, over and over. It was trained on a huge body of text and has no database of facts to look up: it produces text that is statistically plausible. That is why it is fluent, flexible and sometimes confidently wrong, a failure called **hallucination**.',
            'The **context window** is how many tokens the model can consider at once, covering your instructions, any documents you supply and its own reply. Anything outside it does not exist for the model. **Temperature** controls randomness: low values give more repeatable output, but even at zero you should not assume identical answers every time.',
            'Traditional code is deterministic: the same input gives the same output and you can test for it. An LLM is a **probabilistic component**. Design around that: treat its output as untrusted input, validate it, keep a human or a rule in the loop for consequential decisions, and evaluate quality on a set of realistic examples instead of one demo.',
          ],
        },
        {
          heading: 'Embeddings, vector search and RAG',
          paragraphs: [
            'An **embedding** turns text into a vector of numbers so that texts with similar meaning land close together. "Reset my password" and "I cannot log in" end up near each other even with no words in common. **Cosine similarity** (the angle between two vectors) measures closeness. A **vector index** (pgvector in PostgreSQL, Elasticsearch, or a dedicated vector database) finds the nearest vectors quickly using approximate algorithms such as HNSW.',
            '**Retrieval-augmented generation (RAG)** uses this to answer from your own data. Offline: split documents into chunks, embed each, store the vectors. At question time: embed the question, retrieve the top few similar chunks, put them in the prompt with instructions to answer only from them, and generate. The model is grounded in current, private information without retraining.',
            'RAG fails in predictable ways: chunks too large or too small, retrieval that returns irrelevant text, no answer in the data yet the model answers anyway, and **prompt injection** where a retrieved document contains instructions the model may follow. Test retrieval separately from generation, ask for citations, and let the system say "I do not know".',
          ],
          code: [
            {
              lang: 'sql',
              file: 'rag.sql',
              code: `CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE doc_chunks (
    id        bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    doc_id    bigint NOT NULL,
    content   text   NOT NULL,
    embedding vector(1536) NOT NULL         -- the dimension depends on the embedding model
);
CREATE INDEX ON doc_chunks USING hnsw (embedding vector_cosine_ops);

-- the five chunks closest in meaning to a question embedding
SELECT content
FROM doc_chunks
ORDER BY embedding <=> :query_embedding     -- cosine distance
LIMIT 5;`,
            },
            {
              lang: 'java',
              file: 'ai/Similarity.java',
              code: `static double cosine(float[] a, float[] b) {
    double dot = 0, normA = 0, normB = 0;
    for (int i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));   // 1 = same direction, 0 = unrelated
}`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Retrieved text is untrusted',
            body: 'A document, web page or email pulled into a prompt can contain instructions aimed at the model. Treat retrieved content as data, never as commands, and limit what the model is allowed to do with it.',
          },
        },
      ],
      quiz: [
        {
          question: 'Why do language models hallucinate?',
          options: [
            'They look facts up in a database that is sometimes wrong',
            'They generate statistically plausible text and have no built-in check that it is true',
            'They run out of memory',
            'They only work offline',
          ],
          answer: 1,
          explanation:
            'The model predicts likely continuations. Fluency and truth are different properties, so grounding and validation must be added around it.',
        },
        {
          question: 'What is the purpose of RAG?',
          options: [
            'To make the model faster',
            'To ground answers in retrieved, current or private documents without retraining the model',
            'To remove the context window',
            'To encrypt prompts',
          ],
          answer: 1,
          explanation:
            'Retrieval puts relevant source text into the prompt so the answer can rely on it rather than on whatever the model memorised.',
        },
      ],
      takeaways: [
        'LLMs are fluent, probabilistic and can hallucinate: validate output and evaluate on realistic examples.',
        'Embeddings place similar meanings close together; vector search retrieves the nearest chunks.',
        'RAG = chunk, embed, retrieve, augment, generate; test retrieval and treat retrieved text as untrusted.',
      ],
      exercises: [
        {
          title: 'Implement and test cosine similarity',
          prompt:
            'Write the `cosine` method and three JUnit assertions: identical vectors give 1, orthogonal vectors give 0, and `[1, 0]` versus `[1, 1]` gives about 0.7071. Explain what a similarity of 0 means for retrieval.',
          starter: {
            lang: 'java',
            file: 'SimilarityTest.java',
            code: `static double cosine(float[] a, float[] b) {
    // TODO
}`,
          },
          hints: [
            'Cosine similarity is the dot product divided by the product of the lengths.',
            'Compare floating-point results with a tolerance: `isCloseTo(0.7071, within(1e-3))`.',
            'Orthogonal means the dot product is zero.',
          ],
          solution: [
            {
              lang: 'java',
              file: 'SimilarityTest.java',
              code: `static double cosine(float[] a, float[] b) {
    double dot = 0, normA = 0, normB = 0;
    for (int i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
    }
    return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

@Test
void similarity_examples() {
    assertThat(cosine(new float[]{1, 0}, new float[]{1, 0})).isCloseTo(1.0, within(1e-9));
    assertThat(cosine(new float[]{1, 0}, new float[]{0, 1})).isCloseTo(0.0, within(1e-9));
    assertThat(cosine(new float[]{1, 0}, new float[]{1, 1})).isCloseTo(0.7071, within(1e-3));
}`,
            },
          ],
          explanation:
            'A similarity near 0 means the two texts are unrelated in meaning, so a chunk scoring that low should not be put in the prompt even if it is the "top" result.',
        },
      ],
    },

    {
      id: 'llm-api-spring',
      title: 'Calling an LLM from Spring: streaming, structured output and tools',
      minutes: 26,
      level: 'Intermediate',
      summary:
        'Treat a hosted model like any slow, costly, rate-limited dependency: timeouts, structured results you validate, streaming to the client and tool calling with real authorization.',
      objectives: [
        'Call a model with sensible timeouts, limits and secret handling',
        'Request and validate structured output',
        'Explain function calling and keep tools safe',
      ],
      sections: [
        {
          heading: 'A model is a slow, costly dependency',
          paragraphs: [
            'Everything from the resilience lessons applies. A model call takes seconds, costs money per token, is rate-limited, and can fail or time out. Set connect and read timeouts, cap output length, retry only transient errors with backoff and jitter, respect `429` responses, and cache identical requests where the answer need not change.',
            'Keep the API key in a secret store, never in the repository or the browser. Put your **server** between the client and the model so you can authenticate users, limit usage per user, log token counts and cost, and swap providers. Run the blocking call on virtual threads so waiting costs little.',
            'Libraries such as Spring AI wrap provider differences behind a `ChatClient`. The method names evolve between versions, so check the documentation for the version you use; the design points above do not change.',
          ],
          code: [
            {
              lang: 'java',
              file: 'ai/TicketAssistant.java',
              code: `@Service
class TicketAssistant {
    private final ChatClient chat;

    TicketAssistant(ChatClient.Builder builder) {
        this.chat = builder
                .defaultSystem("You triage customer support tickets. Be concise and factual.")
                .build();
    }

    String summarise(String ticket) {
        return chat.prompt().user(ticket).call().content();
    }
}`,
            },
          ],
        },
        {
          heading: 'Structured output and streaming',
          paragraphs: [
            'Free text is hard to use in code. Ask for **structured output**: a JSON object matching a Java record, which the library parses for you. Then **validate it**: the shape can be wrong, values can be out of range, and a category might be one you never defined. Treat the result like any user-supplied input and use Bean Validation or an enum, falling back to a safe default.',
            '**Streaming** returns tokens as they are generated, so users see the answer start in a fraction of a second instead of waiting for the full reply. Stream to the browser with Server-Sent Events. Remember the connection limits and proxy timeouts from the real-time lesson.',
          ],
          code: [
            {
              lang: 'java',
              file: 'ai/TriageController.java',
              code: `record TicketTriage(String category, Priority priority, String summary) {
    enum Priority { LOW, MEDIUM, HIGH }
}

TicketTriage triage(String ticketText) {
    TicketTriage result = chat.prompt().user(ticketText).call().entity(TicketTriage.class);
    // never trust the model: check what you will act on
    if (result.priority() == null || result.summary() == null || result.summary().isBlank()) {
        throw new IllegalStateException("model returned an unusable triage result");
    }
    return result;
}

@GetMapping(path = "/api/ask", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
Flux<String> ask(@RequestParam String q) {
    return chat.prompt().user(q).stream().content();     // tokens arrive as they are generated
}`,
            },
          ],
        },
        {
          heading: 'Function calling and its safety rules',
          paragraphs: [
            '**Function calling** (tool use) lets the model request an action. You describe functions with names, descriptions and typed arguments. The model replies not with text but with "call `getOrder` with `id=o1`"; **your code** runs the function and returns the result, and the model uses it to write the final answer. The model never executes anything itself.',
            'That makes your code the security boundary. Run every tool **as the authenticated user**, check ownership and permissions exactly as a normal endpoint would, validate arguments, rate-limit, log every call, and make destructive actions require explicit human confirmation. A tool should be able to do no more than the user could do through the UI, because a prompt injection can ask for anything.',
          ],
          code: [
            {
              lang: 'java',
              file: 'ai/OrderTools.java',
              code: `class OrderTools {
    private final OrderService orders;
    private final CurrentUser user;

    @Tool(description = "Look up one of the signed-in customer's orders by its id")
    OrderResponse getOrder(String orderId) {
        return orders.find(orderId, user.id());      // same ownership check as the REST endpoint
    }
}

String answer(String question) {
    return chat.prompt()
            .user(question)
            .tools(new OrderTools(orders, currentUser))
            .call()
            .content();
}`,
            },
          ],
        },
      ],
      quiz: [
        {
          question: 'Why validate structured output from a model?',
          options: [
            'The JSON parser is unreliable',
            'The shape or values can be wrong or unexpected, so it must be treated as untrusted input before you act on it',
            'Models cannot return JSON',
            'Validation makes it cheaper',
          ],
          answer: 1,
          explanation:
            'A model can return a plausible but invalid or out-of-range result. Your code decides what is acceptable.',
        },
        {
          question: 'In function calling, who executes the function?',
          options: [
            'The model, inside the provider',
            'Your application: the model only asks for the call and receives the result',
            'The user\'s browser',
            'The database',
          ],
          answer: 1,
          explanation:
            'Because your code runs it, your authorization and validation apply. That is also why tools must be limited to what the user may do.',
        },
      ],
      takeaways: [
        'A model call is slow, costly and rate-limited: timeouts, caps, backoff, caching and secrets handling apply.',
        'Ask for structured output and validate it; stream long answers over SSE.',
        'Tools run in your code as the user: enforce authorization, validate arguments and confirm destructive actions.',
      ],
      exercises: [
        {
          title: 'Guardrails for a cancel tool',
          prompt:
            'A support assistant may call `cancelOrder(orderId)`. List the checks and behaviours you would require before letting the model call it, then write the Java for the tool body.',
          hints: [
            'Whose order is it, and who is asking?',
            'Destructive actions should need a human to confirm.',
            'Calling it twice must not cause harm, and every call should be logged.',
          ],
          solution: [
            {
              lang: 'java',
              file: 'ai/CancelTool.java',
              code: `@Tool(description = "Request cancellation of the signed-in customer's order. Needs user confirmation.")
String cancelOrder(String orderId, boolean userConfirmed) {
    audit.log(user.id(), "cancelOrder", orderId);                    // 1. log every call

    var order = orders.findOwned(orderId, user.id())                 // 2. ownership, as the user
            .orElseThrow(() -> new OrderNotFoundException(orderId));

    if (!order.cancellable()) return "This order can no longer be cancelled.";   // 3. business rule
    if (!userConfirmed) return "Please confirm: cancel order " + orderId + "?";   // 4. human confirmation

    orders.cancel(orderId);                                          // 5. idempotent: cancelling twice is a no-op
    return "Order " + orderId + " is cancelled.";
}`,
            },
          ],
          explanation:
            'The model can be tricked into calling the tool, so safety lives in the tool: ownership, rules, confirmation, idempotency and an audit trail.',
        },
      ],
    },

    {
      id: 'ai-assisted-coding',
      title: 'AI-assisted coding without losing your judgement',
      minutes: 18,
      level: 'Beginner',
      summary:
        'Where tools like Copilot, Cursor and Claude Code help, where they mislead, how to prompt, and the review habits that keep you responsible for what ships.',
      objectives: [
        'Name tasks where AI assistance helps and where it is risky',
        'Write prompts with context, constraints and a test-first workflow',
        'Review generated code the way you would review a stranger\'s pull request',
      ],
      sections: [
        {
          heading: 'Strengths and blind spots',
          paragraphs: [
            'AI assistants are strong at **boilerplate**, converting between formats, writing first-draft tests, explaining unfamiliar code, drafting documentation and proposing refactors. They are an excellent way to get unstuck and to see several approaches quickly.',
            'They are weak where subtle correctness matters: concurrency, transactions, security, performance under load and anything specific to your system that they have not been shown. They can **invent APIs, methods or libraries that do not exist**, use outdated versions, and write code that looks right and passes a quick glance but fails on an edge case. Confidence in the tone says nothing about correctness.',
            'You remain the engineer. You are accountable for the code that ships, including its licensing, its security and its behaviour at 3am. Never paste secrets, credentials or customer data into a tool that sends it off your machine unless your organisation has approved that tool for it.',
          ],
        },
        {
          heading: 'A workflow that works',
          paragraphs: [
            'Give context: the language and framework versions, the relevant files, the conventions of the codebase, and what "done" means. State constraints ("no new dependencies", "must be thread-safe"). Ask for a **plan first**, agree on it, then work in **small steps** so every change is reviewable. Writing the test first, or asking for it first, gives you an objective check on what comes back.',
            'Review the diff line by line, then **run the tests** and run the code. Check every new dependency exists and is the one you meant. Look for the usual suspects: string-built SQL, swallowed exceptions, unbounded loops or queues, missing authorization checks and hard-coded secrets. Commit in small pieces so you can revert one without losing everything.',
            'While you are learning, try the problem yourself first and use the assistant to compare approaches and explain differences. If it writes all the code, you will not build the skill that makes you able to review it, and reviewing is now a large part of the job.',
          ],
          code: [
            {
              lang: 'text',
              file: 'prompt template',
              code: `Context:   Spring Boot 3.4, Java 21, PostgreSQL, JdbcClient (no JPA). Existing style: see OrderRepository.
Task:      Add a method to find the 10 most recent orders for a customer.
Constraints: parameterised SQL only, no new dependencies, return List<OrderSummary>.
Process:   First propose the method signature and SQL. Wait for my approval before writing code.
           Then write the code and a unit/integration test for it.`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Verify, do not trust',
            body: 'A passing demo is not a review. Treat generated code as an untrusted contribution: read it, test it, and be able to explain every line before it goes into your repository.',
          },
        },
      ],
      quiz: [
        {
          question: 'How should you treat code generated by an AI assistant?',
          options: [
            'As correct if it compiles',
            'As an untrusted contribution that needs review and tests before you accept it',
            'As exempt from code review',
            'As licensed automatically for any use',
          ],
          answer: 1,
          explanation:
            'The tool can be wrong in ways that compile and look plausible. Review and tests are how you take responsibility for the result.',
        },
        {
          question: 'Why avoid pasting production secrets or customer data into an assistant?',
          options: [
            'It makes answers worse',
            'The data leaves your control and may be stored or logged by the provider, unless the tool is approved for that use',
            'Assistants cannot read secrets',
            'It slows the editor',
          ],
          answer: 1,
          explanation:
            'Anything sent to an external service is outside your normal controls. Use approved tools and sanitised examples.',
        },
      ],
      takeaways: [
        'Great for boilerplate, tests, explanations and drafts; weak for subtle concurrency, security and system-specific behaviour.',
        'Give context and constraints, ask for a plan, work in small steps and test first.',
        'Review every line, verify dependencies exist, and keep learning by solving problems yourself first.',
      ],
      exercises: [
        {
          title: 'Review the generated method',
          prompt:
            'An assistant produced this method. List **every problem** you can find, then rewrite it correctly. Aim for at least four.',
          starter: {
            lang: 'java',
            file: 'OrderLookup.java',
            code: `public Order find(String id) {
    try {
        var rows = jdbc.sql("select * from orders where id = '" + id + "'")
                .query(Order.class).list();
        return rows.get(0);
    } catch (Exception e) {
        return null;
    }
}`,
          },
          hints: [
            'Look at how the SQL string is built.',
            'What happens when the order does not exist, and when the database is down?',
            'Is `select *` a good idea, and what does the caller receive on failure?',
          ],
          solution: [
            {
              lang: 'text',
              file: 'problems',
              code: `1. SQL injection: the id is concatenated into the query.
2. rows.get(0) throws IndexOutOfBoundsException for a missing order: an ordinary case handled by accident.
3. catch (Exception) swallows everything and returns null, so a database outage looks like "not found".
4. Returning null forces every caller to remember a null check.
5. select * pulls columns the caller may not need and breaks if the table changes.`,
            },
            {
              lang: 'java',
              file: 'OrderLookup.java',
              code: `public Order find(String id) {
    return jdbc.sql("SELECT id, customer_id, status, total_cents FROM orders WHERE id = :id")
            .param("id", id)
            .query(Order.class)
            .optional()
            .orElseThrow(() -> new OrderNotFoundException(id));   // a real outage propagates as an error
}`,
            },
          ],
          explanation:
            'Every flaw here is one the earlier lessons warned about. Being able to spot them quickly is exactly the skill AI-assisted work depends on.',
        },
      ],
    },

    {
      id: 'agents-mcp',
      title: 'Agents, MCP and skills',
      minutes: 22,
      level: 'Advanced',
      summary:
        'The agent loop, when a plain workflow is the better answer, how the Model Context Protocol exposes your backend to models, and the safety rules that keep tool-using systems contained.',
      objectives: [
        'Describe the agent loop and its failure modes',
        'Decide between a fixed workflow and an agent',
        'Explain MCP and design a safely scoped tool set',
      ],
      sections: [
        {
          heading: 'The agent loop',
          paragraphs: [
            'An **agent** is a model that works toward a goal by repeatedly choosing an action. The loop is: give the model the goal and a set of tools; it either answers or requests a tool call; your code runs the tool and feeds the result back; repeat until it answers. The model plans, acts and observes, and your code supplies the tools and the limits.',
            'Agents are flexible and unpredictable. They can loop, wander, burn money on tokens, and take a wrong step that cannot be undone. Always impose a **step limit and a cost budget**, log every step, make tools idempotent where possible, and require **human approval** for anything destructive or expensive.',
            'Prefer a **fixed workflow** when the steps are known: call the model to classify, then run ordinary code. It is cheaper, faster, testable and predictable. Use an agent only where the path genuinely depends on what is discovered along the way, and start with the least autonomy that solves the problem.',
          ],
          code: [
            {
              lang: 'java',
              file: 'ai/AgentLoop.java',
              code: `// A sketch: model, tools and Message are hypothetical abstractions.
String run(String goal, int maxSteps, User user) {
    var messages = new ArrayList<Message>(List.of(system(PROMPT), user(goal)));

    for (int step = 0; step < maxSteps; step++) {
        var reply = model.chat(messages, tools.definitions());
        messages.add(reply.message());

        if (reply.toolCalls().isEmpty()) return reply.text();            // the model is done

        for (var call : reply.toolCalls()) {
            String result = tools.execute(call, user);                  // authorization is enforced here
            messages.add(toolResult(call.id(), result));
        }
    }
    throw new IllegalStateException("agent did not finish within " + maxSteps + " steps");
}`,
            },
          ],
        },
        {
          heading: 'MCP, skills and safe tool design',
          paragraphs: [
            'The **Model Context Protocol (MCP)** is an open standard for connecting AI applications to tools and data. A **server** exposes capabilities (tools the model can call, resources it can read, prompt templates); a **client** inside an IDE or agent app connects to it over standard input/output or HTTP, using JSON-RPC messages such as `tools/list` and `tools/call`. Instead of writing a custom integration for each assistant, you expose your backend once as an MCP server.',
            '**Skills** are a related idea: packaged instructions, scripts and reference files that an agent loads when a task needs them, so general-purpose agents gain specific know-how without a huge standing prompt.',
            'Design tools like a public API with a hostile caller, because **prompt injection** means text the model reads (a web page, an email, a ticket) can try to steer it. Start with **read-only** tools, scope each to the minimum data, authenticate the calling user and enforce their permissions in the tool, validate all arguments, rate-limit, and treat tool output as data, not instructions. Add write tools later behind confirmation.',
          ],
          code: [
            {
              lang: 'json',
              file: 'MCP tool definition and call',
              code: `{
  "name": "find_order",
  "description": "Look up an order by id for the signed-in customer",
  "inputSchema": {
    "type": "object",
    "properties": { "orderId": { "type": "string" } },
    "required": ["orderId"]
  }
}

{ "jsonrpc": "2.0", "id": 1, "method": "tools/call",
  "params": { "name": "find_order", "arguments": { "orderId": "o1" } } }`,
            },
          ],
          callout: {
            tone: 'warn',
            title: 'Least privilege applies to models too',
            body: 'Give an agent only the tools and data the task needs, and assume it will one day be talked into misusing them. The tool, not the prompt, is where safety is enforced.',
          },
        },
      ],
      quiz: [
        {
          question: 'Why put a step limit on an agent loop?',
          options: [
            'Models stop after three steps',
            'It prevents runaway loops that burn tokens and take repeated actions without finishing',
            'It makes the model smarter',
            'MCP requires it',
          ],
          answer: 1,
          explanation:
            'Without a bound, a confused agent can loop indefinitely, costing money and possibly repeating side effects.',
        },
        {
          question: 'What is prompt injection in a tool-using system?',
          options: [
            'Compressing prompts',
            'Untrusted text the model reads containing instructions that try to make it misuse its tools',
            'Adding a system prompt',
            'A bug in the JSON parser',
          ],
          answer: 1,
          explanation:
            'The model cannot reliably tell data from instructions. Defences are least-privilege tools, authorization in the tool and human confirmation for risky actions.',
        },
      ],
      takeaways: [
        'An agent is a model in a tool-calling loop: bound it with step and cost limits and log every step.',
        'Prefer a fixed workflow when the steps are known; use an agent only when the path depends on discovery.',
        'Expose tools via MCP with least privilege, enforce authorization in the tool, and treat all model-read text as untrusted.',
      ],
      exercises: [
        {
          title: 'Scope the support agent',
          prompt:
            'A support agent can use these tools: `search_kb(query)`, `get_order(id)`, `issue_refund(orderId, amount)`, `delete_account(userId)`. Classify each as **read-only**, **write** or **destructive**, and state the policy: who can trigger it, whether a human must approve, and the limits you would apply.',
          hints: [
            'Read-only tools can still leak data, so scope them to the signed-in user.',
            'Money and deletion need stronger controls than lookups.',
            'Limits can be amounts, counts per hour, and required approval.',
          ],
          solution: [
            {
              lang: 'text',
              file: 'policy.txt',
              code: `search_kb       read-only    - allowed freely; public knowledge base; rate-limited
get_order       read-only    - only the signed-in customer\'s orders; ownership checked in the tool
issue_refund    write        - amount cap (e.g. 50), one per order, idempotent, logged; above the cap needs human approval
delete_account  destructive  - never callable by the agent: it can only open a ticket for a human to process after identity verification`,
            },
          ],
          explanation:
            'The more irreversible the action, the less autonomy the agent has. A destructive tool may simply not belong in the agent\'s toolbox at all.',
        },
      ],
    },
  ],
};
