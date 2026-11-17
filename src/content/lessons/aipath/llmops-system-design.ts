import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const llmopsSystemDesign: LessonSource = {
  id: 'aip-llmops-system-design',
  title: 'LLMOps system design: requirements, data, model, serving, monitoring and cost in one design',
  level: 'Advanced',
  summary:
    'A repeatable framework for designing a production LLM system end to end, applied to a worked example (an internal knowledge assistant for 20,000 employees): clarify requirements and quality bars, size the load and cost, choose build or buy, design ingestion and retrieval, serving and fallbacks, security and permissions, evaluation and monitoring, rollout and operations, then state trade-offs and risks as an interviewer or architecture review would expect.',
  objectives: [
    'Apply a design framework: requirements, scale and cost estimates, data, model and serving, evaluation, security, operations',
    'Estimate request rates, token volumes and monthly cost from stated usage assumptions',
    'Justify build-versus-buy, model tiering, caching and fallback decisions with numbers',
    'Present trade-offs, failure modes and a phased rollout in an interview or design review',
  ],
  sections: [
    {
      heading: 'A framework for the whole system',
      paragraphs: [
        'The preceding lessons gave you the components. System design is deciding **which components, in what arrangement, for which requirements**, and defending the choices with numbers and trade-offs. The research for this path found the pre-LLM machine-learning design material (Chip Huyen\'s systems-design booklet and her interview book, both verified to exist and dated before the LLM era) and her *AI Engineering* book (paid), as the best-supported references; the frameworks below combine that tradition with the practices of this track, so use them as a structure to think with, not as a standard. The same framework serves in a real architecture review and in an AI system-design interview round, which the next lesson practises.',
        'The framework has seven steps. **1. Requirements**: who uses it, for what jobs, in which languages; functional scope (what it will and will not do), **quality bar** (what accuracy or groundedness is required, measured how, and what an error costs), latency targets (TTFT and total), availability, **security and privacy constraints** (data classification, residency, permissions model), and budget. Ask clarifying questions and write down assumptions. **2. Scale and cost estimate**: users, requests per day, peak-to-average ratio, tokens per request, which gives requests per second, daily tokens and monthly cost, the napkin maths of the model-API and inference lessons. **3. Data**: sources, formats, volume, freshness, ownership, permissions, and how it is ingested, cleaned, chunked, indexed and kept up to date. **4. Model and serving**: build or buy, tiering and routing, prompt and context design, retrieval and tools, caching, fallbacks, and how it is served. **5. Evaluation**: golden set, metrics by component, judges, CI gates, human review. **6. Security and safety**: injection, permissions, data leakage, abuse and cost controls. **7. Operations**: observability, rollout, on-call, incident handling, model and prompt change management, cost reviews, and the roadmap of phases.',
        'Two habits distinguish strong designs. **Start with the simplest architecture that could meet the requirements**, say what would make you add each complexity (a reranker when recall is high but precision low; a router when the cost per request exceeds the budget; self-hosting when volume and privacy justify it), and **state what you would measure to decide**. And **name the failure modes and what the user sees** when each happens: retrieval returns nothing, the model is down, a document is stale, the answer is flagged unsafe. Designs that only describe the happy path read as demos.',
      ],
    },
    {
      heading: 'Worked example: an internal knowledge assistant',
      paragraphs: [
        '**Requirements.** A company with 20,000 employees wants an assistant that answers questions about HR policy, IT support, finance procedures and engineering runbooks from about 40,000 internal documents in Confluence-style wikis, PDFs and ticket histories. Languages: English and Hinglish. Quality bar: at least 90% of answers on a labelled set judged correct and grounded, zero tolerance for leaking documents the asker cannot access, answers must cite sources, and the assistant must say when it does not know. Latency: p95 TTFT under 1.5 seconds and complete answers within 8 seconds. Out of scope: taking actions (for the first phase it only reads and answers). Budget: a target of under 40 dollars per 1,000 employees per month, to be validated.',
        '**Scale and cost estimate.** Assume 25% of employees use it on a typical day (5,000 daily users) with 4 questions each: 20,000 requests a day, an average of 0.23 per second, and a peak of ten times the average at about 2.3 per second during the working-day rush (state the assumptions out loud). Each request carries about 4,000 input tokens (700 instruction, 3,000 retrieved context, 300 conversation history) and 300 output tokens. Daily: 80 million input and 6 million output tokens. At illustrative prices of 3 dollars per million input and 15 per million output tokens, that is `80 × 3 + 6 × 15 = 240 + 90 = 330 dollars` a day, about 10,000 dollars a month, or 500 dollars per 1,000 employees, **over the budget by an order of magnitude** if every request used a large model at those prices. The cost levers of the previous lessons narrow the gap, though they may not close it: prompt caching of the instruction block, 4 reranked passages instead of 10 (input falls toward 2,500 tokens), a small-model route for simple FAQ questions (a majority of traffic), output trimmed to 200 tokens, and response caching for repeated policy questions. The design records the estimate, the lever list and the measurement that will confirm each saving. With these levers the plan code below gives roughly 2,900 dollars a month, about 145 per 1,000 employees: much better, yet still above the 40-dollar target. The honest conclusion for a review is to say so and choose among revising the target, limiting phase one to the departments with the highest value per question, or testing a self-hosted model, instead of hiding the gap. (All prices are illustrative; replace them with current numbers.)',
        '**Data and retrieval.** Connectors ingest each source nightly, with change feeds where available so that updates appear within an hour. Documents are parsed to text with structure preserved (headings, tables), chunked by section with the heading path prepended, enriched with metadata (source, owner, last-updated date, department, **access-control list**), embedded and indexed in both a vector index and a keyword (BM25) index in one search service or in Postgres with pgvector and full-text search, which the company already operates. Retrieval is hybrid with a reranker, **filtered by the asker\'s permissions at query time** using the ACL synced from the identity provider (permission changes must propagate quickly; ingestion must not widen access). Duplicates and superseded versions are tagged and deprioritised; a "last updated" date appears with each citation. Index builds are versioned, compared with the previous build (document counts per source and topic) and promoted only when the checks pass.',
        '**Model and serving.** Buy first: use a hosted frontier model for answers under an enterprise agreement that rules out training on the data and meets the residency requirement (confirm with legal and security; if not satisfied, a self-hosted open model on company GPUs becomes the alternative, evaluated on the same golden set). A small hosted model handles query rewriting, classification and simple answers through a router with escalation. The application sits behind an internal gateway with authentication through single sign-on, per-user rate limits, budget alerts, retries, timeouts and a **fallback**: if the model provider is unavailable, return the top retrieved passages with links (search only) and a notice. Streaming is on. Everything goes through the thin `LLM` interface so that models can be swapped.',
        '**Evaluation, security and operations.** A golden set of 300 questions (stratified by department, language and type, including exceptions, identifiers, unanswerable and permission-boundary cases) runs in CI with retrieval metrics (recall at 4, MRR), validated judges for faithfulness and completeness, and a hard gate that no restricted document appears in any prompt for an unauthorised user. A red-team range covers injection through documents and tickets (the sources are semi-trusted at best) and extraction attempts; the assistant has no tools in phase one, which removes the exfiltration leg of the trifecta. Traces (redacted, with retention limits) record versions, retrieved ids, scores, tokens, latency and cost; dashboards and change-based alerts cover cost per request, refusal rate, bad citations, retrieval health and thumbs-down rate; a weekly review reads 30 traces and adds failures to the golden set. Rollout is phased: a pilot with 200 employees in two departments, then departments added as their documents reach quality, with a feedback button and an owner per knowledge area.',
      ],
      code: [
        {
          lang: 'python',
          file: 'capacity_plan.py',
          code: `from dataclasses import dataclass


@dataclass
class Assumptions:
    employees: int = 20_000
    daily_active_share: float = 0.25
    questions_per_user: float = 4
    peak_to_avg: float = 10.0
    input_tokens: int = 4_000
    output_tokens: int = 300
    price_in_per_m: float = 3.0       # ILLUSTRATIVE dollars per million tokens: replace with current prices
    price_out_per_m: float = 15.0


def plan(a: Assumptions) -> dict:
    requests_per_day = a.employees * a.daily_active_share * a.questions_per_user
    avg_rps = requests_per_day / 86_400                       # 86,400 seconds per day (spread over the whole day; the working-day peak is higher)
    daily_in = requests_per_day * a.input_tokens
    daily_out = requests_per_day * a.output_tokens
    daily_cost = daily_in / 1e6 * a.price_in_per_m + daily_out / 1e6 * a.price_out_per_m
    return {"requests_per_day": int(requests_per_day), "avg_rps": round(avg_rps, 2), "peak_rps": round(avg_rps * a.peak_to_avg, 1),
            "daily_input_M": daily_in / 1e6, "daily_output_M": daily_out / 1e6,
            "usd_per_day": round(daily_cost), "usd_per_month": round(daily_cost * 30),
            "usd_per_1k_employees_month": round(daily_cost * 30 / (a.employees / 1000))}


base = plan(Assumptions())
print(base)        # 20,000 requests/day, 0.23 avg rps, 2.3 peak rps, 80M in / 6M out, 330 usd/day, ~9,900 usd/month

# after levers: 2,500 input tokens (fewer passages), 200 output tokens, and 60% of requests on a model costing ~1/10 as much
optimised_cost_factor = 0.4 + 0.6 * 0.1
lever = plan(Assumptions(input_tokens=2_500, output_tokens=200))
print(round(lever["usd_per_month"] * optimised_cost_factor), "usd/month estimate after levers (verify each lever by measurement)")`,
        },
      ],
      walkthrough: {
        title: 'Presenting the design: the two-minute version and the trade-offs',
        steps: [
          '**Frame it.** "I will confirm requirements, estimate scale and cost, then walk through data, model and serving, evaluation, security and operations, and finish with trade-offs and phases." This tells the listener the structure and shows that you will not start with a model name.',
          '**Numbers early.** "20,000 employees, 25% daily active, 4 questions each: 20,000 requests a day, about 2 to 3 per second at peak. With 4,000 input and 300 output tokens that is about 330 dollars a day at illustrative prices, roughly 10,000 a month, which is over budget, so cost levers are part of the design, not an afterthought."',
          '**Simplest design first.** "Hybrid retrieval with permission filters and a reranker, one hosted model behind a gateway, no tools in phase one. I would add a router only if the measured cost per request stays above target, and I would consider self-hosting only if the contract does not satisfy residency or if volume makes the GPU economics better; I would decide by the golden set and a utilisation estimate."',
          '**Failure modes.** "If retrieval finds nothing above a score threshold the assistant says so and offers search. If the provider is down we show passages with links. A stale document is flagged by its last-updated date. A permission change is propagated within minutes, and a nightly job audits for restricted chunks in the index of the wrong group. Injection through a wiki page cannot trigger actions because phase one has no tools."',
          '**Evaluation and operations.** "300 stratified golden questions with retrieval metrics, validated judges and a zero-tolerance permission test gate every prompt, model or index change. Traces carry versions, and change-based alerts watch cost per request, refusals and citation validity. A weekly review turns real failures into new cases."',
          '**Trade-offs and next phases.** "Hosted models give quality and speed to market at a per-token price and a data-handling dependency; self-hosting trades that for operations work. Phase two could add read-only tools (ticket status) with a human confirmation for any action, and phase three a fine-tuned reranker or router if data shows a gain. I would revisit the cost model quarterly because prices and models change."',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Numbers and failure modes make a design credible',
        body: 'Put request rate, token volume and monthly cost on the whiteboard early, and describe what the user sees when each component fails. Those two habits separate designs from diagrams.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Chip Huyen\'s machine-learning systems-design booklet ([GitHub](https://github.com/chiphuyen/machine-learning-systems-design), verified to exist, 27 questions, written before the LLM era) and her *AI Engineering* book (paid; the companion repository `chiphuyen/aie-book` is verified to exist and marked work in progress) are the main references. The LLM Engineer\'s Handbook repository (`PacktPublishing/LLM-Engineers-Handbook`, verified to exist) is a worked end-to-end project with an AWS bias and a stated cost of around 25 dollars per full run in its README. The company engineering blogs listed in the case-studies lesson show real architectures, to be read critically. The next lesson turns this framework into interview practice.',
      ],
    },
  ],
  takeaways: [
    'Use a framework: requirements and quality bar, scale and cost, data, model and serving, evaluation, security, operations.',
    'Do the napkin maths early; a design that ignores monthly cost is incomplete.',
    'Start with the simplest architecture and state the measurement that would justify each added complexity.',
    'Name failure modes and the user-visible behaviour for each, including fallbacks.',
    'Enforce permissions at retrieval time and keep early phases tool-free to limit the security risk.',
    'Close with trade-offs, phases and a plan to revisit costs and models regularly.',
  ],
  recall: [
    {
      prompt: 'List the seven steps of the design framework.',
      answer: 'Requirements, scale and cost estimate, data, model and serving, evaluation, security and safety, and operations (with phases and trade-offs).',
    },
    {
      prompt: 'How do you estimate monthly cost for an LLM feature?',
      answer: 'Requests per day times tokens per request gives daily input and output tokens, multiplied by per-token prices and by 30, then checked against the budget and lever savings.',
    },
    {
      prompt: 'Why enforce permissions at retrieval time in an internal assistant?',
      answer: 'Anything placed in the prompt can leak through the answer, so unauthorised documents must be filtered out before generation, using a synced access-control list.',
    },
    {
      prompt: 'What should a design say about failures?',
      answer: 'What happens and what the user sees when retrieval is empty, the model is down, a document is stale or an answer is unsafe, with fallbacks for each.',
    },
    {
      prompt: 'When would you add a router or self-hosting?',
      answer: 'A router when measured cost per request exceeds the budget and a cheap path passes the quality gates; self-hosting when volume, privacy or customisation make GPU economics better.',
    },
  ],
  exercises: [
    {
      title: 'Design and cost a production LLM system',
      prompt:
        'Choose one of: a customer-support copilot for an e-commerce company, a document-processing pipeline for a bank, or a seller-listing generator for a marketplace. (1) Write requirements, a quality bar and assumptions. (2) Use the capacity-plan code to estimate requests per second, daily tokens and monthly cost, then list at least four cost levers with expected savings. (3) Draw the architecture (a diagram or a list of components) covering data ingestion, retrieval or tools, model tiering, gateway, fallbacks and storage. (4) Define the golden set (size, strata) and the gates. (5) Write the security analysis with the trifecta table and permissions model. (6) Write a rollout plan with three phases and the metrics that move you between them. (7) Rehearse a ten-minute spoken walkthrough and time it.',
      hints: [
        'State every assumption out loud, with a source or a reason.',
        'Check each lever against the quality gate, not only against cost.',
        'List the failure modes first, then add fallbacks for each.',
        'End with the three biggest risks and how you would reduce them.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'my_plan.py',
          code: `# Example: seller-listing generator for a marketplace (illustrative assumptions; replace with your own)
a = Assumptions(employees=300_000, daily_active_share=0.02, questions_per_user=3, peak_to_avg=8,
                input_tokens=1_800, output_tokens=400, price_in_per_m=3.0, price_out_per_m=15.0)
print(plan(a))
# then answer: which steps can use a small model (title cleanup, category prediction)?
# which need the large model (description writing)? what is the quality gate (policy violations = 0, attribute accuracy >= 95%)?
# what is the fallback when the model is down (let the seller write the listing; save the draft)?`,
        },
      ],
      explanation:
        'The same capacity-plan code works for any usage pattern. The valuable part is the reasoning around it: which steps use cheaper models, what the gates are and what happens when components fail.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A written design document for a production LLM system with assumptions, a computed cost and capacity plan, an architecture, evaluation gates, a security analysis, failure modes with fallbacks, a phased rollout and a rehearsed ten-minute walkthrough.',
    minutes: 150,
    steps: [
      'Pick the system and write requirements, assumptions and the quality bar, including what it will not do.',
      'Run the capacity plan, list the cost levers and recompute the cost with measured or assumed savings.',
      'Describe the architecture and the data flow, with permissions, fallbacks and the interface that lets models be swapped.',
      'Write the evaluation plan and the security analysis, including the trifecta table and the red-team categories.',
      'Write the rollout phases and operating routines, then rehearse the walkthrough aloud and refine it to ten minutes.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Using 20,000 requests a day, 4,000 input and 300 output tokens each, with prices of 3 and 15 dollars per million tokens, what is the daily cost?',
      [
        '330 dollars',
        '240 dollars',
        '90 dollars',
        '3,300 dollars',
      ],
      0,
      'Input is 80 million tokens costing 240 dollars, output is 6 million costing 90 dollars, so 330 dollars a day.',
      `print(20000*4000/1e6*3 + 20000*300/1e6*15)`,
    ),
    q(
      undefined,
      'What belongs in the first step of an LLM system design?',
      [
        'Requirements, users, quality bar, constraints and assumptions',
        'The name of the model and the colour of the user interface',
        'A final architecture diagram with every component already fixed',
        'The monthly invoice that the provider will charge next year',
      ],
      0,
      'Everything else depends on what the system must do, how good it must be and under which constraints.',
    ),
    q(
      'Spot the bug',
      'An internal assistant filters retrieved documents by permission after generating the answer, by deleting sentences that quote restricted text. What is wrong?',
      [
        'Restricted content already reached the prompt and can leak in paraphrase',
        'Deleting sentences makes the answer longer, which raises the cost',
        'Permissions cannot be stored with documents in any search index',
        'Filtering is only allowed to happen before the user signs in',
      ],
      0,
      'Filtering must happen at retrieval, before the prompt is built. Post-hoc deletion misses paraphrases and summaries of restricted text.',
      `answer = llm(prompt_with_all_chunks)\nreturn redact_restricted_quotes(answer, user)`,
    ),
    q(
      'Which is better',
      'Estimated cost is ten times the budget. What is the strongest response in a design review?',
      [
        'Propose measured levers (fewer passages, caching, routing) and keep the quality gates',
        'Ask the finance team to raise the budget until the design fits comfortably',
        'Switch to the cheapest model and skip the evaluation to save more money',
        'Remove the citations from the answers so that fewer tokens are generated',
      ],
      0,
      'Levers with quality checks close a gap safely. Skipping evaluation or removing citations trades cost for hidden risk.',
    ),
    q(
      undefined,
      'What should a fallback do when the model provider is down for an internal assistant?',
      [
        'Return the top retrieved passages with links and a clear notice',
        'Show a blank page until the provider recovers from the outage',
        'Invent an answer from cached text without telling the user',
        'Log the user out so that no more requests are submitted',
      ],
      0,
      'A degraded but honest search experience keeps users productive and avoids fabricated answers.',
    ),
    q(
      undefined,
      'Why keep phase one of an internal assistant free of tools?',
      [
        'It removes the exfiltration leg and limits the damage of an injection',
        'Tools cannot be called while the model is streaming its answer',
        'Models are unable to read documents when tools are enabled',
        'Tool use makes the assistant lose every citation it produced',
      ],
      0,
      'Without tools, an injected instruction cannot trigger actions or send data out, so the risk is much smaller in the first phase.',
    ),
  ],
};
