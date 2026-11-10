import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const concurrency: LessonSource = {
  id: 'concurrency',
  title: 'Concurrency: shared state and thread safety',
  level: 'Advanced',
  summary:
    'Every request on a Java server runs on its own thread, and they all share the same objects. This lesson shows exactly how two threads corrupt a simple counter, and the small set of tools that prevent it: immutability, atomics, locks and concurrent collections.',
  objectives: [
    'Trace a race condition instruction by instruction and explain why it loses updates',
    'Choose between immutability, atomic classes, `synchronized` and concurrent collections',
    'Recognise check-then-act bugs and deadlocks, and fix both',
  ],
  sections: [
    {
      heading: 'Why this is your problem',
      paragraphs: [
        'JavaScript runs your code on a single thread. Two callbacks never execute at the same instant, so a line like `count++` can never be interrupted halfway. That guarantee is so basic that you have probably never thought about it. Java does not give it to you.',
        'A Java web server keeps a pool of **threads**, typically 200 by default in Tomcat. Each incoming request is handed to one thread, which runs your controller, service and repository code from start to finish. With fifty requests in progress, fifty threads are executing your methods **at the same time**, on several CPU cores. And as the first lesson established, they are all calling the same singleton service objects.',
        'Local variables are safe: each thread has its own stack, so a variable declared inside a method exists once per call. The danger is anything on the heap that more than one thread can reach and at least one thread changes: a field of a singleton, a static variable, a shared collection, a cache. That is **shared mutable state**, and every concurrency bug in this lesson is a consequence of it.',
      ],
    },
    {
      heading: 'A race, one instruction at a time',
      paragraphs: [
        '`count++` looks like one operation. It is three: read the current value from memory, add one, write the result back. A thread can be paused by the operating system between any two of them, and another thread can run in the gap. When the outcome depends on that timing, you have a **race condition**.',
      ],
      code: [
        {
          lang: 'java',
          file: 'HitCounter.java',
          code: `public class HitCounter {
    private int count = 0;

    public void increment() {
        count++;              // read, add, write: three steps
    }

    public int count() { return count; }
}`,
        },
      ],
      walkthrough: {
        title: 'Two threads, two increments, a final count of 1',
        steps: [
          '`count` is 0. Threads A and B both call `increment()` at almost the same moment.',
          'Thread A **reads** `count` and gets 0.',
          'Before A writes anything, thread B **reads** `count`. It also gets 0, because nothing has changed yet.',
          'Thread A adds one to its value and **writes** 1 to `count`.',
          'Thread B adds one to *its* value, which is still 0, and **writes** 1 to `count`.',
          'Two increments happened and `count` is 1. One update is lost, with no exception and nothing in the log. Under real load this happens thousands of times.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Race conditions do not show up in tests',
        body: 'On your laptop, with one request at a time, the timing that triggers the bug almost never occurs. The code passes every test and fails under production load, occasionally, with a wrong number and no error. You cannot test your way to thread safety. You have to design for it.',
      },
    },
    {
      heading: 'The second problem: visibility',
      paragraphs: [
        'There is a subtler issue than lost updates. For speed, each CPU core keeps recently used values in its own cache, and the JIT compiler is allowed to keep a field in a register. As a result, when one thread writes a field, another thread is **not guaranteed to see the new value**, possibly ever. The classic symptom is a worker loop `while (!stopped) { ... }` that keeps running after another thread has set `stopped = true`.',
        'Java offers a guarantee only when you ask for it. Declaring a field `volatile` means every read sees the most recent write by any thread. That fixes visibility, and it is the right tool for a simple flag that one thread sets and others read. It does **not** fix `count++`: `volatile` makes each read and each write visible, but the read-add-write sequence can still be interleaved exactly as in the walkthrough.',
        'Locks and atomic classes, described next, provide both properties at once: the operation happens as one indivisible step (**atomicity**), and its result is visible to other threads afterwards (**visibility**).',
      ],
    },
    {
      heading: 'The tools, in order of preference',
      paragraphs: [
        '**1. Do not share mutable state.** The most reliable fix is to have nothing to protect. A service with no changing fields is thread-safe automatically. Records, `final` fields and `List.copyOf` collections can be read by any number of threads with no coordination at all, because nothing ever changes. Most of a well-written Spring application falls into this category, which is why you can go a long time without meeting a lock.',
        '**2. Atomic classes for single values.** `AtomicInteger`, `AtomicLong` and `AtomicReference` wrap one value and offer operations such as `incrementAndGet()` that the hardware performs as one indivisible step. For a counter that many threads update very often, `LongAdder` is faster still. These replace `int count; count++` directly.',
        '**3. Concurrent collections.** `ConcurrentHashMap` can be used by many threads at once, where `HashMap` can corrupt itself. But see the next section: individual calls being safe does not make a sequence of calls safe.',
        '**4. Locks, for compound changes.** When several fields must change together, or a decision and an update must happen as one unit, use `synchronized`. Every Java object can act as a lock. A `synchronized` method or block lets only one thread at a time execute code guarded by the same lock; others wait. Keep the guarded section short and never call slow things (HTTP, the database) inside it, because every other thread that needs the lock is queueing behind you.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Fixes.java',
          code: `// A counter: atomic class
private final AtomicLong count = new AtomicLong();
public void increment() { count.incrementAndGet(); }

// Two fields that must stay consistent: one lock for both
public class Account {
    private long balanceCents;
    private int transactions;

    public synchronized void deposit(long cents) {     // only one thread at a time
        balanceCents += cents;
        transactions++;
    }

    public synchronized long balanceCents() {           // reads need the lock too
        return balanceCents;
    }
}`,
        },
      ],
    },
    {
      heading: 'Check-then-act',
      paragraphs: [
        'The most common concurrency bug in application code is not `count++`. It is a decision followed by an action based on that decision: "if there is stock, reserve it", "if the key is absent, create the value", "if the user has no session, start one". Between the check and the act, another thread can change the answer.',
        'Using a `ConcurrentHashMap` does not help by itself. `map.get(sku)` is safe and `map.put(sku, n)` is safe, but two threads can both call `get`, both see one unit left, and both `put` zero. You have sold the last item twice. The check and the act must be **one atomic operation**.',
        'There are two ways to make them one. Put both inside the same `synchronized` block. Or use the map\'s compound methods, which do the whole thing atomically for one key: `computeIfAbsent(key, fn)` for "create if missing", `merge(key, 1, Integer::sum)` for counting, and `compute(key, fn)` for read-decide-write.',
        'Remember also that this only protects one JVM. With three copies of your service, an in-memory lock in one copy does nothing about the other two. For data in a database, the same check-then-act problem is solved with transactions and row versions, which is the subject of the transactions lesson. The reasoning you practise here is identical.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Inventory.java',
          code: `// Broken: another thread can run between the check and the update
if (stock.get(sku) >= quantity) {
    stock.put(sku, stock.get(sku) - quantity);
    return true;
}

// Correct: check and update happen as one atomic step for this key
boolean[] reserved = { false };
stock.compute(sku, (key, available) -> {
    if (available != null && available >= quantity) {
        reserved[0] = true;
        return available - quantity;
    }
    return available;
});
return reserved[0];`,
        },
      ],
    },
    {
      heading: 'Deadlock',
      paragraphs: [
        'Locks introduce a failure of their own. A **deadlock** happens when thread A holds lock 1 and waits for lock 2, while thread B holds lock 2 and waits for lock 1. Neither can proceed, neither will give up, and both wait for ever. No exception is thrown. The requests simply hang, and the threads never return to the pool.',
        'The textbook case is a transfer between two accounts that locks the source and then the destination. A transfer from X to Y and a simultaneous transfer from Y to X take the locks in opposite orders. The fix is to make every thread acquire locks in the **same global order**, for example always the account with the lower id first, whichever direction the money flows. If everyone takes lock 1 before lock 2, nobody can hold 2 while waiting for 1.',
        'Better still, avoid needing two locks. One lock for the whole operation is simpler, and usually fast enough. When a service does hang, a **thread dump** (`jcmd <pid> Thread.print`) shows every thread and what it is waiting for, and the JVM states "Found one Java-level deadlock" explicitly when it sees one.',
      ],
      callout: {
        tone: 'tip',
        title: 'Three questions for any field',
        body: 'When you review a class that Spring creates as a singleton, ask of each field: can it change after construction? Can more than one thread reach it? If both are yes, what makes the changes atomic and visible? If you cannot point at the answer in the code, that is the bug.',
      },
    },
  ],
  takeaways: [
    'Requests run on separate threads that share the same singleton objects.',
    '`count++` is read, add, write: two threads can interleave and lose an update silently.',
    '`volatile` gives visibility, not atomicity.',
    'Prefer no shared mutable state; then atomics; then concurrent collections; then locks.',
    'A check followed by an action must be one atomic step: `synchronized`, or `compute`/`merge`/`computeIfAbsent`.',
    'Avoid deadlock by taking locks in one global order, or by using a single lock.',
  ],
  exercises: [
    {
      title: 'Find the three hazards',
      prompt:
        'This class is a Spring singleton used by every request. Identify **three** separate thread-safety problems, describe an interleaving that triggers each, and rewrite the class.',
      starter: {
        lang: 'java',
        file: 'SessionRegistry.java',
        code: `@Component
public class SessionRegistry {

    private final Map<String, Session> sessions = new HashMap<>();
    private int created = 0;

    public Session sessionFor(String userId) {
        if (!sessions.containsKey(userId)) {
            sessions.put(userId, new Session(userId));
            created++;
        }
        return sessions.get(userId);
    }

    public int created() { return created; }
}`,
      },
      hints: [
        'What kind of map is that, and what happens when two threads modify it at once?',
        'Two requests from the same user arrive together. Follow both through the `if`.',
        'Is `created++` one step?',
      ],
      solution: [
        {
          lang: 'java',
          file: 'SessionRegistry.java',
          code: `@Component
public class SessionRegistry {

    private final Map<String, Session> sessions = new ConcurrentHashMap<>();
    private final AtomicInteger created = new AtomicInteger();

    public Session sessionFor(String userId) {
        // check and create are one atomic step for this key
        return sessions.computeIfAbsent(userId, id -> {
            created.incrementAndGet();
            return new Session(id);
        });
    }

    public int created() { return created.get(); }
}`,
        },
      ],
      explanation:
        'One: `HashMap` is not thread-safe; concurrent `put` calls can corrupt it. Two: check-then-act; two threads both see no session and both create one, so the user ends up with two different sessions. Three: `created++` loses updates. `computeIfAbsent` runs the creation at most once per key, and the atomic counter makes the increment indivisible.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A hit counter, an inventory and a bank survive concurrent use: no lost updates, no overselling and no deadlock.',
    minutes: 45,
    steps: [
      'Run `./lab concurrency`. Three classes, three different bugs, all of which compile and work with one thread.',
      '`HitCounter`: eight threads increment 100,000 times each. Read the failing number: that is how many updates were lost. Make the increment atomic.',
      '`Inventory.reserve`: the test uses a store that pauses between your read and your write, so the bad interleaving happens every time. Make the check and the update one atomic step. Keep using the `Store` you are given.',
      '`Bank.transfer`: two opposite transfers deadlock. The test times out after two seconds instead of hanging. Keep the call to `pause()` where it is and change the order in which locks are taken.',
      'Afterwards, put the bugs back one at a time and run again, so you have seen each failure with your own eyes.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'Two threads each call `increment()` 1,000 times on the same object. Which final values of `count` are possible?',
      [
        'Only exactly 2000',
        'Any value up to 2000',
        'Only exactly 1000',
        'Any value above 2000',
      ],
      1,
      '`count++` is read, add, write. Interleaved threads overwrite each other\'s writes, so updates are lost and the result can be anything at or below 2000, varying from run to run.',
      `class Counter {
    private int count;
    void increment() { count++; }
}`,
    ),
    q(
      'Spot the bug',
      'The map is thread-safe, yet the last ticket is sometimes sold twice. Why?',
      [
        'ConcurrentHashMap loses updates',
        'The method needs to be `static`',
        'The check and update are separate',
        'Integers cannot be map values',
      ],
      2,
      'Each call is safe on its own, but another thread can run between `get` and `put`. Both threads see 1 remaining and both write 0. Use `compute` or a lock so the check and update are one step.',
      `private final Map<String, Integer> left = new ConcurrentHashMap<>();

boolean sell(String event) {
    if (left.get(event) > 0) {
        left.put(event, left.get(event) - 1);
        return true;
    }
    return false;
}`,
    ),
    q(
      undefined,
      'What does declaring a field `volatile` guarantee?',
      [
        'Reads see the latest write',
        'Increments become atomic',
        'Only one thread can read it',
        'The field cannot be changed',
      ],
      0,
      '`volatile` guarantees visibility: a read sees the most recent write by any thread. It does not make compound actions such as `count++` atomic.',
    ),
    q(
      'Which is better',
      'A singleton service counts requests per endpoint from many threads. Which field and update are correct and simplest?',
      [
        '`HashMap` with `put(k, get(k) + 1)`',
        '`ConcurrentHashMap` with `put(k, get(k) + 1)`',
        '`ConcurrentHashMap` with `merge(k, 1L, Long::sum)`',
        '`Collections.synchronizedMap` with `put(k, get(k) + 1)`',
      ],
      2,
      '`merge` performs the read-add-write for one key atomically. The `get` then `put` versions are check-then-act and lose updates even on a concurrent map.',
    ),
    q(
      'Spot the bug',
      'Thread 1 calls `transfer(a, b, 10)` while thread 2 calls `transfer(b, a, 5)`. Both hang for ever. What fixes it?',
      [
        'Making both account fields volatile',
        'Always locking the lower id first',
        'Catching the exception and retrying',
        'Removing the inner synchronized',
      ],
      1,
      'Each thread holds one lock and waits for the other: a deadlock. Acquiring locks in one global order (for example by account id) makes it impossible to hold the second while waiting for the first.',
      `void transfer(Account from, Account to, long cents) {
    synchronized (from) {
        synchronized (to) {
            from.withdraw(cents);
            to.deposit(cents);
        }
    }
}`,
    ),
  ],
  recall: [
    {
      prompt: 'Explain, step by step, how two threads calling `count++` once each can leave `count` at 1.',
      answer:
        '`count++` is read, add, write. Thread A reads 0. Before A writes, thread B also reads 0. A writes 1. B adds one to the 0 it read and also writes 1. Two increments, final value 1: one update lost, with no error.',
    },
    {
      prompt: 'What is a check-then-act bug, why does a `ConcurrentHashMap` not prevent it, and how do you fix it?',
      answer:
        'A decision ("is there stock?") followed by an action based on it ("reserve it"), where another thread can change the state in between. The map makes each call safe, not the sequence. Fix by making both one atomic step: a `synchronized` block around them, or the map\'s `compute`, `merge` or `computeIfAbsent`.',
    },
    {
      prompt: 'What is a deadlock, and what are two ways to avoid one?',
      answer:
        'Two threads each hold a lock the other needs, so both wait for ever with no exception. Avoid it by always acquiring locks in the same global order (for example lowest id first), or by using a single lock so no thread ever holds one while waiting for another.',
    },
  ],
};
