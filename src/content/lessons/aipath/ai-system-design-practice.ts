import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const aiSystemDesignPractice: LessonSource = {
  id: 'aip-system-design-practice',
  title: 'AI system design interviews: practice problems, structure and a self-review rubric',
  level: 'Advanced',
  summary:
    'How AI and ML system-design rounds are typically run and how to prepare: a timed structure, four practice problems (RAG assistant for a company, document-processing pipeline, e-commerce seller-listing generator, and a recommendation or search ranking system) with the points a strong answer covers, common mistakes, metrics vocabulary, and a rubric for reviewing your own mock interviews. Companion to the backend path\'s system-design lessons for the classical building blocks.',
  objectives: [
    'Run a 45-minute AI system-design answer with a clear structure and time boxes',
    'Cover the dimensions interviewers probe: requirements, metrics, data, model, serving, evaluation, safety, cost and operations',
    'Apply the structure to four practice problems and quantify load, cost and latency',
    'Review mock answers with a rubric and avoid common mistakes',
  ],
  sections: [
    {
      heading: 'What the round tests and how to structure your time',
      paragraphs: [
        'An AI or ML **system-design round** (the name varies: "ML design", "GenAI design", "AI architecture") gives you an open problem, often one sentence such as "design a question-answering assistant for our internal documents" or "design a system that generates product listings for sellers", and asks you to design it end to end in about 45 minutes. The research behind this path found no verified hiring-manager data on what Indian product companies ask; the available material was practitioner blogs and the pre-LLM machine-learning design booklets by Chip Huyen (verified to exist, with 27 questions) and commercial courses (not checked). So treat what follows as a **reasoned preparation method**, built from the framework of the previous lesson and from what any senior engineer should be able to show, and adapt it to the specific company by asking recruiters what the round covers. What interviewers generally look for is **structured thinking, sound trade-offs, awareness of failure and cost, and the ability to quantify**, more than knowledge of the latest model name.',
        'A workable time plan for 45 minutes: **5 minutes** clarifying requirements and agreeing scope (users, jobs to be done, languages, volume, latency, quality bar, constraints, what is out of scope); **5 minutes** on the success metrics (both product and model metrics) and the napkin numbers (requests per second, tokens, storage, cost); **10 minutes** on the data (sources, ingestion, quality, labels, permissions, freshness); **10 minutes** on the model and serving architecture with the simplest design first and a justified path to more complexity; **7 minutes** on evaluation (golden set, offline and online metrics, human review, gates) and safety (injection, privacy, abuse); **5 minutes** on operations (monitoring, rollout, drift, cost control, fallbacks) and the **trade-offs and risks** at the end. Say the plan out loud at the start, and check in with the interviewer at each boundary ("should I go deeper here or move on?"), since the interview is a conversation, not a presentation.',
        'Keep a **default checklist** in your head that mirrors the framework: clarify, estimate, data, model, serving, evaluate, secure, operate, trade-offs. Draw boxes and arrows as you go and keep the diagram readable. **Quantify wherever you can**: users to requests per second, tokens per request to monthly cost, index size to memory, latency budgets that sum to the target. Interviewers often care less whether your numbers are exact than whether you can reason with them and revise them when assumptions change. **Narrate trade-offs**: "I would start with hybrid search and a reranker because recall on identifiers matters here; if recall at 4 is still below 90% I would add contextual chunking; if cost is too high I would add a small-model router." And **name what you would measure to decide**, which shows engineering maturity.',
      ],
    },
    {
      heading: 'Four practice problems and what a strong answer covers',
      paragraphs: [
        '**Problem 1: an assistant over internal company documents** (worked in the previous lesson). A strong answer covers: scope and quality bar (grounded, cited, "I don\'t know"); ingestion with connectors, parsing, section-aware chunking and metadata; hybrid retrieval with reranking and **permission filtering at retrieval**; model tiering and caching; evaluation with a stratified golden set, retrieval metrics and validated judges; injection through documents and the no-tools first phase; cost estimate with levers; failure modes and fallbacks; phased rollout and feedback loop. Common mistakes: ignoring access control, no evaluation plan, dumping all documents into a long context, no cost estimate, treating "use the biggest model" as a design.',
        '**Problem 2: a document-processing pipeline** (for example, extract fields from millions of invoices, KYC forms or insurance claims for a bank). Points: requirements around **accuracy per field, auditability and throughput** (this is a batch pipeline, not a chat, so latency per document matters less than throughput and cost per document); ingestion and OCR or layout-aware parsing (including poor scans and mixed languages); structured extraction with a schema, validation and repair, confidence scores and **human review queues** for low-confidence results; routing between a cheap model and a stronger one; a golden set per document type, field-level precision and recall, and drift monitoring when vendors change formats; **idempotent, checkpointed, resumable processing** with a queue and retries; batch APIs for cost; privacy and regulatory constraints (data residency, retention, audit logs, masked logs); and a feedback loop where reviewer corrections become training and evaluation data. Mistakes: reporting one overall accuracy, no confidence handling, ignoring the human-in-the-loop cost, no plan for format drift.',
        '**Problem 3: a seller-listing generator for an e-commerce marketplace** (sellers upload photos and a few attributes, and the system drafts the title, description and attributes). Points: users and goals (faster listing, better conversion, fewer policy violations); inputs (images, partial attributes, category taxonomy), a vision-capable model or a captioning step, **category and attribute prediction** with constrained outputs, then description generation grounded on extracted attributes to limit hallucinated claims (a listing that claims "waterproof" for a product that is not is a legal and trust problem); **policy and safety filters** (prohibited items, counterfeit brand names, misleading claims) as hard gates; evaluation with attribute accuracy, policy-violation rate (zero tolerance on severe categories), human preference tests of drafts and **online metrics** such as acceptance rate of drafts, edit distance, listing completion time and downstream conversion measured in an A/B test; multilingual output; cost at marketplace volume with caching and a small model for classification; seller feedback and abuse monitoring. Mistakes: no groundedness constraint on claims, measuring only fluency, no online experiment, forgetting multi-language support.',
        '**Problem 4: search or recommendation ranking** (a classical ML flavour that interviewers still ask: "design the ranking for product search" or "design feed recommendations"). Points: the funnel of **candidate generation** (inverted index, embeddings, collaborative filtering) then **ranking** (a gradient-boosted tree or a neural model on features) then **re-ranking** for diversity, business rules and freshness; features (query, item, user, context, interaction history) and a feature store with point-in-time correctness to avoid leakage; labels from clicks and purchases with **position bias** and delayed feedback; offline metrics (nDCG, MAP, recall at k, AUC) and online A/B tests with guardrail metrics; latency budget across stages (for example, 100 ms total); cold start for new items and users; retraining cadence, drift and rollout; and where LLMs fit (query understanding and rewriting, embeddings, reranking, explanations) with their cost. Mistakes: jumping to a deep model without a funnel, ignoring position bias and leakage, offline metrics with no online confirmation.',
      ],
      code: [
        {
          lang: 'python',
          file: 'mock_interview.py',
          code: `from dataclasses import dataclass, field

RUBRIC = {
    "requirements_and_scope": "Asked clarifying questions, stated assumptions, defined what is out of scope",
    "metrics": "Named product AND model metrics, with a quality bar and how it is measured",
    "estimation": "Computed requests/sec, tokens, storage and monthly cost; revised when assumptions changed",
    "data": "Sources, ingestion, quality, labels, freshness, permissions and privacy",
    "architecture": "Simplest design first; clear data flow; justified model choice and tiering",
    "evaluation": "Golden set, component metrics, judges validated on labels, online experiment, gates",
    "safety_security": "Injection, data leakage, abuse, hard gates for severe categories",
    "operations": "Monitoring, drift, rollout, fallbacks, cost control, ownership",
    "tradeoffs": "Alternatives named with when-I-would-switch conditions and what to measure",
    "communication": "Structured, time-boxed, checked in with the interviewer, readable diagram",
}


@dataclass
class MockReview:
    problem: str
    scores: dict = field(default_factory=dict)       # criterion -> 0 (missed), 1 (partial), 2 (strong)
    notes: dict = field(default_factory=dict)

    def total(self) -> str:
        got = sum(self.scores.get(k, 0) for k in RUBRIC)
        return f"{got}/{2 * len(RUBRIC)}"

    def weakest(self, n: int = 3) -> list[str]:
        return sorted(RUBRIC, key=lambda k: self.scores.get(k, 0))[:n]


review = MockReview("seller-listing generator",
                    scores={"requirements_and_scope": 2, "metrics": 1, "estimation": 0, "data": 1, "architecture": 2,
                            "evaluation": 1, "safety_security": 1, "operations": 0, "tradeoffs": 1, "communication": 2})
print(review.total(), "weakest:", review.weakest())      # practise the weakest two areas before the next mock

TIME_PLAN = [("requirements and scope", 5), ("metrics and estimates", 5), ("data", 10),
             ("model and serving", 10), ("evaluation and safety", 7), ("operations and trade-offs", 5), ("buffer and questions", 3)]
assert sum(m for _, m in TIME_PLAN) == 45`,
        },
      ],
      walkthrough: {
        title: 'A mock answer on the seller-listing generator, with commentary',
        steps: [
          '**Clarify (5 minutes).** You ask: who are the sellers (small businesses, many non-English speakers)? What inputs (photos plus three attributes)? What outputs (title, description, category, attributes)? Volume (assume 200,000 new listings a day)? Latency (drafts within 5 seconds)? What is the worst failure (a prohibited item listed, or a false claim)? You state assumptions and agree that fraud detection is out of scope.',
          '**Metrics and numbers (5 minutes).** Product: percentage of drafts accepted, edit distance, time to publish, listing quality score, conversion in an A/B test. Model: attribute accuracy against a labelled set, policy-violation rate (zero on severe categories), groundedness of claims. Napkin: 200,000 listings a day is about 2.3 per second on average and about 20 at peak; with 1,500 input tokens (image caption plus attributes plus instructions) and 400 output tokens, that is 300 million input and 80 million output tokens a day, so a routing design that uses a small model for classification and a larger one only for descriptions is needed to keep cost per listing in cents.',
          '**Data and architecture (20 minutes).** A pipeline: an image model extracts visible attributes (colour, material, brand text), a classifier proposes the category from the taxonomy, a constrained extractor fills attributes with a schema and confidence, and a generation step writes the description using only extracted and seller-provided attributes, with instructions to avoid unsupported claims. A policy filter (rules plus a classifier plus a reference list of banned brands) is a hard gate before the draft reaches the seller. Low-confidence attributes are shown as questions to the seller, not guessed. Caching covers repeated product templates, a gateway enforces budgets, and a fallback returns a blank form with the extracted attributes if the model is down.',
          '**Evaluation and safety (7 minutes).** A golden set of 800 listings stratified by category and language, attribute accuracy per field, a violation set of 200 adversarial cases with zero tolerance, a validated judge for groundedness (checked against 100 human labels), a human preference test of drafts, and an online A/B test with guardrails on policy-violation reports and returns. Prompt injection arrives through seller text and image text, so extracted text is treated as data and the generation step has no tools.',
          '**Operations and trade-offs (5 minutes).** Dashboards track acceptance, edits, violation reports, cost per listing and latency by language; drift alerts watch category mix after seasonal events; rollout goes seller cohort by cohort with rollback. Trade-offs: a vision-language model is simpler but costs more than a captioning plus text pipeline; fine-tuning a small model for attribute extraction pays off at this volume if the golden set shows it; I would start with the pipeline and measure.',
          '**Review.** You score yourself with the rubric: strong on architecture and communication, partial on estimation (you forgot storage and the cost number) and operations (no ownership or on-call). The two weakest areas become the focus of the next mock.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Record yourself and score it',
        body: 'Do one timed mock a week, record it, then review with the rubric. The weakest two criteria tell you what to practise. Most candidates lose points on estimation, evaluation and operations, not on architecture.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Chip Huyen\'s systems-design booklet and interview book (`chiphuyen/machine-learning-systems-design` and `chiphuyen/ml-interviews-book`, both verified to exist; the booklet has 27 questions and is from before the LLM era, and the interview book dates from 2021) cover classical ML design, and her *AI Engineering* book (paid) covers the LLM side. Commercial courses such as Educative\'s ML system design course exist (listed, with prices not checked). The backend path\'s system-design lessons in this app cover caching, queues, sharding and the other building blocks that these answers rely on. Practise with a friend, and ask the company what the round covers.',
      ],
    },
  ],
  takeaways: [
    'Use a time-boxed structure: clarify, metrics and estimates, data, model and serving, evaluation and safety, operations and trade-offs.',
    'Quantify load, tokens, storage, latency and cost, and revise numbers when assumptions change.',
    'Start with the simplest design, say when you would add complexity and what you would measure to decide.',
    'Cover failure modes, fallbacks, human review, privacy, injection and permission boundaries explicitly.',
    'Know the shape of the common problems: RAG assistants, document pipelines, listing generators and ranking systems.',
    'Practise with timed mocks and score yourself with a rubric; the weakest criteria set the next focus.',
  ],
  recall: [
    {
      prompt: 'Give a 45-minute time plan for an AI design answer.',
      answer: 'About 5 minutes clarifying, 5 on metrics and estimates, 10 on data, 10 on model and serving, 7 on evaluation and safety, and 5 on operations and trade-offs, with a short buffer.',
    },
    {
      prompt: 'What distinguishes a document-processing pipeline from a chat assistant design?',
      answer: 'Batch throughput, per-field accuracy, auditability, confidence-based human review and resumable processing matter more than interactive latency.',
    },
    {
      prompt: 'How do you limit hallucinated claims in a listing generator?',
      answer: 'Generate descriptions only from extracted and seller-provided attributes, use constrained outputs and policy gates, and measure groundedness.',
    },
    {
      prompt: 'What are the stages of a ranking system?',
      answer: 'Candidate generation, ranking with a feature-based model, and re-ranking for diversity, freshness and business rules.',
    },
    {
      prompt: 'What are common mistakes in AI design answers?',
      answer: 'Skipping estimates, ignoring evaluation and permissions, defaulting to the biggest model, describing only the happy path, and omitting operations and trade-offs.',
    },
  ],
  exercises: [
    {
      title: 'Three timed mock interviews with rubric review',
      prompt:
        'Run three 45-minute mock answers on problems 1 to 3 (or problem 4 if you prefer), speaking aloud and drawing the architecture. (1) Record each. (2) Use `MockReview` to score yourself on every rubric criterion with a note for each. (3) For each mock, write the three numbers you computed and the one you should have computed. (4) Identify the two weakest criteria across all three and write a one-page study plan for them with lessons from this path to revisit. (5) Repeat the weakest mock after a week and compare scores. (6) Ask a friend to play interviewer and ask five follow-up questions that probe trade-offs.',
      hints: [
        'Set a visible timer and stick to the time plan, even if it feels rushed.',
        'Write assumptions on the board first and refer back to them.',
        'Include a cost estimate in every answer, even a rough one.',
        'When asked "what if volume grows 10 times", re-run your numbers aloud.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'progress.py',
          code: `from mock_interview import MockReview, RUBRIC

reviews = [
    MockReview("RAG assistant", {k: 1 for k in RUBRIC}),
    MockReview("document pipeline", {**{k: 1 for k in RUBRIC}, "estimation": 0, "operations": 0}),
    MockReview("listing generator", {**{k: 1 for k in RUBRIC}, "architecture": 2, "communication": 2}),
]
totals = {k: sum(r.scores.get(k, 0) for r in reviews) for k in RUBRIC}
focus = sorted(totals, key=totals.get)[:2]
print("practise next:", focus)        # the same criteria weak across several mocks are real gaps, not bad luck`,
        },
      ],
      explanation:
        'Aggregating scores across mocks separates one-off slips from consistent gaps. The weakest two criteria drive the next week of practice.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'Three recorded timed mock answers, rubric reviews with notes, a study plan for the two weakest areas and a repeat mock showing improvement.',
    minutes: 240,
    steps: [
      'Pick three problems and prepare a one-page checklist and a diagram template.',
      'Run and record each mock under a 45-minute timer, speaking aloud.',
      'Score each recording with the rubric and write notes on specific missed points.',
      'Write the study plan for the two weakest criteria, linking to the lessons in this path.',
      'Repeat the weakest problem after a week, with a friend asking follow-up questions, and compare scores.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What should you do in the first minutes of an open-ended AI design question?',
      [
        'Clarify requirements and the quality bar, and state assumptions',
        'Name the largest model and start drawing the final architecture',
        'Recite the history of the transformer from the original paper onward',
        'Ask the interviewer to give you the complete list of components',
      ],
      0,
      'Everything depends on the requirements and the quality bar, and stating assumptions shows structured thinking.',
    ),
    q(
      'Which is better',
      'For an invoice-extraction pipeline processing millions of documents, which design point matters most?',
      [
        'Per-field accuracy, confidence-based review and resumable runs',
        'Streaming the first token within 200 milliseconds to the user interface',
        'A friendly conversational tone for each extracted value in every output',
        'Keeping the whole archive of invoices inside a single prompt each time',
      ],
      0,
      'It is a batch workload where field-level accuracy, auditability and throughput outweigh interactive latency.',
    ),
    q(
      'Spot the bug',
      'A candidate describes a listing generator that writes descriptions directly from the photo with no attribute step and reports only a fluency score. What is the weakness?',
      [
        'Claims are ungrounded and the metric ignores correctness',
        'The description is too short to be useful, so fluency must be raised',
        'Photos cannot be used by any model to generate a product description',
        'Fluency scores are illegal to report in product design interviews',
      ],
      0,
      'Ungrounded descriptions can make false claims, and fluency does not measure that. Grounding and policy metrics are needed.',
      `description = llm(photo)   # score: fluency only`,
    ),
    q(
      undefined,
      'In a ranking system, what is the role of candidate generation?',
      [
        'Quickly narrow millions of items to a few hundred for the ranker',
        'Compute the final score for each item with the heaviest model',
        'Render the page layout that the user sees after ranking',
        'Collect the clicks that will be used to compute offline metrics',
      ],
      0,
      'The funnel uses cheap retrieval first so the expensive ranker only scores a small set.',
    ),
    q(
      'Predict the output',
      'The mock time plan is [5, 5, 10, 10, 7, 5, 3] minutes. What do the parts add up to?',
      [
        '45 minutes',
        '40 minutes',
        '50 minutes',
        '35 minutes',
      ],
      0,
      '5 + 5 + 10 + 10 + 7 + 5 + 3 = 45, which fills a standard round with a short buffer.',
      `print(sum([5, 5, 10, 10, 7, 5, 3]))`,
    ),
    q(
      undefined,
      'How should you use a self-review rubric after several mock interviews?',
      [
        'Find the criteria that are weak across mocks and practise those next',
        'Average all the scores and stop practising once the average is high',
        'Review only the best mock so that your confidence stays high',
        'Ignore the rubric and trust the feeling of how the mock went',
      ],
      0,
      'Consistent weak criteria are real gaps. Targeted practice on them gives the largest improvement.',
    ),
  ],
};
