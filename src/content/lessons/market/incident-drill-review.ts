import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const incidentDrillReview: LessonSource = {
  id: 'mk-incident-drill-review',
  title: 'Break it on purpose, then close the loop: a failure drill, a runbook and a requirements-to-evidence review',
  level: 'Advanced',
  summary:
    'Prove the marketplace survives the failures it was built for. Run a game day against the containerised service, kill the cache and freeze the database while measuring, read what the drill found (a dead Redis cut throughput from 11,760 to 66 requests per second until a breaker fixed it), write the runbook and postmortem, and finish with a traceability review that ties every requirement from phase 0 to a test that still exists.',
  objectives: [
    'Plan and run a failure drill with a hypothesis, a baseline, a controlled failure, a measurement and a recovery check',
    'Read drill results and turn a surprise into a fix and a regression test',
    'Write a short runbook and a blameless postmortem with owned follow-ups',
    'Close the project with a requirements-to-evidence matrix that a test keeps honest',
  ],
  sections: [
    {
      heading: 'Why break your own system',
      paragraphs: [
        'Every earlier phase added a defence: a cache that fails open, a breaker around the payment provider, a readiness probe, a saga, a retry policy. Each one has tests, and each test used a fake or an in-process failure. None of that proves the **whole system** behaves when a real dependency really dies, because real failures interact. The only way to learn how a system fails is to make it fail, on purpose, when you are watching and can undo it. That practice is called **chaos engineering** or a **game day**, and its value is in the surprises: you want to find them on a Friday afternoon with the dashboard open, not at 3 am with customers waiting.',
        'A drill has five parts, and skipping one wastes it. A **hypothesis**: "if Redis dies, product reads still succeed and get no slower than 20% worse." A **baseline**: measure normal behaviour first, or you cannot say what changed. A **controlled failure** with a known way back (stop a container you can restart). A **measurement** under realistic load, not a single request. And a **recovery check**: after the failure ends, does the system return to normal by itself? Start in a safe place (here, a container on a laptop), keep the blast radius small, and only then, once the team trusts the drill, run it against staging and eventually production.',
        'Be honest about what a drill is. It is an experiment on **your** system, so the result can be bad, and a bad result is the point. A drill that always passes is either testing the wrong thing or too gentle. The outcome you want is a list of findings with owners, and a regression test for each so the same surprise cannot return unnoticed.',
      ],
    },
    {
      heading: 'Drill one: kill the cache',
      paragraphs: [
        'The hypothesis came from the cache lesson: "the cache fails open, so with Redis dead every read still succeeds." We ran the real container (read-only, non-root) next to PostgreSQL and Redis, seeded a product, and used the load generator with 16 workers for five seconds. **Baseline** with Redis up: **58,802 requests, 0 errors, 11,760 requests per second, p50 1.2 ms, p99 3.6 ms.** Then we stopped Redis and sent the same load. The result was not what we expected: **332 requests, 0 errors, 66 requests per second, p50 173 ms, p99 1.45 s.** The hypothesis held for **correctness** (zero errors, every answer right) and failed badly for **performance**: throughput fell to under 1% of normal.',
        'The log explained it: 348 lines of `cache read failed ... lookup market-valkey ... no such host`. "Fail open" had been implemented as: try Redis, and on error fall back to the database. But every request still **tried Redis first**, and each failed attempt was slow (a failed DNS lookup and a retrying dial), so every request paid for a dead dependency before reaching the database. This is exactly the failure the timeouts-and-breakers lesson describes, and our own tests had missed it because a fake Redis fails instantly while a real dead one fails slowly.',
        'The fix had two parts, both from earlier lessons. A **circuit breaker** around the cache (open after five failures, a five second cooldown) so that once Redis is clearly down, requests **skip it entirely** and go straight to the database. And **short timeouts** on the Redis client (100 ms dial, read and write, no retries, one dial attempt) so the few requests that do try give up fast. We added a regression test that makes each Redis call fail slowly (an 80 ms fake dialer): three requests while failing took 2.46 seconds, and after the breaker opened **50 requests took 3 ms**. Then we **reran the same drill** on the rebuilt image: with Redis dead, **73,823 requests, 0 errors, 12,303 requests per second, p50 1.1 ms, p99 3.0 ms, max 418 ms** (only the first few requests paid). After Redis came back and the breaker probed it, throughput returned to **11,393 requests per second**.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/cache/cache.go',
          code: `// redisDo runs one Redis call through the breaker. A cache miss (redis.Nil) is a normal answer, not a failure.
func (c *Cached) redisDo(fn func() error) error {
	if c.Breaker == nil {
		return fn()
	}
	return c.Breaker.Do(fn, func(err error) bool { return errors.Is(err, redis.Nil) })
}

// In Get: when the breaker is open, skip Redis and read the database straight away.
case errors.Is(err, resilience.ErrOpen):
	c.Stats.Skipped.Add(1) // do not even try Redis`,
        },
      ],
      walkthrough: {
        title: 'A drill from hypothesis to fix',
        steps: [
          'State the hypothesis and the pass mark: "with Redis dead, reads still succeed and throughput stays above 80% of normal." Measure the baseline under 16 workers: 11,760 requests per second, p99 3.6 ms.',
          'Stop the Redis container and run the same load. Record the result: zero errors but 66 requests per second and p99 1.45 s. The correctness half of the hypothesis holds; the performance half fails.',
          'Read the evidence: the log shows hundreds of cache read failures, so every request tried Redis and waited for the failure. The cause is a missing breaker and long default timeouts, not a bug in the fallback.',
          'Fix it (breaker plus short timeouts), write a regression test using a slow-failing fake so the test would have caught it, and rebuild the image.',
          'Rerun the identical drill: 12,303 requests per second with Redis dead, and recovery to 11,393 when it returns. Record both runs in the repository with the commands, so the result can be reproduced.',
        ],
      },
    },
    {
      heading: 'Drill two: freeze the database, and the runbook',
      paragraphs: [
        'The second drill checked the readiness design. With the service healthy, `/healthz` and `/readyz` both returned 200. We **froze PostgreSQL** with `docker pause` (the process is alive but answers nothing, the nastiest kind of outage). **`/healthz` stayed 200; `/readyz` returned 503 after about one second.** Unpausing returned both to 200 within seconds. In a cluster that means the pod would be removed from the load balancer while kept alive, then rejoin automatically: no restart storm, no operator. The same behaviour is pinned by a unit test with a fake dependency, so the drill and the test agree.',
        'A drill is only half the value without the **runbook** for the page that a real version would raise. Ours for "API error budget burning fast" is short and lives next to the alert: **what it means** (users are seeing 5xx faster than the budget allows); **confirm** (the dashboard by route and by deploy; the `/readyz` of the pods; the circuit breaker gauges for the provider and the cache); **first actions in order** (if a deploy happened in the last hour, roll it back; if one dependency is down, confirm the breaker is open and the system is degrading rather than failing; if the outbox lag is growing, check the relay); **who to call** and when to escalate; and **how to know it is fixed** (the burn rate under 1 on both windows). A runbook that needs deep thought during an incident has failed: it should be a checklist.',
        'After an incident or a significant drill finding, write a **blameless postmortem**: summary and impact, a timeline, what went well, what did not, contributing factors, and a short list of **follow-up actions, each with an owner and a date**. The cache drill is a good template: the system did not fail, but a hidden performance cliff was found; the contributing factor was tests that failed instantly where reality fails slowly; the follow-ups were a breaker (done), short timeouts (done), a slow-failure test (done), and a recurring drill in the pipeline (open). Track open items to completion, because a postmortem whose actions are never done changes nothing.',
      ],
    },
    {
      heading: 'Closing the loop: requirements to evidence',
      paragraphs: [
        'In phase 0 you wrote requirements: functional ones ("a seller can list a product") and non-functional ones with numbers ("a dead cache must not reduce throughput below 80%"). A project is finished when you can show, for **each** requirement, the evidence that it holds. The repository does this with two small files. `REQUIREMENTS.md` lists every requirement with an id (F1 to F10, N1 to N8). `docs/TRACEABILITY.md` is a table that gives, for each id, the **name of a test** and its package: F4 (never oversell) points at the test that runs 50 buyers against 10 units, N2 (dead cache) at the breaker test, N5 (safe deploys) at the readiness test and the rollout test, N8 (one trace) at the two-service trace test.',
        'A table is only useful if it stays true, so a test checks it. `TestEveryRequirementPointsAtATestThatExists` parses both files and fails if a requirement has no row or if a named test function is not found in its package. We proved it by breaking the table: renaming one test in a row and deleting another row produced `N7: evidence TestTheWebContractWasRenamed does not exist in internal/httpapi` and `requirement F9 has no test that proves it`. Now a rename that silently orphans a requirement, or a new requirement that nobody tested, fails the build.',
        'Finish with an honest **final design review**. Revisit the constraints and ask what you would change: what is the first thing that breaks at ten times the traffic (the single primary database, the in-process SSE hub), what is still a single point of failure (the gateway until it runs in several instances, the one PostgreSQL), which decisions you made for the course that you would revisit in production (a shared database between the monolith and the payments service, an in-memory flag store with no admin UI, stdout traces instead of a collector), and what is **not built** (payouts, shipping, recommendations). Writing down what is unfinished is part of the engineering, and it is what makes the next phase of work a plan rather than a surprise.',
      ],
      callout: {
        tone: 'tip',
        title: 'Make the drill a habit, not an event',
        body: 'Put the drill in a script (start the stack, run the load, break one thing, record the numbers, restore) and run it on a schedule against staging. A failure that is rehearsed monthly is one a team recognises and fixes in minutes; the same failure met for the first time during an outage costs hours.',
      },
    },
  ],
  takeaways: [
    'A drill needs a hypothesis, a baseline, a controlled failure, a measurement under load and a recovery check; the surprises are the value.',
    'Killing Redis kept every answer correct but cut throughput from 11,760 to 66 requests per second, because every request still tried the dead cache first.',
    'The fix was a circuit breaker plus short timeouts and a slow-failure regression test; the rerun gave 12,303 requests per second with Redis dead and 11,393 after recovery.',
    'Freezing PostgreSQL left /healthz at 200 and turned /readyz to 503 in about a second: the pod leaves rotation without a restart.',
    'Keep a short runbook per alert and a blameless postmortem with owned follow-ups, and tie each requirement to a named test checked by a test, so the evidence stays true.',
  ],
  recall: [
    {
      prompt: 'What are the five parts of a useful failure drill?',
      answer: 'A hypothesis, a baseline measurement, a controlled failure with a way back, a measurement under realistic load, and a recovery check.',
    },
    {
      prompt: 'Why did the dead Redis cut throughput even though fail-open worked?',
      answer: 'Every request still tried Redis first and waited for the slow failure before falling back; without a breaker and short timeouts each request paid for the dead dependency.',
    },
    {
      prompt: 'Why did the unit tests miss this problem?',
      answer: 'Their fake Redis failed instantly, while a real dead dependency fails slowly (a failed lookup and a retrying dial), so the cost never appeared.',
    },
    {
      prompt: 'What does the traceability test catch?',
      answer: 'A requirement with no evidence row, or a row naming a test function that no longer exists, so evidence cannot rot silently.',
    },
  ],
  exercises: [
    {
      title: 'Add a requirement and keep the evidence honest',
      prompt:
        'Add requirement **N9**: "a dead search index must not make product pages fail" (product pages read from PostgreSQL, search can fail separately). Write a test in `internal/catalog` named `TestProductReadsDoNotDependOnSearch` that proves a product can be read by id while a search query on a broken query string returns an error, add the row to `docs/TRACEABILITY.md`, and run the traceability test. Then rename your new test without updating the table and confirm the traceability test names the missing evidence.',
      hints: [
        'Add a line `- **N9** ...` to REQUIREMENTS.md; the test parses the id with the pattern `- **N9**`.',
        'The proof can be small: create a product, call `Get` and succeed, and show `Search` with the hostile string returns without breaking `Get`.',
        'The traceability row is `| N9 | TestProductReadsDoNotDependOnSearch | internal/catalog |`.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/catalog/catalog_test.go',
          code: `func TestProductReadsDoNotDependOnSearch(t *testing.T) {
	s := Store{Pool: dbtest.Pool(t)}
	ctx := context.Background()
	a := seller(t, s, "a@example.com")
	p, _ := s.Create(ctx, a, Input{Name: "Desk", PriceCents: 100, Stock: 1})

	// Search is a separate query path: even a hostile query string must not affect reading by id.
	_, _ = s.Search(ctx, \`desk & | ( "\`, 10)
	got, err := s.Get(ctx, p.ID)
	if err != nil || got.Name != "Desk" {
		t.Fatalf("a product page must not depend on search: %+v %v", got, err)
	}
}`,
        },
      ],
      explanation:
        'A requirement that nobody tests is a wish. Adding the id, the test and the table row together, and letting the traceability test enforce the link, keeps the review honest as the system grows.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A recorded game day for your marketplace: baseline and failure measurements with a dead cache and a frozen database run against the containerised service, a fix with a regression test for whatever the drill finds, a runbook and postmortem, and REQUIREMENTS.md and TRACEABILITY.md with a test that every requirement points at an existing test.',
    minutes: 130,
    steps: [
      'Run the service in a container next to PostgreSQL and Redis, seed a product, and record a baseline with your load generator (requests per second, p50 and p99, errors).',
      'Stop Redis and rerun the same load; record the numbers and read the logs. If throughput collapses, add a breaker and short timeouts, write a slow-failure regression test, rebuild and rerun the drill.',
      'Freeze PostgreSQL with `docker pause` and record the status codes of `/healthz` and `/readyz` before, during and after; write the runbook for the fast-burn alert and a blameless postmortem for the cache finding.',
      'Write REQUIREMENTS.md and TRACEABILITY.md, add the traceability test, prove it fails when a test is renamed or a row removed, then write a one-page final design review with what breaks at ten times the load.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Redis is killed under load and every request still succeeds, but throughput falls by 99%. What is the likely cause?',
      [
        'Each request still tries the dead Redis and waits for it to fail',
        'The database cannot handle any traffic at all without the cache',
        'The load generator is not able to send requests to the service',
        'The container is out of memory because the cache has gone away',
      ],
      0,
      'Fail-open without a breaker or short timeouts makes every request pay for the failing call before using the database.',
    ),
    q(
      undefined,
      'Why did the original unit tests not catch the slow failure?',
      [
        'Their fake Redis failed instantly, while a real dead one fails slowly',
        'Unit tests are not able to run code that talks to a database at all',
        'The tests were written in a different language from the service code',
        'The tests always passed because they never called the cache code',
      ],
      0,
      'A fake that errors at once hides the cost of waiting. The regression test uses a dialer that sleeps before failing.',
    ),
    q(
      undefined,
      'PostgreSQL is frozen. What should a correctly designed service show?',
      [
        'healthz 200 and readyz 503, so the pod leaves rotation but keeps running',
        'healthz 503 and readyz 200, so that the pod is restarted at once',
        'Both 503, so that the pod is restarted and removed from rotation',
        'Both 200, because the process itself is still alive and answering',
      ],
      0,
      'Liveness must ignore the database so the pod is not restarted; readiness reports it so traffic stops until the database returns.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this drill?',
      [
        'It has no baseline, so a change cannot be attributed to the failure',
        'It stops a container that can be started again after the test',
        'It runs the failure while real load is being sent to the service',
        'It checks whether the service recovers once the failure is over',
      ],
      0,
      'Without a baseline measurement there is nothing to compare the failure run against, so the result cannot be interpreted.',
      `docker stop market-valkey
./loadgen -c 16 -d 5s http://localhost:8080/products/$ID
# "it returned 200s, so it works"
docker start market-valkey`,
    ),
    q(
      undefined,
      'A requirement is listed in REQUIREMENTS.md but has no row in the traceability table. What should happen?',
      [
        'A test fails, naming the requirement that has no evidence',
        'The requirement is removed from the file by the build tool',
        'The build passes because the table is only documentation',
        'The next release is delayed until a person edits the table',
      ],
      0,
      'The traceability test makes missing evidence a failing build, so requirements cannot quietly go untested.',
    ),
    q(
      undefined,
      'Which is the best follow-up item from a postmortem?',
      [
        'Add a slow-failure test to the cache tests, owner and due date included',
        'Remind everyone to be more careful when changing the cache code',
        'Find out which engineer wrote the code and ask them to explain it',
        'Wait to see whether the problem happens again before taking action',
      ],
      0,
      'Good follow-ups are specific changes with an owner and a date that prevent a repeat; reminders and blame do not.',
    ),
  ],
};
