import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const designScaleAws: LessonSource = {
  id: 'design-scale-aws',
  title: 'Worked design: scaling from one user to millions on AWS',
  level: 'Advanced',
  summary:
    'Grow a system in stages from one server to millions of users: split tiers, add a load balancer and replicas, cache, move to a CDN and stateless servers, add queues, then shard, while measuring to know which step is next.',
  objectives: [
    'Describe the stages of scaling and what bottleneck each stage removes',
    'Decide the next step from a measured bottleneck rather than a template',
    'Design autoscaling with cooldowns and safe scale-in',
    'Explain the operational prerequisites (monitoring, automation, multi-AZ) of a scaled system',
  ],
  designFirst:
    'You launch a web app with a relational database on a single cloud server. Traffic doubles every few weeks and will reach millions of users. Write the sequence of architecture changes you would make, in order, what symptom or measurement triggers each one, and what you would deliberately not do yet. Then compare with the worked design below.',
  sections: [
    {
      heading: 'The method: scale by symptom, not by template',
      paragraphs: [
        'This design is a different shape from the others. There is no single target architecture; the exercise is the **sequence**. A system that serves ten users and one that serves ten million share almost nothing but the problem, and most of the pain comes from building the second architecture too early or too late. The rule is: **measure, find the bottleneck, remove it with the simplest change, then measure again**. Each stage below is triggered by a symptom, and each adds cost and complexity, so you do it only when the evidence says you must.',
        'The three questions to ask at every stage are the ones from the interview-method lesson. What is the **load** (requests a second, data size, read-to-write ratio)? What is the **bottleneck** (CPU, memory, disk I/O, network, a lock, a single database)? And what is the **cheapest change** that moves the bottleneck? Cloud providers give you the building blocks (virtual servers, managed databases, load balancers, object storage, a CDN, queues, caches); the design is in the order you adopt them.',
      ],
    },
    {
      heading: 'Stage by stage',
      paragraphs: [
        '**Stage 1, one server (about 1 to 1,000 users).** Web server, application and database all run on one machine, with a public IP and a domain name. It is cheap, simple and enough. Its problems are that everything fails together and everything competes for the same CPU and memory. **Do now**: automated backups of the database, version control, a deploy script, basic monitoring. **Do not yet**: anything distributed.',
        '**Stage 2, separate the database (thousands of users).** Move the database to its own machine, preferably a **managed database** (RDS) that handles backups, patching and failover. The web server and database no longer fight for resources and can be sized independently. Trigger: CPU or memory pressure on the single box, or the wish to get the data off a machine that can be lost.',
        '**Stage 3, vertical scaling (tens of thousands).** Use a bigger machine for the busiest tier. It is the cheapest fix and needs no code change. Its limits are cost (the top sizes are expensive) and the fact that one machine is still **one point of failure**. Use it to buy time, not as the plan.',
        '**Stage 4, horizontal web tier behind a load balancer.** Make the application **stateless** (sessions in a shared store such as Redis or in signed tokens; uploads in object storage, not local disk), run **several identical web servers** in **at least two availability zones**, and put a **load balancer** in front with health checks. This removes the web tier as a single point of failure and lets capacity grow by adding servers. Trigger: the web tier is saturated, or you cannot afford downtime during deploys (rolling deploys become possible).',
        '**Stage 5, database replicas and caching (hundreds of thousands).** Most apps are read-heavy. Add **read replicas** and route reads to them (accepting small replication lag), keep the primary for writes with a standby in another zone for failover. Add a **cache** (Redis/Memcached) for hot reads using cache-aside, and move **static content to object storage behind a CDN**. These two steps typically cut database load by an order of magnitude, and they are far cheaper than sharding. Trigger: database CPU or read latency climbing.',
        '**Stage 6, asynchronous work (about a million).** Move slow or bursty work (emails, image processing, reports, third-party calls) behind a **queue** with **worker** servers that scale on queue depth. The web tier stays fast and traffic spikes are absorbed. Trigger: request latency driven by slow side tasks, or spikes that overload the web tier.',
        '**Stage 7, partition the data (millions and beyond).** When one primary can no longer take the write volume or hold the data, **shard**: split by a key such as user id, or move the heaviest tables to a purpose-built store (a wide-column or key-value database, a search index). This is the most expensive step: queries across shards, transactions and rebalancing all get harder. Reach it last, and delay it with the cheaper steps first. Beyond it come **multiple regions** (for latency and disaster recovery), service decomposition where team and scaling boundaries justify it, and data pipelines.',
      ],
      walkthrough: {
        title: 'One bottleneck at a time',
        steps: [
          'The app runs on one server and users complain at peak: CPU is at 95% and the database is the biggest consumer. **Fix**: move the database to a managed instance. CPU on the web box drops to 40%; the problem moves.',
          'Six weeks later the web server is saturated again. Vertical scaling to a larger instance buys two months. Meanwhile the team makes the app **stateless** (sessions to Redis, uploads to object storage).',
          'Now a second and third web server go behind a **load balancer** across two availability zones. Deploys become rolling, and a dead server is invisible to users.',
          'The next symptom is database **read latency** at peak: 90% of queries are reads. Add two read replicas and a Redis cache for the product catalogue; move images and scripts to a CDN. The primary\'s CPU falls by 70%.',
          'A marketing push causes **spikes** in email and report generation that slow the site. The team moves them behind a queue with workers that **autoscale on queue depth**.',
          'A year on, the primary is at its write limit: **shard** the busiest table by user id. Each step was triggered by a measurement, not by a diagram, and the team never paid for sharding before they needed it.',
        ],
      },
    },
    {
      heading: 'Autoscaling and operating at scale',
      paragraphs: [
        '**Autoscaling** adjusts the number of servers to the load. The simple, robust form is **target tracking**: choose a target (for example 60% average CPU) and compute `desired = ceil(current × observed / target)`, clamped between a **minimum** (at least 2, across zones, for availability) and a **maximum** (a budget and a safety limit against a runaway loop). Two protections make it behave. **Cooldowns** stop it reacting to every blip: after a scaling action wait before the next, because new instances need time to start and to take load, and measuring too soon causes oscillation. And **scale in cautiously**: scale out fast (users are waiting) but scale in slowly and in small steps (removing capacity too fast risks overload and wastes the warm-up you paid for). Scale on the **right signal**: CPU for compute-bound work, queue depth for workers, requests per target for web tiers.',
        'Scale needs **operations** to match. **Monitoring** (the observability lesson: metrics, logs, traces and alerts) is how you know the bottleneck. **Automation** (infrastructure as code, automated builds and deploys, the CI/CD lesson) is how you manage dozens of servers without errors. **Redundancy** across availability zones means a zone failure is an incident, not an outage, and **backups with tested restores** are how a mistake becomes a recoverable event. **Security** (private subnets for databases, least-privilege roles, secrets in a manager) grows more important as the system and its data grow. Finally, **cost** is a design constraint: right-size instances, use reserved or committed capacity for the steady base and autoscaling for the peak, and watch data-transfer charges.',
      ],
      code: [
        {
          lang: 'java',
          file: 'TargetTracking.java',
          code: `int desired(int current, double cpuPercent, double targetPercent, int min, int max) {
    int wanted = (int) Math.ceil(current * cpuPercent / targetPercent);   // proportional to the overload
    return Math.max(min, Math.min(max, wanted));
}
// 4 servers at 90% CPU with a 60% target -> ceil(4 * 90 / 60) = 6 servers
// 6 servers at 20% CPU with a 60% target -> ceil(6 * 20 / 60) = 2 servers (but scale in step by step)`,
        },
      ],
      callout: {
        tone: 'deep',
        title: 'The cheap steps come first',
        body: 'Indexes, caching, read replicas and a CDN are cheap and powerful. Sharding, microservices and multi-region are expensive and hard to undo. Most systems that think they need the second group actually needed the first. Always ask what you have not yet tried.',
      },
    },
  ],
  takeaways: [
    'Scale by symptom: measure, find the bottleneck, apply the simplest change, measure again.',
    'Early stages: separate the database (managed), then scale up the busiest tier to buy time.',
    'Statelessness plus a load balancer across two or more availability zones enables horizontal scaling and zero-downtime deploys.',
    'Replicas, cache and a CDN come before sharding and cut load by an order of magnitude cheaply.',
    'Queues and workers absorb bursts and keep the web tier fast; shard only when one primary can no longer cope.',
    'Autoscale with target tracking, a min of two, a max, cooldowns, fast scale-out and slow scale-in; operations and cost scale with the system.',
  ],
  exercises: [
    {
      title: 'Choose the next step',
      prompt:
        'For each situation, name the next scaling step and why, and one thing you would not do yet: (1) one server at 90% CPU, database on the same box; (2) three web servers fine, database primary at 85% CPU, 95% of queries are reads; (3) page latency spikes every time marketing sends a campaign email because the email is sent in the request; (4) the primary database is at 70% write capacity and the data will triple within a year. Then run the lab to build an autoscaling policy.',
      hints: [
        'Which change is cheapest and moves the bottleneck?',
        'Reads versus writes: which of the tools handles which?',
        'Sharding is the last resort.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Move the database to a managed instance on its own machine; then size up. Not yet: multiple web servers or sharding.
2. Add read replicas and a cache (cache-aside) for hot reads, plus a CDN for static content. Not yet: sharding,
   the writes are not the problem.
3. Move the email into a queue processed by workers (202-style: enqueue and return). Not yet: more web servers
   for a problem that is blocking work, not load.
4. Plan sharding (partition key from the dominant query), with a migration path; meanwhile reduce writes
   (batching, async, caching) to buy time. Do the cheap options first, but start the design now because
   resharding under load is very hard.`,
        },
      ],
      explanation:
        'Each answer follows the same rule: find which resource is saturated and pick the least invasive change that relieves it.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A target-tracking autoscaler: proportional scale-out, gentle scale-in, min and max limits, and cooldowns driven by a clock, so a noisy metric does not make the fleet flap.',
    minutes: 40,
    steps: [
      'Run `./lab design-scale-aws`. `Autoscaler` holds the policy; the tests move a fake clock and feed it CPU readings.',
      '`decide(currentInstances, cpuPercent)` computes `wanted = ceil(current * cpu / target)` clamped to `[min, max]`. If `wanted` is above `current` this is a scale-out; if below, a scale-in; otherwise there is no change.',
      'A scale-out is allowed when at least `scaleOutCooldown` has passed since the last scaling action (the very first action is always allowed); a scale-in needs `scaleInCooldown`. When the cooldown has not passed, return `current`.',
      'A scale-in removes at most 25% of the current instances per decision (rounded down, but at least 1) and never goes below `min`. Every change records the time of the action. The result is the new instance count.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'The primary database is at 85% CPU and 95% of queries are reads. What is the best next step?',
      [
        'Shard the database by user id',
        'Add read replicas and a cache',
        'Add more web servers only',
        'Rewrite the app in microservices',
      ],
      1,
      'Reads dominate, so replicas and a cache take most of the load off the primary far more cheaply than sharding, which solves a write-volume problem the symptoms do not show.',
    ),
    q(
      'Predict the output',
      'Target tracking with a 60% target: 4 servers are running at 90% CPU. How many servers does it ask for?',
      ['5', '6', '7', '8'],
      1,
      'desired = ceil(4 × 90 / 60) = ceil(6.0) = 6. The fleet grows in proportion to how far over target it is.',
    ),
    q(
      'Spot the bug',
      'After adding servers behind a load balancer, users are randomly logged out. The app stores sessions in memory. What is the right fix?',
      [
        'Use sticky sessions permanently',
        'Move sessions to a shared store',
        'Reduce the number of servers',
        'Increase the session timeout',
      ],
      1,
      'In-memory sessions exist on one server only. A shared store (or signed tokens) makes the web tier stateless so any server can handle any request.',
      `@Component @SessionScope
class Cart { Map<String, Integer> items = new HashMap<>(); }    // lives in one JVM`,
    ),
    q(
      undefined,
      'Why should an autoscaler scale in more slowly than it scales out?',
      [
        'Scaling in costs more money',
        'Removing capacity too fast risks overload',
        'Instances cannot be stopped quickly',
        'Scaling out is limited by cooldowns',
      ],
      1,
      'Users wait during scale-out, so react fast. Removing capacity quickly can cause an overload if load returns, and wastes the warm-up of instances you just paid to start.',
    ),
    q(
      undefined,
      'Why run web servers in at least two availability zones?',
      [
        'It halves the cost of servers',
        'A zone failure does not cause an outage',
        'It removes the need for a database',
        'It makes the cache faster',
      ],
      1,
      'With servers in separate zones, losing one zone leaves capacity in the other, so a data centre failure is an incident instead of a full outage.',
    ),
  ],
  recall: [
    {
      prompt: 'List the scaling stages in order with the trigger for each.',
      answer:
        'One server; separate (managed) database when the box is saturated; vertical scaling to buy time; stateless web tier behind a load balancer across two or more zones when the web tier saturates or deploys need zero downtime; read replicas, cache and CDN when read load on the database climbs; queues and workers for slow or bursty work; sharding and multi-region last, when writes or data size exceed one primary.',
    },
    {
      prompt: 'How does target-tracking autoscaling work and what keeps it stable?',
      answer:
        'desired = ceil(current × observed metric / target), clamped between a minimum (at least 2, across zones) and a maximum. Cooldowns prevent reacting to blips and oscillation; scale out quickly and scale in slowly in small steps; pick the right signal (CPU, queue depth, requests per target).',
    },
    {
      prompt: 'What operational foundations does a scaled system need?',
      answer:
        'Monitoring and alerts (to find the bottleneck), automation (infrastructure as code, CI/CD), redundancy across availability zones, backups with tested restores, security (private networks, least privilege, secrets management) and cost control (right-sizing, committed base plus autoscaled peak).',
    },
  ],
};
