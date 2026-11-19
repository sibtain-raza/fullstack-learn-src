import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const dataPipelines: LessonSource = {
  id: 'aip-data-pipelines',
  title: 'Data pipelines for AI: ingestion, cleaning, deduplication, labelling and synthetic data',
  level: 'Intermediate',
  summary:
    'The unglamorous work that decides RAG and fine-tuning quality: stages of a data pipeline, normalisation, exact and near-duplicate removal with shingles and Jaccard similarity, why duplicates cause leakage and crowded context, splitting by group, scrubbing personal data and why regexes are only a first pass, labelling with guidelines and Cohen\'s kappa, synthetic data and its limits, and versioning datasets so results can be reproduced.',
  objectives: [
    'Lay out the stages of a data pipeline for a RAG corpus or a fine-tuning set and say what each prevents',
    'Remove exact and near duplicates and find test items leaked from the training set',
    'Scrub obvious personal data and explain why that alone is not enough',
    'Measure labeller agreement with Cohen\'s kappa, use synthetic data safely and version datasets',
  ],
  sections: [
    {
      heading: 'Why the data work decides the result',
      paragraphs: [
        'Earlier lessons treated the corpus and the training set as givens. In practice the quality of a RAG assistant or a fine-tuned model is mostly the quality of the data behind it, and data problems look like model problems: a retrieval that returns the same paragraph three times, a fine-tuned model that parrots boilerplate, an evaluation score that is suspiciously high. The fix is a **pipeline**, a sequence of small, testable steps that turns raw material into a dataset you trust: collect, parse, normalise, deduplicate, filter, remove personal data, label where needed, split, and version. Each stage prevents a specific failure, and writing them as functions with tests, as in the sample, makes the pipeline repeatable instead of a one-off notebook.',
        '**Normalise first.** Documents arrive with inconsistent whitespace, odd Unicode (full-width letters, non-breaking spaces) and encoding mistakes. Apply one canonical form (the sample uses Unicode NFKC and collapses whitespace) so that later steps compare like with like. A duplicate check that cannot see that two strings differ only by a non-breaking space will miss the duplicate. Then **filter** what should not be there at all: empty or very short items, wrong-language text, boilerplate such as cookie banners and navigation, and content you are not allowed to use. Keep a count at every stage (items in, items out, and why each was dropped), because a pipeline that silently loses half the data is a bug you will not find otherwise.',
        '**Deduplicate** at two levels. **Exact duplicates** are found by hashing the normalised text. **Near duplicates** (the same page with a changed date, a quoted email thread, a template with different names) are found by comparing **shingles**, overlapping runs of a few words, using **Jaccard similarity**: the size of the intersection of two shingle sets divided by the size of their union. The sample\'s `near_duplicates` is quadratic, fine for thousands of items, and large corpora use MinHash with locality-sensitive hashing to do the same job approximately in near-linear time. Duplicates matter for different reasons in each setting. In RAG they fill the retrieved context with the same passage and crowd out other evidence. In fine-tuning they bias the model toward the repeated text and encourage memorisation. In evaluation they cause **leakage**, covered next.',
      ],
      code: [
        {
          lang: 'python',
          file: 'datapipe.py',
          code: `import hashlib
import re
import unicodedata

EMAIL = re.compile(r"[\\w.+-]+@[\\w-]+\\.[\\w.-]+")
PHONE = re.compile(r"(?<!\\d)(?:\\+?\\d{1,3}[ -]?)?\\d{10}(?!\\d)")        # 10-digit numbers, optional country code; tune for your data


def normalise(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)             # one canonical form for look-alike characters
    return re.sub(r"\\s+", " ", text).strip()


def scrub_pii(text: str) -> str:
    """A first line of defence only: regexes miss names, addresses and anything unusual. Review samples by hand."""
    return PHONE.sub("[PHONE]", EMAIL.sub("[EMAIL]", text))


def exact_dedup(texts: list[str]) -> list[str]:
    seen, kept = set(), []
    for text in texts:
        key = hashlib.sha256(normalise(text).lower().encode()).hexdigest()
        if key not in seen:
            seen.add(key)
            kept.append(text)
    return kept


def shingles(text: str, size: int = 3) -> set[str]:
    words = normalise(text).lower().split()
    return {" ".join(words[i:i + size]) for i in range(max(1, len(words) - size + 1))}


def jaccard(a: set[str], b: set[str]) -> float:
    return len(a & b) / len(a | b) if a | b else 1.0


def near_duplicates(texts: list[str], threshold: float = 0.7) -> list[tuple[int, int, float]]:
    """Pairs that share most of their word triples. Quadratic: fine for thousands; use MinHash and LSH for millions."""
    sets = [shingles(t) for t in texts]
    pairs = []
    for i in range(len(texts)):
        for j in range(i + 1, len(texts)):
            score = jaccard(sets[i], sets[j])
            if score >= threshold:
                pairs.append((i, j, round(score, 2)))
    return pairs


def cohens_kappa(a: list[str], b: list[str]) -> float:
    """Agreement between two labellers, corrected for the agreement you would get by chance. 1 is perfect, 0 is chance."""
    assert len(a) == len(b) and a
    n = len(a)
    observed = sum(x == y for x, y in zip(a, b)) / n
    labels = set(a) | set(b)
    chance = sum((a.count(l) / n) * (b.count(l) / n) for l in labels)
    return 1.0 if chance == 1 else (observed - chance) / (1 - chance)`,
        },
        {
          lang: 'python',
          file: 'test_datapipe.py',
          code: `from datapipe import cohens_kappa, exact_dedup, near_duplicates, normalise, scrub_pii


def test_scrub_removes_emails_and_ten_digit_phone_numbers():
    text = "Mail asha.k+refund@example.co.in or call 9876543210 / +91 9123456780 today."
    out = scrub_pii(text)
    assert "@" not in out and "9876543210" not in out and "9123456780" not in out
    assert "[EMAIL]" in out and out.count("[PHONE]") == 2


def test_exact_dedup_ignores_case_and_spacing():
    kept = exact_dedup(["Refunds take 7 days.", "refunds   take 7 days.", "Shipping is free."])
    assert kept == ["Refunds take 7 days.", "Shipping is free."]


def test_near_duplicates_finds_a_lightly_edited_copy_but_not_a_different_text():
    a = "Refunds are issued to the original payment method within seven working days of approval"
    b = "Refunds are issued to the original payment method within seven working days after approval"
    c = "Our warehouse ships orders every weekday before noon from the northern distribution centre"
    pairs = near_duplicates([a, b, c], threshold=0.5)
    assert [(i, j) for i, j, _ in pairs] == [(0, 1)]


def test_kappa_separates_real_agreement_from_chance():
    same = ["yes", "no", "yes", "no", "yes", "no"]
    assert cohens_kappa(same, same) == 1.0
    always_yes_a = ["yes"] * 9 + ["no"]
    always_yes_b = ["yes"] * 10
    assert 90 == round(sum(x == y for x, y in zip(always_yes_a, always_yes_b)) / 10 * 100)    # 90% raw agreement...
    assert cohens_kappa(always_yes_a, always_yes_b) < 0.1                                      # ...but almost no real agreement


def test_normalise_collapses_spaces_and_lookalike_characters():
    assert normalise("  Ｒefund  policy \\n") == "Refund policy"`,
        },
      ],
    },
    {
      heading: 'Leakage, personal data and labelling',
      paragraphs: [
        '**Leakage** is the quiet cause of too-good-to-be-true results. If a test item is also in the training set, or is a lightly edited copy of one, the model can score well by recall and the number says nothing about new inputs. The remedy is to deduplicate **across** the split as well as within it, and to split by **group** (by document, customer, conversation or time period) rather than by random row, so that related items stay on one side. The exercise finds test items that are near copies of training items. A time-based split is the honest choice for anything that will face the future, because random splits let the model peek at tomorrow.',
        '**Personal data.** Corpora from support tickets, emails, call transcripts and documents contain names, phone numbers, email addresses, account numbers and more. Scrub before indexing or training. Regular expressions, as in `scrub_pii`, catch the regular patterns (emails, ten-digit phone numbers) and miss names, addresses, free-text identifiers and anything unusual, so treat them as a **first pass** only: add a named-entity or dedicated PII tool where the risk warrants it, read a random sample of the output by hand, and restrict who can access the raw data. Know the rules that apply to you. Data-protection laws (the GDPR in Europe, India\'s Digital Personal Data Protection Act, 2023, and others) govern consent, purpose, retention and deletion, including the right to remove a person\'s data, which affects what you can keep in a training set or an index. This lesson is engineering guidance, not legal advice, so involve the people responsible for compliance in your organisation.',
        '**Labelling** produces the ground truth for evals and for supervised training, and labels are noisy unless you manage them. Write **guidelines** with examples and edge cases, run a **pilot** on a small batch, have two people label an overlapping sample, and measure agreement. Raw percentage agreement is misleading when one label dominates, so use **Cohen\'s kappa**, which corrects for the agreement you would expect by chance: 1 is perfect, 0 is no better than chance. The test shows 90% raw agreement that is worth almost nothing, because one labeller said yes to everything and the other nearly did. Resolve disagreements by discussion and update the guidelines, then label the rest. A model can pre-label to save time, as long as humans audit a sample and you measure how often they overturn it.',
      ],
      callout: {
        tone: 'warn',
        title: 'Regexes are not anonymisation',
        body: 'A scrubbed corpus can still identify people through names, addresses or rare details. Hand-check samples, limit access to raw data, and ask whoever owns compliance before using personal data for training.',
      },
    },
    {
      heading: 'Synthetic data and versioning',
      paragraphs: [
        '**Synthetic data** is text generated by a model to fill a gap: paraphrases of real questions, edge cases you rarely see, or examples for a rare category. It is cheap and useful for **evaluation seeds** and for **augmenting** a small training set, and it has known limits. Generated text tends to be more uniform than real text, so diversity can be thin and the model may learn the generator\'s habits. Training repeatedly on a model\'s own output can narrow what it produces. Errors in the generator become errors in the data, so verify with checks that do not depend on the same model where you can (run the code, validate the schema, check against the source document). Keep a **real, held-out** test set that contains no synthetic items, deduplicate the synthetic data against everything else, and record which items are synthetic and how they were made.',
        'Finally, **version your datasets** like code. Record a manifest: where each source came from, when, the pipeline version, the counts after each stage, and a hash of the final files. Store the splits and the labelling guidelines with them. Without this you cannot reproduce an experiment, explain why a score changed, or honour a deletion request, because you will not know which items came from where. This is the data half of the reproducibility practices in the MLOps lesson, and it is the habit that separates a project that can be maintained from one that cannot.',
      ],
      walkthrough: {
        title: 'Cleaning a support-ticket corpus for RAG and fine-tuning',
        steps: [
          '**Collect and parse.** 10,000 tickets are exported as text. The pipeline records the source system, the export date and the item count.',
          '**Normalise.** Whitespace and look-alike Unicode characters are canonicalised. Nothing is dropped yet, but later steps now compare cleanly.',
          '**Exact dedup.** Hashing the normalised text removes tickets that differ only in spacing or capitalisation, for example forwarded copies. The count falls and the reason is logged.',
          '**Near-duplicate removal.** Shingle similarity finds ticket templates and quoted threads that share most of their text. One representative of each cluster is kept, so retrieval will not return the same advice three times.',
          '**Scrub and review.** Emails and phone numbers are replaced with placeholders. A reviewer reads 100 random scrubbed tickets and finds names that the patterns missed, so a named-entity pass is added before anything is indexed.',
          '**Split without leakage.** Tickets are split by customer and by month, and the test set is checked for near copies of training items. Ten test items turn out to be copies and are removed. The manifest records counts for every stage and the hash of the final files.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The MinHash and locality-sensitive hashing chapters of *Mining of Massive Datasets* (Leskovec, Rajaraman and Ullman, free online) explain near-duplicate detection at scale. Studies of deduplicating language-model training data report that removing duplicates reduces memorisation and can improve results, which is a good reason to take this stage seriously. For labelling, read about inter-annotator agreement measures beyond kappa if you have more than two labellers. For personal data, read the text of the law that applies to you and consult your compliance owner, since this lesson cannot tell you what you are allowed to do.',
      ],
    },
  ],
  takeaways: [
    'A pipeline of small tested stages (collect, parse, normalise, deduplicate, filter, scrub, label, split, version) beats a one-off notebook, and every stage should log counts.',
    'Normalise before comparing: canonical Unicode and whitespace make duplicate detection work.',
    'Remove exact duplicates by hash and near duplicates by shingle overlap (Jaccard), and use MinHash with LSH at large scale.',
    'Deduplicate across the train and test split and split by group or time, or leakage will inflate every score.',
    'Regexes only catch regular personal data; hand-check samples, restrict access and involve compliance, because anonymisation is hard.',
    'Measure labeller agreement with Cohen\'s kappa, keep a real held-out test set free of synthetic items, and version datasets with a manifest.',
  ],
  recall: [
    {
      prompt: 'Why normalise text before deduplicating?',
      answer: 'Look-alike characters and spacing differences hide duplicates from a hash or comparison, so one canonical form is needed first.',
    },
    {
      prompt: 'What does Jaccard similarity measure?',
      answer: 'The overlap of two sets of shingles: the size of their intersection divided by the size of their union.',
    },
    {
      prompt: 'Why can raw percentage agreement mislead when labelling?',
      answer: 'If one label dominates, two labellers agree often by chance. Cohen\'s kappa corrects for that.',
    },
    {
      prompt: 'What is data leakage in an evaluation?',
      answer: 'Test items that are also in, or lightly edited copies of, the training data, so the score reflects recall rather than generalisation.',
    },
    {
      prompt: 'What should always stay real in a synthetic-data project?',
      answer: 'A held-out test set with no synthetic items, so you measure performance on genuine inputs.',
    },
  ],
  exercises: [
    {
      title: 'Find test items leaked from the training set',
      prompt:
        'Write `leaked_into_test(train, test, threshold)` that returns the indices of test items whose shingle set has Jaccard similarity at or above the threshold with any training item. Test it with a lightly edited copy of a training sentence (one word changed) and an unrelated sentence, using the shingle and Jaccard helpers from the lesson.',
      hints: [
          'Compute the shingle set of each training item once, before looping over the test items.',
          'For each test item, compare its shingles with every training set and stop at the first match above the threshold.',
          'Use a threshold around 0.5 for short sentences, since changing one word removes several overlapping shingles.',
        ],
      solution: [
          {
            lang: 'python',
            file: 'ex_leak.py',
            code: `from datapipe import jaccard, shingles


def leaked_into_test(train: list[str], test: list[str], threshold: float = 0.7) -> list[int]:
    """Indices of test items that are (near-)copies of something in the training set: they inflate every score."""
    train_sets = [shingles(t) for t in train]
    leaked = []
    for index, text in enumerate(test):
        s = shingles(text)
        if any(jaccard(s, other) >= threshold for other in train_sets):
            leaked.append(index)
    return leaked`,
          },
          {
            lang: 'python',
            file: 'test_ex_leak.py',
            code: `from ex_leak import leaked_into_test


def test_finds_test_items_copied_from_train_even_when_lightly_edited():
    train = ["Refunds are issued to the original payment method within seven working days of approval"]
    test = [
        "Refunds are issued to the original payment method within seven working days after approval",
        "Orders above two thousand rupees ship free to every metro city in the country",
    ]
    assert leaked_into_test(train, test, threshold=0.5) == [0]`,
          },
        ],
      explanation:
        'Shingle overlap catches near copies that an exact hash would miss. Running this check before every evaluation is a cheap way to protect your numbers from leakage.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A tested data pipeline over a real corpus with per-stage counts, exact and near-duplicate removal, a leakage check between the train and test splits, a PII scrub with a hand-reviewed sample, a labelled sample with Cohen\'s kappa, and a dataset manifest with hashes.',
    minutes: 120,
    steps: [
      'Take a corpus you have (support tickets, documentation, emails) and write the pipeline as small functions with tests.',
      'Log counts and drop reasons at every stage, and remove exact and near duplicates.',
      'Split by group or time, and run the leakage check between train and test, removing any copies it finds.',
      'Scrub personal data, then read 100 random scrubbed items and note what the patterns missed.',
      'Have two people label 100 items against written guidelines, compute kappa, refine the guidelines, and write the dataset manifest with a hash of the final files.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Two support tickets differ only by a non-breaking space, yet an exact-duplicate hash treats them as different. What was skipped?',
      [
        'Normalising text to one canonical form first',
        'Splitting the tickets by customer identifier',
        'Scrubbing the phone numbers from every ticket',
        'Labelling the tickets with two annotators',
      ],
      0,
      'Hashing compares bytes, so invisible differences defeat it. Normalising Unicode and whitespace first makes equal text hash equal.',
    ),
    q(
      'Spot the bug',
      'A model scores 98% on its test set but fails on new tickets. What should you check first?',
      [
        'Whether test items are copies of training items',
        'Whether the learning rate was set too high',
        'Whether the tickets were all written in English or in Hindi only',
        'Whether the labels use upper or lower case',
      ],
      0,
      'Near copies across the split let the model score by recall. A leakage check shows how much of the score is real.',
      `train, test = random_split(tickets, 0.8)   # same customer, same template can land on both sides`,
    ),
    q(
      'Predict the output',
      'Labeller A says yes to 9 of 10 items and no to one, and labeller B says yes to all 10. Raw agreement is 90%. What is kappa?',
      [
        'Close to zero, since the agreement is mostly chance',
        'Close to 0.9, since the raw agreement is so high in this case',
        'Exactly 1.0, since B never disagreed with A',
        'Negative, since one of the labels differs',
      ],
      0,
      'When one label dominates, chance agreement is already high, so kappa discounts it and comes out near zero.',
      `cohens_kappa(['yes'] * 9 + ['no'], ['yes'] * 10)`,
    ),
    q(
      'Which is better',
      'How should you split support tickets for a model that will face future customers?',
      [
        'By time period, keeping later tickets for testing',
        'By random rows so every set looks alike',
        'By ticket length so that the sets end up with an equal size',
        'By alphabet so that the names are mixed up',
      ],
      0,
      'A time split mimics real use and stops the model from learning from the future. Random splits leak related items across the sets.',
    ),
    q(
      undefined,
      'Why are regex-based PII scrubbers only a first pass?',
      [
        'They miss names, addresses and unusual identifiers',
        'They are too slow to run on a large corpus',
        'They cannot match any email addresses at all, in any format',
        'They change the meaning of every sentence',
      ],
      0,
      'Patterns catch regular formats but not free-text identifiers, so samples need hand review and stronger tools where risk is high.',
    ),
    q(
      'Which is better',
      'You add synthetic questions to a small training set. What must stay genuine?',
      [
        'The held-out test set used to measure the result',
        'The first fifty examples of the training file',
        'Every single example inside the validation set and the test set',
        'The names of the files in the dataset folder',
      ],
      0,
      'If the test set contains generated items, you measure the generator\'s habits instead of real performance. Keep a real held-out set.',
    ),
  ],
};
