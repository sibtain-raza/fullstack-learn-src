import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const stateMachines: LessonSource = {
  id: 'data-state-machines',
  title: 'State machines: modelling multi-step flows',
  level: 'Advanced',
  summary:
    'Why interfaces with several steps and async work break when state is a pile of booleans, how a finite state machine makes illegal states impossible, and how to write one with a plain reducer or with XState.',
  objectives: [
    'Identify the states, events and transitions of a multi-step flow and draw them as a diagram',
    'Implement a machine as a typed reducer and as an XState machine with guards and context',
    'Decide when a state machine is worth its cost and when a simple status union is enough',
  ],
  sections: [
    {
      heading: 'Why booleans stop working',
      paragraphs: [
        'A checkout flow starts simply: `isLoading`, `isError`, `isSubmitted`. Then someone adds `isRetrying`, `isEditing`, `hasPaid`, and the number of **combinations** grows as two to the power of the number of flags. Of eight combinations from three booleans, only four or five make sense, and nothing stops the code from reaching the others: a loading spinner shown over a success message, a submit button enabled while a request is running, a retry that fires after the user has already left. Each bug fix adds another `if`, and the logic about what can follow what is spread across handlers and effects, where nobody can see it as a whole.',
        'A **finite state machine** replaces the flags with one value, the **current state**, and a written list of **which events are allowed in which state and where they lead**. The machine can be in exactly one state at a time, so contradictory combinations cannot exist. Events that make no sense in the current state are simply ignored. You met the smallest version of this earlier: a `status` of `"idle" | "loading" | "error" | "success"`. A state machine is that idea with the transitions written down too.',
        'The benefits are practical. The flow becomes **readable**, since the diagram and the code say the same thing. It becomes **testable**, because you can feed events in and check the resulting state with no UI. And it becomes **safe to change**: adding a state forces you to decide what leads to it and from it. The cost is some ceremony, so it pays off for flows with several steps, branching, retries or async work, and not for a toggle.',
      ],
    },
    {
      heading: 'States, events, transitions and context',
      paragraphs: [
        'Four terms cover the model. A **state** is a mode the flow can be in: `cart`, `shipping`, `payment`, `submitting`, `confirmed`, `failed`. An **event** is something that happens: `NEXT`, `BACK`, `SUBMIT`, `SUCCESS`, `FAILURE`. A **transition** says "in state A, on event E, go to state B". Data that is not part of the mode, such as the address the user typed, a count of retries or an error message, is called **context** (or extended state), and transitions can update it with **actions**.',
        'Two more tools handle real flows. A **guard** is a condition on a transition: `SUBMIT` from `payment` is allowed only if the card details are valid, otherwise it stays or goes elsewhere. And **side effects**, such as sending the request, belong in the **entry** of a state or in an invoked service, not scattered in handlers: entering `submitting` starts the request, and its result sends `SUCCESS` or `FAILURE` back. That keeps the logic in one place and means the request starts exactly once, when the machine enters the state.',
        'Drawing the machine first is the best habit. Put the states as boxes and the events as labelled arrows on paper or in the Stately editor. Look for missing arrows: what happens on `BACK` from every state, what if the request fails twice, what if the user presses submit again while submitting? Each gap you find on the diagram is a bug you avoided.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'checkout-reducer.ts',
          code: `// A state machine as a plain, typed reducer: no library needed
type State =
  | { value: 'cart' }
  | { value: 'shipping'; address: string }
  | { value: 'submitting'; address: string }
  | { value: 'confirmed'; orderId: string }
  | { value: 'failed'; address: string; retries: number };

type Event =
  | { type: 'NEXT' }
  | { type: 'ADDRESS'; address: string }
  | { type: 'SUBMIT' }
  | { type: 'SUCCESS'; orderId: string }
  | { type: 'FAILURE' }
  | { type: 'RETRY' };

export function checkout(state: State, event: Event): State {
  switch (state.value) {
    case 'cart':
      return event.type === 'NEXT' ? { value: 'shipping', address: '' } : state;
    case 'shipping':
      if (event.type === 'ADDRESS') return { ...state, address: event.address };
      if (event.type === 'SUBMIT' && state.address.trim() !== '')          // guard: needs an address
        return { value: 'submitting', address: state.address };
      return state;                                                         // other events are ignored
    case 'submitting':
      if (event.type === 'SUCCESS') return { value: 'confirmed', orderId: event.orderId };
      if (event.type === 'FAILURE') return { value: 'failed', address: state.address, retries: 1 };
      return state;                                                         // SUBMIT while submitting: ignored
    case 'failed':
      if (event.type === 'RETRY' && state.retries < 3)                      // guard: at most three retries
        return { value: 'submitting', address: state.address };
      return state;
    case 'confirmed':
      return state;                                                         // final state
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Walking the checkout machine, including a failure',
        steps: [
          'The machine starts in `cart`. The event `NEXT` is allowed here, and it moves to `shipping` with an empty address.',
          'In `shipping`, `ADDRESS` events update the address in context. `SUBMIT` with an empty address matches the guard, fails it and leaves the state unchanged.',
          'The user enters an address and presses submit. The guard passes, so the machine moves to `submitting`, and entering that state sends the request.',
          'The user, impatient, clicks submit again. In `submitting` the event `SUBMIT` has no transition, so it is ignored, and no duplicate order is possible.',
          'The request fails, and the code sends `FAILURE`. The machine moves to `failed` with `retries` at 1, and the UI shows a message and a Retry button.',
          'The user retries. The guard (`retries` below 3) allows `RETRY`, and the machine returns to `submitting`. After the guard fails, the retry button is simply not offered.',
        ],
      },
    },
    {
      heading: 'XState and when to use it',
      paragraphs: [
        '**XState** is the widely used library for statecharts, an extension of state machines that adds **nested states**, **parallel states** and **actors**. A nested state lets `payment` contain `card` and `wallet` substates, with shared transitions defined once on the parent. Parallel states model independent regions at the same time, such as a video player where "playing or paused" and "muted or unmuted" change independently. Actors let a machine start and talk to other machines or to async work, such as a fetch, whose result arrives as an event. It also provides a visual editor, Stately, that turns a machine definition into a diagram you can share with designers and product people.',
        'In a React app you create the machine with `createMachine`, run it with the `useMachine` hook, which returns the current **snapshot** and a `send` function, and render from `snapshot.matches("shipping")` and `snapshot.context`. Transitions can carry `guard` functions that read context and the event, and `actions` such as `assign` to update context. The API has changed between major versions, so follow the documentation for the version you install.',
        'Use a machine when a flow has **several steps, branching, retries, timeouts or async work whose result decides the next step**: wizards, checkout, onboarding, file uploads, authentication and media players. Use a plain **status union** when there are only a few states and one or two transitions, like a simple fetch. Do not add a library where a reducer is enough, and do not hide a machine in a library that nobody else on the team understands. The thinking, naming the states and events and drawing the diagram, is worth doing even when you implement it with a switch statement.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'checkoutMachine.ts',
          code: `import { assign, createMachine } from 'xstate';
import { useMachine } from '@xstate/react';

export const checkoutMachine = createMachine({
  id: 'checkout',
  initial: 'cart',
  context: { address: '', retries: 0 },
  states: {
    cart: { on: { NEXT: 'shipping' } },
    shipping: {
      on: {
        ADDRESS: { actions: assign({ address: ({ event }) => event.address }) },
        SUBMIT: { guard: ({ context }) => context.address.trim() !== '', target: 'submitting' },
      },
    },
    submitting: {
      // entering this state would start the request, for example with an invoked actor
      on: {
        SUCCESS: 'confirmed',
        FAILURE: { target: 'failed', actions: assign({ retries: ({ context }) => context.retries + 1 }) },
      },
    },
    failed: {
      on: { RETRY: { guard: ({ context }) => context.retries < 3, target: 'submitting' } },
    },
    confirmed: { type: 'final' },
  },
});

export function Checkout() {
  const [snapshot, send] = useMachine(checkoutMachine);
  if (snapshot.matches('cart')) return <button onClick={() => send({ type: 'NEXT' })}>Checkout</button>;
  if (snapshot.matches('submitting')) return <p role="status">Placing order...</p>;
  return <p>State: {String(snapshot.value)}</p>;
}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Draw before you code',
        body: 'Sketch the states and arrows first, then check every state for each event, especially back, retry, timeout and double submit. The missing arrows on a diagram are the bugs you would otherwise find in production.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The [Stately documentation](https://stately.ai/docs) introduces [XState](https://stately.ai/docs/xstate), [using it with React](https://stately.ai/docs/xstate-react), [guards](https://stately.ai/docs/guards) and [actors](https://stately.ai/docs/actors). The earlier TypeScript lesson on discriminated unions shows the typed pattern used here, and the React lesson on state design covers reducers. The [TanStack Query docs](https://tanstack.com/query/latest/docs/framework/react/overview) show how server state fits alongside a machine.',
      ],
    },
  ],
  takeaways: [
    'Booleans for flow state multiply into impossible combinations; one current state does not.',
    'A machine has states, events, transitions and context, with guards and actions.',
    'Events with no transition in the current state are ignored, which prevents double submits.',
    'Side effects belong to entering a state, so they run exactly once.',
    'A typed reducer is a state machine; XState adds nested and parallel states, actors and a visual editor.',
    'Use a machine for multi-step, branching or async flows, and a simple status union otherwise.',
  ],
  recall: [
    {
      prompt: 'Why do boolean flags break down for multi-step flows?',
      answer: 'The number of combinations grows quickly and nothing prevents impossible ones, so contradictory UI states and subtle bugs appear.',
    },
    {
      prompt: 'What is a guard in a state machine?',
      answer: 'A condition on a transition that decides whether it may happen, such as allowing submit only when the address is not empty.',
    },
    {
      prompt: 'What happens when an event has no transition in the current state?',
      answer: 'It is ignored, which is how a machine naturally prevents things like a duplicate submit while a request is running.',
    },
    {
      prompt: 'When is a simple status union enough instead of a full machine?',
      answer: 'When there are only a few states and one or two transitions, such as idle, loading, error and success for a single fetch.',
    },
  ],
  exercises: [
    {
      title: 'Model a file upload as a machine',
      prompt:
        'A file upload has these requirements: the user picks a file, can cancel before it starts, the upload can fail and be retried up to twice, and a successful upload shows a link. Draw the states and events, implement the machine as a typed reducer with guards, and say which events must be ignored in which states.',
      starter: {
        lang: 'ts',
        file: 'exercise.ts',
        code: `// states: ???
// events: ???

type State = unknown;
type Event = unknown;

export function upload(state: State, event: Event): State {
  return state;
}`,
      },
      hints: [
        'Start with idle, selected, uploading, failed and done. What events connect them?',
        'Retries are context, and the guard compares them with the limit.',
        'What should CANCEL do while uploading, and what should SELECT do when it is done?',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'exercise.ts',
          code: `type State =
  | { value: 'idle' }
  | { value: 'selected'; file: string }
  | { value: 'uploading'; file: string; retries: number }
  | { value: 'failed'; file: string; retries: number }
  | { value: 'done'; url: string };

type Event =
  | { type: 'SELECT'; file: string }
  | { type: 'CANCEL' }
  | { type: 'START' }
  | { type: 'SUCCESS'; url: string }
  | { type: 'FAILURE' }
  | { type: 'RETRY' };

export function upload(state: State, event: Event): State {
  switch (state.value) {
    case 'idle':
      return event.type === 'SELECT' ? { value: 'selected', file: event.file } : state;
    case 'selected':
      if (event.type === 'START') return { value: 'uploading', file: state.file, retries: 0 };
      if (event.type === 'CANCEL') return { value: 'idle' };
      if (event.type === 'SELECT') return { value: 'selected', file: event.file };
      return state;
    case 'uploading':
      if (event.type === 'SUCCESS') return { value: 'done', url: event.url };
      if (event.type === 'FAILURE') return { value: 'failed', file: state.file, retries: state.retries + 1 };
      return state;                                   // START and SELECT are ignored while uploading
    case 'failed':
      if (event.type === 'RETRY' && state.retries <= 2)
        return { value: 'uploading', file: state.file, retries: state.retries };
      if (event.type === 'CANCEL') return { value: 'idle' };
      return state;
    case 'done':
      return state;                                   // SELECT, START and RETRY are ignored once done
  }
}`,
        },
      ],
      explanation:
        'Each state lists only the events it accepts, retries are a guarded counter, and events that make no sense, such as starting twice, are ignored by default.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A multi-step checkout or upload flow modelled as a diagram, a typed reducer with unit tests of every transition, and an XState version rendered in React.',
    minutes: 60,
    steps: [
      'Choose a flow (checkout, onboarding or upload). Draw its states, events and guards on paper or in the Stately editor, and mark every event that must be ignored in each state.',
      'Implement the reducer with a discriminated union of states and events. Write unit tests that feed event sequences and assert the resulting state, including a double submit and the retry limit.',
      'Render it in React with `useReducer`, driving the UI from the state value only. Disable the submit control by state, not by a separate flag.',
      'Reimplement it with XState `createMachine` and `useMachine`, compare the two in lines and clarity, and write down which you would keep for this flow and why.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does a finite state machine guarantee about its current state?',
      [
        'It is exactly one state',
        'It can be several at once',
        'It is always the first state',
        'It never changes',
      ],
      0,
      'A machine is in exactly one state at a time, so contradictory combinations such as loading and success together cannot occur.',
    ),
    q(
      'Predict the output',
      'The machine is in `submitting`. What is the state after a second SUBMIT event?',
      ['submitting', 'confirmed', 'failed', 'shipping'],
      0,
      'There is no SUBMIT transition in `submitting`, so the event is ignored and the state stays the same, which prevents a duplicate order.',
      `case 'submitting':\n  if (event.type === 'SUCCESS') return { value: 'confirmed' };\n  if (event.type === 'FAILURE') return { value: 'failed' };\n  return state;`,
    ),
    q(
      undefined,
      'What is the purpose of a guard on a transition?',
      [
        'To allow it only if a condition holds',
        'To style the transition in the diagram',
        'To speed up how fast the machine runs',
        'To log every single state change made',
      ],
      0,
      'A guard is a condition checked when the event arrives. If it fails, the transition does not happen, for example submit with no address.',
    ),
    q(
      'Spot the bug',
      'Users sometimes place two orders by double-clicking Submit. What is the design flaw?',
      [
        'Submit is not blocked while one is in flight',
        'The address field has been given no label',
        'The state is being stored inside of context',
        'The machine was written with too few states',
      ],
      0,
      'With boolean flags, nothing forbids a second submit. In a machine, the `submitting` state has no SUBMIT transition, so the extra click is ignored.',
      `if (!isLoading) {\n  setIsLoading(true);\n  placeOrder().finally(() => setIsLoading(false));\n}   // two fast clicks can both pass the check`,
    ),
    q(
      'Which is better',
      'A simple fetch has the states idle, loading, error and success, with no retries. What is enough?',
      [
        'A status union',
        'A full statechart library',
        'Eight boolean flags',
        'A global store',
      ],
      0,
      'A discriminated status union already prevents impossible states for a small flow, so a heavier library adds ceremony with little benefit.',
    ),
    q(
      'Which is better',
      'A wizard has steps, retries, timeouts and async validation. What helps most?',
      [
        'Modelling it as a state machine',
        'Adding more booleans as needed',
        'Putting every step in one component',
        'Skipping the diagram',
      ],
      0,
      'Branching, retries and timeouts make the legal transitions hard to track with flags. A machine writes them down and rejects the rest.',
    ),
  ],
};
