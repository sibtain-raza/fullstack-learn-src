import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const dataForLlms: LessonSource = {
  id: 'aip-data-for-llms',
  title: 'Data for LLMs: curation, synthetic data, annotation quality and contamination',
  level: 'Advanced',
  summary:
    'Most real LLM improvement is data work. How to decide what data you need, curate and clean it, remove near-duplicates with MinHash, generate synthetic data safely (seed, generate, filter, verify), run annotation with guidelines and inter-annotator agreement (Cohen\'s kappa and why raw agreement misleads), keep evaluation data out of training, and document datasets so they can be audited. Includes runnable deduplication, agreement, contamination and synthetic-pipeline code.',
  objectives: [
    'Define the data needs of a task (coverage, quality, quantity) and curate sources with provenance and licences',
    'Remove near-duplicates and check contamination between training and evaluation data',
    'Build a synthetic data pipeline with seed examples, diversity controls, filters and verification, and know its failure modes',
    'Run annotation with written guidelines and measure agreement with Cohen\'s kappa instead of raw agreement',
  ],
  sections: [
    {
      heading: 'Data is the lever: what to collect and how to clean it',
      paragraphs: [
        'When an LLM application underperforms, teams reach for a bigger model or a new prompt, and often the real fix is in the data: the documents that retrieval searches, the examples that a fine-tune learns from, the cases that an evaluation measures. The adaptation track showed that supervised fine-tuning is mostly about **quality over quantity** (a thousand clean, consistent examples often beat ten thousand noisy ones, a finding that several published fine-tuning studies report and that your own ablation will confirm or refute), and the evaluation track showed that a golden set is only as good as its labels. This lesson treats data as an engineered asset: planned, sourced, cleaned, versioned, checked for leakage and documented. A source note: the research for this path did not fetch dataset-curation sources, so the techniques below are standard practice recalled from the literature and from the earlier lessons, and the tool names are pointers to verify.',
        '**Plan from the task.** Write down what the model must do, and from that the **coverage** the data needs: the categories, intents, languages and registers, edge cases, and failure modes found in error analysis, each with a target number of examples. Coverage matters more than raw count: 5,000 examples of the easy case teach nothing about the hard case. Then decide **quality criteria** (correct, complete, in the target style, free of personal data and unsafe content) and write them down as a rubric, because they become both your filtering rules and your annotation guidelines. **Sources** include your own logs and documents (with the privacy controls of the responsible-AI lesson), public datasets (check each licence and terms: some forbid commercial use, and some contain personal or scraped content), purchased or vendor-annotated data, expert-written examples, and synthetic data (next section). Record **provenance** for every item: where it came from, when, under which licence, and who labelled it. You will need that for audits, deletion requests and debugging.',
        '**Clean and normalise.** Typical steps: parse documents carefully (a broken PDF parser silently drops tables), normalise Unicode and whitespace, remove boilerplate (headers, footers, navigation text, cookie banners), filter by language where needed, drop empty or truncated items, fix encoding errors, and remove or mask personal data. Add simple **quality filters**: length bounds, ratio of alphabetic characters, repeated-line detection, perplexity or classifier-based filters in large pretraining pipelines. **Look at samples** at every stage: read 50 random items before and after each step, because pipelines fail silently (a regular expression that deletes every item containing an apostrophe). **Deduplicate**: exact duplicates are easy (hash the normalised text), and **near-duplicates** (the same answer with a different greeting, a template with changed numbers) are more common and more harmful, because they inflate the apparent size of the data, bias the model towards repeated phrasing, and cause **leakage** when copies fall on both sides of a train and test split. **MinHash** estimates the Jaccard similarity of word-shingle sets with small signatures, and locality-sensitive hashing (LSH) finds candidate pairs without comparing everything with everything; libraries such as `datasketch` implement this at scale (named from memory).',
      ],
      code: [
        {
          lang: 'python',
          file: 'data_quality.py',
          code: `import hashlib
import random
import re
from collections import Counter


def shingles(text: str, n: int = 5) -> set[str]:
    words = re.findall(r"\\w+", text.lower())
    return {" ".join(words[i:i + n]) for i in range(max(1, len(words) - n + 1))}


def jaccard(a: set, b: set) -> float:
    return len(a & b) / len(a | b) if a | b else 0.0


def minhash(sh: set[str], k: int = 64) -> list[int]:
    """k hash functions simulated by salting; the signature's agreement rate estimates Jaccard similarity."""
    return [min(int(hashlib.md5(f"{i}|{s}".encode()).hexdigest()[:8], 16) for s in sh) for i in range(k)]


def est_sim(a: list[int], b: list[int]) -> float:
    return sum(x == y for x, y in zip(a, b)) / len(a)


def dedup(docs: list[str], threshold: float = 0.7) -> list[str]:
    """Keep the first of each near-duplicate group. O(n^2) here for clarity; real pipelines bucket signatures (LSH) to avoid that."""
    kept, sigs = [], []
    for d in docs:
        sig = minhash(shingles(d))
        if all(est_sim(sig, s) < threshold for s in sigs):
            kept.append(d); sigs.append(sig)
    return kept


def cohens_kappa(a: list[str], b: list[str]) -> float:
    n = len(a)
    po = sum(x == y for x, y in zip(a, b)) / n                              # observed agreement
    ca, cb = Counter(a), Counter(b)
    pe = sum(ca[k] * cb.get(k, 0) for k in ca) / (n * n)                    # agreement expected by chance
    return (po - pe) / (1 - pe) if pe < 1 else 1.0


def contaminated(train: list[str], test: list[str], n: int = 8) -> list[str]:
    """Test items that share any n-gram with training text: a cheap, imperfect contamination check."""
    train_grams = set().union(*(shingles(t, n) for t in train))
    return [t for t in test if shingles(t, n) & train_grams]


docs = ["How do I reset my password on the mobile app today?",
        "How do I reset my password on the mobile app today please?",
        "What is the refund window for sale items?",
        "Where can I download my invoice for last month?"]
print(len(docs), "->", len(dedup(docs)), "after near-duplicate removal")

a = ["good"] * 45 + ["bad"] * 5 + ["good"] * 20 + ["bad"] * 30   # annotator A (100 items)
b = ["good"] * 45 + ["bad"] * 5 + ["bad"] * 20 + ["good"] * 0 + ["bad"] * 30
b = b[:100]
print("raw agreement", sum(x == y for x, y in zip(a, b)) / 100, "kappa", round(cohens_kappa(a, b), 2))

# a classic trap: 95% 'good' labels. 95% raw agreement can be chance-level
a2 = ["good"] * 95 + ["bad"] * 5
b2 = ["good"] * 90 + ["bad"] * 5 + ["good"] * 5
print("imbalanced: agreement", sum(x == y for x, y in zip(a2, b2)) / 100, "kappa", round(cohens_kappa(a2, b2), 2))

train = ["the quick brown fox jumps over the lazy dog near the river bank"]
test = ["the quick brown fox jumps over the lazy dog near the river bank today", "an unrelated sentence about invoices and refunds in a store"]
print("contaminated test items:", len(contaminated(train, test)))`,
        },
      ],
    },
    {
      heading: 'Synthetic data, annotation and contamination',
      paragraphs: [
        '**Synthetic data** means training or evaluation examples generated by a model instead of collected from the world. It is attractive because it is cheap and fast, it can cover rare cases on demand, and it can avoid personal data. It has well-known failure modes: the examples are **less diverse** than real data (models repeat favourite phrasings and topics), they carry the **generator\'s errors and biases** (a hallucinated "fact" becomes a training label), training on a model\'s own outputs repeatedly can degrade quality over generations (the "model collapse" literature, recalled from memory, so check it), and they can **teach the wrong distribution** when they differ from what real users write (real queries are short, misspelled and code-mixed; synthetic ones are tidy and grammatical). The remedy is a **pipeline**, not a prompt: **seed** with real or expert-written examples; **generate** candidates with deliberately varied prompts (rotate seed examples, vary persona, topic, length and language, and ask for hard and edge cases); **filter** by rules (format, length, banned content), by **deduplication**, by **diversity** (cap the share of any template), and by **verification** (a stronger model or a programmatic check confirms the answer, and for tasks with executable ground truth, such as code and SQL, you run it); **review** a random sample by a human; then **mix** with real data and **evaluate on real held-out data only**, never on synthetic cases generated by the same process.',
        'Synthetic data works best where **verification is cheaper than generation**: code with tests, maths with a checker, SQL with an execution result, structured extraction against a schema, and rewriting with a rule-based guard. It works worst where correctness is subjective or knowledge-heavy and you have no verifier. Distillation (training a small model on a stronger model\'s outputs) is a form of synthetic data and is subject to **licence and terms-of-service** restrictions: some providers forbid using their outputs to train competing models, so read the terms before you do it. Record the generator, prompts and date for every synthetic item, and label them in the dataset so that you can measure their effect separately (an ablation of real only, synthetic only and mixed).',
        '**Annotation** produces the labels for training and evaluation, and its quality sets a ceiling on the model\'s measured performance. Good practice: write **guidelines** with definitions, positive and negative examples and decision rules for borderline cases, and revise them as disagreements reveal ambiguity; run a **pilot** where several annotators label the same 50 items and discuss disagreements; use **qualified annotators** for domain tasks (a lawyer for contract clauses); provide a clear way to mark "unsure" or "bad item"; mix **gold items** with known answers to monitor quality; and track **inter-annotator agreement**. Raw agreement misleads when classes are imbalanced, because two annotators who both label almost everything "good" agree by chance. **Cohen\'s kappa** corrects for chance: `kappa = (p_o − p_e) / (1 − p_e)`, where `p_o` is observed agreement and `p_e` the agreement expected from each annotator\'s label frequencies. Values near 1 mean strong agreement, near 0 mean chance-level, and a common (informal) reading treats 0.6 to 0.8 as substantial; for more than two annotators, Krippendorff\'s alpha or Fleiss\' kappa generalise it. Low agreement usually means the **guidelines are ambiguous**, not that annotators are careless, so fix the definitions. LLM-assisted labelling can cut cost, but validate the model labeller against human labels exactly as for an LLM judge.',
        '**Contamination and leakage.** Evaluation data must stay out of training, prompts and retrieval. Leaks happen through copies (the same question in the SFT data and the golden set), through templates (a test item that is a paraphrase of a training item), through few-shot examples copied into prompts, through synthetic generation seeded with test cases, and through public benchmarks present in pretraining corpora (the benchmark-literacy lesson). Defences: build the evaluation set first and **freeze** it; check n-gram overlap between each training item and the evaluation set and drop overlaps; split by **group** (customer, document, conversation) so related items stay on one side; keep a **private holdout** that nobody uses for iteration; and rerun the contamination check whenever new data is added. Finally, **document the dataset**: a datasheet with purpose, sources and licences, collection and cleaning steps, label guidelines and agreement scores, known biases and gaps, composition by slice, and the exact version used for each model (the MLOps lesson\'s run records).',
      ],
      code: [
        {
          lang: 'python',
          file: 'synthetic_pipeline.py',
          code: `import json

from data_quality import dedup, contaminated


def synthesize(llm, seed_examples: list[dict], n_batches: int, per_batch: int = 5) -> list[dict]:
    """Generate candidate training pairs from a few seed examples. Candidates are NOT training data until they pass the filters."""
    out = []
    for i in range(n_batches):
        shots = seed_examples[i % len(seed_examples): i % len(seed_examples) + 3]          # rotate the examples shown: diversity
        prompt = ("Write %d new support questions with the correct short answer, as JSON lines "
                  'with keys "q" and "a". Vary topic, tone and length. Examples:\\n' % per_batch
                  + "\\n".join(json.dumps(s) for s in shots))
        for line in llm(prompt).splitlines():
            try:
                item = json.loads(line)
                if isinstance(item.get("q"), str) and isinstance(item.get("a"), str):
                    out.append(item)
            except json.JSONDecodeError:
                pass                                                                         # malformed lines are dropped, counted in a real pipeline
    return out


def filter_candidates(cands: list[dict], held_out: list[str], banned: list[str], min_words: int = 3) -> tuple[list[dict], dict]:
    stats = {"in": len(cands)}
    cands = [c for c in cands if len(c["q"].split()) >= min_words and c["a"].strip()]          # basic quality
    stats["after_quality"] = len(cands)
    keep = dedup([c["q"] for c in cands], threshold=0.7)                                       # near-duplicate removal (MinHash from above)
    cands = [c for c in cands if c["q"] in set(keep)]
    stats["after_dedup"] = len(cands)
    bad = set(contaminated(held_out, [c["q"] for c in cands], n=4))                            # candidates that overlap an eval question must not train the model
    stats["held_out_hits"] = len(bad)
    cands = [c for c in cands if c["q"] not in bad]
    cands = [c for c in cands if not any(b in c["q"].lower() or b in c["a"].lower() for b in banned)]   # policy: no promises, no PII
    stats["final"] = len(cands)
    return cands, stats


fake_llm = lambda p: "\\n".join([
    '{"q": "How long does a refund take to reach my account?", "a": "5 to 7 working days."}',
    '{"q": "How long does a refund take to reach my account please?", "a": "5 to 7 working days."}',
    '{"q": "Can I change my delivery address after ordering?", "a": "Yes, before dispatch, from the Orders page."}',
    'not json at all',
    '{"q": "ok", "a": "x"}',
    '{"q": "I guarantee a full refund for any complaint, right?", "a": "I guarantee a full refund."}',
])
seeds = [{"q": "Where is my parcel now?", "a": "Open Orders and tap Track."}]
cands = synthesize(fake_llm, seeds, n_batches=1)
final, stats = filter_candidates(cands, held_out=["Can I change my delivery address after ordering today"], banned=["guarantee"])
print(stats)`,
        },
      ],
      walkthrough: {
        title: 'Building a training set for a support-reply fine-tune',
        steps: [
          '**Plan.** The team wants a small model to draft replies for 12 ticket categories in English and Hinglish. They write coverage targets (at least 80 examples per category and 25 percent Hinglish), a quality rubric (correct policy, no promises of refunds, polite, under 120 words) and a datasheet template. The evaluation set of 240 real tickets is built first and frozen.',
          '**Collect and clean.** 18,000 historical agent replies are exported. Personal data is redacted, boilerplate signatures are stripped and empty or very short replies dropped, leaving 14,200. Reading 50 random items after each step finds a bug: a regular expression had deleted every reply containing a rupee symbol.',
          '**Deduplicate and check leakage.** MinHash removes 3,100 near-duplicates (templated replies with different names). An n-gram check against the frozen evaluation set finds 37 training replies that quote evaluation tickets, which are removed. The evaluation questions are never used in any prompt.',
          '**Synthetic top-up.** Hinglish and rare categories are thin, so a stronger model generates 3,000 candidates from rotating seed examples with persona and length variation. Filters (format, length, banned promises, dedup, held-out overlap) keep 1,900, a verifier model with the policy document rejects 300 wrong answers, and a human reads 100 samples: 11 contain invented policy details, which leads to a stricter generation prompt and a rerun. The kept 1,500 are labelled synthetic in the dataset.',
          '**Annotation.** Preference labels for a later DPO step are collected from two agents on 200 pairs. Raw agreement is 82 percent but kappa is only 0.41, because 80 percent of pairs favour the same style. Reviewing disagreements shows the guideline did not say whether shorter or more thorough wins when both are correct. They add the rule and an example, relabel, and kappa reaches 0.68.',
          '**Ablate and document.** The fine-tune is run on real only (9,000 items), synthetic only (1,500) and mixed, evaluated on the real frozen set: mixed wins on Hinglish tickets and ties elsewhere, while synthetic only is worst. The datasheet records sources, licences, filters, agreement, slice composition and the dataset hash used in each run.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Freeze the evaluation set before you build the training set',
        body: 'Evaluation data created or looked at after training data tends to leak into it. Build and freeze the evaluation set first, then check every new training item against it.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'For large-scale pretraining data, the Hugging Face FineWeb and the datatrove tooling documentation, the `datasketch` MinHash library, and the Dolma and RefinedWeb papers describe filtering and deduplication at scale (all named from memory, not fetched, so verify). For synthetic data, read the Self-Instruct, Alpaca and Phi technical reports and the model-collapse literature critically, and check the terms of any model whose outputs you distil. Argilla and Label Studio are open-source annotation tools, and the "Datasheets for Datasets" paper (Gebru and colleagues) is the standard documentation template. The adaptation track\'s fine-tuning lessons show where these datasets are used.',
      ],
    },
  ],
  takeaways: [
    'Plan data from the task: coverage by category, language and edge case, a written quality rubric, licensed sources and provenance for every item.',
    'Clean carefully and read samples after every step; remove exact and near-duplicates (MinHash) to avoid inflated size and train-test leakage.',
    'Synthetic data is a pipeline of seed, varied generation, rule and dedup filters, verification and human sampling, mixed with real data and evaluated only on real held-out data.',
    'Synthetic data works best where verification is cheaper than generation; check licence terms before distilling from a provider\'s model.',
    'Annotate with guidelines, pilots and gold items, and measure agreement with Cohen\'s kappa, not raw agreement; low kappa usually means ambiguous guidelines.',
    'Freeze the evaluation set first, check n-gram overlap, split by group and document the dataset with a datasheet and version.',
  ],
  recall: [
    {
      prompt: 'Why are near-duplicates harmful in training data?',
      answer: 'They inflate the apparent size, bias the model toward repeated phrasing and leak across the train and test split, inflating evaluation scores.',
    },
    {
      prompt: 'What are the stages of a synthetic data pipeline?',
      answer: 'Seed with real examples, generate varied candidates, filter by rules, dedup and diversity, verify, sample for human review, mix with real data and evaluate on real held-out data.',
    },
    {
      prompt: 'Why is Cohen\'s kappa better than raw agreement?',
      answer: 'It corrects for agreement expected by chance, which matters when one label dominates; raw agreement can be high while annotators agree only by chance.',
    },
    {
      prompt: 'What does low inter-annotator agreement usually indicate?',
      answer: 'Ambiguous guidelines or borderline cases that the definitions do not cover, so fix the guidelines and relabel.',
    },
    {
      prompt: 'How do you keep evaluation data out of training?',
      answer: 'Freeze the evaluation set first, check n-gram overlap with every training item, split by group, keep a private holdout and re-run the check when data is added.',
    },
  ],
  exercises: [
    {
      title: 'Build, filter and audit a training set',
      prompt:
        '(1) Take 500 or more text items for one task (your logs, a public dataset with a suitable licence, or items you wrote) and freeze a 60-item evaluation set first. (2) Implement cleaning steps and read 30 random items after each. (3) Remove near-duplicates with the MinHash code and report how many were removed and two example pairs. (4) Check n-gram contamination against the evaluation set. (5) Generate 200 synthetic candidates with a model (or a fake model for testing), apply the filters and verification, and report counts at every stage. (6) Have two people label 60 items, compute raw agreement and Cohen\'s kappa, and revise the guidelines until kappa improves. (7) Write a datasheet.',
      hints: [
        'Print counts after every filter: a pipeline you cannot see is a pipeline you cannot trust.',
        'Test dedup on pairs that differ only in a greeting or a number.',
        'If both annotators label 90 percent of items the same way, expect kappa to be much lower than agreement.',
        'Keep synthetic items flagged in the data so that you can ablate them later.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_data.py',
          code: `from data_quality import dedup, cohens_kappa
from synthetic_pipeline import filter_candidates

def test_near_duplicates_are_removed_but_distinct_items_survive():
    docs = ["How do I reset my password on the mobile app today?",
            "How do I reset my password on the mobile app today please?",
            "Where can I download my invoice for last month?"]
    assert len(dedup(docs)) == 2

def test_kappa_exposes_chance_agreement():
    a = ["good"] * 95 + ["bad"] * 5
    b = ["good"] * 90 + ["bad"] * 5 + ["good"] * 5
    raw = sum(x == y for x, y in zip(a, b)) / 100
    assert raw == 0.90 and cohens_kappa(a, b) < 0.1

def test_candidates_overlapping_the_eval_set_are_dropped():
    cands = [{"q": "Can I change my delivery address after ordering today", "a": "Yes."}]
    final, stats = filter_candidates(cands, held_out=["Can I change my delivery address after ordering today"], banned=[])
    assert final == [] and stats["held_out_hits"] == 1`,
        },
      ],
      explanation:
        'The tests pin the three properties that matter: near-duplicates go, chance agreement is exposed by kappa, and candidates that overlap the frozen evaluation set never reach training. The last one caught a real bug in the first draft of the pipeline code, where contamination was counted but not removed.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A versioned training dataset with a frozen evaluation set, cleaning and MinHash deduplication, a contamination check, a filtered synthetic top-up with verification, measured annotation agreement with kappa, and a datasheet.',
    minutes: 180,
    steps: [
      'Define coverage targets and a quality rubric, then freeze the evaluation set before touching training data.',
      'Build the cleaning pipeline with counts and sample reads at every stage, and deduplicate with MinHash.',
      'Run the contamination check against the evaluation set and remove overlaps.',
      'Generate and filter synthetic candidates with verification, review a sample by hand and flag synthetic items.',
      'Label a shared subset with two annotators, compute kappa, improve the guidelines, and write the datasheet with dataset hash and slice composition.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Two annotators label 100 items. One says "good" 95 times and the other says "good" 95 times, agreeing on 90 items in total, with their disagreements spread as in the code. What do raw agreement and kappa show?',
      [
        'Agreement 0.90 but kappa near zero',
        'Agreement 0.90 and kappa near 0.90',
        'Agreement 0.10 and kappa near 0.10',
        'Agreement 0.50 and kappa near 0.50',
      ],
      0,
      'Most of the agreement is expected by chance because both mostly say "good", so kappa is close to zero.',
      `a = ["good"]*95 + ["bad"]*5\nb = ["good"]*90 + ["bad"]*5 + ["good"]*5\nprint(round(cohens_kappa(a, b), 2))`,
    ),
    q(
      undefined,
      'Why does near-duplicate removal matter for evaluation as well as training?',
      [
        'Copies on both sides of the split let the model memorise test items',
        'Duplicates make the model train too fast to reach a minimum loss',
        'Duplicated text always breaks the tokenizer used to build the vocabulary',
        'Duplicates reduce the licence cost that the provider charges per token',
      ],
      0,
      'If near-copies fall into both train and test, the score reflects memorisation, not generalisation.',
    ),
    q(
      'Spot the bug',
      'A synthetic data pipeline counts how many held-out evaluation questions overlap with candidates but still trains on all candidates. What is wrong?',
      [
        'Overlapping candidates must be removed, not just counted',
        'The pipeline should use fewer evaluation questions to count overlaps',
        'The overlap check should run after the model has finished training',
        'Overlap counts are only meaningful for the code and maths tasks',
      ],
      0,
      'Detecting leakage and then training on the leaked items achieves nothing. The filter must drop them.',
      `bad = set(contaminated(held_out, candidate_questions))\nstats["hits"] = len(bad)\ncands = all_candidates   # not filtered`,
    ),
    q(
      'Which is better',
      'You want to generate training data for SQL questions. Why is this a good fit for synthetic data?',
      [
        'Each generated query can be executed and checked automatically',
        'SQL is short, so the generator rarely makes any mistakes in the examples',
        'Databases contain no personal data, so no review of the samples is needed',
        'Models cannot copy phrases from their training data when writing SQL',
      ],
      0,
      'Verification is cheaper than generation when you can run the result and compare it with a reference.',
    ),
    q(
      undefined,
      'Low kappa between two skilled annotators most often points to what?',
      [
        'Ambiguous guidelines that do not cover borderline cases',
        'Annotators who are careless and should be replaced at once',
        'A dataset that is too large to be labelled consistently',
        'A tokenizer that splits the same text in two different ways',
      ],
      0,
      'Disagreement among competent people usually means the definitions leave room for interpretation, so refine the guidelines.',
    ),
    q(
      undefined,
      'When should the evaluation set be created and frozen?',
      [
        'Before training data is built, then checked against every new item',
        'After the model is trained, using items that the model answered correctly',
        'At the same time as training, by sampling from the training data',
        'Only once the model is in production and real users have complained',
      ],
      0,
      'An evaluation set built first and frozen can be used to detect leaks. One built afterwards tends to overlap with training data.',
    ),
  ],
};
