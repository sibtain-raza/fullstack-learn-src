import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const observabilityTracing: LessonSource = {
  id: 'aip-observability-tracing',
  title: 'Observability for LLM applications: traces, spans, metrics, logs and feedback',
  level: 'Advanced',
  summary:
    'How to see inside a running LLM system: traces and spans for each model call, retrieval and tool step; what to record (prompts, outputs, tokens, latency, cost, model version, user feedback) and what to redact; OpenTelemetry and its generative-AI conventions; the tools in the field (Langfuse, Phoenix, LangSmith); online evaluation and sampling; and alerts that catch quality, cost and latency drift.',
  objectives: [
    'Model an LLM request as a trace with spans for retrieval, model calls, tools and post-processing',
    'Choose which attributes to capture (tokens, latency, cost, versions, feedback) and which data to redact or sample',
    'Instrument code with OpenTelemetry-style spans and explain why semantic conventions are still changing',
    'Define metrics, dashboards and alerts for quality, latency, cost and safety, and connect traces back to the eval set',
  ],
  sections: [
    {
      heading: 'Why ordinary monitoring is not enough',
      paragraphs: [
        'Conventional application monitoring tells you whether the service is **up and fast**: request rate, error rate, latency, CPU. An LLM application can pass all of those and still be failing, because its worst failures are **silent**: a fluent but wrong answer returns HTTP 200 in 900 milliseconds. To find those failures you must record **what the system actually did**: the prompt that was sent, the passages retrieved, the tools called and their results, the model\'s output, and what happened next. The earlier lessons depended on this: error analysis needs traces to read, the RAG diagnosis needs the retrieved passages, the cost model needs token counts, and the security range needs to see tool calls. **Observability** is the practice of recording enough to answer new questions about behaviour without shipping new code.',
        'The core concept is the **trace**: the full record of one request as it flows through your system, made of nested **spans**, each with a name, start and end time, a parent, and attributes. A support-copilot request might produce a trace with a root span `handle_request`, children `retrieve` (with the query, the number of hits and the top scores), `rerank`, `llm_call` (model, prompt tokens, completion tokens, stop reason, latency), `tool:get_order` (arguments, result size, duration), a second `llm_call`, and `validate_output`. Reading the trace tree shows where time went (is it the model or the retriever?), where cost accrued (which step used the tokens?) and where behaviour went wrong (what exactly was retrieved?). For agents with loops, the trace is the only practical way to understand a run of twenty steps after the fact.',
        '**What to capture per model call**: the model name and exact version, parameters (temperature, max tokens), the messages (or a reference to them), the output, **input and output token counts**, time to first token and total latency, the stop reason, errors and retries, the **prompt version** and application version, a stable **user or session id** (hashed if needed) and any **feedback** (a thumbs rating, an edit, an escalation). From these you derive cost per request (tokens times price), p50 and p95 latency, refusal and truncation rates, and slices by prompt version or customer. **Privacy** matters: prompts and outputs routinely contain personal data. Decide up front what is logged, redact or hash identifiers and sensitive fields before storage, set retention limits, restrict who can read traces, and check applicable data-protection obligations with your legal team (the case-studies lesson raised this for India). Sampling (log everything for errors and flagged cases, a fraction of the rest) controls both cost and exposure.',
      ],
      code: [
        {
          lang: 'python',
          file: 'tracing.py',
          code: `import time
import uuid
from contextlib import contextmanager
from contextvars import ContextVar

_current: ContextVar[str | None] = ContextVar("current_span", default=None)
EXPORTED: list[dict] = []                      # in production: send to a collector (OpenTelemetry, Langfuse, Phoenix...)


@contextmanager
def span(name: str, **attrs):
    """A tiny tracer showing the model: nested spans with timing, a parent id and attributes."""
    sid, parent = uuid.uuid4().hex[:8], _current.get()
    token = _current.set(sid)
    rec = {"id": sid, "parent": parent, "name": name, "attrs": dict(attrs), "start": time.perf_counter()}
    try:
        yield rec["attrs"]                     # the body can add attributes as it learns them (token counts, scores)
    except Exception as e:
        rec["attrs"]["error"] = type(e).__name__
        raise
    finally:
        rec["duration_ms"] = round((time.perf_counter() - rec["start"]) * 1000, 1)
        _current.reset(token)
        EXPORTED.append(rec)


def redact(text: str) -> str:
    import re
    text = re.sub(r"[\\w.+-]+@[\\w-]+\\.[\\w.]+", "<email>", text)
    return re.sub(r"\\b\\d{10}\\b", "<phone>", text)               # redact BEFORE the data leaves your process


def answer(llm, retriever, question: str, user_hash: str, prompt_version="support_v3"):
    with span("handle_request", user=user_hash, prompt_version=prompt_version):
        with span("retrieve", query=redact(question)) as a:
            hits = retriever(question)
            a["n_hits"], a["top_score"] = len(hits), round(hits[0][0], 2) if hits else None
        with span("llm_call", model="model-x-2025-01", temperature=0.0) as a:
            r = llm.complete([{"role": "user", "content": question + "\\n\\n" + "\\n".join(c for _, c in hits)}], max_tokens=300)
            a["input_tokens"], a["output_tokens"], a["stop_reason"] = r.input_tokens, r.output_tokens, r.stop_reason
            a["cost_usd"] = round(r.input_tokens / 1e6 * 3 + r.output_tokens / 1e6 * 15, 6)       # illustrative prices
        return r.text`,
        },
      ],
    },
    {
      heading: 'Standards, tools, online evaluation and alerts',
      paragraphs: [
        '**OpenTelemetry** (OTel) is the vendor-neutral open standard for traces, metrics and logs, with SDKs in most languages, and your existing services may already export to it. The OpenTelemetry project has been defining **semantic conventions for generative AI**: agreed attribute names for model calls, such as the model name, token usage and operation type, so that tools can interpret spans consistently. As of the sources I could find through search, these conventions were still marked as being in a development status and were reported to be moving between repositories, so attribute names may change between versions; check the official specification at opentelemetry.io before depending on specific names, and isolate attribute naming in one helper function so that an update is a small change. Using OTel means your traces can go to whichever backend you choose and join the traces of the rest of your system (for example, the web request that triggered the LLM call and the database queries behind a tool).',
        'Dedicated **LLM observability tools** build on traces and add features specific to this domain: viewing prompts and outputs side by side, token and cost aggregation, prompt versioning, datasets and evaluation runs, annotation queues for human review, and user-feedback capture. **Langfuse** and **Arize Phoenix** are open-source options (self-hostable), and **LangSmith** is a hosted product from the LangChain team, with others in the same space; I am naming these from memory, as the research for this path did not verify them, so check their current licences, pricing, data-residency options and integrations before choosing. A reasonable evaluation approach is to instrument with OTel or the tool\'s SDK for a week, check that you can answer five real debugging questions quickly, and weigh data-privacy and cost. The Hugging Face Agents Course has a bonus unit on tracing and evaluating agents (the repository was verified to exist) which is a hands-on starting point.',
        '**Online evaluation** runs quality checks on live traffic, because offline golden sets cannot cover everything users do. Apply **cheap automatic checks to all requests** (schema validity, empty or truncated outputs, citation ids that exist in the retrieved set, banned patterns such as leaked secrets, refusal detection) and **model judges to a sample** (the validated judges of the evaluation track), and collect **user signals**: thumbs, edits to a draft, copy events, escalations to a human, re-asks of the same question. Send low-scored and flagged traces to a **review queue**, where a human confirms the failure and adds it to the golden set with its source recorded, closing the loop described in the CI lesson. Be careful with implicit signals (a user not complaining does not mean the answer was right) and with feedback bias (angry users rate more often).',
        '**Metrics and alerts** turn traces into operations. Track, per route and per prompt or model version: request rate; p50 and p95 latency and time to first token; error and retry rates; **tokens per request** and **cost per request and per day**; truncation (`length` stop reason) and refusal rates; tool-call error rates; retrieval health (empty results, low top scores); automatic-check pass rates; judge-score trends on the sample; and thumbs-down rate. Alert on **changes**, not only thresholds: a jump in tokens per request after a prompt change, a rising refusal rate after a provider update, a drop in citation validity. Set a **budget alert** on spend, since a loop bug can burn money overnight. Tag every record with the **prompt version and model version** so that a regression can be tied to the change that caused it, and keep dashboards short enough that people actually look at them.',
      ],
      code: [
        {
          lang: 'python',
          file: 'online_checks.py',
          code: `import re
from collections import Counter


def cheap_checks(trace: dict) -> dict:
    """Deterministic checks run on EVERY request, cheaply, from the recorded trace. Returns flags to count and alert on."""
    out, retrieved_ids = trace["output"], set(trace["retrieved_ids"])
    cited = set(re.findall(r"\\[(c\\d+)\\]", out))
    return {
        "empty": len(out.strip()) == 0,
        "truncated": trace["stop_reason"] == "length",
        "bad_citation": bool(cited - retrieved_ids),                         # cites a passage that was never retrieved: likely invented
        "refusal": out.lower().startswith("i could not find"),
        "secret_leak": bool(re.search(r"(api[_-]?key|BEGIN PRIVATE KEY)", out, re.I)),
        "slow": trace["latency_s"] > 8.0,
    }


def daily_report(traces: list[dict]) -> dict:
    flags = Counter()
    for t in traces:
        flags.update(k for k, v in cheap_checks(t).items() if v)
    n = len(traces)
    cost = sum(t["cost_usd"] for t in traces)
    return {"requests": n, "cost_usd": round(cost, 2), "usd_per_request": round(cost / n, 4),
            **{f"{k}_rate": round(v / n, 3) for k, v in flags.items()}}


def alerts(today: dict, baseline: dict) -> list[str]:
    """Alert on CHANGE versus the recent baseline, not only on fixed thresholds."""
    msgs = []
    if today["usd_per_request"] > 1.5 * baseline["usd_per_request"]:
        msgs.append("cost per request is up more than 50 percent: check prompt length or a tool loop")
    for key in ("truncated_rate", "bad_citation_rate", "refusal_rate"):
        if today.get(key, 0) > baseline.get(key, 0) + 0.03:
            msgs.append(f"{key} rose by more than 3 points: check the last prompt, model or index change")
    return msgs`,
        },
      ],
      walkthrough: {
        title: 'Finding a silent regression from a trace',
        steps: [
          '**Signal:** on Tuesday the daily report shows requests and latency normal, but `bad_citation_rate` has risen from 0.4% to 6% and the thumbs-down rate is up from 4% to 9%. No error alerts fired, because every request returned HTTP 200.',
          '**Slice by version.** The dashboard groups the new rate by prompt version and index build: the rise appears only on index build `2025-03-14` and only for the "returns" topic. The prompt and model are unchanged.',
          '**Open a trace.** One flagged request shows the `retrieve` span with 8 hits and a top score of 0.31, much lower than the usual 0.6 or more, and the `llm_call` span\'s answer citing `[c14]`, which is not among the retrieved ids. The model invented a citation when the context did not contain the answer.',
          '**Cause:** the nightly re-index job for that build dropped the returns policy documents, because a file format change made the parser skip them silently. Retrieval returned weak neighbours, and the prompt\'s "say you cannot find it" instruction was not being followed at this score.',
          '**Fix and prevention:** restore the documents and rebuild the index; add a retrieval-health alert for the share of requests with a top score below 0.4; add an index-build check that compares document counts per topic with the previous build; tighten the refusal threshold; and add 12 returns-policy questions to the golden set with source `production incident`.',
          '**Outcome:** the bad-citation rate returns to 0.5% the next day. Without traces recording retrieved ids and scores, the team would have seen only an unexplained drop in user ratings and might have spent days changing prompts and models instead of fixing the index.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Log the version of everything',
        body: 'Attach the prompt version, model version, index build and application version to every trace. When quality shifts, the first question is "what changed?", and these tags answer it in one query.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The OpenTelemetry documentation and the generative-AI semantic conventions page (located by search in this research; the status was reported as development and the location as moving, so check the official site) define the standard attributes. Langfuse, Arize Phoenix and LangSmith are the tools most often mentioned (named from memory, not verified here), and the Hugging Face Agents Course bonus unit on observability and evaluation (repository verified to exist) is a hands-on introduction. Hamel Husain\'s writing on looking at traces and building annotation tools (located by search, not read in full) explains the review workflow. The next lesson uses these measurements to control cost and latency.',
      ],
    },
  ],
  takeaways: [
    'LLM failures are often silent (HTTP 200 with a wrong answer), so record what the system did: prompts, retrieved passages, tool calls, outputs, tokens, latency and versions.',
    'A trace is a tree of spans for one request; reading it shows where time, cost and errors arise.',
    'Capture model and prompt versions, parameters, token counts, stop reasons and feedback, with redaction, retention limits and sampling for privacy.',
    'OpenTelemetry offers a vendor-neutral format; its generative-AI conventions were still evolving, so isolate attribute names in one place.',
    'Run cheap automatic checks on all traffic and judges on a sample, and send flagged traces to a human review queue that feeds the golden set.',
    'Alert on changes in cost per request, truncation, refusals, citation validity and retrieval health, tagged by version.',
  ],
  recall: [
    {
      prompt: 'What is a trace and what is a span?',
      answer: 'A trace is the full record of one request; spans are its nested timed steps, each with a name, parent and attributes (retrieval, model call, tool call).',
    },
    {
      prompt: 'Why is standard uptime monitoring insufficient for LLM apps?',
      answer: 'Failures are often fluent wrong answers returned successfully and quickly, so you must record and check content and behaviour, not just status and latency.',
    },
    {
      prompt: 'Which attributes should every model-call span record?',
      answer: 'Model and prompt versions, parameters, token counts, latency and time to first token, stop reason, errors and retries, user or session id (hashed) and feedback.',
    },
    {
      prompt: 'How do you handle privacy in traces?',
      answer: 'Redact or hash personal data before storage, limit retention and access, sample non-critical traffic and check data-protection obligations.',
    },
    {
      prompt: 'How do traces improve the golden set?',
      answer: 'Flagged or low-rated traces go to human review, and confirmed failures are added as cases with their source recorded.',
    },
  ],
  exercises: [
    {
      title: 'Instrument your RAG or agent and build a daily report',
      prompt:
        '(1) Add the `span` tracer (or OpenTelemetry) to your pipeline with spans for retrieve, rerank, llm_call and tools, recording versions, tokens, latency and cost. (2) Add redaction for emails and phone numbers before export. (3) Run 100 requests and export the traces to a JSONL file. (4) Implement `cheap_checks`, `daily_report` and `alerts`. (5) Deliberately break something (remove a document from the index, or lengthen a prompt) and show that the report flags it. (6) Write down the five questions that your traces let you answer and one that they cannot.',
      hints: [
        'Record retrieved chunk ids and scores in the retrieve span so that citation validity is checkable.',
        'Keep prompt version and index build in the root span attributes.',
        'Run the break test twice, to see whether the alert fires on change and not only on a fixed limit.',
        'Test the redaction function with a few realistic strings.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_observability.py',
          code: `from tracing import redact
from online_checks import cheap_checks, alerts

def test_redact_removes_email_and_phone():
    out = redact("mail me at asha.k@example.com or call 9876543210")
    assert "example.com" not in out and "9876543210" not in out

def test_bad_citation_is_flagged():
    t = {"output": "See [c14].", "retrieved_ids": ["c1", "c2"], "stop_reason": "end_turn", "latency_s": 1.0, "cost_usd": 0.01}
    assert cheap_checks(t)["bad_citation"] is True

def test_cost_alert_fires_on_change():
    base = {"usd_per_request": 0.010}
    assert alerts({"usd_per_request": 0.020}, base)       # doubled cost triggers a message
    assert not alerts({"usd_per_request": 0.011}, base)   # small drift does not`,
        },
      ],
      explanation:
        'The tests pin the privacy and detection behaviour. The change-based alert test shows why alerts compare against a baseline, so a doubled cost is caught and normal drift is not.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'An instrumented pipeline exporting redacted traces with versions, tokens, latency and cost, automatic online checks, a daily report with change-based alerts, and a demonstrated detection of a deliberately introduced regression.',
    minutes: 150,
    steps: [
      'Instrument the pipeline with spans and attributes, tagging prompt, model and index versions on the root span.',
      'Add redaction and sampling rules and write tests for them.',
      'Run 100 or more requests and build the report and alerts from the exported traces.',
      'Introduce a regression, confirm the report flags it and use the trace tree to find the cause.',
      'Write the review-queue procedure: which traces go to a human, who reviews, and how confirmed failures join the golden set.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A service returns HTTP 200 quickly, yet users receive wrong answers. What does this show?',
      [
        'Status and latency monitoring cannot catch content failures',
        'The model must be overloaded, so it replies without thinking',
        'The load balancer is dropping the correct answers it receives',
        'The dashboards need more colours to display the error codes',
      ],
      0,
      'LLM failures are often silent, so you need traces and content-level checks, not only uptime metrics.',
    ),
    q(
      'Which is better',
      'You want to learn why a request was slow and expensive. Which record helps most?',
      [
        'A trace with timed spans and token counts for each step',
        'A single log line with the final status code and total time',
        'A count of requests per minute grouped by the user name',
        'A copy of the final answer text without any timing details',
      ],
      0,
      'Spans show which step took time and used tokens, so you can locate cost and latency in the pipeline.',
    ),
    q(
      'Spot the bug',
      'Traces store full user messages, including phone numbers and emails, in a vendor tool with no retention limit. What is the problem?',
      [
        'Personal data is stored without redaction or retention limits',
        'Messages should never be stored, because traces cannot hold any text',
        'Phone numbers inside a trace make the spans impossible to nest correctly',
        'The vendor tool will refuse to display messages that are longer than a line',
      ],
      0,
      'Redact before export, limit retention and access, and check legal obligations. Capturing everything forever creates exposure.',
      `span("llm_call", prompt=user_message)   # raw message exported`,
    ),
    q(
      undefined,
      'Which alert design is better for catching a prompt regression?',
      [
        'Alert when tokens per request or truncation rise versus the recent baseline',
        'Alert only when the server returns a 500 error response to a user',
        'Alert once a month when the total spend passes a round number',
        'Alert whenever any request takes longer than one millisecond',
      ],
      0,
      'Change-based alerts on behaviour metrics catch quality and cost shifts that error alerts miss.',
    ),
    q(
      'Predict the output',
      'A trace cites `[c14]` but the retrieve span returned ids c1 and c2. What does `cheap_checks` set?',
      [
        '`bad_citation` is True',
        '`empty` is True',
        '`truncated` is True',
        '`secret_leak` is True',
      ],
      0,
      'The cited id set minus the retrieved id set is non-empty, so the citation is flagged as likely invented.',
      `cheap_checks({"output": "See [c14].", "retrieved_ids": ["c1","c2"], "stop_reason": "end_turn", "latency_s": 1.0, "cost_usd": 0.01})`,
    ),
    q(
      undefined,
      'Why tag every trace with prompt, model and index versions?',
      [
        'To tie a quality change to the change that caused it',
        'To make traces smaller, since versions compress better than text',
        'To stop the provider from changing the model during the day',
        'To avoid sampling, because tagged traces can all be stored free',
      ],
      0,
      'When quality shifts, the first question is what changed, and version tags answer it in one query.',
    ),
  ],
};
