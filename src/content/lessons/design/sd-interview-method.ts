import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const sdInterviewMethod: LessonSource = {
  id: 'sd-interview-method',
  title: 'How to approach a system design problem',
  level: 'Intermediate',
  summary:
    'A four-step method for turning an open-ended prompt into a design you can defend: scope it with questions, sketch the whole, go deep where it is hard, then test it against growth and failure. And the back-of-the-envelope arithmetic that makes every step concrete.',
  objectives: [
    'Apply the four-step method to an open-ended design problem and know what each step produces',
    'Ask the questions that turn a vague prompt into requirements and numbers',
    'Estimate traffic, storage, bandwidth and server count with round numbers',
  ],
  sections: [
    {
      heading: 'Why a method',
      paragraphs: [
        'You can now build a service: write the code, test it, store the data, deploy it. System design is the skill one level up: deciding **what** to build when the prompt is something like "design a service that shortens links" or "design a news feed". The prompt is deliberately vague. There is no single right answer, and the answer you give depends on questions you must ask yourself: how many users, how fast, how reliable, how much data, what matters most. Whether the prompt comes from an interview or from a real planning meeting, the failure mode is the same: starting to draw boxes before knowing what problem the boxes are meant to solve.',
        'A method does three things for you. It stops you jumping to a favourite technology ("we will use Kafka") before you know whether you need it. It makes sure you spend your effort on the part of the problem that is genuinely hard, instead of on the parts that are easy and familiar. And it gives the people you are talking to a way to follow your reasoning and correct you early, which matters more than reaching a perfect design.',
        'The design lessons that follow all use the same shape, and this lesson names it. Each worked design is the method applied to one problem, so that by the end you will have seen it eight times.',
      ],
    },
    {
      heading: 'Four steps, in order',
      paragraphs: [
        '**Step 1: scope the problem.** Do not design yet. Ask who will use it and how; what the **inputs and outputs** are; how many users; how many requests per second; how much data; and the **read-to-write ratio**. Decide what is in scope and, just as important, what is explicitly **out** (authentication? analytics? multiple regions?). State your assumptions out loud and write them down. A design without numbers is a guess, and the numbers decide the design: a system with a hundred requests a second needs a database; one with a hundred thousand needs a different shape. This step produces **functional requirements** (what it does), **non-functional requirements** (how fast, how available, how consistent), and a first estimate of scale.',
        '**Step 2: sketch the high-level design.** Draw the main components and how a request flows through them: clients, load balancer, application servers, caches, databases, queues. Keep it to boxes and arrows, and walk through the **main use cases** end to end (create, read, and so on) to prove the pieces connect. Make the first-draft choices with reasons: a relational database because the data is structured and needs transactions; a cache because reads dominate. This step produces a design that **works at small scale** and that the other person can nod at.',
        '**Step 3: go deep on the hard parts.** Every problem has two or three genuinely difficult points, and they are the reason it is a design problem. For a link shortener it is generating unique short codes without collisions at scale. For a news feed it is delivering a post from a celebrity to millions of timelines. Pick them (ask what the other person wants to explore), and design them properly: data model, algorithm, the trade-off between the options, and what each costs. This step is where the real design lives.',
        '**Step 4: scale it and probe it.** Now stress the design. What is the bottleneck at ten times the load? Which component is a **single point of failure**, and how is it removed (replicas, failover)? What happens when a dependency is down, a node dies, a region is lost? Where is data **consistent** and where is it eventually consistent, and does that matter to the user? What would you **measure**, and what would you build next? This step produces the list of known limits and your plan for them, which is the mark of someone who has run systems.',
      ],
      code: [
        {
          lang: 'text',
          file: 'the four steps',
          code: `1. SCOPE       who, how many, inputs/outputs, read:write ratio, in/out of scope   -> requirements + numbers
2. SKETCH      boxes and arrows, walk the main use cases end to end                 -> a design that works small
3. DEEP DIVE   the 2-3 hard parts: data model, algorithm, trade-offs                -> the real design
4. SCALE       bottlenecks, single points of failure, failure modes, what to measure -> known limits and a plan`,
        },
      ],
    },
    {
      heading: 'Back-of-the-envelope numbers',
      paragraphs: [
        'Estimation is arithmetic with **round numbers**, done quickly, to find out which order of magnitude you are in. The answer does not need to be right to two digits. It needs to tell you whether you need one server or a hundred, and one disk or a rack. Three sets of numbers carry most of the load.',
        '**Time.** A day has about **86,400 seconds, call it 100,000**. A month has about **2.5 million seconds**, and a year about **30 million**. So a million requests a day is about 12 per second on average, and a billion a month is about 400 per second. **Peak** traffic is higher than the average, commonly **2 to 10 times** for consumer products, so you size for the peak.',
        '**Size.** Powers of two give you capacity at a glance: 2^10 is about a thousand (a KB), 2^20 a million (a MB), 2^30 a billion (a GB), 2^40 a trillion (a TB). A character is a byte, a tweet-sized text is a few hundred bytes, a web page about 100 KB, a photo a few MB, a minute of video tens of MB. Storage over time is `items per day × bytes per item × 365 × years`, multiplied by the **replication** factor (typically 3 copies).',
        '**Latency.** The ratios matter more than the exact figures. Reading from memory takes about 100 nanoseconds. A round trip inside a data centre is about half a millisecond. A read from an SSD takes about 0.1 ms, and a disk seek about 10 ms. A round trip between continents is about 150 ms. The consequences are the design rules: memory is 100 times faster than SSD, which is 100 times faster than a cross-continent network call, so **cache what you read often, keep chatty calls inside one data centre, and avoid serial calls across regions**.',
      ],
      walkthrough: {
        title: 'Estimating a photo-sharing service',
        steps: [
          '**Assume**: 10 million daily active users, each uploads 0.2 photos and views 50 photos a day, an average photo is 2 MB, and the service keeps photos for 5 years, stored in 3 copies.',
          '**Uploads**: 10 M × 0.2 = 2 M photos a day. Divide by 100,000 seconds: about **20 uploads per second** on average. With a peak of 5 times, about 100 a second.',
          '**Views**: 10 M × 50 = 500 M a day, so about **5,000 views per second**, 25,000 at peak. The read-to-write ratio is 250 to 1, which tells you the design is about serving reads: caching and a CDN.',
          '**Storage**: 2 M photos × 2 MB = 4 TB a day. Over 5 years (about 1,800 days) that is 7,200 TB, roughly 7 PB, and with 3 copies about **21 PB**. That number alone says photos cannot live in a normal database: they need object storage.',
          '**Bandwidth** at peak: 25,000 views a second × 2 MB = 50 GB a second, about 400 Gbit/s. No set of application servers serves that. The conclusion is not "buy bigger servers" but "put the photos on a CDN and serve thumbnails, not originals".',
          'Five lines of arithmetic have fixed the architecture: object storage for photos, a CDN in front, a small metadata database, read-heavy caching. The skill is not the multiplication. It is knowing which result changes a decision.',
        ],
      },
    },
    {
      heading: 'Habits that make designs good',
      paragraphs: [
        '**Think out loud, and check in.** The person listening cannot see your reasoning unless you say it. State what you are assuming and why ("I will assume reads dominate by about 100 to 1, so I will optimise reads"), and ask whether it is right. A wrong assumption caught in the first five minutes costs nothing, and caught at the end it invalidates the whole design.',
        '**Name the trade-off for every choice.** Nothing is free. SQL gives transactions and flexible queries and is harder to scale writes; a wide-column store scales writes and constrains queries. A cache cuts latency and adds staleness. Asynchronous processing smooths load and adds delay and complexity. A design that says what it gave up is a design that has been thought through.',
        '**Start simple and add complexity only when a number demands it.** One server and one database is a legitimate first answer, and the scaling steps follow from where the numbers say it will break. Reaching for sharding, microservices or a global cache before the estimate justifies them is the commonest way to produce a design that is impressive and wrong.',
        '**Cover failure and the operational side.** What happens when a node dies, a disk fills, a dependency is slow? How will you know (metrics, alerts)? How do you deploy and roll back? These are the parts that separate a diagram from a system, and the earlier lessons of this path gave you the vocabulary for all of them.',
      ],
      callout: {
        tone: 'tip',
        title: 'Numbers first, boxes second',
        body: 'Before drawing anything, write four numbers: requests per second (average and peak), the read-to-write ratio, the size of one item, and the total data over its lifetime. Almost every design decision follows from those four.',
      },
    },
  ],
  takeaways: [
    'Method: scope with questions and numbers, sketch the whole, go deep on the hard parts, then scale and probe.',
    'A design without numbers is a guess: ask for users, requests per second, data size and the read-to-write ratio.',
    'A day is about 100,000 seconds: a million requests a day is about 12 per second.',
    'Size for the peak (2 to 10 times the average), and multiply storage by the replication factor.',
    'Latency ratios drive design: memory, SSD and the network differ by orders of magnitude.',
    'Name the trade-off of every choice, start simple, and add complexity only when a number demands it.',
  ],
  exercises: [
    {
      title: 'Estimate a link shortener',
      prompt:
        'A link shortener creates 100 million new short links a month. Reads are 100 times writes. A stored link (code, long URL, metadata) averages 500 bytes, and links are kept for 5 years with 3 copies. Using round numbers (a month is about 2.5 million seconds, a year 365 days), estimate: (a) writes per second, (b) reads per second (average), (c) peak reads per second if the peak is 5 times the average, (d) total storage in TB after 5 years including replication, (e) what the answers to (c) and (d) tell you about the design.',
      hints: [
        '100 million divided by 2.5 million seconds.',
        'Storage = links per month × 60 months × bytes × copies.',
        'Is the storage figure large or small compared with what one database server holds?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) 100,000,000 / 2,500,000 = 40 writes per second.
(b) Reads are 100x writes: 4,000 reads per second on average.
(c) Peak: 4,000 x 5 = 20,000 reads per second.
(d) 100 M links/month x 60 months = 6 billion links.  6e9 x 500 B = 3 TB, x 3 copies = 9 TB.
(e) 20,000 reads per second is far too much for one database but is easy for a cache: reads should be served from
    a cache (redirects are the same few popular links over and over). 9 TB is small: it fits a single modern
    database, or a small cluster, so storage is not the scaling problem; read throughput and unique-code
    generation are.`,
        },
      ],
      explanation:
        'The arithmetic tells you where the difficulty is. Here the data is small and the read rate is high, so the design effort goes into caching and code generation, not into sharding terabytes.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A capacity estimator: requests per second, peak load, read/write split, storage with replication, server count with headroom, bandwidth and human-readable sizes, all matching hand calculations.',
    minutes: 40,
    steps: [
      'Run `./lab sd-interview-method`. The functions in `CapacityEstimator` are the back-of-the-envelope formulas from this lesson, as code. The tests use the examples from the lesson.',
      '`requestsPerSecond(perDay)` uses the exact 86,400 seconds and rounds to the nearest whole number. `peakRps(average, factor)` rounds **up**.',
      '`readWriteSplit(totalPerDay, readsPerWrite)` returns `{reads, writes}` where writes = total / (readsPerWrite + 1) rounded down and reads is the rest.',
      '`storageBytes(newItemsPerDay, bytesPerItem, years, copies)` multiplies by 365 days a year. `serversNeeded(peakRps, rpsPerServer, headroom)` leaves a fraction of every server unused and never returns fewer than 2 (so one failure does not cause an outage).',
      '`bandwidthMbps` and `humanBytes` (1024-based, one decimal, units B, KB, MB, GB, TB, PB) finish the set.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'About how many requests per second is 1 billion requests a month?',
      ['Roughly 40', 'Roughly 400', 'Roughly 4,000', 'Roughly 40,000'],
      1,
      'A month is about 2.5 million seconds, and a billion divided by 2.5 million is 400. This conversion (a million a day is 12 per second) is worth memorising.',
    ),
    q(
      'Which is better',
      'You are asked to design a news feed. What do you do first?',
      [
        'Draw the database schema',
        'Ask about users and scale',
        'Pick a message queue',
        'Describe the caching layer',
      ],
      1,
      'Step one is scoping: users, requests per second, data size, the read-to-write ratio and what is in scope. The numbers decide whether you need a cache, a queue or sharding at all.',
    ),
    q(
      'Spot the bug',
      'A design sizes the servers for the average of 4,000 requests per second. What is the error?',
      [
        'It should use the minimum rate',
        'Servers must be sized for peak',
        'The average is always too high',
        'It forgot to count the database',
      ],
      1,
      'Real traffic is bursty, often 2 to 10 times the average at its peak. A system sized for the average fails at the busiest moment, which is when it matters most.',
      `average   = 4,000 requests/second
servers   = ceil(average / 1,000 per server) = 4`,
    ),
    q(
      undefined,
      'Why do latency ratios matter more than exact figures when designing?',
      [
        'Exact figures change daily',
        'They show which choices pay off',
        'They remove the need to measure',
        'They only matter inside caches',
      ],
      1,
      'Knowing that memory is orders of magnitude faster than the network guides decisions: cache what is read often, keep chatty calls in one data centre and avoid serial cross-region calls.',
    ),
    q(
      undefined,
      'A photo service computes 21 PB of storage. What does that most strongly imply?',
      [
        'Use one single big relational database',
        'Use object storage for the photos',
        'Store photos inside the cache',
        'Delete photos after a month',
      ],
      1,
      'That much binary data does not belong in a normal database. Object storage is built for large, durable blobs, with a small metadata database beside it.',
    ),
  ],
  recall: [
    {
      prompt: 'List the four steps of the design method and what each produces.',
      answer:
        'Scope: questions, assumptions and numbers, giving requirements and a scale estimate. Sketch: a high-level design walked through the main use cases, working at small scale. Deep dive: the two or three hard parts designed properly with trade-offs. Scale and probe: bottlenecks, single points of failure, failure modes, consistency, what to measure.',
    },
    {
      prompt: 'Give the rounding rules for converting between per-day, per-month and per-second rates, and how to size.',
      answer:
        'A day is about 100,000 seconds, so a million per day is about 12 per second; a month is about 2.5 million seconds, so a billion per month is about 400 per second. Size for the peak (2 to 10 times the average), and multiply storage (items per day × bytes × 365 × years) by the replication factor, usually 3.',
    },
    {
      prompt: 'What habits make a design strong in discussion?',
      answer:
        'Think out loud and state assumptions, ask whether they hold; name the trade-off of every choice; start simple and add complexity only when a number demands it; cover failure and operations (what happens when a node dies, how you will know, how you deploy and roll back).',
    },
  ],
};
