import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const nextMutations: LessonSource = {
  id: 'next-mutations',
  title: 'Changing data: Server Actions, forms and route handlers',
  level: 'Advanced',
  summary:
    'How to write data from the browser to the server with Server Actions and forms, validate and authorise every call, report errors and pending state, refresh cached data, and when a route handler is the better tool.',
  objectives: [
    'Write a Server Action, call it from a form, and show pending state and validation errors',
    'Validate input and verify authorisation inside every action, treating it as a public endpoint',
    'Revalidate cached data after a mutation, and choose between a Server Action and a route handler',
  ],
  sections: [
    {
      heading: 'Server Functions and Server Actions',
      paragraphs: [
        'A **Server Function** is an async function that runs on the server and that the client can call over the network. When you use one for forms and data changes it is called a **Server Action**. You create one by adding the **`"use server"`** directive: inside an async function body (inline, in a Server Component), or at the top of a file, which marks every export as a Server Function. A Client Component cannot define one, but it can **import** one from a file that begins with `"use server"`. Under the hood, Next.js turns the call into a **POST request** to an endpoint it generates, serialises the arguments, runs your function and returns the result.',
        'The most natural way to call an action is a form: `<form action={createPost}>`. The function receives the `FormData`, so the form works with plain HTML semantics, and in many setups it works **before JavaScript has loaded**, which is **progressive enhancement**. A button can have its own `formAction` to call a different action. The pattern replaces the old routine of writing a `fetch` call, a state variable for loading and another for errors, and an API route to receive it.',
        'The crucial security point is that a Server Action is a **public HTTP endpoint**. Anyone can send a request to it, with any arguments, whether or not your UI offers the button. So every action must do three things itself: **authenticate** (who is calling?), **authorise** (may they do this to this record?), and **validate** the input (is it the shape and range I expect?). Never trust a user id or price sent in the form. Derive the user from the session on the server, and look up prices in the database. Treat an action exactly like an API route.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'app/actions.ts',
          code: `'use server';                                         // every export in this file is a Server Function

import { revalidateTag } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { getSession } from '@/lib/session';
import { db } from '@/lib/db';

const PostSchema = z.object({
  title: z.string().min(3, 'The title needs at least 3 characters'),
  body: z.string().min(10, 'Write at least 10 characters'),
});

export type FormState = { message?: string; errors?: Record<string, string[]> };

export async function createPost(prev: FormState, formData: FormData): Promise<FormState> {
  const session = await getSession();                 // 1. authenticate on the server
  if (!session) return { message: 'Please sign in first.' };

  const parsed = PostSchema.safeParse(Object.fromEntries(formData));   // 2. validate
  if (!parsed.success) return { errors: parsed.error.flatten().fieldErrors };

  await db.post.create({ data: { ...parsed.data, authorId: session.userId } });   // 3. use the session, not form data

  revalidateTag('posts');                             // refresh cached lists
  redirect('/posts');                                 // throws: nothing after this line runs
}`,
        },
      ],
    },
    {
      heading: 'Forms with pending state and errors',
      paragraphs: [
        'Expected failures, such as invalid input, should be **returned as values** and not thrown. The React hook **`useActionState(action, initialState)`** connects an action to a component and gives you `[state, formAction, pending]`: the value the action last returned, a wrapped action to pass to the form, and a boolean that is true while it runs. Render `state.errors` next to the fields, link them with `aria-describedby`, and disable the button or show a spinner while `pending`. Unexpected failures are left to throw to the nearest `error.tsx` boundary.',
        'After a mutation succeeds, the user has to see the effect. There are several tools. **`revalidateTag("tag")`** and **`revalidatePath("/path")`** from `next/cache` invalidate cached data so that the next render fetches it again, the same ones from the caching lesson, and **`refresh()`** refreshes the client router without revalidating tagged data. **`redirect("/posts")`** navigates after success. It works by throwing a special exception, so do not call it inside a `try` and `catch` that swallows errors. Setting or deleting a **cookie** in an action re-renders the page and layouts that depend on it, which is how login and logout flows work.',
        'You can combine this with the optimistic UI from the React forms lesson. `useOptimistic` shows the expected result immediately, while the action runs, and reverts if it fails. Together they give instant-feeling interfaces without hand-written loading and rollback code.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'app/posts/new/page.tsx',
          code: `'use client';

import { useActionState } from 'react';
import { createPost, type FormState } from '@/app/actions';

const initial: FormState = {};

export default function NewPost() {
  const [state, formAction, pending] = useActionState(createPost, initial);

  return (
    <form action={formAction} noValidate>
      <label htmlFor="title">Title</label>
      <input id="title" name="title" aria-invalid={Boolean(state.errors?.title)}
             aria-describedby={state.errors?.title ? 'title-error' : undefined} />
      {state.errors?.title && <p id="title-error">{state.errors.title[0]}</p>}

      <label htmlFor="body">Body</label>
      <textarea id="body" name="body" aria-invalid={Boolean(state.errors?.body)}
                aria-describedby={state.errors?.body ? 'body-error' : undefined} />
      {state.errors?.body && <p id="body-error">{state.errors.body[0]}</p>}

      <button type="submit" disabled={pending}>{pending ? 'Saving...' : 'Publish'}</button>
      {state.message && <p role="alert">{state.message}</p>}
    </form>
  );
}`,
        },
      ],
      walkthrough: {
        title: 'What happens when the user submits the form',
        steps: [
          'The user presses Publish. React calls the wrapped action, `pending` becomes true and the button disables itself.',
          'The browser sends a POST request to the endpoint Next.js generated for `createPost`, carrying the form data.',
          'On the server, the action first reads the session. If there is none it returns a message, with no database access.',
          'It validates the data with the Zod schema. A failure returns `errors` per field, and the action ends.',
          'On success it writes the post using the **session\'s** user id, never one from the form, then calls `revalidateTag("posts")` so that cached lists refresh.',
          '`redirect("/posts")` navigates to the list, which now shows the new post. If an error had been returned instead, `useActionState` would have given it to the component as `state`.',
        ],
      },
    },
    {
      heading: 'Route handlers and when to use them',
      paragraphs: [
        'A **route handler** is a file named `route.ts` inside `app`, exporting functions named after HTTP methods, `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD` and `OPTIONS`. It uses the web standard `Request` and `Response` objects, with `NextRequest` and `NextResponse` as extensions. It gives you a real URL such as `/api/health` that anything can call. A folder cannot contain both a `route` and a `page`, because both would claim the URL.',
        'Choose between the two by who calls it. Use a **Server Action** for mutations triggered by **your own UI**: forms and buttons in your app. It is simpler, typed end to end, works with progressive enhancement and handles revalidation. Use a **route handler** when something **other than your React UI** needs an HTTP endpoint: a webhook from a payment provider, a mobile app or third-party client, a file download, a health check, an OAuth callback, or a streaming response. Route handlers are also how you expose a public API.',
        'Remember that **the same security rules apply to both**. Verify the caller, validate the body (webhooks should also verify a signature from the provider), limit the size and rate of requests, and never return more data than needed. In the current model, `GET` handlers run at request time by default and can be prerendered only if they use no runtime or uncached data. Route params come through a context argument, and, like page params, they are a Promise in recent versions.',
      ],
      code: [
        {
          lang: 'ts',
          file: 'app/api/webhooks/payments/route.ts',
          code: `import { NextResponse, type NextRequest } from 'next/server';
import { verifySignature } from '@/lib/payments';
import { markOrderPaid } from '@/lib/orders';

export async function POST(request: NextRequest) {
  const raw = await request.text();                         // keep the raw body for signature checks
  const signature = request.headers.get('x-signature');

  if (!signature || !verifySignature(raw, signature)) {     // do not trust the caller
    return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
  }

  const event = JSON.parse(raw) as { type: string; orderId: string };
  if (event.type === 'payment.succeeded') {
    await markOrderPaid(event.orderId);
  }
  return NextResponse.json({ received: true });             // acknowledge quickly
}

// GET /api/health
// export async function GET() { return Response.json({ ok: true }); }`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'A hidden button is not access control',
        body: 'If the UI only shows an admin delete button to admins but the action itself does not check the role, anyone can call the action directly. Put the permission check inside the action or the data layer, every time.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Next.js docs explain [mutating data](https://nextjs.org/docs/app/getting-started/mutating-data), [route handlers](https://nextjs.org/docs/app/getting-started/route-handlers) and [error handling](https://nextjs.org/docs/app/getting-started/error-handling). React documents [`useActionState`](https://react.dev/reference/react/useActionState), the [form component](https://react.dev/reference/react-dom/components/form) and [`useOptimistic`](https://react.dev/reference/react/useOptimistic). Use [Zod](https://zod.dev/) for validation and the [OWASP cheat sheets](https://cheatsheetseries.owasp.org/cheatsheets/Web_Frontend_Security_Cheat_Sheet.html) for security, and the [Next.js Learn course](https://nextjs.org/learn) has a worked invoice app.',
      ],
    },
  ],
  takeaways: [
    '`"use server"` marks Server Functions; as form actions they are called Server Actions and use POST.',
    'Pass an action to `<form action>` for progressive enhancement and less boilerplate.',
    'Every action is a public endpoint: authenticate, authorise and validate inside it.',
    'Return expected errors as values and show them with `useActionState`; let unexpected ones throw.',
    'Revalidate by tag or path after a change, and remember `redirect` works by throwing.',
    'Use route handlers for webhooks, external clients and non-HTML responses; verify callers there too.',
  ],
  recall: [
    {
      prompt: 'Why must a Server Action check authentication and permissions itself?',
      answer: 'It is a public HTTP endpoint that anyone can call directly with any arguments, whether or not your UI shows the button.',
    },
    {
      prompt: 'What does `useActionState` return?',
      answer: 'The latest result of the action as state, a wrapped action to pass to the form, and a pending flag.',
    },
    {
      prompt: 'Why should `redirect()` not be called inside a catch-all try and catch?',
      answer: 'It works by throwing a special exception. A catch that swallows errors would stop the redirect from happening.',
    },
    {
      prompt: 'When is a route handler better than a Server Action?',
      answer: 'When something other than your own UI needs an HTTP endpoint, such as a webhook, a mobile client, a file download or an OAuth callback.',
    },
  ],
  exercises: [
    {
      title: 'Secure and complete the action',
      prompt:
        'The action below has four problems: it trusts a user id from the form, does no validation, does not refresh the list and does not tell the user about errors. Rewrite it with a session check, a Zod schema, tag revalidation and a returned state, and write the matching form with pending state. Then say whether a payment webhook should be an action or a route handler.',
      starter: {
        lang: 'ts',
        file: 'exercise.ts',
        code: `'use server';

export async function addComment(formData: FormData) {
  await db.comment.create({
    data: {
      text: formData.get('text') as string,
      userId: formData.get('userId') as string,
    },
  });
}`,
      },
      hints: [
        'Where should the user id come from instead of the form?',
        'What should the action return so the component can show errors?',
        'After inserting a comment, which cached data is now out of date?',
      ],
      solution: [
        {
          lang: 'ts',
          file: 'exercise.ts',
          code: `'use server';
import { revalidateTag } from 'next/cache';
import { z } from 'zod';

const Schema = z.object({ text: z.string().trim().min(1, 'Write a comment').max(500) });
export type State = { message?: string; errors?: string[] };

export async function addComment(prev: State, formData: FormData): Promise<State> {
  const session = await getSession();
  if (!session) return { message: 'Please sign in.' };                    // authenticate

  const parsed = Schema.safeParse({ text: formData.get('text') });        // validate
  if (!parsed.success) return { errors: parsed.error.flatten().formErrors };

  await db.comment.create({ data: { text: parsed.data.text, userId: session.userId } });   // user from session
  revalidateTag('comments');                                              // refresh cached data
  return { message: 'Comment added.' };
}

// Component: const [state, action, pending] = useActionState(addComment, {});
// <form action={action}> ... <button disabled={pending}>Post</button> {state.message} </form>

// A payment webhook is called by the provider, not your UI, so it belongs in a route handler
// (with a signature check), not in a Server Action.`,
        },
      ],
      explanation:
        'The session replaces the forged user id, the schema rejects bad input, revalidation refreshes the list and the returned state reaches the form. A webhook is an external caller, so it needs a route handler.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A working form with a Server Action that validates, authorises and revalidates, tested against a forged request, plus a signature-checked webhook route handler.',
    minutes: 55,
    steps: [
      'Build a "new post" form with a Server Action, a Zod schema and `useActionState`. Show field errors, a pending button state, and success with `redirect`.',
      'Use `curl` or the DevTools Network panel to replay the action request with a different user id or invalid data. Confirm your action ignores the forged id and rejects the bad input.',
      'Add `revalidateTag` and a cached list with `cacheTag`. Show that the list updates after the action and that other visitors still receive it from cache.',
      'Create `app/api/webhooks/test/route.ts` that verifies an HMAC signature and returns 401 otherwise. Call it with and without a valid signature and record both responses.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A visitor changes a hidden field and posts comments as another user. What is the cause?',
      [
        'The action trusts a user id from the form',
        'The form has no submit button',
        'The text field has no label',
        'The comment table lacks a primary key',
      ],
      0,
      'Form data is controlled by the caller. The user must come from the server-side session, never from a field the client sends.',
      `export async function addComment(formData: FormData) {\n  'use server';\n  await db.comment.create({ data: {\n    text: String(formData.get('text')),\n    userId: String(formData.get('userId')),\n  } });\n}`,
    ),
    q(
      undefined,
      'Why does a Server Action need its own permission check?',
      [
        'It is a public endpoint anyone can call',
        'Actions are slower without it',
        'React requires a check for forms',
        'The browser blocks unchecked actions',
      ],
      0,
      'Hiding a button in the UI does nothing to stop a direct request. The action itself must authenticate, authorise and validate.',
    ),
    q(
      undefined,
      'What does the third value from `useActionState` tell you?',
      [
        'Whether the action is currently running',
        'The session of the user who submitted it',
        'The number of times that it has been run',
        'The validation schema used by the action',
      ],
      0,
      'The hook returns the latest state, a wrapped action and a pending flag, which is true while the action is in progress, so you can disable the button.',
    ),
    q(
      undefined,
      'Why must `redirect()` not be swallowed by a try and catch?',
      [
        'It works by throwing a special exception',
        'It only works inside a form',
        'It returns a promise that must be awaited',
        'It needs the browser to be online',
      ],
      0,
      'Next.js implements redirect as a thrown control-flow exception. A catch block that swallows it prevents the navigation from happening.',
    ),
    q(
      'Which is better',
      'A payment provider must notify your app when an order is paid. What should receive the call?',
      [
        'A route handler that verifies the signature',
        'A Server Action called from a hidden button',
        'A client component with an effect',
        'A static page at the same URL',
      ],
      0,
      'External services call plain HTTP endpoints, which route handlers provide. The handler must check the provider\'s signature before trusting the body.',
    ),
    q(
      'Which is better',
      'After adding a comment, the cached comment list must show it. What should the action do?',
      [
        'Call revalidateTag for the comments tag',
        'Set the cache lifetime to zero everywhere',
        'Reload the page with JavaScript',
        'Delete the database table',
      ],
      0,
      'Revalidating the tag invalidates only the affected cache entries, so the next request rebuilds them and the rest of the cache stays warm.',
    ),
  ],
};
