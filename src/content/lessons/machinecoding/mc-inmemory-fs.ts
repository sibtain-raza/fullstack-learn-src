import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcInmemoryFs: LessonSource = {
  id: 'mc-inmemory-fs',
  title: 'Machine coding: an in-memory file system and a key-value store with TTL',
  level: 'Advanced',
  summary:
    'Two infrastructure-style problems reported at Uber and CRED. A file system with mkdir, cd, ls, write and cat built as a tree (the Composite pattern), path resolution with dot segments, and a key-value store with TTL, versions and transactions. Covers the data-structure choices and the questions that follow.',
  objectives: [
    'Model a file system as a tree of directories and files with a shared Node abstraction',
    'Resolve absolute and relative paths, including `.` and `..`, without special-casing each command',
    'Implement a key-value store with lazy TTL expiry and nested transactions using a stack of change sets',
    'Discuss thread safety, large directories and persistence as extensions',
  ],
  designFirst:
    'Set a 60-minute timer and attempt the file system first. Commands: `mkdir path` (creating missing parents like `mkdir -p`), `cd path`, `pwd`, `ls [path]` (names sorted, directories shown with a trailing `/`), `touch path`, `write path content`, `cat path`, `rm path`. Paths may be absolute (`/a/b`) or relative to the current directory, and may contain `.` and `..`. Print `Error: ...` lines for invalid operations. A second part will add a key-value store with `SET key value [ttlSeconds]`, `GET key`, `DELETE key`, and `BEGIN`, `COMMIT`, `ROLLBACK`.',
  sections: [
    {
      heading: 'The file system: a tree, and the pattern behind it',
      paragraphs: [
        'An in-memory file system, reported in an Uber round as a 45-minute problem, is a **tree**. A directory contains named children, each of which is a file or another directory. The pattern that fits is **Composite**: define an abstract `Node` with a name and a parent, and two subclasses, `Directory` (holding a `Map<String, Node>` of children) and `File` (holding a `StringBuilder` of content). Commands then operate on `Node` where possible, and only check the concrete type where a command truly needs one (`cat` needs a file, `ls` accepts either). This keeps `if (isDirectory)` checks few and in the right places.',
        'Children are stored in a **`TreeMap<String, Node>`**, which keeps names sorted, so `ls` prints in a stable alphabetical order without a separate sort, and lookup is O(log n) per path segment. A `HashMap` plus a sort at `ls` time is also fine. Each node holds a reference to its **parent** so that `..` and `pwd` are simple: `pwd` walks up to the root collecting names, and `..` moves to the parent (and the parent of root is root).',
        'The heart of the solution is **path resolution**, written once and used by every command. Split the path by `/`. If it starts with `/`, begin at the root; otherwise at the current directory. For each segment: an empty segment (from `//`) or `.` is skipped, `..` moves to the parent, and any other name looks up a child. Because every command calls `resolve(path)`, adding `..` and `.` support, or error messages for a missing component, is one change in one place. The common mistake is to write separate path logic in `cd`, `mkdir` and `cat`, and then have `..` work in only some of them.',
      ],
    },
    {
      heading: 'The file system solution',
      paragraphs: [
        '`resolve` returns the node for an existing path, or throws a clear error naming the missing component. `mkdir` needs a variant that **creates** missing directories while walking, and fails if a component exists as a file. `touch` and `write` need the **parent directory** of the target, so a helper `resolveParent(path)` returns the parent directory and the final name. `rm` removes a node from its parent\'s map (and refuses to remove the root or the current directory\'s ancestors, which is an edge case worth a line). Errors are exceptions, and the driver prints them.',
      ],
      code: [
        {
          lang: 'java',
          file: 'FileSystem.java',
          code: `import java.util.*;

abstract class Node {
  final String name; Directory parent;
  Node(String name, Directory parent) { this.name = name; this.parent = parent; }
  boolean isDirectory() { return this instanceof Directory; }
}

class File extends Node {
  private final StringBuilder content = new StringBuilder();
  File(String name, Directory parent) { super(name, parent); }
  void write(String text) { content.setLength(0); content.append(text); }
  String read() { return content.toString(); }
}

class Directory extends Node {
  private final TreeMap<String, Node> children = new TreeMap<>();            // sorted names: ls needs no extra sort
  Directory(String name, Directory parent) { super(name, parent); }
  Optional<Node> child(String name) { return Optional.ofNullable(children.get(name)); }
  void add(Node n) { children.put(n.name, n); }
  void remove(String name) { children.remove(name); }
  List<String> listing() { return children.values().stream().map(n -> n.isDirectory() ? n.name + "/" : n.name).toList(); }
}

class FileSystem {
  private final Directory root = new Directory("", null);
  private Directory cwd = root;

  /** One resolver for every command: handles absolute and relative paths, '.', '..' and repeated slashes. */
  private Node resolve(String path) {
    Node cur = path.startsWith("/") ? root : cwd;
    for (String seg : path.split("/")) {
      if (seg.isEmpty() || seg.equals(".")) continue;
      if (seg.equals("..")) { cur = cur.parent == null ? cur : cur.parent; continue; }        // the parent of the root is the root
      if (!cur.isDirectory()) throw new IllegalArgumentException(cur.name + " is a file, not a directory");
      cur = ((Directory) cur).child(seg).orElseThrow(() -> new NoSuchElementException("No such file or directory: " + seg));
    }
    return cur;
  }

  private record ParentAndName(Directory parent, String name) {}
  private ParentAndName resolveParent(String path) {
    int cut = path.lastIndexOf('/');
    String dir = cut < 0 ? "." : (cut == 0 ? "/" : path.substring(0, cut));
    String name = path.substring(cut + 1);
    if (name.isEmpty() || name.equals(".") || name.equals("..")) throw new IllegalArgumentException("Invalid name in " + path);
    Node parent = resolve(dir);
    if (!parent.isDirectory()) throw new IllegalArgumentException(dir + " is not a directory");
    return new ParentAndName((Directory) parent, name);
  }

  void mkdir(String path) {                                                  // like mkdir -p: create missing parents
    Node cur = path.startsWith("/") ? root : cwd;
    for (String seg : path.split("/")) {
      if (seg.isEmpty() || seg.equals(".")) continue;
      if (seg.equals("..")) { cur = cur.parent == null ? cur : cur.parent; continue; }
      Directory dir = (Directory) cur;
      Optional<Node> existing = dir.child(seg);
      if (existing.isPresent() && !existing.get().isDirectory()) throw new IllegalArgumentException(seg + " exists and is a file");
      cur = existing.orElseGet(() -> { Directory d = new Directory(seg, dir); dir.add(d); return d; });
    }
  }

  void cd(String path) {
    Node n = resolve(path);
    if (!n.isDirectory()) throw new IllegalArgumentException(path + " is not a directory");
    cwd = (Directory) n;
  }

  String pwd() {
    Deque<String> parts = new ArrayDeque<>();
    for (Node n = cwd; n.parent != null; n = n.parent) parts.addFirst(n.name);
    return "/" + String.join("/", parts);
  }

  List<String> ls(String path) {
    Node n = path == null ? cwd : resolve(path);
    return n.isDirectory() ? ((Directory) n).listing() : List.of(n.name);     // ls on a file prints the file
  }

  void touch(String path) {
    ParentAndName pn = resolveParent(path);
    if (pn.parent().child(pn.name()).isEmpty()) pn.parent().add(new File(pn.name(), pn.parent()));
  }

  void write(String path, String text) {
    touch(path);
    Node n = resolve(path);
    if (n.isDirectory()) throw new IllegalArgumentException(path + " is a directory");
    ((File) n).write(text);
  }

  String cat(String path) {
    Node n = resolve(path);
    if (n.isDirectory()) throw new IllegalArgumentException(path + " is a directory");
    return ((File) n).read();
  }

  void rm(String path) {
    Node n = resolve(path);
    if (n.parent == null) throw new IllegalArgumentException("Cannot remove the root");
    for (Node anc = cwd; anc != null; anc = anc.parent) if (anc == n) throw new IllegalArgumentException("Cannot remove the current directory or its ancestor");
    n.parent.remove(n.name);
  }
}`,
        },
      ],
      walkthrough: {
        title: 'A short session through the file system',
        steps: [
          '`mkdir /a/b/c` walks from the root: `a` does not exist, so it is created; then `b` under `a`; then `c` under `b`. A repeated `mkdir /a/b/c` finds every directory existing and does nothing, so it is idempotent.',
          '`cd /a/b` resolves the absolute path and sets the current directory. `pwd` walks up from `b` through `a` to the root and prints `/a/b`. `cd ../..` resolves `..` twice (from `b` to `a`, then to the root) and `pwd` prints `/`.',
          '`write /a/b/notes.txt hello` calls `resolveParent`, which finds the directory `/a/b` and the name `notes.txt`; `touch` creates the file if absent, then the content is set. `cat /a/b/notes.txt` prints `hello`. `cat /a/b` fails with `Error: /a/b is a directory`.',
          '`ls /a/b` prints the sorted children with a trailing slash for directories: `c/` and `notes.txt`. `ls /a/b/notes.txt` prints just `notes.txt`, the behaviour of the real command on a file.',
          '`mkdir /a/b/notes.txt/x` hits a component that exists as a file and fails with `Error: notes.txt exists and is a file`, with no partial directory left under the file. `cd /nowhere` prints `Error: No such file or directory: nowhere` from the single resolver.',
          '`rm /a` while the current directory is `/a/b` is rejected, because the current directory is inside the removed subtree, and `rm /` is rejected. After `cd /` the same `rm /a` removes the whole subtree in one operation, since the children are owned by their parent.',
        ],
      },
    },
    {
      heading: 'The key-value store: TTL and transactions',
      paragraphs: [
        'The second problem is smaller and tests different things. A **TTL** on a key means it expires after N seconds. The simple, robust approach is **lazy expiry** with an injected `Clock`: store `expiresAt` with each value, and treat an expired entry as absent when it is read (removing it then). No background thread is needed, and tests advance a fake clock. Mention an optional sweeper for memory and a `PriorityQueue` of expiry times to evict eagerly, and say why you chose lazy first: it is correct without any threads, and the eviction is only a memory concern.',
        '**Transactions** (`BEGIN`, `COMMIT`, `ROLLBACK`, nested) are modelled with a **stack of change sets**. The base `Map` holds committed data. `BEGIN` pushes an empty overlay map that records changes made inside the transaction, with a special `TOMBSTONE` value for deletes. Reads look through the overlays from the top of the stack down to the base, and the first hit wins (a tombstone means "deleted"). Writes go into the top overlay only. `ROLLBACK` pops and discards the top overlay, which is O(1) and restores the earlier state exactly. `COMMIT` of the innermost transaction **merges** its overlay into the one below it (or into the base if it is the outermost), applying tombstones as deletes. Doing it this way means rollback never needs to compute undo information, which is both simpler and less error-prone than undoing writes one by one.',
      ],
      code: [
        {
          lang: 'java',
          file: 'KeyValueStore.java',
          code: `import java.time.Clock;
import java.util.*;

class KeyValueStore {
  private record Entry(String value, long expiresAtMillis) {                 // 0 = never expires
    boolean expired(long now) { return expiresAtMillis != 0 && now >= expiresAtMillis; }
  }
  private static final Entry TOMBSTONE = new Entry(null, 0);                  // "deleted inside this transaction"

  private final Map<String, Entry> base = new HashMap<>();
  private final Deque<Map<String, Entry>> txns = new ArrayDeque<>();           // top = innermost open transaction
  private final Clock clock;
  KeyValueStore(Clock clock) { this.clock = clock; }

  synchronized void set(String key, String value, Long ttlSeconds) {
    long expires = ttlSeconds == null ? 0 : clock.millis() + ttlSeconds * 1000;
    target().put(key, new Entry(value, expires));                              // writes go to the top overlay, or the base with no transaction
  }

  synchronized Optional<String> get(String key) {
    Entry e = lookup(key);
    if (e == null || e == TOMBSTONE) return Optional.empty();
    if (e.expired(clock.millis())) { target().put(key, TOMBSTONE); return Optional.empty(); }   // lazy expiry; recorded in the current layer
    return Optional.of(e.value());
  }

  synchronized void delete(String key) {
    if (txns.isEmpty()) base.remove(key); else txns.peek().put(key, TOMBSTONE);   // inside a transaction a delete is a recorded fact
  }

  synchronized void begin() { txns.push(new HashMap<>()); }

  synchronized void rollback() {
    if (txns.isEmpty()) throw new IllegalStateException("No transaction");
    txns.pop();                                                                // dropping the overlay restores the earlier state exactly
  }

  synchronized void commit() {
    if (txns.isEmpty()) throw new IllegalStateException("No transaction");
    Map<String, Entry> top = txns.pop();
    Map<String, Entry> below = txns.isEmpty() ? null : txns.peek();
    top.forEach((k, v) -> {
      if (below != null) below.put(k, v);                                      // nested: merge into the parent transaction
      else if (v == TOMBSTONE) base.remove(k); else base.put(k, v);            // outermost: apply to the committed data
    });
  }

  private Map<String, Entry> target() { return txns.isEmpty() ? base : txns.peek(); }

  private Entry lookup(String key) {                                           // search overlays from innermost to base
    for (Map<String, Entry> layer : txns) { Entry e = layer.get(key); if (e != null) return e; }   // ArrayDeque iterates top first when used with push
    return base.get(key);
  }
}`,
        },
        {
          lang: 'java',
          file: 'Demo.java',
          code: `import java.time.*;
import java.util.*;

/** Try it: javac FileSystem.java KeyValueStore.java Demo.java && java Demo */
public class Demo {
  static class ManualClock extends Clock {
    long now = 0;
    public ZoneId getZone() { return ZoneOffset.UTC; }
    public Clock withZone(ZoneId zone) { return this; }
    public Instant instant() { return Instant.ofEpochMilli(now); }
    public long millis() { return now; }
  }

  public static void main(String[] args) {
    // 1. The file system
    FileSystem fs = new FileSystem();
    fs.mkdir("/projects/notes");                  // creates the missing parent too
    fs.cd("/projects");
    fs.write("notes/todo.txt", "learn java");
    System.out.println("pwd   " + fs.pwd());
    System.out.println("ls    " + fs.ls(null));
    fs.cd("notes");
    System.out.println("cat   " + fs.cat("todo.txt"));
    try {
      fs.rm("/projects");                         // we are standing inside it
    } catch (RuntimeException e) {
      System.out.println("error " + e.getMessage());
    }
    fs.cd("../..");
    fs.rm("/projects");
    System.out.println("ls /  " + fs.ls("/"));

    // 2. The key-value store with transactions and expiry
    ManualClock clock = new ManualClock();
    KeyValueStore kv = new KeyValueStore(clock);
    kv.set("balance", "100", null);
    kv.begin();
    kv.set("balance", "40", null);
    System.out.println("in a transaction     balance = " + kv.get("balance").orElse("-"));
    kv.rollback();
    System.out.println("after the rollback   balance = " + kv.get("balance").orElse("-"));
    kv.set("token", "abc", 10L);                  // expires after 10 seconds
    clock.now += 11_000;
    System.out.println("11 seconds later     token   = " + kv.get("token").orElse("-"));
    kv.begin();
    kv.delete("balance");
    kv.commit();
    System.out.println("after a committed delete     = " + kv.get("balance").orElse("-"));
  }
}`,
        },
      ],
    },
    {
      heading: 'Extensions and what to say',
      paragraphs: [
        '**File system follow-ups.** `mv` and `cp` (move re-parents a node and checks that you are not moving a directory into its own subtree; copy needs a deep clone), **wildcards** in `ls` (`ls *.txt`), a **`find`** that walks the tree, **permissions** and owners (a field and a check in `resolve`), **file size and a disk quota** (sizes aggregated up the tree, or computed on demand), **symbolic links** (a node that points to another path, with loop protection like the snake and ladder jumps), and **thread safety**: a lock per directory or a read-write lock for the whole tree, with the discussion that path resolution touches many nodes, so a single `ReentrantReadWriteLock` (readers share, writers exclude) is the simple correct answer, and finer locking needs hand-over-hand lock ordering.',
        '**Key-value follow-ups.** Compare-and-set and increment as atomic operations (they fall out of `synchronized`), **TTL refresh** on read, a **sweeper** that removes expired keys periodically with a `ScheduledExecutorService`, **LRU limits** (combine with the cache lesson), **persistence** with a write-ahead log (append each mutation to a file, replay on start, periodically snapshot), and **range or prefix scans**, which suggest a `TreeMap` instead of a `HashMap`. If asked how this scales beyond one machine, the answer is partitioning by key hash with replication, as in the partitioning and Dynamo-style designs.',
        'Test the file system with a script of commands and exact expected output, including `..` past the root, `mkdir` through a file, `cat` on a directory and `rm` of the current directory. Test the store with a fake clock (a key with TTL 5 disappears at t = 5), nested transactions (set inside two levels, rollback the inner, commit the outer), a delete inside a transaction that is then rolled back (the key must reappear), and a commit that merges tombstones into the base.',
      ],
    },
  ],
  takeaways: [
    'A file system is a tree: use a Node base class with Directory and File subclasses (Composite), children in a TreeMap, and a parent link.',
    'Write path resolution once, handling absolute and relative paths, `.`, `..` and repeated slashes, and use it in every command.',
    'Commands that create need the parent directory and the final name; validate that components are directories before descending.',
    'Reject dangerous operations explicitly: removing the root, removing the current directory or an ancestor, and creating through a file.',
    'A key-value store with TTL can use lazy expiry with an injected clock, with no background thread.',
    'Model nested transactions as a stack of overlay maps with tombstones for deletes; rollback pops, and commit merges into the layer below.',
  ],
  recall: [
    {
      prompt: 'Which pattern models the file system tree, and what are its parts?',
      answer: 'Composite: an abstract Node with a name and parent, a Directory that holds children, and a File with content. Most commands work on Node and check the type only where needed.',
    },
    {
      prompt: 'Why write one resolve function for paths?',
      answer: 'So absolute and relative paths, `.`, `..` and repeated slashes behave identically in every command, and a fix or an error message is made in one place.',
    },
    {
      prompt: 'How do you implement `..` at the root?',
      answer: 'The root has no parent, so `..` stays at the root. This avoids a null pointer and matches the behaviour of a real shell.',
    },
    {
      prompt: 'How does lazy TTL expiry work?',
      answer: 'Each value stores its expiry time. A read that finds it expired treats it as absent and removes it, so no background thread is required and a fake clock makes it testable.',
    },
    {
      prompt: 'How do nested transactions work with overlays?',
      answer: 'BEGIN pushes a map of changes (deletes are tombstones). Reads search from the top layer down to the base. ROLLBACK pops the layer. COMMIT merges it into the layer below, or into the base for the outermost.',
    },
  ],
  exercises: [
    {
      title: 'Add mv, a recursive size and a read-write lock',
      prompt:
        'Extend the file system: (1) `mv src dst`, refusing to move a directory into its own subtree and to overwrite a non-empty directory; (2) `du path`, the total size in characters of all files under a path; (3) make the file system thread-safe with a `ReentrantReadWriteLock`, deciding which commands take the read lock and which take the write lock, and explain why finer locking is harder.',
      hints: [
        'To detect "into its own subtree", walk up from the destination parent and compare with the node being moved.',
        'du is a recursive sum over children; a file counts its content length.',
        'ls, cat, pwd, du and cd (which only reads) are readers; mkdir, touch, write, rm and mv are writers.',
        'Finer locking means locking several nodes along a path in a consistent order, which is easy to get wrong.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `import java.util.concurrent.locks.*;

// (3) One read-write lock for the whole tree: many readers, or one writer.
private final ReentrantReadWriteLock rw = new ReentrantReadWriteLock();
// readers: ls, cat, pwd, du, cd. writers: mkdir, touch, write, rm, mv.
// Example: public String cat(String path) { rw.readLock().lock(); try { /* body */ } finally { rw.readLock().unlock(); } }

// (1) mv: re-parent the node, with the two safety checks
void mv(String srcPath, String dstPath) {
  rw.writeLock().lock();
  try {
    Node src = resolve(srcPath);
    if (src.parent == null) throw new IllegalArgumentException("Cannot move the root");
    ParentAndName dst = resolveParent(dstPath);
    for (Node n = dst.parent(); n != null; n = n.parent)
      if (n == src) throw new IllegalArgumentException("Cannot move a directory into itself");     // walk up from the destination
    Optional<Node> existing = dst.parent().child(dst.name());
    if (existing.isPresent() && existing.get().isDirectory() && !((Directory) existing.get()).listing().isEmpty())
      throw new IllegalArgumentException("Destination is a non-empty directory");
    src.parent.remove(src.name);
    Node moved = src.isDirectory() ? renamed((Directory) src, dst) : renamed((File) src, dst);
    dst.parent().add(moved);
  } finally { rw.writeLock().unlock(); }
}
// renamed(...) creates a node with the new name and parent and re-attaches the children (or content) of the old node.

// (2) du: recursive size
long du(String path) { rw.readLock().lock(); try { return size(resolve(path)); } finally { rw.readLock().unlock(); } }
private long size(Node n) {
  if (!n.isDirectory()) return ((File) n).read().length();
  long total = 0;
  for (String entry : ((Directory) n).listing()) {
    String name = entry.endsWith("/") ? entry.substring(0, entry.length() - 1) : entry;
    total += size(((Directory) n).child(name).get());
  }
  return total;
}
// Finer-grained locking (a lock per directory, locked hand over hand along the path) allows more parallelism but needs a
// consistent lock order for operations like mv that touch two paths, or two concurrent moves can deadlock.`,
        },
      ],
      explanation:
        'Moving a directory into its own subtree would detach it from the tree, so the check walks up from the destination. A single read-write lock is simple and correct: readers share it and writers are exclusive. Per-directory locks allow more parallelism but require consistent ordering for multi-path operations.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A working in-memory file system with one path resolver, and a key-value store with TTL and nested transactions, each checked by a scripted session with exact expected output and a fake clock.',
    minutes: 100,
    steps: [
      'Attempt the file system in 60 minutes without looking at the solution. Write the command script and the exact expected output first, including `..` past the root and `mkdir` through a file.',
      'Compare with the solution. Make sure every command goes through one `resolve`, and add the guard against removing the current directory or the root.',
      'Add `mv`, `du` and the read-write lock from the exercise, and a concurrent test with writers and readers that checks that `ls` never fails mid-change.',
      'Implement the key-value store with a fake clock and test TTL boundaries (t = ttl - 1 is present, t = ttl is gone).',
      'Test nested transactions: a delete in an inner transaction that is rolled back must restore the key; an inner commit followed by an outer rollback must discard both.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      '`cd ..` works but `cat ../notes.txt` fails with "no such file". What is the likely defect?',
      [
        'Each command has its own path logic, and cat does not handle dot-dot segments',
        'The children map should be a HashMap instead of a TreeMap for lookups',
        'The notes file should have been created with mkdir instead of touch',
        'The root directory should hold a reference to every file in the tree',
      ],
      0,
      'Duplicated path logic drifts. A single resolve function used by every command gives identical behaviour for `.`, `..`, absolute and relative paths.',
      `void cd(String p)  { /* handles ".." */ }\nString cat(String p) { return files.get(currentDir + "/" + p).read(); }   // no ".." handling`,
    ),
    q(
      undefined,
      'What should `cd ..` do when the current directory is the root?',
      [
        'Stay at the root, because the root has no parent',
        'Throw a NullPointerException and print a stack trace',
        'Move to a special directory named "parent of root"',
        'Create a new directory above the root and enter it',
      ],
      0,
      'Real shells keep you at the root. Modelling the root\'s parent as itself (or checking for null) avoids a crash and matches the expected output.',
    ),
    q(
      'Predict the output',
      'A key is set with TTL 5 seconds at t = 0 using a fake clock. What does `GET` return at t = 5 seconds?',
      [
        'Nothing: the entry expires when now is at or past the expiry',
        'The value, because expiry only applies strictly after five seconds',
        'The value, and the TTL is extended by another five seconds',
        'An exception reporting that the key has expired and cannot be read',
      ],
      0,
      'The expiry time is set + 5000 ms, and the check is `now >= expiresAt`, so at exactly 5 seconds the key is already gone. State the boundary rule explicitly.',
      `store.set("k", "v", 5L);       // clock at 0 ms\nclock.advance(5000);\nstore.get("k");                 // ?`,
    ),
    q(
      'Which is better',
      'How should ROLLBACK be implemented for nested transactions in the key-value store?',
      [
        'Pop the top overlay of changes, which restores the earlier state exactly',
        'Replay every operation backwards using an undo log kept per write',
        'Copy the whole store at BEGIN and copy it back at ROLLBACK',
        'Delete every key that was written since the program started',
      ],
      0,
      'With a stack of overlays, rollback is dropping the top layer. It is O(1), and it never needs undo logic that could be wrong.',
    ),
    q(
      undefined,
      'A key is deleted inside a transaction, and the transaction is rolled back. What must happen to the key?',
      [
        'It reappears with its original value, as the overlay is discarded',
        'It stays deleted, because deletes cannot be undone once recorded',
        'It reappears with the value null, since the overlay is discarded',
        'It reappears only if it had a TTL that has not yet expired',
      ],
      0,
      'A delete in a transaction is recorded as a tombstone in the overlay. Discarding the overlay discards the tombstone, so the committed value shows through again.',
    ),
    q(
      undefined,
      'Which check prevents `mv /a /a/b/c` from corrupting the tree?',
      [
        'Walk up from the destination parent and refuse if the moved node is an ancestor',
        'Check that the destination name has fewer characters than the source name',
        'Check that both paths start with a slash so that they are absolute',
        'Check that the source directory is empty before it is moved anywhere',
      ],
      0,
      'Moving a directory into its own subtree would detach it from the root. Walking up from the destination and comparing with the moved node detects it.',
    ),
  ],
};
