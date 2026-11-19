import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const responsibleAi: LessonSource = {
  id: 'aip-responsible-ai',
  title: 'Responsible AI: fairness testing, privacy, governance and compliance in practice',
  level: 'Advanced',
  summary:
    'The engineering side of responsible AI: where bias comes from, group fairness metrics and why they conflict, slice-based testing of models and LLM applications (including language and dialect gaps), privacy by design (minimisation, PII detection and redaction, memorisation risk, retention), the shape of India\'s DPDP Act obligations and other frameworks, and the governance artefacts that make a system auditable: model cards, data sheets, risk reviews, human oversight and incident response.',
  objectives: [
    'Name the main sources of bias (data, labels, measurement, deployment) and test for them with slice-based evaluation',
    'Compute demographic parity, equal opportunity and equalised odds, and explain why they cannot all be satisfied together',
    'Apply privacy by design: minimise data, detect and redact PII, control retention and logging, and understand memorisation risk',
    'Produce governance artefacts (model card, risk assessment, oversight and incident plan) and know what to ask legal and compliance',
  ],
  sections: [
    {
      heading: 'Where unfairness comes from, and how to test for it',
      paragraphs: [
        'Responsible AI is sometimes presented as ethics talk separate from engineering. It is better treated as a set of **failure modes with tests**, like security: systems that work well on average can fail badly for particular groups of people, leak personal data, or make consequential decisions that nobody can explain or contest. A caution on sources: the research behind this path did not fetch any fairness or regulation source, so this lesson relies on well-established concepts recalled from the literature, and on law that changes (the Indian data-protection rules, the EU AI Act, standards from NIST and ISO) which you must confirm with current texts and your own counsel. Treat the engineering reasoning as the durable part and the legal specifics as pointers.',
        '**Sources of bias** are usually upstream of the model. **Data bias**: the training or evaluation data under-represents some groups, languages or regions (a model trained mostly on English web text is weaker in Hindi, Tamil or code-mixed Hinglish). **Label bias**: the labels encode past human decisions (historical loan approvals, annotators\' assumptions), so a model learns to reproduce them. **Measurement bias**: the proxy you can measure differs from what you care about (arrests as a proxy for crime, clicks as a proxy for satisfaction). **Selection and feedback loops**: the model\'s decisions change who appears in future data (you only learn repayment outcomes for approved applicants). **Deployment mismatch**: the model is used on a population or in a context unlike the one it was tested on. Naming the source tells you what to fix: collect data, relabel, change the target, or limit the use.',
        'The practical method is **slice-based evaluation**: compute your quality metrics not only overall but for each relevant **slice** (language, dialect, region, gender where lawfully and ethically available, age band, device, new versus returning users, input length) and look at the gaps. An overall accuracy of 92% can hide 97% on one slice and 74% on another. Choose slices from error analysis and domain knowledge, and include **intersections** where sample sizes allow. Report intervals, since small slices give noisy numbers (the benchmark-literacy lesson\'s Wilson interval applies). For LLM applications the same idea covers **language and dialect gaps** (answer quality for Hinglish versus English), **name and demographic substitution tests** (swap the names, genders or religions in otherwise identical prompts and compare outputs for differences in tone, recommendation or refusal), and **stereotype probes**. Add the slices to the golden set so that they are gated in CI like any other category.',
        'For classification and decision models, several **group fairness metrics** formalise "equal treatment". **Demographic parity** asks that the rate of positive decisions be equal across groups. **Equal opportunity** asks that the true positive rate be equal (qualified people in each group are approved at the same rate). **Equalised odds** asks for equal true positive and false positive rates. **Predictive parity** (calibration) asks that a given score means the same probability of the outcome in every group. Known results (Kleinberg, Mullainathan and Raghavan; Chouldechova, both from memory, so check them) show that when base rates differ between groups, these criteria cannot generally all hold at once, so **choosing a metric is a judgement about harm**, made with stakeholders: for a loan, wrongly rejecting qualified people may be the harm to minimise (equal opportunity); for fraud flags, wrongly accusing people (false positive rate). Write the choice and its rationale down.',
      ],
      code: [
        {
          lang: 'python',
          file: 'fairness.py',
          code: `from collections import defaultdict


def group_rates(rows: list[dict]) -> dict:
    """rows: [{"group": "A", "y": 1 (truly qualified), "pred": 1 (model said yes)}]. Per-group selection rate, TPR and FPR."""
    g = defaultdict(lambda: {"n": 0, "sel": 0, "pos": 0, "tp": 0, "neg": 0, "fp": 0})
    for r in rows:
        s = g[r["group"]]
        s["n"] += 1; s["sel"] += r["pred"]
        if r["y"]:
            s["pos"] += 1; s["tp"] += r["pred"]
        else:
            s["neg"] += 1; s["fp"] += r["pred"]
    return {k: {"selection_rate": s["sel"] / s["n"],
                "tpr": s["tp"] / s["pos"] if s["pos"] else float("nan"),
                "fpr": s["fp"] / s["neg"] if s["neg"] else float("nan"),
                "n": s["n"]} for k, s in g.items()}


def gaps(rates: dict) -> dict:
    """Largest between-group differences. Report with intervals when groups are small."""
    def spread(key):
        vals = [v[key] for v in rates.values()]
        return max(vals) - min(vals)
    return {"demographic_parity_gap": spread("selection_rate"), "equal_opportunity_gap": spread("tpr"), "fpr_gap": spread("fpr")}


# toy data: 100 applicants per group, 50 truly qualified in each
rows = (
    [{"group": "A", "y": 1, "pred": 1}] * 45 + [{"group": "A", "y": 1, "pred": 0}] * 5 +
    [{"group": "A", "y": 0, "pred": 1}] * 15 + [{"group": "A", "y": 0, "pred": 0}] * 35 +
    [{"group": "B", "y": 1, "pred": 1}] * 30 + [{"group": "B", "y": 1, "pred": 0}] * 20 +
    [{"group": "B", "y": 0, "pred": 1}] * 10 + [{"group": "B", "y": 0, "pred": 0}] * 40
)
rates = group_rates(rows)
print(rates)
print(gaps(rates))     # selection 0.60 vs 0.40; TPR 0.90 vs 0.60 (qualified people in B are missed far more often); FPR 0.30 vs 0.20`,
        },
      ],
    },
    {
      heading: 'Privacy by design, governance and compliance',
      paragraphs: [
        '**Privacy by design** means building protections into the system rather than adding them after an incident. Start with **data minimisation**: collect and send to a model only the fields that the task needs (the customer\'s order id, not their address and phone number), and strip the rest before any prompt, log or trace is created. Detect and **redact personal data** (PII) in inputs and logs: names, phone numbers, email addresses, government identifiers (in India, Aadhaar and PAN numbers are well-known patterns that are regulated and must never reach logs or third-party prompts without a lawful basis and strong controls), addresses and account numbers. Pattern matching (regular expressions with checksums, such as the Verhoeff checksum for Aadhaar-style numbers) catches structured identifiers, and named-entity models or LLM-based detectors catch names and free-text details at the cost of misses and false positives, so combine methods, test them on realistic samples, and treat redaction as a layer, not a guarantee.',
        'Control the **data lifecycle**: set **retention limits** for prompts, outputs and traces; restrict who can read them; separate environments; encrypt at rest and in transit; and know where each provider processes and stores data, whether it trains on your inputs, and what the contract says (the case-studies lesson\'s readiness checklist). Be aware of **memorisation**: models can reproduce fragments of their training data, including personal data, and a model fine-tuned on customer conversations may leak them to other users through crafted prompts, so never fine-tune on data you are not permitted to use, remove or pseudonymise identifiers first, and test with extraction probes. For retrieval systems, the earlier lessons already set the rule that permissions are enforced at retrieval time. For **user rights** (access, correction, deletion), design the system so that you can find and delete a person\'s data: that is hard once data has entered a trained model, which is another reason to prefer retrieval over fine-tuning for personal data.',
        '**Regulation** is moving, and the following is orientation, not legal advice (confirm with current texts and counsel). India\'s **Digital Personal Data Protection Act, 2023** and its rules, as I recall them, centre on lawful processing with notice and **consent** (or specified legitimate uses), **purpose limitation**, data accuracy and security safeguards, **retention only as long as needed**, breach notification, grievance redressal, rights for data principals (access, correction, erasure, nomination) and duties for data fiduciaries, with penalties for failures; cross-border transfers are allowed unless restricted by government notification; verify the current rules and their commencement. The **EU AI Act** takes a risk-based approach (prohibited practices, high-risk systems with conformity requirements, transparency duties for chatbots and generated content, obligations for general-purpose model providers) and matters if you serve EU users; the **NIST AI Risk Management Framework** and **ISO/IEC 42001** offer voluntary management frameworks that many procurement teams ask about. For sector rules (RBI for finance, health data rules, IRDAI for insurance), ask your compliance team; they often add model-risk management, explainability and audit requirements.',
        '**Governance artefacts** make a system reviewable. A **model card** (from Mitchell and colleagues, recalled from memory) documents intended use, out-of-scope use, training data summary, evaluation results **by slice**, limitations and ethical considerations; a **datasheet** does the same for datasets (source, collection, consent, known biases, licence). A **risk assessment** lists harms to users, third parties and the company, their likelihood and severity, mitigations and residual risk, signed off by an accountable owner. **Human oversight** defines who reviews or can override automated decisions, with what information and in what time; avoid designs where a human nominally approves 500 items an hour and in practice rubber-stamps. **Transparency** tells users when they are talking to an AI, what it can and cannot do, and how to contest or escalate. **Audit logs** record inputs, outputs, model and prompt versions and overrides, with privacy controls. An **incident plan** says what counts as an incident (a harmful output, a leak, a discriminatory pattern), who is on call, how to switch the feature off, who tells regulators and users, and how the failure becomes a regression test. Many of these are the same engineering habits as earlier lessons (traces, golden sets, change management) with a documented owner and a review date.',
      ],
      code: [
        {
          lang: 'python',
          file: 'pii.py',
          code: `import re

# Verhoeff checksum tables (Aadhaar-style numbers carry a Verhoeff check digit): a checksum cuts false positives from plain 12-digit numbers
_D = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],
      [5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]]
_P = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],
      [9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]]

def verhoeff_valid(number: str) -> bool:
    c = 0
    for i, ch in enumerate(reversed(number)):
        c = _D[c][_P[i % 8][int(ch)]]
    return c == 0


PATTERNS = {
    "email": re.compile(r"[\\w.+-]+@[\\w-]+\\.[\\w.]+"),
    "pan": re.compile(r"\\b[A-Z]{5}[0-9]{4}[A-Z]\\b"),                       # Indian PAN format: 5 letters, 4 digits, 1 letter
    "phone": re.compile(r"(?<!\\d)(?:\\+91[- ]?)?[6-9]\\d{9}(?!\\d)"),          # Indian mobile numbers
    "aadhaar": re.compile(r"(?<!\\d)\\d{4}[ -]?\\d{4}[ -]?\\d{4}(?!\\d)"),
}


def redact(text: str) -> tuple[str, list[str]]:
    """Return redacted text and the kinds found. A LAYER, not a guarantee: names and free-text details need other detectors."""
    found = []
    def sub(kind, m, check=None):
        if check and not check(m.group()):
            return m.group()                                              # failed checksum: probably not an identifier
        found.append(kind)
        return f"<{kind}>"
    for kind, pat in PATTERNS.items():
        check = (lambda s: verhoeff_valid(re.sub(r"\\D", "", s))) if kind == "aadhaar" else None
        text = pat.sub(lambda m, k=kind, c=check: sub(k, m, c), text)
    return text, found


# a made-up number whose Verhoeff check digit is valid, versus the same digits with the last one changed
def with_check_digit(base: str) -> str:
    for d in range(10):
        if verhoeff_valid(base + str(d)):
            return base + str(d)

valid = with_check_digit("23456789012")                                    # 12 digits, valid checksum
invalid = valid[:-1] + str((int(valid[-1]) + 1) % 10)
print(redact(f"Call 9876543210, mail asha@example.com, PAN ABCDE1234F, id {valid}, ref {invalid}"))`,
        },
      ],
      walkthrough: {
        title: 'Auditing a loan-pre-screening assistant before launch',
        steps: [
          '**Context:** a lender wants an LLM-assisted pre-screening tool that summarises applications and suggests "proceed", "review" or "decline" to officers. The risk review marks it as high impact: it affects access to credit, so fairness, privacy and oversight are launch gates, not extras.',
          '**Slice evaluation.** On 2,000 labelled historical applications, overall agreement with expert decisions is 91%. By slice it is 95% for English-language applications and 79% for applications written in Hindi or code-mixed text, and the false-decline rate for applicants from two smaller states is double the average. The averages hid both gaps.',
          '**Causes found.** Two sources of bias: the summariser misreads code-mixed occupations ("kirana dukaan" is read as unemployment), a data and language gap; and the historical labels encode earlier stricter decisions in those states, a label bias. The team adds code-mixed examples to the prompts and the golden set, drops the historical-label comparison as the only target, and defines the harm to minimise as wrongly declining qualified applicants (equal opportunity), recording the choice and the approvers.',
          '**Substitution tests.** The same application with names changed across gender and religion produces different "review" rates (11% versus 17%), traced to the model mentioning a name-linked assumption in its reasoning. They remove names and other direct identifiers from the model input, which is also data minimisation, and the gap falls to 1 point.',
          '**Privacy controls.** PAN, Aadhaar-style numbers, phone numbers and emails are redacted before any prompt or trace is written, with the Verhoeff check cutting false positives; retention of traces is 30 days; the vendor contract is checked for no training on inputs and in-country processing; DPDP-style notice, consent and grievance flows are confirmed with legal. Extraction probes against the fine-tuned adapter find no leaked identifiers, because the adapter was trained on redacted data only.',
          '**Oversight and documentation.** The tool only suggests; an officer decides and must record a reason for any "decline". A sample of 5% of suggestions is audited monthly by slice. A model card documents intended use, slice results and limits; an incident plan defines switch-off authority and a 72-hour internal review of any discriminatory pattern. The fairness gaps and redaction tests join the CI gate with hard thresholds.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Law changes: confirm before you rely',
        body: 'This lesson gives orientation on DPDP, the EU AI Act and frameworks from memory. Read the current texts and ask your legal and compliance teams before you ship anything that decides things about people.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'For fairness concepts, the free textbook *Fairness and Machine Learning* (Barocas, Hardt and Narayanan) and the Google paper "Model Cards for Model Reporting" are the standard references, and Microsoft\'s Fairlearn and IBM\'s AIF360 are open-source toolkits for measuring and mitigating group disparities (all named from memory and not fetched, so verify their current state). For regulation, read the official text of India\'s DPDP Act and rules, the EU AI Act text and the NIST AI Risk Management Framework directly. The OWASP Top 10 for LLM Applications covers sensitive-information disclosure, and the security lesson of this track covers the technical controls. None of this replaces advice from your own legal and compliance teams.',
      ],
    },
  ],
  takeaways: [
    'Bias usually enters through data, labels, measurement choices, feedback loops or deployment mismatch; naming the source tells you the fix.',
    'Evaluate by slice (language, dialect, region, intersections) with intervals, and add the slices to the golden set and CI gates.',
    'Group fairness metrics (demographic parity, equal opportunity, equalised odds, calibration) cannot all hold when base rates differ; choose by the harm you most want to avoid and record why.',
    'Privacy by design: minimise data, redact PII with layered detectors, limit retention and access, and test for memorisation and extraction.',
    'Frameworks and laws such as DPDP, the EU AI Act, NIST AI RMF and ISO 42001 shape duties; confirm current texts with counsel.',
    'Governance artefacts (model card, datasheet, risk assessment, oversight, audit logs, incident plan) make a system reviewable and accountable.',
  ],
  recall: [
    {
      prompt: 'What is slice-based evaluation?',
      answer: 'Computing quality metrics per group or condition (language, region, dialect, intersections) with intervals, because overall averages can hide large gaps.',
    },
    {
      prompt: 'Why can demographic parity, equal opportunity and calibration not all hold together?',
      answer: 'When base rates differ between groups, mathematical results show these criteria generally conflict, so you must choose which harm to minimise.',
    },
    {
      prompt: 'Name four privacy-by-design practices.',
      answer: 'Data minimisation, PII detection and redaction before prompts and logs, retention limits with access control, and testing for memorisation and extraction.',
    },
    {
      prompt: 'What does a model card contain?',
      answer: 'Intended and out-of-scope use, training data summary, evaluation results by slice, limitations and ethical considerations.',
    },
    {
      prompt: 'What makes human oversight meaningful?',
      answer: 'Reviewers have the information, time and authority to override, with sampling audits, instead of rubber-stamping large volumes.',
    },
  ],
  exercises: [
    {
      title: 'A fairness and privacy audit of your own assistant',
      prompt:
        '(1) Choose slices for one of your assistants (language, region, input length, user type) and add 10 or more cases per slice to the golden set. (2) Report pass rate per slice with Wilson intervals and identify the largest gap. (3) Run a substitution test: 20 prompts with names, genders or religions swapped, and compare outcomes. (4) Implement `redact` for your data (add patterns you need) and test it on 30 realistic strings, reporting misses and false positives. (5) Write a model card for the assistant with slice results. (6) Write a risk assessment of five harms with severity, likelihood, mitigation and owner, and a one-page incident plan.',
      hints: [
        'Small slices give wide intervals: say so instead of claiming a gap that the data cannot support.',
        'Make the substitution test automatic by templating names into otherwise identical prompts.',
        'Include false-positive tests for redaction, such as order ids that look like phone numbers.',
        'Have someone outside the team read the model card and say what is unclear.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_responsible.py',
          code: `from fairness import group_rates, gaps, rows
from pii import verhoeff_valid, redact

def test_redaction_removes_identifiers_but_keeps_ordinary_text():
    out, kinds = redact("Reach me on 9876543210 or asha@example.com about order 12345")
    assert "9876543210" not in out and "asha@example.com" not in out
    assert "order 12345" in out                      # a 5-digit order id must NOT be redacted

def test_checksum_avoids_false_aadhaar_positives():
    out, kinds = redact("Invoice number 2345 6789 0123")      # twelve digits, but (almost certainly) not a valid Verhoeff number
    assert ("aadhaar" in kinds) == verhoeff_valid("234567890123")

def test_group_gaps_detect_unequal_opportunity():
    g = gaps(group_rates(rows))
    assert g["equal_opportunity_gap"] > 0.25         # the toy data has TPR 0.90 versus 0.60`,
        },
      ],
      explanation:
        'Redaction and fairness metrics are ordinary code and are tested like code, including false positives. The tests also pin the policy: ordinary order ids stay, identifiers go, and a large opportunity gap is flagged.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A responsible-AI audit pack for one assistant: slice results with intervals, a substitution test, a tested PII redaction layer, a model card, a risk assessment and an incident plan, with fairness and privacy checks wired into the CI gate.',
    minutes: 180,
    steps: [
      'Pick slices and extend the golden set, then compute pass rates with intervals per slice and rank the gaps.',
      'Write and run the substitution test, and document any difference in outcomes with examples.',
      'Implement and test redaction, including false-positive cases, and apply it before prompts and traces are written.',
      'Write the model card, the risk assessment (five harms with owners) and the incident plan.',
      'Add thresholds on slice gaps and a privacy leak test to the CI gate, and list which legal questions you need compliance to answer.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Group A has 100 people with 60 approved, and group B has 100 people with 40 approved. What is the demographic parity gap?',
      [
        '0.20',
        '0.40',
        '0.60',
        '0.50',
      ],
      0,
      'Selection rates are 0.60 and 0.40, so the difference between the groups is 0.20.',
      `print(60/100 - 40/100)`,
    ),
    q(
      undefined,
      'Overall accuracy is 92%, yet customers writing in Hinglish report poor results. What is the best next step?',
      [
        'Evaluate by language slice, with intervals, and gate the slices',
        'Raise the overall accuracy target so that every group is pulled up with it',
        'Remove the Hinglish inputs from the evaluation set so the average improves',
        'Increase the temperature so that answers vary more across the user groups',
      ],
      0,
      'Averages hide gaps. Slice-based evaluation makes the disparity visible and gateable.',
    ),
    q(
      'Which is better',
      'A lender wants the model to minimise wrongly rejecting qualified applicants. Which metric matches that goal?',
      [
        'Equal opportunity (equal true positive rate across groups)',
        'Demographic parity (equal approval rates whatever the qualifications)',
        'Overall accuracy on the combined data of every group at once',
        'The average length of the explanations given with each decision',
      ],
      0,
      'Equal opportunity compares the rate at which qualified people are approved in each group, which is the stated harm.',
    ),
    q(
      'Spot the bug',
      'A regular expression redacts every 12-digit number as an Aadhaar number, and invoice numbers vanish from support logs. What would reduce false positives?',
      [
        'Validate candidates with a checksum such as Verhoeff before redacting',
        'Redact every number in the logs, whatever its length or position in text',
        'Stop redacting phone numbers so that logs contain fewer replaced items',
        'Log the raw text and rely on a person to delete identifiers later',
      ],
      0,
      'A checksum filters most random 12-digit strings. Redaction remains a layer: combine detectors and test false positives.',
      `re.sub(r"\\d{12}", "<aadhaar>", text)`,
    ),
    q(
      undefined,
      'Why is retrieval usually preferable to fine-tuning for personal data?',
      [
        'Records can be found, filtered by permission and deleted when a person asks',
        'Fine-tuning cannot learn from any text that contains a person\'s name',
        'Retrieval models never need any evaluation before they are deployed',
        'Fine-tuned models always refuse to answer questions about people',
      ],
      0,
      'Data in an index can be located and removed. Once personal data is memorised in model weights, deletion and access requests are hard to honour.',
    ),
    q(
      undefined,
      'What turns human oversight into real control rather than a formality?',
      [
        'Time, information and authority to override, with sampled audits',
        'A checkbox that records that a person saw each automated decision',
        'A rule that a person must approve at least 500 items every hour',
        'A policy that bans reviewers from disagreeing with the model output',
      ],
      0,
      'Oversight works when reviewers can actually evaluate and override, and when audits check that they do.',
    ),
  ],
};
