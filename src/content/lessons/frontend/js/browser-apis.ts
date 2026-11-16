import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const browserApis: LessonSource = {
  id: 'js-browser-apis',
  title: 'Browser APIs: history and routing, observers, files, drag and drop, clipboard',
  level: 'Intermediate',
  summary:
    'The platform features behind real interfaces: how the History API makes a single-page router work, the Resize and Mutation observers, reading files and creating downloads with `Blob`, native drag and drop, and the async clipboard, with the permission rules, accessibility gaps and cleanup each one needs.',
  objectives: [
    'Explain how a client-side router works using `pushState`, `popstate` and link interception',
    'Keep UI state in the URL with `URLSearchParams` and choose `pushState` or `replaceState` correctly',
    'Use `ResizeObserver` and `MutationObserver` without causing loops or leaks',
    'Read, preview and download files with `File`, `Blob` and object URLs, and know their limits',
    'Build drag and drop and clipboard features that have a keyboard and a failure path',
  ],
  sections: [
    {
      heading: 'The History API: how a single-page router works',
      paragraphs: [
        'A classic link makes the browser request a new document. A **single-page application** avoids that: it changes the URL and the view itself, so navigation is instant and state survives. The tool is the **History API**. `history.pushState(state, "", "/orders/42")` adds a new entry to the session history and changes the address bar **without loading anything**, and `history.replaceState(...)` overwrites the current entry instead. Neither fires an event, because your own code made the change. When the user presses **Back or Forward**, the browser changes the URL and fires **`popstate`** on `window`, and that is your cue to render whichever view matches `location.pathname`.',
        'That gives the whole recipe for a router, which frameworks such as React Router, TanStack Router and the Next.js client navigation wrap up. First, **intercept link clicks** on same-origin anchors: call `event.preventDefault()` and `pushState` instead, but only for a plain left click without Ctrl, Cmd, Shift or Alt held, and not for `target="_blank"`, `download` or external links, or you break "open in new tab". Second, **render from the URL**: a function that reads `location.pathname` and shows the matching view, called on load, after each `pushState`, and on `popstate`. Third, **handle deep links**: a user who opens or refreshes `/orders/42` makes a real request, so the server must return the app\'s `index.html` for unknown paths. This repository avoids that with **hash routing** (`#/lesson/...`), because changes after the `#` never reach the server and fire `hashchange`, at the price of less tidy URLs.',
        'Two details separate a toy from a good router. **Scroll and focus:** after a client-side navigation the browser does not scroll to top or move focus, so a keyboard or screen-reader user stays on the old link and hears nothing. Scroll to top (or to the hash target), move focus to the new page heading or a container with `tabindex="-1"`, and update `document.title`, ideally with a live region announcing the change. `history.scrollRestoration` controls whether Back restores the old scroll position. **The newer Navigation API** (`navigation.navigate()` and the `navigate` event) replaces the pushState-plus-popstate dance with one event that fires for every navigation, including link clicks and Back, but it is not yet available everywhere, so check support before relying on it.',
        'The **URL is state you get for free**: it can be shared, bookmarked, reloaded and navigated with Back. Search text, selected tab, filters, sort order and page number belong in the query string, read and written with `URLSearchParams` and `new URL()`. Choose the history method by intent. Use `pushState` for changes the user would think of as a **new page** (opening an item). Use `replaceState` for **refinements** such as every keystroke in a search box, otherwise Back has to be pressed twenty times to leave the page. Keep only **small, serialisable** data in the `state` argument, because it must survive reload and is cloned with the structured clone algorithm, so functions and DOM nodes are not allowed.',
      ],
      code: [
        {
          lang: 'js',
          file: 'router.js',
          code: `const routes = {
  '/': () => '<h1>Home</h1>',
  '/orders': () => '<h1>Orders</h1>',
};
const app = document.querySelector('#app');

function render() {
  const view = routes[location.pathname] ?? (() => '<h1>Not found</h1>');
  app.innerHTML = view();
  document.title = app.querySelector('h1').textContent;
  const heading = app.querySelector('h1');
  heading.tabIndex = -1;
  heading.focus();                       // tell keyboard and screen-reader users the page changed
  window.scrollTo(0, 0);
}

function navigate(url, { replace = false } = {}) {
  history[replace ? 'replaceState' : 'pushState']({}, '', url);   // no event fires: render ourselves
  render();
}

document.addEventListener('click', (event) => {
  const link = event.target.closest('a[href]');
  if (!link || link.target || link.hasAttribute('download')) return;
  if (event.defaultPrevented || event.button !== 0) return;               // left click only
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; // new tab etc.
  const url = new URL(link.href);
  if (url.origin !== location.origin) return;                             // external: let it load
  event.preventDefault();
  navigate(url.pathname + url.search + url.hash);
});

window.addEventListener('popstate', render);   // Back and Forward
render();

// URL as state: refine a search without filling the history
function setQuery(text) {
  const url = new URL(location.href);
  text ? url.searchParams.set('q', text) : url.searchParams.delete('q');
  navigate(url.pathname + url.search, { replace: true });   // replace, not push
}`,
        },
      ],
      walkthrough: {
        title: 'What happens when a user clicks a link, then presses Back',
        steps: [
          'The user is on `/`, and clicks `<a href="/orders">Orders</a>`. The document-level click handler runs before the browser follows the link.',
          'The handler checks that it is a plain left click, not `target="_blank"`, and the same origin. It calls `event.preventDefault()`, so the browser does not request a new document.',
          '`history.pushState({}, "", "/orders")` adds a history entry and changes the address bar. No request is sent and no event fires.',
          'The handler calls `render()` itself. It reads `location.pathname` (now `/orders`), builds the Orders view, sets the title, moves focus to the new heading, and scrolls to the top.',
          'The user presses Back. The browser moves to the earlier entry (`/`) and changes `location`, and fires `popstate`, because the navigation was not caused by your code.',
          'The `popstate` listener calls `render()` again, which now reads `/` and shows Home. If the user then refreshes on `/orders`, the browser makes a real request, and the server must answer with `index.html`, or they see a 404.',
        ],
      },
    },
    {
      heading: 'Observers: reacting to size and DOM changes',
      paragraphs: [
        'Before observers, code polled: it measured on a timer or a scroll event, which was wasteful and often wrong. Three **observers** now let the browser tell you when something changed. **`IntersectionObserver`** reports when an element enters or leaves the viewport or a scroll container (lazy loading, infinite scroll, "seen" tracking, sticky-header detection), as the loading and DOM lessons show. **`ResizeObserver`** reports when an element\'s **own box** changes size, whether from a window resize, a font load or the content changing. That is the right tool for a chart that redraws when its container changes, a component that switches layout by the space it has (as opposed to the viewport, which is what media queries see), or text-fitting code. **`MutationObserver`** reports changes to the **DOM tree** itself: child nodes added or removed (`childList`), attributes changed (`attributes`), text changed (`characterData`), optionally for the whole subtree. It is used to react to third-party scripts that insert nodes, to wait for an element to appear, and by testing and accessibility tools.',
        'All three share a shape: construct with a callback, call `observe(target, options)`, and in the callback receive a list of **entries or records**. The callback is **batched** and runs asynchronously, so you receive several changes at once rather than one per mutation. All three also need **cleanup**: call `disconnect()` or `unobserve(target)` when the component unmounts, or the observer keeps the element alive, which is a classic leak in React effects. Treat the observer as a subscription, and return the cleanup function from `useEffect`.',
        'Two pitfalls matter. **`ResizeObserver` loops:** if your callback changes the size of the element it is observing (for example it sets a height based on the width), the browser can deliver the change again in the same frame, and logs "ResizeObserver loop completed with undelivered notifications". The error is mostly harmless, but it points to a feedback loop. Break it by changing a *different* element, by writing the size inside `requestAnimationFrame`, or by using CSS (container queries) instead of script. **`MutationObserver` self-triggering:** if the callback itself mutates the observed subtree, it fires again, so set a guard flag, narrow `observe` to the exact nodes and attributes you care about, and avoid `subtree: true` on `document.body` unless necessary, because on a busy page it runs constantly.',
        'Before reaching for an observer, check for a declarative option. A **container query** (`@container`) reacts to a parent\'s size in CSS with no script. `loading="lazy"` handles most image lazy loading. `position: sticky` and `scroll-snap` replace many scroll listeners. Observers are for the cases where script has to know.',
      ],
      code: [
        {
          lang: 'js',
          file: 'observers.js',
          code: `// React: redraw a chart when its container resizes, and clean up on unmount
function useElementWidth(ref) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      setWidth(Math.round(entry.contentRect.width));   // read the entry: no layout thrashing
    });
    observer.observe(el);
    return () => observer.disconnect();                 // subscription: always clean up
  }, [ref]);
  return width;
}

// Wait for an element that a script will insert later
function waitFor(selector, root = document.body) {
  return new Promise((resolve) => {
    const found = root.querySelector(selector);
    if (found) return resolve(found);
    const observer = new MutationObserver(() => {
      const el = root.querySelector(selector);
      if (el) { observer.disconnect(); resolve(el); }   // stop observing once satisfied
    });
    observer.observe(root, { childList: true, subtree: true });
  });
}`,
        },
      ],
    },
    {
      heading: 'Files, Blobs and downloads',
      paragraphs: [
        'A **`Blob`** is an immutable chunk of binary data with a MIME type, and a **`File`** is a `Blob` with a name and a modified date, which is what you get from `<input type="file">` (as `input.files`) and from a drop. You rarely need to read the bytes at all: for upload, put the file in a **`FormData`** and `fetch` it, and let the browser stream it. When you do need the contents, use the promise methods `await file.text()`, `await file.arrayBuffer()` or `file.stream()`, which are simpler than the older callback-based **`FileReader`**.',
        'For a preview, avoid reading a big image into a string. **`URL.createObjectURL(file)`** returns a short `blob:` URL that points at the data in memory, and you can use it as an `<img src>`, a `<video src>` or a link `href`. The URL keeps the Blob alive until the page closes, so call **`URL.revokeObjectURL(url)`** once the image has loaded or the component unmounts. Forgetting this is a memory leak that grows with every selection. The same trick creates **downloads**: build a Blob from generated data (a CSV, a JSON export, a canvas image), make an object URL, set it as the `href` of an `<a download="report.csv">`, click it programmatically, and revoke the URL.',
        'Validate files in the browser for **user experience only**: check `file.size` and `file.type` before uploading so that people get instant feedback, but never treat the check as security. The type is a claim made by the OS or the page, easily forged, so the server must validate size, type and content again. Also set the `accept` attribute on the input, but remember it is a hint and users can override it. For very large files, send them in chunks with `file.slice(start, end)`, or upload straight to object storage with a signed URL, as the production lessons describe, instead of routing them through your server.',
        'Accessibility and privacy matter here. A custom upload button must stay a real, focusable control (a `<label for>` that points at the input, or a button that calls `input.click()`), and drag-and-drop zones must have the same button as an alternative. The browser only exposes files the user explicitly picks, so you cannot read arbitrary paths, and you should not display raw file names from other users without escaping them.',
      ],
      code: [
        {
          lang: 'js',
          file: 'files.js',
          code: `const input = document.querySelector('input[type=file]');
const preview = document.querySelector('#preview');

input.addEventListener('change', async () => {
  const file = input.files[0];
  if (!file) return;
  if (file.size > 5 * 1024 * 1024) return alert('Max 5 MB');   // UX only: the server must check too
  if (!file.type.startsWith('image/')) return alert('Choose an image');

  const url = URL.createObjectURL(file);          // cheap blob: URL, no reading into a string
  preview.src = url;
  preview.onload = () => URL.revokeObjectURL(url); // release the memory once displayed

  const body = new FormData();
  body.append('avatar', file);                     // streamed by the browser
  const response = await fetch('/api/avatar', { method: 'POST', body });
  if (!response.ok) throw new Error('Upload failed: ' + response.status);
});

// Download generated data
function download(filename, text, type = 'text/csv') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}`,
        },
      ],
    },
    {
      heading: 'Drag and drop, and the clipboard',
      paragraphs: [
        'The native **HTML drag and drop** API has four moving parts. Mark an element `draggable="true"`; on **`dragstart`** put data on the event with `event.dataTransfer.setData("text/plain", id)`; on the target, listen for **`dragover`** and call **`event.preventDefault()`**, which is what tells the browser the element accepts drops, and the step everyone forgets; then handle **`drop`**, read `dataTransfer.getData(...)` and call `preventDefault()` again to stop the browser opening a dropped file. For files dragged from the desktop, `event.dataTransfer.files` holds a list of `File` objects, the same ones you get from an input.',
        'Native drag and drop has real limits. It does **not work by keyboard**, it is unreliable on touch devices, and it gives screen-reader users no way to move things. So a draggable list needs an alternative that does the same job: "Move up" and "Move down" buttons, or a "Move to..." menu, and live-region announcements of the new position. For sortable lists and boards, most teams use a library such as dnd-kit, which adds pointer and keyboard sensors, accessible announcements and smooth animation, instead of the raw events. Build raw drag and drop only for simple cases such as a file drop zone, and always keep the file picker button beside it.',
        'The **async Clipboard API** is `navigator.clipboard`. `await navigator.clipboard.writeText(text)` copies, and `await navigator.clipboard.readText()` pastes. It requires a **secure context** (HTTPS or localhost). Writing works from a user gesture such as a click; reading triggers a **permission prompt** in most browsers, and can be refused, so handle the rejection and keep a manual fallback such as selecting the text so the user can press Ctrl+C. To copy images or rich text use `navigator.clipboard.write([new ClipboardItem({ "image/png": blob })])`. The older `document.execCommand("copy")` is deprecated, but it is sometimes still used as a fallback.',
        'To react when the user **pastes into your page**, use the `paste` event and read `event.clipboardData`: `getData("text/plain")` for text and `clipboardData.files` for pasted images, which is how chat apps and editors accept screenshots, with no permission prompt because the user performed the paste. Sanitise anything pasted as HTML, since it is untrusted input like any other (see the XSS lesson). Also tell users what happened: a "Copied" confirmation with `aria-live="polite"` is both friendlier and accessible, and the button that copies must still show an error if the write fails.',
      ],
      code: [
        {
          lang: 'js',
          file: 'dnd-clipboard.js',
          code: `// File drop zone with the picker as the accessible alternative
const zone = document.querySelector('#drop');
zone.addEventListener('dragover', (e) => e.preventDefault());       // REQUIRED: allows the drop
zone.addEventListener('drop', (e) => {
  e.preventDefault();                                                // stop the browser opening the file
  const files = [...e.dataTransfer.files];
  handleFiles(files);                                                // same handler as the <input>
});

// Copy with a visible, announced result and a failure path
async function copy(text, status) {
  try {
    await navigator.clipboard.writeText(text);                       // needs HTTPS and a user gesture
    status.textContent = 'Copied';                                   // status has aria-live="polite"
  } catch {
    status.textContent = 'Copy failed. Select the text and press Ctrl+C.';
  }
}

// Accept pasted screenshots (no permission prompt: the user did the paste)
document.addEventListener('paste', (e) => {
  const image = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
  if (image) { e.preventDefault(); handleFiles([image]); }
});`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Every API here can fail',
        body: 'Clipboard reads can be denied, object URLs leak if not revoked, observers leak if not disconnected, and drag and drop is invisible to keyboard users. Give each one a cleanup step, a failure message and an alternative, or it works only in the demo.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'MDN has the reference for the [History API](https://developer.mozilla.org/en-US/docs/Web/API/History_API), the [Navigation API](https://developer.mozilla.org/en-US/docs/Web/API/Navigation_API), [`ResizeObserver`](https://developer.mozilla.org/en-US/docs/Web/API/ResizeObserver), [`MutationObserver`](https://developer.mozilla.org/en-US/docs/Web/API/MutationObserver), the [File API](https://developer.mozilla.org/en-US/docs/Web/API/File_API), [HTML Drag and Drop](https://developer.mozilla.org/en-US/docs/Web/API/HTML_Drag_and_Drop_API) and the [Clipboard API](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API). web.dev has practical articles on [copying and pasting](https://web.dev/articles/async-clipboard) and on [accessible navigation in SPAs](https://web.dev/articles/accessibility-in-spas), and [dnd-kit](https://dndkit.com/) documents accessible sortable lists.',
      ],
    },
  ],
  takeaways: [
    'A client-side router is three things: intercept same-origin link clicks, `pushState` and render from `location`, and listen for `popstate` for Back and Forward.',
    'Deep links need the server to return `index.html`; hash routing avoids that. After navigating, move focus, scroll and update the title.',
    'Put shareable state in the query string: `pushState` for new pages, `replaceState` for refinements such as typing.',
    'Observers are subscriptions: `disconnect()` on cleanup, and avoid changing the thing you observe.',
    'Use object URLs for previews and downloads, and revoke them. File checks in the browser are UX, never security.',
    'Drag and drop needs `preventDefault()` on `dragover` and a keyboard alternative; clipboard calls need HTTPS and a failure path.',
  ],
  recall: [
    {
      prompt: 'Which event fires when the user presses Back, and does `pushState` fire one?',
      answer: '`popstate` fires on Back and Forward. `pushState` and `replaceState` fire no event, so your code must render the new view itself after calling them.',
    },
    {
      prompt: 'When should you use `replaceState` instead of `pushState`?',
      answer: 'For refinements of the same page, such as updating `?q=` on every keystroke, so Back leaves the page rather than stepping through every intermediate value. Use `pushState` for changes the user sees as a new page.',
    },
    {
      prompt: 'Why must a single-page app\'s server return `index.html` for unknown paths?',
      answer: 'A refresh or shared deep link such as `/orders/42` is a real HTTP request. If the server has no file or route for it, the user gets a 404 before your router ever loads. Hash routing avoids the problem.',
    },
    {
      prompt: 'What must you do after creating an object URL with `URL.createObjectURL`?',
      answer: 'Call `URL.revokeObjectURL(url)` once it is no longer needed (after the image loads or the component unmounts). Otherwise the Blob stays in memory until the page closes.',
    },
    {
      prompt: 'What two things does a drop target need, and what is the accessibility problem?',
      answer: 'A `dragover` handler that calls `preventDefault()` (to allow the drop) and a `drop` handler that reads the data and calls `preventDefault()`. Native drag and drop does not work by keyboard or reliably on touch, so provide buttons or a menu as an alternative.',
    },
  ],
  exercises: [
    {
      title: 'A tiny router with URL state, and a safe upload',
      prompt:
        'Build a page with links to `/`, `/files` and `/about`, plus a search box on `/files` that stores its text in `?q=`. (1) Navigation must not reload the page, must not break Ctrl-click, and must work with Back and Forward. (2) Typing in the search box must not add a history entry per keystroke, and reloading `/files?q=cat` must restore the box. (3) On `/files`, add an image picker that previews the choice using an object URL that is released, and rejects files over 2 MB. (4) After each navigation, focus moves to the page heading.',
      starter: {
        lang: 'js',
        file: 'app.js',
        code: `const app = document.querySelector('#app');

function render() {
  // TODO: read location.pathname and location.search, draw the view
}

// TODO: click interception, popstate, search box, image preview`,
      },
      hints: [
        'Intercept clicks on the document, and bail out for modifier keys, non-left buttons, target, download and other origins.',
        'pushState and replaceState fire no event, so call render() yourself after them. Back needs a popstate listener.',
        'For the search box, set the value from URLSearchParams on render, and update the URL with replaceState on input.',
        'Create the object URL on change, set it as the image source, and revoke it in the image onload handler (and before creating a new one).',
      ],
      solution: [
        {
          lang: 'js',
          file: 'app.js',
          code: `const app = document.querySelector('#app');
let previewUrl;

function render() {
  const params = new URLSearchParams(location.search);
  const path = location.pathname;
  if (path === '/files') {
    app.innerHTML = '<h1>Files</h1><input id="q" type="search" aria-label="Search"><input id="pick" type="file" accept="image/*"><img id="preview" alt="Preview">';
    app.querySelector('#q').value = params.get('q') ?? '';
  } else {
    app.innerHTML = '<h1>' + (path === '/about' ? 'About' : 'Home') + '</h1>';
  }
  const heading = app.querySelector('h1');
  document.title = heading.textContent;
  heading.tabIndex = -1;
  heading.focus();
}

function go(url, replace = false) {
  history[replace ? 'replaceState' : 'pushState']({}, '', url);
  render();
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || a.target || a.hasAttribute('download')) return;
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const url = new URL(a.href);
  if (url.origin !== location.origin) return;
  e.preventDefault();
  go(url.pathname + url.search);
});
window.addEventListener('popstate', render);

document.addEventListener('input', (e) => {
  if (e.target.id !== 'q') return;
  const url = new URL(location.href);
  e.target.value ? url.searchParams.set('q', e.target.value) : url.searchParams.delete('q');
  history.replaceState({}, '', url.pathname + url.search);   // refinement: no new entry, no re-render
});

document.addEventListener('change', (e) => {
  if (e.target.id !== 'pick') return;
  const file = e.target.files[0];
  if (!file || file.size > 2 * 1024 * 1024) { e.target.value = ''; return; }
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(file);
  const img = document.querySelector('#preview');
  img.onload = () => { URL.revokeObjectURL(previewUrl); previewUrl = undefined; };
  img.src = previewUrl;
});

render();`,
        },
      ],
      explanation:
        'The click handler leaves modified clicks and external links to the browser, so new tabs still work. The search box uses replaceState without re-rendering, so typing is not interrupted and Back is not polluted, and render restores it from the URL on load. The object URL is revoked once the image has loaded or when the next file replaces it. The heading focus after render tells keyboard and screen-reader users that the page changed. Remember the server must return index.html for /files on a refresh.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A working mini router with URL state and a file preview, verified for Back/Forward, new-tab clicks, refresh on a deep link, and memory release.',
    minutes: 40,
    steps: [
      'Build the exercise. Serve it with a dev server that has history fallback, then test: link click, Ctrl-click (new tab), Back, Forward, and refresh on `/files?q=cat`.',
      'Switch off the history fallback (or use a plain static server) and refresh on `/files`. Observe the 404, then add the fallback or switch to hash routing and compare the URLs.',
      'In the Memory panel, choose twenty images in a row with and without `revokeObjectURL`, take heap snapshots, and compare the number of retained Blobs.',
      'Add a `ResizeObserver` that logs the width of the preview, then change its callback to resize the observed element and read the console warning. Fix it by observing the wrapper instead.',
      'Add a "Copy link" button using `navigator.clipboard.writeText` with a status message, then test it with the permission denied in DevTools and make sure the fallback text appears.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'After `history.pushState({}, "", "/next")` runs, which statement about events is true?',
      [
        'No popstate event fires, so your code must update the view itself',
        'A popstate event fires immediately so the router can render',
        'The browser loads /next and fires a load event on the window',
        'A hashchange event fires because the address bar value changed',
      ],
      0,
      'pushState and replaceState change the URL and history entry silently. popstate fires only for navigation the browser performs, such as Back and Forward, so you call render yourself.',
      `history.pushState({}, '', '/next');\nwindow.addEventListener('popstate', () => console.log('popstate'));\n// does the log run here?`,
    ),
    q(
      'Spot the bug',
      'Users complain that Ctrl-click and middle-click on links no longer open a new tab. What is wrong with the handler?',
      [
        'It intercepts every click and never checks modifier keys or the button',
        'It uses pushState, which blocks new tabs from opening in all browsers',
        'It listens on the document instead of listening on each separate link',
        'It reads href, which is not allowed for links with a target attribute',
      ],
      0,
      'A router must leave clicks with Ctrl, Cmd, Shift, Alt or a non-left button, and links with target or download, to the browser. Intercepting everything breaks "open in new tab".',
      `document.addEventListener('click', (e) => {\n  const a = e.target.closest('a[href]');\n  if (!a) return;\n  e.preventDefault();\n  history.pushState({}, '', a.href);\n  render();\n});`,
    ),
    q(
      undefined,
      'A search box writes its text to the URL as the user types. Which approach keeps the Back button useful?',
      [
        'replaceState on each keystroke, so one history entry is updated',
        'pushState on each keystroke, so every step can be undone',
        'location.href assignment on each keystroke, so the page reloads',
        'sessionStorage on each keystroke, so the URL stays unchanged',
      ],
      0,
      'Refinements of the same page should replace the current entry. pushState on every keystroke would force the user to press Back many times to leave the page.',
    ),
    q(
      'Which is better',
      'A component draws a chart that must fit its container, which changes size when a sidebar opens. Which approach is best?',
      [
        'A ResizeObserver on the container, disconnected on unmount',
        'A window resize listener, because the sidebar changes the window',
        'A setInterval that measures the container once every second',
        'A media query on the viewport width that picks a chart size',
      ],
      0,
      'ResizeObserver reports changes to the element itself, including those the window never sees. Listeners on window miss container-only changes, and polling wastes work.',
    ),
    q(
      'Fill the blank',
      'The drop zone never accepts a file; the browser opens the image instead. Which call is missing from the dragover handler?',
      ['event.preventDefault()', 'event.stopImmediatePropagation()', 'event.dataTransfer.clear()', 'event.target.blur()'],
      0,
      'Calling preventDefault() on dragover tells the browser the element is a valid drop target. Without it, the drop event does not fire correctly, and the browser performs its default action.',
      `zone.addEventListener('dragover', (e) => {\n  /* what goes here? */\n});\nzone.addEventListener('drop', (e) => {\n  e.preventDefault();\n  handleFiles([...e.dataTransfer.files]);\n});`,
    ),
    q(
      undefined,
      'A page lets users preview images with URL.createObjectURL and gets slower after many selections. What is the likely cause?',
      [
        'The object URLs were never revoked, so every Blob stays in memory',
        'createObjectURL copies the image into the DOM as a base64 string',
        'The file input holds on to every previous file the user chose',
        'The browser caches each blob: URL on disk, which slows later reads',
      ],
      0,
      'An object URL keeps its Blob alive until revoked or until the document closes. Call URL.revokeObjectURL when the preview has loaded or is replaced.',
    ),
  ],
};
