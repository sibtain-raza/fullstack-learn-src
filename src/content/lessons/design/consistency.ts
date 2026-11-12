import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const consistency: LessonSource = {
  id: 'consistency',
  title: 'Replication, consistency and the CAP trade-off',
  level: 'Advanced',
  summary:
    'Why data is copied, how leader-follower and leaderless replication work, what consistency guarantees you actually get, and how quorums and the CAP theorem frame the trade-off.',
  objectives: [
    'Compare leader-follower, multi-leader and leaderless replication',
    'Explain replication lag and the anomalies it causes (stale reads, read-your-writes)',
    'Use the quorum rule R + W > N and explain what it guarantees',
    'State the CAP theorem correctly and explain what a system chooses during a partition',
  ],
  sections: [
    {
      heading: 'Why replicate, and the leader',
      paragraphs: [
        'You copy data to more than one machine for three reasons: **durability and availability** (a machine dies and a copy remains), **read capacity** (many copies can serve reads), and **locality** (a copy near each user). The difficulty is that copies must be kept in step while the network delays, drops and reorders messages, and while machines crash in the middle of an update.',
        'The simplest scheme is **leader-follower** (primary-replica). All writes go to one **leader**, which records them in a log and ships the log to **followers**; reads can go to any of them. There is one authority, so no write conflicts. The followers can be updated **synchronously** (the leader waits for them before acknowledging, so no acknowledged write is lost, but one slow follower stalls every write) or **asynchronously** (the leader acknowledges at once, which is fast, but a leader crash can lose writes that had not yet reached a follower). Many systems use a middle path: one synchronous follower and the rest asynchronous.',
        'If the leader dies, a follower must be **promoted**. That needs failure detection (a timeout, which can be wrong), a choice of the most up-to-date follower, and care that the old leader, if it comes back, does not keep acting as leader (**split-brain**; fencing and quorum votes prevent it). The failover period is also an availability gap. **Multi-leader** replication accepts writes in several places (one per data centre), which helps latency and survives a region outage but brings **write conflicts** that must be resolved (last write wins, merging, or application logic). **Leaderless** replication (Dynamo, Cassandra) sends each write to several replicas and reads from several, using quorums to stay consistent.',
      ],
    },
    {
      heading: 'Replication lag and what you can promise',
      paragraphs: [
        'With asynchronous replication, a follower is always a little **behind** the leader: that gap is **replication lag**, usually milliseconds, sometimes seconds or minutes under load. The system is **eventually consistent**: if writes stop, all copies converge. Meanwhile a read from a follower can return old data. That is fine for a like count and disastrous for a bank balance, which is why you must decide which consistency each piece of data needs.',
        'Lag causes specific anomalies users notice. **Read-your-writes**: you post a comment, the page reloads from a lagging follower, and your comment is missing. **Monotonic reads**: you see a new value, refresh, hit a more-lagged follower, and see the old one, as if time went backwards. Fixes are targeted: read from the leader for data the user just changed (or for a short window after a write), or pin a user\'s reads to one replica, or attach the version you last saw to your reads and wait for a replica that has caught up.',
        'The strongest guarantee is **linearizability** (strong consistency): the system behaves as if there were one copy and every operation took effect at a single instant between its start and end. It is easy to reason about and expensive: it needs coordination across replicas on every operation, so it adds latency and fails to answer when it cannot reach a quorum. Weaker models (causal, read-your-writes, eventual) cost less and need more care from the application. Choose the weakest model each feature can tolerate, and say so in the design.',
      ],
      walkthrough: {
        title: 'The comment that vanished, and a quorum that fixes it',
        steps: [
          'A store keeps each value on N = 3 replicas. A write is sent to all three and counts as successful when W of them acknowledge; a read asks R replicas and returns the newest version it sees. Take **W = 1, R = 1**.',
          'A user posts a comment. Replica 1 acknowledges at once, the write is declared successful, and the message to replicas 2 and 3 is still in flight.',
          'The user reloads. The read is served by **replica 3**, which has not yet received the comment. It returns the old version: the comment has vanished, though the write was acknowledged.',
          'Now set **W = 2, R = 2**. A write needs two acknowledgements, so at least two of the three replicas hold the new value. A read asks two replicas. Any two replicas out of three **must overlap with any other two in at least one**.',
          'So every read set contains at least one replica with the latest acknowledged write, and "newest version wins" returns it. The rule is **R + W > N** (here 2 + 2 > 3). It lets one replica be down and still reads and writes succeed.',
          'The price: each operation waits for more replicas (higher latency), and with two of three down both reads and writes stop: the system gives up **availability** to keep consistency.',
        ],
      },
    },
    {
      heading: 'Quorums and the CAP theorem',
      paragraphs: [
        'With N replicas, a write quorum W and a read quorum R, choosing **R + W > N** guarantees that reads see the latest successful write. The usual settings are N = 3 with W = R = 2 (balanced), W = N and R = 1 (fast reads, writes need every replica), or W = 1 and R = N (fast writes, slow reads). Setting R + W ≤ N favours speed and availability and accepts stale reads. Quorums are not magic: with sloppy quorums, clock skew or concurrent writes, you still need version numbers or vector clocks and conflict handling, and **read repair** (fix replicas that returned old data) and background anti-entropy keep copies converging.',
        'The **CAP theorem** says that when a network **partition** occurs (some nodes cannot talk to others), a replicated system must choose between **consistency** (refuse or fail some requests so that no one sees stale or conflicting data) and **availability** (keep answering every request, possibly with stale data). Partitions are a fact of networks, so the real choice is "C or A **when partitioned**", not "pick two of three". A CP system (a majority-quorum store, ZooKeeper, a single-leader database that stops accepting writes without its leader) says no during a partition. An AP system (Cassandra at low quorums, DNS, a shopping cart that merges later) answers, and repairs afterwards.',
        'CAP says nothing about the normal case. **PACELC** adds: when there is no partition, you still trade **latency** against **consistency**, since waiting for more replicas is slower. This is the choice you make every day. For each feature, ask what a stale answer costs (a wrong like count is cheap, a double-spent balance is not) and what an unavailable answer costs (a failed checkout is expensive), and set the quorum and the replication mode from that.',
      ],
      callout: {
        tone: 'deep',
        title: 'The quorum overlap',
        body: 'Any two subsets of N replicas of sizes R and W must share a member when R + W > N, by pigeonhole. That shared replica holds the latest write, which is the whole mechanism. Nothing else in a quorum system is as important to remember.',
      },
    },
  ],
  takeaways: [
    'Replicate for durability, read capacity and locality; the cost is keeping copies in step.',
    'Leader-follower has one writer and no conflicts; sync followers lose nothing but stall, async followers are fast but can lose writes on failover.',
    'Replication lag causes stale reads, vanished writes and time going backwards; fix with targeted reads from the leader or version pinning.',
    'Choose the weakest consistency each feature tolerates; linearizability costs latency and availability.',
    'R + W > N makes read and write quorums overlap, so reads see the latest acknowledged write.',
    'CAP: during a partition choose consistency (reject) or availability (answer, maybe stale); PACELC adds the latency versus consistency trade-off the rest of the time.',
  ],
  exercises: [
    {
      title: 'Choose consistency per feature',
      prompt:
        'For each feature decide the consistency you need and the settings you would use with N = 3: (1) bank account balance; (2) a social-media like counter; (3) a shopping cart; (4) a user\'s own profile edit being shown right after saving; (5) a leaderboard. Say what you accept in each case. Then run the lab to see quorum overlap in code.',
      hints: [
        'What is the cost of a stale answer, and of no answer?',
        'The cart can be merged later without losing items.',
        'The profile read needs to see the user\'s own write.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Balance: strong (CP). Single leader with a synchronous follower, or W=2,R=2. Accept errors during a partition.
2. Likes: eventual (AP). W=1,R=1 or async replicas; a count that is a few seconds old is fine.
3. Cart: AP with merge (union of items), so adding items still works during a partition; resolve later.
4. Profile edit: read-your-writes. Read from the leader (or the same replica) for a short window after a write.
5. Leaderboard: eventual; a rank that lags by seconds is acceptable, so serve from followers or a cache.`,
        },
      ],
      explanation:
        'The same system uses different guarantees for different data. The skill is naming the cost of staleness and of unavailability for each case.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A quorum-replicated key-value store with N replicas, write quorum W and read quorum R, versioned values and read repair. Show that R + W > N reads the latest write and R + W <= N does not.',
    minutes: 45,
    steps: [
      'Run `./lab consistency`. `QuorumStore` holds N in-memory replicas. Tests take replicas up and down with `setUp(index, up)` to simulate failures and partitions.',
      '`write(key, value)` stamps a new version (1, 2, 3, ...), sends it to every UP replica, and throws `QuorumException` if fewer than W acknowledged. Note: replicas that did acknowledge keep the value even when the write fails overall.',
      '`read(key)` asks the first R UP replicas (by index), throws `QuorumException` if fewer than R are up, and returns the value with the highest version (empty when none has the key).',
      '`readRepair`: after a successful read, copy the winning version to any queried replica that is behind. Then run the tests that bring replicas back up in different combinations.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'N = 3, W = 1, R = 1. A write reaches only replica 0, then replica 0 goes down and replica 1 is read. What does the read return?',
      ['The new value', 'The old value', 'An error always', 'Both values merged'],
      1,
      'With W = 1 the write was acknowledged by one replica only. The read hits a replica that never saw it, so it returns the old value (or nothing). R + W = 2 is not greater than N = 3.',
    ),
    q(
      'Which is better',
      'You need reads to always see the latest acknowledged write with N = 3 and still tolerate one failed replica. Which setting works?',
      ['W = 1, R = 1', 'W = 2, R = 1', 'W = 2, R = 2', 'W = 3, R = 3'],
      2,
      'W = 2 and R = 2 give R + W = 4 > 3, so quorums overlap, and each still works with one replica down. W = 3 or R = 3 would stop working when any replica fails.',
    ),
    q(
      'Spot the bug',
      'After saving a profile, the user is redirected and sees the old data, but it appears later. The read hits a follower. What is the underlying problem?',
      [
        'Writes are never replicated',
        'Replication lag on the follower',
        'The leader rejected the write',
        'The cache stores nothing at all',
      ],
      1,
      'Asynchronous replication means the follower is behind the leader for a short time. The user read before it caught up, so read-your-writes was violated. Read from the leader after a write.',
      `profileRepo.save(profile);                 // goes to the leader
return redirect("/profile");               // next GET is served by a follower`,
    ),
    q(
      undefined,
      'What does the CAP theorem say about a system during a network partition?',
      [
        'It can have all three properties',
        'It must choose consistency or availability',
        'It stops replicating and recovers',
        'It always picks availability by default',
      ],
      1,
      'When some nodes cannot reach others, the system must either refuse some requests to stay consistent or answer them and risk inconsistency. Partitions are not optional, so the choice is C or A.',
    ),
    q(
      undefined,
      'Why does a synchronous follower reduce the risk of losing a write on leader failure?',
      [
        'It makes the follower faster',
        'It is stored on two nodes first',
        'It removes the need for a leader',
        'It lets clients write to both',
      ],
      1,
      'The leader waits for the follower to confirm before telling the client the write succeeded, so an acknowledged write exists on at least two machines. The price is that a slow follower slows every write.',
    ),
  ],
  recall: [
    {
      prompt: 'Compare synchronous and asynchronous replication in leader-follower systems.',
      answer:
        'Synchronous: the leader waits for follower acknowledgement, so acknowledged writes are not lost on leader failure, but a slow or dead follower stalls writes. Asynchronous: the leader acknowledges immediately, so writes are fast, but a leader crash can lose writes the followers never received, and followers serve stale reads (replication lag). Common compromise: one sync follower, the rest async.',
    },
    {
      prompt: 'State the quorum rule and what it guarantees.',
      answer:
        'With N replicas, write quorum W and read quorum R, R + W > N means any read set overlaps any write set in at least one replica, so a read that takes the newest version sees the latest acknowledged write. N=3, W=R=2 tolerates one failure. It needs version numbers, and read repair and anti-entropy keep replicas converging.',
    },
    {
      prompt: 'State CAP and PACELC in plain terms.',
      answer:
        'CAP: during a network partition a replicated system must choose between consistency (reject some requests so nobody sees stale data) and availability (answer everything, possibly stale); partitions cannot be avoided so it is C-or-A when partitioned. PACELC: else, with no partition, you still trade latency against consistency, because waiting for more replicas is slower.',
    },
  ],
};
