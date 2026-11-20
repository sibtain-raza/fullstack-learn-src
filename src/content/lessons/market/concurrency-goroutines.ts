import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const concurrencyGoroutines: LessonSource = {
  id: 'mk-concurrency-goroutines',
  title: 'Concurrency in Go: goroutines, races, errgroup, bounded pools and leaks',
  level: 'Advanced',
  summary:
    'Use Go\'s concurrency to make a seller dashboard four times faster without breaking it: what a goroutine and a data race are, how the race detector reports one, how errgroup and a bounded parallel map share work safely, and how a goroutine leak happens and is prevented.',
  objectives: [
    'Start goroutines safely and explain a data race, reading a real race detector report',
    'Run independent lookups concurrently with errgroup under one deadline and cancel the rest on the first error',
    'Bound parallelism with a generic Map that keeps result order, wraps panics and does not leak',
    'Recognise and fix a goroutine leak, and choose between channels and mutexes',
  ],
  sections: [
    {
      heading: 'Goroutines are cheap; shared memory is not safe',
      paragraphs: [
        'A **goroutine** is a function running concurrently with the rest of the program, started with the `go` keyword. It costs a few kilobytes and the runtime multiplexes thousands onto a handful of OS threads, which is why Go servers handle each HTTP request in its own goroutine without a thread pool. That cheapness invites a use you saw in the job worker and the SSE hub: do independent things at the same time. The seller dashboard needs revenue, order count, low-stock products and page views. Each is a separate query taking 100 ms. Done one after another that is 400 ms; done together it should be about 100 ms.',
        'The danger arrives when goroutines **share memory**. A **data race** happens when two goroutines access the same variable at the same time and at least one writes, with nothing to order the accesses. The result is undefined: lost updates, torn values, corrupted maps, crashes that appear once a week. The classic example is a counter: `s.views["desk"]++` looks like one operation but is a read, an add and a write, and two goroutines interleaving them lose increments. Go maps are not safe for concurrent writes at all and the runtime may abort the program with "concurrent map writes".',
        'You do not have to find races by reading code. Go ships a **race detector**: run `go test -race` and the runtime instruments every memory access and reports a race the moment it happens. We ran 100 goroutines incrementing one map entry under it, and it reported `WARNING: DATA RACE`, with the stack of the goroutine that read, the stack of the goroutine that previously wrote, and where each was created. Read these reports from the top: the first two stacks name the two conflicting accesses and your own code is the frame with the file and line. Run **all** tests with `-race` in CI (the Makefile does); it slows tests by about five times, and it is the cheapest bug-finding tool you have.',
      ],
    },
    {
      heading: 'errgroup: concurrent work with one error and one deadline',
      paragraphs: [
        'Raw goroutines need a `sync.WaitGroup` to wait, a place to put errors, and a way to cancel the others when one fails, and people get at least one of those wrong. `golang.org/x/sync/errgroup` packages them. `errgroup.WithContext(ctx)` returns a group and a derived context. `g.Go(func() error {...})` starts a goroutine; `g.Wait()` waits for all of them and returns the **first non-nil error**; and the derived context is **cancelled as soon as any goroutine returns an error**, so the siblings, if they respect the context, stop instead of finishing work whose result will be thrown away.',
        'The dashboard uses it. It wraps the whole build in `context.WithTimeout(ctx, deadline)`, starts four goroutines, and each writes into a **different field** of the result struct: no two goroutines touch the same memory, so there is no race and no lock. The tests show three behaviours. **Concurrency**: four lookups of 100 ms each took **101 ms** in total (sequentially, 400 ms). **Fail fast**: with one lookup failing after 30 ms and three others set to take 5 seconds, `Build` returned the error in well under a second because the others saw their context cancelled. **Deadline**: when every lookup is slow, a 100 ms deadline ends the build with `context.DeadlineExceeded`.',
        'The key habit is that **every blocking call inside the goroutine must take the context** and return when it is done: database queries (`pool.Query(ctx, ...)`), HTTP requests, and your own waits written as `select { case <-ctx.Done(): ...; case <-work: ... }`. A goroutine that ignores the context cannot be cancelled, and errgroup\'s `Wait` will then wait for it anyway.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/dashboard/dashboard.go',
          code: `func Build(ctx context.Context, s Sources, sellerID string, deadline time.Duration) (Overview, error) {
	ctx, cancel := context.WithTimeout(ctx, deadline)
	defer cancel()
	var o Overview
	g, ctx := errgroup.WithContext(ctx)
	// Each goroutine writes a DIFFERENT field of o, so no two goroutines touch the same memory: no data race.
	g.Go(func() (err error) { o.RevenueCents, err = s.Revenue(ctx, sellerID); return })
	g.Go(func() (err error) { o.OrderCount, err = s.Orders(ctx, sellerID); return })
	g.Go(func() (err error) { o.LowStock, err = s.Low(ctx, sellerID); return })
	g.Go(func() (err error) { o.Views, err = s.Views(ctx, sellerID); return })
	if err := g.Wait(); err != nil {
		return Overview{}, err
	}
	return o, nil
}`,
        },
      ],
      walkthrough: {
        title: 'One of four lookups fails',
        steps: [
          '`Build` creates a context that expires after the deadline and an errgroup whose context also cancels on the first error. Four goroutines start at once: revenue, orders, low stock and views.',
          'Three of them are waiting on slow queries (5 seconds each). Each is blocked in a `select` on the context\'s `Done` channel as well as on its work.',
          'The views lookup fails after 30 ms and returns an error. errgroup records it as the first error and **cancels the shared context**.',
          'The other three goroutines see `ctx.Done()` fire, return `ctx.Err()` immediately, and release their database connections.',
          '`g.Wait()` returns the first error (the views failure) well under a second after the start. `Build` returns it and a zero `Overview`, so no half-built result can leak out.',
        ],
      },
    },
    {
      heading: 'Bounded parallelism and the leak you cannot see',
      paragraphs: [
        'When the number of tasks is not fixed (resize every image in an order, check every product against a rule), starting one goroutine per item is a bug waiting for a large input: ten thousand goroutines each holding a database connection or a buffer. `errgroup` has `g.SetLimit(n)`, which makes `g.Go` **block** until fewer than n goroutines are running. The repository wraps it in a small generic function, `par.Map(ctx, items, limit, fn)`, that returns results **in the order of the items** (each goroutine writes only its own slice element, so no lock is needed), cancels on the first error, and **turns a panic into an error**: an unrecovered panic in any goroutine kills the whole process, so a worker must never let one escape. Tests check that a limit of 4 is never exceeded across 40 items, that order is preserved even when later items finish first, and that one error cancels three siblings promptly.',
        'The silent failure of concurrent Go is the **goroutine leak**: a goroutine that never finishes. It usually waits forever on a channel nobody will use. Our demonstration: a function starts a goroutine that sends a result on an **unbuffered** channel after 50 ms, then waits with a 10 ms timeout and gives up. The send then has no receiver and blocks **forever**. We called it 100 times and the program\'s goroutine count went from **2 to 102**. Each leaked goroutine keeps its stack and everything it references alive: memory climbs, and nothing in the logs says why.',
        'The fixes are simple once you know the shape. Give the channel a **buffer of one** so the send completes even if nobody is listening (the fixed version added no goroutines). Or select on `ctx.Done()` in the sender. And **test for leaks**: record `runtime.NumGoroutine()` before, run the code, wait briefly, and compare, as `TestAPanicBecomesAnErrorAndNothingLeaks` does. In production watch the goroutine count as a metric; a number that only climbs is a leak.',
        'Finally, **channels or mutexes?** Use a **mutex** to protect a piece of state (a map, a counter, the hub\'s subscriber set): it is the clearest tool for "only one goroutine at a time may touch this". Use **channels** to pass ownership of data or to coordinate (a work queue, a done signal, results flowing to a collector). A useful rule: if you are tempted to build a protocol out of several channels to protect one variable, use a mutex; if data flows from one stage to the next, use a channel. And whichever you pick, **keep critical sections small** and never call out to the network while holding a lock.',
      ],
      callout: {
        tone: 'warn',
        title: 'The loop variable and the closure',
        body: 'Before Go 1.22, `for i := range items { go func() { use(i) }() }` shared one `i` across every goroutine, a famous source of bugs. From Go 1.22 each iteration has its own variable, which is why the code in this course captures `i` and `item` directly. If you maintain older code or an old go.mod version, pass the value as an argument instead.',
      },
    },
  ],
  takeaways: [
    'A data race is unordered access to shared memory with at least one write; run all tests with -race and read the two stacks it prints.',
    'errgroup waits for goroutines, returns the first error and cancels a shared context, so siblings stop when one fails.',
    'Give each goroutine its own memory to write (a separate field or slice element) instead of locking, and make every blocking call respect the context.',
    'Bound parallelism with SetLimit or a generic Map, keep result order, and convert panics to errors so one bad item cannot crash the process.',
    'A goroutine blocked forever on a channel is a leak (2 to 102 goroutines in our run); buffer the channel or select on ctx.Done(), and test goroutine counts.',
  ],
  recall: [
    {
      prompt: 'What is a data race and how do you find one in Go?',
      answer: 'Two goroutines access the same memory without ordering and at least one writes. Run tests with go test -race and read the two conflicting stacks in the report.',
    },
    {
      prompt: 'What does errgroup.WithContext give you beyond a WaitGroup?',
      answer: 'It returns the first error from Wait and cancels a shared context as soon as any goroutine fails, so the others can stop early.',
    },
    {
      prompt: 'How did the dashboard avoid a data race without a lock?',
      answer: 'Each goroutine writes a different field of the result struct, so no two goroutines touch the same memory.',
    },
    {
      prompt: 'How does a goroutine leak happen and how do you prevent it?',
      answer: 'A goroutine blocks forever on a channel send or receive nobody will complete. Use a buffered channel or select on ctx.Done(), and test goroutine counts before and after.',
    },
  ],
  exercises: [
    {
      title: 'A concurrent price check with partial results',
      prompt:
        'Write `CheckAll(ctx, ids []string, limit int, check func(ctx, id string) (Price, error)) (prices map[string]Price, failed map[string]error)` that checks every product concurrently (at most `limit` at once) and, unlike `par.Map`, **does not stop at the first error**: it returns the successful prices **and** the failures. Protect the two maps correctly. Test it with 100 products where every 10th fails, under `-race`, and prove the limit is respected.',
      hints: [
        'Use `errgroup` with `SetLimit`, but have each goroutine return nil and record its own error in a map guarded by a `sync.Mutex`.',
        'Alternatively collect results in a slice indexed by position (no lock) and build the maps after `Wait`.',
        'Count peak concurrency with atomics, as in the `par` test.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/par/checkall.go',
          code: `// CheckAll checks every id with at most limit calls at once and reports ALL outcomes: the first failure
// does not cancel the rest, because for a price check a few failures should not hide the successes.
func CheckAll[P any](ctx context.Context, ids []string, limit int, check func(ctx context.Context, id string) (P, error)) (map[string]P, map[string]error) {
	type outcome struct {
		val P
		err error
	}
	results := make([]outcome, len(ids)) // each goroutine writes only its own element: no lock needed
	var g errgroup.Group
	g.SetLimit(limit)
	for i, id := range ids {
		g.Go(func() error {
			results[i].val, results[i].err = check(ctx, id)
			return nil // never fail the group: we want every outcome
		})
	}
	_ = g.Wait()
	ok, failed := map[string]P{}, map[string]error{}
	for i, id := range ids { // the maps are built after Wait, by one goroutine: no race
		if results[i].err != nil {
			failed[id] = results[i].err
		} else {
			ok[id] = results[i].val
		}
	}
	return ok, failed
}`,
        },
      ],
      explanation:
        'Writing into a pre-sized slice by index avoids any locking, and building the maps afterwards from a single goroutine avoids concurrent map writes. Returning nil from every goroutine keeps errgroup from cancelling the siblings.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A concurrent seller dashboard and a bounded parallel Map in your marketplace, with tests under -race for speed-up, fail-fast cancellation, a deadline, order preservation, a concurrency limit, panic recovery and no goroutine leak, plus a captured race report and a leak you fix with a buffered channel.',
    minutes: 120,
    steps: [
      'Write a test with 100 goroutines incrementing a shared map entry, run it with `go test -race`, and paste the first race report into `NOTES.md` with a sentence naming the two conflicting lines.',
      'Write the dashboard with errgroup and four lookups; prove it takes about one lookup\'s time, fails fast when one errors, and obeys a deadline.',
      'Write the generic `par.Map` with `SetLimit`, ordered results and panic-to-error; test the limit, the order, cancellation and that goroutine counts return to their starting value.',
      'Write the leaking function (unbuffered channel, slow producer, short timeout), measure the goroutine count after 100 calls, then fix it with a buffer of one and show the count no longer grows.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Which situation is a data race?',
      [
        'Two goroutines increment a shared map entry without any lock',
        'Two goroutines each read the same variable and never write it',
        'One goroutine sends on a channel while another one receives',
        'Two goroutines write to two different fields of one struct',
      ],
      0,
      'Unordered access to the same memory with at least one write. Reads only, channel operations and writes to different fields are safe.',
    ),
    q(
      undefined,
      'Four lookups of 100 ms each run in an errgroup. Roughly how long does Wait take?',
      ['About 100 ms', 'About 400 ms', 'About 25 ms', 'About 1 second'],
      0,
      'They run concurrently, so the total is about the slowest one. Sequentially it would be about 400 ms.',
    ),
    q(
      undefined,
      'One goroutine in an errgroup returns an error. What happens to the others?',
      [
        'They keep running to the end and their results are returned',
        'The shared context is cancelled so they can stop early',
        'They are killed immediately by the Go runtime without notice',
        'They are restarted automatically until all of them succeed',
      ],
      1,
      'errgroup cancels the derived context on the first error. Goroutines that respect it stop; Go never kills a goroutine from outside.',
    ),
    q(
      'Spot the bug',
      'What happens to the goroutine started in this function when the timeout wins?',
      [
        'It blocks forever on the send, which is a goroutine leak',
        'It is cancelled by the select statement when the timeout fires',
        'It finishes normally because the channel is closed by the select',
        'It panics because the receiving side has already gone away',
      ],
      0,
      'The channel is unbuffered and nobody will receive, so the send blocks for ever. A buffer of one lets it complete.',
      `func fetch() int {
	ch := make(chan int) // unbuffered
	go func() { ch <- slowCall() }()
	select {
	case v := <-ch:
		return v
	case <-time.After(10 * time.Millisecond):
		return -1
	}
}`,
    ),
    q(
      undefined,
      'A worker goroutine panics on one bad item and no recover is installed. What happens?',
      [
        'The whole process crashes, not just that goroutine',
        'Only that goroutine ends and the others carry on working',
        'errgroup catches the panic and returns it from Wait',
        'The panic is logged and the item is skipped for the batch',
      ],
      0,
      'An unrecovered panic in any goroutine terminates the program. Recover inside the worker and turn it into an error.',
    ),
    q(
      undefined,
      'You must protect one shared map that many goroutines read and write. What is the simplest correct tool?',
      [
        'A sync.Mutex around each access to the map',
        'A channel for every key that the map could ever hold',
        'A goroutine per access that sleeps until the map is free',
        'Nothing, because maps in Go are safe for concurrent use',
      ],
      0,
      'A mutex expresses "one goroutine at a time may touch this state". Plain maps are not safe for concurrent writes.',
    ),
  ],
};
