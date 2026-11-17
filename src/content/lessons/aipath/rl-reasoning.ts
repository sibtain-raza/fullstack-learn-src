import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const rlReasoning: LessonSource = {
  id: 'aip-rl-reasoning',
  title: 'Reasoning models: test-time compute, verifiable rewards and GRPO',
  level: 'Advanced',
  summary:
    'How models learn to think before answering: chain-of-thought and spending more computation at inference (self-consistency, best-of-n with a verifier), reinforcement learning with verifiable rewards such as correct maths answers or passing tests, GRPO with its group-relative advantage and no value network, distillation of reasoning traces into small models, and the practical limits and cost of reasoning models.',
  objectives: [
    'Explain test-time compute, chain-of-thought, self-consistency and best-of-n sampling with a verifier',
    'Describe reinforcement learning with verifiable rewards and why it needs no human preference labels',
    'Compute GRPO group-relative advantages and explain the role of the KL penalty and clipping',
    'Weigh the benefits and costs of reasoning models, including tokens, latency and distillation',
  ],
  sections: [
    {
      heading: 'Spending more computation at inference',
      paragraphs: [
        'A standard language model spends the same computation on every token, so a hard multi-step problem gets no more effort than a greeting. **Chain-of-thought** (CoT) changes that by letting the model write out intermediate steps before the final answer: each generated step becomes context for the next, so the model can break a problem down, check partial results and carry state it could not hold in a single forward pass. Simply asking for step-by-step reasoning improves accuracy on arithmetic, logic and multi-hop questions, and the key idea behind **reasoning models** is that this behaviour can be **trained**, not only prompted, and that more thinking tokens can be traded for better answers. This is **test-time (inference-time) compute scaling**: a new axis, beside parameters and training data, along which quality can be bought with computation.',
        'Even without special training, several methods spend extra inference compute productively. **Self-consistency** samples several independent reasoning chains at a nonzero temperature and takes the **majority vote** over their final answers: errors in individual chains tend to be scattered while correct answers agree, so accuracy on problems with a checkable final answer rises with the number of samples (with diminishing returns). **Best-of-n** samples `n` candidates and picks the best according to a **verifier** or scorer: a unit test suite for code, an exact-match check for a numeric answer, or a learned reward model for open-ended tasks. The quality ceiling is set by the verifier: a weak or gameable verifier (an LLM judge that prefers confident prose) selects confident wrong answers. **Search** variants (tree-of-thoughts, beam search over reasoning steps with a step-level scorer) generalise the idea. All of them multiply cost by `n` or more, which is why they are used for hard queries and offline jobs more than for chat.',
        'The cost side is real and often under-appreciated. Reasoning models may emit **thousands of thinking tokens** before a short answer, and you pay for those tokens in money and latency; some providers hide them but still bill for them, and some expose a budget parameter. A simple question can cost ten times more than with a non-reasoning model for no benefit, so route by difficulty: use a fast model for easy requests and a reasoning model only when needed. And remember that a reasoning trace is **not guaranteed to be a faithful account** of how the model reached its answer: it can be plausible and wrong, or reach the right answer by a different route, so do not treat it as an audit log.',
      ],
    },
    {
      heading: 'Reinforcement learning with verifiable rewards, and GRPO',
      paragraphs: [
        'Preference tuning needs a learned reward model or human labels. For some tasks the reward can be computed **exactly by a program**: a maths problem has a known numeric answer, code can be run against unit tests, a formatted output can be validated against a schema, a puzzle can be checked. **Reinforcement learning with verifiable rewards** (RLVR) exploits this. The model generates one or more complete responses (including its reasoning) to each prompt, a **verifier** assigns a reward (1 if the final answer is correct and well formatted, 0 otherwise, perhaps with small bonuses for format), and the policy is updated to make rewarded behaviour more likely. There is no reward model to hack (though the verifier can still be exploited, for instance by output formats that pass a weak check) and no human labels. Published reports of reasoning models such as DeepSeek-R1 describe training of this kind producing long chains of thought, self-checking and backtracking, without those behaviours being demonstrated in the data (this is from memory and summaries, not read in the research for this path, so confirm against the paper). Raschka\'s *reasoning-from-scratch* repository (verified to exist) covers inference-time scaling, GRPO and distillation with runnable code.',
        '**GRPO** (Group Relative Policy Optimisation) is a simple policy-gradient method used in this setting. PPO needs a **value network** to estimate how good a state is, which is as large as the policy and hard to train. GRPO removes it by using the **group** as the baseline: for each prompt, sample a group of `G` responses (say 8 or 16), compute each reward `rᵢ`, and define the **advantage** of response `i` as its reward standardised within the group, **`Aᵢ = (rᵢ − mean(r)) / std(r)`**. A response that did better than its siblings gets a positive advantage, and one that did worse gets a negative one; if all responses in a group get the same reward (all right or all wrong) the advantages are zero and that prompt contributes no learning signal, which is why prompt difficulty should be matched to the model. The policy loss then raises the probability of tokens in responses with positive advantage and lowers it for negative advantage, using the same **clipped probability ratio** as PPO to prevent large destructive updates, plus a **KL penalty** to a reference model to keep the policy from drifting.',
        'The pieces fit together in a loop: sample groups of responses from the current policy, verify them, compute group-relative advantages, take a few gradient steps with the clipped objective and the KL term, and repeat. The practical difficulties are the ones you would expect. **Generation dominates the cost** (sampling many long responses per prompt), so efficient inference engines are part of the training stack. **Reward design** matters: a correctness-only reward gives a sparse signal on hard problems, while adding rewards for format can be gamed (the model learns the format without the reasoning). **Length** tends to grow, partly by genuine benefit and partly by artefact, and some methods correct for length bias in the loss. **Prompt selection** (a curriculum of problems the model solves sometimes, not always and not never) is a large part of what makes training efficient. And evaluation must use held-out problems, since RL on a fixed set can overfit it.',
      ],
      code: [
        {
          lang: 'python',
          file: 'grpo_bits.py',
          code: `import re
import numpy as np


# --- a verifiable reward: answer must be correct AND in the required format ----------------------
def reward(completion: str, expected: int) -> float:
    """1.0 if the text contains '#### <integer>' and it equals the expected answer, else 0.0."""
    m = re.search(r"####\\s*(-?\\d+)\\s*$", completion.strip())
    return 1.0 if m and int(m.group(1)) == expected else 0.0

print(reward("12 + 5 = 17. #### 17", 17), reward("The answer is 17", 17), reward("... #### 16", 17))   # 1.0 0.0 0.0


# --- group-relative advantages: no value network, the group is the baseline ---------------------
def grpo_advantages(rewards, eps=1e-6):
    r = np.asarray(rewards, dtype=float)
    return (r - r.mean()) / (r.std() + eps)                  # standardise within the group of samples for ONE prompt

print(grpo_advantages([1, 0, 0, 1]))                        # [ 1. -1. -1.  1.]
print(grpo_advantages([1, 1, 1, 1]))                        # all zeros: nothing to learn from this prompt
print(grpo_advantages([0, 0, 0, 1]).round(2))               # one success among failures: large positive advantage for it


# --- self-consistency (majority vote) and best-of-n ------------------------------------------------
from collections import Counter
def majority_vote(answers):
    return Counter(answers).most_common(1)[0][0]

def best_of_n(candidates, verifier):
    scored = [(verifier(c), c) for c in candidates]
    return max(scored, key=lambda t: t[0])[1]

print(majority_vote([17, 16, 17, 17, 21]))                   # 17: scattered errors are outvoted


# --- the clipped policy-gradient term for one token (PPO/GRPO style) -----------------------------
def clipped_term(logp_new, logp_old, advantage, eps=0.2):
    ratio = np.exp(logp_new - logp_old)                      # how much more/less likely the token became
    return min(ratio * advantage, np.clip(ratio, 1 - eps, 1 + eps) * advantage)   # the clip removes the incentive for huge steps

print(round(clipped_term(-1.0, -1.5, advantage=1.0), 3))    # ratio 1.65 is clipped to 1.2, so the term is 1.2`,
        },
      ],
      walkthrough: {
        title: 'One GRPO update for one prompt, by hand',
        steps: [
          'The prompt is a word problem whose correct answer is 17. The current policy samples a **group of 4** responses with their reasoning. A verifier checks each final line: responses 1 and 4 end with "#### 17", response 2 ends with "#### 16", and response 3 has no "####" line at all.',
          'The **rewards** are `[1, 0, 0, 1]`. The mean is 0.5 and the standard deviation is 0.5, so the **advantages** are `(r − 0.5) / 0.5 = [+1, −1, −1, +1]`. Correct responses are pushed up and incorrect ones pushed down, with no value network required.',
          'For each token in each response, the loss compares the probability under the current policy with the probability under the policy that generated the sample, forming the **ratio**. For a token in response 1, the ratio is 1.0 at the first step (the policy has not changed yet), and the term is `ratio × advantage = +1`, so the gradient increases its probability.',
          'After a few gradient steps on this batch, a token in response 1 might have ratio 1.4. The **clipped** objective takes `min(1.4 × 1, clip(1.4, 0.8, 1.2) × 1) = 1.2`, so there is no further incentive to increase it. The same mechanism stops over-large steps in the negative direction, and keeps the update near the policy that produced the data.',
          'A **KL penalty** to the frozen reference model is added to the loss. Without it, the policy could drift toward degenerate outputs that satisfy the verifier (for example, a very short format-only response). The penalty trades some reward for staying close to the starting behaviour.',
          'If instead all four responses had been correct (`[1, 1, 1, 1]`), the advantages are all 0 and the prompt teaches nothing, and if only one of 16 is correct, that one gets a large positive advantage (about +3.7) and the rest small negatives. This is why a curriculum of problems with intermediate success rates trains most efficiently.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Verifiers decide what the model learns',
        body: 'Whatever your reward program accepts is what the policy will produce. Test the verifier adversarially (does a wrong but well-formatted answer pass? does an empty answer pass?) before running any RL, and hold out problems to measure real progress.',
      },
    },
    {
      heading: 'Distillation, and when reasoning is worth it',
      paragraphs: [
        '**Distillation** transfers reasoning ability from a large model to a small one. Collect reasoning traces and answers from a strong reasoning model on many prompts, **filter them** (keep only traces whose final answers verify as correct, and discard those with obvious flaws), and fine-tune a small model on them with ordinary SFT (the previous lesson\'s tools, including LoRA). Reports on open reasoning models describe small distilled models gaining much of the reasoning ability of their teachers, and distillation is often **cheaper and more effective than running RL directly on a small model**. The caveats are licence terms of the teacher model (some forbid training competing models on its outputs), the quality of the filtered data, and the fact that a student can imitate the style of reasoning without gaining the underlying competence, so evaluate on held-out problems of a kind the student has not seen.',
        'When is a reasoning model worth using? It helps most on tasks with **multi-step structure and checkable answers**: mathematics, algorithmic coding, logic puzzles, planning with constraints, and agent tasks where the model must decide among tools and recover from errors. It helps little for **simple retrieval, formatting, translation and chit-chat**, where it costs more and can overthink. In applications, the practical pattern is to **route**: a cheap fast model by default, a reasoning model for hard or high-value requests, with a token budget, a timeout and an evaluation that shows the reasoning model actually wins on that kind of request. And keep verifying: a long confident chain of thought is not evidence of correctness, so wherever there is a verifier (tests, a schema, a calculation), use it on the output.',
        'For your own learning, this is the point where the training tracks and the application tracks meet. A reasoning model is a model whose post-training taught it to use inference compute well; an agent (later track) is a loop around such a model with tools; and evaluation (the evaluation track) is what tells you whether either is better than a simpler alternative. The compact lesson is that **training signal comes from whatever you can verify**, and that spending tokens on thinking is a lever you pay for and should tune.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Raschka\'s `reasoning-from-scratch` repository ([GitHub](https://github.com/rasbt/reasoning-from-scratch), verified to exist: chapters on inference-time scaling, GRPO, improving GRPO and distillation; early chapters run on CPU and later ones want a GPU) is the best hands-on companion to this lesson, and its companion book is paid. The DeepSeek-R1 paper (arXiv 2501.12948, from memory), the DeepSeekMath paper that introduced GRPO, and the self-consistency paper (Wang and colleagues, 2022) are the primary sources; none was fetched in the research for this path, so verify them. Unsloth\'s GRPO documentation describes running GRPO on modest GPUs (cited from a search summary, unverified).',
      ],
    },
  ],
  takeaways: [
    'Chain-of-thought and more inference-time computation can buy accuracy on multi-step problems; reasoning models are trained to use that compute well.',
    'Self-consistency votes over several sampled chains, and best-of-n picks with a verifier; both cost n times more and are limited by the verifier\'s quality.',
    'RL with verifiable rewards uses programmatic checks (correct answer, passing tests) instead of human labels or a learned reward model.',
    'GRPO samples a group per prompt and uses the group-standardised reward as the advantage, so no value network is needed; clipping and a KL penalty keep updates stable.',
    'If every response in a group gets the same reward, the advantage is zero and the prompt teaches nothing, so problem difficulty should match the model.',
    'Reasoning costs many tokens and latency: route by difficulty, budget tokens, distil traces into small models carefully, and verify outputs rather than trusting the trace.',
  ],
  recall: [
    {
      prompt: 'What is test-time compute scaling?',
      answer: 'Improving answer quality by spending more computation at inference (longer reasoning, more samples, search with a verifier), a separate axis from model size and training data.',
    },
    {
      prompt: 'How is the GRPO advantage computed?',
      answer: 'Sample a group of responses for one prompt, compute each reward, and standardise within the group: A_i = (r_i − mean(r)) / std(r). There is no value network.',
    },
    {
      prompt: 'What are the roles of clipping and the KL penalty in GRPO?',
      answer: 'Clipping the probability ratio prevents destructively large updates on one batch. The KL penalty to a reference model keeps the policy from drifting into degenerate outputs that merely satisfy the verifier.',
    },
    {
      prompt: 'When does a GRPO group teach nothing?',
      answer: 'When all responses get the same reward (all correct or all wrong), the standardised advantages are zero.',
    },
    {
      prompt: 'Name two risks of relying on reasoning models.',
      answer: 'Cost and latency from thousands of thinking tokens (so route by difficulty), and the trace is not a faithful audit of how the answer was reached, so verify outputs independently.',
    },
  ],
  exercises: [
    {
      title: 'A verifier, self-consistency and group advantages',
      prompt:
        '(1) Write a verifier for a task of your choice (arithmetic word problems with an integer answer, or functions checked by tests) and test it adversarially: list five outputs that should fail but might pass a naive check, and fix the verifier until they fail. (2) Using any model you can call (a small local model or an API), measure accuracy on 50 problems with one greedy answer, majority vote over 5 samples and over 15 samples at temperature 0.7, and plot accuracy against the number of samples and against the token cost. (3) For 20 prompts, sample groups of 8 and compute the group-relative advantages and the fraction of groups with zero advantage. (4) Decide which prompts would make a good RL curriculum for this model and explain why.',
      hints: [
        'Adversarial cases include an empty answer, two numbers, the right number in the wrong place, and a correct answer without the required format.',
        'Count tokens as well as accuracy: voting with 15 samples costs about 15 times as much.',
        'A group with all-equal rewards has zero standard deviation; use a small epsilon.',
        'Good curriculum prompts have a success rate between roughly 20% and 80% per prompt.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'experiment.py',
          code: `import numpy as np
from collections import Counter

def vote(answers): return Counter(answers).most_common(1)[0][0]

def run(problems, sample, k_list=(1, 5, 15)):
    """sample(problem, temperature) -> (answer, n_tokens). problems: list of (problem, expected_int)."""
    results = {}
    for k in k_list:
        correct, tokens = 0, 0
        for prob, expected in problems:
            outs = [sample(prob, 0.7 if k > 1 else 0.0) for _ in range(k)]   # k = 1 uses greedy decoding
            tokens += sum(t for _, t in outs)
            correct += vote([a for a, _ in outs]) == expected
        results[k] = (correct / len(problems), tokens)
    return results                                           # accuracy and total tokens for each k: plot both

def group_stats(success_prob_per_prompt, G=8, rng=np.random.default_rng(0)):
    zero, adv_examples = 0, []
    for p in success_prob_per_prompt:
        r = (rng.random(G) < p).astype(float)                # simulated rewards for one group
        if r.std() == 0:
            zero += 1                                        # no learning signal from this prompt
        else:
            adv_examples.append(((r - r.mean()) / r.std()).round(2))
    return zero / len(success_prob_per_prompt), adv_examples[:3]

probs = np.concatenate([np.full(7, 0.02), np.full(6, 0.5), np.full(7, 0.98)])    # hopeless, learnable and trivial prompts
print(group_stats(probs))   # hopeless and trivial prompts mostly give zero advantage: the learnable middle carries the signal`,
        },
      ],
      explanation:
        'Voting buys accuracy at a linear token cost and with diminishing returns, so the useful measure is accuracy per token. In the group statistics, prompts that are almost always failed or almost always solved produce identical rewards and therefore zero advantage, so a curriculum should concentrate on prompts with intermediate success rates.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A verified reward function with adversarial tests, a measured accuracy-versus-cost curve for majority voting on 50 problems, and a GRPO advantage analysis that identifies a good training curriculum.',
    minutes: 120,
    steps: [
      'Write the reward function for a verifiable task and a test file with at least 15 cases, including adversarial ones that must score zero. Fix any hole you find.',
      'Collect 50 problems with known answers and measure greedy accuracy, and majority-vote accuracy for 5 and 15 samples, recording tokens used for each. Plot accuracy against cost.',
      'Compute per-prompt success rates from 16 samples each, classify prompts as hopeless, learnable or trivial, and report what share of prompts would give any GRPO learning signal.',
      'Implement the group-relative advantage and the clipped objective term, and test them on the worked example (advantages +1, −1, −1, +1 and the clipped value 1.2).',
      'Read the `reasoning-from-scratch` chapter on GRPO and write a one-page comparison between its loss and your implementation, noting anything it does that yours does not.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A group of four responses has rewards [1, 0, 0, 1]. What are the GRPO advantages?',
      [
        '[+1, −1, −1, +1]',
        '[+0.5, −0.5, −0.5, +0.5]',
        '[+1, 0, 0, +1]',
        '[+2, −2, −2, +2]',
      ],
      0,
      'The mean is 0.5 and the standard deviation is 0.5, so (r − 0.5) / 0.5 gives +1 for the correct responses and −1 for the incorrect ones.',
      `r = np.array([1, 0, 0, 1], dtype=float)\nprint((r - r.mean()) / r.std())`,
    ),
    q(
      undefined,
      'Why does GRPO not need a value network?',
      [
        'The mean reward of the sampled group serves as the baseline for the advantage',
        'It replaces the policy with a lookup table that stores the best response',
        'It uses the human preference labels to estimate how good each state is',
        'It trains for a single step, so no estimate of the value is required',
      ],
      0,
      'Standardising each reward against the other samples for the same prompt gives a baseline without learning a separate value model.',
    ),
    q(
      'Spot the bug',
      'During RL, the reward rises quickly to 1.0, but held-out accuracy does not improve. The reward function checks only that the text contains a number after "####". What is wrong?',
      [
        'The verifier is exploitable: any number after #### scores, whether or not it is correct',
        'The group size is too large, so the advantages are always zero in every group',
        'The KL penalty is missing, so the model cannot learn the answer format at all',
        'The prompts are too difficult, so the model never produces the format of the answer',
      ],
      0,
      'The policy learns to satisfy whatever the verifier accepts. A format-only check rewards the format, not correctness. Compare the number with the expected answer and hold out problems.',
      `def reward(text):\n    return 1.0 if re.search(r"####\\s*-?\\d+", text) else 0.0`,
    ),
    q(
      'Which is better',
      'Your app mostly receives simple formatting questions, with occasional hard planning requests. What is the best use of a reasoning model?',
      [
        'Route hard requests to it with a token budget, and use a fast model for the rest',
        'Send every request to it, since more thinking always improves every answer',
        'Never use it, since a long reasoning trace is the same as a wrong answer',
        'Use it only to rewrite the answers that a fast model has already produced',
      ],
      0,
      'Reasoning tokens cost money and time and help mainly on multi-step problems. Routing by difficulty, with budgets and an evaluation, gives the benefit without the cost on easy requests.',
    ),
    q(
      undefined,
      'Self-consistency over 15 samples gives higher accuracy than a single answer. What does it cost?',
      [
        'Roughly 15 times the tokens, with diminishing returns as the number of samples grows',
        'Nothing extra, because the samples share the same computation as a single answer',
        'A larger model, since voting needs more parameters than a single greedy answer',
        'A separate reward model that is trained on human preference labels beforehand',
      ],
      0,
      'Each sample is a full generation, so cost scales with the number of samples, while accuracy gains flatten.',
    ),
    q(
      undefined,
      'A small student model is fine-tuned on reasoning traces from a strong model. What is an important safeguard?',
      [
        'Keep verified traces, check the teacher\'s licence, test on held-out problems',
        'Use every trace the teacher produced, including incorrect ones, to maximise the data',
        'Skip evaluation, because the student will inherit the teacher\'s accuracy exactly',
        'Train for as many epochs as possible so that the student memorises all traces',
      ],
      0,
      'Unverified traces teach errors, licences may restrict this use, and the student may copy the style without the competence, which only held-out evaluation reveals.',
    ),
  ],
};
