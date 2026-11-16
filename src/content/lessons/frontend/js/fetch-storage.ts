import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const fetchStorage: LessonSource = {
  id: 'js-fetch-storage',
  title: 'Network requests and browser storage',
  level: 'Intermediate',
  summary:
    'How to send and read requests with `fetch`, why the browser blocks some of them with CORS, and which of cookies, `localStorage`, `sessionStorage` and IndexedDB to use for what, including what must never be stored there.',
  objectives: [
    'Send JSON and form requests with `fetch` and handle status codes and failures correctly',
    'Explain the same-origin policy and what CORS allows, and read a CORS error',
    'Choose the right browser storage for a piece of data and keep secrets out of script-readable storage',
  ],
  sections: [
    {
      heading: 'Talking to a server with fetch',
      paragraphs: [
        '`fetch(url, options)` sends an HTTP request and returns a promise for the **response**. The promise fulfils as soon as the server has sent the headers, before the body has arrived, and the body is a second asynchronous step: `await response.json()` for JSON, `response.text()` for text and `response.blob()` for files. Because the body can be read only once, call exactly one of these per response, or use `response.clone()` first.',
        'Remember the point from the promises lesson: `fetch` **rejects only when the request could not be made** (no network, blocked by CORS, aborted). A `404` or `500` is a successful response from the browser\'s point of view. Always check `response.ok` (status 200 to 299) and throw yourself for anything else. A small wrapper function that does this once, and throws a custom error with the status, saves repeating it across the app.',
        'For anything other than a plain GET, pass options. `method` sets `"POST"`, `"PUT"` or `"DELETE"`. `headers` sets values such as `Content-Type: application/json`. `body` carries the data: a string for JSON (use `JSON.stringify`), or a `FormData` object for forms and file uploads, in which case the browser sets the content type with the correct boundary for you, so do not set it yourself. Build URLs with the `URL` and `URLSearchParams` classes, which encode special characters, instead of concatenating strings.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'fetch.js',
          code: `async function api(path, { method = 'GET', body, signal } = {}) {
  const response = await fetch('/api' + path, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',                    // send cookies to our own site
    signal,
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);   // fetch does not reject on 4xx or 5xx
  return response.status === 204 ? null : response.json();
}

const url = new URL('/api/search', location.origin);
url.searchParams.set('q', 'cats & dogs');          // encoded for you
console.log(url.href);                             // .../api/search?q=cats+%26+dogs

await api('/todos', { method: 'POST', body: { title: 'Buy milk' } });

const form = new FormData(document.querySelector('form'));
await fetch('/api/upload', { method: 'POST', body: form });   // browser sets the content type`,
        },
      ],
    },
    {
      heading: 'The same-origin policy and CORS',
      paragraphs: [
        'An **origin** is the combination of scheme, host and port: `https://shop.example.com` and `https://api.example.com` are different origins. The **same-origin policy** is a browser rule that stops a page from one origin reading responses from another, so a malicious site cannot use your logged-in session to read your bank\'s data. It is enforced **by the browser**, not by the server, which is why the same request works in a terminal tool and fails in a page.',
        '**CORS** (cross-origin resource sharing) is the controlled way for a server to relax that rule. The server replies with headers such as `Access-Control-Allow-Origin: https://shop.example.com`, which tell the browser that this origin may read the response. For requests that could change data, such as a `POST` with JSON or any request with custom headers, the browser first sends a **preflight** `OPTIONS` request asking whether the real request is allowed, and only sends it if the answer says yes.',
        'Two points save hours of confusion. The error appears in the browser console, but the fix is on the **server** (or in a development proxy), not in your frontend code, and you cannot work around it from the page. And CORS only controls whether the **page may read the response**: the request may still have reached the server, so it never replaces proper authentication. When a request needs cookies across origins, both sides must opt in: `credentials: "include"` on the client and `Access-Control-Allow-Credentials: true` with a specific origin on the server.',
      ],
      walkthrough: {
        title: 'A cross-origin JSON POST with a preflight',
        steps: [
          'Your page at `https://shop.example.com` calls `fetch("https://api.example.com/orders", { method: "POST", headers: { "Content-Type": "application/json" }, ... })`.',
          'The request is cross-origin and not a simple one, so the browser pauses it and sends a preflight `OPTIONS` request with the method and headers it wants to use.',
          'The API replies with `Access-Control-Allow-Origin`, `Access-Control-Allow-Methods` and `Access-Control-Allow-Headers` that include your origin, the method and the header.',
          'The browser checks the answer. If anything is missing, it blocks the request and logs a CORS error, and your code receives a rejected promise with no details.',
          'If the preflight passes, the browser sends the real `POST`. The server handles it and responds, again including `Access-Control-Allow-Origin`.',
          'The browser lets your page read the response, so `await response.json()` works. The preflight result may be cached for a while, so later requests skip that step.',
        ],
      },
    },
    {
      heading: 'Where to keep data in the browser',
      paragraphs: [
        'There are four main places, and they differ in size, lifetime, who can read them and what they cost. **Cookies** are small (about 4 KB), are sent to the server with every matching request and can be set by the server. They can be marked `HttpOnly` so that scripts cannot read them, `Secure` so they travel only over HTTPS, and `SameSite` to limit cross-site sending. That makes them the right home for a session identifier. **`localStorage`** holds about 5 MB of strings per origin, persists until cleared, is shared by all tabs of the origin and is **synchronous**, so large reads block the main thread. **`sessionStorage`** is the same API but lasts only for one tab and its session.',
        '**IndexedDB** is a real, asynchronous database in the browser for large amounts of structured data, files and offline-first apps, with a more complex API that most people use through a small library. Choose by the data: a session identifier in an `HttpOnly` cookie, a theme or a draft in `localStorage`, one-tab wizard state in `sessionStorage`, and a large offline cache in IndexedDB.',
        'Both Web Storage objects store **strings only**. Setting a number stores its text, and setting an object stores `"[object Object]"`, so use `JSON.stringify` to write and `JSON.parse` to read, and wrap the parse in a `try...catch` because stored data can be missing, old or edited by the user. Storage can also throw (private mode, a full quota) so guard the write too. And above all: **anything script-readable can be stolen by an XSS attack**, so never store passwords or long-lived tokens in `localStorage`. Keep those in `HttpOnly` cookies that scripts cannot see.',
      ],
      code: [
        {
          lang: 'javascript',
          file: 'storage.js',
          code: `localStorage.setItem('count', 5);
console.log(typeof localStorage.getItem('count'));     // 'string', not 'number'

function loadPrefs() {
  try {
    return JSON.parse(localStorage.getItem('prefs')) ?? { theme: 'light' };
  } catch {
    return { theme: 'light' };                          // corrupt or missing data
  }
}

function savePrefs(prefs) {
  try {
    localStorage.setItem('prefs', JSON.stringify(prefs));
  } catch {
    // quota exceeded or storage disabled: the preference just will not persist
  }
}

window.addEventListener('storage', (event) => {
  if (event.key === 'prefs') applyPrefs(loadPrefs());    // another tab changed it
});`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'Do not keep tokens in localStorage',
        body: 'A single cross-site scripting bug lets an attacker read everything in `localStorage` and send it away. Store session credentials in `HttpOnly`, `Secure`, `SameSite` cookies that scripts cannot read, and keep only harmless preferences in Web Storage.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Modern JavaScript Tutorial has chapters on [fetch](https://javascript.info/fetch), [cross-origin requests](https://javascript.info/fetch-crossorigin), [cookies](https://javascript.info/cookie) and [localStorage](https://javascript.info/localstorage). MDN has the best reference for [CORS](https://developer.mozilla.org/en-US/docs/Web/HTTP/CORS), the [Web Storage API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API) and [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API). Real-time delivery with WebSocket and server-sent events comes up again in the data and networking track.',
      ],
    },
  ],
  takeaways: [
    '`fetch` fulfils on any response; check `response.ok` and throw for 4xx and 5xx.',
    'Read a response body once: `json()`, `text()` or `blob()`.',
    'Send JSON with `JSON.stringify` and a content type; send forms with `FormData` and let the browser set the type.',
    'CORS is enforced by the browser and fixed on the server, and it does not replace authentication.',
    'Web Storage holds strings only, so stringify and parse, and guard both with `try...catch`.',
    'Never keep secrets in script-readable storage; use `HttpOnly` cookies.',
  ],
  recall: [
    {
      prompt: 'When does the promise from `fetch` reject?',
      answer: 'Only when the request cannot be completed, such as no network, a CORS block or an abort. A 404 or 500 still fulfils, so check `response.ok`.',
    },
    {
      prompt: 'What is an origin, and where is the same-origin policy enforced?',
      answer: 'An origin is scheme plus host plus port. The browser enforces the policy, so the same request can work from a terminal and fail in a page.',
    },
    {
      prompt: 'Which storage is right for a session identifier, and why?',
      answer: 'An `HttpOnly`, `Secure`, `SameSite` cookie, because scripts cannot read it, so an XSS bug cannot steal it.',
    },
    {
      prompt: 'What happens when you store an object directly in `localStorage`?',
      answer: 'It is converted to the string "[object Object]". Use `JSON.stringify` to store it and `JSON.parse` to read it.',
    },
  ],
  exercises: [
    {
      title: 'A safe API helper and a preferences store',
      prompt:
        'Write `getJson(url, signal)` that throws a custom `HttpError` for non-OK responses, and `createPrefs(key, defaults)` that returns `get()` and `set(patch)` backed by `localStorage`, tolerating corrupted data and storage errors. Then explain why a login token should not be stored by this prefs helper.',
      starter: {
        lang: 'javascript',
        file: 'exercise.js',
        code: `class HttpError extends Error { /* your code */ }

async function getJson(url, signal) { /* your code */ }

function createPrefs(key, defaults) {
  return {
    get() { /* your code */ },
    set(patch) { /* your code */ },
  };
}

const prefs = createPrefs('prefs', { theme: 'light', fontSize: 16 });
prefs.set({ theme: 'dark' });
console.log(prefs.get());      // { theme: 'dark', fontSize: 16 }`,
      },
      hints: [
        'Check response.ok and throw the custom error with the status before calling response.json().',
        'get() should parse inside try and catch, and merge what it finds over the defaults.',
        'set() must write JSON, and must not throw if storage is unavailable.',
      ],
      solution: [
        {
          lang: 'javascript',
          file: 'exercise.js',
          code: `class HttpError extends Error {
  constructor(status) {
    super('HTTP ' + status);
    this.name = 'HttpError';
    this.status = status;
  }
}

async function getJson(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new HttpError(response.status);
  return response.json();
}

function createPrefs(key, defaults) {
  const read = () => {
    try {
      return { ...defaults, ...(JSON.parse(localStorage.getItem(key)) ?? {}) };
    } catch {
      return { ...defaults };
    }
  };
  return {
    get: read,
    set(patch) {
      try {
        localStorage.setItem(key, JSON.stringify({ ...read(), ...patch }));
      } catch {
        // storage full or disabled: ignore
      }
    },
  };
}

// A token must not go in localStorage: any XSS bug can read it. Use an HttpOnly cookie.`,
        },
      ],
      explanation:
        'Both helpers assume things can go wrong: the server can answer with an error and storage can be missing, full or corrupted. The token note follows from storage being readable by any script on the page.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A page that fetches data with proper error handling, shows a real CORS failure and its fix in the Network panel, and stores preferences that sync across two tabs.',
    minutes: 40,
    steps: [
      'Create `net.html` and call a public JSON API with your `api` helper. Show a loading state, an error state and the data. Test a bad URL to produce a 404 and confirm the error path runs.',
      'Call a URL on a different origin that does not allow your origin and read the CORS error in the console. In the Network panel, find the failed preflight and note which response header was missing.',
      'Build the preferences store from the exercise with a theme toggle and a font-size control. Open the page in two tabs and use the `storage` event to keep them in sync.',
      'In the Application panel, compare `localStorage`, `sessionStorage` and cookies. Set a cookie with `HttpOnly` from a small local server and confirm `document.cookie` cannot see it.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The server responds with status 404. What does this log?',
      ['The response is ok: false', 'The promise rejects with an error', 'undefined', 'It never finishes'],
      0,
      '`fetch` fulfils for any response it receives, including 404. It rejects only on network failures, so you must check `response.ok` yourself.',
      `const res = await fetch('/api/missing');\nconsole.log('The response is ok:', res.ok);`,
    ),
    q(
      'Predict the output',
      'What does this print?',
      ['string', 'number', 'object', 'undefined'],
      0,
      'Web Storage stores only strings. The number 5 is converted to the text "5", so `typeof` the value read back is `string`.',
      `localStorage.setItem('count', 5);\nconsole.log(typeof localStorage.getItem('count'));`,
    ),
    q(
      'Spot the bug',
      'The saved profile always comes back as "[object Object]". What is the cause?',
      [
        'The object was stored without JSON.stringify',
        'localStorage cannot hold names',
        'JSON.parse must run before setItem',
        'The key must be a number',
      ],
      0,
      'Storing an object converts it to the string "[object Object]". Write with `JSON.stringify(profile)` and read with `JSON.parse`.',
      `localStorage.setItem('profile', { name: 'Hira', age: 31 });\nconsole.log(localStorage.getItem('profile'));`,
    ),
    q(
      undefined,
      'A page fetches from another origin and gets a CORS error. Where is the fix?',
      [
        'In the server response headers',
        'In the page JavaScript',
        'In the browser cache and cookie settings',
        'In the CSS file',
      ],
      0,
      'The browser enforces the policy based on headers the server sends. Only the server (or a development proxy) can allow the origin, and page code cannot bypass it.',
    ),
    q(
      undefined,
      'Where should a session identifier be stored so that an XSS bug cannot read it?',
      [
        'An HttpOnly cookie',
        'localStorage',
        'sessionStorage',
        'A global JavaScript variable',
      ],
      0,
      'Script-readable storage can be read by injected code. An `HttpOnly` cookie is not visible to JavaScript, so it cannot be stolen that way.',
    ),
    q(
      'Which is better',
      'You need to send a form with a file upload. Which body should you pass to `fetch`?',
      [
        'A FormData object, with no manual header',
        'A JSON string with a hand-written multipart header',
        'A plain object, which fetch serialises itself',
        'An array of strings joined with commas',
      ],
      0,
      '`FormData` encodes fields and files as multipart and the browser sets the correct boundary. Setting the header by hand usually breaks the upload.',
    ),
  ],
};
