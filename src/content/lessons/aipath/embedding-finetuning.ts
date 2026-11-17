import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const embeddingFinetuning: LessonSource = {
  id: 'aip-embedding-finetuning',
  title: 'Fine-tuning embedding models and rerankers: when retrieval plateaus',
  level: 'Advanced',
  summary:
    'What to do when hybrid search and reranking have plateaued on your domain: how to decide whether fine-tuning a retriever is worth it, building (query, positive, hard negative) training data from logs and synthetic questions, the contrastive loss with in-batch negatives and its false-negative problem, hard-negative mining, fine-tuning a bi-encoder versus a cross-encoder reranker, evaluating with the frozen retrieval set, and the operational cost of re-embedding. Includes a runnable contrastive fine-tuning toy and hard-negative mining.',
  objectives: [
    'Decide with evidence whether fine-tuning a retriever or reranker beats cheaper fixes',
    'Build training triples from user logs, labelled questions and synthetic queries, avoiding leakage into the evaluation set',
    'Explain the contrastive (InfoNCE) loss with in-batch negatives, temperature, hard negatives and false negatives',
    'Fine-tune and evaluate a bi-encoder or reranker, and plan for re-embedding and versioning the index',
  ],
  sections: [
    {
      heading: 'When fine-tuning a retriever is worth it',
      paragraphs: [
        'Off-the-shelf embedding models are trained on broad web-scale text, and the retrieval lessons showed how far hybrid search, reranking and contextual chunks can take a system. Sometimes you reach a plateau: the model does not know that your company says "chargeback" where customers say "refund", that "TAT" means turnaround time, that two product codes are siblings, or that a question in Hinglish refers to a document in English. In those cases the embedding space itself lacks your domain\'s notion of similarity, and **fine-tuning the embedding model** (or a reranker) can help. The first rule is to **earn it**: fine-tuning costs data, compute, evaluation effort and ongoing maintenance, so try the cheaper levers first (better chunking, hybrid search, query rewriting, a stronger off-the-shelf embedding or reranker model from the MTEB leaderboard, contextual chunks, metadata filters) and fine-tune only when error analysis shows that retrieval misses come from **vocabulary or similarity that the model gets wrong**, measured on your frozen retrieval set.',
        'Which model to tune? A **bi-encoder** (the embedding model) maps queries and documents independently into one space, so documents are embedded once and searched quickly; fine-tuning it changes the embeddings, which means you must **re-embed the whole corpus** and rebuild the index (and the query and document models must always match). A **cross-encoder reranker** scores a (query, document) pair jointly and reorders the top candidates; fine-tuning it needs no re-indexing, because it only touches the candidates at query time, and usually gives the larger accuracy gain per labelled example, at the cost of latency per candidate. A sensible order is: tune the **reranker first** (cheap to deploy, no re-embedding), and tune the **bi-encoder** when first-stage recall is the limit (the right document is not in the candidate set at all), since a reranker cannot recover what was never retrieved. Libraries such as `sentence-transformers` (training for both kinds of model) and the Hugging Face tooling support these workflows (named from memory; check current APIs).',
        'What does the training data look like? Pairs or triples: a **query**, a **positive** (a document that answers it) and often one or more **hard negatives** (documents that look relevant but are not). Sources: **user logs** (queries and the documents that users clicked, or that agents cited, with the caution that clicks are biased toward what was ranked high and by position), **labelled questions** from your evaluation work (but never the frozen evaluation set itself), **expert-written** examples, and **synthetic queries** generated from your documents by a language model (the data-for-LLMs lesson\'s pipeline: vary phrasing, filter, verify, and prefer queries that do not copy the document\'s words, because the whole point is to bridge the vocabulary gap). Typical effective sizes reported in practice range from a few thousand to tens of thousands of pairs for a domain gain, and a few hundred can already show a signal, but I could not verify specific published numbers in this research, so measure on your own data. Keep the **evaluation set frozen and disjoint** from training, split by document or by group so that near-copies do not leak, and report recall@k and MRR per question type, as in the evaluation lessons.',
      ],
    },
    {
      heading: 'The contrastive loss, hard negatives and getting it into production',
      paragraphs: [
        'The standard objective for bi-encoders is **contrastive learning** with **in-batch negatives** (the InfoNCE loss). For a batch of `B` (query, positive) pairs, compute the `B × B` matrix of similarities between every query and every document; the correct document for query `i` is document `i`, and **all other documents in the batch act as negatives for free**. Apply a softmax over each row and take the cross-entropy against the correct index, after dividing the similarities by a **temperature** (small values such as 0.02 to 0.1 sharpen the distribution and focus training on the hardest comparisons). Larger batches provide more negatives and usually help, within memory limits. The runnable example below fine-tunes a tiny encoder on a synthetic domain in which queries use everyday words and documents use jargon for the same concept, so that an untrained model has no way of connecting them; contrastive training fixes that in a few hundred steps.',
        'In-batch negatives are mostly **easy**: a random other document is rarely confusable with the query. Real gains come from **hard negatives**: documents that the current retriever ranks highly but that are not the answer (a similar policy for a different product, an older version of the same page). **Mining** them is simple: run the current retriever over the training queries, and take the top-ranked documents that are not known positives. The danger is **false negatives**: a top-ranked non-positive may in fact be a perfectly good answer that nobody labelled, and training the model to push it away damages it. Mitigations: skip the very top few non-positives, use a stronger model (a cross-encoder or an LLM judge) to confirm that a candidate is irrelevant, limit hard negatives to documents that are known to be about a different entity, and inspect a sample by hand. The same false-negative issue exists in-batch when several queries in a batch are about the same document, as the toy example shows (its loss stays above zero even though retrieval is perfect); deduplicate batches by document when you can.',
        '**Cross-encoder rerankers** are trained differently: they take the concatenated pair and output a relevance score, trained with a binary or listwise loss on labelled positives and hard negatives drawn from your retriever\'s top results. Because they see the pair jointly, they learn fine distinctions (negation, qualifiers, product versions) that a bi-encoder blurs. An alternative that avoids training anything is to use an **LLM as a reranker**, which can be strong but costs more per query; a common pattern is to use an LLM to **label** candidate pairs for training a small, fast cross-encoder, a form of distillation (check the licence and terms of the model you use for labels).',
        '**Evaluation and operations.** Compare variants on the frozen retrieval set: baseline model, baseline plus reranker, fine-tuned reranker, fine-tuned bi-encoder, and combinations, reporting recall@k, MRR and nDCG per question type, plus latency and cost, and check end-to-end answer quality, since better retrieval metrics do not always give better answers. Guard against **regressions on general queries**: fine-tuning can narrow a model (catastrophic forgetting of general similarity), so include a slice of out-of-domain or earlier question types in the evaluation, and consider mixing a share of general data into training or using a small learning rate. Version the model and the index together: a **new embedding model means re-embedding the corpus**, which costs compute and time, so build the new index alongside the old one, compare, switch with a rollback path, and record the model version in every document record (the MLOps lesson). Keep training data and evaluation data documented in a datasheet, with provenance and consent, because query logs are personal data (the responsible-AI lesson).',
      ],
      code: [
        {
          lang: 'python',
          file: 'contrastive_finetune.py',
          code: `import random

import torch
import torch.nn as nn
import torch.nn.functional as F

random.seed(0)
torch.manual_seed(0)

# A tiny synthetic "domain": queries use everyday words, documents use internal jargon for the same concept.
CONCEPTS = [("refund", "chargeback"), ("login", "authentication"), ("invoice", "billing-statement"), ("delivery", "fulfilment"),
            ("password", "credential"), ("cancel", "terminate"), ("address", "shipping-profile"), ("discount", "promotion")]
FILLER = ["please", "help", "how", "to", "my", "the", "can", "i", "about", "issue", "with", "need"]
VOCAB = sorted({w for pair in CONCEPTS for w in pair} | set(FILLER))
IDX = {w: i for i, w in enumerate(VOCAB)}


def bow(words):
    v = torch.zeros(len(VOCAB))
    for w in words:
        v[IDX[w]] += 1
    return v


def make_pair():
    c = random.randrange(len(CONCEPTS))
    q = [CONCEPTS[c][0]] + random.sample(FILLER, 3)             # everyday wording
    d = [CONCEPTS[c][1]] + random.sample(FILLER, 3)             # jargon wording: shares only filler with the query
    return c, bow(q), bow(d)


class Encoder(nn.Module):
    def __init__(self, dim=16):
        super().__init__()
        self.proj = nn.Linear(len(VOCAB), dim, bias=False)

    def forward(self, x):
        return F.normalize(self.proj(x), dim=-1)                 # unit vectors: dot product = cosine


def info_nce(q, d, temperature=0.05):
    """In-batch negatives: for each query, its own document is the positive and every other document in the batch is a negative."""
    logits = q @ d.T / temperature
    labels = torch.arange(len(q))
    return F.cross_entropy(logits, labels)


def recall_at_1(enc, n=400):
    pairs = [make_pair() for _ in range(n)]
    with torch.no_grad():
        Q = enc(torch.stack([p[1] for p in pairs]))
        D = enc(torch.stack([p[2] for p in pairs]))
    pred = (Q @ D.T).argmax(1)
    # a hit when the retrieved document is about the same concept (several docs share a concept)
    return sum(pairs[int(j)][0] == pairs[i][0] for i, j in enumerate(pred)) / n


enc = Encoder()
print("before fine-tuning: recall@1", round(recall_at_1(enc), 2))        # near chance: queries and docs share no concept words
opt = torch.optim.Adam(enc.parameters(), lr=0.05)
for step in range(150):
    batch = [make_pair() for _ in range(32)]
    q = enc(torch.stack([b[1] for b in batch])); d = enc(torch.stack([b[2] for b in batch]))
    loss = info_nce(q, d)
    opt.zero_grad(); loss.backward(); opt.step()
print("after fine-tuning:  recall@1", round(recall_at_1(enc), 2), "| final loss", round(loss.item(), 3))`,
        },
        {
          lang: 'python',
          file: 'hard_negatives.py',
          code: `def mine_hard_negatives(scores: list[list[float]], positives: list[set[int]], skip_top: int = 0, per_query: int = 2) -> list[list[int]]:
    """scores[i][j] = similarity of query i with document j (from the CURRENT retriever). Returns, per query, the highest-scoring documents that
    are NOT known positives. skip_top skips the very best non-positives: they are often unlabelled true matches ('false negatives')."""
    out = []
    for i, row in enumerate(scores):
        ranked = sorted(range(len(row)), key=lambda j: -row[j])
        negs = [j for j in ranked if j not in positives[i]]
        out.append(negs[skip_top:skip_top + per_query])
    return out


def triplets(queries, docs, positives, hard):
    """(query, positive document, hard negative) training triples for a triplet or contrastive loss."""
    return [(queries[i], docs[next(iter(positives[i]))], docs[n]) for i in range(len(queries)) for n in hard[i]]


scores = [[0.9, 0.8, 0.7, 0.1], [0.2, 0.9, 0.85, 0.3]]
positives = [{0}, {1}]
print(mine_hard_negatives(scores, positives))                    # [[1, 2], [2, 3]]
print(mine_hard_negatives(scores, positives, skip_top=1, per_query=1))   # [[2], [3]]: skip the closest non-positive in case it is a hidden match`,
        },
      ],
      walkthrough: {
        title: 'Deciding to fine-tune a reranker for an engineering-docs assistant',
        steps: [
          '**Symptom:** an internal assistant over engineering runbooks answers 78 percent of a 200-question evaluation set correctly. Retrieval recall@5 is 87 percent after hybrid search and a general off-the-shelf reranker, but MRR is 0.61: the right runbook is retrieved but often ranked fourth or fifth.',
          '**Diagnose before tuning.** Reading 40 failures shows two causes: queries use team slang ("the ledger flap") that maps to formal runbook titles, and versions of the same runbook (v2 and v3) are confused. Chunking and metadata fixes handle the version confusion (filter to the current version). The slang problem is a similarity the general model does not know, which justifies fine-tuning.',
          '**Reranker first.** The first-stage recall is already good, so they tune the reranker, avoiding a re-embedding of 400,000 chunks. Training data: 2,400 (query, runbook) pairs from search logs where an engineer opened a runbook and then closed the ticket, plus 1,500 synthetic queries written in slang style from the runbooks and verified by a stronger model. Hard negatives come from the current retriever\'s ranks 2 to 6 excluding known positives and the top-ranked hit, which is often an unlabelled match.',
          '**Keep evaluation honest.** The 200-question set is frozen and excluded by runbook id from training. A second, out-of-domain slice of 60 general engineering questions guards against forgetting. Training uses a small learning rate and a few epochs.',
          '**Results.** MRR rises from 0.61 to 0.78 and recall@1 from 52 to 69 percent, with no loss on the general slice (within noise) and added latency of 90 ms for 40 candidates. End-to-end correct answers rise from 78 to 85 percent. The cost of the whole exercise is a few hours of GPU time and a week of data work.',
          '**Operate.** The reranker is versioned with its training data hash; the golden set and the slang slice run in CI; query-log training data is pseudonymised and retained under a policy; and the team notes the trigger for tuning the bi-encoder next: if first-stage recall@20 falls below 90 percent after the corpus grows or changes.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Tune the reranker before the embedder',
        body: 'A reranker needs no re-embedding and usually gives the larger gain per labelled example. Tune the bi-encoder only when the right document is not in the candidate set at all.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The `sentence-transformers` documentation covers training bi-encoders and cross-encoders with contrastive and ranking losses, and the MTEB benchmark and its leaderboard help to choose a starting model (named from memory and not fetched, so check current versions). The papers on dense passage retrieval (DPR), ColBERT, and hard-negative mining (for example ANCE) are the research background, and BEIR is a benchmark for zero-shot retrieval; verify titles and identifiers before citing. Anthropic\'s contextual-retrieval post (read in full for this path) is a data-side alternative that improved retrieval without training a model. The retrieval and evaluation lessons of this path supply the frozen sets and metrics that this lesson depends on.',
      ],
    },
  ],
  takeaways: [
    'Fine-tune a retriever only after cheaper levers fail and error analysis shows the model\'s notion of similarity is wrong for your domain.',
    'Tune the cross-encoder reranker first, as it needs no re-embedding; tune the bi-encoder when first-stage recall is the limit.',
    'Training data is (query, positive, hard negative): from logs, labelled questions and verified synthetic queries, split by document and kept disjoint from the frozen evaluation set.',
    'Contrastive InfoNCE loss uses other in-batch documents as negatives; temperature and batch size matter, and duplicate positives in a batch create false negatives.',
    'Mine hard negatives from the current retriever, but skip the top results and verify, because unlabelled true matches become harmful false negatives.',
    'Evaluate recall, MRR and end-to-end quality plus a general slice for forgetting, and version the model with the index, re-embedding the corpus when the bi-encoder changes.',
  ],
  recall: [
    {
      prompt: 'Why tune a reranker before a bi-encoder?',
      answer: 'A reranker acts only on candidates at query time, so no corpus re-embedding is needed, and it usually yields a larger gain per labelled example; tune the bi-encoder when first-stage recall is the limit.',
    },
    {
      prompt: 'What are in-batch negatives?',
      answer: 'In a batch of query and positive pairs, every other document in the batch serves as a negative for each query, giving many negatives at no extra cost.',
    },
    {
      prompt: 'What is a false negative in hard-negative mining?',
      answer: 'A highly ranked document that is not labelled positive but is actually relevant; training against it harms the model, so skip the top results and verify.',
    },
    {
      prompt: 'What does the temperature do in the contrastive loss?',
      answer: 'It scales similarities before the softmax; low values sharpen the distribution and focus training on the hardest comparisons.',
    },
    {
      prompt: 'What must you do when the embedding model changes?',
      answer: 'Re-embed the whole corpus into a new index, compare it with the old one, switch with a rollback path and record the model version with each document.',
    },
  ],
  exercises: [
    {
      title: 'Fine-tune a retriever on your domain and prove it helped',
      prompt:
        '(1) From your RAG project, split the labelled questions into a frozen evaluation set and a training pool by document. (2) Generate 1,000 synthetic queries from your documents (varied phrasing, verified by a stronger model or by checking that the answer is in the chunk) and combine them with real log queries. (3) Run the contrastive toy to confirm you understand the loss. (4) Mine hard negatives from your current retriever with `mine_hard_negatives` and inspect 30 of them for false negatives. (5) Fine-tune a cross-encoder reranker with `sentence-transformers` (or an equivalent library) and evaluate recall@k, MRR, latency and end-to-end correctness against the baseline on the frozen set and on an out-of-domain slice. (6) Write a short note: did it earn its cost, and what would trigger tuning the bi-encoder?',
      hints: [
        'Split by document so that near-copies of evaluation chunks never appear in training.',
        'Deduplicate batches by document to reduce in-batch false negatives.',
        'Look at the negatives you mined: if a quarter of them are actually relevant, skip more of the top ranks.',
        'Report the out-of-domain slice so that forgetting is visible.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_embedding_ft.py',
          code: `def test_hard_negatives_exclude_positives_and_can_skip_the_top():
    scores = [[0.9, 0.8, 0.7, 0.1], [0.2, 0.9, 0.85, 0.3]]
    positives = [{0}, {1}]
    negs = mine_hard_negatives(scores, positives, skip_top=0, per_query=2)
    assert 0 not in negs[0] and 1 not in negs[1]
    assert mine_hard_negatives(scores, positives, skip_top=1, per_query=1) == [[2], [3]]

def test_triplets_pair_each_query_with_its_positive_and_a_negative():
    docs = ["d0", "d1", "d2", "d3"]
    hard = mine_hard_negatives([[0.9, 0.8, 0.7, 0.1]], [{0}], per_query=2)
    assert triplets(["q0"], docs, [{0}], hard) == [("q0", "d0", "d1"), ("q0", "d0", "d2")]`,
        },
      ],
      explanation:
        'Mining and triplet assembly are small pure functions, so they are unit-tested. The expensive part, training and evaluation, then runs on data whose construction you already trust.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A documented decision on whether fine-tuning pays off for your retriever: frozen evaluation set, training data with mined hard negatives (inspected for false negatives), a fine-tuned reranker compared with the baseline on recall, MRR, latency and end-to-end quality, and a general-slice check for forgetting.',
    minutes: 180,
    steps: [
      'Create the frozen evaluation set and an out-of-domain slice, split by document, and record the baseline metrics.',
      'Build training data from logs and verified synthetic queries, and mine hard negatives, inspecting 30 for false negatives.',
      'Run the contrastive toy and then fine-tune a reranker, recording learning rate, epochs and data hash.',
      'Evaluate against the baseline on all slices with latency and cost, and check end-to-end answers.',
      'Write the decision note with the gain, the cost, the trigger for tuning the bi-encoder and the plan for re-embedding and versioning.',
    ],
  },
  quiz: [
    q(
      undefined,
      'When is fine-tuning a retriever most justified?',
      [
        'When cheaper fixes have plateaued and errors come from domain vocabulary the model misjudges',
        'As the first step, before checking chunking, hybrid search or reranking',
        'When the corpus is tiny and every document can fit inside the prompt',
        'Whenever a larger embedding model has been released by a provider',
      ],
      0,
      'Fine-tuning has real costs, so use it when error analysis shows the similarity itself is wrong for your domain and cheaper levers are exhausted.',
    ),
    q(
      'Which is better',
      'Retrieval recall@20 is 96% but the right document is often ranked fourth. What should you tune first?',
      [
        'The cross-encoder reranker, which needs no re-embedding',
        'The bi-encoder, followed by a rebuild of the entire corpus index',
        'The chunk size, by making every chunk a single sentence long',
        'The temperature of the answer model used after retrieval',
      ],
      0,
      'The right document is retrieved but ordered badly, which is a reranking problem. A reranker can be deployed without touching the index.',
    ),
    q(
      'Spot the bug',
      'A training set for the retriever includes the same questions that were used in the frozen evaluation set. What is the problem?',
      [
        'The evaluation is contaminated, so the measured gain overstates real performance',
        'The training set is too large for the contrastive loss to be computed',
        'The evaluation set should contain only questions that were unanswerable',
        'The temperature must be zero whenever evaluation and training overlap',
      ],
      0,
      'Overlap between training and evaluation inflates scores. Keep the evaluation set frozen and disjoint, split by document.',
      `train = labelled_questions\ntest = labelled_questions[:200]   # same pool`,
    ),
    q(
      undefined,
      'Why skip the very top-ranked non-positives when mining hard negatives?',
      [
        'They are often unlabelled true matches, and pushing them away harms the model',
        'They are always easier to separate than random documents are',
        'They cost more to embed than documents that rank lower in the list',
        'They are removed by the temperature before the softmax is applied',
      ],
      0,
      'False negatives teach the model the wrong thing. Skipping the top few, or verifying with a stronger judge, reduces the risk.',
    ),
    q(
      'Predict the output',
      'With scores [[0.9, 0.8, 0.7, 0.1]] and positives [{0}], what does `mine_hard_negatives(..., per_query=2)` return?',
      [
        '[[1, 2]]',
        '[[0, 1]]',
        '[[2, 3]]',
        '[[3, 2]]',
      ],
      0,
      'Document 0 is a known positive and is excluded, so the two highest-scoring non-positives are documents 1 and 2.',
      `print(mine_hard_negatives([[0.9, 0.8, 0.7, 0.1]], [{0}], per_query=2))`,
    ),
    q(
      undefined,
      'What must you do after changing the embedding model of a deployed search index?',
      [
        'Re-embed the corpus and queries with the same model, then switch with a rollback path',
        'Keep the old document embeddings and only embed new queries with the new model',
        'Delete the evaluation set so that the old results cannot be compared',
        'Lower the number of retrieved passages until the scores look similar',
      ],
      0,
      'Vectors from different models are not comparable, so queries and documents must share one model and the index must be rebuilt.',
    ),
  ],
};
