import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const multimodalDocs: LessonSource = {
  id: 'aip-multimodal-docs',
  title: 'Multimodal and documents: images, PDFs, OCR and audio in a pipeline',
  level: 'Intermediate',
  summary:
    'How to work with inputs that are not clean text: sending images to vision-language models and what they cost, building a document pipeline that routes digital pages and scanned pages differently and keeps page provenance for citations, handling tables, turning audio into text with a measurable error rate, a short orientation on image generation, and evaluating each path separately because averages hide a broken one.',
  objectives: [
    'Choose between text extraction, OCR and a vision-language model for each page of a document',
    'Build ingestion that keeps source and page with every chunk so answers can cite them',
    'Measure extraction quality with word and character error rates, per path rather than averaged',
    'Name the security, privacy and cost risks that images and audio add to an application',
  ],
  sections: [
    {
      heading: 'Real inputs are not clean text',
      paragraphs: [
        'Every RAG example so far assumed that your knowledge arrives as tidy text. Real organisations keep policies as PDFs, contracts as scans, spreadsheets as images pasted into slides, and customer calls as audio. An AI feature that cannot read these is limited to the small part of the knowledge that happens to be clean. Handling them well is mostly **engineering around the model**: deciding how each input becomes text or a representation the model can use, keeping track of where each piece came from, and measuring quality along each path.',
        '**Vision-language models** accept images alongside text and can describe a photo, read a chart, extract fields from an invoice or answer a question about a screenshot. In an API you typically send the image as base64 data or as a URL inside the message. Three practical points. **Cost and latency scale with image size**: providers convert an image into a number of input tokens that depends on its dimensions, so check your provider\'s documentation, and downscale or crop to the region that matters instead of sending a full-resolution page when a section will do. **Quality varies by task**: reading clear printed text is usually good, while small print, dense tables, handwriting and charts with many series are where errors concentrate, so test your own samples. And **images are an input channel for attacks**: text embedded in an image can carry instructions, so the prompt-injection defences from the security lesson apply to image content as well.',
        'Audio has its own pipeline. **Speech recognition** models in the Whisper family turn audio into text, and the standard quality measure is the **word error rate** (WER), the edit distance between the reference transcript and the model\'s output divided by the number of words in the reference. Real-world factors matter more than the model name: background noise, accents, domain vocabulary (product names, medical terms), several speakers, and whether you need results in real time or in a batch. **Diarisation** labels who spoke when, and **text-to-speech** goes the other way for voice interfaces. For image generation, **diffusion models** start from random noise and remove it step by step, guided by a text prompt. They are a separate family from the language models in this path, so treat them as something to know exists, evaluate with human preference, and review for copyright and safety policy before shipping.',
      ],
    },
    {
      heading: 'A document pipeline that knows where text came from',
      paragraphs: [
        'A PDF is not one thing. A **digital** PDF has a text layer, so extracting text is fast, cheap and accurate. A **scanned** PDF is a stack of page images with no text layer, so the only ways in are **OCR** (optical character recognition) or a vision-language model. Many real files mix both, so decide **per page**. The sample\'s `route_page` makes the cheap decision: if extraction yields almost no text, treat the page as a scan. Whatever the path, every chunk keeps its **source file, page number and method**. That metadata is what lets the final answer say "policy.pdf, page 3" instead of an unverifiable claim, and the method field lets you evaluate the text path and the OCR path separately.',
        '**Layout and tables** are where naive pipelines fail quietly. Reading a two-column page left to right across both columns produces nonsense, and flattening a table into a stream of numbers loses which value belongs to which header. Layout-aware parsers detect reading order, headings and tables; for tables, keep a structured form (Markdown or CSV with its caption and header row) as its own chunk rather than a run-on sentence. For visually rich pages (charts, forms, slides) sending the page image to a vision-language model and asking for structured output can beat OCR plus rules, at a higher cost per page, so use it selectively. Some newer approaches embed page images directly and retrieve pages by visual similarity; they are a developing area, so check current results before building on them.',
        'Then the familiar stages apply: clean the text, chunk it (respecting sections and keeping tables whole), embed, index and retrieve, as in the earlier lessons, with the page metadata carried all the way through to the citation. Two cautions for production. **Privacy**: documents contain personal data, so the next lesson\'s scrubbing and access rules apply before indexing, and the images you send to a provider are data you are disclosing. **Cost**: OCR or a vision model on every page of a large archive is a real bill, so cache results by file hash and reprocess only changed files.',
      ],
      code: [
        {
          lang: 'python',
          file: 'docpipe.py',
          code: `from dataclasses import dataclass


@dataclass
class Chunk:
    text: str
    source: str
    page: int
    method: str            # how the text was obtained: "text" or "ocr"; evaluate each path separately


def route_page(page_text: str, min_chars: int = 40) -> str:
    """A page with almost no extractable text is probably a scan. Send it to OCR (or a vision model) instead."""
    return "text" if len(page_text.strip()) >= min_chars else "ocr"


def ingest(pages: list[str], source: str, ocr) -> list[Chunk]:
    """One chunk per page, each remembering where it came from, so an answer can cite 'file, page N'."""
    chunks = []
    for number, text in enumerate(pages, start=1):
        method = route_page(text)
        body = text.strip() if method == "text" else ocr(number).strip()
        if body:
            chunks.append(Chunk(body, source, number, method))
    return chunks


def word_error_rate(reference: str, hypothesis: str) -> float:
    """Edit distance over words, divided by the length of the reference: the standard score for speech-to-text.
    Use the same idea over characters (CER) for OCR."""
    ref, hyp = reference.lower().split(), hypothesis.lower().split()
    if not ref:
        return 0.0 if not hyp else 1.0
    row = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, start=1):
        previous, row[0] = row[0], i
        for j, h in enumerate(hyp, start=1):
            previous, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, previous + (r != h))
    return row[-1] / len(ref)`,
        },
        {
          lang: 'python',
          file: 'test_docpipe.py',
          code: `from docpipe import Chunk, ingest, route_page, word_error_rate


def test_scanned_pages_are_routed_to_ocr():
    assert route_page("Invoice 4471 total due 12,400 rupees by 30 November 2026") == "text"
    assert route_page("   \\n  ") == "ocr"
    assert route_page("p. 3") == "ocr"


def test_every_chunk_keeps_its_source_and_page():
    pages = ["Refund policy: refunds are issued within seven working days of approval.", "", "Shipping takes three to five days within the country."]
    chunks = ingest(pages, "policy.pdf", ocr=lambda n: "Scanned page text about warranty terms and exclusions")
    assert [(c.page, c.method) for c in chunks] == [(1, "text"), (2, "ocr"), (3, "text")]
    assert all(c.source == "policy.pdf" for c in chunks)
    assert chunks[1].text.startswith("Scanned page text")


def test_blank_ocr_result_is_dropped_not_indexed():
    chunks = ingest(["", ""], "blank.pdf", ocr=lambda n: "")
    assert chunks == []


def test_word_error_rate():
    assert word_error_rate("the cat sat", "the cat sat") == 0.0
    assert round(word_error_rate("the cat sat down", "the cat sit"), 2) == 0.5      # one substitution, one deletion over four words
    assert word_error_rate("", "") == 0.0 and word_error_rate("", "extra") == 1.0`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Do not average over paths',
        body: 'A pipeline with a perfect text path and a broken OCR path can still show a decent overall score if most pages are digital. Report quality per method, and sample the scanned pages by hand.',
      },
    },
    {
      heading: 'Evaluating multimodal pipelines',
      paragraphs: [
        'Evaluate in layers, as you did for RAG. **Extraction quality**: for a labelled sample of pages, compare the extracted text with a hand-typed reference using the **character error rate** (CER) for OCR and the **word error rate** for speech. For structured documents such as invoices, score **field-level accuracy**: did you get the invoice number, date and total right, exactly. **Retrieval quality**: for questions with a known source page, did the right page appear in the top results. **Answer quality**: faithfulness to the retrieved text and correct citation of the page, using the methods from the RAG-evaluation lesson. Each layer localises failures: a wrong answer with a correct page retrieved is a generation problem, while a wrong answer with a garbled page is an extraction problem.',
        'Build the labelled sample from the hard cases on purpose: poor scans, rotated pages, tables, handwriting, the language mix your users have. A dozen pages of each hard kind teaches you more than a hundred clean ones. Treat the sample as part of your golden set and rerun it whenever you change the parser, the OCR engine, the image resolution or the model, since each of those moves quality. Finally, review the safety side of the inputs: scan for text in images that tries to give instructions, strip metadata you do not want to leak, and check that access control applies to the extracted text exactly as it did to the original file.',
      ],
      walkthrough: {
        title: 'Ingesting a three-page policy PDF with one scanned page',
        steps: [
          '**Page 1.** Text extraction returns a full paragraph about refunds. `route_page` sees more than 40 characters and chooses the text path. A chunk is created with source `policy.pdf`, page 1 and method `text`.',
          '**Page 2.** Extraction returns an empty string, because this page is a scan with no text layer. `route_page` chooses OCR, the OCR step returns the warranty terms, and a chunk is created with page 2 and method `ocr`.',
          '**Page 3.** Another digital page about shipping, handled like page 1. If the OCR step had returned an empty result for a blank page, the pipeline would drop it instead of indexing nothing.',
          '**Retrieval.** A user asks about the warranty. Retrieval returns the page 2 chunk, and the answer cites `policy.pdf, page 2` because the metadata travelled with the text.',
          '**Evaluation.** The labelled sample includes the scanned pages. The report shows a character error rate of about zero on the text path and a clearly higher one on the OCR path, which points at the OCR step, not at retrieval or the prompt.',
          '**Fix and recheck.** The team raises the scan resolution before OCR, reruns the sample, and sees the OCR error rate fall. Because the report is per method, the improvement is visible.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Your model provider\'s documentation for image inputs explains the supported formats and how images convert to tokens, and the open-source Whisper repository ([github.com/openai/whisper](https://github.com/openai/whisper)) documents its models and error-rate evaluation. Tools for PDF parsing, layout analysis and OCR change quickly, so compare two or three on your own hard pages before choosing one. Published word-error-rate figures are measured on specific datasets and rarely transfer to your audio, so test on recordings that resemble yours.',
      ],
    },
  ],
  takeaways: [
    'Decide per page: digital pages use text extraction, scans use OCR or a vision-language model, and visually rich pages may justify the model\'s higher cost.',
    'Keep source, page and extraction method with every chunk so answers can cite pages and each path can be evaluated separately.',
    'Image cost and latency grow with size; crop or downscale, cache results by file hash, and test small print, tables and handwriting on your own samples.',
    'Keep tables as structured chunks with their headers; naive text flattening scrambles columns and loses meaning.',
    'Measure word error rate for speech and character error rate for OCR, plus field-level accuracy for structured documents, per path rather than averaged.',
    'Images and audio add attack and privacy surface: instructions can hide in images, and documents contain personal data.',
  ],
  recall: [
    {
      prompt: 'Why decide per page rather than per file how to read a PDF?',
      answer: 'Real files mix digital pages with scanned ones, and the cheap text path is wrong for a scan while OCR is wasteful for a digital page.',
    },
    {
      prompt: 'What metadata should every chunk keep?',
      answer: 'The source file, the page number and the extraction method, so answers can cite and each path can be evaluated.',
    },
    {
      prompt: 'What is word error rate?',
      answer: 'The edit distance between the reference transcript and the output, divided by the number of words in the reference.',
    },
    {
      prompt: 'Why report quality per extraction method?',
      answer: 'An average over mostly digital pages hides a broken OCR path.',
    },
    {
      prompt: 'How can an image attack an LLM application?',
      answer: 'Text inside the image can carry instructions, so prompt-injection defences must cover image content as well.',
    },
  ],
  exercises: [
    {
      title: 'Character error rate, reported per method',
      prompt:
        'Write `char_error_rate(reference, hypothesis)` as the edit distance over characters divided by the reference length, and `mean_cer_by_method(results)` where each result is `(method, reference, extracted)` and the report is a dictionary of the mean CER for each method. Test that a perfect text path and an imperfect OCR path are reported separately and that one wrong character in a seven-character word gives about 1/7.',
      hints: [
          'Reuse the dynamic-programming edit distance from the word error rate, but iterate over characters instead of words.',
          'Group results with a dictionary of lists keyed by method, then average each list.',
          'Handle an empty reference explicitly so you never divide by zero.',
        ],
      solution: [
          {
            lang: 'python',
            file: 'ex_cer.py',
            code: `from collections import defaultdict


def char_error_rate(reference: str, hypothesis: str) -> float:
    ref, hyp = list(reference), list(hypothesis)
    if not ref:
        return 0.0 if not hyp else 1.0
    row = list(range(len(hyp) + 1))
    for i, r in enumerate(ref, start=1):
        previous, row[0] = row[0], i
        for j, h in enumerate(hyp, start=1):
            previous, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, previous + (r != h))
    return row[-1] / len(ref)


def mean_cer_by_method(results: list[tuple[str, str, str]]) -> dict[str, float]:
    """results: (method, reference, extracted). Report each path separately: an average hides a broken OCR path."""
    buckets = defaultdict(list)
    for method, reference, extracted in results:
        buckets[method].append(char_error_rate(reference, extracted))
    return {method: sum(v) / len(v) for method, v in buckets.items()}`,
          },
          {
            lang: 'python',
            file: 'test_ex_cer.py',
            code: `from ex_cer import char_error_rate, mean_cer_by_method


def test_char_error_rate():
    assert char_error_rate("invoice", "invoice") == 0.0
    assert round(char_error_rate("invoice", "invo1ce"), 2) == round(1 / 7, 2)


def test_each_path_is_reported_separately():
    results = [("text", "total 1240", "total 1240"), ("ocr", "total 1240", "tota1 124O"), ("ocr", "due 30 Nov", "due 30 Nov")]
    report = mean_cer_by_method(results)
    assert report["text"] == 0.0 and 0 < report["ocr"] < 0.2`,
          },
        ],
      explanation:
        'Edit distance counts substitutions, insertions and deletions at the chosen unit. Splitting the report by method is the point: a single average would let a good text path hide a poor OCR path.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A document ingestion pipeline over a mixed PDF set (digital and scanned) with per-page routing, page-level provenance carried into cited answers, a hand-labelled hard-case sample, and a report of character error rate and field accuracy per extraction method.',
    minutes: 120,
    steps: [
      'Collect 20 real or realistic PDFs including scans, tables and a rotated or poor-quality page.',
      'Implement per-page routing between text extraction and OCR or a vision model, with source, page and method on every chunk.',
      'Hand-type the text of 12 hard pages and compute character error rate per method.',
      'Index the chunks, ask 15 questions with known source pages, and measure page-level retrieval hit rate and citation correctness.',
      'Change one thing (OCR engine, resolution or parser), rerun, and report what moved and on which path.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A PDF page returns almost no text when extracted. What is the most likely reason, and the sensible next step?',
      [
        'It is a scan, so send the page to OCR or a vision model',
        'It is blank, so delete the whole file from the index',
        'It is encrypted, so skip every later page of the whole file for now',
        'It is a table, so join its cells into one sentence',
      ],
      0,
      'A page with no text layer is an image. OCR or a vision-language model is the way to get its text.',
    ),
    q(
      'Which is better',
      'Why keep the page number with each chunk?',
      [
        'So answers can cite the page and be checked',
        'So the chunks become shorter when embedded',
        'So the vector index uses less memory overall',
        'So that OCR runs faster on later pages',
      ],
      0,
      'Provenance lets the answer point to a verifiable source and lets you trace errors back to a specific page.',
    ),
    q(
      'Predict the output',
      'A reference has four words and the output substitutes one and drops one. What word error rate does the sample compute?',
      [
        '0.5, since two edits over four reference words',
        '0.25, since one edit over four reference words',
        '2.0, since two edits are counted as two words',
        '0.0, since the lengths are close enough',
      ],
      0,
      'Edit distance is 2 (one substitution, one deletion) and the reference has 4 words, so WER is 0.5.',
      `word_error_rate('the cat sat down', 'the cat sit')   # substitution + deletion`,
    ),
    q(
      'Spot the bug',
      'A team reports one overall extraction accuracy of 96% and users still complain about scanned contracts. What is the likely problem?',
      [
        'The average hides a weak OCR path on scanned pages',
        'The accuracy figure was rounded up to a whole number',
        'The text path is too accurate to be believable',
        'The users read the contracts on small screens',
      ],
      0,
      'Most pages are digital, so they dominate the average. Reporting per method exposes the scanned-page failures.',
      `accuracy = correct_pages / total_pages   # mixes text and OCR pages together`,
    ),
    q(
      undefined,
      'Which risk does an image input add that plain text input does not?',
      [
        'Instructions hidden in the image text',
        'A longer wait before the first token',
        'A larger vocabulary inside the tokenizer',
        'A higher chance of repeated retrievals',
      ],
      0,
      'Text in an image can carry prompt-injection instructions, so the same defences apply to image content.',
    ),
    q(
      'Which is better',
      'A table in a PDF is flattened into one long line of numbers before chunking. What should you do instead?',
      [
        'Keep it as a structured chunk with its header row',
        'Split every number into its own tiny chunk',
        'Drop the table because tables cannot be searched by vector similarity',
        'Convert the table into a photo of the table',
      ],
      0,
      'Headers give each value its meaning. A structured chunk keeps that relationship so retrieval and answers stay correct.',
    ),
  ],
};
