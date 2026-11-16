import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const browserMentalModel: LessonSource = {
  id: 'browser-mental-model',
  title: 'From URL to pixels: the browser mental model',
  level: 'Intermediate',
  summary:
    'What the browser does between typing a URL and seeing a page, and which of your decisions make that slower. Every later performance, framework and debugging lesson leans on this picture.',
  objectives: [
    'Trace a page load from navigation to first paint, naming each stage',
    'Predict what blocks rendering: CSS, synchronous scripts, images and fonts',
    'Choose between async, defer and a normal script tag for a given script',
  ],
  sections: [
    {
      heading: 'A page load is a pipeline',
      paragraphs: [
        'It is tempting to think of a browser as something that "shows HTML". It is closer to a factory with stages, and each stage can only start when the one before it has produced something. If you can name the stages, a slow page stops being a mystery and becomes a question: which stage is waiting, and for what?',
        'The first stages happen before any of your code runs. The browser resolves the domain name to an address, opens a connection, negotiates encryption, and sends an HTTP request. The server answers with bytes. This is the **network** part, and its cost is mostly out of your hands apart from how many round trips you ask for and how large the responses are.',
        'Then the **parsing** part begins, and it is streaming: the browser does not wait for the whole file. It turns the bytes into characters, the characters into tokens such as a start tag, and the tokens into nodes, which it links into a tree called the **DOM** (Document Object Model). In parallel, every stylesheet becomes a second tree, the **CSSOM**, which records which rules apply to which selectors. Neither tree is pixels yet. They are data structures that describe the page.',
      ],
    },
    {
      heading: 'From two trees to pixels',
      paragraphs: [
        'The browser combines the DOM and the CSSOM into a **render tree**: only the nodes that will actually be drawn, each with its computed styles. This is why `display: none` removes an element from the render tree entirely (it takes no space), while `visibility: hidden` keeps it (it still takes space, it just is not drawn). The head, script tags and anything marked `display: none` never make it in.',
        'Next comes **layout**: working out the size and position of every box. Layout depends on the viewport width, on the fonts, on the content of the text and on the box model, which is why changing one element can force the browser to recompute many others. After layout comes **paint**, which fills in the pixels for each box (text, colours, borders, images), and finally **compositing**, where separately painted layers, for example something being animated with `transform`, are stacked together on the GPU.',
        'The practical rule that falls out of this is the order of cost. Changing a property that only affects compositing (`transform`, `opacity`) is cheap. Changing one that affects paint (`color`, `box-shadow`) is more expensive. Changing one that affects layout (`width`, `top`, the text inside a box) is the most expensive, because it re-runs layout and then everything after it. You will meet this again in the performance track, and it explains why animating `left` is jankier than animating `transform`.',
      ],
      code: [
        {
          lang: 'html',
          file: 'index.html',
          code: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Pipeline demo</title>
    <link rel="stylesheet" href="/app.css" />        <!-- render-blocking -->
    <script src="/analytics.js" defer></script>      <!-- runs after parsing, in order -->
  </head>
  <body>
    <h1>Hello</h1>
    <p style="display: none">Not in the render tree</p>
    <p style="visibility: hidden">In the render tree, not drawn</p>
    <script src="/widget.js"></script>               <!-- parser-blocking: avoid here -->
  </body>
</html>`,
        },
      ],
    },
    {
      heading: 'What blocks what',
      paragraphs: [
        'Two facts explain most loading problems. First, **CSS blocks rendering**. The browser will not paint until it has the CSSOM, because painting with half the styles would flash unstyled content and then jump. Second, **a normal script blocks the parser**. When the parser meets `<script src>` it stops building the DOM, downloads and runs the script, and only then continues, because the script might call `document.write` or read the DOM so far. A script can also wait for stylesheets above it, since it may ask for computed styles.',
        'The `async` and `defer` attributes opt a script out of blocking the parser. Both download in parallel with parsing. They differ in when they run. An `async` script runs the moment it has downloaded, in whatever order scripts finish, which can interrupt parsing. A `defer` script waits until parsing is finished and then runs in document order. A good default is `defer` for scripts that touch the page and `async` for independent ones such as analytics. Scripts with `type="module"` are deferred by default.',
        'Browsers also help you. While the parser is stopped on a script, a lightweight **preload scanner** reads ahead through the raw HTML and starts downloading images, stylesheets and scripts it spots. This only works for resources that appear in the HTML. An image set from JavaScript, or a font named only inside a CSS file, is discovered late, which is the usual reason the main image of a page loads slowly.',
      ],
      callout: {
        tone: 'tip',
        title: 'Read the Network and Performance panels first',
        body: 'Before guessing, open DevTools, throttle the network, and record a page load in the Performance panel. The timeline shows when parsing, layout, paint and each request happened. A measurement of one page teaches more than any rule of thumb, and it is the habit that stops you optimising the wrong thing.',
      },
    },
    {
      heading: 'Why this matters more when an AI writes the code',
      paragraphs: [
        'An assistant will happily add a chart library with a script tag at the top of the head, an unsized hero image, or a font loaded from a stylesheet imported inside another stylesheet. All of it works. None of it looks wrong in a diff, and the page renders correctly on your fast laptop. Nothing in the generated code tells you it delayed first paint.',
        'The model you carry in your head is what lets you review that code. When you read a diff, you can ask three questions in a few seconds. Does anything here block rendering? Is every resource discoverable from the HTML? Will something shift when it loads? You are not memorising rules for their own sake: you are checking generated code against a picture of what the browser will do with it.',
      ],
      walkthrough: {
        title: 'One page load, step by step',
        steps: [
          'You navigate to a URL. The browser resolves the domain, connects, negotiates encryption and sends a GET request.',
          'The first bytes of HTML arrive. The parser starts building the DOM while the rest is still downloading.',
          'It meets a stylesheet link. Downloading starts, and rendering is now blocked until the CSSOM is built.',
          'It meets a script without `async` or `defer`. Parsing stops, the script downloads and runs, then parsing resumes.',
          'The DOM and CSSOM combine into a render tree. Hidden-with-`display: none` nodes are left out.',
          'Layout computes box sizes and positions. Paint draws them. Compositing stacks the layers, and the first pixels appear.',
          'Late arrivals, such as images and web fonts, trigger more layout and paint. If they have no reserved space, content shifts.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'These are the references to keep open while you work through the exercise: the [Critical Rendering Path course on web.dev](https://web.dev/articles/critical-rendering-path) for the pipeline in more detail, the [MDN guide to web performance](https://developer.mozilla.org/en-US/docs/Web/Performance) for the vocabulary, and the [DevTools Performance panel documentation](https://developer.chrome.com/docs/devtools/performance) for how to record and read a trace.',
      ],
    },
  ],
  takeaways: [
    'A page load is a pipeline: network, parse to DOM and CSSOM, render tree, layout, paint, composite.',
    'CSS blocks rendering, and a normal script blocks the parser.',
    '`defer` runs after parsing in order; `async` runs as soon as it downloads, in any order.',
    '`display: none` leaves the render tree; `visibility: hidden` stays in it.',
    'Layout changes cost more than paint changes, which cost more than composite-only changes.',
    'Resources the preload scanner cannot see in the HTML are found late.',
  ],
  recall: [
    {
      prompt: 'Name the stages between receiving HTML and seeing pixels, in order.',
      answer:
        'Parse HTML to the DOM and CSS to the CSSOM, combine them into the render tree, run layout, paint, then composite the layers.',
    },
    {
      prompt: 'What is the difference between `async` and `defer`?',
      answer:
        'Both download without blocking the parser. `async` runs as soon as it arrives, in any order. `defer` waits until parsing finishes and runs in document order.',
    },
    {
      prompt: 'What is the difference between `display: none` and `visibility: hidden`?',
      answer: '`display: none` removes the element from the render tree so it takes no space. `visibility: hidden` keeps its space but does not draw it.',
    },
    {
      prompt: 'Why does a font named only inside a CSS file load late?',
      answer: 'The preload scanner reads HTML, not CSS, so the font is discovered only after the stylesheet has downloaded and been parsed.',
    },
  ],
  exercises: [
    {
      title: 'Predict where first paint moves',
      prompt:
        'The page below has a stylesheet in the head and a script at the end of the body. For each change, say whether first paint happens earlier, later or the same, and why: (a) the stylesheet is made 10x larger, (b) the script gets `defer`, (c) the script is moved into the head with no attributes, (d) the paragraph is given `display: none`.',
      starter: {
        lang: 'html',
        file: 'page.html',
        code: `<head>
  <link rel="stylesheet" href="/app.css" />
</head>
<body>
  <h1>Title</h1>
  <p>Some text</p>
  <script src="/app.js"></script>
</body>`,
      },
      hints: [
        'First paint needs the CSSOM. What does that tell you about the stylesheet?',
        'A script at the very end of the body can only block what comes after it. What comes after it?',
        'A script in the head with no attributes stops the parser before it has seen the body at all.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `(a) Later. CSS blocks rendering, so a bigger stylesheet delays the CSSOM and the first paint.
(b) The same, or very slightly earlier. The script is already last, so it was not blocking the content above it.
    defer mostly changes when it runs relative to DOMContentLoaded.
(c) Later. The parser stops in the head, so the body is not even in the DOM until the script has run.
(d) The same. The paragraph is left out of the render tree, but the stylesheet and layout of the rest are unchanged.`,
        },
      ],
      explanation:
        'Rendering waits for the CSSOM, and a script blocks the parser only for what follows it. Placement and attributes decide how much content is held up.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'Three versions of one page, recorded in the Performance panel, with a written note on where first paint moved and why.',
    minutes: 30,
    steps: [
      'Create `index.html` with a heading, a paragraph and an image, plus a CSS file and a JavaScript file that each take about two seconds to serve (a small local server with an artificial delay works, or use DevTools network throttling).',
      'Version A: stylesheet in the head, script as a normal tag at the end of the body. Record a page load in the Performance panel and note when first paint happens.',
      'Version B: move the script into the head with no attributes and record again. Then add `defer` and record a third time.',
      'Write three sentences: what moved first paint, what did not, and which stage of the pipeline each change affected.',
      'Open the Network panel for Version B and find one resource the preload scanner could not discover. Say what you would change to make it discoverable.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which stage of a page load builds the CSSOM?',
      ['Parsing stylesheets', 'Layout of the boxes', 'Compositing the layers', 'Painting the pixels'],
      0,
      'The browser parses each stylesheet into the CSS Object Model, a tree of rules. Layout, paint and compositing come later and use the render tree built from the DOM and CSSOM.',
    ),
    q(
      'Predict the output',
      'The script below has no attributes and sits in the head. What does the console log?',
      ['null', '[object HTMLHeadingElement]', 'undefined', 'The heading text'],
      0,
      'A normal script stops the parser, so the body has not been parsed yet when it runs. `getElementById` finds nothing and returns `null`. With `defer` it would find the heading.',
      `<head>\n  <script>console.log(document.getElementById('title'));</script>\n</head>\n<body><h1 id="title">Hi</h1></body>`,
    ),
    q(
      undefined,
      'You add `defer` to a script. When does it run?',
      [
        'After the HTML is parsed, in document order',
        'The moment it finishes downloading, in any order',
        'Before any stylesheet has been requested',
        'Only after the load event has fired',
      ],
      0,
      '`defer` downloads in parallel with parsing and runs once the document has been parsed, keeping the order of the script tags. `async` is the one that runs as soon as it arrives.',
    ),
    q(
      'Which is better',
      'An analytics snippet does not read the page and nothing depends on it. Which attribute fits best?',
      ['`async`', '`defer`', 'No attribute, placed in the head', 'No attribute, placed above the stylesheet'],
      0,
      'Independent scripts that need no ordering are a good fit for `async`: they download without blocking the parser and run whenever they are ready. A plain tag in the head would block parsing.',
    ),
    q(
      undefined,
      'Which change usually delays first paint the most?',
      [
        'A larger stylesheet in the head',
        'A larger image far below the fold',
        'A bigger `defer`red script',
        'A longer paragraph in the footer',
      ],
      0,
      'CSS blocks rendering, so the browser waits for the whole stylesheet. A below-the-fold image or a deferred script does not hold up the first paint of the visible content.',
    ),
    q(
      'Spot the bug',
      'A generated page sets its main hero image like this. Why will the image start downloading late?',
      [
        'It is created by script, so the scanner cannot see it',
        'Images may only start downloading after the load event fires',
        'The container div has no width or height set in the CSS',
        'Deferred scripts hold back every image request on the page',
      ],
      0,
      'The preload scanner reads the HTML. An image URL that only exists inside a script is found after the script runs, so the download starts late. An `img` tag in the HTML is discovered immediately.',
      `<div id="hero"></div>\n<script defer>\n  document.getElementById('hero').innerHTML = '<img src="/hero.jpg">';\n</script>`,
    ),
  ],
};
