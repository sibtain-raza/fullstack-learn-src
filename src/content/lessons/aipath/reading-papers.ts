import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const readingPapers: LessonSource = {
  id: 'aip-reading-papers',
  title: 'Reading AI papers: a method, a must-read list and what to take from each',
  level: 'Intermediate',
  summary:
    'How to read machine-learning papers efficiently and critically: the three-pass method, a reading template, how to judge claims (baselines, ablations, compute, evaluation), reproducing one result, and an annotated list of about twenty papers that explain how modern LLM systems work, each tied to the lesson in this path where its idea is used. All arXiv identifiers are from memory and must be verified.',
  objectives: [
    'Read a paper in three passes and produce a one-page structured note',
    'Evaluate the strength of a claim by checking baselines, ablations, compute, datasets and metrics',
    'Link each foundational paper to the technique it introduced and where that technique appears in practice',
    'Plan a reading routine and reproduce a small result from a paper',
  ],
  sections: [
    {
      heading: 'A method for reading papers without drowning',
      paragraphs: [
        'Papers are the primary source for ideas that blog posts and courses later summarise, and engineers who can read them stay current without waiting for an explainer. But papers are written for reviewers, not for learners, and a new field produces hundreds a week, so the skill is **selective, structured reading**. A widely taught approach is the **three-pass method** (from S. Keshav\'s short paper "How to Read a Paper"; I am citing it from memory, so check it). **Pass one (5 to 10 minutes)**: read the title, abstract, introduction, section headings, figures and conclusion, and decide what the paper claims, what category it is (new method, analysis, benchmark, survey) and whether it deserves more time. **Pass two (about an hour)**: read the whole text but skip proofs and dense details; look closely at figures, tables and the experimental setup; note what you do not understand. **Pass three (hours, only for papers that matter to you)**: re-derive or re-implement the core idea and compare with the authors\' own reasoning, finding where assumptions are hidden.',
        'Keep a **one-page note** per paper so that you retain it: the problem in one sentence; the **key idea** in your own words; the method in five lines or a sketch; the **evidence** (datasets, baselines, metrics, headline numbers); **limitations** (stated and your own); how it relates to other papers; and **"so what for me"**: whether you would use it, what you would test. Writing the idea in your own words is the test of understanding: if you cannot, you have not finished pass two. Read in order of **dependency**: the original transformer paper before anything on attention variants, the pre-training and instruction-tuning papers before preference optimisation, and so on. Pair each paper with an **explainer** (a good blog post, a lecture, or a from-scratch implementation like those in the deep-learning track), and read the paper afterwards to catch what the explainer simplified.',
        '**Judging claims.** A paper\'s headline result is the authors\' best case. Ask: **against what baseline**, and was the baseline tuned as carefully as the proposed method? **Which datasets and metrics**, and do they match your use? Is there an **ablation** that removes each component, showing which part gives the gain? **How many runs and seeds**, with variance reported? **What compute** was used (a result that needs a thousand GPUs may not transfer to your setting) and is it comparable across methods? Is there a **possible contamination** or leakage (the benchmark-literacy lesson)? Is the code released and does a third party reproduce the result? Distinguish what the paper **shows** (an empirical result on specific settings) from what it **argues** (an explanation, which is often a hypothesis). Be especially careful with claims in vendor technical reports, which describe a product with selective comparisons, and with preprints that have not been peer reviewed (most arXiv papers have not) though peer review is itself an imperfect filter.',
      ],
    },
    {
      heading: 'An annotated reading list, mapped to this path',
      paragraphs: [
        'The list below is from my memory of the literature, not from fetched sources, and the research for this path could not verify any arXiv identifiers (and Track 4 flagged the same). **Verify each identifier and title on arXiv before relying on it**; treat the identifiers as search hints. The order follows the dependency chain. **Foundations**: *Attention Is All You Need* (Vaswani et al., 2017; arXiv 1706.03762) introduced the transformer, the attention lessons of Track 3. *Language Models are Few-Shot Learners* (the GPT-3 paper, 2020; 2005.14165) showed in-context learning at scale. *Scaling Laws for Neural Language Models* (Kaplan et al., 2020; 2001.08361) and *Training Compute-Optimal Large Language Models* (the Chinchilla paper, 2022; 2203.15556) frame how loss depends on parameters, data and compute, the scaling lesson. *LLaMA* and *Llama 2* papers (2023; 2302.13971 and 2307.09288) document an open model\'s architecture and training recipe, the modern-architecture lesson.',
        '**Adaptation and alignment**: *LoRA: Low-Rank Adaptation of Large Language Models* (2021; 2106.09685) and *QLoRA* (2023; 2305.14314) underlie the SFT and LoRA lesson. *Training language models to follow instructions with human feedback* (InstructGPT, 2022; 2203.02155) introduced the SFT, reward model and RLHF recipe, and *Direct Preference Optimization* (2023; 2305.18290) simplified preference tuning, the preference-tuning lesson. *Chain-of-Thought Prompting Elicits Reasoning in Large Language Models* (2022; 2201.11903) and *Self-Consistency* (2022; 2203.11171) explain reasoning prompts, while *DeepSeekMath* (2024; 2402.03300, which introduced GRPO) and *DeepSeek-R1* (2025; 2501.12948) cover reinforcement learning for reasoning, the RL lesson. **Systems**: *FlashAttention* (2022; 2205.14135) and *Efficient Memory Management for Large Language Model Serving with PagedAttention* (2023; 2309.06180, the vLLM paper) explain why serving and attention kernels are fast, the inference and serving lessons.',
        '**Applications and evaluation**: *Retrieval-Augmented Generation for Knowledge-Intensive NLP Tasks* (2020; 2005.11401) named RAG, the RAG lessons. *Lost in the Middle* (2023; 2307.03172) reports that models use information in the middle of long contexts less reliably, relevant to context engineering (check whether the finding still holds for the models you use, as models change). *ReAct: Synergizing Reasoning and Acting in Language Models* (2022; 2210.03629) is the root of the tool-using agent loop. *Judging LLM-as-a-Judge with MT-Bench and Chatbot Arena* (2023; 2306.05685) studies judge biases, the LLM-as-judge lesson. Practitioner documents complement them: Anthropic\'s engineering posts on building effective agents, effective context engineering, contextual retrieval, writing tools for agents and its multi-agent research system (all read in full in this research), and the OWASP Top 10 for LLM applications. For a gentler path, the Hugging Face daily-papers page, newsletters and the Stanford CS25 and CS336 lecture materials curate and explain papers (named from memory, so check what is current).',
        '**A routine that lasts.** Pick **one paper a week** and follow the three passes; do **pass three for one paper a month** by reimplementing or reproducing a small result (the Zero to Hero and from-scratch repositories of Track 3 are the template: build the thing, compare with the paper\'s numbers on a small scale). Join or start a reading group, since explaining a paper aloud exposes gaps. Keep the notes in a repository or a notes app, with tags that map to your projects, and link notes to the lessons and code they influenced. Resist reading every new release: the decision in pass one ("does this change what I would build or measure?") is the filter, and most papers will not pass it.',
      ],
      code: [
        {
          lang: 'python',
          file: 'paper_note.py',
          code: `from dataclasses import dataclass, field
from pathlib import Path


@dataclass
class PaperNote:
    title: str
    arxiv_id: str                  # VERIFY on arxiv.org: identifiers recalled from memory can be wrong
    problem: str                   # one sentence
    key_idea: str                  # in YOUR words: if you cannot write this, you have not finished pass two
    method: list[str] = field(default_factory=list)
    evidence: str = ""             # datasets, baselines, metrics, headline numbers, number of runs
    limitations: str = ""          # stated by the authors AND your own doubts
    related: list[str] = field(default_factory=list)
    so_what: str = ""              # would you use it? what would you test? which lesson or project does it touch?
    passes_done: int = 1

    def to_markdown(self) -> str:
        steps = "\\n".join(f"{i}. {s}" for i, s in enumerate(self.method, 1))
        return (f"# {self.title}  (arXiv {self.arxiv_id}, passes: {self.passes_done})\\n\\n"
                f"**Problem.** {self.problem}\\n\\n**Key idea.** {self.key_idea}\\n\\n**Method.**\\n{steps}\\n\\n"
                f"**Evidence.** {self.evidence}\\n\\n**Limitations.** {self.limitations}\\n\\n"
                f"**Related.** {', '.join(self.related)}\\n\\n**So what.** {self.so_what}\\n")


def save(note: PaperNote, root: str = "notes/papers") -> Path:
    Path(root).mkdir(parents=True, exist_ok=True)
    path = Path(root) / (note.title.lower().replace(" ", "-")[:60] + ".md")
    path.write_text(note.to_markdown())
    return path


# a CHECKLIST for judging claims, to paste into each note
CLAIM_CHECKLIST = [
    "Baselines: tuned as carefully as the proposed method?",
    "Ablations: which component gives the gain?",
    "Variance: how many seeds or runs, with error bars?",
    "Compute: comparable across methods? could I afford it?",
    "Data and metrics: do they match my use case? any contamination?",
    "Code and independent reproduction available?",
    "Shown (empirical, in these settings) versus argued (hypothesis)?",
]`,
        },
      ],
      walkthrough: {
        title: 'Reading the LoRA paper in three passes',
        steps: [
          '**Pass one (10 minutes).** Title, abstract, introduction, figures and conclusion. The claim: fine-tuning a large model can be done by freezing the weights and training small low-rank update matrices, matching full fine-tuning on the tested tasks with far fewer trainable parameters and no extra inference latency once the update is merged. Category: new method with empirical evaluation. Decision: relevant to your adaptation work, so continue.',
          '**Pass two (one hour).** You read the method and experiments. The key idea in your words: a weight update is assumed to have low intrinsic rank, so instead of learning a full update you learn two thin matrices A and B whose product approximates it. You note the figures comparing methods across ranks, and the tables of trainable parameter counts and task scores. Questions you cannot answer yet: why initialise one matrix at zero, and how the scaling factor interacts with rank.',
          '**Judge the claims.** Baselines include full fine-tuning and adapter methods; check that they were tuned (the paper\'s appendix lists settings). Tasks are mostly language-understanding and generation benchmarks of the time, not your domain, so the result is a reason to try it, not a guarantee. Ask for variance across seeds and note where it is missing. The claim of "no added latency" holds after merging, not when serving many separate adapters unmerged, which links to the serving lesson\'s LoRA multiplexing.',
          '**Pass three (a weekend).** You implement a LoRA layer in about 30 lines in PyTorch, check that with B initialised to zero the model\'s output is unchanged at the start, train it on a small classification task, and compare parameter counts and accuracy against full fine-tuning on the same data. Your numbers are smaller and noisier than the paper\'s, which is normal, and the exercise shows you the choices (rank, alpha, which layers) that the paper discusses.',
          '**Note and link.** You write the one-page note (problem, idea, method, evidence, limitations, so-what) and link it to the SFT and LoRA lesson and to your fine-tuning project. In the so-what section you record what to test: ranks 8 and 16 on all attention projections versus only query and value, on your own data.',
          '**Habit:** you schedule next week\'s paper (DPO), read its abstract and conclusion first, and decide in ten minutes that it matters for the preference-tuning step of your capstone.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Verify identifiers, then read the abstract first',
        body: 'Arxiv ids in this lesson come from memory. Search the title on arxiv.org and confirm authors and year. Then apply pass one before committing an hour to any paper.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'S. Keshav\'s "How to Read a Paper" is the short classic on the three-pass method (cited from memory). For explainers paired with papers, Andrej Karpathy\'s Zero to Hero videos and micrograd/nanoGPT repositories, and Sebastian Raschka\'s `LLMs-from-scratch` (verified to exist) are the best companions for the deep-learning papers; Lilian Weng\'s blog posts and Jay Alammar\'s illustrated guides are widely recommended summaries (named from memory and not fetched here). The Hugging Face papers page, arXiv listing pages and conference proceedings (NeurIPS, ICML, ICLR, ACL) are where to find new work, and Papers with Code style trackers can help locate implementations (check which are still maintained).',
      ],
    },
  ],
  takeaways: [
    'Read selectively with three passes: skim to decide, read for understanding, and re-derive or reimplement only what matters.',
    'Write a one-page note in your own words per paper; inability to state the key idea means the reading is unfinished.',
    'Judge claims through baselines, ablations, variance, compute, data and metrics, contamination and reproduction, and separate what was shown from what was argued.',
    'Read in dependency order and pair each paper with an explainer or an implementation.',
    'The core list covers the transformer, scaling, LoRA and QLoRA, InstructGPT, DPO, chain-of-thought, GRPO and R1, FlashAttention, PagedAttention, RAG, ReAct and LLM-as-judge.',
    'Verify every arXiv identifier from memory before use, and keep a weekly routine with a monthly reproduction.',
  ],
  recall: [
    {
      prompt: 'What are the three passes of the reading method?',
      answer: 'A quick skim to decide relevance, a careful read skipping proofs to understand the method and evidence, and a re-derivation or reimplementation for papers that matter.',
    },
    {
      prompt: 'What belongs in a one-page paper note?',
      answer: 'Problem, key idea in your words, method, evidence, limitations, related work and what it means for you.',
    },
    {
      prompt: 'Name questions that test a paper\'s claim.',
      answer: 'Were baselines tuned, which ablations show the source of the gain, how much variance, what compute, do datasets and metrics match mine, is there contamination, and was it reproduced.',
    },
    {
      prompt: 'Which paper introduced the transformer and which introduced LoRA?',
      answer: 'Attention Is All You Need (2017) introduced the transformer, and LoRA: Low-Rank Adaptation of Large Language Models (2021) introduced LoRA; verify the identifiers on arXiv.',
    },
    {
      prompt: 'How can you make paper reading sustainable?',
      answer: 'Read one paper a week, reproduce one small result a month, keep notes linked to projects, and filter new papers by whether they change what you would build or measure.',
    },
  ],
  exercises: [
    {
      title: 'Read one paper in three passes and reproduce a small result',
      prompt:
        '(1) Choose one paper from the list that matches your capstone (LoRA, DPO or RAG are good choices) and verify its arXiv id and title. (2) Do pass one and write your decision in five lines. (3) Do pass two and fill in a `PaperNote`. (4) Apply the claims checklist and write three doubts you have about the evidence. (5) Reproduce a small piece: a LoRA layer that leaves the output unchanged at initialisation, the DPO loss on a toy batch, or a BM25 plus dense retrieval comparison. (6) Compare your result with the paper\'s claim and explain the differences. (7) Present the note in ten minutes to a friend or record yourself.',
      hints: [
        'If the paper has an appendix with hyperparameters, read it before implementing.',
        'Write the key idea first without looking at the paper, then compare.',
        'Test your implementation on a case with a known answer (such as zero update at initialisation).',
        'State plainly which parts you did not reproduce.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'lora_check.py',
          code: `import torch
import torch.nn as nn


class LoRALinear(nn.Module):
    def __init__(self, base: nn.Linear, r: int = 8, alpha: int = 16):
        super().__init__()
        self.base = base
        for p in self.base.parameters():
            p.requires_grad = False                                  # frozen
        self.A = nn.Parameter(torch.randn(r, base.in_features) * 0.01)
        self.B = nn.Parameter(torch.zeros(base.out_features, r))     # zero init: the update starts as exactly zero
        self.scale = alpha / r

    def forward(self, x):
        return self.base(x) + (x @ self.A.T @ self.B.T) * self.scale


torch.manual_seed(0)
base = nn.Linear(16, 16)
layer = LoRALinear(base)
x = torch.randn(4, 16)
assert torch.allclose(layer(x), base(x))                             # unchanged at initialisation
trainable = sum(p.numel() for p in layer.parameters() if p.requires_grad)
print(trainable, "trainable vs", sum(p.numel() for p in base.parameters()), "in the base layer")`,
        },
      ],
      explanation:
        'Implementing a core piece and checking a property the paper implies (zero update at start) turns reading into understanding, and the parameter count comparison reproduces the headline efficiency claim at small scale.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A verified list of 12 papers with ids and one-line summaries, one complete three-pass note with a claims checklist, a small reproduction with a test, and a ten-minute explanation.',
    minutes: 180,
    steps: [
      'Verify the ids and titles of 12 papers from the list on arXiv and record correct authors and years.',
      'Pick one paper, do pass one and two, and write the full note with the checklist applied.',
      'Implement and test a small reproduction, and record how your numbers differ from the paper\'s.',
      'Write a reading schedule for the next eight weeks mapped to your capstone and the lessons they extend.',
      'Present the paper in ten minutes and write down the questions you could not answer.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What is the purpose of the first pass when reading a paper?',
      [
        'Decide what it claims and whether it deserves more time',
        'Re-derive every equation so that nothing is left unchecked',
        'Reproduce the main result from the authors\' code at full scale',
        'Memorise the reference list for use in your own writing later',
      ],
      0,
      'A ten-minute skim of the abstract, headings, figures and conclusion filters the many papers you will not read deeply.',
    ),
    q(
      'Spot the bug',
      'A paper reports a 4-point gain over a baseline with default hyperparameters while the proposed method used extensive tuning. What is the concern?',
      [
        'The baseline was not tuned equally, so the gain may be unfair',
        'The gain must be real, since the method has more tuned settings',
        'Baselines are never allowed in a paper on a new method of training',
        'The gain is too small to be reported in a table of results at all',
      ],
      0,
      'Unequal tuning can create apparent improvements. Strong papers tune baselines as carefully as their own method.',
      `baseline: default settings -> 71.2\nours: tuned over 50 configurations -> 75.3`,
    ),
    q(
      undefined,
      'Which is the best check that you really understood a paper\'s key idea?',
      [
        'Writing it in your own words and implementing a small piece',
        'Copying the abstract into your notes without any changes',
        'Counting the number of citations the paper has received',
        'Reading the title again until it feels familiar to you',
      ],
      0,
      'Restating the idea and implementing a part exposes gaps that passive reading hides.',
    ),
    q(
      'Which is better',
      'An identifier for a paper comes from a blog post, with no link. What should you do before citing it?',
      [
        'Search the title on arXiv and confirm the id, authors and year',
        'Cite the id as written, since blogs are always accurate',
        'Change the digits until a page with a similar title appears',
        'Skip the identifier and cite only the name of the blog author',
      ],
      0,
      'Identifiers and titles are easy to garble. Verifying at the source avoids citing the wrong paper.',
    ),
    q(
      undefined,
      'Why read papers in dependency order?',
      [
        'Later papers assume the concepts that earlier ones introduced',
        'Papers published earlier are always more accurate than later ones',
        'Reading order determines the number of citations each paper gets',
        'Journals only accept readers who have followed the full order',
      ],
      0,
      'Preference-optimisation papers assume SFT and RLHF, and attention variants assume the transformer, so order saves confusion.',
    ),
    q(
      undefined,
      'A vendor technical report shows its new model beating competitors on five hand-picked benchmarks. How should you treat it?',
      [
        'As a lead to verify, noting what was left out',
        'As conclusive proof that it is the best model for every task',
        'As worthless, since a company cannot publish any true result',
        'As a peer-reviewed study whose methods have been fully audited',
      ],
      0,
      'Reports describe products with selective comparisons. They help shortlist, and your own task-specific evaluation decides.',
    ),
  ],
};
