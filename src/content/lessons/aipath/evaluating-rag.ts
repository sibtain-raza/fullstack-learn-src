import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const evaluatingRag: LessonSource = {
  id: 'aip-evaluating-rag',
  title: 'Evaluating RAG: retrieval first, then faithfulness, then the whole answer',
  level: 'Advanced',
  summary:
    'How to measure a retrieval-augmented system as separate components so that you can tell where it fails: retrieval metrics (recall@k, precision, MRR, nDCG) on labelled questions, generation metrics (faithfulness, answer relevance, completeness, correct refusal), end-to-end correctness, synthetic question generation and its pitfalls, and the diagnostic matrix that maps a score pattern to a fix.',
  objectives: [
    'Separate retrieval metrics from generation metrics and compute recall@k, precision@k, MRR and nDCG',
    'Define and judge faithfulness, answer relevance, completeness and correct refusal',
    'Generate a synthetic evaluation set from documents and avoid its known biases',
    'Use a diagnostic matrix to map score patterns to the component that needs fixing',
  ],
  sections: [
    {
      heading: 'Evaluate the components, not just the answer',
      paragraphs: [
        'A RAG system has at least two components that can fail independently: **retrieval** (did the right passages reach the prompt?) and **generation** (did the model use them correctly?). An end-to-end score such as "was the answer correct" mixes the two, so a drop does not tell you where to look. The standard discipline, repeated across practitioner writing and in this path\'s earlier lessons, is to **measure retrieval first**, because generation cannot be better than its inputs: if the needed passage is not retrieved, no prompt will rescue the answer. Anthropic\'s contextual-retrieval post, for example, reports its main metric as the **top-20 retrieval failure rate** (the share of questions whose relevant chunk is not in the top 20), which is a pure retrieval measurement taken before any generation.',
        'To measure retrieval you need **labelled questions**: for each question, the identifiers of the chunks (or documents) that contain the answer. Then the standard information-retrieval metrics apply. **Recall@k**: the fraction of the relevant chunks that appear in the top k results (or, when each question has exactly one gold chunk, the fraction of questions where it appears). **Precision@k**: the fraction of the top k that are relevant, which matters because irrelevant passages are distractors in the prompt. **MRR** (mean reciprocal rank): the average of 1 over the rank of the first relevant result, rewarding putting the right chunk first. **nDCG** (normalised discounted cumulative gain): handles graded relevance and several relevant chunks, discounting those found lower in the list. Report them **by question type** (factual, identifier, multi-hop, qualifier, unanswerable), because one average hides which kinds fail.',
        'For generation you evaluate the answer **given the retrieved context**. **Faithfulness** (or groundedness): is every claim in the answer supported by the retrieved passages? This is the hallucination measure and is usually checked by a validated judge (previous lesson) that sees the passages and the answer. **Answer relevance**: does the answer address the question asked? **Completeness**: does it include all the facts that the question needs (compare with the expected facts)? **Correct refusal**: for unanswerable questions, does the system say it cannot find the answer, and for answerable ones, does it avoid refusing? **Citation accuracy**: do the cited ids exist and actually support the sentence they follow (partly checkable by code, partly by a judge)? Libraries such as Ragas (verified to exist in this research) package metrics with names like faithfulness, answer relevancy, context precision and context recall; I am recalling the metric names from memory, so read the current documentation, and still validate any model-based metric against human labels.',
      ],
      code: [
        {
          lang: 'python',
          file: 'rag_metrics.py',
          code: `import math


def recall_at_k(ranked: list[str], gold: set[str], k: int) -> float:
    """Fraction of the gold chunks found in the top k. With one gold chunk this is a 0/1 hit."""
    return len(set(ranked[:k]) & gold) / len(gold)


def precision_at_k(ranked: list[str], gold: set[str], k: int) -> float:
    return len(set(ranked[:k]) & gold) / k


def reciprocal_rank(ranked: list[str], gold: set[str]) -> float:
    for i, cid in enumerate(ranked, start=1):
        if cid in gold:
            return 1 / i
    return 0.0


def ndcg_at_k(ranked: list[str], relevance: dict[str, int], k: int) -> float:
    """relevance: chunk id -> grade (0 none, 1 partly, 2 fully relevant)."""
    dcg = sum((2 ** relevance.get(c, 0) - 1) / math.log2(i + 1) for i, c in enumerate(ranked[:k], start=1))
    ideal = sorted(relevance.values(), reverse=True)[:k]
    idcg = sum((2 ** g - 1) / math.log2(i + 1) for i, g in enumerate(ideal, start=1))
    return dcg / idcg if idcg else 0.0


ranked = ["c9", "c3", "c7", "c1"]
gold = {"c3", "c1"}
print(recall_at_k(ranked, gold, 2))        # 0.5: only c3 is in the top two
print(precision_at_k(ranked, gold, 4))     # 0.5: two of four retrieved chunks are relevant
print(reciprocal_rank(ranked, gold))       # 0.5: first relevant chunk is at rank 2
print(round(ndcg_at_k(ranked, {"c3": 2, "c1": 1}, 4), 3))


def refusal_scores(results: list[dict]) -> dict:
    """results: [{"answerable": bool, "refused": bool}]. Both errors matter: hallucinating on unanswerable, refusing answerable."""
    unans = [r for r in results if not r["answerable"]]
    ans = [r for r in results if r["answerable"]]
    return {"correct_refusal_rate": sum(r["refused"] for r in unans) / len(unans) if unans else None,
            "false_refusal_rate": sum(r["refused"] for r in ans) / len(ans) if ans else None}`,
        },
      ],
    },
    {
      heading: 'Synthetic questions, the diagnostic matrix and end-to-end checks',
      paragraphs: [
        'Writing labelled questions by hand is slow, so many teams **generate synthetic questions** from their documents: show a model a chunk and ask for questions that the chunk answers, so that the chunk id is the gold label. This scales quickly and is a good way to build a first retrieval test, but it has known biases. Synthetic questions often **copy the wording of the chunk**, so lexical and embedding search both find it easily and recall looks better than with real users, who phrase things differently and ambiguously. Chunks that a model finds questionable produce few questions, and **multi-hop** and **unanswerable** cases are rare unless you ask for them. Mitigate this by prompting for varied phrasing (a layperson\'s wording, a vague follow-up, a keyword query), by having a model rewrite the questions to remove overlap with the source text, by mixing in **real user queries** from logs as soon as you have them, and by having a person review a sample. Treat synthetic scores as an optimistic upper bound and track real-question performance separately.',
        'Because the metrics come from separate components, you can read score patterns as a **diagnosis**. Low recall@k (the right chunk is missing): fix chunking, add hybrid search, contextual chunks or query rewriting, or increase k (retrieval lessons). Good recall but low precision or low MRR (it is there but buried): add a reranker, filter by metadata, or reduce k. Good retrieval but low faithfulness (the answer says things the passages do not): strengthen the grounding instructions, ask for quotes or citations, lower the temperature, or use a stronger model. Good faithfulness but low completeness (it answers part of the question): increase k, restructure the prompt, or decompose the question. High answer quality on answerable questions but poor refusals: adjust the threshold and the "say so" instruction. Low end-to-end correctness while all components look fine often means the **gold answers or labels are wrong or the question is ambiguous**, so check the evaluation data too.',
        '**End-to-end evaluation** still matters, because users experience the whole system. Use a reference answer or a list of required facts and a validated judge (or code checks for facts such as numbers, dates and identifiers) to grade correctness of the final answer, and combine it with the component scores. Also test **robustness**: paraphrased questions, typos, Hinglish, questions with irrelevant context added, documents that have been updated (stale-versus-fresh handling), and permission boundaries (a user must not receive another tenant\'s chunks, which is a hard test with a pass-or-fail answer). Record **latency and cost per query** beside the quality metrics, since a pipeline that gains two points of recall for a threefold cost may not be an improvement. Finally, evaluate on **fresh data** regularly: indexes drift as documents change, and a score measured last quarter says little about today.',
      ],
      walkthrough: {
        title: 'Using the matrix to find the real problem',
        steps: [
          'A company\'s HR policy assistant scores 64% on end-to-end correctness over 80 labelled questions. Leadership asks whether to switch to a bigger model.',
          '**Split the problem.** Retrieval metrics on the same questions: recall@5 is 71%, MRR is 0.52. So in 29% of questions the needed chunk never reaches the model, and the best possible correctness is capped near 71% before generation is even considered.',
          '**By type.** Recall is 90% on plain factual questions but 35% on questions that mention policy codes such as "HR-204" and 50% on questions about exceptions. The codes are an embedding weakness and the exceptions are a chunking problem.',
          '**Generation check.** On the questions where retrieval succeeded, a validated faithfulness judge passes 94% and correctness is 88%. The model is not the bottleneck.',
          '**Fixes in order of expected gain.** Add BM25 hybrid search for codes, chunk by section with heading paths for exceptions, rerun. Recall@5 rises to 89%, MRR to 0.74 and end-to-end correctness to 82%, with no change of model and no extra generation cost.',
          '**Residual errors.** Among the remaining failures, 6 questions have two plausible answers because the policy changed last year and both versions are indexed, and 3 questions have a wrong gold label. They fix the index (deprecate old versions with metadata) and the labels. The decision to buy a bigger model is deferred because the data showed it would have fixed little.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Ragas repository (verified to exist; its metric names are recalled from memory here) and the TruLens and DeepEval projects provide ready-made RAG metrics (the latter two not checked in this research); validate any model-based metric against human labels as in the previous lesson. Anthropic\'s contextual-retrieval post (read in full) shows retrieval-first measurement with the top-20 failure rate. The BEIR benchmark and the MTEB leaderboard measure retrievers across datasets, which helps choose candidates but does not replace tests on your data. Hamel Husain\'s writing on RAG evaluation and Jason Liu\'s writing on retrieval (located by search, not read in full) emphasise measuring retrieval separately.',
      ],
    },
  ],
  takeaways: [
    'Evaluate retrieval and generation separately; retrieval caps what generation can achieve.',
    'Use recall@k, precision@k, MRR and nDCG on labelled questions, reported by question type.',
    'Generation metrics: faithfulness, answer relevance, completeness, correct refusal and false refusal, and citation accuracy, with model judges validated on human labels.',
    'Synthetic questions scale but copy the chunk wording and rarely cover multi-hop or unanswerable cases; mix in real queries and review a sample.',
    'Read score patterns as a diagnosis: low recall points to chunking or search, low MRR to reranking, low faithfulness to prompt or model, wrong labels to the data.',
    'Also test robustness, permissions, freshness, latency and cost, and re-evaluate as documents change.',
  ],
  recall: [
    {
      prompt: 'Why measure retrieval before generation?',
      answer: 'Generation cannot use passages that were never retrieved, so retrieval recall caps the quality of the whole system and locates where failures occur.',
    },
    {
      prompt: 'What is the difference between recall@k and MRR?',
      answer: 'Recall@k asks whether the relevant chunk is anywhere in the top k; MRR rewards ranking it first by averaging 1 over the rank of the first relevant result.',
    },
    {
      prompt: 'What is faithfulness?',
      answer: 'Whether every claim in the answer is supported by the retrieved passages, which measures hallucination relative to the context.',
    },
    {
      prompt: 'Why are synthetic evaluation questions optimistic?',
      answer: 'They tend to reuse the chunk\'s own wording, so retrieval finds them more easily than real user phrasing, and they under-represent multi-hop and unanswerable questions.',
    },
    {
      prompt: 'Good recall but poor MRR suggests which fix?',
      answer: 'The right chunk is retrieved but ranked low, so add a reranker, metadata filtering or a smaller k.',
    },
  ],
  exercises: [
    {
      title: 'Component-level evaluation of your RAG system',
      prompt:
        '(1) Extend your labelled set to 50 questions with gold chunk ids, including 10 identifier questions, 8 exception or qualifier questions, 8 unanswerable questions and 6 multi-hop questions. (2) Compute recall@4, precision@4, MRR and nDCG by question type. (3) Run a faithfulness judge (validated on 30 human labels) on the cases where retrieval succeeded. (4) Compute correct refusal and false refusal rates. (5) Generate 40 synthetic questions from your chunks, with a prompt that demands varied phrasing, and compare recall on synthetic versus hand-written questions. (6) Use the diagnostic matrix to choose one fix, apply it and report the change in every metric.',
      hints: [
        'Run the faithfulness judge only where the gold chunk was retrieved, to separate the two components.',
        'For multi-hop questions, give two gold chunks and use recall@k over the set.',
        'Rewrite synthetic questions so that they avoid copying phrases longer than three words.',
        'Report each metric by type in a single table.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'rag_report.py',
          code: `from rag_metrics import recall_at_k, precision_at_k, reciprocal_rank

from collections import defaultdict

def report(rag, labelled, k=4):
    """labelled: [{"q": str, "gold": set[str], "type": str}] -> metrics by type"""
    acc = defaultdict(lambda: {"r": [], "p": [], "rr": []})
    for item in labelled:
        if not item["gold"]:
            continue                                   # unanswerable: scored with refusal metrics instead
        ranked = [c.id for _, c in rag.retrieve(item["q"])]
        a = acc[item["type"]]
        a["r"].append(recall_at_k(ranked, item["gold"], k))
        a["p"].append(precision_at_k(ranked, item["gold"], k))
        a["rr"].append(reciprocal_rank(ranked, item["gold"]))
    mean = lambda xs: round(sum(xs) / len(xs), 2)
    return {t: {"recall": mean(a["r"]), "precision": mean(a["p"]), "mrr": mean(a["rr"]), "n": len(a["r"])} for t, a in acc.items()}`,
        },
      ],
      explanation:
        'Splitting by question type shows which weakness drives the overall number, and measuring only retrieval keeps the diagnosis independent of the generator.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A RAG evaluation report with retrieval metrics by question type, validated faithfulness and refusal metrics, a synthetic-versus-real comparison and one measured fix guided by the diagnostic matrix.',
    minutes: 150,
    steps: [
      'Build the 50-question labelled set with types and gold chunk ids and store it as JSONL.',
      'Implement the metrics and produce the by-type table for your current pipeline.',
      'Validate a faithfulness judge on 30 labels, then apply it to cases with successful retrieval and report the refusal metrics.',
      'Generate and rewrite synthetic questions, compare retrieval on them with your hand-written set and explain the gap.',
      'Pick one fix from the matrix, apply it, rerun everything on the same questions and record before and after, plus latency and cost.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The ranked list is [c9, c3, c7, c1] and the gold set is {c3, c1}. What are recall@2 and reciprocal rank?',
      [
        'Recall@2 is 0.5 and reciprocal rank is 0.5',
        'Recall@2 is 1.0 and reciprocal rank is 1.0',
        'Recall@2 is 0.5 and reciprocal rank is 1.0',
        'Recall@2 is 0.25 and reciprocal rank is 0.25',
      ],
      0,
      'Only c3 is in the top two, so recall@2 is 1 of 2. The first relevant chunk is at rank 2, so the reciprocal rank is 1/2.',
      `print(recall_at_k(["c9","c3","c7","c1"], {"c3","c1"}, 2), reciprocal_rank(["c9","c3","c7","c1"], {"c3","c1"}))`,
    ),
    q(
      undefined,
      'Recall@5 is 90% and end-to-end correctness is 55%, while the faithfulness judge passes 95%. Which area is the most likely problem?',
      [
        'Completeness, or the evaluation labels themselves',
        'Retrieval recall, since the right chunk is missing in most of the questions',
        'The embedding model dimension, which must be doubled to fix faithfulness',
        'The tokenizer, since the answers are cut off before a verdict can be made',
      ],
      0,
      'With strong retrieval and faithful answers, remaining errors point at answers missing needed facts, ambiguous questions or wrong gold labels.',
    ),
    q(
      'Which is better',
      'You want a first retrieval test set quickly. How should synthetic questions be used?',
      [
        'Vary the phrasing, review a sample, treat scores as optimistic',
        'Generate them with the chunk text copied into each question for accuracy',
        'Use them as the only test set forever, since real queries are too noisy',
        'Avoid them entirely, since a model-written question is always misleading',
      ],
      0,
      'Synthetic sets are fast and useful but copy source wording; varied phrasing, review and later real queries correct the optimism.',
    ),
    q(
      undefined,
      'Why measure the false refusal rate as well as the correct refusal rate?',
      [
        'A system can look safe by refusing everything, which fails answerable questions',
        'A refusal costs more tokens than an answer, so refusals must be capped',
        'Providers charge a fee for every refusal that the model produces',
        'The false rate is always equal to the correct rate, so it adds nothing',
      ],
      0,
      'Refusing all questions would score perfectly on unanswerable ones. Both error directions matter for usefulness.',
    ),
    q(
      'Spot the bug',
      'A faithfulness judge is run on every question, including those where retrieval returned no relevant chunk, and the average is reported as "generation quality". What is wrong?',
      [
        'Failures caused by retrieval are mixed into the generation score, hiding where the problem lies',
        'The judge cannot score answers that contain numbers, so those must be removed',
        'Faithfulness is a retrieval metric, so a judge should not be used for it',
        'The average is invalid, because a judge may only be run on a single question',
      ],
      0,
      'Component metrics should be computed where their inputs were valid. Otherwise retrieval misses contaminate the generation score.',
      `scores = [judge_faithful(llm, passages(q), answer(q)) for q in all_questions]`,
    ),
    q(
      undefined,
      'Which pattern most directly suggests adding a reranker?',
      [
        'High recall@k but low MRR and precision',
        'Low recall@k with every chunk missing from the top 50',
        'Low faithfulness with good retrieval and ranking',
        'High refusal rates on unanswerable questions',
      ],
      0,
      'If the right chunk is retrieved but ranked low, reranking reorders candidates to put it first.',
    ),
  ],
};
