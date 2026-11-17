import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const embeddingsRag: LessonSource = {
  id: 'aip-embeddings-rag',
  title: 'Embeddings and naive RAG: chunk, embed, retrieve, generate',
  level: 'Intermediate',
  summary:
    'The standard architecture for question answering over your own documents, built from scratch: what an embedding is and how similarity search works, chunking strategies and their trade-offs, indexes from brute force to approximate nearest neighbours, the retrieve-then-generate prompt with citations, and a working pipeline, plus the failure modes that a naive version always has.',
  objectives: [
    'Explain embeddings as vectors where distance reflects meaning, and compute similarity search with matrices',
    'Choose a chunking strategy with size, overlap and metadata, and explain how chunk choices affect retrieval',
    'Build an end-to-end retrieve-then-generate pipeline with citations and an "I don\'t know" path',
    'List the failure modes of naive RAG and how to detect each one',
  ],
  sections: [
    {
      heading: 'Embeddings and similarity search',
      paragraphs: [
        'An **embedding** is a vector of a few hundred to a few thousand numbers that represents a piece of text so that **texts with similar meaning have vectors that point in similar directions**. An embedding model (a transformer trained for this purpose, separate from the chat model, much smaller and cheaper) maps "How do I reset my password?" and "I forgot my login credentials" to nearby vectors, while "Quarterly revenue grew 8%" lands far away. Retrieval then becomes geometry: embed the **query**, compute its **cosine similarity** (the normalised dot product from the NumPy lesson) with the embeddings of all the stored **chunks**, and return the top few. This finds relevant text even when it shares no words with the query, which keyword search cannot, and is the retrieval half of **retrieval-augmented generation (RAG)**: instead of hoping the model knows your documents, you find the relevant passages and put them in the prompt.',
        'Practical facts about embeddings that matter. Each model has a fixed **dimension** (384, 768, 1,024 or more) and a **maximum input length** (often 512 tokens or more; longer text is truncated or must be split). **Vectors from different models are not comparable**, so the query and the documents must use the same model, and changing the model means re-embedding everything. Normalise vectors to unit length so that a dot product equals cosine similarity. Embeddings are **good at topical and semantic similarity** and **weak at exact matches** (identifiers, error codes, names, numbers), negation and fine distinctions ("refund allowed" versus "refund not allowed" can be close), which is why the next lesson adds keyword search and reranking. Open models run locally (the `sentence-transformers` library), and API providers offer hosted embedding endpoints; quality varies by language and domain, so check retrieval quality on your own data, including non-English text if relevant.',
        'For small collections (up to a few hundred thousand chunks), **brute-force search** is enough: a matrix of embeddings of shape `(N, d)` times the query vector gives all `N` similarities in one multiplication, as in the NumPy lesson. For millions of vectors you need an **approximate nearest-neighbour (ANN)** index, which trades a small loss of recall for large speed gains: **HNSW** (a layered graph you walk toward the query), **IVF** (cluster the vectors and search only the nearest clusters), and **product quantisation** to compress vectors. Libraries such as **FAISS** provide these, and **vector databases** (Qdrant, Weaviate, Milvus, Chroma, Pinecone) or the **pgvector** extension for PostgreSQL package them with storage, filtering and updates. The sensible default for many teams is pgvector or a similar store inside the database they already operate, until scale or features demand otherwise.',
      ],
      code: [
        {
          lang: 'python',
          file: 'embed_search.py',
          code: `import numpy as np
from sentence_transformers import SentenceTransformer           # pip install sentence-transformers (downloads a small model)

model = SentenceTransformer("all-MiniLM-L6-v2")                 # 384-dimensional; check the Hub for a current multilingual model if you need one

docs = [
    "To reset your password, open Settings and choose 'Forgot password'.",
    "Refunds are available within 30 days of purchase with a receipt.",
    "Our quarterly revenue grew by 8 percent compared with last year.",
    "Delivery usually takes 3 to 5 working days within India.",
]
E = model.encode(docs, normalize_embeddings=True)               # (4, 384), each row has length 1, so dot product = cosine similarity

def search(query: str, k: int = 2):
    q = model.encode([query], normalize_embeddings=True)[0]     # (384,)
    scores = E @ q                                              # (4, 384) @ (384,) -> (4,): one cosine per document
    top = np.argsort(-scores)[:k]
    return [(float(scores[i]), docs[i]) for i in top]

print(search("I forgot my login credentials"))                  # finds the password-reset passage with NO shared keywords
print(search("how long until my parcel arrives?"))              # finds the delivery passage

# exact-match weakness: embeddings are poor at identifiers
print(search("error E-4417"))                                   # scores are low and ranking is arbitrary: keyword search handles this better`,
        },
      ],
    },
    {
      heading: 'Chunking: the decision that shapes everything',
      paragraphs: [
        'You cannot embed a 200-page manual as one vector (the model has a length limit, and one vector for many topics blurs them), so documents are split into **chunks**, and chunking is where many RAG systems quietly succeed or fail. A chunk must be **small enough to be about one thing** (so its embedding is sharp and the prompt is not wasted on irrelevant text) and **large enough to be understood on its own** (a chunk that begins "Therefore, it applies in that case" is useless without its antecedent). Common sizes are 200 to 800 tokens, with an **overlap** of 10 to 20% so that a sentence at a boundary appears whole in at least one chunk. There is no universal best size: test several on your own questions and measure retrieval quality (the next lesson shows how).',
        'Strategies, from simplest to richest. **Fixed-size** chunks by tokens or characters are trivial and often adequate, but cut sentences and sections arbitrarily. **Recursive** splitting tries to split at paragraph, then sentence, then word boundaries until chunks fit, which keeps units intact. **Structure-aware** splitting uses the document\'s own structure (headings in Markdown or HTML, sections in a PDF, functions in code, rows in a table) so that each chunk is a coherent unit and carries its heading path as context. **Semantic** chunking places boundaries where adjacent sentence embeddings diverge, at the cost of more computation and sometimes unstable chunk sizes. **Parent-child** (small-to-big) retrieval embeds small chunks for precise matching but returns the larger parent passage to the model for context.',
        '**Metadata** turns chunks from anonymous text into something you can filter and cite. Store, with every chunk, the source document, title, section path, page number, URL, date, author, access permissions and a stable chunk id. Metadata enables **filtering** (only documents for this customer, in this language, from the last year), **citations** (the answer can point to "refund-policy.pdf, section 3"), **freshness** handling, and above all **access control**: a RAG system that retrieves a document the current user is not allowed to see leaks it, so filter by permission at retrieval time, not after generation. Also prepend the **document title and heading path** to each chunk\'s text before embedding, a cheap trick that restores context, and the idea that Anthropic\'s contextual-retrieval technique (next lesson) automates with a model.',
      ],
      code: [
        {
          lang: 'python',
          file: 'chunking.py',
          code: `import re
from dataclasses import dataclass, field


@dataclass
class Chunk:
    id: str
    text: str
    meta: dict = field(default_factory=dict)         # source, section path, page, permissions, date...


def split_markdown(doc_id: str, markdown: str, max_chars: int = 1200, overlap: int = 150) -> list[Chunk]:
    """Structure-aware: split on headings first, then pack paragraphs into chunks, with overlap and the heading path attached."""
    chunks, path = [], []
    sections = re.split(r"(?m)^(#{1,3} .+)$", markdown)             # keeps the headings as separate items
    current_heading, buf = "", ""
    def flush():
        nonlocal buf
        text = buf.strip()
        if text:
            n = len(chunks)
            # prepend the heading path so the chunk is understandable (and embeds well) on its own
            chunks.append(Chunk(f"{doc_id}#{n}", f"{current_heading}\\n{text}", {"doc": doc_id, "section": current_heading}))
        buf = buf[-overlap:] if len(buf) > overlap else ""         # carry a little text into the next chunk
    for part in sections:
        if re.match(r"#{1,3} ", part):
            flush(); buf = ""
            current_heading = part.strip("# ").strip()
        else:
            for para in part.split("\\n\\n"):
                if len(buf) + len(para) > max_chars:
                    flush()
                buf += para + "\\n\\n"
    flush()
    return chunks


md = "# Refunds\\n\\nRefunds are available for 30 days.\\n\\n## Exceptions\\n\\nDigital goods are not refundable once downloaded."
for c in split_markdown("policy.md", md):
    print(c.id, "|", c.meta["section"], "|", c.text.replace("\\n", " / "))`,
        },
      ],
    },
    {
      heading: 'Retrieve, then generate, and how naive RAG fails',
      paragraphs: [
        'The generation step is a prompt with three parts: **instructions** (answer only from the passages; cite the passage ids; if the passages do not contain the answer, say so), the **passages** (numbered, delimited, with their source), and the **question**, placed last. The instruction to refuse is essential, because without it the model will happily answer from its own memory when retrieval returned nothing relevant, which looks like grounded answering and is not. Keep the number of passages modest (3 to 8), since more adds cost and distractors, and ask the model to quote or cite so that a reader can verify. A related design choice is a **similarity threshold**: if the best score is below a tuned cutoff, skip generation and respond "I could not find that in the documentation", which is better than a fluent guess.',
        'Naive RAG has a short list of characteristic failures, and being able to name them is most of debugging. **Retrieval miss**: the relevant passage exists but is not in the top k (vocabulary mismatch, a poor chunk, an embedding blind spot for identifiers). **Chunk lacks context**: the passage was retrieved but cannot be understood or is missing a qualifier that appeared in the previous paragraph. **Distractor**: a plausible but wrong or outdated passage ranked above the right one. **Multi-hop**: the answer needs information from two documents and retrieval returns only one. **Stale or conflicting sources**: old and new versions of a policy both in the index. **Generation errors despite good retrieval**: the model ignores or misreads the passages, or merges them wrongly. And **no-answer questions** that the system answers anyway. Each failure has a different fix (better chunking, hybrid search and reranking, metadata filters and freshness handling, query rewriting, stricter prompts), which is why you must **evaluate retrieval separately from generation**, as the evaluation track teaches.',
        'Before optimising, build the simplest complete pipeline and **look at it working**: ten real questions, with the retrieved passages printed next to the answers. Most of the learning is in reading those and asking, for each wrong answer, "was the right passage retrieved at all?". If not, it is a retrieval problem; if yes, it is a prompt or model problem. The pipeline below is deliberately small, with the embedding function injectable so that it can be tested offline with a fake.',
      ],
      code: [
        {
          lang: 'python',
          file: 'rag.py',
          code: `import numpy as np

PROMPT = """Answer the question using ONLY the numbered passages below.
Cite the passage numbers you used like [1]. If the passages do not contain the answer, reply exactly:
"I could not find that in the documentation."

{passages}

Question: {question}"""


class SimpleRAG:
    def __init__(self, embed, llm, chunks, min_score: float = 0.25, k: int = 4):
        self.embed, self.llm, self.chunks, self.min_score, self.k = embed, llm, chunks, min_score, k
        self.E = embed([c.text for c in chunks])                    # (N, d), unit-normalised rows

    def retrieve(self, question: str):
        q = self.embed([question])[0]
        scores = self.E @ q
        order = np.argsort(-scores)[: self.k]
        return [(float(scores[i]), self.chunks[i]) for i in order]

    def answer(self, question: str):
        hits = self.retrieve(question)
        if not hits or hits[0][0] < self.min_score:                  # nothing relevant: do not let the model guess
            return {"answer": "I could not find that in the documentation.", "sources": [], "grounded": False}
        passages = "\\n\\n".join(f"[{i + 1}] ({c.meta.get('doc')}, {c.meta.get('section')})\\n{c.text}" for i, (_, c) in enumerate(hits))
        out = self.llm.complete([{"role": "user", "content": PROMPT.format(passages=passages, question=question)}],
                                max_tokens=400, temperature=0.0).text
        return {"answer": out, "sources": [c.id for _, c in hits], "grounded": True, "scores": [round(s, 2) for s, _ in hits]}

# Always LOOK at ten real questions with their retrieved passages. For each wrong answer ask: was the right chunk retrieved at all?`,
        },
      ],
      walkthrough: {
        title: 'Debugging a wrong answer in a RAG assistant',
        steps: [
          'A user asks: "Can I get a refund on an e-book I downloaded yesterday?" The assistant answers "Yes, refunds are available within 30 days." The correct policy says digital goods are not refundable once downloaded. The answer is wrong, and fluent.',
          '**Step 1: print the retrieved passages.** The top four chunks are: the general refund paragraph (score 0.71), the delivery times (0.31), the returns address (0.28) and the warranty text (0.25). The "Exceptions" paragraph about digital goods is **not in the list at all**.',
          '**Diagnosis: a retrieval miss, not a generation error.** The exception was in a separate chunk whose text begins "Digital goods are not refundable once downloaded", which embeds as being about digital goods and downloads rather than refunds. The query\'s strongest match is the general refund chunk, which omits the exception.',
          '**Fix 1: chunking.** Re-chunk by section, prepending the heading path ("Refunds > Exceptions") to each chunk, so that the exception chunk now begins with refund context. A refund query now scores the exception chunk 0.64.',
          '**Fix 2: retrieval.** Increase `k` to 6 and add keyword search plus a reranker (next lesson) so that a passage matching both "refund" and "downloaded" outranks the generic one. The prompt also tells the model to mention exceptions if any passage lists them.',
          '**Prove it.** Add this question and its expected answer ("No: digital goods are not refundable once downloaded") to the retrieval test set, along with ten similar questions, and measure recall@4 before and after (the next lessons make this a routine). The fix is kept only if the numbers improve across the set, not just for this one question.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The `rag-from-scratch` repository by LangChain ([GitHub](https://github.com/langchain-ai/rag-from-scratch), verified to exist: five notebooks), the RAG and vector-database lessons in Microsoft\'s `generative-ai-for-beginners` (verified), and the RAG folder of Anthropic\'s `claude-cookbooks` (verified) are runnable references. The FAISS and pgvector documentation cover indexes, and the `sentence-transformers` documentation lists embedding models (unverified here). MTEB, the embedding benchmark leaderboard, is a starting point for choosing models, but benchmark scores do not replace tests on your data. Chip Huyen\'s *AI Engineering* (paid) has a long chapter on RAG and agents (not read in the research for this path).',
        'Related lessons in the other paths: [LLM basics and RAG](#/lesson/llm-basics-rag) (backend) is a shorter Java-side introduction, and [Tools, RAG and agents](#/lesson/ai-tools-rag-agents) (frontend) covers the interface side.',
      ],
    },
  ],
  takeaways: [
    'An embedding maps text to a vector so that similar meaning gives similar direction; retrieval is a nearest-neighbour search with cosine similarity.',
    'The query and the documents must use the same embedding model; embeddings are strong on topics and weak on identifiers, negation and exact matches.',
    'Brute force is enough for small collections; ANN indexes (HNSW, IVF) or a vector store such as pgvector serve larger ones.',
    'Chunk size, overlap, structure-aware splitting and heading context decide retrieval quality; test several options on your own questions.',
    'Store metadata with each chunk for filtering, citations and, critically, permission checks at retrieval time.',
    'Generate with a prompt that restricts the answer to the passages, cites them and allows "not found"; debug by checking whether the right chunk was retrieved before blaming the model.',
  ],
  recall: [
    {
      prompt: 'Why must the query and the documents be embedded with the same model?',
      answer: 'Vectors from different models live in different spaces and are not comparable, so similarity between them is meaningless.',
    },
    {
      prompt: 'What are two chunking strategies that preserve meaning better than fixed-size splitting?',
      answer: 'Structure-aware splitting by headings or sections (with the heading path attached) and parent-child retrieval, which embeds small chunks and returns the larger parent; recursive and semantic splitting also help.',
    },
    {
      prompt: 'Why enforce document permissions at retrieval time?',
      answer: 'Otherwise the system may retrieve and place into the prompt text the user is not allowed to see, leaking it through the answer. Filtering after generation is too late.',
    },
    {
      prompt: 'Name four failure modes of naive RAG.',
      answer: 'Retrieval miss, chunks lacking context, distractor passages outranking the right one, multi-hop questions, stale or conflicting sources, generation ignoring the passages, and answering unanswerable questions.',
    },
    {
      prompt: 'How do you tell a retrieval problem from a generation problem?',
      answer: 'Print the retrieved passages for the failing question. If the needed passage is absent, it is retrieval (chunking, search); if present but the answer is wrong, it is the prompt or model.',
    },
  ],
  exercises: [
    {
      title: 'Build and probe a RAG pipeline over your own documents',
      prompt:
        '(1) Take 10 to 30 pages of documents you know well (a handbook, product docs, a course). Chunk them with two strategies (fixed 500 characters with overlap, and structure-aware by headings with the heading path prepended). (2) Embed them with a local model and build `SimpleRAG`. (3) Write 25 questions with the chunk id that contains each answer, including 5 identifier-style questions (error codes, names), 5 questions that need an exception or qualifier, and 5 unanswerable questions. (4) Measure recall@4 (is the right chunk in the top four?) for both chunkings, and for the identifier questions separately. (5) For the unanswerable questions, tune `min_score` and report how many are correctly refused and how many answerable questions are wrongly refused. (6) Write down which failure modes from the lesson you observed.',
      hints: [
        'Recall@k = fraction of questions whose gold chunk id appears in the top k results.',
        'Identifier questions will often fail with embeddings alone: note the rate for the next lesson.',
        'Plot score distributions for answerable and unanswerable questions to pick a threshold.',
        'Use a FakeLLM or print the prompt if you do not have a model for the generation step.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'eval_retrieval.py',
          code: `def recall_at_k(rag, labelled, k=4):
    """labelled: list of (question, gold_chunk_id or None for unanswerable)."""
    hit = total = 0
    for question, gold in labelled:
        if gold is None:
            continue
        ids = [c.id for _, c in rag.retrieve(question)[:k]]
        hit += gold in ids; total += 1
    return hit / total

def threshold_report(rag, labelled, thresholds):
    for t in thresholds:
        refused_ok = refused_wrong = 0
        for question, gold in labelled:
            top = rag.retrieve(question)[0][0]
            refused = top < t
            if gold is None and refused: refused_ok += 1
            if gold is not None and refused: refused_wrong += 1
        print(f"min_score {t:.2f}: unanswerable refused {refused_ok}, answerable wrongly refused {refused_wrong}")

# compare chunkings by building one SimpleRAG per chunk set and calling recall_at_k on the SAME labelled questions
# expected pattern: structure-aware chunks with heading paths beat fixed-size on qualifier questions;
# identifier questions are weak for both (embeddings are poor at exact strings), motivating hybrid search.`,
        },
      ],
      explanation:
        'A labelled question set with gold chunk ids makes retrieval measurable. Splitting the questions by type exposes the pattern: heading context helps qualifier questions, identifier questions fail for embeddings, and a threshold trades refusals of unanswerable questions against wrongly refusing answerable ones.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A working RAG pipeline over your own documents, a 25-question labelled set, recall@4 for two chunkings, a tuned refusal threshold, and a written failure analysis.',
    minutes: 150,
    steps: [
      'Collect the documents, convert them to Markdown or text, and implement two chunkers. Record the number of chunks and the average chunk length for each.',
      'Embed the chunks with a local sentence-embedding model, build the brute-force index, and implement `retrieve` and `answer` with the "not found" path.',
      'Write the 25 labelled questions (with gold chunk ids) and run the recall@4 evaluation for both chunkings. Tabulate by question type.',
      'Tune the similarity threshold and report the refusal trade-off. Inspect 10 failures by printing the retrieved passages, and classify each into one of the failure modes.',
      'Add permission metadata to the chunks (two fake user groups) and a retrieval-time filter, and write a test that proves a restricted chunk never reaches the prompt for the wrong user.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The RAG assistant confidently answers a question that is not covered by the documents, citing nothing. What is the likely cause?',
      [
        'The prompt does not require grounding and there is no relevance threshold',
        'The chunks are too short, so the embeddings are all identical to each other',
        'The embedding dimension is too large, so the search returns random results',
        'The index is too small, so the model has to retrieve from the web instead',
      ],
      0,
      'Without an instruction to answer only from the passages (and to say when it cannot) and a similarity cutoff, the model falls back on its own knowledge and sounds grounded.',
      `answer = llm.complete([{"role": "user", "content": question + "\\n\\n" + "\\n".join(top_chunks)}])`,
    ),
    q(
      undefined,
      'A query for "error E-4417" retrieves unrelated passages with embeddings. Why?',
      [
        'Embeddings capture semantic similarity and are weak at exact identifiers',
        'The query is too short for the cosine similarity to be calculated at all',
        'Embedding models cannot be used with text that includes numbers or letters',
        'The index must have been built with a different dimension from the query',
      ],
      0,
      'Dense embeddings blur exact strings. Keyword (BM25) search or hybrid retrieval handles identifiers, as the next lesson shows.',
    ),
    q(
      'Which is better',
      'A policy document says "Refunds are allowed. Exception: digital goods are not refundable." Which chunking best avoids losing the exception?',
      [
        'Structure-aware chunks that keep the exception with its section heading',
        'Fixed 100-character chunks that split the sentence at arbitrary points',
        'One chunk per word so that every term has its own embedding vector',
        'Random chunk boundaries so that different chunks cover different parts',
      ],
      0,
      'Chunks should be coherent units that can be understood on their own. Heading paths and section boundaries keep qualifiers attached to what they qualify.',
    ),
    q(
      'Predict the output',
      'An index has 4 chunks and the query\'s cosine similarities are [0.71, 0.31, 0.28, 0.25]. With `min_score=0.5` and `k=4`, what does `answer` do?',
      [
        'Generates an answer from all four passages, since the best score passes the threshold',
        'Refuses to answer, because only one of the four scores passes the threshold',
        'Generates an answer from only the first passage, since the others are below 0.5',
        'Raises an error, because the scores do not add up to one as probabilities do',
      ],
      0,
      'The threshold is applied to the best score (0.71 ≥ 0.5), so generation proceeds with the top k passages. Per-passage filtering would be a separate design choice.',
      `hits = rag.retrieve(question)        # scores [0.71, 0.31, 0.28, 0.25]\nif hits[0][0] < min_score: refuse()`,
    ),
    q(
      undefined,
      'A retrieval system returns documents that the current user is not authorised to see, and the answer reveals their content. Where should the fix be applied?',
      [
        'At retrieval time, by filtering on permission metadata before anything enters the prompt',
        'After generation, by scanning the answer for words that look like secrets',
        'In the embedding model, by teaching it to forget the restricted documents',
        'In the chunk size, by making restricted chunks too small to be retrieved',
      ],
      0,
      'Anything placed in the prompt can leak through the answer. Access control must be enforced when selecting chunks, not afterwards.',
    ),
    q(
      undefined,
      'A RAG answer is wrong. What is the first diagnostic step?',
      [
        'Print the retrieved passages and check whether the needed one is present',
        'Increase the model temperature to see whether the answer changes',
        'Switch to a larger chat model before looking at any other detail',
        'Re-embed the whole corpus with a different model without checking',
      ],
      0,
      'If the right passage is absent, the problem is retrieval; if present, it is the prompt or the model. Everything else follows from that split.',
    ),
  ],
};
