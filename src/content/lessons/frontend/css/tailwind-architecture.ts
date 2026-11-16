import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const tailwindArchitecture: LessonSource = {
  id: 'css-tailwind-architecture',
  title: 'Organising CSS: CSS Modules, utility classes and Tailwind',
  level: 'Intermediate',
  summary:
    'The ways teams keep CSS maintainable as an app grows, how Tailwind works and what it costs, how to avoid its common mistakes, and a way to choose between utility classes, scoped modules and component libraries.',
  objectives: [
    'Compare global CSS, BEM, CSS Modules, utility-first CSS and runtime CSS-in-JS',
    'Use Tailwind variants, theme tokens and class merging correctly, and avoid dynamic class names',
    'Extract components, not classes, and choose an approach for a given project',
  ],
  sections: [
    {
      heading: 'The problem every approach is solving',
      paragraphs: [
        'CSS has a global namespace and a cascade. That is powerful for a small site and a hazard for a large app: a rule written for one page quietly changes another, nobody dares delete old selectors, and specificity battles grow. Every method of organising CSS is an answer to the same question, how do I make a style affect only what I intend, and let me delete it safely when the feature goes away?',
        'The answers fall into a few families. **Naming conventions** such as BEM (`.card__title--large`) keep global CSS predictable through discipline alone. **Scoped CSS** such as CSS Modules rewrites class names at build time so that `.title` in one file cannot collide with `.title` in another. **Utility-first CSS**, of which Tailwind is the best known, ships a vocabulary of small single-purpose classes and you compose them in the markup. **CSS-in-JS** writes styles next to components in JavaScript, and its runtime variants compute styles in the browser, which costs performance, while zero-runtime ones extract plain CSS at build time. **Component libraries** supply styled components so that you write little CSS at all.',
        'None is correct for every project. What matters is that a team picks one, applies it consistently and keeps the colors, spacing and type scale in design tokens, so that the approach changes how styles are written and not what the interface looks like.',
      ],
    },
    {
      heading: 'CSS Modules: scoping by default',
      paragraphs: [
        'A CSS Module is an ordinary CSS file, named `Card.module.css`, whose class names are made unique at build time. You import it as an object and use its properties as class names, so `styles.title` becomes something like `Card_title_x7f3a`. Collisions become impossible, a class that nothing imports is easy to spot and delete, and the CSS is plain, with full access to nesting, custom properties and every modern feature. Vite and Next.js support them with no setup.',
        'Modules suit teams that like writing real CSS and want strong isolation without learning a new vocabulary. Their limits are that you still invent class names, and that **global** concerns, a reset, tokens, typography, live elsewhere in a normal stylesheet. A good setup is one global file for tokens and base styles, and a module per component for everything else.',
      ],
      code: [
        {
          lang: 'css',
          file: 'Card.module.css',
          code: `.card {
  padding: var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius);
}
.title { font-weight: 600; }
.card:hover { box-shadow: var(--shadow-1); }`,
        },
        {
          lang: 'tsx',
          file: 'Card.tsx',
          code: `import styles from './Card.module.css';

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={styles.card}>
      <h2 className={styles.title}>{title}</h2>
      {children}
    </section>
  );
}`,
        },
      ],
    },
    {
      heading: 'Tailwind: utility classes and design tokens',
      paragraphs: [
        'Tailwind provides thousands of small classes, each doing one thing: `p-4` is padding, `flex` is `display: flex`, `text-lg` sets a size, `bg-blue-600` a background. You style by composing them on the element: `class="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"`. A build step scans your source files and generates CSS **only for the classes you actually use**, so the output stays small. You never invent a name, never leave the file you are editing, and styles are deleted along with the markup.',
        '**Variants** are prefixes that apply a class conditionally: `hover:`, `focus-visible:`, `disabled:`, `dark:` for dark mode, and responsive prefixes such as `md:` that mean "from the medium breakpoint upward", which is mobile first (`grid-cols-1 md:grid-cols-2`). The values come from a **theme**, a set of design tokens for spacing, colors, type and radii. In recent versions you define them in your CSS with `@theme`, and the utilities follow. That is the real strength: the vocabulary is constrained to your scale, so an interface built from it is consistent almost by default.',
        'The costs are real too. Long class lists make markup harder to read, so repeated patterns must be **extracted into components**, a React `Button`, not into new CSS classes with `@apply`, which brings the naming problem back. Combining classes conditionally needs a helper such as `clsx`, and **`tailwind-merge`** to resolve conflicts, because `p-2` and `p-4` on one element both appear in the HTML and the winner is decided by CSS order, not by their order in the class string. Many projects wrap both in a `cn()` function.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'Button.tsx',
          code: `import clsx from 'clsx';
import { twMerge } from 'tailwind-merge';

const cn = (...inputs: Parameters<typeof clsx>) => twMerge(clsx(inputs));

type ButtonProps = React.ComponentProps<'button'> & { variant?: 'primary' | 'ghost' };

const variants = {
  primary: 'bg-blue-600 text-white hover:bg-blue-700',
  ghost: 'bg-transparent text-blue-700 hover:bg-blue-50',
} as const;

export function Button({ variant = 'primary', className, ...props }: ButtonProps) {
  return (
    <button
      className={cn(
        'inline-flex items-center gap-2 rounded-lg px-4 py-2 font-medium',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600',
        'disabled:opacity-50',
        variants[variant],
        className,                       // callers can override, and twMerge resolves conflicts
      )}
      {...props}
    />
  );
}

// Usage: <Button className="px-8">Save</Button>   // px-8 replaces px-4, thanks to twMerge`,
        },
      ],
      walkthrough: {
        title: 'How Tailwind turns classes into CSS',
        steps: [
          'You write `class="px-4 hover:bg-blue-700 md:px-8"` in a component. Nothing is generated yet.',
          'At build time, Tailwind scans your source files for strings that look like class names and builds a list of those used.',
          'For each class it generates one rule from the theme: `px-4` becomes `padding-inline: 1rem`, taken from the spacing scale.',
          'Variants wrap rules: `hover:bg-blue-700` becomes a rule with a `:hover` selector, and `md:px-8` is placed inside a `min-width` media query.',
          'Only those rules go into the output stylesheet, so the file is small. A class that appears nowhere in the scanned source is not generated.',
          'That last point is why a class built by string concatenation, such as `` `bg-${color}-500` ``, fails: the scanner never sees the complete name, so the CSS is missing in production.',
        ],
      },
    },
    {
      heading: 'Choosing, and reviewing generated styles',
      paragraphs: [
        'A practical rule: choose **Tailwind** when you want speed, a constrained design vocabulary and styles that live in the component, and when the team is willing to learn the class names. Choose **CSS Modules** when you prefer writing standard CSS with strong scoping and a smaller change in habit. Choose a **component library** when design is not your differentiator and speed is. Avoid runtime CSS-in-JS in new performance-sensitive apps, because it adds JavaScript cost to every render. And whatever you choose, keep tokens in one place.',
        'Tailwind pairs well with AI-assisted work, because its vocabulary is regular and widely documented, so generated markup is usually valid. Review it for the typical faults: arbitrary values everywhere, such as `w-[347px]` and `text-[#4a90e2]`, which bypass the token scale; dynamically built class names that will not be generated; `outline-none` without a `focus-visible` replacement; and low-contrast text colors such as `text-gray-400` on white. These are the same accessibility and consistency issues as in plain CSS, in different clothes.',
      ],
      callout: {
        tone: 'warn',
        title: 'Never build class names from variables',
        body: 'Tailwind finds classes by scanning your source for complete strings. Write the full names in a lookup object, as in `{ red: "bg-red-500", blue: "bg-blue-500" }`, and pick one at runtime, instead of `bg-${color}-500`.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [Tailwind documentation](https://tailwindcss.com/docs) is excellent. Read the pages on [styling with utility classes](https://tailwindcss.com/docs/styling-with-utility-classes) and on [detecting classes in source files](https://tailwindcss.com/docs/detecting-classes-in-source-files), which explains the dynamic class problem. [tailwind-merge](https://github.com/dcastil/tailwind-merge) documents conflict resolution, and the [Vite features guide](https://vite.dev/guide/features.html) covers CSS Modules. For structure and tokens, review the previous lesson and the [Modern CSS Solutions](https://moderncss.dev/) site.',
      ],
    },
  ],
  takeaways: [
    'Every approach is trying to make styles local and safely deletable.',
    'CSS Modules scope class names at build time and keep real CSS.',
    'Tailwind generates only the classes it finds in your source, from a constrained theme.',
    'Variants such as `hover:`, `dark:` and `md:` apply utilities conditionally, mobile first.',
    'Extract components, not CSS classes, and merge classes with `clsx` and `tailwind-merge`.',
    'Never build class names dynamically; look out for arbitrary values and removed focus styles.',
  ],
  recall: [
    {
      prompt: 'How do CSS Modules prevent class name collisions?',
      answer: 'The build step rewrites each class name to a unique one per file, and you reference it as a property of the imported object.',
    },
    {
      prompt: 'Why does `` `bg-${color}-500` `` fail in Tailwind?',
      answer: 'Tailwind finds classes by scanning for complete strings, so a name built at runtime is never generated into the CSS.',
    },
    {
      prompt: 'What does `tailwind-merge` solve?',
      answer: 'When two conflicting utilities are on one element, it keeps the one intended, such as a caller\'s `px-8` over a default `px-4`.',
    },
    {
      prompt: 'What should you extract when Tailwind class lists repeat?',
      answer: 'A component, such as a React Button, rather than a new CSS class using `@apply`.',
    },
  ],
  exercises: [
    {
      title: 'Fix the generated Tailwind component',
      prompt:
        'The Badge component below was generated. Find at least five problems (token bypass, dynamic classes, accessibility, class conflicts, repetition) and rewrite it using a lookup object, `cn`, and a focus style where relevant.',
      starter: {
        lang: 'tsx',
        file: 'Badge.tsx',
        code: `export function Badge({ color, label, onRemove, className = '' }) {
  return (
    <span className={\`inline-flex items-center px-[13px] py-[3px] text-[#a0a0a0] bg-\${color}-100 \${className} px-2\`}>
      {label}
      <div className="ml-1 cursor-pointer outline-none" onClick={onRemove}>x</div>
    </span>
  );
}`,
      },
      hints: [
        'Which classes are built from a variable, and what will the scanner see?',
        'What does `px-[13px]` and `px-2` on the same element do?',
        'Is the remove control a real control, with a name and a focus style?',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'Badge.tsx',
          code: `import clsx from 'clsx';
import { twMerge } from 'tailwind-merge';
const cn = (...inputs: Parameters<typeof clsx>) => twMerge(clsx(inputs));

const colors = {
  blue: 'bg-blue-100 text-blue-900',
  green: 'bg-green-100 text-green-900',
  red: 'bg-red-100 text-red-900',
} as const;                                  // full class names, so the scanner finds them

interface BadgeProps {
  color: keyof typeof colors;
  label: string;
  onRemove?: () => void;
  className?: string;
}

export function Badge({ color, label, onRemove, className }: BadgeProps) {
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2 py-1 text-sm', colors[color], className)}>
      {label}
      {onRemove && (
        <button
          type="button"
          aria-label={\`Remove \${label}\`}
          onClick={onRemove}
          className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
        >
          <span aria-hidden="true">x</span>
        </button>
      )}
    </span>
  );
}`,
        },
      ],
      explanation:
        'The lookup object makes the classes visible to the scanner, `cn` resolves the padding conflict, tokens replace arbitrary values and low-contrast grey, and the remove control is a real, named, focusable button.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'The same card and button built three ways (global BEM, CSS Modules, Tailwind), with a written comparison, plus a Tailwind button using cn and a proof of the dynamic-class failure.',
    minutes: 45,
    steps: [
      'Build a card with a title, text and a button in three versions: BEM in a global stylesheet, CSS Modules, and Tailwind. Note lines of code, how you would delete the card, and what happens if two components use the name `title`.',
      'In the Tailwind version, create `Button` with `cn` and variants. Pass an overriding `className` and confirm `twMerge` resolves the conflict. Remove `twMerge` and watch it fail.',
      'Build a class name with a template string, run a production build, and show that the generated CSS lacks that class. Fix it with a lookup object.',
      'Search a Tailwind codebase for arbitrary values and `outline-none`. List what you would replace with tokens or `focus-visible` styles.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'In production the badge has no background color, though it worked in development with the dev server. What is the cause?',
      [
        'The class name is built dynamically',
        'Tailwind needs a runtime script',
        'The color prop must be a number',
        'The span element cannot have a background',
      ],
      0,
      'Tailwind generates only classes it can find as complete strings in the source. A name assembled from a variable is never seen, so its CSS is missing from the build.',
      `const cls = \`bg-\${color}-100\`;\nreturn <span className={cls}>{label}</span>;`,
    ),
    q(
      undefined,
      'What does the class `md:grid-cols-2` do?',
      [
        'Uses two columns from the medium breakpoint upward',
        'Uses two columns only on screens below the medium breakpoint',
        'Makes the element two columns wide',
        'Applies on hover at medium size',
      ],
      0,
      'Responsive prefixes are mobile first, so `md:` applies from the breakpoint upward and the unprefixed class covers smaller screens.',
    ),
    q(
      undefined,
      'A repeated pattern of ten classes appears in six places. What is the recommended way to reuse it?',
      [
        'Extract a component',
        'Add it to a global stylesheet with @apply',
        'Copy it into a comment',
        'Switch to inline styles',
      ],
      0,
      'Components capture structure, behaviour and styling together. `@apply` brings back naming and a global stylesheet, the problems utility classes avoid.',
    ),
    q(
      undefined,
      'Why use `tailwind-merge` in a `cn` helper?',
      [
        'It resolves conflicting utilities on one element',
        'It makes the browser CSS parser run faster',
        'It minifies every class name to one letter',
        'It generates the whole stylesheet at runtime',
      ],
      0,
      'When a component sets `px-4` and a caller passes `px-8`, both would be present. `tailwind-merge` keeps the intended one, so the override works.',
    ),
    q(
      'Which is better',
      'A team prefers writing standard CSS and wants class names that cannot collide. Which fits best?',
      [
        'CSS Modules',
        'A single global stylesheet',
        'Inline style attributes',
        'Runtime CSS-in-JS in every component',
      ],
      0,
      'CSS Modules rewrite class names per file at build time, so collisions are impossible while the CSS stays standard and free of runtime cost.',
    ),
    q(
      'Spot the bug',
      'A keyboard user cannot see which badge button is focused. What is wrong?',
      [
        'outline-none removed the focus ring entirely',
        'The remove button is really a plain div',
        'The label text is too long to read aloud',
        'The color name is missing from the lookup table object',
      ],
      0,
      'Removing the outline without a `focus-visible` style hides the focus indicator. Add something like `focus-visible:outline-2` to keep it visible for keyboard users.',
      `<button className="rounded-full outline-none" onClick={onRemove}>x</button>`,
    ),
  ],
};
