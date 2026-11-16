import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const i18nFlagsExperiments: LessonSource = {
  id: 'senior-i18n-flags-experiments',
  title: 'Internationalisation, feature flags and experiments',
  level: 'Advanced',
  summary:
    'Three cross-cutting concerns that senior system design answers should cover: building locale-aware and right-to-left UIs with the Intl APIs and logical CSS, rolling out safely with feature flags without flicker, and running experiments that give trustworthy results.',
  objectives: [
    'Design an i18n approach covering messages, plurals, formatting, direction and time zones with the platform Intl APIs',
    'Implement feature flags with server-side evaluation, gradual rollout, a kill switch and a cleanup process',
    'Explain how to run a front-end A/B test without flicker, sample-ratio errors or misleading conclusions',
  ],
  sections: [
    {
      heading: 'Internationalisation that survives real languages',
      paragraphs: [
        'Interviewers ask about internationalisation (**i18n**) and localisation (**l10n**) because it exposes assumptions that are invisible in English. i18n is building the product so that it **can** be adapted; l10n is adapting it for a locale. The areas to cover are **translation of text**, **locale-aware formatting** of numbers, dates, currencies and lists, **plural and gender rules**, **layout direction** for left-to-right and right-to-left languages, **sorting and text handling**, and **time zones and calendars**. A strong answer says that strings are never concatenated, because word order differs between languages, and that translators receive full sentences with named placeholders.',
        'Use the platform. The built-in **`Intl`** APIs handle most formatting: `Intl.NumberFormat` for numbers, currencies and units, `Intl.DateTimeFormat` for dates and times with a time zone, `Intl.RelativeTimeFormat` for "3 days ago", `Intl.ListFormat` for "A, B and C", `Intl.PluralRules` for the plural category (English has two, Arabic six) and `Intl.Collator` for locale-correct sorting and search. Messages that need plurals and variables use a format such as **ICU MessageFormat** (`{count, plural, one {# item} other {# items}}`), which libraries such as FormatJS and i18next support. Never hard-code `s` for plurals or a date pattern like `MM/DD/YYYY`.',
        'For layout, set `lang` and `dir` on the document, and write CSS with **logical properties** (`margin-inline-start`, `padding-inline`, `inset-inline-end`, `text-align: start`) instead of left and right, so that mirroring comes almost free. Icons with direction (arrows, back buttons) must flip while others (a play button, a clock) must not. Allow for **text expansion** (German and Finnish run long) with flexible layouts and no fixed-width buttons, avoid text in images, and test with a pseudo-locale that lengthens and accents every string. Store and transmit dates in UTC with an ISO format, and format at the edge for the user\'s zone. For delivery, load only the active locale\'s messages (split by route or namespace), choose the locale from the URL, user setting or `Accept-Language` in that order of trust, and make sure SEO pages have `hreflang` alternates.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'intl.ts',
          code: `// Platform formatting: no library needed for most of it.
const locale = 'de-DE';

new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(1234.5);   // "1.234,50 €"
new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'Europe/Berlin' }).format(new Date());
new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(-1, 'day');            // "gestern"
new Intl.ListFormat('en', { style: 'long', type: 'conjunction' }).format(['A', 'B', 'C']); // "A, B, and C"

// Plural categories differ by language: do not hard-code "s".
const rules = new Intl.PluralRules('en');
const messages = { one: '# item', other: '# items' } as const;
export const items = (n: number) => messages[rules.select(n) as keyof typeof messages].replace('#', String(n));

// CSS: logical properties mirror automatically when dir="rtl".
// .card { padding-inline: 1rem; margin-inline-start: auto; border-inline-start: 4px solid var(--accent); }`,
        },
      ],
    },
    {
      heading: 'Feature flags and experiments',
      paragraphs: [
        'A **feature flag** is a runtime switch that decouples **deployment** from **release**: code ships dark, then is turned on for a few users, then for everyone. The uses are different and should be named. **Release flags** gate unfinished work and are short-lived. **Ops flags and kill switches** turn off a risky feature in seconds without a deploy. **Permission or entitlement flags** control access by plan. **Experiment flags** assign users to variants. Mixing them leads to confusion, so give each flag an owner, a type and an expiry date.',
        'The frontend questions are about **where and when** flags are evaluated. Evaluate on the **server** (or at the edge) before rendering so that the first paint is correct, because evaluating after load in the browser causes **flicker**, where the old UI appears and then swaps. Pass the resolved values to the client in the initial payload and keep a safe **default** for when the flag service is slow or down, since the flag system must never be a single point of failure. Make assignment **sticky and deterministic** by hashing a stable user or device id, so a user sees the same experience on every visit and a gradual rollout from 1 to 10 to 100 percent only adds users. Test both flag states in CI, and treat flag-gated code as technical debt: remove the flag and the dead branch once the release is complete.',
        'An **A/B test** is a flag with measurement. A trustworthy one needs a clear **hypothesis and primary metric** decided in advance, **random assignment** at the right unit (user, not page view), a **sample size** large enough for the effect you care about, and enough **duration** to cover weekly cycles. Know the classic failures. A **sample ratio mismatch** (the split is not what you configured, such as 48/52 for a 50/50 test) means something is broken, often a redirect, a bot or flicker. **Peeking** at results and stopping when they look good inflates false positives. **Novelty effects** fade, and **multiple metrics** produce spurious wins. Guard against harm with **guardrail metrics** such as errors, latency and unsubscribe rates. Client-side tests also add JavaScript and flicker, so prefer server-side assignment for anything above the fold.',
      ],
      walkthrough: {
        title: 'Rolling out a new checkout safely',
        steps: [
          'The new checkout ships behind a release flag, off for everyone. Deployment and release are now separate decisions, and rollback is a switch, not a revert.',
          'The server evaluates the flag during rendering using a hashed user id, so the first paint is correct and there is no flicker. A default of "off" is used if the flag service times out after 100 milliseconds.',
          'Rollout starts at 1% of users, then 10%, with guardrail metrics watched at each step: payment error rate, page latency and checkout abandonment. A kill switch can turn it off in seconds.',
          'At 50% it becomes an experiment against the old flow with conversion as the primary metric. A sample ratio check shows 50.1 / 49.9, which is fine, and the test runs two full weeks to cover weekday and weekend behaviour.',
          'The result is a 2.1% conversion lift with no change in errors. The team ships to 100%.',
          'The flag has an owner and an expiry. Two weeks later the old flow, the flag and its tests are removed, so that the codebase does not carry both paths forever.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Flags are debt with an expiry date',
        body: 'Every flag doubles the states you must test. Give each an owner and a removal date, and delete the flag and the dead branch as soon as the rollout is done.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'MDN documents the [Intl APIs](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Intl) and [CSS logical properties](https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_logical_properties_and_values), web.dev covers [internationalisation](https://web.dev/learn/css/logical-properties), and the [FormatJS docs](https://formatjs.github.io/docs/intl-messageformat/) explain ICU messages. For flags and experiments, read your provider\'s guide on server-side evaluation and an article on sample ratio mismatch.',
      ],
    },
  ],
  takeaways: [
    'Never concatenate translated strings; use messages with named placeholders and ICU plural rules.',
    'Use the Intl APIs for numbers, dates, relative time, lists, plurals and sorting.',
    'Write CSS with logical properties, set lang and dir, and allow for text expansion.',
    'Flags decouple deploy from release; give each a type, owner and expiry, and remove them.',
    'Evaluate flags on the server with a safe default, deterministic and sticky assignment.',
    'Good experiments need a pre-set metric, random assignment, enough sample and guardrails, and watch for sample ratio mismatch and peeking.',
  ],
  recall: [
    {
      prompt: 'Why should strings never be concatenated for translation?',
      answer: 'Word order and plural forms differ by language, so translators need whole sentences with named placeholders.',
    },
    {
      prompt: 'Which CSS approach makes right-to-left support nearly free?',
      answer: 'Logical properties such as margin-inline-start and padding-inline, with dir set on the document.',
    },
    {
      prompt: 'Why evaluate feature flags on the server for the first render?',
      answer: 'Client-side evaluation after load causes flicker; server evaluation gives a correct first paint, with a safe default if the flag service is slow.',
    },
    {
      prompt: 'What does a sample ratio mismatch indicate?',
      answer: 'The actual split differs from the configured one, which usually means a bug such as redirects, bots or flicker, so results cannot be trusted.',
    },
  ],
  exercises: [
    {
      title: 'Internationalise and flag a feature',
      prompt:
        'A cart page shows "You have 3 items, total $12.50, delivery by 4 March". It must support English, German and Arabic, and a new "express delivery" row is being rolled out gradually. List the i18n changes (message, plural, formatting, layout) and the flag design (type, evaluation, rollout, guardrails, cleanup).',
      starter: {
        lang: 'text',
        file: 'cart.txt',
        code: `i18n: message and plural
i18n: number, currency, date
i18n: layout and direction
Flag: type, owner, expiry
Flag: where evaluated, default, assignment
Rollout steps and guardrails
Cleanup`,
      },
      hints: [
        'Arabic has more plural categories than English.',
        'What happens to padding and icons in right-to-left?',
        'What if the flag service is down when a user loads the page?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Message: one ICU string "{count, plural, one {# item} other {# items}}" per locale, with Arabic supplying all its categories; no concatenation.
Formatting: Intl.NumberFormat with the order currency; Intl.DateTimeFormat with the user's time zone, date stored in UTC; no hard-coded patterns.
Layout: lang and dir on html; logical CSS properties; flip directional icons only; allow text expansion; test with a pseudo-locale.
Flag: release flag "express-delivery", owner shipping team, expires in four weeks.
Evaluation: on the server before render with a hash of the user id; default off if the service times out; value passed in the initial payload.
Rollout: 1% then 10% then 50% then 100%; guardrails are checkout errors, latency and abandonment; a kill switch for emergencies.
Cleanup: remove the flag, the old branch and both tests two weeks after 100%.`,
        },
      ],
      explanation:
        'The answer uses ICU plurals and Intl formatting, logical CSS for direction, a server-evaluated sticky flag with a safe default, guardrail metrics and a planned cleanup.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small app localised into English, German and Arabic (with correct plurals, formatting and RTL layout) and a server-evaluated flag with deterministic percentage rollout and a kill switch.',
    minutes: 150,
    steps: [
      'Add messages for three locales using ICU plurals and the Intl APIs. Set lang and dir, and convert the CSS to logical properties. Check the layout in Arabic and with a pseudo-locale.',
      'Implement a flag function that hashes a user id into a bucket from 0 to 99 and returns true below the rollout percentage, with a default on error. Evaluate it on the server and pass the value to the client.',
      'Write tests that the same user always gets the same result, that raising the percentage only adds users and that a failing flag service returns the default.',
      'Write a short experiment plan with a hypothesis, the primary metric, guardrail metrics, the sample size estimate and the checks for sample ratio mismatch.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which API gives the correct plural category for a locale?',
      [
        'Intl.PluralRules',
        'Intl.Collator',
        'Array.prototype.at',
        'String.prototype.pad',
      ],
      0,
      'Intl.PluralRules returns the plural category for a number in a language, which varies from two categories in English to six in Arabic.',
    ),
    q(
      undefined,
      'Why use margin-inline-start instead of margin-left?',
      [
        'It mirrors in right-to-left',
        'It is supported by fewer browsers',
        'It makes the margin fixed in size',
        'It disables the cascade for margins',
      ],
      0,
      'Logical properties follow the writing direction, so the layout flips automatically when dir is rtl.',
    ),
    q(
      'Spot the bug',
      'Users see the old page for a moment and then it changes. What is the cause?',
      [
        'The flag is evaluated after load in the browser',
        'The flag has an expiry date set in the future',
        'The user id is hashed to a bucket number',
        'The rollout percentage is under one hundred',
      ],
      0,
      'Client-side evaluation after the first paint causes flicker. Evaluate on the server or edge so that the first render is correct.',
      `useEffect(() => {\n  fetch('/flags').then((r) => r.json()).then((flags) => setNewCheckout(flags.newCheckout));\n}, []);`,
    ),
    q(
      undefined,
      'A 50/50 test shows 46/54 users in each arm. What should you do?',
      [
        'Investigate a sample ratio mismatch',
        'Ship the better-performing arm now',
        'Ignore it because the numbers are close',
        'Stop measuring and rely on opinions',
      ],
      0,
      'A significant deviation from the planned split signals a bug in assignment or tracking, which invalidates the comparison until it is fixed.',
    ),
    q(
      'Which is better',
      'What should happen to a release flag after full rollout?',
      [
        'Remove the flag and the dead branch',
        'Keep it forever in case of changes',
        'Rename it to an experiment flag',
        'Turn it into a permanent kill switch',
      ],
      0,
      'Old flags double the states to test and understand. Release flags are temporary and should be deleted with their dead code.',
    ),
    q(
      undefined,
      'How should dates be stored and shown for global users?',
      [
        'Store in UTC, format at the edge',
        'Store as local text in each locale',
        'Store with the server time zone',
        'Store as MM/DD/YYYY strings only',
      ],
      0,
      'UTC with an ISO format is unambiguous. Format in the user\'s locale and time zone when displaying.',
    ),
  ],
};
