import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const hfEcosystem: LessonSource = {
  id: 'aip-hf-ecosystem',
  title: 'The open-model ecosystem: Hugging Face, licences, memory and safe loading',
  level: 'Intermediate',
  summary:
    'How to work with models that other people trained: the Hugging Face Hub and its model cards, the transformers library (tokenizer, model, generate, chat templates), the memory arithmetic that decides what fits on your hardware, quantised loading, licences and their limits, and the supply-chain risk of loading untrusted model files.',
  objectives: [
    'Load a pretrained model and tokenizer, apply a chat template, and generate text with the transformers library',
    'Estimate whether a model fits in memory at a given precision and what quantisation changes',
    'Read a model card and licence, and distinguish open weights from open source',
    'Load models safely, avoiding pickle files from untrusted sources, and pin the revisions you depend on',
  ],
  sections: [
    {
      heading: 'The Hub, model cards and what "open" means',
      paragraphs: [
        'Almost no one trains a large language model from scratch. The working practice is to start from a **pretrained** model released by someone else and adapt or use it, and the **Hugging Face Hub** is where such models, datasets and demos are hosted: each model is a git repository containing the weights (preferably in **safetensors** format), the tokeniser files, a configuration file (`config.json`: layers, hidden size, heads, vocabulary), generation defaults, and a **model card**, a README describing what the model is, how it was trained, how it was evaluated and its limitations. Reading the card and the config is the first step in choosing a model, and the config gives you everything needed for the memory arithmetic of the previous track.',
        'Names carry information. A **base** model (for example "Llama-3.1-8B") is a pretrained next-token predictor: it continues text but does not follow instructions reliably. An **instruct** or **chat** model has been further trained (supervised fine-tuning and preference tuning, the subjects of the next lessons) to follow instructions in a chat format. Suffixes such as `-GGUF`, `-AWQ` and `-GPTQ` mark quantised versions for particular runtimes. For your own fine-tuning you usually start from the **base** model if you have lots of data and a specific style to teach, or from the **instruct** model if you want to adjust behaviour while keeping its chat ability. Size labels (1B, 7B, 70B) are parameter counts, and the number alone does not predict quality: newer small models often match older large ones.',
        '**Licences** deserve attention, because "open" is used loosely. **Open source** in the strict sense (an OSI-approved licence such as Apache-2.0 or MIT) lets you use, modify and redistribute freely. Many popular models are **open weights** with custom licences: you can download and run them, but the licence may restrict certain uses, require attribution or a model-name prefix when you distribute derivatives, limit use above a user-count threshold, or forbid use to train competing models. Datasets have their own licences, and fine-tuning data you scraped may carry restrictions that pass to your model. The practical rule is to read the licence file for any model you ship in a product, to record which model and which revision you used, and to ask a lawyer for anything commercial; this lesson is not legal advice, and the terms of specific models change, so check the current text rather than trusting a summary.',
      ],
    },
    {
      heading: 'Loading, generating and chat templates',
      paragraphs: [
        'The **transformers** library gives a uniform interface across thousands of architectures. The core pattern uses two objects that must come from the **same repository and revision**: an `AutoTokenizer` (text to ids and back) and an `AutoModelForCausalLM` (the transformer with its language-model head). You pass a model id such as `"HuggingFaceTB/SmolLM2-135M-Instruct"` (a small instruct model, useful for experiments on a laptop) and the library downloads and caches the files. Loading options matter: `torch_dtype=torch.bfloat16` (or `float16`) halves memory compared with the default float32, `device_map="auto"` places layers across the available devices, and `revision="..."` pins a commit hash so that a later change to the repository cannot silently alter your results.',
        'For a chat model, **format the conversation with the chat template**, never by hand: `tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)` turns a list of `{"role": ..., "content": ...}` dictionaries into the exact string, with the special tokens, that the model was trained on, and `add_generation_prompt=True` appends the marker that tells the model it is the assistant\'s turn. Then `model.generate(**inputs, max_new_tokens=..., do_sample=True, temperature=..., top_p=...)` produces tokens, which you decode after removing the prompt portion. Generation parameters have consequences: `max_new_tokens` bounds cost and runaway output, greedy decoding (`do_sample=False`) is deterministic and best for extraction or tests, and sampling parameters trade diversity against accuracy as in the GPT lesson. Stop tokens come from the model\'s generation config, and a missing end-of-sequence token is a classic cause of a model that never stops.',
        'The `pipeline("text-generation", model=...)` helper wraps all this in one call and is convenient for demos. For anything you plan to maintain, write the explicit version once, because you will need to control the template, the dtype, the device and the stopping behaviour, and because the explicit code is what you will adapt for fine-tuning. For serving at scale, you will not call `generate` in a loop: the serving track covers engines such as vLLM that batch requests and manage the KV cache, and local runtimes such as llama.cpp and Ollama (not verified in the research for this path) run quantised models on laptops.',
      ],
      code: [
        {
          lang: 'python',
          file: 'load_and_generate.py',
          code: `import torch
from transformers import AutoModelForCausalLM, AutoTokenizer

model_id = "HuggingFaceTB/SmolLM2-135M-Instruct"          # a small instruct model for laptop experiments (check the Hub for current names)
revision = None                                            # in real projects pin a commit hash here so results cannot change under you

tok = AutoTokenizer.from_pretrained(model_id, revision=revision)
model = AutoModelForCausalLM.from_pretrained(
    model_id, revision=revision,
    torch_dtype=torch.bfloat16,                            # half the memory of float32; use float16 if bfloat16 is unsupported
    device_map="auto",                                     # place layers on available devices (needs the accelerate package)
)
model.eval()

n_params = sum(p.numel() for p in model.parameters())
print(f"{n_params/1e6:.0f}M parameters, about {n_params * 2 / 1e9:.2f} GB in bfloat16")   # weights memory = parameters x bytes

messages = [
    {"role": "system", "content": "You answer in one short sentence."},
    {"role": "user", "content": "What is gradient descent?"},
]
# ALWAYS use the model's own chat template instead of building the string by hand
prompt = tok.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
print(prompt)                                              # inspect it: you will see the special tokens and the assistant marker

inputs = tok(prompt, return_tensors="pt", add_special_tokens=False).to(model.device)   # the template already contains special tokens
with torch.no_grad():
    out = model.generate(**inputs, max_new_tokens=60, do_sample=False)                  # greedy: deterministic, good for tests
answer = tok.decode(out[0, inputs["input_ids"].shape[1]:], skip_special_tokens=True)    # drop the prompt tokens
print(answer)

# quantised loading (needs the bitsandbytes package and a CUDA GPU): 4-bit weights, roughly a quarter of the fp16 memory
# from transformers import BitsAndBytesConfig
# q = BitsAndBytesConfig(load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=torch.bfloat16)
# model = AutoModelForCausalLM.from_pretrained(model_id, quantization_config=q, device_map="auto")`,
        },
      ],
      walkthrough: {
        title: 'Will this model fit on my GPU? A worked estimate',
        steps: [
          'You want to run an 8-billion-parameter model for inference on a 24 GB GPU. **Weights:** 8 × 10⁹ parameters × 2 bytes (bfloat16) = 16 GB. That leaves about 8 GB of the card for everything else, before you add a context.',
          '**KV cache:** with 32 layers, 8 KV heads of dimension 128 and a 16-bit cache, each token needs 131,072 bytes. For a single 8,192-token request that is 1.07 GB; for four concurrent requests of that length, 4.3 GB. The total so far is about 20.3 GB.',
          '**Activations and overhead:** the framework, CUDA context and temporary activations typically take another 1 to 2 GB, giving roughly 22 GB. It fits, but with little room, so you cap concurrency or context length, and you test with the real worst case instead of trusting the sum.',
          '**With 4-bit weights:** 8 × 10⁹ × 0.5 bytes = 4 GB (plus a small overhead for quantisation constants). Now there are about 20 GB free, which allows a much longer context or many more concurrent requests. The price is a small quality loss that you should measure on your own task, not assume.',
          '**For fine-tuning,** the same model needs much more memory than inference, because gradients and optimiser states are also stored (the next lessons derive the numbers), which is why parameter-efficient methods such as LoRA matter: they train a tiny set of extra weights on top of the frozen, possibly quantised base.',
          '**Decision.** For a quick local experiment you take the 4-bit version; for a quality-sensitive production service you benchmark both on your evaluation set, and let the measured difference and the GPU cost decide, not the parameter count alone.',
        ],
      },
    },
    {
      heading: 'Safe loading and reproducibility',
      paragraphs: [
        'Model files are code-adjacent artefacts, and loading an untrusted one is a **supply-chain risk**. The older PyTorch checkpoint format (`.bin` or `.pt`) is built on Python\'s `pickle`, which can execute arbitrary code when loaded, so a malicious checkpoint can run commands on your machine the moment you call `torch.load`. The **safetensors** format stores only tensors and a header and cannot execute code, which is why it is the default on the Hub. Prefer safetensors, load only from sources you trust, be wary of any repository that asks you to pass `trust_remote_code=True` (it runs Python from the repository to define a custom architecture, so read that code or pin a reviewed commit first), and scan or sandbox anything you cannot vet. The same caution applies to datasets (which may contain private or malicious content) and to notebooks you download.',
        '**Reproducibility** has three parts: the code, the data and the exact model. Pin library versions in a lock file, record the **model id and the commit hash** of the revision you used, record the dataset version, and fix random seeds. Hubs and model owners can update repositories, and "the same name" can mean different weights next month. For production, mirror the model files into your own storage once you have validated them, so that a deletion or an unannounced change upstream cannot break or alter your service, and keep the licence text alongside.',
        'Finally, **choose models with evidence**, not with leaderboard position alone. Build a small evaluation set from your own task (the evaluation track shows how), run two or three candidates of different sizes through it with your prompts, and compare quality, latency and cost. A small model fine-tuned on your task frequently beats a much larger general model on that task at a fraction of the serving cost, and the way to find out is to measure, which is the theme the rest of the path returns to.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Hugging Face documentation for [transformers](https://huggingface.co/docs/transformers/) and the Hugging Face *LLM Course* are the primary references; the research for this path could not fetch huggingface.co, so treat these as unverified links and check what is current. The `smol-course` repository ([GitHub](https://github.com/huggingface/smol-course), verified to exist: units on supervised fine-tuning, evaluation, preference tuning and vision-language models are released) is a practical walk-through using small models. The safetensors project documents why it replaced pickle, and the OWASP guidance on LLM supply-chain risk (not verified here) covers model and dataset provenance.',
      ],
    },
  ],
  takeaways: [
    'Start from a pretrained model on the Hub, and read its model card and config.json before choosing it.',
    'Base models continue text; instruct or chat models follow instructions in a template; quantised variants target particular runtimes.',
    'Open weights are not the same as open source: read the licence for any model or dataset you ship, and record the revision you used.',
    'Use the matching tokenizer and the model\'s own chat template, and pin the revision by commit hash.',
    'Memory for inference is weights plus KV cache plus overhead; quantisation shrinks weights at a quality cost you must measure.',
    'Prefer safetensors, avoid pickle checkpoints and trust_remote_code from untrusted sources, and mirror validated models into your own storage.',
  ],
  recall: [
    {
      prompt: 'What is the difference between a base model and an instruct model?',
      answer: 'A base model is a pretrained next-token predictor that continues text; an instruct or chat model has been further tuned (SFT and preference tuning) to follow instructions in a chat template.',
    },
    {
      prompt: 'Why should you use tokenizer.apply_chat_template instead of building the prompt yourself?',
      answer: 'It produces the exact format, with the right special tokens and the assistant marker, that the model was trained on. A hand-built format degrades behaviour.',
    },
    {
      prompt: 'How much memory do the weights of a 7B model need in bfloat16 and in 4-bit?',
      answer: 'About 14 GB in bfloat16 (2 bytes per parameter) and about 3.5 GB in 4-bit (about 0.5 bytes per parameter), plus overhead.',
    },
    {
      prompt: 'Why is loading a .bin or .pt checkpoint from an untrusted source risky?',
      answer: 'Those files use pickle, which can execute arbitrary code on load. Safetensors stores only tensors and cannot execute code.',
    },
    {
      prompt: 'What should you record to make a model-based result reproducible?',
      answer: 'The model id and commit hash, the tokenizer version, library versions, the dataset version and the random seeds.',
    },
  ],
  exercises: [
    {
      title: 'Choose, load and check a model',
      prompt:
        '(1) Pick two small instruct models of different sizes from the Hub and read their cards and licences; write down the licence type, the context length and the number of parameters for each. (2) Load both in bfloat16, generate answers to the same ten prompts with greedy decoding and a fixed chat template, and measure tokens per second and peak memory. (3) Show what happens if you format the prompt by hand without the template. (4) Write a function `fits(params, layers, kv_heads, head_dim, ctx, concurrent, gpu_gb, bytes_w=2, bytes_kv=2)` that returns the estimated memory and whether it fits with 15% headroom. (5) List the files of each repository, and say whether it ships safetensors.',
      hints: [
        'Use time.perf_counter around generate, and torch.cuda.max_memory_allocated on a GPU or psutil on CPU.',
        'Compare the output of the template and hand-built prompts on the same question.',
        'Memory = weights + KV cache + 1 to 2 GB overhead; check against the headroom.',
        'huggingface_hub.list_repo_files gives the file list.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'fits.py',
          code: `def fits(params, layers, kv_heads, head_dim, ctx, concurrent, gpu_gb, bytes_w=2, bytes_kv=2, overhead_gb=1.5, headroom=0.15):
    weights = params * bytes_w
    kv = 2 * layers * kv_heads * head_dim * bytes_kv * ctx * concurrent
    total_gb = (weights + kv) / 1e9 + overhead_gb
    return round(total_gb, 1), total_gb <= gpu_gb * (1 - headroom)

# an 8B-class model on a 24 GB GPU, 8k context
print(fits(8e9, 32, 8, 128, ctx=8192, concurrent=1, gpu_gb=24))                # (about 18.6, True)
print(fits(8e9, 32, 8, 128, ctx=8192, concurrent=4, gpu_gb=24))                # (about 21.8, False: over 85% of the card)
print(fits(8e9, 32, 8, 128, ctx=8192, concurrent=4, gpu_gb=24, bytes_w=0.5))   # 4-bit weights: fits comfortably

from huggingface_hub import list_repo_files
print([f for f in list_repo_files("HuggingFaceTB/SmolLM2-135M-Instruct") if f.endswith((".safetensors", ".bin"))])`,
        },
      ],
      explanation:
        'The estimate adds weights, cache and overhead and compares them with the usable fraction of the card, showing that concurrency and context length, not only the parameter count, decide feasibility, and that 4-bit weights free most of the memory for the cache.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A script that loads two small open models, generates with the proper chat template, measures speed and memory, and a memory-fit calculator validated against the numbers you actually observe.',
    minutes: 75,
    steps: [
      'Choose two small instruct models, record their licences and configs in a table, and load both with pinned revisions.',
      'Generate with the chat template and greedy decoding for ten prompts of your choice. Save the outputs, tokens per second and peak memory.',
      'Reformat one prompt without the template and compare the answers. Write two sentences on what changed.',
      'Implement the `fits` calculator, test it against the measured memory of your two models (weights plus a short KV cache), and report the error.',
      'Check each repository for pickle checkpoints and for custom code requirements, and write a short note on which you would allow in production and why.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Roughly how much memory do the weights of a 7-billion-parameter model need in bfloat16?',
      [
        'About 14 GB',
        'About 7 GB',
        'About 28 GB',
        'About 3.5 GB',
      ],
      0,
      'bfloat16 uses 2 bytes per parameter: 7 × 10⁹ × 2 = 14 GB. Float32 would be 28 GB and 4-bit about 3.5 GB.',
      `params = 7e9\nbytes_per_param = 2   # bfloat16\nprint(params * bytes_per_param / 1e9)`,
    ),
    q(
      undefined,
      'Why should you pass a chat template to generate rather than concatenating role names yourself?',
      [
        'The model was trained on one exact format with specific special tokens',
        'The template shortens the prompt so that fewer tokens are billed for it',
        'The template lowers the temperature so that the answer is more accurate',
        'The library refuses to run generate if the prompt contains a colon',
      ],
      0,
      'Chat models learn the structure of their template, so any other format leaves them out of distribution and degrades answers.',
    ),
    q(
      'Spot the bug',
      'A pipeline works today, but next month its outputs change although nothing in your code changed. What is the likely cause?',
      [
        'The model was loaded without pinning a revision, and the repository changed',
        'The generate function uses a timer that changes the temperature over time',
        'The tokenizer forgets its vocabulary after it has been loaded for some days',
        'The GPU drivers rewrite the model weights while they are stored in memory',
      ],
      0,
      'Hub repositories can change. Pin the commit hash (and ideally mirror the files) so the weights you validated are the weights you serve.',
      `model = AutoModelForCausalLM.from_pretrained("some-org/some-model")   # no revision`,
    ),
    q(
      'Which is better',
      'A repository asks you to load its model with trust_remote_code=True. What is the safest approach?',
      [
        'Read the custom code and pin a reviewed commit before running it',
        'Run it as it is, since a popular model must have been checked already',
        'Disable the firewall so that the download of the code is not blocked',
        'Rename the repository locally so that the library does not run the code',
      ],
      0,
      'That flag executes Python from the repository. Review it, pin the commit, and prefer architectures that are built into the library.',
    ),
    q(
      undefined,
      'Which statement about "open weights" models is correct?',
      [
        'You can download them, but the licence may restrict some uses',
        'They are always released under an OSI-approved open-source licence',
        'They can be used for any purpose without reading the licence at all',
        'They contain the full training data that the model was trained on',
      ],
      0,
      'Open weights means the weights are available. Licences vary and may restrict use, require attribution, or limit redistribution, so read them.',
    ),
    q(
      undefined,
      'Why is the safetensors format preferred to pickle-based checkpoints?',
      [
        'It stores only tensors and cannot execute code when loaded',
        'It compresses the weights to a quarter of their normal size',
        'It makes the model run faster on every kind of hardware',
        'It encrypts the weights so that nobody can copy the model',
      ],
      0,
      'Pickle can run arbitrary code during loading. Safetensors is a plain tensor container with a header, so loading it is safe by construction.',
    ),
  ],
};
