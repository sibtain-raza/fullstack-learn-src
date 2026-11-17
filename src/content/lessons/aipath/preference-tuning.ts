import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const preferenceTuning: LessonSource = {
  id: 'aip-preference-tuning',
  title: 'Preference tuning: RLHF, reward models and DPO',
  level: 'Advanced',
  summary:
    'How models are shaped to be helpful and safe after supervised fine-tuning: why imitation alone is not enough, the RLHF pipeline (preference data, a reward model, policy optimisation with a KL penalty), Direct Preference Optimisation and its loss worked through with numbers, preference data in practice, and the failure modes (verbosity, over-optimisation, noisy labels) to watch for.',
  objectives: [
    'Explain why preference tuning follows SFT and what a preference dataset looks like',
    'Describe the RLHF pipeline: SFT, reward model, policy optimisation with a KL penalty to a reference model',
    'Write and evaluate the DPO loss, and explain the roles of the reference model and beta',
    'Recognise reward hacking, verbosity bias and label noise, and mitigate them with evaluation and data practices',
  ],
  sections: [
    {
      heading: 'Why imitation is not enough',
      paragraphs: [
        'Supervised fine-tuning teaches a model to imitate good responses, but it has two limits. First, it only shows the model **what to do**, never what to avoid: the model sees one acceptable answer per prompt and never learns that a plausible alternative is worse. Second, writing excellent responses is **expensive and hard**, while comparing two responses is **cheap and easy**: a person (or a strong model) can say "answer A is better than B" far more reliably and quickly than they can write the ideal answer, and for qualities such as helpfulness, tone, safety and honesty, a preference is often all you can reliably specify. **Preference tuning** trains the model directly from such comparisons. It is the stage that follows SFT in the training of most chat assistants, and it is how behaviours like refusing harmful requests, being concise, or sounding appropriate are refined.',
        'The data for it is a set of **preference pairs**: a prompt `x`, a **chosen** (preferred) response `y_w` and a **rejected** response `y_l`. Common sources are human annotators comparing two samples from the model, a stronger model acting as a judge (AI feedback, with the biases that implies, covered in the evaluation track), and programmatic preferences from checks such as "this answer passes the unit tests, that one does not". Pairs usually come from sampling the **current model** several times on each prompt and ranking the samples, because learning is most informative on differences the model actually produces. Quality, diversity and consistency of the preference labels matter more than volume, since the model will learn whatever pattern separates chosen from rejected, intended or not.',
        'The core idea of every method in this family is the same: **increase the probability of the chosen response relative to the rejected one, while staying close to a reference model** (usually the SFT model). The second clause matters. An unconstrained optimiser would drive the model toward whatever the preference signal rewards, however degenerate, drifting far from fluent language. The constraint, typically expressed as a **KL divergence** penalty between the tuned model and the reference model, keeps the tuned model near the distribution it learned during SFT, and is the reason KL divergence was introduced in the probability lesson.',
      ],
    },
    {
      heading: 'RLHF: reward model plus policy optimisation',
      paragraphs: [
        '**Reinforcement learning from human feedback (RLHF)**, as used in InstructGPT and many successors, has three stages. **(1) SFT** produces the starting model `π_ref`. **(2) Train a reward model**: a copy of the language model with a scalar output head is trained on preference pairs to give the chosen response a higher score than the rejected one, using the Bradley-Terry formulation `P(y_w ≻ y_l) = σ(r(x, y_w) − r(x, y_l))` and minimising `−log σ(r_w − r_l)`. **(3) Optimise the policy** with reinforcement learning (typically **PPO**): the language model generates responses to prompts, the reward model scores them, and the policy is updated to increase expected reward, with a penalty `β · KL(π_θ ‖ π_ref)` so that it does not drift. The objective is roughly `maximise E[r(x, y)] − β · KL(π_θ ‖ π_ref)`.',
        'RLHF works, and it is expensive and delicate. It needs four models in memory at once (the policy being trained, the frozen reference, the reward model, and a value model for PPO), uses on-policy sampling during training (generation is slow), and is sensitive to hyperparameters, with training instabilities and collapses a known problem. It also exposes the central weakness of any reward-based method: the reward model is only an **imperfect proxy** for what people want, and the policy will find and exploit its flaws. This is **reward hacking** (or over-optimisation): the model learns to produce outputs that score well but are not actually better, such as longer answers, confident tone, flattery, or particular stock phrases. As optimisation continues, the proxy reward rises while true quality, measured by held-out human or independent judgement, peaks and then falls. Mitigations are the KL penalty, early stopping on an independent evaluation, ensembles or regularised reward models, and continuing to collect fresh preference data on the tuned model\'s outputs.',
      ],
    },
    {
      heading: 'Direct Preference Optimisation',
      paragraphs: [
        '**DPO** (Rafailov and colleagues, 2023) achieves the same goal without a separate reward model or reinforcement learning. Its key observation is that the RLHF objective has a closed-form optimal policy, which lets you express the reward in terms of the policy itself, `r(x, y) = β log(π_θ(y | x) / π_ref(y | x)) + const`. Substituting that into the Bradley-Terry loss gives a simple supervised loss on the preference pairs:',
        '**`L = −log σ( β · [ (log π_θ(y_w|x) − log π_ref(y_w|x)) − (log π_θ(y_l|x) − log π_ref(y_l|x)) ] )`**. Read it from the inside. For each response, compute the log-ratio between the policy being trained and the frozen reference (how much more or less likely the policy has made this response). The bracket is the **margin**: the chosen response\'s log-ratio minus the rejected response\'s. The loss is small when the margin is large and positive, meaning the policy has raised the chosen response\'s probability, relative to the reference, by more than the rejected response\'s. `β` (typically 0.1 to 0.5) controls how strongly the policy is held to the reference: a small `β` allows large departures, and a large `β` keeps it close. The sequence log-probability is the **sum of token log-probabilities** over the response, which a single forward pass of the model gives.',
        'Compared with RLHF, DPO needs only the policy and the frozen reference (the reference log-probabilities can even be **precomputed once**), trains with an ordinary supervised loop on a fixed dataset, and is stable and simple, which is why it became the default for open-model preference tuning. Its limits: it is **offline**, learning only from the pairs you gave it (if they came from a different model, the learning signal is less matched to the current policy; iterating, by sampling from the tuned model and re-labelling, helps); it can **reduce the likelihood of both** chosen and rejected responses, which sometimes lowers quality; it tends to inflate **verbosity**; and it is sensitive to label noise. Several variants exist (IPO, KTO, ORPO, SimPO and others, from memory), each altering the loss to address one of these issues, and which is best depends on the data, so compare on your own evaluation set instead of following a leaderboard. The smol-course (verified to exist) has a DPO unit using the `trl` library.',
      ],
      code: [
        {
          lang: 'python',
          file: 'dpo_loss.py',
          code: `import torch
import torch.nn.functional as F


def sequence_logprob(logits, labels, mask):
    """Sum of token log-probabilities of the response. logits: (B, T, V); labels, mask: (B, T), mask=1 on response tokens."""
    logp = torch.log_softmax(logits, dim=-1).gather(-1, labels.unsqueeze(-1)).squeeze(-1)    # (B, T)
    return (logp * mask).sum(dim=-1)                                                         # (B,)


def dpo_loss(pi_chosen, pi_rejected, ref_chosen, ref_rejected, beta=0.1):
    """All inputs are (B,) sequence log-probabilities under the policy (pi_*) and the frozen reference (ref_*)."""
    chosen_logratio = pi_chosen - ref_chosen
    rejected_logratio = pi_rejected - ref_rejected
    margin = beta * (chosen_logratio - rejected_logratio)
    loss = -F.logsigmoid(margin).mean()                                      # -log sigmoid(beta * margin-in-logratios)
    reward_accuracy = (margin > 0).float().mean()                            # how often the implicit reward prefers the chosen one
    return loss, reward_accuracy


# a worked example with made-up sequence log-probabilities
pi_c, pi_r = torch.tensor([-12.0]), torch.tensor([-15.0])      # policy: chosen is more likely than rejected
ref_c, ref_r = torch.tensor([-14.0]), torch.tensor([-14.0])    # reference: they were equally likely
loss, acc = dpo_loss(pi_c, pi_r, ref_c, ref_r, beta=0.1)
# chosen log-ratio = -12 - (-14) = +2; rejected log-ratio = -15 - (-14) = -1; margin = 0.1 * (2 - (-1)) = 0.3
print(loss.item(), acc.item())                                  # -log(sigmoid(0.3)) = 0.554, accuracy 1.0

# at the start of training the policy equals the reference, so the margin is 0 and the loss is log 2
z = torch.zeros(1)
print(dpo_loss(z, z, z, z)[0].item(), "= log 2 =", torch.log(torch.tensor(2.0)).item())   # 0.693`,
        },
      ],
      walkthrough: {
        title: 'The DPO loss by hand, over three training stages',
        steps: [
          '**At the start.** The policy equals the reference, so every log-ratio is 0 and the margin is `β × (0 − 0) = 0`. The loss is `−log σ(0) = −log 0.5 = 0.693`, and the implicit reward accuracy is a coin flip. This is the first number to check in a DPO run: a start value far from `log 2 ≈ 0.693` means a bug (for example a policy that is not identical to the reference).',
          '**After some steps.** The policy has raised the log-probability of the chosen response by 2 and lowered that of the rejected one by 1, relative to the reference. With `β = 0.1`, the margin is `0.1 × (2 − (−1)) = 0.3`, and the loss is `−log σ(0.3) = −log 0.574 = 0.554`. The gradient of the loss pushes the chosen log-probability up and the rejected one down, with a strength that is larger when the margin is still small.',
          '**Later.** The margin reaches 3 (a log-ratio gap of 30 at `β = 0.1`): the loss is `−log σ(3) = 0.049`, the gradient is tiny, and that pair has been "learned". This is also how over-optimisation shows up: if all pairs are driven to very large margins, the policy has drifted far from the reference, usually by making rejected-style outputs extremely unlikely.',
          '**Effect of β.** With `β = 0.5` the same log-ratio gap of 3 gives margin 1.5 and loss 0.20, so the loss falls faster and the pull toward the reference is stronger per unit of change: the policy needs to move less to reach a low loss. With `β = 0.01` the same gap gives margin 0.03 and loss 0.68, so the policy must move far from the reference before the loss falls, which can degrade fluency.',
          '**What to monitor.** Besides the loss, log the implicit reward accuracy (should rise from 0.5), the chosen and rejected rewards separately (a typical healthy pattern has the margin growing; if both chosen and rejected log-ratios fall, the model is lowering the probability of everything, which can hurt quality), and the mean response length, to catch verbosity creep.',
          '**Evaluate for real.** After training, compare the tuned model with its SFT starting point on held-out prompts with an independent judge and with human spot checks, controlling for length (for example by also reporting a length-controlled win rate or comparing at matched lengths), since a longer answer often wins a naive pairwise comparison.',
        ],
      },
    },
    {
      heading: 'Practice: data, failure modes and what to measure',
      paragraphs: [
        '**Data practice.** Generate the pairs from the model you are tuning (or one close to it), sample several responses per prompt at a moderate temperature, and label them with a clear rubric. Keep the preference dimension **narrow and consistent** (conciseness, factual accuracy, following a format, refusing harmful requests), since mixed or contradictory criteria teach nothing coherent. Audit the labels: a sample read by two people, with agreement measured, tells you how noisy they are, and typical agreement on subjective preferences is far from perfect. Balance lengths between chosen and rejected, or the model will learn that longer is better. Remove pairs where the two responses are near-identical (no signal) and where the chosen one is wrong (the label is noise).',
        'The failure modes to look for are well known. **Verbosity and sycophancy**: preference signals tend to reward longer, more agreeable answers, so the tuned model becomes wordy and over-agrees with the user; measure length and test with prompts where the user is wrong. **Over-optimisation**: past some point, further training improves the proxy and degrades real quality; stop early using an independent evaluation. **Capability regression**: refusals creeping into harmless requests, or lower accuracy on reasoning; run your general evaluation set before and after. **Format drift**: the model abandoning a required output format. And **safety trade-offs**: tuning for helpfulness can weaken refusals and vice versa, which is why safety evaluation (the security track) belongs in the loop and not as a one-off.',
        'In practice most teams building applications **do not need to do preference tuning**: prompting, retrieval, and SFT cover most needs, and good open instruct models already come preference-tuned. It becomes worthwhile when you have a clear, repeatable quality dimension that the model gets wrong in a measurable way, and the means to label comparisons cheaply (including programmatic checks). The next lesson covers the related technique where the preference signal is a **verifiable reward** (a correct math answer, a passing test) and reinforcement learning produces reasoning behaviour.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The DPO paper (Rafailov and colleagues, 2023, arXiv 2305.18290), InstructGPT (Ouyang and colleagues, 2022, arXiv 2203.02155) and the PPO paper are the primary sources; their arXiv numbers come from memory and were not checked. Raschka\'s `LLMs-from-scratch` repository (verified) has a DPO bonus notebook implementing the loss from scratch, and the Hugging Face `smol-course` (verified to exist) has a preference-tuning unit with `trl`. Nathan Lambert\'s writing on RLHF is a well-known practitioner source (not verified in the research for this path).',
      ],
    },
  ],
  takeaways: [
    'SFT shows what to do; preference tuning teaches what is better, from cheap comparisons of a chosen and a rejected response.',
    'RLHF trains a reward model on preference pairs and then optimises the policy with RL under a KL penalty to a reference model.',
    'The reward is an imperfect proxy, so optimisation can hack it (verbosity, flattery); the KL penalty and early stopping on independent evaluation limit this.',
    'DPO turns the same objective into a supervised loss: −log σ(β[(logratio of chosen) − (logratio of rejected)]) against a frozen reference.',
    'At initialisation the DPO loss is log 2 ≈ 0.693; monitor implicit reward accuracy, the chosen and rejected log-ratios and response length.',
    'Most application teams do not need preference tuning; use it for a clear, measurable quality gap, with label audits and length-controlled evaluation.',
  ],
  recall: [
    {
      prompt: 'Why is a preference dataset easier to create than an SFT dataset?',
      answer: 'Comparing two responses is quicker and more reliable than writing an ideal one, and comparisons can come from humans, a judge model or programmatic checks.',
    },
    {
      prompt: 'What is the RLHF objective?',
      answer: 'Maximise the expected reward from a learned reward model, minus β times the KL divergence between the tuned policy and the frozen reference model.',
    },
    {
      prompt: 'Write the DPO loss and say what β does.',
      answer: 'L = −log σ(β[(log π_θ(y_w|x) − log π_ref(y_w|x)) − (log π_θ(y_l|x) − log π_ref(y_l|x))]). β sets how strongly the policy is held to the reference: larger β keeps it closer.',
    },
    {
      prompt: 'What loss value should DPO show at the start of training, and why?',
      answer: 'log 2 ≈ 0.693, because the policy equals the reference, all log-ratios are zero, the margin is zero, and −log σ(0) = log 2.',
    },
    {
      prompt: 'Name three failure modes of preference tuning.',
      answer: 'Verbosity and sycophancy, over-optimisation of the proxy reward, and capability or safety regressions elsewhere; also label noise and format drift.',
    },
  ],
  exercises: [
    {
      title: 'Implement DPO on a toy model and audit the pairs',
      prompt:
        '(1) Implement the DPO loss and verify its value at initialisation and for the worked example. (2) Build a toy "policy": a small categorical distribution over 6 candidate responses for one prompt with logits as parameters, a frozen reference copy, and 10 preference pairs among the candidates; train with the DPO loss and plot the probability of each response over training. (3) Run with β = 0.01, 0.1 and 1.0 and compare how far the policy moves from the reference (KL). (4) Introduce 20% flipped labels and show the effect. (5) For a real preference dataset sample (for example the first 200 rows of a public one on the Hub), compute the average length of chosen versus rejected responses and report the length bias.',
      hints: [
        'For a categorical policy the sequence log-probability is just the log-probability of the response index.',
        'KL(π_θ ‖ π_ref) = Σ π_θ log(π_θ / π_ref) over the 6 responses.',
        'Flip the chosen and rejected labels at random for 20% of the pairs.',
        'Length bias: mean(len(chosen)) − mean(len(rejected)) over the dataset.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'toy_dpo.py',
          code: `import torch, torch.nn.functional as F
torch.manual_seed(0)

ref_logits = torch.zeros(6)                                  # reference: uniform over 6 candidate responses
pairs = [(0, 3), (0, 4), (1, 3), (1, 5), (2, 4), (0, 5), (1, 4), (2, 3), (2, 5), (0, 3)]   # (chosen, rejected)

def train(beta, flip=0.0, steps=300, lr=0.05):
    logits = ref_logits.clone().requires_grad_(True)
    opt = torch.optim.SGD([logits], lr=lr)
    data = [(r, c) if torch.rand(1).item() < flip else (c, r) for c, r in pairs]       # optionally flip labels
    ref_lp = F.log_softmax(ref_logits, -1)
    for _ in range(steps):
        lp = F.log_softmax(logits, -1)
        loss = 0
        for c, r in data:
            margin = beta * ((lp[c] - ref_lp[c]) - (lp[r] - ref_lp[r]))
            loss = loss - F.logsigmoid(margin)
        opt.zero_grad(); (loss / len(data)).backward(); opt.step()
    p = F.softmax(logits, -1); p_ref = F.softmax(ref_logits, -1)
    return p.detach(), (p * (p / p_ref).log()).sum().item()                            # probabilities and KL(policy || reference)

for beta in (0.01, 0.1, 1.0):
    p, kl = train(beta)
    print(f"beta {beta}: KL to reference {kl:.3f}, probs {p.numpy().round(2)}")        # smaller beta: policy drifts further
print("20% flipped labels:", train(0.1, flip=0.2)[0].numpy().round(2))                 # the ranking among candidates becomes less clear

# length bias in a preference dataset (rows with 'chosen' and 'rejected' strings)
# import numpy as np; bias = np.mean([len(r['chosen']) - len(r['rejected']) for r in rows]); print(bias)`,
        },
      ],
      explanation:
        'With a uniform reference, DPO raises the probability of responses that are often chosen and lowers those often rejected. A smaller β lets the policy move much further from the reference for the same data, flipped labels blur the learned ranking, and a positive average length gap in real data signals a bias the tuned model will pick up.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A from-scratch DPO loss verified against hand-computed values, a toy preference-learning experiment showing the effect of beta and label noise, and an audit of a real preference dataset for length bias and near-duplicate pairs.',
    minutes: 90,
    steps: [
      'Implement `dpo_loss` and check the value at initialisation (log 2) and the worked example (0.554), then compare with the `trl` implementation on a small batch if you can install it.',
      'Run the toy categorical experiment from the exercise for three values of beta and with 20% label noise, and plot the response probabilities and the KL to the reference.',
      'Load a public preference dataset, compute length statistics for chosen and rejected, the rate of near-identical pairs, and the fraction of pairs where the chosen response is shorter.',
      'Write a short rubric for one narrow preference dimension (for example "concise but complete") and label 30 pairs yourself. Have a second person label the same pairs and compute the agreement.',
      'Write a half-page note describing how you would detect over-optimisation in a real DPO run (which metrics, which independent evaluation, which stopping rule).',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'At the very start of DPO training the policy equals the reference. What is the loss, approximately?',
      [
        '0.693 (log 2)',
        '0.0',
        '1.0',
        '2.718',
      ],
      0,
      'All log-ratios are zero, so the margin is zero and the loss is −log σ(0) = −log 0.5 = log 2 ≈ 0.693.',
      `z = torch.zeros(1)\nprint(dpo_loss(z, z, z, z)[0].item())`,
    ),
    q(
      undefined,
      'What is the purpose of the reference model and KL penalty in RLHF and DPO?',
      [
        'To keep the tuned model close to the SFT model and avoid degenerate drift',
        'To supply a second set of training examples with the correct answers written',
        'To make the reward model larger so that its scores are more precise numbers',
        'To reduce the number of tokens that the model has to generate for each reply',
      ],
      0,
      'Without a constraint, optimisation can push the policy far from fluent language to exploit the preference signal. The KL term holds it near the reference.',
    ),
    q(
      'Spot the bug',
      'After preference tuning, the model\'s answers are twice as long, and it wins pairwise comparisons against its SFT version. What should you suspect?',
      [
        'Length bias: longer answers win, so the win rate is inflated',
        'The learning rate was too low, so the model has not changed from its initial state',
        'The reference model was deleted, so the tuned model can no longer generate text',
        'The tokenizer changed, so every response now contains twice as many tokens',
      ],
      0,
      'Longer answers often win naive comparisons and preference datasets frequently favour them. Check length statistics and use length-controlled evaluation.',
      `chosen_len = mean(len(r["chosen"]) for r in rows)    # 412 characters\nrejected_len = mean(len(r["rejected"]) for r in rows)  # 231 characters`,
    ),
    q(
      'Which is better',
      'You want a model to answer more concisely. What is the best way to try preference tuning for this?',
      [
        'Pair concise, correct answers (chosen) with verbose ones (rejected), then check accuracy',
        'Use pairs where the chosen answer is the longest one, so that the model learns detail',
        'Use random pairs, since any preference signal will teach the model to be concise',
        'Skip evaluation, since a shorter reply is always better than a longer reply',
      ],
      0,
      'The preference dimension must match the goal and be consistent. Also measure accuracy, since concision training can remove needed content.',
    ),
    q(
      undefined,
      'Which statement about DPO compared with RLHF with PPO is correct?',
      [
        'DPO needs no reward model or RL loop, only a frozen reference',
        'DPO needs more models in memory than PPO because it trains two reward models',
        'DPO generates new responses during training and scores each with a human annotator',
        'DPO removes the need for any preference data because it learns from the loss alone',
      ],
      0,
      'DPO reparameterises the reward through the policy and reference log-ratios, giving a supervised loss on fixed preference pairs.',
    ),
    q(
      undefined,
      'What does a larger beta do in DPO?',
      [
        'It holds the policy closer to the reference model',
        'It lets the policy move further from the reference model',
        'It increases the learning rate of the optimiser used in training',
        'It increases the number of preference pairs that the loss uses',
      ],
      0,
      'β scales the margin in the loss. Larger β means less movement from the reference is needed to reach a low loss, so the policy stays closer to it.',
    ),
  ],
};
