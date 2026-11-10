import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const jvmMemoryGc: LessonSource = {
  id: 'jvm-memory-gc',
  title: 'Memory, garbage collection and a slow JVM',
  level: 'Advanced',
  summary:
    'Where objects live, how the garbage collector decides what to free, how a program with automatic memory management still leaks, and the handful of commands that tell you why a Java service is slow or dying.',
  objectives: [
    'Explain the stack, the heap and how reachability decides what is garbage',
    'Recognise the usual causes of memory leaks in Java and fix them',
    'Read the different `OutOfMemoryError` messages and capture a heap dump or thread dump',
  ],
  sections: [
    {
      heading: 'Stack and heap',
      paragraphs: [
        'A running JVM keeps your data in two very different places, and knowing which is which explains both of the memory errors you will meet.',
        'Each thread has its own **stack**. Every method call pushes a **frame** onto it holding that call\'s parameters and local variables, and the frame is popped the instant the method returns. Stack memory is therefore managed automatically and for free, and it is private to the thread, which is why local variables never cause the concurrency problems of the previous lessons. The stack is small, typically a megabyte or less. Recursion that goes too deep, or never stops, fills it and you get a `StackOverflowError`.',
        'Everything created with `new` lives on the **heap**: one large area shared by all threads. A local variable of an object type holds only a reference, an arrow from the stack frame into the heap. When the method returns, the frame and its arrow disappear, but the object stays on the heap until the garbage collector removes it. The heap has a fixed maximum size, set with `-Xmx`, and when it is full and nothing more can be freed you get `OutOfMemoryError: Java heap space`.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Where.java',
          code: `Receipt checkout(Cart cart) {                 // 'cart': a reference in this frame
    long totalCents = cart.totalCents();      // primitive: the value itself, on the stack
    Receipt receipt = new Receipt(totalCents); // object: on the heap; 'receipt' is an arrow to it
    audit.record(receipt);                    // audit may keep its own arrow to the same object
    return receipt;
}                                             // frame popped: totalCents and both arrows are gone
                                              // the Receipt lives on while anything still points at it`,
        },
      ],
    },
    {
      heading: 'What "garbage" means',
      paragraphs: [
        'The garbage collector does not track when you are "done" with an object, and it does not count references. It asks one question: **is this object reachable?** It starts from a set of **roots**: the local variables in every thread\'s stack, static fields, and a few internal references. It follows every reference from the roots, and every reference from those objects, marking everything it can reach. Whatever is left unmarked cannot be used by the program ever again, and its memory is reclaimed.',
        'This definition has a sharp consequence. An object you will never use again but that is still reachable is **not garbage**. The collector cannot read your intentions, only your references.',
      ],
      walkthrough: {
        title: 'The life of one request\'s objects',
        steps: [
          'A request arrives. Your controller creates a `Cart`, a `Receipt`, a few strings and a list. All are allocated in the **young generation**, a region for new objects where allocation is extremely cheap.',
          'While the request runs, these objects are reachable from the request thread\'s stack frames.',
          'The response is sent and the methods return. The frames are popped. Nothing points at the `Cart`, the strings or the list any more.',
          'The young generation fills up after many such requests. A **minor collection** runs: it marks what is reachable from the roots, copies those few survivors aside, and wipes the rest in one go. It takes a few milliseconds, because most objects die young and dead objects cost nothing to remove.',
          'The `Receipt` was also stored in a cache held by a singleton service. It is still reachable through that cache, so it survives. After surviving several collections it is moved to the **old generation**.',
          'The old generation is collected rarely and at greater cost. If objects keep arriving there and are never released, it fills, collections become frequent and long, and finally the JVM throws `OutOfMemoryError`.',
        ],
      },
      callout: {
        tone: 'deep',
        title: 'Why short-lived objects are cheap',
        body: 'Creating many small objects per request is fine. A young collection\'s cost depends on how many objects **survive**, not on how many were created, and request-scoped objects almost all die. The expensive pattern is the opposite: objects that live just long enough to be promoted to the old generation and then die there.',
      },
    },
    {
      heading: 'How a garbage-collected program leaks',
      paragraphs: [
        'A **memory leak** in Java is an object that is no longer needed but still reachable. Because the collector is correct, the fault is always a reference you forgot you were holding, and nearly every case is one of four patterns.',
        '**An unbounded cache or map.** A `static` or singleton-held `Map` that gains an entry per user, per request or per distinct query, and never removes one. It works in testing and grows for weeks in production. Every cache needs a maximum size and an eviction rule. A `LinkedHashMap` in access order with `removeEldestEntry` overridden is a complete least-recently-used cache in a few lines; in real projects use a library such as Caffeine.',
        '**Listeners and callbacks that are never removed.** Registering an object with a long-lived publisher adds a reference from the publisher to the object. If you never unregister, the object, and everything it references, lives as long as the publisher. The fix is a matching "unsubscribe" that is actually called, ideally by returning something closeable from "subscribe".',
        '**Thread-local values on pooled threads.** A `ThreadLocal` stores a value per thread. Pool threads live for ever, so a value set during one request stays attached to the thread unless you call `remove()` in a `finally` block. It also leaks data between users, which is worse than leaking memory.',
        '**Collections that only grow.** A list of "recent errors", a queue with no consumer, a batch that is appended to and never cleared. The unbounded executor queue from the previous lesson is exactly this leak.',
      ],
      code: [
        {
          lang: 'java',
          file: 'LruCache.java',
          code: `// A bounded least-recently-used cache. accessOrder = true moves an entry to the end on every get.
public class LruCache<K, V> extends LinkedHashMap<K, V> {
    private final int maxEntries;

    public LruCache(int maxEntries) {
        super(16, 0.75f, true);
        this.maxEntries = maxEntries;
    }

    @Override
    protected boolean removeEldestEntry(Map.Entry<K, V> eldest) {
        return size() > maxEntries;        // called after each put: drop the least recently used
    }
}
// Not thread-safe by itself: guard it with synchronized, or use Caffeine.`,
        },
      ],
    },
    {
      heading: 'Reading the errors',
      paragraphs: [
        '`OutOfMemoryError` comes with a message, and the message names the area that ran out. They have different causes and different fixes.',
        '**`Java heap space`**: the heap is full of reachable objects. Either the heap is too small for the legitimate workload (loading a 2 GB file into memory, an unpaginated query returning a million rows) or there is a leak. The difference shows over time: a workload problem appears with a specific request, a leak grows steadily whatever the traffic.',
        '**`GC overhead limit exceeded`**: the JVM is spending nearly all its time collecting and recovering almost nothing. It is the same situation as above, noticed slightly earlier. Before this point the service becomes extremely slow, with high CPU use and no useful work, because the collector is running continuously.',
        '**`Metaspace`**: the area that holds class definitions is full. This means too many classes are being loaded or generated, usually by a framework creating classes dynamically in a loop. **`unable to create native thread`**: not heap at all; the process has hit the operating system\'s limit on threads, almost always because something is creating threads without a pool.',
        '`StackOverflowError` is the odd one out: it is about one thread\'s stack, not the heap. The trace shows the same few frames repeated thousands of times, which identifies the recursive cycle directly. The cause is recursion with no reachable base case, or recursion over a structure deeper than the stack allows, such as a very long linked chain. Rewriting the recursion as a loop with an explicit stack or queue on the heap removes the limit.',
      ],
    },
    {
      heading: 'Finding out what a JVM is doing',
      paragraphs: [
        'When a service is slow or about to die, three kinds of evidence answer most questions. All can be collected from a running process with `jcmd`, which ships with the JDK.',
        'A **thread dump** lists every thread, its state and its stack at one instant. It answers "what is everything doing right now?". Threads that are `BLOCKED` on the same lock, or hundreds of them `WAITING` inside a database driver, tell you the bottleneck without a profiler. Take two or three a few seconds apart: threads stuck at the same line in all of them are your problem.',
        '**GC logs** record every collection: when, how long the pause was, and how much memory was in use before and after. The number to watch is the heap in use **after** each full collection. If that floor rises steadily, objects are accumulating and you have a leak. If it is flat, memory is fine and the heap is merely busy.',
        'A **heap dump** is a file containing every object on the heap. Opened in a tool such as Eclipse MAT or VisualVM, it shows which objects hold the most memory and, crucially, the chain of references from a root that keeps them alive. That chain names the leaking field. Always run production JVMs with the flag that writes a dump automatically at the moment of an `OutOfMemoryError`, because afterwards the evidence is gone.',
        'A final point for containers. The JVM sizes its default heap from the memory available to it, and inside a container that is the container\'s limit. Set the heap as a share of that limit, leaving room for thread stacks, Metaspace and native buffers. A heap equal to the container limit gets the process killed by the platform with no Java error at all.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `jcmd                                    # list running JVMs and their process ids
jcmd 41822 Thread.print                 # thread dump: what is every thread doing?
jcmd 41822 GC.heap_info                 # heap regions and how full they are
jcmd 41822 GC.heap_dump /tmp/heap.hprof # heap dump: open in Eclipse MAT or VisualVM

# Flags worth setting on every production JVM
java -XX:MaxRAMPercentage=75 \\
     -XX:+HeapDumpOnOutOfMemoryError -XX:HeapDumpPath=/dumps \\
     -Xlog:gc*:file=/logs/gc.log:time \\
     -jar app.jar`,
        },
      ],
    },
  ],
  takeaways: [
    'Locals and frames live on each thread\'s stack; objects live on the shared heap until unreachable.',
    'Garbage is what cannot be reached from the roots: stack variables and static fields.',
    'A Java leak is a forgotten reference: unbounded caches, unremoved listeners, thread-locals, growing collections.',
    'Every cache needs a size limit and an eviction rule.',
    'The `OutOfMemoryError` message names the exhausted area; `StackOverflowError` means runaway or too-deep recursion.',
    'Thread dumps show what is stuck, GC logs show whether memory is accumulating, heap dumps show what holds it.',
  ],
  exercises: [
    {
      title: 'Leak or load?',
      prompt:
        'For each observation, say whether it suggests a **memory leak**, a **heap too small for the workload**, or **not a memory problem at all**, and name the first piece of evidence you would collect.\n\n(a) Heap in use after each full GC: 400 MB on Monday, 700 MB on Wednesday, 1.1 GB on Friday, with steady traffic. (b) The service runs for weeks, then dies with `Java heap space` when someone exports "all orders" as CSV. (c) Response times are 20 seconds; CPU is at 5%; heap use is flat. (d) `OutOfMemoryError: unable to create native thread`. (e) CPU is at 100%, almost no requests complete, and GC logs show back-to-back full collections freeing 1% each.',
      hints: [
        'A leak grows with time regardless of what requests arrive.',
        'Low CPU with long response times means threads are waiting, not working.',
        'Read the error message in (d) literally: which resource ran out?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Leak. The floor after full GC rises steadily. Take a heap dump and look at
    what holds the most memory and its path to a GC root.
(b) Workload. One request loads everything into memory. Fix the code:
    stream or paginate the export. A bigger heap only moves the limit.
(c) Not memory. Threads are blocked or waiting (a lock, a connection pool,
    a slow dependency). Take two thread dumps a few seconds apart.
(d) Not heap. The OS thread limit was hit: something creates threads without
    a pool. A thread dump shows thousands of threads and their names.
(e) Heap exhausted (leak or undersized): the collector runs constantly and
    frees nothing. A heap dump before it dies; the next error is OutOfMemoryError.`,
        },
      ],
      explanation:
        'Three signals separate the cases: whether memory after GC grows over time, whether CPU is busy or idle, and exactly which resource the error names.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Three classic memory problems are fixed: a cache that grows without limit, listeners that are never released, and recursion that overflows the stack.',
    minutes: 40,
    steps: [
      'Run `./lab jvm-memory-gc`. Start with `ProductCache`: it keeps every product ever requested. Make it hold at most `maxEntries`, evicting the least recently used one. A `LinkedHashMap` in access order is enough.',
      '`EventBus.subscribe` returns a `Subscription`, but closing it does nothing, so listeners accumulate for ever. Make `close()` remove the listener, and make closing twice harmless.',
      '`Folders.depth` recurses once per level and throws `StackOverflowError` on a chain 200,000 folders deep. Read the repeated frames in the trace, then rewrite it as a loop.',
      'Run the lab once more with the bugs restored and look at how each failure is reported.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Memory use of this service grows by a few megabytes every hour until it crashes. What is the cause?',
      [
        'The map is never given a size limit',
        'Strings cannot be used as map keys',
        'The method should be synchronized',
        '`computeIfAbsent` copies every entry',
      ],
      0,
      'The static map gains an entry for every distinct query and never removes any, so all of them stay reachable. A cache needs a maximum size and an eviction rule.',
      `private static final Map<String, Report> CACHE = new ConcurrentHashMap<>();

Report reportFor(String query) {
    return CACHE.computeIfAbsent(query, this::runQuery);
}`,
    ),
    q(
      undefined,
      'When does an object become eligible for garbage collection?',
      [
        'When its reference count is zero',
        'When the method that made it returns',
        'When it cannot be reached from a root',
        'When it is older than one collection',
      ],
      2,
      'The collector traces references from the roots (thread stacks, static fields). Anything it cannot reach is garbage. An object can outlive the method that created it if something else still points at it.',
    ),
    q(
      'Predict the output',
      'What happens when this method is called with a list of 500,000 nodes linked one after another?',
      [
        'It returns 500000 after a pause',
        'It throws StackOverflowError',
        'It throws OutOfMemoryError',
        'It loops for ever without error',
      ],
      1,
      'Each node adds a stack frame, and half a million frames exceed the thread\'s stack. Rewrite it as a loop so the depth does not consume stack.',
      `int length(Node node) {
    if (node == null) return 0;
    return 1 + length(node.next);
}`,
    ),
    q(
      undefined,
      'A service has response times of 30 seconds, CPU near zero and flat heap usage. What should you collect first?',
      [
        'A heap dump of all the objects',
        'The garbage collection log file',
        'A larger maximum heap setting',
        'A thread dump, taken twice',
      ],
      3,
      'Idle CPU with slow responses means threads are waiting on something. Thread dumps show where each thread is blocked. Memory is not the problem here.',
    ),
    q(
      'Which is better',
      'Which signal most reliably indicates a memory leak?',
      [
        'Heap usage rising between collections',
        'Many young collections every minute',
        'Heap after full GC rising over days',
        'A single long garbage collection pause',
      ],
      2,
      'Usage always rises between collections; that is normal allocation. What matters is the floor left after a full collection. If it keeps climbing, reachable objects are accumulating.',
    ),
  ],
  recall: [
    {
      prompt: 'What lives on the stack, what lives on the heap, and which error does each produce when it is full?',
      answer:
        'Each thread\'s stack holds a frame per method call with its parameters and local variables (primitives and references); frames vanish on return. Objects created with `new` live on the shared heap until unreachable. A full stack gives `StackOverflowError` (runaway or too-deep recursion); a full heap gives `OutOfMemoryError: Java heap space`.',
    },
    {
      prompt: 'How does a program with a garbage collector leak memory? Name the four common patterns.',
      answer:
        'A leak is an object that is no longer needed but still reachable through a forgotten reference. Patterns: unbounded caches or static maps; listeners or callbacks never unregistered; thread-local values left on pooled threads; collections or queues that only grow.',
    },
    {
      prompt: 'What does each of a thread dump, a GC log and a heap dump tell you?',
      answer:
        'Thread dump: what every thread is doing at one instant, showing blocked or waiting threads and deadlocks. GC log: every collection with its pause and memory before and after; a rising level after full GCs means a leak. Heap dump: every object and the reference chain from a root that keeps it alive, which identifies what is leaking.',
    },
  ],
};
