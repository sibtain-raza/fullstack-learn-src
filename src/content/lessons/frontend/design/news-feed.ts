import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const designNewsFeed: LessonSource = {
  id: 'design-news-feed',
  title: 'Design a news feed: infinite scroll, virtualisation and live updates',
  level: 'Advanced',
  summary:
    'A worked RADIO design of the classic feed: how to load and render an unbounded list smoothly, store posts so likes and counts stay consistent, show new content without jumping the page, and restore the scroll position on return.',
  objectives: [
    'Specify the requirements and architecture of a feed, including rendering strategy and state ownership',
    'Choose cursor pagination, a normalised store and virtualisation, and justify each against the alternatives',
    'Handle live updates, optimistic likes, scroll restoration and accessibility without layout shift',
  ],
  sections: [
    {
      heading: 'Requirements and architecture',
      paragraphs: [
        'Start with the requirements. **Functional**: a signed-in user sees a vertical list of posts (text, images, sometimes video), scrolls without limit, can like and comment, can compose a post, and is told when new posts have arrived. **Non-functional** is where the design is decided: scrolling must stay smooth (60 frames per second) after hundreds of posts, the first screen must paint quickly on a mid-range phone and a slow network (LCP and INP targets), memory must not grow without limit in a long session, images and video must not cause layout shift, the list must be usable by keyboard and screen reader, and returning with the back button must restore the position. Clarify scale too: a session might scroll 500 posts, a post has up to ten images, and the feed changes while the user reads.',
        'The **architecture** follows. Render the **first page of posts on the server** so that the feed appears in the HTML for a fast first paint, with the **rest loaded on the client** as the user scrolls. The main pieces: a `Feed` that owns pagination and the list, a `PostCard` that is a presentational component receiving a post id, a `Composer`, and a `NewPostsBanner`. State splits by kind: the **posts and the feed order are server state** held in a query cache, the **scroll position and composer draft are client state**, and a sort option such as "latest" or "top" lives in the **URL**. Fetching happens in the feed, and cards read from the shared store, so a like on one card updates every place that post appears.',
        'The alternatives are worth naming. A **plain "load more" button** is simpler and more accessible than infinite scroll, and is a sensible fallback when the footer must stay reachable. **Pagination with page numbers** suits content that people jump around in, and not a stream. Infinite scroll suits discovery feeds, if you manage memory, focus and position restoration, which the rest of this lesson covers.',
      ],
    },
    {
      heading: 'Data model and interface',
      paragraphs: [
        'Keep the data **normalised**. Store posts in a map keyed by id, and keep the feed as an **ordered list of ids** plus a **cursor**. A post that appears in the feed and on a profile page then exists once, so a like or an edit is applied in one place, and every list that shows it updates. Each post carries what rendering needs, including the **dimensions of its images and videos**, so the card can reserve space and avoid layout shift. **Derive** values such as "liked by me" from the data instead of tracking them in parallel, and keep the `likeCount` from the server as the base to which a pending optimistic change is applied.',
        'The **server API** matters as much as the client. Use **cursor pagination**: `GET /feed?cursor=abc&limit=20` returns `{ items, nextCursor }`. Cursors stay stable when new posts arrive at the top, while offset pagination would repeat or skip items as the list shifts. Make `POST /posts/:id/like` **idempotent** (set liked to true, not "toggle"), so that a retry cannot flip the state. Provide a lightweight `GET /feed/updates?since=` that returns a **count** of new posts for the banner. The component API is small: `<Feed topic sort />` and `<PostCard postId />`, each supporting loading skeleton, empty, error and "end of feed" states.',
        'Decide the **update strategy**. New posts can arrive by **polling** the updates endpoint every thirty seconds (simple and cheap) or by **server-sent events** (more immediate). Either way, do **not insert new posts above the one the user is reading**. The list would jump and the user would lose their place. Show a **"12 new posts" banner**, and insert them when the user chooses, scrolling to the top. That is a UX decision with a technical consequence: new items are held in a separate buffer.',
      ],
      code: [
        {
          lang: 'tsx',
          file: 'feed.tsx',
          code: `import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';

interface Post { id: string; text: string; likeCount: number; likedByMe: boolean; image?: { src: string; width: number; height: number } }
interface Page { items: Post[]; nextCursor: string | null }

export function Feed({ sort }: { sort: 'latest' | 'top' }) {
  const { data, fetchNextPage, hasNextPage, isFetchingNextPage, isPending, isError, refetch } = useInfiniteQuery({
    queryKey: ['feed', { sort }],
    queryFn: ({ pageParam, signal }) =>
      api<Page>('/feed?sort=' + sort + (pageParam ? '&cursor=' + pageParam : ''), { signal }),
    initialPageParam: '',
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 30_000,
  });

  // Load the next page when a sentinel nears the viewport (before the user reaches the end)
  const sentinel = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting && hasNextPage && !isFetchingNextPage) fetchNextPage(); },
      { rootMargin: '1200px 0px' },                          // start early, about two screens ahead
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  if (isPending) return <FeedSkeleton />;
  if (isError) return <button onClick={() => refetch()}>Could not load the feed. Try again</button>;

  const posts = data.pages.flatMap((p) => p.items);
  return (
    <ul role="feed" aria-busy={isFetchingNextPage} aria-label="Latest posts">
      {posts.map((post, i) => (
        <li key={post.id} role="article" aria-posinset={i + 1} aria-setsize={-1}>   {/* -1: total unknown */}
          <PostCard post={post} />
        </li>
      ))}
      <li ref={sentinel} aria-hidden="true" />
      {!hasNextPage && <li>You are all caught up.</li>}
    </ul>
  );
}

export function useLike(post: Post) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api('/posts/' + post.id + '/like', { method: 'PUT', body: { liked: !post.likedByMe } }),   // idempotent
    onMutate: async () => { /* cancel, snapshot, flip likedByMe and adjust likeCount in the cache */ },
    onError: () => { /* roll back and show a message */ },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['feed'] }),
  });
}`,
        },
      ],
    },
    {
      heading: 'Optimisations: rendering a long list',
      paragraphs: [
        'The hard problem is **rendering cost over time**. Appending posts forever makes the DOM grow, so style and layout get slower, memory climbs and scrolling stutters, which is exactly the DOM-size problem from the performance track. The standard answer is **virtualisation** (windowing): render only the posts in or near the viewport, with spacer elements for the rest, and **recycle** as the user scrolls. Libraries such as TanStack Virtual do this. The complication in a feed is **variable item height**: a post with an image is taller than text. Virtualisers measure each item once it renders and use an estimate before then, which is why storing **image dimensions** and using `contain-intrinsic-size` placeholders matters, so that estimates are close and the scrollbar does not jump.',
        'A cheaper first step, for feeds of a few hundred items, is **`content-visibility: auto`** on each card with a `contain-intrinsic-size`, which lets the browser skip rendering for off-screen cards without a library, though the DOM nodes still exist. Choose by measurement: if the Performance panel shows long layout times or the heap grows past what the target phones can take, virtualise. Virtualisation has costs: browser find-in-page cannot search unrendered posts, screen readers cannot navigate to items that are not in the DOM, and focus can be lost when a focused item is recycled, so keep the focused item mounted and think carefully before adopting it for content people need to search.',
        'Other optimisations complete the picture. **Prefetch the next page** when the user is about 70 percent through the current one (the `rootMargin` above), so the data is there before they arrive. **Lazy-load** images below the fold with `loading="lazy"`, reserve their space with width and height, and make only the first image high priority. **Autoplay video only while visible** and muted, pausing it off-screen, using an `IntersectionObserver`. Keep `PostCard` cheap and **memoised** by post id, so a like re-renders one card and not the list. **Cap the cache** (drop pages far from the viewport) to bound memory in very long sessions.',
      ],
      walkthrough: {
        title: 'Restoring position when the user comes back',
        steps: [
          'The user scrolls through 120 posts, opens one post\'s page, then presses the back button.',
          'Without help, the feed would reload from page one at the top, and the user would lose their place and their patience.',
          'Before navigating away, the feed saves its **pages from the query cache** (kept in memory for a few minutes) and the **scroll offset**, keyed by the history entry.',
          'On return, the cache already holds the 120 posts, so the list renders immediately with no loading state, and a background refetch checks for newer content.',
          'The feed restores the saved scroll offset after the first render, once item heights are known, and the user is exactly where they left.',
          'If the cache has expired, the feed falls back to loading from the top, and says so, instead of jumping the user to an arbitrary place.',
        ],
      },
    },
    {
      heading: 'Quality: accessibility, resilience and trade-offs',
      paragraphs: [
        '**Accessibility** needs deliberate work for infinite scroll. Use the `feed` role (`role="feed"` with `role="article"` children, and `aria-busy` while loading), which tells assistive technology that the list grows, and keep each post a well-structured, labelled article with its own heading. Make sure **every action is reachable by keyboard** and that focus does not jump when new items are appended. Offer a **"Load more" button** as an alternative or a fallback, since infinite scroll buries the footer and traps keyboard users. Announce updates with a polite live region, for example "12 new posts available", not on every item. Respect **reduced motion**, and never autoplay audio.',
        '**Resilience**: a failed page should show an inline retry at the end of the list without discarding what is loaded. Cache pages so that offline users can still read what they have seen. Make likes and posts **idempotent and optimistic with rollback**. Deduplicate items by id when a page overlaps the previous one. **Observability**: measure feed load time, scroll depth, time to the first post, error rates and **impressions** (a post counts when at least half is visible for a second, recorded with an `IntersectionObserver` and sent in batches with `sendBeacon`).',
        'Finally, state the **trade-offs**. Cursor pagination over offsets: stable, but no jumping to a point. Virtualisation: scalable DOM, but weaker find-in-page and accessibility, so use it only past the size where it is needed. Banner for new posts over auto-insert: stable reading position, but less immediate. Server-rendered first page: faster first paint and indexable, at the cost of server work and a hydration step. Normalised store: consistent updates, at the cost of some complexity. Each is a defensible choice, and explaining the cost is what makes the design credible.',
      ],
      callout: {
        tone: 'warn',
        title: 'Infinite scroll has accessibility costs',
        body: 'It buries the footer, makes position hard to keep and can strand keyboard and screen reader users. Provide a Load more option, use the feed role, restore position on return, and consider whether pages or a button suit the content better.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The ARIA Authoring Practices include a [feed pattern](https://www.w3.org/WAI/ARIA/apg/patterns/feed/), and MDN documents [`history.scrollRestoration`](https://developer.mozilla.org/en-US/docs/Web/API/History/scrollRestoration). For layout stability read [optimising CLS](https://web.dev/articles/optimize-cls), and for the list itself see [TanStack Virtual](https://tanstack.com/virtual/latest) and the TanStack Query guide to [infinite queries](https://tanstack.com/query/latest/docs/framework/react/guides/infinite-queries). Compare approaches in the GreatFrontEnd [system design playbook](https://www.greatfrontend.com/front-end-system-design-playbook), which includes a free news feed case study.',
      ],
    },
  ],
  takeaways: [
    'Render the first page on the server, load the rest on the client, and put sort and filters in the URL.',
    'Normalise posts by id and keep the feed as ordered ids plus a cursor, so updates apply in one place.',
    'Use cursor pagination and idempotent like endpoints so that new posts and retries do not corrupt the list.',
    'Show a banner for new posts instead of inserting them above what the user is reading.',
    'Control DOM growth with content-visibility or virtualisation, and store media dimensions to prevent layout shift.',
    'Restore scroll position from cached pages, use the feed role, offer Load more and state each trade-off.',
  ],
  recall: [
    {
      prompt: 'Why use cursor pagination for a feed?',
      answer: 'It stays stable when new posts arrive at the top, whereas offsets shift and cause repeated or skipped items.',
    },
    {
      prompt: 'Why show a "new posts" banner instead of inserting them at once?',
      answer: 'Inserting above the reading position makes the list jump and the user lose their place, so new items wait in a buffer until the user asks for them.',
    },
    {
      prompt: 'What is the downside of virtualising a feed?',
      answer: 'Find-in-page and screen readers cannot reach items that are not in the DOM, and focus can be lost when items are recycled.',
    },
    {
      prompt: 'How can you restore the scroll position after the back button?',
      answer: 'Keep the loaded pages in the query cache and save the scroll offset per history entry, then restore it once the list has rendered.',
    },
  ],
  exercises: [
    {
      title: 'Review and improve a feed design',
      prompt:
        'A candidate design says: "Offset pagination with page numbers in the API, append every page to one big array in useState, fetch new posts every second and add them at the top, put a like count in its own state per card, load all images eagerly." List at least eight problems, and write the improved design: API, state model, update strategy, rendering approach and accessibility, with a trade-off for each.',
      starter: {
        lang: 'text',
        file: 'exercise.txt',
        code: `Candidate design:
- GET /feed?page=3 (offset)
- const [posts, setPosts] = useState([]); append each page forever
- setInterval 1s: fetch new posts, unshift into the array
- each PostCard keeps likeCount in its own useState
- <img src=...> for all images, no dimensions
- infinite scroll with a scroll event listener that measures positions on every event`,
      },
      hints: [
        'What happens to offsets when new posts arrive, and to the DOM as the array grows?',
        'What does a second-by-second poll do to the reading position?',
        'Which state is duplicated, and which listener is expensive?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Problems: offsets repeat or skip posts when new ones arrive; one ever-growing array and DOM (memory, layout cost);
a 1 s poll hammers the server and inserting at the top makes the list jump; per-card likeCount state drifts from the
server and from other lists that show the same post; eager images with no dimensions slow LCP and cause layout shift;
a scroll listener that measures on every event forces layout and janks; no loading, error or end states; no position
restore; no accessibility semantics.

Improved: cursor pagination GET /feed?cursor=&limit=20 and an idempotent PUT /posts/:id/like. Server-render the first
page; load later pages with useInfiniteQuery and an IntersectionObserver sentinel with a large rootMargin. Normalised
posts by id with likes derived from the cache and updated optimistically with rollback. Poll a cheap updates count every
30 s (or use SSE) and show a "N new posts" banner. Use content-visibility or virtualisation once measurements justify it,
with image width and height stored, lazy images and one high-priority image. Cache pages and save scroll offset to
restore on back. role="feed" with articles, a Load more fallback, a polite live region, retry inline.
Trade-offs: cursor (no page jumps), banner (less immediate), virtualisation (weaker find-in-page), optimistic likes
(needs rollback), SSR first page (server cost).`,
        },
      ],
      explanation:
        'The candidate design breaks under new posts, long sessions and slow devices. The improved design fixes each problem with a named technique and states what each technique costs.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A working feed with cursor pagination from a fake API, an intersection-observer loader, optimistic likes, a new-posts banner and scroll restoration, measured before and after virtualisation.',
    minutes: 80,
    steps: [
      'Create a fake API (MSW or a small server) that serves 5,000 posts with cursors, image dimensions and a latency of about 300 ms. Build the feed with `useInfiniteQuery`, an `IntersectionObserver` sentinel and skeleton, error and end states.',
      'Add optimistic likes with rollback against an idempotent endpoint, and a banner that shows "N new posts" from a polled count without moving the scroll position.',
      'Scroll to 800 posts and record a Performance trace and the heap size. Then add `content-visibility` and, separately, TanStack Virtual with measured heights, and compare long tasks, DOM nodes and memory.',
      'Implement scroll restoration for the back button using the cached pages and a saved offset. Add `role="feed"` semantics and a Load more button, then test it with the keyboard and a screen reader.',
    ],
  },
  quiz: [
    q(
      undefined,
      'New posts arrive while the user is reading. What should the feed do?',
      [
        'Show a banner and insert them on request',
        'Insert them above the current post immediately',
        'Reload the page from the top',
        'Discard the new posts completely',
      ],
      0,
      'Inserting above the reading position makes the list jump. A banner keeps the position stable and lets the user choose when to see new items.',
    ),
    q(
      undefined,
      'Why store image width and height for each post?',
      [
        'So the card can reserve space for the image',
        'So images are compressed further by the browser',
        'So the server is able to skip sending any images',
        'So the images load in a different order on screen',
      ],
      0,
      'Known dimensions let the layout reserve the right space before the image arrives, which prevents shift and helps virtualisers estimate heights.',
    ),
    q(
      'Spot the bug',
      'After the user likes a post, its count differs between the feed and the profile page. What is the cause?',
      [
        'Each card keeps its own copy of the count',
        'The feed uses cursor pagination',
        'The like request is idempotent',
        'The posts are fetched on the server',
      ],
      0,
      'Duplicated state drifts. Keep posts normalised by id in one cache so that every place that shows a post reads and updates the same data.',
      `function PostCard({ post }) {\n  const [likes, setLikes] = useState(post.likeCount);\n  ...\n}`,
    ),
    q(
      undefined,
      'What is a real cost of virtualising a long feed?',
      [
        'Find-in-page cannot search unrendered items',
        'The list becomes practically impossible to scroll',
        'Images stop loading for every item altogether',
        'Cursors no longer work together with such a list',
      ],
      0,
      'Only the rendered items exist in the DOM, so find-in-page and screen reader navigation cannot reach the rest. Use it only when measurements justify it.',
    ),
    q(
      'Spot the bug',
      'The server is overloaded and the list jumps constantly while people read. What design choice caused both?',
      [
        'Polling each second and unshifting new posts',
        'Loading the first page of posts on the server',
        'Using a sentinel element together with an observer',
        'Marking the whole list up with a feed role value',
      ],
      0,
      'Frequent polling multiplies requests, and inserting at the top moves content under the reader. Poll a cheap count less often and use a banner.',
      `setInterval(async () => {\n  const fresh = await api('/feed/new');\n  setPosts((p) => [...fresh, ...p]);\n}, 1000);`,
    ),
    q(
      'Which is better',
      'The like endpoint may be retried after a network failure. How should it be designed?',
      [
        'Set liked to true or false, so retries are safe',
        'Toggle the stored state again on every request',
        'Increment the stored count one more on each call',
        'Reject every repeated request with a plain error',
      ],
      0,
      'An explicit target state is idempotent: sending it twice leaves the same result. A toggle or an increment would flip or double count on a retry.',
    ),
  ],
};
