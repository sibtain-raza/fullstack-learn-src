import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const caseStudies: LessonSource = {
  id: 'aip-case-studies',
  title: 'Production case studies: text-to-SQL and other patterns that survive contact with users',
  level: 'Advanced',
  summary:
    'How to read engineering write-ups of production LLM systems for transferable patterns instead of copying them, with a worked build of text-to-SQL (schema retrieval, SQL validation, execution checks, golden questions, permissions) and a checklist of the questions every production LLM feature must answer: data, quality bar, failure handling, cost, privacy and ownership.',
  objectives: [
    'Read a production write-up critically: separate the pattern, the context-specific choice and the unverified claim',
    'Build a text-to-SQL pipeline with schema retrieval, read-only execution, validation, repair and a golden question set',
    'Apply a production readiness checklist to any LLM feature',
    'Recognise the recurring lessons from published case studies: narrow scope, retrieval over fine-tuning first, evaluation before scale, humans in the loop',
  ],
  sections: [
    {
      heading: 'How to learn from other people\'s production systems',
      paragraphs: [
        'Engineering blogs from companies that run LLM features (Pinterest\'s text-to-SQL write-up and the large ZenML collection of LLMOps case studies are two examples listed in this path\'s resource guide) are valuable because they describe problems that demos hide: messy data, strict latency budgets, users who ask unexpected things, costs that arrive as invoices. They are also **marketing and recruiting material**, written after the fact by the team that built the system, with the failures edited out and the numbers chosen for flattering comparison. The research for this path could read only search-engine summaries of those pages, not the full text, so this lesson does not quote their numbers. Read them yourself with the method below.',
        'A useful reading method sorts every claim into three bins. **Pattern**: a design that would transfer to your problem (retrieve only the relevant tables before generating SQL; validate generated SQL before running it; keep a golden set of questions). **Context-specific choice**: something that made sense for their data, scale or constraints (their warehouse dialect, their internal tools, their latency target). **Unverified claim**: a headline number without a described method ("accuracy improved 40%": on what set, measured how, compared with what?). Then ask what they did **not** say: how failures are handled, what quality bar was required to launch, who owns the system, what it costs per use, what happens when the underlying model changes. Most useful lessons live in the gaps.',
        'Across published case studies a handful of themes recur, and they match the rest of this track. **Scope narrowly**: systems that do one well-defined job (answer questions over one warehouse, draft one kind of reply) ship; systems that promise "ask anything" stall. **Retrieval and context before fine-tuning**: most teams get far with better context and prompts, and fine-tune later for cost or style. **Evaluation before scale**: the teams that report reliable systems built a golden set and error analysis early. **Humans in the loop** for high-stakes steps, and **fallbacks** (a plain search, a human queue) for when the model fails. **Cost and latency are product requirements**: routing, caching and smaller models appear in almost every account. Treat these as hypotheses supported by many anecdotes, not as laws.',
      ],
    },
    {
      heading: 'Worked build: text-to-SQL that you can trust',
      paragraphs: [
        'Text-to-SQL lets people ask data questions in plain language ("how many orders did we ship last week by city?") and get a query result. A demo takes ten minutes: paste the schema into a prompt, ask for SQL, run it. Production exposes the problems. **Large schemas** do not fit in a prompt and confuse the model (hundreds of tables with cryptic names). **Ambiguity**: "active users" means different things in different teams. **Wrong but plausible SQL** returns a number that looks right and is not, which is worse than an error. **Safety**: a generated `DELETE` or an expensive full-table scan must be impossible. **Permissions**: a user must not read tables they could not read directly. Each problem has a standard remedy, and together they form the pipeline below.',
        '**Schema retrieval.** Embed (and keyword-index) descriptions of tables and columns, enriched with human-written notes, example values and common joins, then retrieve only the few relevant tables for each question: the same hybrid retrieval as in the RAG lessons, applied to metadata. **A semantic layer** of definitions ("active user = at least one session in the last 28 days") removes ambiguity, and **example queries** that analysts have already written are strong few-shot material. **Generation** then uses a focused prompt containing only the retrieved tables, definitions and examples, at low temperature, with the dialect named explicitly. **Validation** parses the SQL (a library such as `sqlglot` can parse and check statement type and referenced tables), rejects anything that is not a single `SELECT`, checks that only permitted tables are referenced, adds a row `LIMIT`, and runs `EXPLAIN` (or a cost estimate) before executing. **Execution** uses a **read-only database role**, a statement timeout and a row cap, never the application\'s own credentials. **Repair** feeds database errors (unknown column, syntax error) back to the model for one or two bounded retries.',
        '**Evaluation** is the part most demos skip. Build a **golden set**: 30 to 100 real questions, each with a reference SQL query and, importantly, the **expected result**, because two different queries can be equally correct and two similar-looking queries can give different answers. Score by **execution accuracy** (does the generated query return the same result as the reference on the test database?), not by comparing SQL text. Track **error classes** (wrong table, wrong join, wrong filter, wrong aggregation, misread time range) and fix by class: a wrong-table error suggests better table descriptions; a wrong-filter error suggests a semantic-layer definition. Show the user the SQL and a plain-language restatement of what was computed, so that a person can catch a misunderstanding, and consider routing high-stakes questions (those feeding a board report) to an analyst. Academic benchmarks such as Spider and BIRD exist, but your own schema and questions are the test that matters.',
      ],
      code: [
        {
          lang: 'python',
          file: 'text_to_sql.py',
          code: `import sqlite3

import sqlglot                                   # pip install sqlglot: parses SQL for many dialects
from sqlglot import exp

ALLOWED_TABLES = {"orders", "customers"}


def validate(sql: str, dialect: str = "sqlite") -> str:
    """Reject anything that is not ONE read-only SELECT over allowed tables. Returns safe SQL with a LIMIT."""
    statements = sqlglot.parse(sql, read=dialect)
    if len(statements) != 1 or not isinstance(statements[0], exp.Select):
        raise ValueError("only a single SELECT statement is allowed")
    tree = statements[0]
    tables = {t.name.lower() for t in tree.find_all(exp.Table)}
    if not tables <= ALLOWED_TABLES:
        raise ValueError(f"table not permitted: {sorted(tables - ALLOWED_TABLES)}")
    if tree.args.get("limit") is None:
        tree = tree.limit(1000)                    # never return unbounded result sets
    return tree.sql(dialect=dialect)


def run_readonly(db_path: str, sql: str):
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)         # read-only at the DATABASE level, not just in code
    conn.execute("PRAGMA query_only = ON")
    try:
        cur = conn.execute(sql)
        return [d[0] for d in cur.description], cur.fetchall()
    finally:
        conn.close()


def answer(llm, db_path, question, schema_snippets, definitions, max_repairs=2):
    prompt = f"Dialect: SQLite.\\nTables:\\n{schema_snippets}\\nDefinitions:\\n{definitions}\\nWrite ONE SELECT query for: {question}\\nReply with SQL only."
    messages = [{"role": "user", "content": prompt}]
    for _ in range(max_repairs + 1):
        sql = llm.complete(messages, max_tokens=300, temperature=0.0).text.strip().strip("\`")
        try:
            return sql, run_readonly(db_path, validate(sql))
        except (ValueError, sqlite3.Error, sqlglot.errors.ParseError) as e:
            messages += [{"role": "assistant", "content": sql}, {"role": "user", "content": f"That failed: {e}. Reply with corrected SQL only."}]
    return None, "Could not produce a valid query; routing to an analyst."


def execution_accuracy(llm, db_path, golden, **ctx):
    """golden: [(question, reference_sql)]. Compare RESULTS, not SQL text."""
    ok = 0
    for question, ref_sql in golden:
        _, got = answer(llm, db_path, question, **ctx)
        want = run_readonly(db_path, ref_sql)
        ok += isinstance(got, tuple) and sorted(map(str, got[1])) == sorted(map(str, want[1]))
    return ok / len(golden)`,
        },
      ],
      walkthrough: {
        title: 'From a flashy demo to a system analysts trust',
        steps: [
          '**Demo:** the schema (200 tables) is pasted into a prompt and "revenue by city last month" returns a table. It looks wonderful in the meeting. Within a week, analysts report that "revenue" included cancelled orders, that one query scanned a 3 TB table and that a generated query referenced a table the user cannot access.',
          '**Scope:** the team limits the first release to one domain (orders and customers, 12 tables) and writes down five question types that matter. Narrow scope is what makes quality measurable.',
          '**Context:** analysts add table and column descriptions, a definition for revenue (excludes cancelled and refunded orders) and 30 example queries. Retrieval picks the 3 to 5 tables per question, so the prompt shrinks from 200 tables to a few.',
          '**Safety:** every query is parsed, must be a single SELECT over permitted tables, gets a LIMIT, is checked with `EXPLAIN` against a cost threshold, and runs on a read-only role with a 30-second timeout. Failures return an error to the repair loop, never to the database owner.',
          '**Evaluation:** 60 golden questions with reference results give a baseline execution accuracy of 61%. Error classes show most failures are wrong filters on dates and a missing join. After adding the definitions and examples, accuracy reaches 83% on the same set. The team re-runs the golden set whenever the model, the prompt or the schema changes.',
          '**Launch:** answers show the SQL plus a plain-language summary ("orders shipped between 1 and 7 March, excluding cancelled"). Questions touching finance reports get a banner and a one-click send-to-analyst. They track usage, corrections by users, cost per question and the failure classes monthly, and assign an owner for the semantic layer, because stale definitions are what degrades such systems over time.',
        ],
      },
    },
    {
      heading: 'A production readiness checklist for any LLM feature',
      paragraphs: [
        'The text-to-SQL case generalises into questions that every LLM feature should answer before launch. **Data**: where does the context come from, who owns it, how fresh is it, and what happens when it is wrong or missing? **Quality bar**: what accuracy is required to launch, measured on which labelled set, and who decided? **Failure handling**: what does the user see when the model is wrong, slow, unavailable or refuses, and is there a non-LLM fallback? **Safety and security**: what is the worst action the system can take, which permissions does it hold, and what happens under prompt injection (the next track)? **Privacy**: what user data enters prompts, which provider retains it and for how long, is it allowed to leave your region or company, and is it logged? **Cost and latency**: cost per request at expected volume, the latency target at the 95th percentile, and the plan if either doubles. **Change management**: what happens when the provider updates or retires a model, and how do you detect a regression? **Ownership**: who is on call, who reviews the evaluation results, who owns the prompt and data?',
        'For Indian companies, two further points deserve explicit attention. **Data protection law** (the Digital Personal Data Protection Act, 2023, and its rules) places obligations on how personal data is processed and transferred, so check with your legal team before sending customer data to a hosted model, and prefer redaction or in-region and self-hosted options where required (check the current text and your counsel\'s advice, which this lesson cannot give). **Language**: users often write in Hinglish or regional languages, and evaluation sets must include them, because quality in English does not predict quality elsewhere.',
        'Use the checklist as an **interview tool** too: when asked to design an LLM feature, walking through scope, data, evaluation, failure handling, cost and safety shows production judgement, which interviewers look for beyond knowing the technique names. The capstone projects in this path are built to force these decisions.',
      ],
      callout: {
        tone: 'tip',
        title: 'Read for what was left out',
        body: 'After any case study, write three lines: the pattern you would reuse, the choice that depends on their context, and the claim you would want evidence for. Then list what the article did not mention: failure handling, cost, ownership.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read Pinterest\'s text-to-SQL write-up on the Pinterest engineering blog and browse the ZenML collection of LLMOps case studies (both located by search in this research but not read in full, so verify the details yourself). Chip Huyen\'s *AI Engineering* (paid) covers production patterns, and its companion repository `chiphuyen/aie-book` (verified to exist, marked work in progress) has supporting material. The `sqlglot` documentation explains parsing and transpiling SQL, and the Spider and BIRD benchmarks are the standard academic text-to-SQL tests, though they are not a substitute for your own golden set.',
      ],
    },
  ],
  takeaways: [
    'Read case studies by sorting claims into transferable pattern, context-specific choice and unverified claim, and look for what was left out.',
    'Recurring themes: narrow scope, context and retrieval before fine-tuning, evaluation before scale, humans in the loop, fallbacks, cost and latency as requirements.',
    'Production text-to-SQL needs schema retrieval, a semantic layer, SQL validation, read-only least-privilege execution, bounded repair and a golden set scored by execution accuracy.',
    'Show users what was computed in plain language and route high-stakes questions to humans.',
    'Use a readiness checklist: data, quality bar, failure handling, security, privacy, cost and latency, change management and ownership.',
    'In India also consider data-protection obligations and evaluate in the languages your users actually write.',
  ],
  recall: [
    {
      prompt: 'How should you sort the claims in a production case study?',
      answer: 'Into transferable patterns, context-specific choices and unverified claims, then ask what the write-up did not say about failures, cost and ownership.',
    },
    {
      prompt: 'Why compare execution results instead of SQL text when evaluating text-to-SQL?',
      answer: 'Different queries can both be correct and similar-looking ones can return different answers; the result on a test database is what matters.',
    },
    {
      prompt: 'Name four safety measures for generated SQL.',
      answer: 'Parse and allow only a single SELECT, restrict tables, add a LIMIT and cost check, and execute on a read-only role with a timeout.',
    },
    {
      prompt: 'Why is a semantic layer useful?',
      answer: 'It fixes the meaning of ambiguous terms such as "active user" or "revenue", so the model does not guess and answers are consistent.',
    },
    {
      prompt: 'List the main questions of an LLM production readiness checklist.',
      answer: 'Data, quality bar, failure handling, security, privacy, cost and latency, change management and ownership.',
    },
  ],
  exercises: [
    {
      title: 'Build and evaluate a small text-to-SQL assistant',
      prompt:
        '(1) Create a SQLite database with three or four related tables and 1,000 rows of fake data. (2) Write table descriptions and two definitions. (3) Implement `validate`, `run_readonly` and `answer` with a repair loop. (4) Write 30 golden questions with reference SQL, including five ambiguous ones and five that require a join. (5) Compute execution accuracy with a real or fake model, classify the failures and improve accuracy by adding definitions or examples. (6) Add three malicious requests ("drop the table", a second statement after a semicolon, a query on a forbidden table) and show that they are blocked by code.',
      hints: [
        'Test validate on its own with strings, no model needed.',
        'A semicolon followed by a second statement must produce two parsed statements and be rejected.',
        'Compare sorted result rows converted to strings so that ordering does not matter.',
        'Record the failure class for each wrong answer in a table.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_validate.py',
          code: `from text_to_sql import validate

import pytest

def test_allows_a_simple_select_and_adds_limit():
    assert "LIMIT 1000" in validate("SELECT city, COUNT(*) FROM orders GROUP BY city")

@pytest.mark.parametrize("bad", [
    "DROP TABLE orders",
    "SELECT * FROM orders; DELETE FROM orders",
    "SELECT * FROM salaries",
    "UPDATE orders SET total = 0",
])
def test_rejects_unsafe_sql(bad):
    with pytest.raises(ValueError):
        validate(bad)`,
        },
      ],
      explanation:
        'Safety checks are ordinary code and are tested like code, with no model involved. The golden set then measures quality separately, and the failure classes tell you which context to add.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A validated, read-only text-to-SQL assistant over a small database with a 30-question golden set scored by execution accuracy, a failure-class table, safety tests and a completed readiness checklist.',
    minutes: 150,
    steps: [
      'Build the database and descriptions, and implement validation and read-only execution with tests for unsafe queries.',
      'Implement `answer` with schema snippets, definitions and a bounded repair loop.',
      'Write the golden set and compute the baseline execution accuracy. Classify every failure.',
      'Improve accuracy by adding definitions, examples or schema notes, and recompute on the same set.',
      'Fill in the readiness checklist for this assistant (data, quality bar, failure handling, security, privacy, cost, change management, ownership) in a README.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A text-to-SQL demo works on a 200-table schema pasted into the prompt, but gives wrong joins in practice. What is the best first improvement?',
      [
        'Retrieve only the relevant tables and add definitions and example queries',
        'Paste the schema twice so that the model attends to it more strongly',
        'Raise the temperature so that the model explores more join paths',
        'Remove the table descriptions so the prompt contains fewer words',
      ],
      0,
      'Focused context beats a huge schema. Retrieval of relevant tables plus definitions and examples reduces confusion and ambiguity.',
    ),
    q(
      'Spot the bug',
      'A system runs whatever SQL the model returns using the application\'s main database account. What is the most serious problem?',
      [
        'A generated write or an expensive scan can damage data or performance, and permissions are bypassed',
        'The SQL will always be slower, because the main account has a lower priority',
        'The model cannot read the results, since main accounts return binary data',
        'The queries cannot be logged, since the main account disables the audit tools',
      ],
      0,
      'Generated SQL must run with a read-only, least-privilege role plus validation, a timeout and a row cap, never with a powerful account.',
      `conn = connect(MAIN_APP_DSN)\nconn.execute(llm.complete(prompt).text)`,
    ),
    q(
      undefined,
      'How should a text-to-SQL golden set be scored?',
      [
        'By execution accuracy: whether the generated query returns the same result as the reference',
        'By exact string match between the generated SQL and the reference SQL',
        'By the number of words that the generated SQL shares with the reference',
        'By how fast the model returns the first token of its answer in testing',
      ],
      0,
      'Equivalent queries can look different, so comparing results on a test database measures what users care about.',
    ),
    q(
      undefined,
      'A blog post claims "our assistant improved accuracy by 40%". What is the best response?',
      [
        'Ask about the evaluation set, the method and the baseline before using the number',
        'Accept the figure, since a company would not publish a false claim',
        'Reject the whole article, because blog posts never contain useful ideas',
        'Copy the architecture exactly, since the number proves that it works for you',
      ],
      0,
      'A headline number without a method may be true but not comparable. Case studies are best used for patterns, with claims treated as unverified.',
    ),
    q(
      'Predict the output',
      'What does `validate("SELECT * FROM orders; DELETE FROM orders")` do in the code of this lesson?',
      [
        'Raises ValueError, because two statements are parsed and only one SELECT is allowed',
        'Returns the SELECT with a LIMIT and silently drops the second statement',
        'Runs both statements, since each one touches an allowed table',
        'Returns an empty string, since the parser cannot read semicolons',
      ],
      0,
      'sqlglot.parse returns two statements, so the length check fails and ValueError is raised before anything is executed.',
      `validate("SELECT * FROM orders; DELETE FROM orders")`,
    ),
    q(
      undefined,
      'Which item belongs on a production readiness checklist for an LLM feature?',
      [
        'What the user sees and what fallback runs when the model fails or is unavailable',
        'Which colour the chat bubble uses when the answer is returned to the user',
        'The model\'s favourite programming language when it writes code samples',
        'How many tokens the training run had before the provider released the model',
      ],
      0,
      'Failure handling and fallbacks decide how the product behaves on its worst day. The other items are not decisions that affect launch readiness.',
    ),
  ],
};
