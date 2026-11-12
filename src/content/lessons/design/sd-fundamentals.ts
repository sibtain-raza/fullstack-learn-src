import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const sdFundamentals: LessonSource = {
  id: 'sd-fundamentals',
  title: 'Performance, latency, throughput and availability numbers',
  level: 'Intermediate',
  summary:
    'The vocabulary and arithmetic behind every design discussion: performance versus scalability, latency percentiles versus throughput, availability in nines, how redundancy changes the maths, and how fail-over works.',
  objectives: [
    'Distinguish a performance problem from a scalability problem, and latency from throughput',
    'Read latency as percentiles and explain why the average hides the pain',
    'Convert availability to downtime and combine components in sequence and in parallel',
    'Describe active-passive and active-active fail-over and what each risks',
  ],
  sections: [
    {
      heading: 'Performance, scalability, latency, throughput',
      paragraphs: [
        'If a system is **slow for a single user**, you have a **performance** problem: one request takes too long, and the fix is usually in the code path, the query or the algorithm. If it is fast for one user and **slow under load**, you have a **scalability** problem: the system does not get more capacity when you give it more resources. A scalable system answers more requests when you add servers. If doubling the hardware does not roughly double throughput, something is serialising the work: one lock, one database, one single-threaded step.',
        '**Latency** is how long one thing takes. **Throughput** is how many things you finish per unit of time. They are related but different, and they often trade off: batching ten writes into one round trip raises throughput and also raises the latency of each individual write, because it waits for the batch. The usual aim is the highest throughput that keeps latency acceptable.',
        'Never describe latency with an average alone. Real latency has a long tail: most requests are quick and a few are very slow (a garbage-collection pause, a cold cache, a retry). The **average hides the tail**, and the tail is what users feel. Report **percentiles**: p50 (the median, half of requests are faster), p95, p99 and p99.9. If p50 is 40 ms and p99 is 2 seconds, then one request in a hundred takes 50 times longer, and a page that makes twenty backend calls will hit a p99 call on roughly one load in five. Fan-out multiplies the tail.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Percentile.java',
          code: `// Nearest-rank percentile over a sorted list of latencies in milliseconds
static long percentile(long[] sorted, double p) {
    int rank = (int) Math.ceil(p / 100.0 * sorted.length);   // 1-based rank
    return sorted[Math.max(rank, 1) - 1];
}

// 100 samples: 99 of 10 ms and one of 3,000 ms
// average = 39.9 ms (looks fine), p99 = 10 ms, p99.9 = 3,000 ms (the real pain)`,
        },
      ],
    },
    {
      heading: 'Availability in nines',
      paragraphs: [
        'Availability is the fraction of time a service works, usually written in **nines**. **99%** allows about 3.65 days of downtime a year; **99.9%** ("three nines") about 8.8 hours; **99.99%** about 53 minutes; **99.999%** about 5 minutes. Each extra nine is ten times less downtime and far more than ten times the cost, because the last minutes of downtime come from rare failures (a region, a bad deploy, a shared dependency) that are expensive to engineer away. Pick the target from the business need, not from pride: an internal report tool does not need five nines.',
        'Redundancy changes the arithmetic, in two directions. Components **in sequence**, where a request needs every one of them, **multiply**: a chain of two 99.9% services is 0.999 × 0.999, about 99.8%. Every dependency you add to the request path lowers the ceiling, and ten 99.9% services in a chain cannot be better than about 99%. Components **in parallel**, where any one is enough, fail only when **all** fail: two independent 99.9% replicas are down together with probability 0.001 × 0.001, so they give 99.9999%.',
        'The word *independent* carries the weight. Two replicas in the same rack, on the same power feed, running the same buggy release, or behind the same bad configuration push do not fail independently. The parallel formula is the best case. Real designs spread replicas across failure domains (machines, racks, availability zones) and deploy changes gradually so one mistake cannot hit every copy at once.',
      ],
      walkthrough: {
        title: 'End-to-end availability of a three-tier service',
        steps: [
          'A request passes through a load balancer (99.99%), then an application tier of two replicas (each 99.9%, either is enough), then a database (99.95%).',
          '**Parallel pair first**: the app tier is down only if both replicas are down: 0.001 × 0.001 = 0.000001, so the tier is 0.999999 available.',
          '**Then the chain** in sequence: 0.9999 × 0.999999 × 0.9995 = 0.99940, about **99.94%**.',
          'Downtime: 0.0006 × 8,760 hours is about **5.3 hours a year**.',
          'The weakest link dominates. The database at 99.95% accounts for most of the lost time, and the app tier is already six nines. Adding a third app server would change nothing visible, while adding a database replica with automatic fail-over would.',
        ],
      },
    },
    {
      heading: 'Fail-over',
      paragraphs: [
        '**Fail-over** keeps service running when a node dies. In **active-passive**, one node serves traffic and a standby watches it with a **heartbeat**. If the heartbeats stop, the standby takes over (often by taking the virtual IP or being promoted to primary). It is simple to reason about, but the standby is idle capacity you pay for, and the switch takes time, so requests fail during detection. If the standby is behind on replication, the most recent writes can be lost.',
        'In **active-active**, both nodes serve traffic at once, so no capacity is wasted and the loss of one node halves capacity instead of stopping service. The cost is design effort: both nodes must be able to take writes (or the routing must send each key to one owner), conflicting changes must be resolved, and each node must be able to carry the full load alone or the survivor collapses.',
        'Both patterns share a hazard called **split-brain**: a network problem makes each node think the other is dead, both become primary, and they accept conflicting writes. The defences are an odd-sized quorum (a node may act as primary only if it can see a majority) and fencing (forcibly stopping the old primary before promoting the new one). The later consistency lesson takes this further.',
      ],
      callout: {
        tone: 'warn',
        title: 'Averages and the happy path',
        body: 'Two numbers lie more than any others in capacity talks: average latency (the tail is hidden) and "availability" computed with the parallel formula (it assumes independent failures). Ask for p99 and ask what the replicas share.',
      },
    },
  ],
  takeaways: [
    'Slow for one user is performance; slow under load is scalability.',
    'Latency is time per request; throughput is requests per time. Batching trades one for the other.',
    'Report percentiles: the tail (p99) is what users feel, and fan-out multiplies it.',
    'In sequence availabilities multiply; in parallel the failure probabilities multiply.',
    'Redundancy only helps when failures are independent: spread replicas across failure domains.',
    'Active-passive is simple and wastes a standby; active-active uses everything and needs a data design. Beware split-brain.',
  ],
  exercises: [
    {
      title: 'Compute the availability',
      prompt:
        'A request passes through a load balancer (99.99%), an app tier of **two** replicas (each 99.9%, either is enough) and a database (99.95%). What is the end-to-end availability and roughly how much downtime a year is that? What single change helps most? Then run the lab to check your arithmetic in code.',
      hints: [
        'Combine the parallel pair first, then multiply the three tiers in sequence.',
        'Parallel pair: 1 - (0.001 x 0.001).',
        'The weakest component in the chain dominates.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `app tier (parallel)   = 1 - 0.001 x 0.001  = 0.999999
chain (sequence)      = 0.9999 x 0.999999 x 0.9995 = ~0.99940   (99.94%)
downtime per year     = 0.0006 x 8,760 h  = ~5.3 hours

Best change: the database (99.95%) is the weakest link. Add a replica with automatic fail-over,
not more app servers (the app tier is already 99.9999%).`,
        },
      ],
      explanation:
        'Spending effort on the tier that is already the most redundant is a classic mistake. The arithmetic points straight at the weakest component.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Availability and latency arithmetic as code: sequence and parallel availability, downtime per year, replicas needed for a target, and nearest-rank percentiles.',
    minutes: 30,
    steps: [
      'Run `./lab sd-fundamentals`. `Availability` and `Latency` are the formulas from this lesson. The tests include the three-tier example.',
      '`sequence` multiplies and `parallel` multiplies the failure probabilities. Both reject values outside 0 to 1 with `IllegalArgumentException`.',
      '`downtimeMinutesPerYear(availability)` uses a 365-day year. `replicasNeeded(componentAvailability, target)` returns the smallest count of independent parallel replicas that reaches the target.',
      '`Latency.percentile` is nearest-rank on unsorted input (sort a copy), and `Latency.average` shows why the average misleads. `fanOutSlowChance(p, calls)` is the chance that at least one of `calls` calls lands in the slow tail.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A request needs service A (99.9%) and service B (99.9%), both in sequence. What is the chain availability?',
      ['About 99.9999%', 'About 99.9%', 'About 99.8%', 'About 99.99%'],
      2,
      'In sequence, availabilities multiply: 0.999 × 0.999 = 0.998001. Every extra hard dependency on the request path lowers the ceiling.',
    ),
    q(
      'Which is better',
      'A page makes 20 backend calls, each with p99 of 2 seconds and p50 of 40 ms. What happens to the page?',
      [
        'Most loads include a slow call',
        'About one load in five is slow',
        'It is as fast as the median',
        'Latency averages out over calls',
      ],
      1,
      'Each call has a 1% chance of being in the tail, so the chance that at least one of 20 is slow is 1 - 0.99^20, about 18%. Fan-out multiplies the tail.',
    ),
    q(
      'Spot the bug',
      'Both replicas sit in one rack on one power feed. The design claims 99.9999% from "two 99.9% replicas in parallel". Why is the claim wrong?',
      [
        'Parallel replicas multiply, not add',
        'The formula assumes independent failures',
        'Racks always fail at 99.9%',
        'Two replicas are never enough',
      ],
      1,
      'The parallel formula holds only when failures are independent. A shared rack, power feed, release or config push makes them fail together, so the real availability is far lower.',
      `availability = 1 - (1 - 0.999) * (1 - 0.999)   // 0.999999
// ...but both replicas die when the rack loses power`,
    ),
    q(
      undefined,
      'Which statement about throughput and latency is correct?',
      [
        'Batching writes can raise throughput and latency together',
        'Raising throughput always lowers latency as well',
        'They are two names for the same measure',
        'Latency only matters when throughput is low',
      ],
      0,
      'Batching amortises the round trip over many writes, so more finish per second, but each write waits for its batch. That is a real trade-off.',
    ),
    q(
      undefined,
      'A standby node takes over when the active one fails, after missed heartbeats. What can go wrong?',
      [
        'The standby serves traffic from both nodes',
        'Recent writes it never received are lost',
        'It removes the need for replication',
        'Failure detection happens instantly',
      ],
      1,
      'Replication to a standby is usually asynchronous, so writes the old primary acknowledged but had not yet shipped can be lost. Detection also takes time, during which requests fail.',
    ),
  ],
  recall: [
    {
      prompt: 'How do you tell a performance problem from a scalability problem?',
      answer:
        'Performance: slow for a single user, so fix the code path, query or algorithm. Scalability: fast for one user but slow under load, and adding resources does not add proportional capacity, so something is serialising the work (a lock, one database, a single-threaded step).',
    },
    {
      prompt: 'State the availability formulas for components in sequence and in parallel, and the caveat.',
      answer:
        'Sequence: multiply the availabilities (a chain of two 99.9% is about 99.8%). Parallel: 1 minus the product of the failure probabilities (two 99.9% replicas give 99.9999%). Caveat: the parallel result assumes independent failures, so replicas must not share a rack, power, release or config.',
    },
    {
      prompt: 'What are active-passive and active-active fail-over, and what is split-brain?',
      answer:
        'Active-passive: a standby takes over when heartbeats from the active node stop; simple, but idle capacity, a detection gap and possible loss of recent writes. Active-active: both serve traffic; efficient but needs a data and routing design. Split-brain: each side thinks the other is dead and both accept writes; defended with quorum and fencing.',
    },
  ],
};
