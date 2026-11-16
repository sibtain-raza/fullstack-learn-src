import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const designCollabEditor: LessonSource = {
  id: 'design-collab-editor',
  title: 'Design a collaborative editor: CRDTs, operational transform and presence',
  level: 'Advanced',
  summary:
    'A worked design of a shared rich-text document: why concurrent edits are hard, how operational transform and CRDTs make every replica converge, how presence and offline editing fit, and what to build yourself and what to take from a proven library.',
  objectives: [
    'State the requirements and the build-or-buy decision for a collaborative editor',
    'Explain operational transform and CRDTs, and what convergence and intention preservation mean',
    'Design the sync layer, presence, persistence, undo and offline behaviour, with accessibility and security in mind',
  ],
  sections: [
    {
      heading: 'Requirements and the build-or-buy question',
      paragraphs: [
        '**Functional**: several people edit one rich-text document at the same time, see each other\'s changes appear quickly, see **where others are** (cursors and selections with names and colours), can keep editing **offline** and merge later, undo their own changes, and see a version history. **Non-functional**: **convergence** (everyone ends with the same document, whatever order messages arrive in), **low latency** for local typing (it must never wait for the network), good behaviour on documents of hundreds of pages and dozens of collaborators, permissions (view, comment, edit), accessibility, and safety against hostile input. Clarify scope: plain text, or rich text with tables and images? How many simultaneous editors? Is end-to-end encryption needed?',
        'The most important design decision is **what not to build**. A rich-text editor in the browser is notoriously hard: `contenteditable` behaves differently across browsers, input methods, selections, undo and clipboard have countless edge cases, and collaboration adds a distributed-systems problem on top. Production teams almost always use an **editor framework** (ProseMirror and Tiptap, Lexical, Slate) for the editing surface and a **collaboration library** (Yjs or Automerge for CRDTs, or a hosted service) for the sync, and spend their effort on the product around them. Writing your own `contenteditable` editor is rarely justified, and writing your own sync algorithm is a research project.',
        'The architecture is then: an **editor core** that holds the document model and renders it, a **sync layer** that turns local changes into messages and applies remote ones, a **connection** (a WebSocket per open document) to a server that relays and persists updates, a separate **presence** channel for cursors, and a **persistence** layer that stores snapshots and the history. Keep the **document model separate from the DOM**: the model is the source of truth, and the DOM is a view of it.',
      ],
    },
    {
      heading: 'Why concurrent edits are hard: OT and CRDTs',
      paragraphs: [
        'Imagine the text "cat". Alice, offline for a moment, inserts "h" at position 1 to make "chat". At the same time Bob deletes the "t" at position 2 to make "ca". If each applies the other\'s **raw operation** ("insert h at 1", "delete at 2"), the results diverge: Alice\'s document (after Bob\'s delete at index 2) differs from Bob\'s (after Alice\'s insert at index 1, the delete now removes the wrong letter). Positions are **relative to a document state that no longer exists** once another edit has happened. Any collaborative editor must solve this: make all replicas **converge** to the same document and preserve what each user **intended** (Bob meant to delete the "t", not whatever now sits at index 2).',
        '**Operational transform (OT)** solves it by **transforming** each incoming operation against the operations that happened concurrently, so that "delete at 2" becomes "delete at 3" after the insert. It needs a **central server** that decides the order of operations, and the transformation functions are intricate, error-prone and must be proven correct for every pair of operation types. It powered early Google Docs and works well for text with a central authority. **CRDTs** (conflict-free replicated data types) take a different route: they give **every character a unique, permanent identity** (for example a pair of a client id and a counter, plus its neighbours) instead of an index, and define a **merge** that is **commutative, associative and idempotent**. Operations can arrive in any order, any number of times, and every replica converges with no central server needed, which makes **offline editing and peer-to-peer** natural.',
        'The trade-offs. CRDTs carry **metadata** (identities and tombstones for deleted characters), so documents are bigger in memory unless the library compacts them, but they merge **offline work** gracefully and need less server logic. OT keeps documents small and has a long track record but needs a server to order operations. Modern libraries such as **Yjs** and **Automerge** implement efficient CRDTs with compact encodings and bindings for editors like ProseMirror, Tiptap and Lexical, and are the pragmatic choice for most new products. Merging cannot always produce a result a human would call right (two people rewrite the same sentence), so show the merged text and keep **version history** so that nobody loses work.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'collab.ts',
          code: `import * as Y from 'yjs';
import { WebsocketProvider } from 'y-websocket';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCursor from '@tiptap/extension-collaboration-cursor';

const ydoc = new Y.Doc();                                               // the shared document (a CRDT)
const provider = new WebsocketProvider('wss://docs.example.com', 'doc-1234', ydoc, {
  params: { ticket: shortLivedTicket },                                 // auth by a short-lived ticket
});

provider.awareness.setLocalStateField('user', { name: 'Sana', color: '#e0457b' });   // presence: not part of the document

export const editor = new Editor({
  element: document.querySelector('#editor')!,
  extensions: [
    StarterKit.configure({ history: false }),                           // Yjs provides per-user undo instead
    Collaboration.configure({ document: ydoc }),                        // local edits become CRDT updates
    CollaborationCursor.configure({ provider }),                        // remote cursors and selections
  ],
});

// Typing is applied locally at once. The library turns it into a small binary update,
// sends it over the socket, and merges remote updates into the same document, in any order.
provider.on('status', ({ status }) => updateBanner(status));           // connected | disconnected
ydoc.on('update', (update: Uint8Array) => persistLocally(update));      // keep an offline copy`,
        },
      ],
    },
    {
      heading: 'Data model, interface and sync protocol',
      paragraphs: [
        'The **document** is the CRDT structure itself, a tree of nodes (paragraphs, headings, lists, marks for bold and links) with stable identities, and it is what you load, merge and save. Separately you keep the **metadata**: title, owner, permissions per user, timestamps, and **snapshots**. The server stores the document as a **snapshot plus a log of updates**, and periodically **compacts** the log into a new snapshot, so that a new client downloads one compact state, not a million updates.',
        '**Presence** (who is here, where their cursor is, what they selected, whether they are typing) is **ephemeral** and must not go into the document or its history. It travels on a **separate channel** (Yjs calls it awareness) with a short expiry, and updates are throttled, since cursor movements are frequent and worthless a few seconds later. The **sync protocol** is small: on connect, client and server **exchange state vectors** (a compact summary of what each has seen) and send each other **only the missing updates**; after that, every local change is a small update message and every remote update is applied on arrival. The same exchange heals a reconnect, or merges a day of **offline edits**.',
        'The **server API** is conventional: REST for creating and listing documents, permissions, version snapshots and restore, plus the WebSocket for live sync. **Authorise on the server** for every document and every connection, including a read-only mode in which the server drops update messages from viewers. The **component API** for the editor wraps the library: `<Editor docId user onStatusChange readOnly />`, hiding the provider and the extensions, with states for connecting, offline (changes saved locally), synced and error.',
      ],
    },
    {
      heading: 'Optimisations, accessibility and trade-offs',
      paragraphs: [
        '**Performance**: apply local edits **synchronously** and never wait for the server, since typing latency is what users feel most. **Batch** outgoing updates over a few milliseconds, throttle presence, and **debounce persistence**. For **large documents**, keep the model efficient (the library handles it), render long documents in **chunks or virtualised blocks** where the editor supports it, load images lazily, and avoid re-rendering the whole tree on each remote update by letting the editor apply minimal DOM patches. **Undo and redo** must be **per user**: pressing Ctrl+Z should undo your own last change and not someone else\'s, which the Yjs undo manager provides, and the default global history of an editor would corrupt a shared document.',
        '**Offline and resilience**: keep a local copy in IndexedDB (`y-indexeddb`), so the document opens instantly and edits survive a closed tab and a lost connection, and merge on reconnect. Show a clear **sync status** ("Saved", "Offline, changes saved on this device", "Reconnecting"). Provide **version history** with named versions and a restore that creates a new version rather than rewriting the past. **Security**: sanitise **pasted HTML** by parsing it through the editor\'s schema, which drops anything it does not model, never insert raw HTML, authorise every connection and update on the server, and rate-limit and size-limit updates so one client cannot flood the room.',
        '**Accessibility** is hard in editors and should be tested for real. `contenteditable` regions need a label and `role="textbox"` with `aria-multiline`, toolbar buttons that are real buttons with names and `aria-pressed` for toggles, keyboard shortcuts that do not clash with assistive technology, and **announcements for collaborators joining or leaving** and for sync status, in a polite live region and not for every keystroke. Coloured cursors must not be the only way to tell people apart: show names. State the **trade-offs**: CRDT metadata versus OT\'s need for a central orderer, a proven library versus control, offline-first merges that can surprise users versus blocking edits, and real-time presence versus its server cost. Test **convergence** with property-based tests that shuffle and replay operations from several simulated clients and assert that all replicas end up identical.',
      ],
      walkthrough: {
        title: 'Two people edit the same sentence, one of them offline',
        steps: [
          'Alice and Bob open the document. Both load the same snapshot and connect, and each sees the other\'s cursor through the presence channel.',
          'Bob\'s train enters a tunnel. His editor keeps working, applying his edits locally and storing the updates in IndexedDB, with a banner "Offline, changes saved on this device".',
          'Meanwhile Alice changes "cat" to "chat" and deletes a paragraph. Her updates reach the server immediately and are persisted.',
          'Bob, still offline, deletes the "t" of "cat" and adds a new paragraph. His updates are queued locally.',
          'Bob reconnects. Client and server exchange state vectors, and each sends only what the other lacks. The CRDT merges both sets in any order.',
          'Both end with "cha" and both new paragraphs, with Alice\'s deleted paragraph gone. Neither pressed any "resolve conflict" button, and each person can undo only their own changes.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Use a library, and test convergence',
        body: 'Rich-text editing and merging are research-grade problems. Build on ProseMirror, Tiptap or Lexical with Yjs or Automerge, and put your effort into permissions, persistence, presence UX and tests that shuffle operations between simulated clients.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Start with [Yjs](https://yjs.dev/) and its [documentation](https://docs.yjs.dev/), the CRDT overview at [crdt.tech](https://crdt.tech/) and the essay [Local-first software](https://www.inkandswitch.com/local-first/). Look at the editors [ProseMirror](https://prosemirror.net/), [Tiptap](https://tiptap.dev/) and [Lexical](https://lexical.dev/), and compare with the GreatFrontEnd [system design playbook](https://www.greatfrontend.com/front-end-system-design-playbook), which includes collaborative editing in its case studies.',
      ],
    },
  ],
  takeaways: [
    'Use an editor framework and a collaboration library; building your own editor or merge algorithm is rarely justified.',
    'Positions are relative to a document state that changes, so naive operations diverge.',
    'OT transforms operations and needs a central orderer; CRDTs give every character an identity and merge in any order.',
    'Keep presence separate from the document, ephemeral and throttled, on its own channel.',
    'Apply local edits at once, make undo per user, and keep an offline copy that merges on reconnect.',
    'Sanitise pasted content, authorise every connection, test convergence and make the editor accessible.',
  ],
  recall: [
    {
      prompt: 'Why do naive position-based operations diverge between replicas?',
      answer: 'A position refers to a document state that may no longer exist once a concurrent edit has been applied, so applying it elsewhere changes a different place.',
    },
    {
      prompt: 'What is the main difference between OT and CRDTs?',
      answer: 'OT transforms operations against concurrent ones and needs a central server to order them. CRDTs give each element a permanent identity and merge commutatively, so no central orderer is required.',
    },
    {
      prompt: 'Why must presence be separate from the document?',
      answer: 'Cursors and selections are ephemeral and change constantly, so they should not enter the history or the persisted document, and they need throttling and expiry.',
    },
    {
      prompt: 'Why must undo be per user in a shared document?',
      answer: 'A global undo would reverse another person\'s change. Each user\'s undo stack should reverse only their own operations.',
    },
  ],
  exercises: [
    {
      title: 'Critique a homemade collaboration design',
      prompt:
        'A team plans: "a contenteditable div, send the full HTML to the server on every keystroke, the server keeps the last writer\'s version and broadcasts it, cursors are stored in the document, undo uses the browser\'s history, pasted HTML is inserted directly." List at least eight problems and write the improved design, naming the libraries and the sync flow, and how you would test it.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `Plan:
- contenteditable div, innerHTML sent on every keystroke
- server: last write wins, broadcast the whole HTML
- cursor positions saved inside the document HTML
- undo/redo: the browser's default
- paste: insert the clipboard HTML as is
- offline: show an error and disable the editor`,
      },
      hints: [
        'What happens to two people typing at once under last write wins?',
        'Which parts of this are ephemeral, and which are hostile input?',
        'What would a CRDT and an editor framework replace?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Problems: last-write-wins loses concurrent edits; full HTML per keystroke is huge and slow; the DOM is the model, so
selection and IME break; cursors inside the document pollute history and persistence; the browser undo is global and
unreliable across sources; pasting raw HTML is XSS; disabling offline loses work; no versions, no permissions, no
reconnect or presence; no convergence guarantee or tests.

Improved: ProseMirror (Tiptap) as the editor, a schema that defines allowed nodes and marks, and Yjs as the CRDT with the
y-websocket provider. Local edits apply immediately and become small binary updates; client and server exchange state
vectors on connect so only missing updates are sent; the server authorises each connection, stores a snapshot plus an
update log and compacts it; presence travels on the awareness channel, throttled with expiry; the Yjs undo manager gives
per-user undo; y-indexeddb keeps an offline copy that merges on reconnect; pasted HTML is parsed through the schema,
which drops anything unmodelled; read-only viewers cannot send updates. Version history with named versions and restore.
Accessibility: labelled textbox, named toolbar buttons with aria-pressed, a polite status region for sync and joins.
Test: property-based convergence tests that apply shuffled, duplicated operations from several simulated clients and
assert that all replicas are identical, plus E2E tests with two browser contexts.
Trade-offs: CRDT metadata versus OT's central server; a library versus control; offline merges versus blocking.`,
        },
      ],
      explanation:
        'The homemade plan loses edits, stores ephemeral state in the document and trusts pasted HTML. The improved design uses a schema-based editor with a CRDT, a state-vector sync, per-user undo, offline storage and convergence tests.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A working collaborative editor using Tiptap and Yjs with a small WebSocket server, remote cursors, per-user undo, an offline copy that merges on reconnect, and a convergence test with simulated clients.',
    minutes: 100,
    steps: [
      'Run the `y-websocket` demo server locally. Build a Tiptap editor with the Collaboration and CollaborationCursor extensions, open two browser windows, and watch edits and cursors sync.',
      'Add `y-indexeddb`, then take one window offline in DevTools, edit in both windows, reconnect and confirm that both converge with no lost edits. Add a sync status banner and a polite live region.',
      'Disable the default history, use the Yjs undo manager, and show that Ctrl+Z in one window undoes only that user\'s changes. Paste hostile HTML (an image with an `onerror` handler) and confirm that the schema strips it.',
      'Write a convergence test with Yjs that creates three documents, applies random edits to each, exchanges the updates in shuffled and duplicated order, and asserts that the three end identical. Write a one-page note on OT versus CRDTs for your team.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does convergence mean in a collaborative editor?',
      [
        'All replicas end with the same document',
        'Edits are applied in typing order',
        'Every user sees the same cursor colour',
        'The server holds the only copy',
      ],
      0,
      'Convergence is the guarantee that, once all updates are delivered in any order, every replica holds an identical document.',
    ),
    q(
      undefined,
      'How does a CRDT avoid relying on character positions?',
      [
        'Each character has a unique, permanent identity',
        'It stores the text in one long string',
        'It sorts the characters alphabetically',
        'It locks the document while typing',
      ],
      0,
      'With stable identities, an operation refers to a specific element, not to an index that moves, so operations can merge in any order.',
    ),
    q(
      'Spot the bug',
      'Two people typing at once lose each other\'s words. What is the flaw in this design?',
      [
        'The server keeps only the last whole document',
        'The editor surface has been given a toolbar',
        'The server runs behind a load balancer here',
        'The document is displayed with its own title',
      ],
      0,
      'Last write wins discards concurrent edits. A merge algorithm such as a CRDT or OT is needed to combine them without loss.',
      `server.on('update', (html) => { document.html = html; broadcast(html); });`,
    ),
    q(
      undefined,
      'Where should cursor positions and selections be sent?',
      [
        'On a separate ephemeral presence channel',
        'Inside the saved document',
        'Into the version history',
        'Into the database as comments',
      ],
      0,
      'Cursors are short-lived and change constantly. Keeping them out of the document and its history avoids pollution and lets you throttle and expire them.',
    ),
    q(
      'Spot the bug',
      'Pressing Ctrl+Z removes a collaborator\'s paragraph instead of your own edit. What is wrong?',
      [
        'The undo history is global, not per user',
        'The editor lacks a toolbar',
        'The WebSocket is not encrypted',
        'The document is too short',
      ],
      0,
      'A shared document needs an undo manager that tracks each user\'s own operations. A global history reverses whichever change happened last.',
      `StarterKit.configure({ history: true })   // the default global history, together with Collaboration`,
    ),
    q(
      'Which is better',
      'A product needs rich-text collaboration quickly and reliably. What is the pragmatic approach?',
      [
        'Use an editor framework with a CRDT library',
        'Write a custom contenteditable merge engine',
        'Send full HTML and keep the last version',
        'Disable editing when two users are present',
      ],
      0,
      'Rich-text editing and merging have many edge cases. Proven frameworks and libraries let you focus on the product while keeping the documents convergent.',
    ),
  ],
};
