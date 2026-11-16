import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const componentApiDesign: LessonSource = {
  id: 'senior-component-api-design',
  title: 'Designing a reusable component: API, state, styling and accessibility',
  level: 'Advanced',
  summary:
    'The UI-component side of frontend system design: define the subcomponents, the external API, the internal state, how developers customise appearance, accessibility and performance, with a worked data table and the trade-offs between configuration, composition and headless approaches.',
  objectives: [
    'Walk through a UI-component design in order: subcomponents, public API, internal state, customisation, then accessibility and performance',
    'Choose between a configuration API, a compound API and a headless approach and justify it',
    'Design the styling, theming, controlled-state and escape-hatch story so the component is hard to misuse',
  ],
  sections: [
    {
      heading: 'The second kind of frontend system design question',
      paragraphs: [
        'Frontend system design questions fall into two kinds. **Applications** (a news feed, chat, a video site) test architecture, data flow and rendering strategy. **UI components** (autocomplete, modal, dropdown, date picker, rich text editor, data table, image carousel) test whether you can design something that **other developers will use**. Guides note that component prompts almost always target the interaction-heavy and accessibility-heavy set, so preparation should emphasise keyboard navigation, focus management and ARIA alongside the visible behaviour.',
        'Use a fixed order so that you never freeze. First, **list the subcomponents** (an autocomplete has an input, a list, options and maybe a status message). Second, define the **external API**: the props, events and slots a developer sees, because this is what other teams live with. Third, describe the **internal state** and who owns it. Fourth, explain how developers **customise appearance and behaviour**. Fifth, go deep on **accessibility, performance, security and edge cases** that matter for this component. You may be asked for a little code to show the component hierarchy, the shape of the state or one non-trivial piece of logic, so be ready to type those.',
        'The goal is a component that is **hard to misuse and easy to extend**. That means accessible defaults (the right roles, keyboard handling and labels without the caller doing anything), predictable state ownership, composition for variation, and escape hatches only where they are needed. Every prop you add is a promise that you must keep, so a small, well-chosen API beats a large flexible one. Say this out loud, because it shows that you design for the people who consume the component, not only for the one screen in front of you.',
      ],
    },
    {
      heading: 'API styles and the customisation story',
      paragraphs: [
        'Three API styles recur. A **configuration API** takes data and options (`<Table columns={...} rows={...} sortable />`). It is quick to use for the common case and hard to extend, since every new need becomes a prop and a render callback. A **compound or composition API** gives parts the caller assembles (`<Table><Table.Head/><Table.Body/></Table>`), which allows free markup and ordering and shares state through context, at the price of more code per use. A **headless API** provides **behaviour and accessibility without markup or style**, usually as hooks (`useCombobox`) or unstyled parts, so the team supplies its own design. Libraries such as TanStack Table, Radix and Downshift follow this approach. A good answer picks one for the scenario: configuration for a closed internal widget, compound for a design system, headless when many products must look different on the same behaviour.',
        'Next, **state ownership**. Support both **controlled** use (the parent owns the value through `value` and `onChange`) and **uncontrolled** use (the component keeps its own state from a `defaultValue`), and say why: simple uses stay simple, while advanced uses can synchronise the state with the URL, a form or a store. Expose **events for meaningful changes** (`onSortChange`, not a raw click), keep derived values computed instead of stored, and make impossible states unrepresentable with unions (for example a `status` of `idle`, `loading`, `error` or `ready`).',
        'Then **styling and theming**, which interviewers always ask about. Options are class names and a `className` prop (simple, works with any CSS approach), **CSS custom properties** as design tokens (themeable at runtime, no JavaScript), data attributes for state (`data-state="open"`) that callers style, variants as a finite union (`size="sm" | "md"`) instead of boolean flags, slots for parts, and CSS-in-JS or utility classes if the team uses them. Provide a **polymorphic `as` prop** or an `asChild` pattern where a different element should be rendered (a button that renders a link), and forward refs and unknown props so the component composes. Offer an **escape hatch** for the unforeseen, such as passing through DOM attributes, but document it as an escape, not the main path.',
        'Finally, give the component **production qualities**. For accessibility, name the pattern (the WAI-ARIA Authoring Practices pattern for the combobox, dialog or grid), the roles and states, keyboard map, focus management and announcements. For performance, mention virtualising long lists, memoising rows, debouncing input and avoiding re-renders of the whole tree on every keystroke. For robustness, cover empty, loading and error states, internationalisation and right-to-left, very long content, touch targets and reduced motion. For maintainability, mention documentation through examples, visual and behavioural tests, semantic versioning and a deprecation policy for the API.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'DataTable.types.ts',
          code: `// A data table: small public API, controlled or uncontrolled sorting, parts for custom rendering.
export type SortState = { key: string; direction: 'asc' | 'desc' } | null;

export type Column<Row> = {
  key: string;
  header: string;                                            // text used for the accessible column name
  sortable?: boolean;
  cell?: (row: Row) => React.ReactNode;                      // render slot for custom cells
  width?: number | string;
};

export type DataTableProps<Row> = {
  columns: Column<Row>[];
  rows: Row[];
  getRowId: (row: Row) => string;                            // stable keys, never the array index

  // Sorting: controlled when sort is provided, uncontrolled otherwise.
  sort?: SortState;
  defaultSort?: SortState;
  onSortChange?: (sort: SortState) => void;

  status?: 'ready' | 'loading' | 'error';                    // one value, no isLoading and isError booleans
  emptyState?: React.ReactNode;
  caption: string;                                           // required: gives the table an accessible name
  className?: string;                                        // styling hook; tokens come from CSS custom properties
};

// Internal state the component owns: the uncontrolled sort and (if selectable) the selection set.
// Derived, never stored: the sorted rows, the aria-sort value for each header.`,
        },
      ],
      walkthrough: {
        title: 'Designing a data table in 35 minutes',
        steps: [
          'Clarify: "Is it client-side or server-side data? How many rows? Sorting, filtering, pagination, selection, column resize? Is it a shared design-system component or one screen?" Agree on a shared component with sorting, pagination and row selection over server data.',
          'List the subcomponents: the table, header cells with sort buttons, rows and cells, an empty state, a loading and error state, a pagination bar and a toolbar. Say which are separate parts in a compound API.',
          'Define the public API: columns with a cell render slot, rows with a stable row id, a required caption, sort and pagination as controlled-or-uncontrolled props with change events, and a `status` union. Write it as the type above.',
          'Describe the state: sort, page, selection and column widths, and what is derived. For server data, sorting and paging are requested from the API, so the table reports intent through `onSortChange` and does not sort locally.',
          'Cover customisation: a `className`, design tokens as CSS variables, data attributes for state such as `data-sorted`, cell render slots, and a headless hook `useTable` for teams that want different markup.',
          'Go deep: accessibility (a real table with caption, `th scope`, `aria-sort`, buttons in headers, a grid role only if cells are editable), performance (virtualise beyond a few hundred rows, memoise rows), and edge cases (empty, loading, error with retry, long text, sticky header, right-to-left). Close with testing and versioning.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Every prop is a promise',
        body: 'A small API with composition and sensible defaults ages better than a large configurable one. When asked to add an option, first ask whether composition or an escape hatch already covers it.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Read GreatFrontEnd\'s [types of front end system design questions](https://www.greatfrontend.com/front-end-system-design-playbook/types-of-questions) and the [RADIO framework](https://www.greatfrontend.com/front-end-system-design-playbook/framework), the [WAI-ARIA Authoring Practices](https://www.w3.org/WAI/ARIA/apg/) for exact keyboard behaviour, and the [TanStack Table docs](https://tanstack.com/table/latest) as a worked headless design. Design three components of your own (a combobox, a date picker and a modal) on paper before coding.',
      ],
    },
  ],
  takeaways: [
    'Component design questions test the API other developers live with, plus accessibility and edge cases.',
    'Follow an order: subcomponents, public API, internal state, customisation, then accessibility, performance and robustness.',
    'Choose configuration, compound or headless on purpose and say why.',
    'Support controlled and uncontrolled use, expose meaningful events and model status as a union.',
    'Style through className, CSS variables, data attributes, variants and slots, with an escape hatch documented as one.',
    'Every prop is a promise; prefer composition and accessible defaults.',
  ],
  recall: [
    {
      prompt: 'What are the two kinds of frontend system design questions?',
      answer: 'Applications such as a feed or chat, and UI components such as autocomplete, modal or data table.',
    },
    {
      prompt: 'What does a headless component provide?',
      answer: 'Behaviour and accessibility without markup or styling, usually as hooks or unstyled parts, so callers bring their own design.',
    },
    {
      prompt: 'How should a component expose appearance customisation?',
      answer: 'Through className, CSS custom properties as tokens, data attributes for state, finite variants and slots, with an escape hatch for the unforeseen.',
    },
    {
      prompt: 'Why use a status union instead of boolean flags?',
      answer: 'A union cannot represent impossible combinations like loading and error together, and it makes the rendering a simple switch.',
    },
  ],
  exercises: [
    {
      title: 'Design a combobox component',
      prompt:
        'Design a reusable combobox for a design system. Write the subcomponents, the public API as a type, the internal state, the customisation story, the ARIA roles and keyboard map, and five edge cases. Say whether you would make it configuration, compound or headless, and why.',
      starter: {
        lang: 'text',
        file: 'combobox.txt',
        code: `Subcomponents:
Public API (type):
Internal state / derived:
Customisation:
ARIA roles and keyboard map:
Edge cases (5):
API style and why:`,
      },
      hints: [
        'Which values can the parent control?',
        'What does focus do while the user arrows through options?',
        'What happens with an empty result, a slow response and a very long option label?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Subcomponents: Combobox (root, state), Input, Listbox, Option, Status (live region for results count).
API: value / defaultValue / onValueChange; inputValue / onInputChange; options or async loadOptions(query, signal); getOptionLabel; status 'idle'|'loading'|'error'|'ready'; emptyState; label (required); className.
State: open, active index, input text, selected value (controlled or not). Derived: filtered options, aria-activedescendant.
Customisation: className, CSS variables for tokens, data-state and data-highlighted attributes, render slot for option content, polymorphic root.
ARIA/keyboard: input role=combobox, aria-expanded, aria-controls, aria-autocomplete=list, aria-activedescendant; listbox and option roles; Down/Up move, Enter selects, Escape closes, Home/End move to first/last; focus stays in the input.
Edge cases: empty results message; stale async responses; very long labels; IME composition; mobile keyboards and touch targets; disabled options; RTL; announcing result count.
Style: compound plus a headless useCombobox hook, because a design system needs markup freedom and teams need identical keyboard and ARIA behaviour.`,
        },
      ],
      explanation:
        'The answer follows the fixed order, keeps focus in the input with aria-activedescendant, supports controlled and uncontrolled use, names concrete edge cases and chooses compound plus headless for a shared system.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A data table component with a typed public API, controlled and uncontrolled sorting, a status union, accessible markup, a headless hook and tests by role.',
    minutes: 180,
    steps: [
      'Write the types first (columns, rows, getRowId, sort, status, caption) and a short usage example for three different callers before building anything.',
      'Implement sorting with controlled and uncontrolled modes, aria-sort on headers, button headers, empty, loading and error states and stable row keys.',
      'Extract a `useTable` hook so a second component (a list) reuses the sorting logic. Test with Testing Library by role and name, and test keyboard operation.',
      'Write a one-page design note: API style chosen and why, the customisation story, how you would version the API, and the performance plan for 10,000 rows.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which API style provides behaviour and accessibility without markup?',
      [
        'Headless',
        'Configuration',
        'Inline-styled',
        'Class-based',
      ],
      0,
      'A headless component gives callers hooks or unstyled parts for behaviour and accessibility, so they can supply their own design.',
    ),
    q(
      undefined,
      'Why support both controlled and uncontrolled state?',
      [
        'Simple uses stay simple, advanced ones can sync state',
        'It makes the component render fewer times in every case',
        'It removes the need for any change events at all',
        'It lets the component avoid having a public API',
      ],
      0,
      'Uncontrolled use needs only a default value, while controlled use lets the parent synchronise with the URL, a form or a store.',
    ),
    q(
      'Spot the bug',
      'Reordering the rows keeps the wrong selection. What is wrong with this API?',
      [
        'Rows are keyed by array index',
        'The component takes a rows prop',
        'The columns have a header string',
        'The table has a className prop',
      ],
      0,
      'Index keys attach state to positions, not to rows. Require a stable getRowId so state follows the row when order changes.',
      `{rows.map((row, index) => (\n  <tr key={index}>...</tr>\n))}`,
    ),
    q(
      undefined,
      'Which is the best way to expose a loading and error state?',
      [
        'A single status union',
        'Separate isLoading and isError booleans',
        'A string message in a global variable',
        'Two unrelated callback props',
      ],
      0,
      'One status value rules out contradictions such as loading and error together and makes the render a simple switch.',
    ),
    q(
      'Which is better',
      'A team needs the same keyboard and ARIA behaviour but five different designs. What fits?',
      [
        'A headless hook plus parts',
        'One configuration prop per design',
        'Copying the component for each team',
        'A global stylesheet override',
      ],
      0,
      'A headless approach shares behaviour and accessibility while leaving markup and style to each product.',
    ),
    q(
      undefined,
      'What is the main reason to keep a component API small?',
      [
        'Every prop is a promise to maintain',
        'Small APIs run faster in the browser',
        'Large APIs are not allowed in TypeScript',
        'Props cannot be documented in examples',
      ],
      0,
      'Each prop must be supported, documented and kept compatible, so favour composition and a few well-chosen options.',
    ),
  ],
};
