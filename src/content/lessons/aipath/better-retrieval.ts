import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const betterRetrieval: LessonSource = {
  id: 'aip-better-retrieval',
  title: 'Better retrieval: hybrid search, reranking, contextual chunks and query rewriting',
  level: 'Advanced',
  summary:
    'How to fix the retrieval misses of naive RAG: BM25 keyword search combined with dense vectors, reciprocal rank fusion, cross-encoder reranking, Anthropic\'s contextual retrieval technique and its reported numbers, query rewriting and decomposition, metadata filters, and how to measure each change with recall@k and MRR instead of guessing.',
  objectives: [
    'Combine BM25 and dense retrieval with reciprocal rank fusion and explain why hybrid beats either alone',
    'Add a cross-encoder reranker and reason about the recall versus latency and cost trade-off',
    'Explain contextual retrieval and quote the reported failure-rate reductions with their caveats',
    'Measure retrieval with recall@k and MRR on a labelled set, and decide which improvement is worth keeping',
  ],
  sections: [
    {
      heading: 'Hybrid search: keywords and vectors fail differently',
      paragraphs: [
        'The previous lesson ended with a pattern: dense embeddings find paraphrases but stumble on identifiers, rare names, error codes and exact phrases. **Keyword search** has the opposite profile. **BM25**, the standard ranking function behind most search engines, scores a document by how many query terms it contains, weighting rare terms more (inverse document frequency) and damping repeated terms and long documents. It nails "E-4417" and "pgvector" because it matches strings, and it fails on "forgot my login" versus "reset password" because it shares no words. Since the two methods fail on different queries, **combining them** (hybrid search) is one of the most reliable improvements to a RAG system, and it is cheap: BM25 needs no model and no GPU.',
        'The practical question is how to merge two ranked lists whose scores are on incompatible scales (cosine similarities between 0 and 1, BM25 scores that can be 30). **Reciprocal rank fusion (RRF)** sidesteps the problem by ignoring scores and using only ranks: each document gets `sum over lists of 1 / (k + rank)`, with `k` usually 60, and the fused ranking sorts by that sum. A document ranked highly by both methods rises to the top, a document found by only one still appears, and nothing needs tuning or normalisation. An alternative is a weighted sum of normalised scores, which can be tuned but needs a labelled set to tune against. Many databases (Elasticsearch, OpenSearch, Postgres full-text search with pgvector, Qdrant, Weaviate) now offer hybrid search built in, so you may not need to write the fusion yourself.',
        'Two cautions. First, tokenisation matters for BM25: lowercasing, splitting on punctuation and handling of identifiers (`E-4417` as one token or three) can change results, so test your actual queries. Second, hybrid retrieval raises recall (the right chunk is somewhere in the candidate list) but does not by itself put it **first**; that is the job of reranking. A typical pipeline therefore fetches a generous candidate set (50 to 100 chunks from each method), fuses them, and then reranks down to the 5 to 8 that go into the prompt.',
      ],
      code: [
        {
          lang: 'python',
          file: 'hybrid.py',
          code: `import math
import re
from collections import Counter, defaultdict


def tokenize(text: str) -> list[str]:
    return re.findall(r"[a-z0-9]+(?:-[a-z0-9]+)*", text.lower())      # keeps identifiers like "e-4417" together


class BM25:
    def __init__(self, docs: list[str], k1: float = 1.5, b: float = 0.75):
        self.docs = [tokenize(d) for d in docs]
        self.k1, self.b = k1, b
        self.avgdl = sum(len(d) for d in self.docs) / len(self.docs)
        df = Counter(t for d in self.docs for t in set(d))
        n = len(self.docs)
        self.idf = {t: math.log(1 + (n - f + 0.5) / (f + 0.5)) for t, f in df.items()}      # rare terms weigh more

    def scores(self, query: str) -> list[float]:
        q = tokenize(query)
        out = []
        for d in self.docs:
            tf, dl, s = Counter(d), len(d), 0.0
            for t in q:
                if t in tf:
                    s += self.idf[t] * tf[t] * (self.k1 + 1) / (tf[t] + self.k1 * (1 - self.b + self.b * dl / self.avgdl))
            out.append(s)
        return out


def rrf(rankings: list[list[int]], k: int = 60, top: int = 10) -> list[int]:
    """Reciprocal rank fusion: rankings are lists of doc indices, best first. Scores are ignored, only ranks matter."""
    fused = defaultdict(float)
    for ranking in rankings:
        for rank, doc in enumerate(ranking, start=1):
            fused[doc] += 1 / (k + rank)
    return sorted(fused, key=fused.get, reverse=True)[:top]


docs = ["Error E-4417: the payment gateway timed out.", "To reset your password open Settings.", "Refunds take 5 days."]
bm = BM25(docs)
bm_rank = sorted(range(len(docs)), key=lambda i: -bm.scores("E-4417 timeout")[i])
dense_rank = [1, 0, 2]                          # pretend the dense model preferred the password passage for this query
print(rrf([bm_rank, dense_rank]))               # doc 0 is ranked 1st by BM25 and 2nd by dense, so it wins the fusion`,
        },
      ],
    },
    {
      heading: 'Reranking and contextual retrieval',
      paragraphs: [
        'The embedding search used so far is a **bi-encoder**: the query and each chunk are embedded independently, so chunk vectors can be precomputed and compared quickly, but the model never sees the query and the chunk **together**. A **cross-encoder reranker** takes the pair (query, chunk) as one input and outputs a relevance score, which lets the model attend across both and judge much more accurately, at the price of one model call per candidate (slow and not precomputable). The standard design uses each model for its strength: a fast first stage (hybrid search) retrieves 50 to 150 candidates, and the reranker scores only those and reorders them, keeping the top 5 to 10. Open cross-encoders exist (several on the Hugging Face Hub, run with `sentence-transformers`) and hosted reranking APIs are offered by providers such as Cohere and Voyage. Costs to watch: latency (a hundred pairs through a transformer, perhaps 100 to 500 ms on a GPU, more on CPU) and tokens if the reranker is an LLM. Reranking can only reorder what was retrieved, so first-stage recall caps the whole pipeline.',
        '**Contextual retrieval** is a technique published by Anthropic (read in full for the research behind this path) that attacks the "chunk lacks context" failure directly. A chunk such as "The company\'s revenue grew by 3% over the previous quarter" does not say which company or period, so neither embeddings nor BM25 can match it to the right question. Contextual retrieval has a model write a short **chunk-specific context** (50 to 100 tokens: "This chunk is from ACME Corp\'s Q2 2023 SEC filing; the previous quarter\'s revenue was $314 million") for each chunk, **prepends it to the chunk text before embedding and before building the BM25 index**, and then proceeds as usual. The model is given the whole document and the chunk, and **prompt caching** makes this affordable because the document is the same for every chunk of it. Anthropic reports, on its own test sets, that the **top-20 retrieval failure rate** fell from 5.7% to 3.7% with contextual embeddings (a 35% reduction), to 2.9% with contextual embeddings plus contextual BM25 (49%), and to 1.9% when reranking was added on top (67%), and that the one-time cost was about \$1.02 per million document tokens with caching. These are the vendor\'s numbers on its datasets, so treat them as evidence the idea is worth testing, not as a promise for your data.',
        '**The query side** can be improved too. Users write short, ambiguous or conversational queries ("what about for contractors?") that make poor search strings. **Query rewriting** has a model turn the question plus recent chat history into a standalone search query. **Query expansion** generates several paraphrases and merges their results. **Decomposition** splits a multi-part question ("compare the refund and warranty policies") into sub-queries, retrieving for each, which is the usual answer to multi-hop questions. **HyDE** (hypothetical document embeddings) has a model write a plausible answer and embeds that instead of the question, which sometimes matches answer-shaped text better. Each of these adds a model call and latency, so apply them where the evaluation shows a gain, and combine with **metadata filters** (date, product, language, customer, permissions) that remove whole classes of wrong candidates before any scoring.',
      ],
      code: [
        {
          lang: 'python',
          file: 'rerank_contextual.py',
          code: `from sentence_transformers import CrossEncoder       # pip install sentence-transformers

reranker = CrossEncoder("cross-encoder/ms-marco-MiniLM-L-6-v2")      # a small public reranker; check the Hub for newer ones


def rerank(query: str, candidates: list[str], keep: int = 5) -> list[tuple[float, str]]:
    scores = reranker.predict([(query, c) for c in candidates])      # one forward pass per (query, chunk) pair
    return sorted(zip(map(float, scores), candidates), reverse=True)[:keep]


CONTEXT_PROMPT = """<document>
{doc}
</document>
Here is a chunk from that document:
<chunk>
{chunk}
</chunk>
Write one or two short sentences situating this chunk within the whole document (who, what period, which section),
to improve search retrieval of the chunk. Answer with only the context."""


def contextualise(llm, doc: str, chunks: list[str]) -> list[str]:
    """Prepend a model-written context to each chunk BEFORE embedding and BM25 indexing.
    The long document comes first and is identical for every chunk, so provider prompt caching makes the loop cheap."""
    out = []
    for chunk in chunks:
        ctx = llm.complete([{"role": "user", "content": CONTEXT_PROMPT.format(doc=doc, chunk=chunk)}], max_tokens=120).text
        out.append(f"{ctx.strip()}\\n{chunk}")
    return out


# pipeline: contextualise once at index time -> hybrid candidates (50+) -> RRF -> rerank to 5 -> prompt`,
        },
      ],
      walkthrough: {
        title: 'Measuring whether each retrieval upgrade earns its place',
        steps: [
          'You have 60 labelled questions, each with the id of the chunk that answers it, split into factual, identifier, qualifier and multi-part types. The baseline (dense only, k = 4) gets recall@4 of 71% overall, but only 35% on identifier questions.',
          '**Add BM25 with RRF.** Recall@4 rises to 82% overall and the identifier questions jump to 80%, while the paraphrase questions barely change. Hybrid was the right first move and costs no model calls.',
          '**Add reranking.** Retrieve 50 candidates from the fused list, rerank to 4. Recall@4 climbs to 90% and MRR (mean reciprocal rank, the average of 1/rank of the first correct chunk) improves from 0.61 to 0.78, meaning the right chunk now tends to be first. Latency rises by 180 ms per query.',
          '**Add contextual chunks.** Re-index with generated context. The remaining misses are mostly "which company or product is this about" chunks, and recall@4 reaches 93%. The one-time cost for 4 million document tokens is a few dollars with caching, but you must re-run the indexing whenever documents change.',
          '**Try query rewriting** for the multi-turn questions. It fixes 6 of 9 follow-up failures but adds a model call to every query, so you enable it only when there is chat history. HyDE shows no gain on this data and is dropped.',
          'The decision rule is explicit: keep a change if recall@k or MRR improves across question types by more than the noise of the set, and the latency and cost are acceptable. You record the table in the repository, so that the next model or chunking change can be judged the same way.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Reranking cannot rescue a miss',
        body: 'A reranker only reorders the candidates it receives. If the right chunk is not in the first-stage top 50, no reranker will find it. Measure recall of the candidate set separately from the final ranking, and fix recall first.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Anthropic\'s engineering post *Introducing Contextual Retrieval* is the source of the figures above (read in full in the research for this path, with its published cookbook notebook). The BM25 and RRF ideas come from classic information retrieval; the textbook *Introduction to Information Retrieval* (Manning, Raghavan, Schütze) is free online, and the Elasticsearch, OpenSearch, Qdrant and Weaviate documentation describe their hybrid search features (not fetched in this research). The BEIR and MTEB benchmarks compare retrievers and rerankers across datasets, but your own labelled questions decide what works for your data. Hamel Husain\'s writing on RAG evaluation and the RAG lessons in the `claude-cookbooks` repository (verified to exist) are practical follow-ups.',
      ],
    },
  ],
  takeaways: [
    'BM25 and dense retrieval fail on different queries, so hybrid search raises recall cheaply; reciprocal rank fusion merges rankings without calibrating scores.',
    'A cross-encoder reranker scores the query and chunk together and reorders 50 to 150 candidates down to a handful, trading latency for precision.',
    'Reranking cannot recover a chunk that was never retrieved: measure candidate recall separately.',
    'Contextual retrieval prepends a model-written, chunk-specific context before embedding and BM25 indexing; Anthropic reports 5.7% to 1.9% top-20 failure with all pieces, on its own data.',
    'Rewrite, expand or decompose queries where needed, and use metadata filters to remove wrong candidates early.',
    'Decide with numbers: recall@k and MRR on a labelled set, split by question type, with latency and cost recorded.',
  ],
  recall: [
    {
      prompt: 'Why combine BM25 with dense retrieval?',
      answer: 'They fail on different queries: BM25 matches exact terms and identifiers, dense embeddings match paraphrases. Hybrid raises recall cheaply.',
    },
    {
      prompt: 'How does reciprocal rank fusion work?',
      answer: 'Each document scores the sum over rankings of 1/(k + rank), with k around 60; only ranks are used, so incompatible score scales do not matter.',
    },
    {
      prompt: 'What is the difference between a bi-encoder and a cross-encoder?',
      answer: 'A bi-encoder embeds the query and chunk separately (fast, precomputable); a cross-encoder reads the pair together and scores relevance more accurately but needs one pass per candidate.',
    },
    {
      prompt: 'What does contextual retrieval do?',
      answer: 'It has a model write a short context for each chunk and prepends it before embedding and BM25 indexing, so chunks that lack surrounding context become findable.',
    },
    {
      prompt: 'What are recall@k and MRR?',
      answer: 'Recall@k is the fraction of questions whose correct chunk appears in the top k; MRR averages 1/rank of the first correct chunk, rewarding putting it first.',
    },
  ],
  exercises: [
    {
      title: 'Upgrade your RAG pipeline one step at a time',
      prompt:
        'Starting from the labelled set and pipeline of the previous lesson: (1) implement BM25 and RRF and report recall@4 for dense only, BM25 only and hybrid, split by question type. (2) Add a cross-encoder reranker over 50 fused candidates and report recall@4, MRR and added latency. (3) Implement contextual chunks for a subset of documents using a model and compare recall on questions about those documents. (4) Add query rewriting for follow-up questions and test it on 10 multi-turn examples. (5) Produce a decision table (change, recall@4, MRR, latency, one-time cost) and recommend which changes to keep.',
      hints: [
        'Compute metrics from the same labelled set for every variant; never change the questions between runs.',
        'Report the first-stage candidate recall (top 50) separately from the final top-4 recall.',
        'For MRR, a question whose gold chunk is not retrieved contributes 0.',
        'Cache contextualised chunks on disk so that you do not pay to regenerate them on each run.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'retrieval_metrics.py',
          code: `def evaluate(retrieve_fn, labelled, k=4):
    """retrieve_fn(question) -> list of chunk ids, best first. labelled: [(question, gold_id, qtype)]"""
    by_type = {}
    for question, gold, qtype in labelled:
        ranked = retrieve_fn(question)
        hit = gold in ranked[:k]
        rr = 1 / (ranked.index(gold) + 1) if gold in ranked else 0.0         # reciprocal rank, 0 when missed
        r = by_type.setdefault(qtype, {"hit": 0, "rr": 0.0, "n": 0})
        r["hit"] += hit; r["rr"] += rr; r["n"] += 1
    total_n = sum(r["n"] for r in by_type.values())
    summary = {t: (r["hit"] / r["n"], r["rr"] / r["n"]) for t, r in by_type.items()}
    summary["ALL"] = (sum(r["hit"] for r in by_type.values()) / total_n, sum(r["rr"] for r in by_type.values()) / total_n)
    return summary                                                            # {type: (recall@k, MRR)}

# for name, fn in [("dense", dense_ids), ("bm25", bm25_ids), ("hybrid", hybrid_ids), ("hybrid+rerank", rerank_ids)]:
#     print(name, evaluate(fn, labelled))`,
        },
      ],
      explanation:
        'One evaluation function applied to every variant makes the comparison fair, and splitting by question type shows where each change helps (hybrid for identifiers, reranking for ordering, context for ambiguous chunks), which a single average would hide.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A retrieval pipeline with dense, BM25, hybrid, reranked and contextual variants, evaluated on a labelled set with a decision table that records recall, MRR, latency and cost.',
    minutes: 150,
    steps: [
      'Reuse or extend your 25-question set to at least 50 questions with gold chunk ids and a type label for each.',
      'Implement BM25 and RRF, and produce the first comparison table (dense, BM25, hybrid) split by type.',
      'Add the cross-encoder reranker over a candidate set of 50 and measure recall@4, MRR and the added latency per query.',
      'Contextualise your chunks with a model (cache the results), rebuild both indexes, and measure again. Compute the one-time indexing cost.',
      'Add query rewriting for multi-turn questions, measure on ten follow-ups, and write the final recommendation with the numbers.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'With k = 60, document A is ranked 1st by BM25 and 3rd by the dense retriever, and document B is ranked 2nd by both. Which does RRF rank first?',
      [
        'Document A, by a very small margin',
        'Document B, because it is consistent in both lists',
        'They tie exactly, since both appear in the two lists',
        'Neither, because RRF requires the raw scores to be normalised first',
      ],
      0,
      'A scores 1/61 + 1/63 = 0.032266 and B scores 1/62 + 1/62 = 0.032258, so A wins narrowly. RRF uses only ranks, so no score normalisation is needed.',
      `rrf([[A, B], [B, X, A]])   # A: ranks 1 and 3; B: ranks 2 and 2`,
    ),
    q(
      undefined,
      'Why does a cross-encoder rerank only a small candidate set instead of the whole corpus?',
      [
        'It needs one model pass per query and chunk pair, which is far too slow to run on millions',
        'It can only read chunks that have already been placed inside a language model prompt',
        'It cannot be run on a GPU, so large corpora would take an unreasonable amount of time',
        'It was trained to handle at most ten documents and breaks on any larger set',
      ],
      0,
      'Pairs cannot be precomputed, so the cost scales with the number of candidates. That is why a cheap first stage narrows the field first.',
    ),
    q(
      'Spot the bug',
      'After adding a reranker, a team sees that some questions still fail. The right chunk is never in the first-stage top 50. What should they fix?',
      [
        'First-stage recall, through hybrid search, better chunks or contextual retrieval',
        'The reranker, by training it to find chunks that it was never given as candidates',
        'The generation prompt, since the chunk is not retrieved by the second stage either',
        'The temperature, because lower values make the reranker see more chunks',
      ],
      0,
      'A reranker only reorders what it receives. If the right chunk is absent from the candidates, the fix must come before reranking.',
    ),
    q(
      'Which is better',
      'You must decide whether HyDE or query rewriting is worth keeping. What is the right approach?',
      [
        'Measure each on the labelled set by question type and keep it only if it improves results enough',
        'Keep both, because every technique published in a paper will improve every dataset',
        'Drop both, because techniques that use a model call are never worth the added latency',
        'Choose the one with the shorter name, since the quality differences will be negligible',
      ],
      0,
      'Retrieval techniques help some data and hurt other data. A labelled set with latency and cost recorded turns the choice into a measured decision.',
    ),
    q(
      undefined,
      'What problem does contextual retrieval address?',
      [
        'Chunks that omit who or what they refer to, so they cannot be matched to the right question',
        'Embeddings that are too large to store, which makes the vector database slow to query',
        'Questions that are written in a language other than the one used by the documents',
        'Models that refuse to answer when the retrieved passages contain more than 200 words',
      ],
      0,
      'A chunk like "revenue grew by 3%" lacks the company and period. Prepending a generated context restores what the chunk needs to be found.',
    ),
    q(
      undefined,
      'Which metric rewards a pipeline for placing the correct chunk first, not just somewhere in the top k?',
      [
        'Mean reciprocal rank (MRR)',
        'Recall at k',
        'The number of chunks that were indexed',
        'The average length of retrieved passages',
      ],
      0,
      'MRR averages 1/rank of the first correct result, so rank 1 scores 1 and rank 4 scores 0.25, while recall@4 treats both the same.',
    ),
  ],
};
