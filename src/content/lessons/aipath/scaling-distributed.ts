import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const scalingDistributed: LessonSource = {
  id: 'aip-scaling-distributed',
  title: 'Scaling laws, data and distributed training (an optional deep dive)',
  level: 'Advanced',
  summary:
    'What happens when training no longer fits on one GPU: scaling laws and compute-optimal training, why data quality and deduplication matter, the memory budget of training (16 bytes per parameter with Adam), data parallelism, ZeRO and FSDP sharding, tensor and pipeline parallelism, activation checkpointing and mixed precision, and the honest advice that most teams should not pretrain.',
  objectives: [
    'State what scaling laws say and use the 6ND rule and the tokens-per-parameter rule of thumb for budgeting',
    'Explain the importance of data quality, deduplication and mixing in pretraining',
    'Compute the memory needed to train a model, and explain how DDP, ZeRO/FSDP, tensor and pipeline parallelism address it',
    'Decide when pretraining or full fine-tuning is justified, and when to adapt an existing model instead',
  ],
  sections: [
    {
      heading: 'Scaling laws and compute budgets',
      paragraphs: [
        'One of the most useful empirical findings in the field is that **loss falls predictably as a power law** in the three things you can scale: the number of model **parameters** `N`, the number of training **tokens** `D`, and the **compute** `C`. Plot validation loss against any of them on log-log axes and you get a nearly straight line over many orders of magnitude (Kaplan and colleagues, 2020, from memory). This predictability is why labs can train small models, fit the curve, and forecast how a model 100 times larger will perform, before spending millions on the run. It also means progress is steady rather than sudden along these axes, even though specific capabilities can appear to "emerge" at particular scales on particular benchmarks (a pattern that some argue is partly an artefact of how the benchmarks are scored).',
        'For budgeting, two rules of thumb are standard. **Training compute is about `6 · N · D` floating-point operations**: roughly 2 per parameter per token for the forward pass and 4 for the backward pass. And the **Chinchilla** analysis (Hoffmann and colleagues, 2022, from memory, unverified here) found that for a fixed compute budget the best loss comes from scaling parameters and tokens **together**, at roughly **20 training tokens per parameter**: many earlier large models were undertrained, with too many parameters for the data they saw. A 7-billion-parameter model would then be compute-optimal at around 140 billion tokens. Treat 20 as an approximate rule, not a law: the exact ratio depends on the data and the fitting method.',
        'Compute-optimal for a fixed *training* budget is not what you want when a model will be **served** to many users. Inference cost grows with parameters, so a smaller model trained on **far more tokens than Chinchilla suggests** (overtraining) costs more to train but less to run for the same quality, and modern open models are often trained on hundreds of times more tokens per parameter than the 20 rule. The right framing for a product is total cost: training plus serving over the model\'s lifetime, at a target quality. Also bear in mind that scaling laws describe **pretraining loss**, not downstream usefulness, which depends on data mix, post-training (SFT, preference tuning, RL) and the application.',
      ],
    },
    {
      heading: 'Data: the quiet driver of quality',
      paragraphs: [
        'Pretraining data is a large part of what separates one model from another at the same size. Raw web crawls are mostly low-quality: boilerplate, spam, duplicated pages, machine-generated text, broken encodings, adult or toxic content, and personal data. A pretraining pipeline therefore **filters** (language identification, heuristic quality rules, classifier-based quality scoring that keeps text resembling known good sources), **deduplicates** (exact and near-duplicate removal with techniques such as MinHash), **removes sensitive material** (PII scrubbing, content filters), **decontaminates** (removing text that appears in evaluation benchmarks, which otherwise inflates scores), and **mixes** sources in chosen proportions (web text, code, books, scientific papers, mathematics, multilingual data), often changing the mix over training, with higher-quality data late. Public reports from open-model builders consistently find that careful filtering and deduplication improve results more than adding raw volume.',
        'Duplicates deserve a particular mention. Repeated documents make the model **memorise** them, inflating apparent quality on contaminated benchmarks, increasing verbatim regurgitation of training text (a privacy and copyright concern), and wasting compute. Repeating the **whole dataset** for a few epochs is acceptable, but repeating subsets many times degrades results. And **tokeniser and data are coupled**: the tokeniser is trained on a sample of the data, so a language that is rare in the sample is tokenised inefficiently and underrepresented in training, which is the root of weak performance for many Indian languages in general-purpose models and a reason that Indic-language efforts invest in data collection and tokeniser design (an observation from general knowledge, not from the research for this path).',
        'The lesson for practitioners who are **not** pretraining is the same one: for fine-tuning and for retrieval, **data quality is the lever**. Small, clean, deduplicated, well-labelled datasets outperform large messy ones, and the filtering and deduplication ideas above apply directly to your fine-tuning data and your retrieval corpus.',
      ],
    },
    {
      heading: 'The memory budget of training and how to split it',
      paragraphs: [
        'Training a model needs far more memory than serving it. With **mixed-precision** training and the **Adam** optimiser, each parameter requires: the **weight** in 16-bit (2 bytes), its **gradient** in 16-bit (2 bytes), a **master copy** of the weight in 32-bit (4 bytes), and Adam\'s two **moment estimates** in 32-bit (4 + 4 bytes), a total of **16 bytes per parameter**. A 7-billion-parameter model therefore needs about `7 × 10⁹ × 16 = 112 GB` before **activations** (the intermediate values saved for the backward pass, which grow with batch size, sequence length and depth). No single GPU holds that, so training is split across devices, and there are several complementary ways to split.',
        '**Data parallelism (DDP)** puts a full copy of the model on each GPU, gives each a different slice of the batch, and **averages the gradients** across GPUs (an all-reduce) every step. It scales throughput almost linearly but replicates the 16 bytes per parameter on every device, so it only works if the model fits on one. **ZeRO** (Zero Redundancy Optimizer, as implemented in DeepSpeed) and PyTorch\'s **FSDP** (Fully Sharded Data Parallel) remove that redundancy by **sharding** the optimiser states (stage 1), the gradients (stage 2) and finally the parameters themselves (stage 3) across the data-parallel GPUs, gathering the parameters of a layer just in time for its computation and releasing them afterwards. With `P` GPUs the per-GPU state falls toward `16 / P` bytes per parameter, at the price of extra communication. This is the workhorse for fine-tuning and mid-size pretraining.',
        '**Tensor parallelism** splits individual weight matrices across GPUs (each computes part of a matrix multiplication, then results are combined), which suits the very large layers of a big transformer and needs fast interconnects (usually within one node). **Pipeline parallelism** assigns consecutive groups of layers to different GPUs and streams micro-batches through them, with the overhead of **pipeline bubbles** where GPUs idle. Large pretraining runs combine all of these (the "3D parallelism" of data, tensor and pipeline, plus sharding, and expert parallelism for mixture-of-experts models), with careful placement according to the network topology. Other memory levers are **activation checkpointing** (recompute some activations in the backward pass instead of storing them, trading about 30% more compute for far less memory), **mixed precision** with bfloat16 or float8 where supported, **gradient accumulation**, and **offloading** to CPU memory or disk (slow but possible).',
      ],
      code: [
        {
          lang: 'python',
          file: 'training_budget.py',
          code: `GB = 1e9


def training_memory_gb(n_params, shards=1, zero_stage=0):
    """Mixed precision + Adam: fp16 weight (2) + fp16 grad (2) + fp32 master weight (4) + Adam m (4) + Adam v (4) bytes per parameter.
    ZeRO stage 1 shards the optimiser states (12 bytes), stage 2 also the gradients (2), stage 3 also the weights (2). Activations excluded."""
    weight, grad, opt = 2, 2, 12
    if zero_stage >= 1: opt /= shards
    if zero_stage >= 2: grad /= shards
    if zero_stage >= 3: weight /= shards
    return n_params * (weight + grad + opt) / GB

N = 7e9
print("no sharding        :", training_memory_gb(N), "GB per GPU")                         # 112 GB: does not fit on an 80 GB card
for stage in (1, 2, 3):
    print(f"ZeRO stage {stage} over 8 GPUs:", round(training_memory_gb(N, 8, stage), 1), "GB per GPU")   # 38.5, 24.5, 14.0 (before activations)

def train_flops(n_params, tokens): return 6 * n_params * tokens
def gpu_days(flops, flops_per_gpu_per_s=2e14, n_gpus=1, utilisation=0.4):
    return flops / (flops_per_gpu_per_s * utilisation * n_gpus) / 86400

tokens = 20 * N                                                                          # Chinchilla-style: about 20 tokens per parameter
f = train_flops(N, tokens)
print(f"7B on {tokens/1e9:.0f}B tokens: {f:.2e} FLOPs, about {gpu_days(f):,.0f} GPU-days, {gpu_days(f, n_gpus=512):.1f} days on 512 GPUs")
print("overtrained on 2T tokens:", f"{train_flops(N, 2e12):.2e} FLOPs")                  # a smaller model trained much longer is cheaper to serve

# fine-tuning with LoRA keeps the frozen weights (2 bytes) and trains ~1% of the parameters: far less state to hold
lora_params = 0.01 * N
lora_mem = N * 2 / GB + lora_params * 16 / GB
print("LoRA on 7B:", round(lora_mem, 1), "GB plus activations")                          # about 16 GB`,
        },
      ],
      walkthrough: {
        title: 'Can we train a 7B model on 8 GPUs with 80 GB each?',
        steps: [
          '**Budget.** 7 × 10⁹ parameters × 16 bytes = 112 GB of weights, gradients and optimiser state, without activations. Plain data parallelism needs all 112 GB on every GPU, so it fails on an 80 GB card.',
          '**Shard the optimiser state (ZeRO-1).** The 12 bytes of optimiser state per parameter is spread across 8 GPUs, so each holds `12/8 = 1.5` bytes. Per GPU: 2 (weights) + 2 (gradients) + 1.5 = 5.5 bytes per parameter, or 38.5 GB. That fits, with 41 GB left for activations.',
          '**Add gradient and parameter sharding (ZeRO-2/3, FSDP).** With everything sharded, the persistent state falls to `16/8 = 2` bytes per parameter, 14 GB, leaving most of the card for activations and larger batches, at the price of gathering each layer\'s parameters over the network every step.',
          '**Activations.** For a long sequence and a big batch, activations can exceed the model state. Activation checkpointing stores only some layers\' activations and recomputes the rest during the backward pass, reducing activation memory several-fold for about a third more compute. You then choose the micro-batch size that fits, and use gradient accumulation to reach the global batch.',
          '**Time.** Training this model compute-optimally on 140 billion tokens takes `6 × 7×10⁹ × 1.4×10¹¹ ≈ 5.9×10²¹` FLOPs. At a realistic 40% utilisation of a GPU with a peak near 2×10¹⁴ FLOPs per second, that is about 850 GPU-days, or 106 days on 8 GPUs, about 1.7 days on 512. So 8 GPUs fits the memory but not the schedule, and **fine-tuning** (millions to billions of tokens) is the feasible use of such a cluster.',
          '**Decision.** The honest conclusion for most teams is not to pretrain: adapt an existing open model with LoRA or full fine-tuning on a few GPUs, use retrieval for knowledge, and reserve pretraining for organisations with a clear reason (a new language or domain at scale, a data advantage, or a research mission) and the budget and expertise to match.',
        ],
      },
    },
    {
      heading: 'Should you pretrain? Honest guidance',
      paragraphs: [
        'The Hugging Face *Smol Training Playbook* (a free web book, seen only through a search summary in the research for this path) argues that most teams should not pretrain, and the arithmetic above supports it: pretraining a competitive model needs billions of dollars of compute at the frontier and still millions for useful small models, plus a data-engineering and infrastructure team, and a long list of ways to waste the run (instabilities, bugs found late, data problems). The cases where it is reasonable are narrow: a **domain or language** poorly covered by existing models where you can assemble large amounts of data (some Indic-language efforts), a **research** goal, a need for **control over the training data** for legal or safety reasons, or a very **small** model for a specific on-device task where the whole run is cheap.',
        'What you should take from this lesson regardless is the **vocabulary and the arithmetic**: you can now read a model release ("7B parameters, 2T tokens, 8B-active MoE") and judge it, estimate what fine-tuning will need on your hardware, understand why serving memory differs from training memory, and talk about the parallelism strategies in an interview. CS336 (Stanford, *Language Modeling from Scratch*) has public assignments covering exactly this ground, including systems, scaling and data (the repositories were verified to exist), and the Hugging Face *Ultra-Scale Playbook* covers parallelism in depth (seen through a search summary only). For hands-on work, **nanochat** (verified in the research for this path) trains a GPT-2-class model for roughly 2 hours on 8 H100 GPUs at a cost its README gives as about \$48, which makes the full pipeline concrete without a research-lab budget.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Stanford CS336\'s GitHub organisation ([github.com/stanford-cs336](https://github.com/stanford-cs336), verified: five assignments on basics, systems, scaling laws, data and alignment) is the most complete free treatment. The scaling-law papers (Kaplan and colleagues, 2020; Hoffmann and colleagues, 2022) and the ZeRO paper (Rajbhandari and colleagues, 2019) are the primary sources, quoted here from memory and not verified. The PyTorch documentation for [FSDP](https://pytorch.org/docs/stable/fsdp.html) and the DeepSpeed documentation cover the tooling. The Hugging Face playbooks were identified only through search summaries, so check that they are still current.',
      ],
    },
  ],
  takeaways: [
    'Loss falls as a power law in parameters, data and compute, which makes large runs forecastable from small ones.',
    'Budget with 6·N·D FLOPs; the Chinchilla rule of thumb is about 20 tokens per parameter, though serving cost often favours overtraining smaller models.',
    'Data quality (filtering, deduplication, decontamination, mixing) drives quality as much as volume, and the same holds for fine-tuning and retrieval data.',
    'Training memory is about 16 bytes per parameter with mixed precision and Adam, before activations: 112 GB for 7B.',
    'DDP replicates the model; ZeRO and FSDP shard optimiser state, gradients and parameters; tensor and pipeline parallelism split layers across devices.',
    'Most teams should adapt an existing model instead of pretraining; know the arithmetic so that you can judge releases and plan fine-tuning.',
  ],
  recall: [
    {
      prompt: 'What is the rule of thumb for training compute?',
      answer: 'About 6·N·D floating-point operations for N parameters and D training tokens (2 per parameter per token forward, 4 backward).',
    },
    {
      prompt: 'How much memory does training need per parameter with mixed precision and Adam?',
      answer: 'About 16 bytes: 2 (fp16 weight) + 2 (fp16 gradient) + 4 (fp32 master weight) + 4 + 4 (Adam moments), before activations.',
    },
    {
      prompt: 'What do ZeRO stages 1, 2 and 3 shard?',
      answer: 'Stage 1 shards the optimiser states, stage 2 also the gradients, and stage 3 also the parameters themselves, across the data-parallel GPUs.',
    },
    {
      prompt: 'Why might a lab train a smaller model on far more tokens than Chinchilla suggests?',
      answer: 'Inference cost depends on model size, so overtraining a smaller model costs more to train but is cheaper to serve for the same quality.',
    },
    {
      prompt: 'Why is deduplication important in pretraining data?',
      answer: 'Duplicates cause memorisation, inflate benchmark scores through contamination, increase verbatim regurgitation of training text, and waste compute.',
    },
  ],
  exercises: [
    {
      title: 'Budget a training run and a fine-tune',
      prompt:
        '(1) Extend the `training_memory_gb` function to include activations using a rough estimate and an option for checkpointing, and tabulate the memory per GPU for 1B, 7B and 70B models over 8 and 64 GPUs at each ZeRO stage. (2) For the same models compute the training FLOPs for 20 tokens per parameter and for 200 tokens per parameter, and the GPU-days at 40% utilisation. (3) Compute the memory for LoRA and QLoRA fine-tuning of the 7B and 70B models and say which GPU fits each. (4) Write a one-paragraph recommendation for a startup that wants "its own model" for customer support in Hindi, using these numbers.',
      hints: [
        'For activation memory a crude rule is proportional to layers × batch × sequence × hidden × bytes × a constant of around 10 to 30; label it as a rough estimate.',
        'QLoRA stores frozen weights in about 0.5 bytes per parameter.',
        'A 70B model in fp16 is 140 GB of weights alone: it needs multiple GPUs even for inference, and 4-bit brings it to about 35 GB.',
        'The recommendation should consider fine-tuning an existing multilingual model and retrieval before any pretraining.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'budget_table.py',
          code: `GB = 1e9
def state_gb(N, P, stage):
    w, g, o = 2, 2, 12
    if stage >= 1: o /= P
    if stage >= 2: g /= P
    if stage >= 3: w /= P
    return N * (w + g + o) / GB

for N in (1e9, 7e9, 70e9):
    for P in (8, 64):
        print(f"{N/1e9:>4.0f}B on {P:>2} GPUs:", [round(state_gb(N, P, s), 1) for s in (0, 1, 2, 3)], "GB per GPU (stages 0-3, no activations)")

def flops(N, tokens_per_param): return 6 * N * N * tokens_per_param
for N in (1e9, 7e9, 70e9):
    for t in (20, 200):
        f = flops(N, t); days = f / (2e14 * 0.4) / 86400
        print(f"{N/1e9:.0f}B @ {t} tok/param: {f:.1e} FLOPs, {days:,.0f} GPU-days")

def lora_gb(N, bytes_weight=2.0, frac=0.01): return N * bytes_weight / GB + N * frac * 16 / GB
for N in (7e9, 70e9):
    print(f"{N/1e9:.0f}B LoRA fp16: {lora_gb(N):.0f} GB;  QLoRA 4-bit: {lora_gb(N, 0.5):.0f} GB (plus activations)")

# recommendation for the Hindi support startup (based on the numbers above):
# pretraining even a 1B model on 200B tokens needs thousands of GPU-days plus data engineering: out of reach and unnecessary.
# Instead: start from an open multilingual instruct model, add retrieval over support articles for knowledge, collect a few thousand
# real Hindi tickets for SFT with LoRA on one 24-48 GB GPU, measure against a prompted baseline, and check token costs for Hindi.`,
        },
      ],
      explanation:
        'The table shows that sharding is needed beyond a few billion parameters, that even a 7B pretraining run is a very large compute commitment, and that adapter-based fine-tuning fits on one GPU. The recommendation follows: adapt an existing model with retrieval and a small tuned adapter, and measure tokenisation cost for the language.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A budget calculator for training memory, compute and fine-tuning memory across model sizes and GPU counts, validated against one real measurement, and a written recommendation for a team deciding whether to pretrain.',
    minutes: 80,
    steps: [
      'Implement the training-memory function with the ZeRO stages and an activation estimate, and a FLOPs and GPU-days function with utilisation as a parameter.',
      'Produce the table for 1B, 7B and 70B over 8 and 64 GPUs, and mark which cells fit on 40 GB and 80 GB cards.',
      'Measure the real memory of fine-tuning a small model (for example 135M to 360M parameters) with AdamW in your environment and compare it with the formula, explaining the gap.',
      'Run a short fine-tune with DDP or FSDP across two processes if you have two devices (or two CPU processes as a functional test), and confirm that gradients are averaged by checking that the weights stay identical across ranks.',
      'Write the one-page recommendation for a team that wants "its own model", covering when pretraining, full fine-tuning, LoRA and retrieval are each justified, with the numbers from your table.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Roughly how much memory do weights, gradients and Adam states need for a 7-billion-parameter model in mixed precision, before activations?',
      [
        'About 112 GB',
        'About 14 GB',
        'About 28 GB',
        'About 56 GB',
      ],
      0,
      '16 bytes per parameter: 2 + 2 + 4 + 4 + 4. For 7 × 10⁹ parameters that is 112 GB, which is why training needs sharding.',
      `N = 7e9\nbytes_per_param = 2 + 2 + 4 + 4 + 4\nprint(N * bytes_per_param / 1e9)`,
    ),
    q(
      undefined,
      'What does plain data parallelism (DDP) replicate on every GPU?',
      [
        'The whole model, with its gradients and optimiser states',
        'Only the data batch, with the model split across the devices',
        'Only the optimiser states, with the weights kept on one device',
        'Only the activations, with the weights kept on the CPU',
      ],
      0,
      'DDP keeps a full model copy per GPU and averages gradients, which is why it needs the model to fit on one device and why ZeRO and FSDP exist.',
    ),
    q(
      'Which is better',
      'A team wants a customer-support model for a language that general models handle poorly. What is the most sensible first approach?',
      [
        'Fine-tune an existing multilingual model with LoRA and add retrieval',
        'Pretrain a new model from scratch, since existing models cannot be adapted',
        'Train only a new tokeniser and leave the model unchanged for inference',
        'Buy more GPUs first, and decide what to train after they have arrived',
      ],
      0,
      'Adapting an existing model is far cheaper and usually good enough. Pretraining needs enormous compute, data and expertise, and is justified only in narrow cases.',
    ),
    q(
      'Spot the bug',
      'A training job on one 80 GB GPU for a 7B model runs out of memory immediately, though the weights are only 14 GB. What was forgotten?',
      [
        'Gradients and Adam states add about 98 GB more, before activations',
        'The weights should be stored in float64 so that they use less memory',
        'The tokenizer vocabulary is stored once per layer of the whole model',
        'The GPU reserves most of its memory for the display of the training logs',
      ],
      0,
      'Training holds about 16 bytes per parameter (112 GB for 7B), not 2. Use sharding, LoRA or a smaller model.',
      `weights_gb = 7e9 * 2 / 1e9     # 14 GB: budgeted as if this were inference`,
    ),
    q(
      undefined,
      'Why do labs often train smaller models on far more tokens than the Chinchilla rule suggests?',
      [
        'Serving cost follows model size, so a longer-trained small model is cheaper',
        'The Chinchilla rule is wrong, and larger models always need fewer tokens',
        'Tokens are cheaper than parameters, so there is no reason to limit them',
        'Small models cannot overfit, so more data always helps without any limit',
      ],
      0,
      'Compute-optimal minimises training cost for a quality target. When serving dominates the lifetime cost, extra training of a smaller model pays back.',
    ),
    q(
      undefined,
      'What does ZeRO stage 3 (or FSDP full sharding) shard across GPUs?',
      [
        'Optimiser states, gradients and the parameters themselves',
        'Only the optimiser states, leaving gradients and weights replicated',
        'Only the training data, leaving the whole model on every device',
        'Only the activations, leaving the optimiser on the first device',
      ],
      0,
      'Stage 3 removes all replication of model state: each GPU holds a shard and gathers layers\' parameters just in time for computation.',
    ),
  ],
};
