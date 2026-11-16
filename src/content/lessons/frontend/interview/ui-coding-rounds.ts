import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const uiCodingRounds: LessonSource = {
  id: 'interview-ui-coding-rounds',
  title: 'UI coding rounds: build a component in 45 minutes',
  level: 'Advanced',
  summary:
    'How to approach the live "build this component" interview: scope it, model the state, get a working version early, then add accessibility, edge cases and performance, with worked examples for a tabs widget and a star rating.',
  objectives: [
    'Run a time-boxed process: clarify, API and state first, working core, then polish and edge cases',
    'Build tabs and a star rating with correct state ownership, keyboard support and accessible roles',
    'Explain trade-offs aloud and recognise the follow-up questions interviewers ask about performance, testing and reuse',
  ],
  sections: [
    {
      heading: 'What the round is really testing',
      paragraphs: [
        'In a UI coding round you build a small component live, such as tabs, an accordion, a star rating, a modal, a to-do list or an autocomplete. The interviewer is not checking whether you remember a tutorial. They are watching **how you break down a vague request**, whether you reach a **working version early**, how you structure state, whether you think about **users who do not use a mouse**, and how you respond when requirements change halfway through.',
        'Use a fixed schedule. In the first five minutes, **clarify and agree the scope**: framework or plain JavaScript, what the props or API look like, which features are in ("controlled or uncontrolled? keyboard support? styling needed?"). Spend the next five on the **component API and the state** you will keep, written as a short comment or type. Then build the **core behaviour** in about twenty minutes and get it visibly working. Reserve the final stretch for **accessibility, edge cases, tests and performance**, and say what you would do next even if time runs out.',
        'Say what you are doing as you go. Naming your choices ("I will keep `activeIndex` in the parent so it can be controlled", "I will use buttons so that keyboard works for free") shows seniority, and it also gives the interviewer a chance to steer you before you waste time. If you get stuck, say what you are stuck on and try the smallest experiment. Silence is the one thing you cannot recover from.',
      ],
    },
    {
      heading: 'Example one: tabs with proper keyboard behaviour',
      paragraphs: [
        'Tabs look trivial and hide most of the good discussion. Start with the **state**: just the active tab id, derived from props if the component is controlled. The **markup** has a `tablist` containing `tab` buttons and one visible `tabpanel`, linked with `aria-controls` and `aria-labelledby`, and only the active tab is in the tab order (**roving `tabindex`**). The **keyboard model** from the ARIA Authoring Practices is Left and Right to move between tabs, Home and End to jump, with focus following selection in the simple "automatic activation" variant.',
        'Be ready for the follow-ups. **Controlled versus uncontrolled**: accept `value` and `onChange` for the controlled case and an optional `defaultValue` for the uncontrolled case. **Lazy panels**: render only the active panel, or keep others mounted but hidden to preserve their state, and say which and why. **Dynamic tabs**: ids must not depend on array position if tabs can be added or removed. **Right-to-left** languages swap the arrow keys. Mention testing with Testing Library by role and name (`getByRole("tab", { name: "Billing" })`), which also confirms the accessibility tree.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Tabs.tsx',
          code: `import { useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';

type Tab = { id: string; label: string; content: ReactNode };
type Props = { tabs: Tab[]; value?: string; defaultValue?: string; onChange?: (id: string) => void };

export function Tabs({ tabs, value, defaultValue, onChange }: Props) {
  const [inner, setInner] = useState(defaultValue ?? tabs[0]?.id);
  const active = value ?? inner;                          // controlled when value is provided
  const base = useId();
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});

  function select(id: string) {
    if (value === undefined) setInner(id);
    onChange?.(id);
    refs.current[id]?.focus();
  }

  function onKeyDown(event: KeyboardEvent) {
    const index = tabs.findIndex((t) => t.id === active);
    const last = tabs.length - 1;
    const target =
      event.key === 'ArrowRight' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' ? (index - 1 + tabs.length) % tabs.length
      : event.key === 'Home' ? 0
      : event.key === 'End' ? last
      : -1;
    if (target >= 0) {
      event.preventDefault();
      select(tabs[target].id);
    }
  }

  const current = tabs.find((t) => t.id === active);
  return (
    <div>
      <div role="tablist" aria-label="Sections" onKeyDown={onKeyDown}>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            ref={(el) => { refs.current[tab.id] = el; }}
            role="tab"
            id={\`\${base}-tab-\${tab.id}\`}
            aria-selected={tab.id === active}
            aria-controls={\`\${base}-panel-\${tab.id}\`}
            tabIndex={tab.id === active ? 0 : -1}        // roving tabindex: one stop in the tab order
            onClick={() => select(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {current ? (
        <div role="tabpanel" id={\`\${base}-panel-\${current.id}\`} aria-labelledby={\`\${base}-tab-\${current.id}\`} tabIndex={0}>
          {current.content}
        </div>
      ) : null}
    </div>
  );
}`,
        },
      ],
    },
    {
      heading: 'Example two: star rating, and handling changing requirements',
      paragraphs: [
        'A star rating shows how far a small component can go. The first version is state `rating` and five buttons, with **hover preview** held in a second state, `hover`, and the displayed value being `hover ?? rating`. Then the real questions arrive. **Half stars**: compute from the pointer position inside the star, or use two hit areas per star. **Keyboard and screen readers**: model it as a `radiogroup` of five `radio` inputs (visually styled), so arrows, labels and form submission work without custom code. **Read-only mode**, **clearing** the value, **different maximums** and **form integration** (a hidden input or a real radio input with a `name`) all follow naturally from that choice.',
        'This is where **changing requirements** are tested. Midway the interviewer may say "now it needs to support half stars" or "make it work in a form". Do not restart. Point to the part of your design that absorbs the change: the state is a number, so half stars only change how you compute it, and because the markup is radios, the form support is already there. If your structure cannot absorb it, say so and describe the refactor, which is also a good answer. Calm adaptation is what a senior engineer shows in such a round.',
        'Whatever the component, finish with a **checklist you say aloud**: keyboard operation and visible focus, accessible names and roles, empty, loading and error states where relevant, very long content and small screens, reduced motion, cleanup of listeners and timers, avoiding needless re-renders by keeping state as local as possible, and how you would test it. Even when you did not have time to implement these, **naming them with the fix** earns most of the credit.',
      ],
      walkthrough: {
        title: 'A 45 minute plan for a star rating',
        steps: [
          '0 to 5 minutes: ask about framework, half stars, read-only, form use and styling. Agree on five whole stars, controlled with `value` and `onChange`, and keyboard support.',
          '5 to 10 minutes: write the API as a type, `{ value, onChange, max = 5, readOnly }`, and decide the hover state is internal while the value is owned by the parent.',
          '10 to 25 minutes: render a `radiogroup` of radio inputs with labels, show filled stars for `hover ?? value`, and get click and hover working. Show it running before anything else.',
          '25 to 35 minutes: verify arrow-key behaviour comes free from radios, add a visible focus style and an accessible group label, and add read-only by disabling the inputs.',
          '35 to 42 minutes: the interviewer asks for half stars. Change the display calculation and add a second input per star at half value, explaining why the state shape did not change.',
          '42 to 45 minutes: say the remaining checklist (RTL, high contrast, tests with `getByRole("radio")`, memoising stars if the list is long) and what you would test first.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Use real elements first',
        body: 'Buttons, radio inputs and details elements bring keyboard handling, focus and semantics for free. Reaching for them first is faster to write, easier to defend and usually more accessible than a custom div.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [ARIA Authoring Practices patterns](https://www.w3.org/WAI/ARIA/apg/) give the exact keyboard behaviour for tabs, dialogs, comboboxes and more. Practise the format on [GreatFrontEnd UI questions](https://www.greatfrontend.com/prepare/system-design) (some free, some paid), read the [front end interview handbook](https://www.frontendinterviewhandbook.com/), and rebuild each component in plain JavaScript as well as React so that you can do either.',
      ],
    },
  ],
  takeaways: [
    'Run the round in phases: clarify, API and state, working core, then accessibility, edge cases and performance.',
    'Get something visibly working early, and narrate your decisions as you build.',
    'Prefer real elements (buttons, radios) so keyboard and semantics come free.',
    'Tabs need roles, linked ids, roving tabindex and arrow, Home and End keys; support controlled and uncontrolled use.',
    'Design state so that requirement changes are absorbed, and describe the refactor when they are not.',
    'End with a spoken checklist: keyboard, names and roles, states, cleanup, re-renders and tests.',
  ],
  recall: [
    {
      prompt: 'What is a roving tabindex?',
      answer: 'Only the active item has tabindex 0 and the others -1, so the group is a single tab stop and arrow keys move within it.',
    },
    {
      prompt: 'How do you support both controlled and uncontrolled use?',
      answer: 'Use the value prop when provided, otherwise internal state seeded by defaultValue, and call onChange in both cases.',
    },
    {
      prompt: 'Why model a star rating as radio inputs?',
      answer: 'Radios give arrow-key behaviour, labels, screen reader semantics and form submission without custom code.',
    },
    {
      prompt: 'What should you do when requirements change mid-interview?',
      answer: 'Point to the part of the design that absorbs the change, or say what refactor is needed, instead of restarting.',
    },
  ],
  exercises: [
    {
      title: 'Build an accordion in 30 minutes',
      prompt:
        'Build an accessible accordion. Allow a single open item by default and multiple open with a prop. Write the clarifying questions first, then the API and state, then the component, and finish by saying your spoken checklist. Time yourself and note what you ran out of time for.',
      starter: {
        lang: 'tsx',
        file: 'Accordion.tsx',
        code: `// Clarifying questions:
// 1.

type Item = { id: string; title: string; content: React.ReactNode };
type Props = { items: Item[]; multiple?: boolean };

export function Accordion({ items, multiple = false }: Props) {
  // your code
}`,
      },
      hints: [
        'A button inside a heading toggles each panel, with aria-expanded and aria-controls.',
        'Open ids can be a Set or an array in state; single mode keeps at most one.',
        'Arrow-key navigation between headers is optional in the pattern; mention it.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'Accordion.tsx',
          code: `import { useId, useState } from 'react';

type Item = { id: string; title: string; content: React.ReactNode };

export function Accordion({ items, multiple = false }: { items: Item[]; multiple?: boolean }) {
  const [open, setOpen] = useState<string[]>([]);
  const base = useId();

  function toggle(id: string) {
    setOpen((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : multiple ? [...current, id] : [id],
    );
  }

  return (
    <div>
      {items.map((item) => {
        const isOpen = open.includes(item.id);
        return (
          <section key={item.id}>
            <h3>
              <button type="button" aria-expanded={isOpen} aria-controls={\`\${base}-\${item.id}\`} onClick={() => toggle(item.id)}>
                {item.title}
              </button>
            </h3>
            <div id={\`\${base}-\${item.id}\`} role="region" aria-label={item.title} hidden={!isOpen}>
              {item.content}
            </div>
          </section>
        );
      })}
    </div>
  );
}`,
        },
      ],
      explanation:
        'Real buttons inside headings give keyboard and semantics for free, state is a list of open ids that handles single and multiple modes, and the hidden attribute removes closed content from the accessibility tree.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'Four components built under time limits (tabs, star rating, accordion, modal), each with keyboard support, tests by role and a short note of the follow-up questions you can answer.',
    minutes: 180,
    steps: [
      'Build tabs with controlled and uncontrolled use and the full keyboard model. Write Testing Library tests that find tabs by role and name and press the arrow keys.',
      'Build a star rating as a radiogroup with hover preview, read-only mode and half stars, and check it submits in a real form.',
      'Build an accordion and a modal dialog (focus moves in, is trapped, Escape closes, focus returns). Read the matching ARIA Authoring Practices pages and compare.',
      'Repeat two of them in plain JavaScript with no framework, timing yourself against a 45 minute limit, and write down what you would do next with ten more minutes.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What is the best first step in a live UI coding round?',
      [
        'Clarify scope and agree the API',
        'Start styling the component',
        'Write all the edge cases',
        'Install a component library',
      ],
      0,
      'Agreeing scope and the component API prevents wasted work and shows structured thinking. Build and polish come afterwards.',
    ),
    q(
      undefined,
      'In a tab list, what does the roving tabindex pattern do?',
      [
        'Makes the group one tab stop',
        'Makes every tab a tab stop',
        'Removes tabs from the keyboard',
        'Reorders tabs on focus',
      ],
      0,
      'Only the active tab has tabindex 0, so Tab enters and leaves the group in one step and arrow keys move between tabs.',
    ),
    q(
      'Spot the bug',
      'Keyboard users cannot operate this tab. What is wrong?',
      [
        'A div has no role and is not focusable',
        'The label text is too short',
        'The click handler uses an arrow function',
        'The class name has a hyphen',
      ],
      0,
      'A div is not focusable and has no role, so keyboards and screen readers cannot use it. Use a button with role tab and handle keys.',
      `<div className="tab" onClick={() => setActive(tab.id)}>\n  {tab.label}\n</div>`,
    ),
    q(
      undefined,
      'The interviewer asks the rating component to work inside a form. What design makes this easy?',
      [
        'Radio inputs sharing a name',
        'Divs with click handlers',
        'A canvas drawing of stars',
        'Images with alt text',
      ],
      0,
      'Real radio inputs submit with the form, and bring keyboard and screen reader behaviour with them.',
    ),
    q(
      'Which is better',
      'Halfway through, the requirements change. What should you do?',
      [
        'Say which part absorbs the change',
        'Start again from nothing',
        'Refuse to change the scope',
        'Stay silent and rewrite quickly',
      ],
      0,
      'Explaining how your design handles the change, or what refactor it needs, shows engineering judgement and keeps the interview collaborative.',
    ),
    q(
      undefined,
      'Which test query best checks tabs the way users and assistive tech see them?',
      [
        'getByRole("tab", { name: "Billing" })',
        'container.querySelector(".tab-2")',
        'getByTestId("third-div")',
        'getByText("Billing").parentNode',
      ],
      0,
      'Querying by role and accessible name tests what users get and confirms the semantics are correct.',
    ),
  ],
};
