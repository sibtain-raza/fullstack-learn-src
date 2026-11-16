import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const aiUxPatterns: LessonSource = {
  id: 'ai-ux-patterns',
  title: 'Designing the experience of an AI feature',
  level: 'Intermediate',
  summary:
    'Interface patterns that make an unreliable, slow, open-ended capability usable: choosing the right entry point, setting expectations, keeping people in control, handling mistakes gracefully, and measuring whether the feature really helps.',
  objectives: [
    'Choose between chat, inline suggestion, command and background automation for a given task',
    'Apply patterns for expectations, control, feedback and recovery so that errors are cheap for the user',
    'Define success metrics that show whether an AI feature helps, beyond usage counts',
  ],
  sections: [
    {
      heading: 'Pick the right shape before the pixels',
      paragraphs: [
        'A chat box is the default AI interface, and it is often the wrong one. An empty text field asks users to know what the system can do and to write good instructions, which many do not. Before designing, ask what **task** the person is doing and where the help should appear. **Inline suggestions** (ghost text in an editor, a proposed reply under an email) fit tasks the user is already doing, cost a keystroke to accept and need no prompt. **Commands and buttons** ("Summarise", "Make shorter", "Fix grammar") fit a small set of well-known actions and are predictable. **Chat** fits open-ended exploration, follow-up questions and tasks that need back-and-forth. **Background automation** (tagging, routing, drafting overnight) fits high-volume work where review happens afterwards.',
        'The shape decides the risk. An inline suggestion the user ignores costs nothing, while an automation that acts without review can cost a lot, so the more autonomous the feature, the more **visibility, undo and limits** it needs. A useful progression is to start with **suggest** (the model proposes and a person decides), move to **act with confirmation** once the quality is measured, and allow **act and report** only for low-risk, reversible tasks. Resist the pressure to jump to full automation because it demos well.',
        'Match the feature to a real problem and to what the model can do reliably. Features that work well tend to be ones where **checking is easier than creating**: reviewing a draft is faster than writing it, scanning a summary is faster than reading the document, picking from three options is faster than inventing one. Features that fail tend to ask the user to trust an answer they cannot verify. If verifying costs as much as doing the task, the feature has not saved any time, however impressive the output looks.',
      ],
    },
    {
      heading: 'Expectations, control and recovery',
      paragraphs: [
        '**Set expectations honestly.** Say what the feature does and where it can be wrong, near the place of use, not in a legal footer: "Drafts may contain mistakes. Check names and amounts before sending." Label AI-generated content so that readers and later editors know its origin. Avoid wording that implies certainty or human intent, and avoid fake typing delays and personas that pretend the system is a person. Offer **example prompts or actions** in the empty state, so nobody faces a blank box, and show what context the model is using ("Based on this document and your last 5 messages").',
        '**Keep the person in control.** Output should be **editable** and never locked behind a regenerate button. Give **accept, edit, reject and regenerate** as separate, obvious actions, keep the original text so an accepted change can be **undone**, and show changes as a **diff** when the model edits something that already existed. Let users **stop** a long generation, **steer** it ("shorter", "more formal", "use bullet points") with one click instead of retyping, and **opt out** of the feature or of data use where it matters. Never perform a consequential action just because the model said so; ask first, with specifics.',
        '**Design for mistakes**, because there will be some. Make errors cheap to notice (show sources, highlight uncertain parts, show the diff), cheap to fix (inline editing, undo) and cheap to report (a thumbs-down with an optional reason, a "report a problem" link). Write error messages that say what happened and what to do next: "The assistant could not finish this, so your draft is unchanged. Try again or write it yourself." Treat **latency** as part of the design: stream, show progress for long tasks, allow the user to continue with other work, and notify when a background job completes. Handle **empty, refused and low-confidence** cases with plain explanations instead of apologetic filler.',
      ],
      walkthrough: {
        title: 'Redesigning a "write my reply" feature',
        steps: [
          'The first version is a chat sidebar. Usage is low: people open it, stare at the empty field and close it. Interviews show they do not know what to type and distrust long answers.',
          'You replace it with a "Draft reply" button under each email. One click produces a draft in the reply box, so the entry cost is a click and there is no prompt to write.',
          'Draft text streams in, with Stop. The draft is a normal editable reply with a small "AI draft, check before sending" label. Quick steering chips appear: Shorter, Friendlier, More detail.',
          'The send button is unchanged and always the person\'s action. If the draft mentions an amount or a date that is not in the email thread, those words are highlighted so they are checked.',
          'Thumbs-down opens a short reason list (wrong facts, wrong tone, too long), and every edit the user makes to the draft before sending is recorded as a signal.',
          'After a month the team compares the share of drafts sent unchanged, sent with small edits and discarded, and the time to reply. The measured result, not the demo, decides what to improve next.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Prefer checking over creating',
        body: 'Design tasks where the user reviews, picks or edits, because verification is cheaper than invention. If checking the output is as hard as doing the work, the feature has saved nothing.',
      },
    },
    {
      heading: 'Measure whether it helps',
      paragraphs: [
        'Usage counts show curiosity and not value. A feature can be opened often and still waste time. Measure **outcomes**: the **acceptance rate** of suggestions, the share of outputs **edited heavily** or discarded, the **time to complete the task** with and without the feature, the **error rate** found downstream (support tickets, corrections, reverts) and **retention**, meaning whether people keep using it after the first week. Compare against a **control group** when you can, because novelty inflates early numbers.',
        'Combine those numbers with **qualitative review**. Read a sample of real conversations and drafts every week (with the privacy rules your product requires), tag failures by type and let the tags decide the work: retrieval problems, prompt problems, missing tools, bad UI. Track **cost per successful task**, not just cost per request, and watch the **guardrail metrics** from the evals lesson, such as refusal rate and validation failures. A feature that is liked but loses money or leaks data is not successful.',
        'Finally, accept that this work is never finished. Models change, user expectations move, and data drifts. Plan for **continuous evaluation**, a way to **roll back** a prompt or model quickly, **feature flags** for gradual rollout, and a clear owner. The teams that do well with AI features are not the ones with the cleverest prompt, but the ones that built a loop of shipping, measuring, reading real examples and improving.',
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [People + AI Guidebook](https://pair.withgoogle.com/guidebook/) collects research-based patterns for human-AI interaction. The [AI SDK chatbot documentation](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot) shows common UI building blocks, and the [Anthropic prompt engineering guide](https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview) helps with steering. Use these ideas together with your own user research.',
      ],
    },
  ],
  takeaways: [
    'Chat is not the default; inline suggestions, commands and background automation often fit better.',
    'The more autonomous the feature, the more visibility, undo and limits it needs; start with suggest.',
    'Prefer tasks where checking is easier than creating.',
    'Set honest expectations, label AI content and give example actions in the empty state.',
    'Make output editable, reversible and steerable, and make mistakes cheap to notice, fix and report.',
    'Measure outcomes such as acceptance, edits, time saved, downstream errors and cost per successful task.',
  ],
  recall: [
    {
      prompt: 'Name four shapes an AI feature can take.',
      answer: 'Inline suggestion, command or button, chat, and background automation.',
    },
    {
      prompt: 'What are the three levels of autonomy to move through?',
      answer: 'Suggest (a person decides), act with confirmation, and act and report for low-risk reversible tasks.',
    },
    {
      prompt: 'Why prefer tasks where checking is easier than creating?',
      answer: 'Verifying a draft, summary or choice is faster than producing it, so the feature saves time even when it is sometimes wrong.',
    },
    {
      prompt: 'Why is a usage count a poor success metric?',
      answer: 'It shows curiosity and not value. Acceptance, edits, time saved, downstream errors and retention show whether it helps.',
    },
  ],
  exercises: [
    {
      title: 'Choose and justify the interface',
      prompt:
        'For each of these, pick a shape (inline suggestion, command, chat or background automation), the autonomy level and the key control: (a) alt text for uploaded images, (b) answering questions about a 200-page contract, (c) tagging 5,000 support tickets a day, (d) rewriting a paragraph in a document editor.',
      starter: {
        lang: 'text',
        file: 'choices.txt',
        code: `(a) alt text:
(b) contract Q&A:
(c) ticket tagging:
(d) paragraph rewrite:`,
      },
      hints: [
        'Which of these has a high volume and review afterwards?',
        'Where must the answer be checkable against a source?',
        'Which action should be one click and easily undone?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `(a) Inline suggestion in the upload form, editable, suggest-only; the user confirms or edits before publishing.
(b) Chat with retrieval; answers cite clause and page, "not found in the contract" state, no legal advice claims.
(c) Background automation with confidence threshold; low-confidence tickets go to a person; sample review and an audit log.
(d) Command ("Rewrite", Shorter, Friendlier) shown as a diff with Accept, Reject and Undo.`,
        },
      ],
      explanation:
        'Each choice matches the task: inline for something already being done, chat only where open questions need sources, automation where volume demands review afterwards, and a diff with undo for edits.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small AI-assisted feature built as an inline suggestion with edit, accept, undo, feedback and an outcome measurement plan.',
    minutes: 90,
    steps: [
      'Choose one task you already do in an app (for example drafting a short description). Write down why an inline suggestion or command fits better than chat.',
      'Build it: a button creates a streamed draft in an editable field, with Stop, Accept, Regenerate and Undo, an "AI draft" label and two steering chips.',
      'Add thumbs-up and thumbs-down with a reason, and record whether each draft was accepted unchanged, edited or discarded.',
      'Write a measurement plan with three outcome metrics, one guardrail metric and the failure types you will tag, then try it on five real tasks and note what you learned.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which situation suits an inline suggestion better than a chat box?',
      [
        'Completing text the user is already writing',
        'Open-ended research across many topics',
        'Long back-and-forth planning sessions',
        'Asking about unrelated company policies',
      ],
      0,
      'Inline suggestions appear in the flow of work and cost one keystroke to accept. Chat suits open-ended, multi-turn exploration.',
    ),
    q(
      undefined,
      'A new feature drafts replies. What is the safest starting autonomy level?',
      [
        'Suggest, and let the person send',
        'Send automatically to save time',
        'Act first and report later',
        'Delete the original email',
      ],
      0,
      'Start with suggestions that a person approves. Move to more autonomy only after quality is measured and the actions are low-risk and reversible.',
    ),
    q(
      'Spot the bug',
      'What UX problem does this design have?',
      [
        'The text cannot be edited or undone',
        'The button has a short label that is easy to miss',
        'The text uses a normal font that blends in with the page',
        'The feature is hidden behind an extra click for users',
      ],
      0,
      'Locked output removes the user\'s control. Generated content should be editable, reversible and clearly labelled.',
      `<div className="ai-result">{result}</div>\n<button onClick={() => regenerate()}>Regenerate</button>\n// no edit, no accept, no undo, no label`,
    ),
    q(
      undefined,
      'Which metric best shows an AI drafting feature is helping?',
      [
        'Time to finish the task and the share of drafts kept',
        'The number of times the button was opened',
        'The length of the generated text',
        'The number of tokens produced',
      ],
      0,
      'Outcomes such as time saved and acceptance show value. Opens, length and tokens only show activity or cost.',
    ),
    q(
      'Which is better',
      'A feature gives long answers about a contract that users cannot verify. What is the best improvement?',
      [
        'Cite clauses and let users open them',
        'Make the replies longer and more confident',
        'Hide the model\'s uncertainty from users',
        'Add a friendly avatar to the chat',
      ],
      0,
      'Checking must be cheaper than doing the task. Citations that open the source make the answer verifiable at a glance.',
    ),
    q(
      undefined,
      'Where should the warning about possible mistakes appear?',
      [
        'Next to the generated content',
        'Only in the terms of service',
        'In a footer nobody scrolls to',
        'Nowhere, so as to build trust',
      ],
      0,
      'A short, honest note at the point of use helps people check what matters. A buried legal notice does not change behaviour.',
    ),
  ],
};
