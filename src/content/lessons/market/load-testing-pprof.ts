import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const loadTestingPprof: LessonSource = {
  id: 'mk-load-testing-pprof',
  title: 'Load testing and profiling: percentiles, a closed-loop generator and reading pprof',
  level: 'Advanced',
  summary:
    'Replace guessing with measurement: build a small load generator, read throughput and the p50, p95 and p99 latencies instead of the average, compare the cache against no cache and a cheap query against an expensive one, and use pprof to find out whether the Go process or the database is the bottleneck.',
  objectives: [
    'Explain why percentiles, not averages, describe latency, and compute them by the nearest-rank method',
    'Run a closed-loop load test, record throughput, errors and latency, and state its limits',
    'Compare two configurations fairly and interpret the numbers',
    'Expose pprof safely, take a CPU profile under load, and decide whether the application or the database is the bottleneck',
  ],
  sections: [
    {
      heading: 'Why measure, and what to measure',
      paragraphs: [
        'Performance work that begins with an opinion ends with a rewrite of the wrong thing. The marketplace now has caching, rate limits and a search that someone swears is slow. A **load test** applies realistic traffic and records what happens, so that "it feels slow" becomes "at 8 concurrent users the ranked search returns in 199 ms at the median and 261 ms at p99, and cannot exceed 39 requests per second". You then change one thing and run it again.',
        'Four numbers matter. **Throughput**: requests completed per second. **Latency**: how long each took, summarised as **percentiles**. **Errors**: how many failed or were refused (a fast failure looks like a great latency, so always report errors beside speed). **Saturation**: how close a resource (CPU, connections, memory) is to its limit while you measure.',
        'Why percentiles and not the **average**? Latency distributions have long tails: most requests are quick and a few are very slow. Take 98 requests of 10 ms and 2 of 2 seconds: the **mean is about 50 ms**, which describes no request that actually happened, and sounds acceptable. The **median (p50) is 10 ms** and the **p99 is 2 seconds**, which is what one in a hundred users experiences, and a page that makes ten calls hits that tail on roughly one view in ten. Report p50 for the typical case, p95 and p99 for the tail, and the maximum for the worst. Our tests include exactly this example.',
      ],
    },
    {
      heading: 'A load generator in sixty lines',
      paragraphs: [
        'You can use k6, Vegeta, wrk or Gatling, and for serious work you should. Writing a small one first shows what they are doing. The marketplace `load.Run` starts N worker goroutines, each sending requests **back to back**: send, wait for the response, record the duration, send the next. That is a **closed-loop** model: concurrency is fixed at N, and throughput is whatever the system delivers. It records every latency in a slice, then sorts it and reads the percentiles by **nearest rank**: p99 of 100 samples is the 99th smallest.',
        'Details that decide whether the numbers are honest. Use a **shared HTTP client with enough idle connections** (`MaxIdleConnsPerHost` equal to the workers), or you will measure connection set-up instead of your service. **Drain and close the response body**, or connections cannot be reused. Count **non-2xx answers as errors**. **Discard a request that was cut off** when the run ends instead of recording it as a fast success. Run a short **warm-up** first (connection pools, caches, the JIT-less but still real effect of CPU caches) and measure after it. And run the generator on a **different machine** from the server when you can, or at least know that they compete for CPU.',
        'Know the model\'s limit. A closed-loop test with N workers **slows down when the server slows down**: if responses take longer, fewer requests are sent, so the tail looks better than a real crowd of independent users would experience (an effect called **coordinated omission**). Real traffic is **open-loop**: users arrive at a rate regardless of your response time. For capacity questions use an open-loop tool at a fixed arrival rate (k6\'s constant-arrival-rate executor, or Vegeta) and watch when latency climbs. Use closed loop for comparing two versions, and be honest about it. We measured the effect: a server that stalled for its first half second was tested twice. The closed-loop run with two workers recorded 6,125 requests and a **p99 under a millisecond**, because during the stall each worker was stuck in a single slow request and only two slow samples existed. The open-loop run at 100 requests per second, measuring from each request\'s intended send time, reported a **p99 of 493 ms**, which is what real users arriving during the stall would have felt.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/load/load.go',
          code: `// Percentile returns the p-th percentile of an ASCENDING slice, by the nearest-rank method.
func Percentile(sorted []time.Duration, p float64) time.Duration {
	if len(sorted) == 0 {
		return 0
	}
	rank := int(p/100*float64(len(sorted)) + 0.999999) // round up: the p-th percentile is an actual observation
	if rank < 1 {
		rank = 1
	}
	if rank > len(sorted) {
		rank = len(sorted)
	}
	return sorted[rank-1]
}

// In the worker loop:
//   t0 := time.Now()
//   res, err := client.Do(req)
//   ... drain and close the body, treat non-2xx as an error ...
//   if ctx.Err() != nil { return } // do not count a request we cut off at the end of the run
//   lat = append(lat, time.Since(t0))`,
        },
      ],
    },
    {
      heading: 'What we measured',
      paragraphs: [
        'We seeded 20,000 products in PostgreSQL and ran the marketplace locally with the load generator on the same laptop, so absolute numbers are modest and the **comparisons** are the point. Reading a single product by id, 32 workers for six seconds over 300 random ids: **without the cache, 10,268 requests per second with p50 2.9 ms, p95 4.5 ms and p99 5.8 ms**. **With the Redis cache (after a warm-up pass): 17,507 requests per second with p50 1.7 ms, p95 2.8 ms and p99 3.5 ms.** Throughput rose by about 70% and the tail fell by about 40%. Recall that a single request had measured about the same with and without the cache (358 versus 350 microseconds): the benefit appears **under concurrency**, when the cache keeps 32 simultaneous readers off a database connection pool and off PostgreSQL\'s CPU.',
        'Now the search endpoint, with 8 workers. The ranked query for two common words (about 10,000 matching products) managed **39 requests per second with p50 199 ms and p99 261 ms**. A more selective query with fewer matches managed **562 requests per second with p50 14 ms and p99 24 ms**, fourteen times the throughput. The earlier lesson predicted this from the plan (ranking cost follows the number of matches), and now it is measured end to end. A product that adds a category filter before ranking, or caps the matches considered, would move the common query toward the second number.',
        'Compare like with like. Change **one variable** between runs (cache on or off, query A or B), keep everything else the same, run each long enough to be stable (seconds, not milliseconds), repeat to see the noise, and write the results in a table in the repository next to the code, with the date, the hardware and the exact command. A number without its conditions cannot be reproduced and will be argued about.',
      ],
      walkthrough: {
        title: 'A fair comparison, step by step',
        steps: [
          'State the question: "does the Redis cache improve single-product reads under 32 concurrent users?" and the metric: requests per second and p99.',
          'Seed the same 20,000 products and pick 300 random ids once, so both runs ask for identical URLs.',
          'Run the cache-off configuration: `loadgen -c 32 -d 6s <300 urls>`. Record requests per second, the percentiles and that there were zero errors.',
          'Restart with the cache on, run once as a warm-up and discard it, then run the same command and record the numbers.',
          'Compare: 10,268 versus 17,507 requests per second, p99 5.8 ms versus 3.5 ms. Write both rows, the command and the machine in `LOADTESTS.md`, then decide whether the gain justifies the cache\'s complexity.',
        ],
      },
    },
    {
      heading: 'pprof: find where the time actually goes',
      paragraphs: [
        'A load test tells you **that** something is slow; a **profiler** tells you **where**. Go includes **pprof**. Importing `net/http/pprof` registers handlers under `/debug/pprof/`. These expose internals (goroutine stacks, memory, your code\'s hot spots), so they must **never** be on the public port. The marketplace serves them on a separate admin address (`MARKET_ADMIN_ADDR=localhost:16060`), bound to localhost, reachable only by someone with access to the machine.',
        'Take a **CPU profile while the load runs**: `go tool pprof -top -seconds 5 http://localhost:16060/debug/pprof/profile`. Under the ranked search load, the result was striking: over 5 seconds the process recorded only **30 milliseconds of CPU samples, 0.59% of the time**, and what little there was sat in network writes and the database driver. The Go server was **almost idle**. The 199 ms of every request was the process **waiting for PostgreSQL**, which is invisible to a CPU profile because a goroutine blocked on a socket uses no CPU. The right conclusion is that optimising Go code would change nothing here, and the next tool is the database\'s: `EXPLAIN (ANALYZE, BUFFERS)` and `pg_stat_statements`.',
        'Pick the profile that matches the symptom. **CPU** when the process is busy (high CPU in `top`). **Heap** (`/debug/pprof/heap`) when memory grows, to see what allocates and retains. **Goroutine** (`/debug/pprof/goroutine?debug=1`) when the goroutine count climbs: it groups stacks, so a leak shows as thousands of goroutines parked on the same line. **Block** and **mutex** profiles (enabled with `runtime.SetBlockProfileRate` and `SetMutexProfileFraction`) when time is lost waiting on channels and locks. Use `-http=:8081` for the interactive flame graph. A profile is a **sample**, so take it under realistic load for long enough (10 to 30 seconds), and read **cumulative** time to find the expensive call path and **flat** time to find the exact hot function.',
      ],
      callout: {
        tone: 'warn',
        title: 'Never expose pprof publicly',
        body: 'A reachable /debug/pprof lets anyone dump goroutine stacks (with request data in them), start CPU profiles that slow your service, and download heap contents that may hold secrets. Keep it on a separate localhost or internal listener, behind authentication if it must be remote.',
      },
    },
  ],
  takeaways: [
    'Measure throughput, latency percentiles, errors and saturation together; a fast failure is not a good latency.',
    'The mean hides the tail (98 requests at 10 ms and 2 at 2 s average about 50 ms); report p50, p95, p99 and the maximum.',
    'A closed-loop generator is good for comparing versions but understates the tail under overload; use an open-loop tool at a fixed arrival rate for capacity.',
    'Change one variable, warm up, repeat, and record the command, the date and the hardware with the results.',
    'Serve pprof only on a private admin address; a CPU profile showing an idle process means the time is spent waiting on a dependency, so look at the database instead.',
  ],
  recall: [
    {
      prompt: 'Why are percentiles better than the average for latency?',
      answer: 'Latency has a long tail. The mean describes no real request, while p50 shows the typical case and p95 or p99 show what slow requests experience.',
    },
    {
      prompt: 'What is the weakness of a closed-loop load test?',
      answer: 'Concurrency is fixed, so when the server slows down fewer requests are sent and the tail looks better than real arriving users would see (coordinated omission).',
    },
    {
      prompt: 'What did the CPU profile of the ranked search show, and what did it mean?',
      answer: 'Only 0.59% CPU use: the Go process was idle and waiting on PostgreSQL, so optimising Go code would not help; the query is the thing to fix.',
    },
    {
      prompt: 'Why must pprof not be on the public port?',
      answer: 'It exposes goroutine stacks, heap contents and can start CPU profiles, which leaks data and can slow the service, so it belongs on a private admin listener.',
    },
  ],
  exercises: [
    {
      title: 'Add an open-loop mode',
      prompt:
        'Add `RunOpen(ctx, url string, rate float64, duration time.Duration) Result` that sends requests at a **fixed arrival rate** (for example 200 per second) regardless of how fast the server answers, each in its own goroutine, and records the latency from the **intended send time** (so a delayed start counts against the server). Test with a handler that sleeps 50 ms for the first 500 ms and 1 ms afterwards: the open-loop p99 must be higher than a closed-loop run against the same handler would report.',
      hints: [
        'Use a `time.Ticker` (or compute the n-th send time as `start + n/rate`) and launch `go func()` for each tick; use a `WaitGroup` to wait for stragglers.',
        'Record `time.Since(intended)` where `intended` is the scheduled time of that request, not the time the goroutine actually started.',
        'Cap the number of in-flight requests (for example 10,000) so a dead server cannot make the generator run out of memory, and count refused sends as errors.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/load/open.go',
          code: `// RunOpen sends requests at a fixed rate whatever the server does, and measures each one from the time it
// SHOULD have been sent. A slow server therefore cannot hide its slowness by making us send less.
func RunOpen(ctx context.Context, url string, rate float64, duration time.Duration) Result {
	ctx, cancel := context.WithTimeout(ctx, duration)
	defer cancel()
	client := &http.Client{Timeout: 10 * time.Second}
	var mu sync.Mutex
	var lat []time.Duration
	errs := 0
	start := time.Now()
	var wg sync.WaitGroup
	for n := 0; ; n++ {
		intended := start.Add(time.Duration(float64(n) / rate * float64(time.Second)))
		if wait := time.Until(intended); wait > 0 {
			select {
			case <-time.After(wait):
			case <-ctx.Done():
				wg.Wait()
				return Summarise(lat, errs, time.Since(start))
			}
		}
		if ctx.Err() != nil {
			wg.Wait()
			return Summarise(lat, errs, time.Since(start))
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			req, _ := http.NewRequest(http.MethodGet, url, nil)
			res, err := client.Do(req)
			ok := err == nil
			if ok {
				_, _ = io.Copy(io.Discard, res.Body)
				res.Body.Close()
				ok = res.StatusCode >= 200 && res.StatusCode < 300
			}
			d := time.Since(intended) // from when it should have started
			mu.Lock()
			lat = append(lat, d)
			if !ok {
				errs++
			}
			mu.Unlock()
		}()
	}
}`,
        },
      ],
      explanation:
        'Measuring from the intended send time is what exposes coordinated omission: if the server stalls, the requests that should have been sent during the stall are counted as late, as real users arriving during the stall would have experienced.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A load generator and a LOADTESTS.md in your marketplace with measured throughput and p50, p95 and p99 for cached versus uncached reads and for a cheap versus an expensive search, a CPU profile taken under load with a one-paragraph conclusion, and pprof exposed only on a localhost admin port.',
    minutes: 120,
    steps: [
      'Write `load.Run` and `Percentile` with tests, including the "98 fast and 2 slow" case that shows the mean hiding the tail.',
      'Seed 20,000 products, start the server twice (cache off, cache on) and record both runs with the same 300 ids; put the commands and numbers in `LOADTESTS.md`.',
      'Run the ranked search and a more selective search; add the numbers and compare them with the plans you captured in the search lesson.',
      'Serve pprof on `MARKET_ADMIN_ADDR`, take a 5 second CPU profile during the ranked search, and write down whether the Go process or the database is the bottleneck and how you know.',
    ],
  },
  quiz: [
    q(
      undefined,
      '98 requests take 10 ms and 2 take 2 seconds. Which statement is correct?',
      [
        'The mean is about 50 ms but the p99 is 2 seconds',
        'The mean and the p99 are both close to 10 milliseconds',
        'The p50 is about 50 ms and the mean is about 10 ms',
        'The p99 is 10 ms because most requests were fast ones',
      ],
      0,
      'The mean mixes both groups into a number nobody experienced. The p99 shows what one in a hundred users sees.',
    ),
    q(
      undefined,
      'A run reports 0.5 ms median latency and 40% errors. How should you read it?',
      [
        'The service is fast, because the latency is very low',
        'The latency is meaningless because many requests failed fast',
        'The errors are noise and the median is the only useful value',
        'The test is invalid because the median must be above 1 ms',
      ],
      1,
      'A fast failure looks like a great latency. Always read errors next to speed.',
    ),
    q(
      undefined,
      'What does a CPU profile showing 0.6% CPU use during a 199 ms request tell you?',
      [
        'The Go process is idle and is waiting on a dependency',
        'The Go process is the bottleneck and must be rewritten',
        'The profiler is broken because CPU use cannot be so low',
        'The network is saturated and is dropping every packet sent',
      ],
      0,
      'A goroutine blocked on a socket uses no CPU. The time is being spent in PostgreSQL, so look at the query.',
    ),
    q(
      'Spot the bug',
      'Why does this load generator report misleadingly good numbers?',
      [
        'It drops the connection pool so every request sets up a new one',
        'It records a request cut off by the end of the run as a quick success',
        'It sorts the latencies before it reads the percentiles from them',
        'It counts every non-2xx answer as an error in the final report',
      ],
      1,
      'A request cancelled when the context ends returns instantly with an error; counting it as a success with a tiny latency drags the percentiles down.',
      `for ctx.Err() == nil {
	t0 := time.Now()
	res, err := client.Do(req) // returns quickly with context canceled at the end of the run
	d := time.Since(t0)
	lat = append(lat, d) // recorded as a very fast request
	if err == nil { res.Body.Close() }
}`,
    ),
    q(
      undefined,
      'Why must /debug/pprof be served on a private admin address?',
      [
        'It exposes goroutine stacks and heap data and can slow the service',
        'It cannot run on the same port as the normal HTTP handlers at all',
        'It only works for requests that come from the localhost address',
        'It would make the public API respond slower to ordinary users',
      ],
      0,
      'The endpoints leak internals and can start expensive profiles, so they must not be reachable by the public.',
    ),
    q(
      undefined,
      'You want to know how much traffic the service can take before latency climbs. Which tool style is better?',
      [
        'Open-loop at a fixed arrival rate, so slowness shows up as lateness',
        'Closed-loop with a fixed number of workers sending back to back',
        'A single request repeated a thousand times from one connection',
        'Reading the average latency from the server access log alone',
      ],
      0,
      'An open-loop test keeps arriving at a set rate even when the server slows, which is how real users behave, so queues and tails appear honestly.',
    ),
  ],
};
