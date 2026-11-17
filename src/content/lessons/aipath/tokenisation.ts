import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const tokenisation: LessonSource = {
  id: 'aip-tokenisation',
  title: 'Tokenisation: byte-pair encoding and why models behave oddly',
  level: 'Intermediate',
  summary:
    'How text becomes the integers a model reads: why characters and words both fail, the byte-pair encoding algorithm built from scratch on a tiny corpus, vocabulary size trade-offs, special tokens and chat templates, and the practical consequences (cost, context length, arithmetic, spelling, non-English text, glitch tokens) that explain behaviour you will otherwise find mysterious.',
  objectives: [
    'Implement the training and encoding steps of byte-pair encoding on a small corpus',
    'Explain the trade-offs among character, word and subword tokenisation and the effect of vocabulary size',
    'Predict token-related behaviour: cost per language, difficulty with spelling and arithmetic, and whitespace effects',
    'Use special tokens and chat templates correctly, and count tokens before calling an API',
  ],
  sections: [
    {
      heading: 'Why not characters or words?',
      paragraphs: [
        'A neural network works on numbers, so text must be converted to a sequence of integers, each indexing a row of an embedding table. The unit of that conversion, the **token**, is a design choice with real consequences. **Characters** (or bytes) give a tiny vocabulary and never meet an unknown input, but sequences become very long (a paragraph is a thousand symbols), and attention cost grows with the square of the sequence length, so the model spends its capacity assembling letters into words instead of reasoning. **Words** give short sequences, but the vocabulary explodes (every inflection, name, typo and code identifier is a separate entry), unseen words become an "unknown" token that loses all information, and rare words get embeddings trained on almost no data.',
        '**Subword tokenisation** sits between them: frequent words are single tokens (`" the"`), and rare words are broken into reusable pieces (`"tokenisation"` becomes `"token"` and `"isation"`, an unusual name becomes several fragments). Any string can be represented, sequences are reasonably short, and the vocabulary stays at a size of tens to hundreds of thousands of entries. The dominant method for language models is **byte-pair encoding** (BPE), and its byte-level form starts from the 256 possible byte values, so that it can encode any text in any language, any emoji and any binary garbage without an unknown token. Variants include WordPiece (used in BERT) and the unigram model (SentencePiece), which differ in how the vocabulary is chosen but serve the same purpose.',
        'Tokenisation is a separate, **trained preprocessing step** with its own data and its own vocabulary file. The model never sees characters, only token ids, and it cannot be changed after pretraining without retraining the model. This is the origin of many strange behaviours that people attribute to "intelligence" and which are really artefacts of the tokeniser, as the third section shows.',
      ],
    },
    {
      heading: 'Byte-pair encoding from scratch',
      paragraphs: [
        'BPE training is a short, greedy algorithm. Start with the text as a sequence of base symbols (bytes). **Count every adjacent pair** of symbols in the corpus. **Merge** the most frequent pair into a single new symbol, record the merge as a rule, and replace every occurrence in the corpus. Repeat until the vocabulary reaches the desired size (the 256 base bytes plus the number of merges). The ordered list of merges **is** the tokeniser. To **encode** new text, convert it to bytes and apply the merges in the order they were learned, and to **decode**, map each token id back to its bytes and concatenate. The classic worked example is the string `aaabdaaabac`. The pair `aa` is the most frequent (it occurs four times), so merge it into `Z`: `ZabdZabac`. Now `ab` (twice) is most frequent among the ties, so merge it into `Y`: `ZYdZYac`. Then `ZY` (twice) becomes `X`: `XdXac`. Eleven symbols became five, using three merge rules.',
        'Production tokenisers add a **pre-tokenisation** step: a regular expression splits text into chunks (words with their leading space, numbers, punctuation) and merges happen only **within** chunks, so a merge never joins the end of one word to the start of the next. They are also **byte-level**, so that any Unicode text is representable, and they handle whitespace as part of tokens (a leading space is part of `" the"`, which is why `"the"` and `" the"` are different tokens with different ids). Details differ between model families, and **you must use the same tokeniser a model was trained with**: using another model\'s tokeniser produces ids that map to unrelated embeddings and gives garbage.',
        'The **vocabulary size** is a trade-off. A larger vocabulary shortens sequences (cheaper attention, more text in the context window, fewer generation steps) but enlarges the embedding and output matrices (a 128,000-entry vocabulary with a 4,096-dimensional model holds about 525 million parameters in each of the input embedding and output projection, unless they are tied), and gives rare tokens too few training examples to learn good embeddings. Current open models use vocabularies from about 32,000 to over 250,000 entries, with larger vocabularies helping multilingual coverage. The tokeniser is trained on a sample of the corpus, so it is efficient for the languages and domains it saw most.',
      ],
      code: [
        {
          lang: 'python',
          file: 'bpe.py',
          code: `from collections import Counter


def get_pairs(ids):
    return Counter(zip(ids, ids[1:]))                      # counts of adjacent pairs


def merge(ids, pair, new_id):
    out, i = [], 0
    while i < len(ids):
        if i < len(ids) - 1 and (ids[i], ids[i + 1]) == pair:
            out.append(new_id); i += 2                     # replace the pair with one new symbol
        else:
            out.append(ids[i]); i += 1
    return out


def train_bpe(text: str, n_merges: int):
    ids = list(text.encode("utf-8"))                       # byte-level: base vocabulary is 0..255
    merges = {}                                            # (a, b) -> new id, in the order learned
    for k in range(n_merges):
        pairs = get_pairs(ids)
        if not pairs:
            break
        best = max(pairs, key=lambda p: (pairs[p], p))     # most frequent pair; ties broken by pair value so it is deterministic
        new_id = 256 + k
        ids = merge(ids, best, new_id)
        merges[best] = new_id
    return merges


def encode(text: str, merges):
    ids = list(text.encode("utf-8"))
    for pair, new_id in merges.items():                    # apply merges in the order they were learned
        ids = merge(ids, pair, new_id)
    return ids


def decode(ids, merges):
    vocab = {i: bytes([i]) for i in range(256)}
    for (a, b), new_id in merges.items():
        vocab[new_id] = vocab[a] + vocab[b]
    return b"".join(vocab[i] for i in ids).decode("utf-8", errors="replace")


corpus = "low lower lowest newer newest wider widest " * 20
merges = train_bpe(corpus, n_merges=20)
ids = encode("lowest newer", merges)
print(len("lowest newer".encode()), "bytes ->", len(ids), "tokens")      # fewer tokens than bytes
assert decode(ids, merges) == "lowest newer"                           # lossless round trip

# the same idea with a production tokeniser (pip install tiktoken): token counts drive cost and context limits
# import tiktoken; enc = tiktoken.get_encoding("cl100k_base")
# print(len(enc.encode("hello world")), len(enc.encode(" hello")), len(enc.encode("hello")))   # note: " hello" and "hello" differ`,
        },
      ],
      walkthrough: {
        title: 'BPE on "aaabdaaabac", merge by merge',
        steps: [
          'Start with the 11 symbols `a a a b d a a a b a c`. Count adjacent pairs: `aa` appears at positions 0-1, 1-2, 5-6 and 6-7, four times; `ab` appears twice; `ba`, `bd`, `da` and `ac` appear once each.',
          'The most frequent pair is `aa` (four). Merge it into a new symbol `Z`, scanning left to right and replacing non-overlapping occurrences: `Z a b d Z a b a c`. Record the rule `aa → Z`. The sequence is now 9 symbols.',
          'Count again. `Za` appears twice, `ab` appears twice, `bd`, `dZ`, `ba` and `ac` once each. There is a tie between `Za` and `ab`; the algorithm needs a deterministic tie-break (here by pair value, or by first occurrence), and different libraries choose differently, which is why vocabularies are not interchangeable. Take `ab → Y`: `Z Y d Z Y a c`, 7 symbols.',
          'Count again. `ZY` appears twice and is the most frequent. Merge `ZY → X`: `X d X a c`, 5 symbols. All remaining pairs occur once, so a larger vocabulary would stop gaining compression, and you would stop here or continue arbitrarily.',
          'To **encode** a new string such as `aab`, replay the merges in order: `aab` becomes `Zb` after rule 1; rule 2 (`ab`) does not apply because the `a` is now inside `Z`; rule 3 (`ZY`) does not apply. Order matters: merges apply in the order they were learned, not by length or frequency in the new text.',
          'To **decode**, each merged symbol expands back to the symbols it replaced: `X → ZY → aa ab → aaab`, so the round trip is lossless. The vocabulary is the 256 base bytes plus the three merged symbols, and the merge list is the whole tokeniser.',
        ],
      },
    },
    {
      heading: 'Consequences you will meet in practice',
      paragraphs: [
        '**Cost and context.** APIs bill and limit by tokens, not characters or words. English prose averages roughly 4 characters or 0.75 words per token for common tokenisers, but code, numbers, rare languages and unusual formats cost far more. Text in languages that were under-represented when the tokeniser was trained can take several times more tokens than the same content in English, which makes it more expensive, slower and a worse fit for the context window; this is a real fairness and cost issue for Indian-language applications, and it is worth measuring with the tokeniser of the model you plan to use. Always **count tokens** before sending large inputs, with the provider\'s tokeniser or counting endpoint, and budget the output tokens too.',
        '**Strange behaviours** follow from the tokeniser. Models struggle to **count letters** or reverse a word, because the word is a few opaque ids, not a row of characters. **Arithmetic** is hard partly because numbers are split into inconsistent chunks (`"1234"` might be one token and `"1235"` two), and models trained with digit-level splitting do better. **Whitespace and capitalisation** change the token sequence: `"Hello"`, `" Hello"` and `"hello"` are distinct, so formatting differences in a prompt or in few-shot examples can shift behaviour. **Glitch tokens**, vocabulary entries that appear in the tokeniser training data but almost never in the model training data, have under-trained embeddings and can make a model behave erratically if it sees them. And **prompts that end mid-token**, for instance a completion prompt that ends with a trailing space, can degrade completions because the model rarely saw a space token without a following word.',
        '**Special tokens** are reserved ids that carry structure: beginning and end of sequence markers, padding, and for chat models the role and turn delimiters. Chat models are trained on conversations serialised with a specific **chat template** (system, user and assistant turns with particular delimiter tokens), and sending text in the wrong format degrades the response. Libraries apply the template for you (`tokenizer.apply_chat_template` in Hugging Face), and when you fine-tune a model you must use the same template for training data, or the tuned model will not behave as a chat model. User-supplied text that happens to contain a special-token string should be tokenised as plain text, not parsed as control tokens; failing to do this is both a bug and a security issue (prompt injection through control tokens).',
        'The practical checklist: **use the model\'s own tokeniser**, count tokens before large requests, test your content (especially non-English and code) for token cost, apply chat templates through the library, never hand-edit token ids, and when a model fails at a letter-level or digit-level task, suspect tokenisation before blaming reasoning. The next lesson takes these integer ids and shows what the model does with them, starting with the embedding lookup and the attention mechanism.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Karpathy\'s *Let\'s build the GPT Tokenizer* (the final lecture on the Zero to Hero page, verified to exist) builds BPE and shows these quirks in detail, and Raschka\'s `LLMs-from-scratch` repository (verified) covers tokenisation in chapter 2 with a BPE bonus section. The Hugging Face LLM course has a tokenisers chapter, and OpenAI\'s `tiktoken` library is a fast, well-known implementation; neither was verified in the research for this path, so check the links. Sennrich and colleagues\' 2016 paper introduced BPE for neural machine translation, and the SentencePiece paper covers the unigram model (both from memory, unverified).',
      ],
    },
  ],
  takeaways: [
    'Characters make sequences too long and words make vocabularies too large, so models use subword tokens, mostly byte-pair encoding.',
    'BPE repeatedly merges the most frequent adjacent pair; the ordered merge list is the tokeniser, applied in learned order to encode.',
    'Byte-level BPE can encode any text without an unknown token; pre-tokenisation stops merges crossing word boundaries.',
    'Vocabulary size trades shorter sequences against larger embedding matrices and less data per token.',
    'Tokens drive cost, speed and context limits, and under-represented languages can cost several times more.',
    'Letter counting, arithmetic and whitespace oddities are tokeniser artefacts; always use the model\'s own tokeniser and chat template.',
  ],
  recall: [
    {
      prompt: 'Describe the BPE training loop.',
      answer: 'Start from bytes; count adjacent pairs; merge the most frequent pair into a new symbol and record the rule; replace all occurrences; repeat until the vocabulary reaches the target size.',
    },
    {
      prompt: 'Why is byte-level BPE free of unknown tokens?',
      answer: 'Its base vocabulary is all 256 byte values, so any text in any language, any emoji or binary data can always be represented, even if no merges apply.',
    },
    {
      prompt: 'What is the trade-off in choosing a larger vocabulary?',
      answer: 'Shorter sequences (cheaper attention, more text per context window) against larger embedding and output matrices and rarer tokens with too little training data.',
    },
    {
      prompt: 'Why do models struggle to count letters in a word?',
      answer: 'They see a word as a few token ids, not a sequence of characters, so letter-level structure is not directly visible to them.',
    },
    {
      prompt: 'Why must you use the model\'s own tokeniser and chat template?',
      answer: 'The embedding table is indexed by that tokeniser\'s ids, and chat models are trained on a specific template. Another tokeniser or format gives meaningless ids or degraded behaviour.',
    },
  ],
  exercises: [
    {
      title: 'Measure tokenisation',
      prompt:
        '(1) Train the from-scratch BPE on a text file of your choice (a few hundred KB) with 50, 500 and 2,000 merges, and plot the compression ratio (bytes per token) against the number of merges. (2) Use a production tokeniser (`tiktoken` or a Hugging Face tokenizer) to count tokens for the same short paragraph in English, Hindi and Tamil (or any non-Latin language you can read), a code snippet, a number with 12 digits, and a string with unusual whitespace, and tabulate the token counts and the characters per token. (3) Show that `"hello"` and `" hello"` have different ids. (4) Explain, in three sentences, what your table implies for the cost of a multilingual product.',
      hints: [
        'Compression ratio is the number of bytes divided by the number of tokens after encoding.',
        'In Hugging Face, AutoTokenizer.from_pretrained("gpt2") is a quick, small tokenizer to try.',
        'Use len(text) for characters and len(text.encode()) for bytes; non-Latin scripts take 2 to 3 bytes per character in UTF-8.',
        'Compare tokens per character, not only the total.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'measure.py',
          code: `# uses train_bpe / encode from the lesson, plus tiktoken for the comparison
text = open("corpus.txt", encoding="utf-8").read()[:300_000]
for n in (50, 500, 2000):
    merges = train_bpe(text[:100_000], n)                    # train on a sample, evaluate on held-out text
    held = text[100_000:150_000]
    ids = encode(held, merges)
    print(n, "merges: bytes per token =", round(len(held.encode()) / len(ids), 2))
# bytes per token rises quickly at first and flattens: diminishing returns from larger vocabularies

import tiktoken
enc = tiktoken.get_encoding("cl100k_base")
samples = {
    "english": "Machine learning models read tokens, not words.",
    "hindi": "मशीन लर्निंग मॉडल शब्दों को नहीं, टोकन को पढ़ते हैं।",
    "tamil": "இயந்திர கற்றல் மாதிரிகள் சொற்களை அல்ல, டோக்கன்களைப் படிக்கின்றன.",
    "code": "def add(a, b):\\n    return a + b\\n",
    "number": "123456789012",
    "spaces": "hello    world",
}
for name, s in samples.items():
    n = len(enc.encode(s))
    print(f"{name:8s} chars {len(s):3d}  tokens {n:3d}  chars/token {len(s) / n:.2f}")
print(enc.encode("hello"), enc.encode(" hello"))             # different ids: the leading space is part of the token
# implication: for the same meaning, non-Latin scripts typically use more tokens per character,
# so they cost more, fill the context window faster and may need tokeniser-aware budgeting (verify with YOUR model's tokeniser).`,
        },
      ],
      explanation:
        'Compression improves with more merges but with diminishing returns. The cross-language comparison typically shows that scripts underrepresented in the tokeniser\'s training data take many more tokens per character, which raises cost and shrinks effective context. The exact numbers depend on the tokeniser, so measure with the model you will use.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A from-scratch BPE tokeniser with encode and decode that round-trips any text, a compression-versus-vocabulary plot, and a table comparing token costs across languages with a production tokeniser.',
    minutes: 70,
    steps: [
      'Implement `train_bpe`, `encode` and `decode` without looking at the lesson code, test them on the `aaabdaaabac` example (the first three merges and the final five symbols must match the walkthrough up to tie-breaking), and assert a lossless round trip on a text with emoji.',
      'Train on a larger corpus with several merge counts, hold out a test text, and plot bytes per token against the number of merges.',
      'Add a regex pre-tokenisation step (split words with their leading space, digits and punctuation) and show that merges no longer cross word boundaries.',
      'Use a production tokeniser to build the cross-language cost table from the exercise, and compute the cost difference in dollars for 1 million characters at an assumed price per million tokens.',
      'Pick a chat model on Hugging Face, print the output of `apply_chat_template` for a short conversation, and identify the special tokens. Write down what would happen if you trained on text without the template.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'After merging the most frequent pair `aa` into `Z`, what does `aaabdaaabac` become?',
      [
        'ZabdZabac',
        'ZZbdZZbac',
        'aZbdaZbac',
        'ZabdaaabaC',
      ],
      0,
      'Scanning left to right and replacing non-overlapping occurrences, `aaab` becomes `Zab` (the pair `aa` then a leftover `a`), twice, giving ZabdZabac.',
      `ids = list("aaabdaaabac")\nids = merge(ids, ("a", "a"), "Z")\nprint("".join(ids))`,
    ),
    q(
      undefined,
      'Why does byte-level BPE never need an "unknown token"?',
      [
        'Its base vocabulary contains all 256 byte values, so any text can be represented',
        'It stores every word that exists in every language inside its vocabulary list',
        'It replaces any character that it has not seen with a space during encoding',
        'It trains on the test data too, so it has seen all of the possible input',
      ],
      0,
      'Any string is a sequence of bytes, and every byte is in the base vocabulary, so merges only make the representation shorter.',
    ),
    q(
      'Which is better',
      'A fine-tuned chat model gives odd replies. You trained it on plain concatenated text, but the base model was trained with a role-based template. What is the best fix?',
      [
        'Format the training data with the model\'s own chat template and retrain',
        'Increase the vocabulary size so that the roles have their own tokens',
        'Lower the learning rate so that the weights change by a smaller amount',
        'Translate the training data into English before it is tokenised again',
      ],
      0,
      'Chat models learn the structure of their template through special tokens. Training in a different format breaks that structure, so use the template consistently.',
    ),
    q(
      'Spot the bug',
      'An app computes token counts with one model family\'s tokeniser and then sends text to a model from a different family. Costs and truncation are off. Why?',
      [
        'Different tokenisers split the same text into different numbers of tokens',
        'Token counts can only be computed after the text has been sent to the API',
        'The second model ignores any text beyond the first thousand characters',
        'Tokenisers count whitespace but never count any of the punctuation marks',
      ],
      0,
      'Each model family has its own vocabulary and merge rules, so token counts differ. Use the target model\'s tokeniser, or the provider\'s counting endpoint.',
      `n = len(other_family_tokenizer.encode(prompt))   # used to budget a request to a different model`,
    ),
    q(
      undefined,
      'Why do many language models struggle to count the letters in a word?',
      [
        'The word is represented as a few token ids, not as individual characters',
        'The attention mechanism cannot compare more than three items at a time',
        'The embedding table does not contain any information about the alphabet',
        'Counting requires a loss function that the model was never trained with',
      ],
      0,
      'After tokenisation a word may be one or two opaque ids. Letter-level structure is not directly available to the model.',
    ),
    q(
      undefined,
      'What is the main cost of making a tokeniser vocabulary much larger?',
      [
        'Larger embedding and output matrices, and fewer training examples per rare token',
        'Longer sequences, so that attention costs more for every request made',
        'The loss of the ability to encode text in languages with other scripts',
        'The need for a separate model for each language that is being used',
      ],
      0,
      'A larger vocabulary shortens sequences but increases the parameters in the input and output layers and leaves rare tokens undertrained.',
    ),
  ],
};
