import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const vectorSearch: LessonSource = {
  id: 'aip-vector-search',
  title: 'Vector search internals: exact versus approximate, HNSW and IVF, filtering, and choosing a store',
  level: 'Intermediate',
  summary:
    'What happens inside the retrieval step of RAG: why brute-force search stops scaling, how approximate indexes (IVF clusters and HNSW graphs) trade a little recall for a lot of speed, how to measure that trade against exact search, why metadata filters can break approximate search, how to estimate memory, and a plain rule for choosing between pgvector, a library and a dedicated vector database.',
  objectives: [
    'Explain why exact search is the yardstick and approximate search is the practical choice at scale',
    'Describe how IVF and HNSW narrow the search, and which knob trades recall for latency in each',
    'Measure recall@k of an approximate index against exact search on your own data',
    'Handle metadata filters correctly, estimate index memory, and choose a store with a stated rule',
  ],
  sections: [
    {
      heading: 'Exact search, and why it eventually stops being enough',
      paragraphs: [
        'The embeddings lesson showed retrieval as one line: embed the question, compare it with every stored vector, return the closest few. That comparison is **exact search**, also called brute force or a flat index. With vectors normalised to unit length, the dot product equals cosine similarity, so scoring a million 768-dimensional vectors is one large matrix-vector multiplication. It is simple, it is always correct, and for tens of thousands of chunks it is often fast enough that nothing more is needed. Treat it as the **yardstick**: every approximate method is judged by how closely it reproduces exact search.',
        'Exact search scales linearly. Doubling the number of vectors doubles the work per query, and the vectors must be read from memory every time. A quick napkin estimate keeps you honest about memory too: float32 vectors take 4 bytes per number, so one million vectors of 768 dimensions need about 1,000,000 × 768 × 4 bytes, which is roughly 3 GB, before any index structure. At tens of millions of vectors the memory bill and the per-query latency both stop being acceptable, and that is where **approximate nearest neighbour** (ANN) indexes come in. They give up the guarantee of returning the true top-k in exchange for looking at only a small fraction of the vectors.',
        'The trade is measured, not guessed. Define **recall@k** as the share of the true top-k results (from exact search) that the approximate index also returned. A recall of 0.95 at k = 10 means that on average 9.5 of the 10 true neighbours were found. Approximate indexes expose knobs that move you along a curve: more work per query gives higher recall and higher latency. Your job is to pick the cheapest point on that curve that does not hurt the answers your users see, which means measuring on your own embeddings and your own queries rather than trusting a benchmark.',
      ],
    },
    {
      heading: 'How IVF and HNSW narrow the search',
      paragraphs: [
        '**IVF** (inverted file) is the simplest idea to picture. Cluster the vectors with k-means into, say, a few thousand groups, each with a centroid. To answer a query, compare it with the centroids only, pick the closest `nprobe` clusters, and score just the vectors inside them. With 30 clusters and `nprobe` of 1 you scan about one thirtieth of the data. The failure mode is plain: if the true neighbour sits in a cluster you did not probe, you miss it, and neighbours near a cluster boundary are the usual victims. Raising `nprobe` fixes that and costs time. The sample below implements this in a few lines of NumPy and measures it against exact search.',
        '**HNSW** (hierarchical navigable small world) builds a graph instead. Each vector is a node linked to a handful of near neighbours, and the graph has several layers: a sparse top layer with long links for coarse jumps and denser lower layers for fine steps. A query enters at the top, moves greedily to whichever neighbour is closer to the query, drops a layer when it cannot improve, and repeats down to the bottom layer, where it explores a candidate list of a chosen size. The usual knobs are `M` (links per node), `efConstruction` (how carefully the graph is built) and `efSearch` (how large the candidate list is at query time). A larger `efSearch` raises recall and latency together. HNSW usually gives excellent recall at low latency, and its price is memory: the graph and the vectors normally live in RAM, and updates and deletes are harder than appends.',
        'Two more tools matter at scale. **Quantisation** shrinks the vectors themselves: scalar quantisation stores each number in 8 bits instead of 32, and **product quantisation** splits a vector into pieces and stores a short code per piece, cutting memory by an order of magnitude at some loss of accuracy. A common pattern is to search the compressed vectors for a few hundred candidates and then **rescore** those with the full-precision vectors. Some systems keep the index on fast disk rather than in memory to trade latency for cost. The lesson to carry is structural rather than tied to a product: every index narrows the candidates cheaply, then scores the survivors more carefully, and each stage has a knob that trades recall for speed.',
      ],
      code: [
        {
          lang: 'python',
          file: 'vsearch.py',
          code: `import numpy as np


def normalise(x: np.ndarray) -> np.ndarray:
    return x / np.linalg.norm(x, axis=-1, keepdims=True)       # unit length: dot product equals cosine similarity


def exact_search(vectors: np.ndarray, query: np.ndarray, k: int) -> np.ndarray:
    """Brute force: compare the query with every vector. Slow at scale, always right: the yardstick for approximate indexes."""
    scores = vectors @ query
    top = np.argpartition(-scores, k)[:k]
    return top[np.argsort(-scores[top])]


class IvfIndex:
    """Inverted-file index: group vectors into clusters, and at query time look only inside the closest few clusters."""

    def __init__(self, vectors: np.ndarray, n_clusters: int, seed: int = 0, iterations: int = 10):
        rng = np.random.default_rng(seed)
        self.vectors = vectors
        self.centroids = vectors[rng.choice(len(vectors), n_clusters, replace=False)].copy()
        for _ in range(iterations):                              # a few rounds of k-means
            assignment = np.argmax(vectors @ self.centroids.T, axis=1)
            for c in range(n_clusters):
                members = vectors[assignment == c]
                if len(members):
                    self.centroids[c] = normalise(members.mean(axis=0))
        assignment = np.argmax(vectors @ self.centroids.T, axis=1)
        self.lists = [np.where(assignment == c)[0] for c in range(n_clusters)]

    def search(self, query: np.ndarray, k: int, nprobe: int) -> np.ndarray:
        nearest = np.argsort(-(self.centroids @ query))[:nprobe]       # probe only the closest clusters
        candidates = np.concatenate([self.lists[c] for c in nearest])
        if len(candidates) <= k:
            return candidates
        scores = self.vectors[candidates] @ query
        return candidates[np.argsort(-scores)[:k]]


def recall_at_k(approx: np.ndarray, exact: np.ndarray) -> float:
    """What share of the true top-k did the approximate search find?"""
    return len(set(approx.tolist()) & set(exact.tolist())) / len(exact)`,
        },
        {
          lang: 'python',
          file: 'test_vsearch.py',
          code: `import numpy as np

from vsearch import IvfIndex, exact_search, normalise, recall_at_k


def make(n=3000, d=32, seed=1):
    rng = np.random.default_rng(seed)
    centres = rng.normal(size=(20, d))
    points = centres[rng.integers(0, 20, n)] + 0.35 * rng.normal(size=(n, d))   # clustered, like real embeddings
    return normalise(points.astype(np.float32)), rng


def mean_recall(index, vectors, rng, nprobe, k=10, queries=50):
    scores = []
    for _ in range(queries):
        q = normalise(vectors[rng.integers(len(vectors))] + 0.1 * rng.normal(size=vectors.shape[1]).astype(np.float32))
        scores.append(recall_at_k(index.search(q, k, nprobe), exact_search(vectors, q, k)))
    return float(np.mean(scores))


def test_probing_every_cluster_matches_exact_search():
    vectors, rng = make()
    index = IvfIndex(vectors, n_clusters=30)
    assert mean_recall(index, vectors, rng, nprobe=30) == 1.0


def test_recall_rises_as_more_clusters_are_probed():
    vectors, rng = make()
    index = IvfIndex(vectors, n_clusters=30)
    low = mean_recall(index, vectors, np.random.default_rng(5), nprobe=1)
    high = mean_recall(index, vectors, np.random.default_rng(5), nprobe=6)
    assert low < high <= 1.0


def test_probing_few_clusters_looks_at_far_fewer_vectors():
    vectors, _ = make()
    index = IvfIndex(vectors, n_clusters=30)
    q = vectors[0]
    nearest = np.argsort(-(index.centroids @ q))[:2]
    scanned = sum(len(index.lists[c]) for c in nearest)
    assert scanned < len(vectors) / 3`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Measure recall on your own data',
        body: 'Take a few hundred real queries, compute the exact top-10 by brute force, then report the approximate index\'s recall@10 and p95 latency at each setting. Choose the cheapest setting that keeps recall where the answers stop changing.',
      },
    },
    {
      heading: 'Filters, updates and choosing a store',
      paragraphs: [
        'Real retrieval almost always has a **filter**: only this tenant\'s documents, only documents the user may read, only this product or this year. How the filter combines with ANN search matters. **Post-filtering** searches first and discards results that fail the filter, which is simple and can return fewer than k results, or none, when the filter is selective (the exercise demonstrates this). **Pre-filtering** restricts the candidates first and searches only the allowed set, which fills k but can be slow if the index cannot use the filter efficiently. Many modern stores implement **filtered search inside the index** so that the graph traversal respects the filter, and their documentation explains how well it works for highly selective filters. Test your actual filters at their actual selectivity. For strict multi-tenancy, a separate collection or partition per tenant is often safer and faster than one shared index plus a filter, and it makes leaks structurally harder.',
        'Keep a few operational facts in view. Changing the **embedding model** means re-embedding and reindexing everything, so store the model name and version beside each vector. Vectors and the text they came from must stay in sync when documents change or are deleted, including deletes that privacy rules require. Hybrid search (combining keyword and vector scores, covered in the next lesson) is a feature of the store as well as of your code, so check whether it is built in. And index build time, update cost and memory are part of the cost, not afterthoughts.',
        'To choose a store, use a rule rather than a brand. **Start with exact search or an existing database** while the collection is small. If you already run PostgreSQL, the **pgvector** extension offers exact search plus IVF and HNSW indexes, and keeps vectors beside your relational data, transactions and access control, which is a large operational win. A **library** such as FAISS gives you fine control inside your own process. A **dedicated vector database** earns its extra moving part when you need very large scale, heavy filtering, many tenants or built-in hybrid search and operations at a volume your main database should not carry. Whatever you pick, wrap it behind a small interface so you can swap it, and re-run your recall and answer-quality measurements before and after. Product features and limits change quickly, so check current documentation before committing.',
      ],
      walkthrough: {
        title: 'Tuning an IVF index against exact search',
        steps: [
          '**The data.** 3,000 unit-length vectors with 20 natural clusters (like real embeddings, which cluster by topic). Exact search is the reference.',
          '**Build.** The index runs a few rounds of k-means to make 30 clusters and records which vectors belong to each.',
          '**nprobe = 1.** Each query looks inside only its nearest cluster, scanning about 4% of the vectors. Measured over 50 queries, recall@10 is about 0.85: fast, but roughly one neighbour in seven is missed.',
          '**nprobe = 2.** Scanning about 7% of the vectors lifts recall@10 to about 0.97, and most of the misses were neighbours that sat just across a cluster boundary.',
          '**nprobe = 4.** Scanning about 13% reaches a recall of 1.0 on this data, so going further only wastes time. The cheapest good setting is between 2 and 4.',
          '**Sanity check.** With `nprobe` equal to the number of clusters, the index scans everything and matches exact search exactly, which the first test asserts. Always keep that check, because it proves the index is not silently wrong.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The original HNSW paper by Malkov and Yashunin (2016, on arXiv) explains the layered graph and its parameters, and the FAISS wiki ([github.com/facebookresearch/faiss](https://github.com/facebookresearch/faiss)) documents IVF, quantisation and index selection. The pgvector README ([github.com/pgvector/pgvector](https://github.com/pgvector/pgvector)) documents its index types and filtering behaviour. The figures in this lesson\'s walkthrough come from the synthetic data in the sample, not from a benchmark, and real recall depends on your embeddings, so measure your own. Check current documentation for parameter names and defaults, because they differ between products and change over time.',
      ],
    },
  ],
  takeaways: [
    'Exact search is correct and simple; use it while the collection is small, and always use it as the yardstick for approximate indexes.',
    'Memory estimate: vectors × dimensions × 4 bytes for float32, so a million 768-dimensional vectors need about 3 GB before any index.',
    'IVF probes only the closest clusters (`nprobe`) and HNSW walks a layered graph (`efSearch`); in both, more work per query buys recall at the cost of latency.',
    'Measure recall@k and p95 latency against exact search on your own embeddings and queries, and keep the probe-everything sanity check.',
    'Selective metadata filters can starve post-filtered ANN results; test filters at real selectivity and consider a partition per tenant.',
    'Choose by rule: exact or pgvector while small, a library for control, a dedicated vector database for scale, filtering and operations; wrap it behind an interface.',
  ],
  recall: [
    {
      prompt: 'What is recall@k for an approximate index?',
      answer: 'The share of the true top-k results, from exact search, that the approximate index also returned.',
    },
    {
      prompt: 'How does IVF reduce the work per query, and what is its failure mode?',
      answer: 'It scores only vectors in the nearest nprobe clusters. It misses a neighbour that sits in a cluster that was not probed, often near a boundary.',
    },
    {
      prompt: 'Why can post-filtering return fewer than k results?',
      answer: 'It searches first and then discards results that fail the filter, so a selective filter can remove most or all of them.',
    },
    {
      prompt: 'What must you store beside each vector besides the text?',
      answer: 'The embedding model name and version, because a model change means re-embedding and reindexing everything.',
    },
    {
      prompt: 'When is a dedicated vector database worth adding?',
      answer: 'When you need very large scale, heavy filtering, many tenants or built-in hybrid search and operations beyond what your main database should carry.',
    },
  ],
  exercises: [
    {
      title: 'Pre-filter versus post-filter',
      prompt:
        'Write `prefilter_search` (restrict to vectors with the wanted tag, then rank) and `postfilter_search` (rank everything, keep the top `fetch`, then drop results without the tag). Build 500 vectors where only 5 carry the tag `rare`. Test that pre-filtering returns 5 results for k = 5 while post-filtering with `fetch` = 10 returns fewer than 5.',
      hints: [
          'For pre-filtering, find the indices that have the tag first and score only those vectors.',
          'For post-filtering, take the top `fetch` by score over all vectors, then keep only those whose tag matches.',
          'Make the filter very selective (1% of vectors) so the starvation effect is obvious.',
        ],
      solution: [
          {
            lang: 'python',
            file: 'ex_filter.py',
            code: `import numpy as np


def prefilter_search(vectors, tags, query, k, wanted_tag):
    """Filter FIRST, then search only the allowed vectors: always returns up to k allowed results."""
    allowed = np.where(np.array(tags) == wanted_tag)[0]
    if len(allowed) == 0:
        return []
    scores = vectors[allowed] @ query
    return allowed[np.argsort(-scores)[:k]].tolist()


def postfilter_search(vectors, tags, query, k, wanted_tag, fetch=10):
    """Search first, then drop results that fail the filter: can return fewer than k, even none, when the filter is selective."""
    top = np.argsort(-(vectors @ query))[:fetch]
    return [int(i) for i in top if tags[i] == wanted_tag][:k]`,
          },
          {
            lang: 'python',
            file: 'test_ex_filter.py',
            code: `import numpy as np

from ex_filter import postfilter_search, prefilter_search


def setup():
    rng = np.random.default_rng(3)
    v = rng.normal(size=(500, 8)).astype(np.float32)
    v /= np.linalg.norm(v, axis=1, keepdims=True)
    tags = ["rare" if i % 100 == 0 else "common" for i in range(500)]       # 5 of 500 vectors are 'rare'
    return v, tags, v[1]


def test_prefilter_always_fills_k_when_enough_vectors_are_allowed():
    v, tags, q = setup()
    assert len(prefilter_search(v, tags, q, k=5, wanted_tag="rare")) == 5


def test_postfilter_starves_on_a_selective_filter():
    v, tags, q = setup()
    assert len(postfilter_search(v, tags, q, k=5, wanted_tag="rare", fetch=10)) < 5`,
          },
        ],
      explanation:
        'Post-filtering wastes its candidate budget on results the filter then discards, so a selective filter starves it. Pre-filtering spends the whole budget on allowed vectors, which is why many stores implement filtering inside the index.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A measured retrieval setup: recall@10 and p95 latency at several index settings against exact search on your own embeddings, filters tested at real selectivity, a memory estimate, and a one-page store decision written from those numbers.',
    minutes: 120,
    steps: [
      'Embed the corpus from your RAG project and keep a set of 200 realistic queries.',
      'Compute the exact top-10 for every query by brute force and store it as the reference.',
      'Build an approximate index (pgvector HNSW or IVF, or FAISS) and sweep its search knob, recording recall@10 and p95 latency at each setting.',
      'Test your real metadata filters with pre- and post-filtering, noting how many results come back at each selectivity.',
      'Estimate memory for ten times your corpus, then write the store decision with the numbers and the interface you would wrap around it.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A team stores 2 million float32 vectors of 1,024 dimensions. About how much memory do the raw vectors need?',
      [
        'Roughly 8 GB, before any index is added',
        'Roughly 80 GB, before any index is added',
        'Roughly 800 MB, before any index is added',
        'Roughly 2 GB, because each value takes a byte',
      ],
      0,
      '2,000,000 × 1,024 × 4 bytes is about 8.2 GB. Index structures come on top of that, so plan for more.',
    ),
    q(
      'Which is better',
      'You need a yardstick to judge an approximate index. What should the reference results come from?',
      [
        'Exact brute-force search over the same vectors',
        'The same approximate index run at a smaller setting',
        'Another index built with a different library',
        'The top results from the previous day\'s logs',
      ],
      0,
      'Exact search returns the true neighbours, so recall is defined against it. Another approximate result cannot be a ground truth.',
    ),
    q(
      'Predict the output',
      'An IVF index has 30 clusters. In the sample, what happens to recall as nprobe grows from 1 towards 30?',
      [
        'It rises, and equals exact search when all 30 are probed',
        'It falls, because more clusters add noisy candidates',
        'It stays flat, since the clusters never change the result of any search',
        'It rises past 1.0 once every cluster has been read',
      ],
      0,
      'Probing more clusters examines more candidates, so recall rises. Probing all of them is exact search, which the test asserts.',
      `index = IvfIndex(vectors, n_clusters=30)
mean_recall(index, vectors, rng, nprobe=30)   # what is this?`,
    ),
    q(
      'Spot the bug',
      'Results for a tenant with few documents often come back empty. What is the likely cause?',
      [
        'The filter runs after a small candidate search',
        'The embeddings were normalised to unit length',
        'The index uses more clusters than the tenant has',
        'The query vector has too many dimensions inside',
      ],
      0,
      'Post-filtering discards results that fail the filter, and a selective filter can remove every candidate. Filter first or filter inside the index.',
      `top = index.search(query, k=10)
results = [r for r in top if r.tenant == tenant]   # may be empty`,
    ),
    q(
      undefined,
      'What does raising efSearch in an HNSW index do?',
      [
        'Raises recall and latency together',
        'Lowers memory use and build time',
        'Changes how many links each node holds',
        'Removes the need for an exact baseline',
      ],
      0,
      'A larger candidate list at query time explores more of the graph, which finds more true neighbours and takes longer.',
    ),
    q(
      'Which is better',
      'You already run PostgreSQL and have 300,000 chunks. Which store choice fits best to start?',
      [
        'Use pgvector and measure recall and latency first',
        'Move to a dedicated vector database right now',
        'Write your own graph index inside the application code base',
        'Drop the filters so that search runs faster',
      ],
      0,
      'Keeping vectors beside your relational data is a large operational win at this size, and you can move later if the measurements demand it.',
    ),
  ],
};
