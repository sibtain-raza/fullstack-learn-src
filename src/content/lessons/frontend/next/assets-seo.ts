import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const nextAssetsSeo: LessonSource = {
  id: 'next-assets-seo',
  title: 'Images, fonts, metadata and SEO in Next.js',
  level: 'Intermediate',
  summary:
    'The built-in tools that handle the most common causes of poor Core Web Vitals and weak search and sharing previews: the image component, self-hosted fonts, scripts, and the metadata API with sitemaps and social images.',
  objectives: [
    'Use `next/image` and `next/font` to avoid layout shift and oversized downloads',
    'Set page metadata statically and dynamically, including Open Graph data, a sitemap and robots rules',
    'Load third-party scripts without blocking rendering and verify the result with Lighthouse',
  ],
  sections: [
    {
      heading: 'Images that do not hurt performance',
      paragraphs: [
        'Images are usually the largest files on a page and the biggest cause of a slow Largest Contentful Paint and of layout shift. The **`<Image>`** component from `next/image` handles the common fixes. It serves **responsive sizes** so a phone does not download a desktop image, converts to modern formats such as **WebP and AVIF** when the browser supports them, **lazy-loads** images below the fold, and **reserves space** from the `width` and `height` (or the intrinsic size of a statically imported file) so that nothing jumps when the image arrives. Optimised versions are generated on demand and cached.',
        'You still make the important decisions. Give each image a meaningful **`alt`**, or an empty one if it is decorative. Use the **`sizes`** prop to tell the browser how wide the image will actually be at each viewport width, such as `(min-width: 768px) 33vw, 100vw`, because without it the browser assumes the image fills the screen and picks a larger file than needed. Mark the **main image above the fold**, the likely LCP element, as high priority so it is not lazy-loaded and starts downloading early (the prop is named `priority` in many versions, so check the docs for yours). For images from other domains you must **allow the host** in the configuration, which stops your server from being used to optimise anyone\'s images.',
        'Optimisation is not a substitute for choosing a sensible source. Do not upload a 6000-pixel photograph for a 400-pixel slot, use SVG for icons and logos, and avoid animated GIFs where a muted looping video is far smaller. Remember that the optimisation needs a running server or a configured loader, so it works differently on a static export.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'app/products/[id]/page.tsx',
          code: `import Image from 'next/image';
import hero from '@/public/hero.jpg';                  // a static import gives width, height and a blur placeholder

export default function Page() {
  return (
    <>
      <Image
        src={hero}
        alt="A hand-thrown blue mug on a wooden table"
        placeholder="blur"
        priority                                        // above the fold: do not lazy-load (check your version's prop name)
        sizes="(min-width: 1024px) 50vw, 100vw"         // the real display width, so the right file is chosen
      />

      <Image
        src="https://images.example.com/cat/42.jpg"     // remote: the host must be allowed in next.config
        alt=""                                          // decorative: empty alt
        width={400}
        height={300}                                    // reserves space, so no layout shift
        sizes="(min-width: 768px) 33vw, 100vw"
      />
    </>
  );
}

// next.config.ts
// images: { remotePatterns: [{ protocol: 'https', hostname: 'images.example.com' }] }`,
        },
      ],
    },
    {
      heading: 'Fonts and scripts',
      paragraphs: [
        'Web fonts cause two problems: an extra request to another domain, and **layout shift** when text first renders in a fallback font and then swaps. **`next/font`** solves both. You import a Google font (or a local file) in code, and Next.js **downloads it at build time and serves it from your own domain**, so there is no request to Google at runtime, and it generates a **fallback with matching metrics** (`size-adjust`) so the swap barely moves the text. You apply it through a class name on `body`, or a CSS variable that your styles use.',
        'Third-party scripts such as analytics, chat widgets and tag managers are a leading cause of slow pages, because they compete for the main thread. The **`<Script>`** component from `next/script` lets you choose when they load with the `strategy` prop: `afterInteractive` (the default, after the page becomes interactive), `lazyOnload` (when the browser is idle) and, for scripts that must run first, `beforeInteractive`. Load only what you need, prefer `lazyOnload` for anything not essential, and measure the effect, since one badly behaved tag can undo all your image work.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'app/layout.tsx',
          code: `import { Inter } from 'next/font/google';
import Script from 'next/script';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap' });   // self-hosted at build time

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.className}>
      <body>
        {children}
        <Script src="https://analytics.example.com/script.js" strategy="lazyOnload" />
      </body>
    </html>
  );
}`,
        },
      ],
    },
    {
      heading: 'Metadata, sharing previews and search',
      paragraphs: [
        'Search engines and chat apps read the `<head>` of a page: the **title**, the **description**, the **canonical URL**, and **Open Graph** and Twitter tags that control the preview card when a link is shared. In the App Router, you do not write `<head>` tags by hand. You **export a `metadata` object** from a layout or page for static values, or an async **`generateMetadata`** function when they depend on data or params, such as a product title. Metadata merges down the tree, with a more specific page overriding the layout, and `title.template` such as `"%s | My Shop"` gives every page a consistent suffix.',
        'Beyond tags, a few files improve discovery. **`sitemap.ts`** returns a list of URLs that Next.js serves as a sitemap, and **`robots.ts`** returns the crawl rules. **`opengraph-image`** files, or a code-generated image, give each page a social preview. Because metadata is produced on the server and is in the first HTML, crawlers and link unfurlers see it without running JavaScript, which is the practical SEO benefit of server rendering.',
        'Technical SEO is mostly basics done consistently. Give each page a **unique title and description**, one `h1`, descriptive link text and image alt, a canonical URL when the same content can be reached at several, a fast page, and a working mobile layout. Return a real **404** for missing pages with `notFound()`, and use **redirects** for moved content. Do not hide content behind client-only rendering that crawlers may miss. These are the same practices that help accessibility and users, so they rarely conflict.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'app/products/[id]/page.tsx',
          code: `import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  const product = await getProduct(id);
  if (!product) return { title: 'Product not found' };

  return {
    title: product.name,                                   // becomes "Blue mug | My Shop" with a layout template
    description: product.summary,
    alternates: { canonical: '/products/' + id },
    openGraph: {
      title: product.name,
      description: product.summary,
      images: [{ url: product.imageUrl, width: 1200, height: 630 }],
    },
  };
}

// app/layout.tsx
// export const metadata: Metadata = {
//   metadataBase: new URL('https://shop.example.com'),
//   title: { default: 'My Shop', template: '%s | My Shop' },
// };

// app/sitemap.ts
// export default async function sitemap() {
//   const products = await getAllProducts();
//   return products.map((p) => ({ url: 'https://shop.example.com/products/' + p.id, lastModified: p.updatedAt }));
// }`,
        },
      ],
      walkthrough: {
        title: 'Checking that a page is ready to ship',
        steps: [
          'Run `next build` and `next start`, so you test the production build, not the dev server.',
          'Open View source on a product page and confirm that the title, description, canonical and Open Graph tags are in the raw HTML.',
          'Paste the URL into a link preview tool or share it in a chat, and check that the card shows the right title, description and image.',
          'Run Lighthouse on the page and read the LCP element. If it is an image, confirm it is high priority, correctly sized and not lazy-loaded.',
          'Check the Network panel for font and script requests. Fonts should come from your own domain, and non-essential scripts should load late.',
          'Open `/sitemap.xml` and `/robots.txt`, check that the URLs are right, then record the numbers so a later change can be compared with them.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Measure on the production build',
        body: 'Development mode compiles on demand and is much slower. Run Lighthouse against `next start`, with the CPU throttled, and compare Core Web Vitals before and after each change.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Next.js docs cover [images](https://nextjs.org/docs/app/getting-started/images), [fonts](https://nextjs.org/docs/app/getting-started/fonts) and [metadata and Open Graph images](https://nextjs.org/docs/app/getting-started/metadata-and-og-images), with API references for the [Image component](https://nextjs.org/docs/app/api-reference/components/image) and [generateMetadata](https://nextjs.org/docs/app/api-reference/functions/generate-metadata). For why this matters, read the web.dev guide to [optimizing LCP](https://web.dev/articles/optimize-lcp) and Google\'s [SEO starter guide](https://developers.google.com/search/docs/fundamentals/seo-starter-guide).',
      ],
    },
  ],
  takeaways: [
    '`next/image` resizes, converts, lazy-loads and reserves space, but you still write `alt` and `sizes`.',
    'Mark the above-the-fold image as high priority and never lazy-load the LCP image.',
    'Allow remote image hosts explicitly in the configuration.',
    '`next/font` self-hosts fonts at build time with matched fallbacks to avoid layout shift.',
    '`next/script` strategies control when third-party scripts load; prefer late loading.',
    'Export `metadata` or `generateMetadata`, add a sitemap and robots rules, and verify the raw HTML.',
  ],
  recall: [
    {
      prompt: 'What does the `sizes` prop on an image tell the browser?',
      answer: 'How wide the image will be displayed at each viewport width, so it can pick an appropriately sized file instead of assuming full width.',
    },
    {
      prompt: 'How does `next/font` avoid layout shift and extra requests?',
      answer: 'It downloads the font at build time and serves it from your domain, and generates a fallback font with matching metrics so the swap barely moves text.',
    },
    {
      prompt: 'When would you use `generateMetadata` instead of a `metadata` object?',
      answer: 'When the title, description or images depend on data or route params, such as the product shown on the page.',
    },
    {
      prompt: 'Why do you verify metadata in View source?',
      answer: 'Crawlers and link previews read the initial HTML, so the tags must be present there and not added later by client JavaScript.',
    },
  ],
  exercises: [
    {
      title: 'Fix the slow, invisible page',
      prompt:
        'The product page below has a poor LCP, layout shift and a weak share preview. Find the problems (at least six) and fix the component, the layout and the metadata. Then say what you would measure afterwards.',
      starter: {
        lang: 'tsx',
        file: 'exercise.tsx',
        code: `// app/layout.tsx
export default function RootLayout({ children }) {
  return (
    <html>
      <head>
        <link href="https://fonts.googleapis.com/css2?family=Inter&display=swap" rel="stylesheet" />
        <script src="https://chat.example.com/widget.js"></script>
      </head>
      <body>{children}</body>
    </html>
  );
}

// app/products/[id]/page.tsx
export default async function Page({ params }) {
  const p = await getProduct((await params).id);
  return (
    <>
      <img src={p.imageUrl} />
      <h1>{p.name}</h1>
    </>
  );
}`,
      },
      hints: [
        'Which tags in the head block rendering or add a third-party request?',
        'The image has no alt, no dimensions, no responsive sizes and no priority.',
        'Nothing sets the title, description or share image for the product.',
      ],
      solution: [
        {
          lang: 'tsx',
          file: 'exercise.tsx',
          code: `// app/layout.tsx
import { Inter } from 'next/font/google';
import Script from 'next/script';
const inter = Inter({ subsets: ['latin'], display: 'swap' });          // self-hosted, no layout shift

export const metadata = {
  metadataBase: new URL('https://shop.example.com'),
  title: { default: 'My Shop', template: '%s | My Shop' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.className}>                        {/* lang was missing */}
      <body>
        {children}
        <Script src="https://chat.example.com/widget.js" strategy="lazyOnload" />   {/* not blocking */}
      </body>
    </html>
  );
}

// app/products/[id]/page.tsx
import Image from 'next/image';
import type { Metadata } from 'next';

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const p = await getProduct((await params).id);
  return p
    ? { title: p.name, description: p.summary, openGraph: { images: [p.imageUrl] } }
    : { title: 'Not found' };
}

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const p = await getProduct((await params).id);
  return (
    <>
      <Image src={p.imageUrl} alt={p.name} width={800} height={600} priority
             sizes="(min-width: 768px) 50vw, 100vw" />
      <h1>{p.name}</h1>
    </>
  );
}
// Measure: LCP and CLS in Lighthouse on the production build, the Network panel for font and script
// timing, and the share preview in a link debugger. Compare with the numbers from before.`,
        },
      ],
      explanation:
        'The font and script no longer block rendering, the image has alt, a reserved size, responsive sizes and priority, and the page now has a title, description and share image. Measurement on a production build confirms each change.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A product page measured with Lighthouse before and after switching to next/image, next/font, next/script and metadata, with a table of LCP and CLS and a verified share preview.',
    minutes: 50,
    steps: [
      'Build a product page with a plain `img`, a Google Fonts stylesheet link and a third-party script. Run `next build` and `next start`, then record Lighthouse LCP, CLS and total blocking time.',
      'Replace the image with `next/image` (with `alt`, `sizes`, a priority hero and a static import), the font with `next/font`, and the script with `next/script` set to `lazyOnload`. Run Lighthouse again and record the changes.',
      'Add `generateMetadata`, a layout title template, `sitemap.ts` and `robots.ts`. Confirm all of them in View source and by opening `/sitemap.xml` and `/robots.txt`.',
      'Share the URL in a chat or a link preview tool and check the card. Then block the image host in the config on purpose to see the error, and fix it with `remotePatterns`.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does the `sizes` prop on `next/image` help the browser do?',
      [
        'Pick a file of the right width',
        'Compress the image on the server',
        'Add alt text automatically',
        'Preload every image in the page',
      ],
      0,
      '`sizes` states the displayed width at each viewport width, so the browser chooses an appropriately sized source from the responsive set.',
    ),
    q(
      'Spot the bug',
      'The hero image is the LCP element, and Lighthouse reports that it loads late. What is the likely cause?',
      [
        'It is lazy-loaded with no priority set',
        'It has an alt attribute describing the photo',
        'It was added with the Image component',
        'It is being served to visitors over HTTPS',
      ],
      0,
      'Images are lazy-loaded by default, which is wrong for an above-the-fold hero. Mark it high priority, using the prop named in your Next.js version, so it starts early.',
      `<Image src={hero} alt="Blue mug on a table" />   // the main image at the top of the page`,
    ),
    q(
      undefined,
      'How does `next/font` reduce layout shift?',
      [
        'It self-hosts the font with a matched fallback',
        'It hides all of the page text until the font loads',
        'It converts every piece of text into an image',
        'It disables font rendering across the page',
      ],
      0,
      'The font is fetched at build time and served from your domain, with a fallback adjusted to the same metrics, so the swap barely moves the layout.',
    ),
    q(
      undefined,
      'A chat widget script is not essential. Which loading strategy fits best?',
      ['lazyOnload', 'beforeInteractive', 'A script tag in the head', 'Loading it in a Server Component'],
      0,
      '`lazyOnload` waits until the browser is idle so the script does not compete with rendering. `beforeInteractive` is for scripts that must run first.',
    ),
    q(
      'Which is better',
      'The page title depends on the product being shown. How should you set metadata?',
      [
        'Export generateMetadata using the route params',
        'Hard-code one single title in the root layout',
        'Set document.title from inside an effect hook',
        'Add the page title inside of a CSS stylesheet',
      ],
      0,
      '`generateMetadata` runs on the server, so the title is in the initial HTML for crawlers and link previews. An effect would only set it in the browser.',
    ),
    q(
      'Spot the bug',
      'Share previews and search results show no description for any page. What is missing?',
      [
        'A metadata export with a description',
        'A noticeably larger base font size',
        'A service worker file for offline use',
        'A global CSS reset for every element',
      ],
      0,
      'Crawlers and link unfurlers read the head tags in the initial HTML, so each page needs metadata that supplies a title and a description.',
      `export default function Page() {\n  return <h1>Blue mug</h1>;   // no metadata export anywhere in this route\n}`,
    ),
  ],
};
