import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const designComponentLibrary: LessonSource = {
  id: 'design-component-library',
  title: 'Design a design system: tokens, primitives, APIs and governance',
  level: 'Advanced',
  summary:
    'A worked design of a shared component library: how tokens, headless primitives and styled components fit together, how to shape component APIs so they last, how to package and test the library, and how to run it as a product with versioning and a contribution model.',
  objectives: [
    'Specify the requirements of a design system and choose between building, adopting and wrapping a library',
    'Design layered architecture and component APIs that are composable, accessible and stable',
    'Plan packaging, testing, documentation, versioning and governance so that teams actually adopt it',
  ],
  sections: [
    {
      heading: 'Requirements and the build-or-adopt decision',
      paragraphs: [
        'A **design system** is a shared set of design decisions and the code that implements them: tokens, components, patterns and the documentation and rules around them. Teams build one to ship **consistent interfaces faster**, to get **accessibility and quality by default** instead of re-solving a combobox in every app, and to change the look in one place. **Functional** requirements: a set of components (buttons, inputs, dialogs, menus, tables, toasts), theming including dark mode, and documentation with live examples. **Non-functional** requirements decide the design: **accessibility** (WCAG AA built in), **small bundles** (tree-shakeable, no heavy runtime), **SSR and Server Components** compatibility, **backwards compatibility** over years, **performance**, **internationalisation** and right-to-left support, and **framework fit** (React today, perhaps others later). Ask: how many teams and apps will consume it, who maintains it, and how different must each brand look?',
        'Before building, ask **whether to build at all**. A design system is a **product with users** (the developers and designers who consume it), and it needs a team, a roadmap and support. Options: **adopt** a complete library (Material UI, Ant Design, Chakra) for speed, accepting its look and its API; **adopt headless primitives** (Radix, React Aria, Headless UI) and **style them yourself**, which is the most common route to a custom, accessible system, and is the idea behind kits like shadcn/ui that copy component source into your repository; or **build from scratch**, which is justified only when you have unusual needs and the people to maintain it. Most teams should start by wrapping proven primitives with their own tokens and styles.',
        'Scope it small. Start with the **ten most used components**, in two or three real products, and extract the library from working code, not from imagination. A system designed ahead of its first consumer tends to be over-general, and one that nobody asked for tends to be ignored.',
      ],
    },
    {
      heading: 'Architecture: layers',
      paragraphs: [
        'A healthy system has **layers**, each depending only on the ones below. **Tokens** are the foundation: colours, spacing, type scale, radii, shadows, motion and breakpoints, defined in a neutral format (the W3C design tokens format) in three tiers, primitive, semantic and component, as in the CSS lesson, and **compiled** to CSS variables (and other platforms if needed) by a tool such as Style Dictionary. **Primitives** supply **behaviour and accessibility with no styling**: focus management, keyboard handling, ARIA wiring, positioning for popovers (Radix, React Aria or your own). **Components** combine a primitive with tokens and styles into the finished `Button`, `Dialog` or `Select`. **Patterns and templates** compose components into larger pieces such as a form layout, an empty state or a data table with filters.',
        'Keep **styling approach** simple and cheap at runtime: CSS variables for themes, and either CSS Modules, a utility approach or a zero-runtime tool such as vanilla-extract. **Runtime CSS-in-JS** adds JavaScript cost on every render and conflicts with Server Components, so it is a poor default for a shared library. Theming then means **overriding variables** under a `data-theme` attribute, with no component changes. Decide **where behaviour lives**: a library that exposes both the headless primitives and the styled components lets teams with unusual needs drop down a level without forking.',
        'Organise the code in a **monorepo** with separate packages (`tokens`, `primitives`, `ui`, `icons`, `docs`) and one set of build, lint and test rules. Document each component in **Storybook** (or similar), with its states, usage guidance, accessibility notes and do and do not examples, so the documentation, the visual tests and the development sandbox are the same artefact.',
      ],
    },
    {
      heading: 'Component API design',
      paragraphs: [
        'A component\'s API is a **long-lived contract**: every prop is something you must support, document and test, and removing one breaks consumers. A few principles keep APIs small and durable. **Prefer composition over configuration.** A `Card` that takes `children` and compound parts (`Card.Header`, `Card.Body`) adapts to cases that a prop list such as `title`, `subtitle`, `icon` and `footerText` never will, and avoids the "prop explosion" where each new need adds a flag. **Support both controlled and uncontrolled use** for stateful components (`value` and `onChange`, or `defaultValue`), and name events consistently.',
        '**Be accessible by default**: render the right element (`button`, not `div`), wire labels and descriptions, handle keyboard and focus, and make misuse hard, for example by **requiring an accessible name** on icon-only buttons through the type system. **Forward refs** (in React 19, `ref` is a prop) and spread the rest of the native props onto the root element, so consumers can add `aria-*`, `data-*` and event handlers. Provide an `asChild` or `as` option for polymorphism, with care for types. Expose **variants** as a small set of named values (`variant`, `size`) implemented with a helper such as class-variance-authority, and avoid free-form `style` and `className` overrides that let apps break the design, or allow them in a controlled way. State is exposed to CSS through **data attributes** (`data-state="open"`, `data-disabled`) that styles and tests can target.',
        'Design the **contract for change**. Follow **semantic versioning**: removing or renaming a prop is a major version. Deprecate first, with a warning in development and a documented replacement, and ship a **codemod** that migrates usages automatically, since the cost of a breaking change is multiplied by every consuming team. Keep a **changelog** (Changesets automates this with the pull request), and publish pre-release versions so that apps can test early.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Button.tsx',
          code: `import { cva, type VariantProps } from 'class-variance-authority';
import { forwardRef, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import styles from './Button.module.css';

const button = cva(styles.base, {
  variants: {
    variant: { primary: styles.primary, secondary: styles.secondary, ghost: styles.ghost },
    size: { sm: styles.sm, md: styles.md, lg: styles.lg },
  },
  defaultVariants: { variant: 'primary', size: 'md' },
});

type Base = ComponentPropsWithoutRef<'button'> & VariantProps<typeof button> & { loading?: boolean };

// Icon-only buttons must have an accessible name: enforce it in the type
type ButtonProps =
  | (Base & { children: ReactNode; 'aria-label'?: string })
  | (Base & { children?: undefined; 'aria-label': string; icon: ReactNode });

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant, size, loading = false, className, children, disabled, ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"                                    // safe default: never submits a form by accident
      className={button({ variant, size, className })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      data-loading={loading || undefined}              // a styling hook that is not a class name
      {...rest}                                        // consumers can add aria-*, data-* and handlers
    >
      {children}
    </button>
  );
});

// Usage
// <Button variant="secondary" onClick={save}>Save</Button>
// <Button aria-label="Delete order" icon={<TrashIcon />} />     // compiles
// <Button icon={<TrashIcon />} />                                // type error: no accessible name`,
        },
      ],
    },
    {
      heading: 'Packaging, testing and governance',
      paragraphs: [
        '**Packaging** decides the cost for consumers. Publish **ES modules** with `"sideEffects": false` and per-component entry points, so that bundlers tree-shake unused components and an app that imports `Button` does not pay for `DataTable`. Ship **type declarations**, keep CSS either as variables plus per-component stylesheets or extracted at build time, and mark client-only files with `"use client"` so that the library works inside Server Components. Avoid bundling React itself (a peer dependency), and avoid side effects at import time, such as injecting global styles. Check the **bundle cost** of each component in CI with a size limit.',
        'Test at several levels. **Unit and interaction tests** with Testing Library for behaviour and keyboard handling. **Accessibility tests** with axe on every story. **Visual regression tests** (Chromatic, or Playwright screenshots against the stories) so that a style change shows up as a diff to review. **Type tests** that the API rejects misuse. And **contract tests** in a real consuming app on each release candidate, since the library\'s own tests cannot find every integration problem. The stories double as the fixtures for all of them.',
        '**Governance** is what separates a library that is adopted from one that is ignored. Define **who owns it**, how a team **requests or contributes** a component (an RFC for new components, with a checklist of accessibility, tokens, docs and tests), and the **support** you offer (a channel, office hours, response times). **Measure adoption**: how many apps use it, the share of UI built from it, how many components are overridden or forked, and how long migrations take. Publish a **roadmap** and a **migration guide** for each major version, and **deprecate on a schedule**. Treat a request for an escape hatch as feedback: if many teams need it, the component is missing a variant.',
      ],
      walkthrough: {
        title: 'Shipping a breaking change to Button without breaking teams',
        steps: [
          'You want to rename `type="primary"` to `variant="primary"`, since `type` clashes with the native button type attribute.',
          'In the next minor release you add `variant`, keep `type` working, and log a development-only deprecation warning naming the replacement.',
          'You publish a codemod that rewrites usages across a repository, and a migration guide with before and after examples.',
          'You announce the deprecation with a removal date in the next major version, and track in your adoption dashboard which apps still use `type`.',
          'Teams run the codemod on their own schedule, and you help the stragglers directly.',
          'In the major release you remove `type`, publish the changelog entry with the migration steps, and no consumer is surprised.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Extract, do not invent',
        body: 'Build the first components from patterns that already exist in two or three real apps. A design system grown from real use fits its users, while one designed in advance is general in the wrong places.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Look at the headless primitives in [Radix UI](https://www.radix-ui.com/primitives) and [React Aria](https://react-spectrum.adobe.com/react-aria/), the approach of [shadcn/ui](https://ui.shadcn.com/), and [class-variance-authority](https://cva.style/docs) for variants. For tokens read the [Design Tokens specification](https://www.designtokens.org/) and [Style Dictionary](https://styledictionary.com/). Document and test with [Storybook](https://storybook.js.org/) and [Chromatic](https://www.chromatic.com/), version with [Changesets](https://github.com/changesets/changesets), and read Brad Frost\'s [Atomic Design](https://atomicdesign.bradfrost.com/) for vocabulary. Compare with the GreatFrontEnd [system design playbook](https://www.greatfrontend.com/front-end-system-design-playbook).',
      ],
    },
  ],
  takeaways: [
    'A design system is a product: it needs owners, a roadmap and support, and should be extracted from real use.',
    'Most teams should wrap proven headless primitives with their own tokens, instead of building behaviour from scratch.',
    'Layer it: tokens, primitives, components, then patterns, with theming through CSS variables.',
    'Prefer composition, support controlled and uncontrolled use, forward refs and make accessible use the default.',
    'Treat props as a long-lived contract: semantic versioning, deprecation warnings and codemods.',
    'Publish tree-shakeable ESM, test with stories (behaviour, axe, visual), and govern with RFCs, adoption metrics and migration guides.',
  ],
  recall: [
    {
      prompt: 'What are the layers of a design system?',
      answer: 'Tokens, then headless primitives for behaviour and accessibility, then styled components, then patterns and templates built from them.',
    },
    {
      prompt: 'Why prefer composition over many configuration props?',
      answer: 'Compound parts adapt to cases that a fixed prop list cannot, and avoid prop explosion where each new need adds another flag.',
    },
    {
      prompt: 'How do you ship a breaking change safely?',
      answer: 'Add the new API, keep the old one with a deprecation warning, publish a codemod and migration guide, schedule the removal for a major version and track adoption.',
    },
    {
      prompt: 'Why is runtime CSS-in-JS a poor default for a shared library?',
      answer: 'It adds JavaScript cost on every render and conflicts with Server Components, while CSS variables with static CSS are cheaper and theme easily.',
    },
  ],
  exercises: [
    {
      title: 'Review a proposed design system',
      prompt:
        'A team proposes: "build every component from scratch with divs, style with a runtime CSS-in-JS library, take title, subtitle, icon and footer props on Card, let apps pass any className, publish one big bundle, and ship changes whenever we feel like it." List at least eight problems, and write the improved architecture, API rules, packaging, testing and governance plan.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `Proposal:
- All behaviour written from scratch on div elements
- Runtime CSS-in-JS
- <Card title subtitle icon footer /> with many props
- Apps may pass any className and style
- One bundle exports everything, includes React
- Breaking changes whenever needed, announced in chat
- No docs; designers send screenshots`,
      },
      hints: [
        'What do consumers pay for in bytes, and what do they risk when the API changes?',
        'Which accessibility behaviour would have to be rebuilt by hand?',
        'How would teams learn what exists and request changes?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Problems: re-implementing accessibility and keyboard behaviour on divs is costly and error-prone; runtime CSS-in-JS adds
render cost and breaks with Server Components; the Card prop list explodes and cannot adapt; unrestricted className and
style let apps break the design; a single bundle that includes React has no tree shaking and duplicates React; unannounced
breaking changes break every consuming team; no documentation means no discoverability or consistent use; no tests,
versioning or governance.

Improved: layers of tokens (W3C format compiled to CSS variables), headless primitives (Radix or React Aria) and styled
components with CSS Modules or a zero-runtime tool, with theming through data-theme. Composition-first APIs (Card with
Header and Body), controlled and uncontrolled support, forwarded refs, native props spread, accessible by default with
types that require an accessible name, variants through cva, state exposed as data attributes, limited escape hatches.
Packaging: ESM with sideEffects false, per-component exports, React as a peer dependency, use client markers, type
declarations, bundle size limits in CI. Testing: Testing Library, axe and visual regression on every story, a contract test
in a real app. Governance: semver with Changesets, deprecation warnings and codemods, RFCs for new components, an owning
team and support channel, adoption metrics, a Storybook documentation site and a roadmap.
Trade-offs: wrapping primitives (less control, less risk) versus scratch building; strict variants (consistency) versus
flexibility (fit).`,
        },
      ],
      explanation:
        'The proposal costs consumers bytes and accessibility, and risks them with unmanaged change. The improved design layers primitives and tokens, shapes durable APIs, publishes a tree-shakeable package and governs change with versioning and documentation.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A small design system monorepo with tokens, a Button and a Dialog built on a headless primitive, Storybook with axe and visual tests, tree-shaking verified in a consuming app, and a documented deprecation with a codemod.',
    minutes: 110,
    steps: [
      'Create a pnpm workspace with `packages/tokens`, `packages/ui` and `apps/web`. Define tokens in JSON, compile them to CSS variables, and add light and dark themes switched by `data-theme`.',
      'Build `Button` with variants (cva), a forwarded ref, a type that requires an accessible name for icon-only use and data attributes for state. Build `Dialog` on Radix or React Aria and style it with the tokens.',
      'Add Storybook with an axe check on each story and a visual regression run. Publish the package locally, import only `Button` in the app and confirm in the bundle analyser that `Dialog` is not included.',
      'Rename a prop with the full deprecation process: a warning, a codemod script (jscodeshift) and a Changeset. Write a short governance doc covering ownership, RFCs and support.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which approach most teams should take for accessible behaviour in a new design system?',
      [
        'Wrap proven headless primitives with your own tokens',
        'Rebuild every widget on plain divs',
        'Copy markup from random snippets',
        'Skip accessibility until a later release',
      ],
      0,
      'Headless primitives already solve focus, keyboard and ARIA. Styling them with your tokens gives a custom look without re-solving those hard problems.',
    ),
    q(
      undefined,
      'Why does a Card with compound parts age better than one with many props?',
      [
        'Composition adapts to new cases without new flags',
        'Compound parts need less markup always',
        'Props cannot be typed in TypeScript',
        'Children make rendering faster',
      ],
      0,
      'A fixed prop list grows a flag for every new need, while composed parts let consumers arrange content the library did not anticipate.',
    ),
    q(
      'Spot the bug',
      'A consumer cannot add an aria-describedby or a test id to your Button. What is wrong with the component?',
      [
        'It never spreads the rest props on',
        'It chooses its styling with a variant prop',
        'It sets a default value for the type attribute',
        'It exposes a loading state to the consumers',
      ],
      0,
      'A shared component should forward its rest props, so that consumers can add native attributes and handlers without a new prop for each.',
      `export function Button({ variant, children }) {\n  return <button className={cls(variant)}>{children}</button>;\n}`,
    ),
    q(
      undefined,
      'What should accompany the removal of a prop in a major version?',
      [
        'A deprecation period and a codemod',
        'A short message posted in a team chat room',
        'Nothing at all, since majors are allowed to break',
        'A brand new package name for the whole library',
      ],
      0,
      'The cost of a breaking change is multiplied by every consumer. Warnings, automated migration and documentation make it cheap to adopt.',
    ),
    q(
      'Spot the bug',
      'An app that imports only Button still downloads the data table and its dependencies. What is the likely cause?',
      [
        'The library ships a single bundle',
        'The Button component has far too many variants',
        'The design tokens are written as CSS variables',
        'The documentation site is built with Storybook',
      ],
      0,
      'Without tree-shakeable ESM, per-component entry points and a sideEffects flag, bundlers cannot drop unused components, so everyone pays for everything.',
      `// package.json\n{ "main": "dist/bundle.cjs.js", "sideEffects": true }`,
    ),
    q(
      'Which is better',
      'A new component is proposed by a product team. How should the system handle the request?',
      [
        'An RFC with a quality checklist',
        'Accept it immediately with no review at all',
        'Reject every contribution made from outside the team',
        'Let each of the apps keep its very own copy',
      ],
      0,
      'A lightweight RFC with a quality checklist keeps contributions consistent and accessible, and prevents the library from either stagnating or becoming a dumping ground.',
    ),
  ],
};
