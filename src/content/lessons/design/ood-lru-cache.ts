import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const oodLruCache: LessonSource = {
  id: 'ood-lru-cache',
  title: 'Object-oriented design: an LRU cache and a parking lot',
  level: 'Intermediate',
  summary:
    'The data structure behind an O(1) LRU cache (a hash map plus a doubly linked list) and an object-oriented design method applied to a parking lot: nouns to classes, verbs to methods, rules to polymorphism.',
  objectives: [
    'Explain why an LRU cache needs a hash map and a doubly linked list together',
    'Implement get and put in O(1), including eviction and updates',
    'Turn a vague requirement into classes, responsibilities and relationships',
    'Use polymorphism and a small number of rules to keep a design extensible',
  ],
  sections: [
    {
      heading: 'An LRU cache in O(1)',
      paragraphs: [
        'An LRU (least recently used) cache holds at most `capacity` entries. A `get` returns the value and marks the entry as the **most recently used**. A `put` stores a value; if the cache is full, it first evicts the **least recently used** entry. Both operations must be **O(1)**, otherwise the cache costs more than it saves. The design question is which data structure gives you that.',
        'A hash map alone gives O(1) lookup but knows nothing about order, so finding the least recently used entry means scanning everything. A list alone keeps order but lookup is O(n). The answer is to **combine them**: a `HashMap<K, Node>` for finding a node by key in O(1), and a **doubly linked list** of nodes ordered from most to least recently used. Each node holds a key and a value and links to its neighbours. The head is the newest, the tail is the oldest. Moving a node to the front, or removing the tail, takes O(1) because you already hold the node and its neighbours: **a doubly linked list is what makes removal from the middle O(1)**, since a singly linked list would have to walk to find the previous node.',
        'Two details trip people up. **Sentinel nodes**: use a dummy head and a dummy tail that are always present, so you never need `if (node.prev == null)` branches when inserting or removing. And the node must store its **key**, not just its value, because when you evict the tail you must also remove that key from the map. Forgetting that leaves the map growing forever while the list stays small, a classic bug.',
      ],
      code: [
        {
          lang: 'java',
          file: 'LruCache.java',
          code: `class LruCache<K, V> {
    private class Node { K key; V value; Node prev, next; }

    private final Map<K, Node> map = new HashMap<>();
    private final Node head = new Node(), tail = new Node();   // sentinels
    private final int capacity;

    LruCache(int capacity) { this.capacity = capacity; head.next = tail; tail.prev = head; }

    V get(K key) {
        Node n = map.get(key);
        if (n == null) return null;
        unlink(n); addFirst(n);                    // now the most recently used
        return n.value;
    }

    void put(K key, V value) {
        Node n = map.get(key);
        if (n != null) { n.value = value; unlink(n); addFirst(n); return; }
        if (map.size() == capacity) {
            Node lru = tail.prev;
            unlink(lru);
            map.remove(lru.key);                   // the node must remember its key
        }
        n = new Node(); n.key = key; n.value = value;
        map.put(key, n); addFirst(n);
    }
    private void unlink(Node n) { n.prev.next = n.next; n.next.prev = n.prev; }
    private void addFirst(Node n) { n.next = head.next; n.prev = head; head.next.prev = n; head.next = n; }
}`,
        },
      ],
      callout: {
        tone: 'deep',
        title: 'The shortcut and why to know the long way',
        body: 'In production Java you would extend `LinkedHashMap` with access order and override `removeEldestEntry`. Building it by hand once teaches why it works, and it is what interviewers and code reviewers expect you to be able to explain. It is also thread-unsafe: wrap it or use a library such as Caffeine for concurrent use.',
      },
    },
    {
      heading: 'A method for object-oriented design',
      paragraphs: [
        'Object-oriented design questions ("design a parking lot", "design a library system", "design a chess game") are about turning an ambiguous description into **a small set of well-chosen classes**. The same four steps work every time. **Clarify the requirements**: what must it do, what are the rules, what is out of scope? **List the nouns** in the description: they are candidate classes (vehicle, spot, ticket, lot). **List the verbs**: they are candidate methods (park, leave, find a spot, compute a fee). **Assign each behaviour to the class that owns the data it needs**, and draw the relationships (a lot **has** floors, a floor **has** spots, a ticket **refers to** a spot).',
        'Then apply a few principles lightly. **Single responsibility**: a class has one reason to change (`Ticket` records a stay, `FeePolicy` prices it). **Open for extension**: where a rule varies, put it behind an interface so a new variant is a new class, not an edit scattered across `if` chains (`Vehicle` types that need different spot sizes, or fee rules by vehicle type). **Encapsulation**: hide state behind methods that enforce invariants (a spot cannot be taken twice). **Prefer composition to inheritance** and use inheritance for a real "is-a" relationship only. Resist over-engineering: three classes that work beat fifteen abstract ones.',
        'Think about **the happy path first**, then the edge cases that reveal missing design: the lot is full, a car tries to leave with an unknown ticket, two cars arrive at once (concurrency), a motorbike takes a car space, the price rules change next month. Each is a question about which class owns the rule.',
      ],
      walkthrough: {
        title: 'Designing a parking lot from the requirements',
        steps: [
          '**Requirements** (state them, ask about gaps): a lot has several spots in sizes SMALL, MEDIUM, LARGE. Vehicles are a MOTORBIKE (fits any spot), CAR (MEDIUM or LARGE), TRUCK (LARGE only). On entry the driver gets a ticket; on exit the ticket is paid by the hour. Out of scope: payment processing, multiple floors.',
          '**Nouns**: lot, spot, vehicle, ticket. **Verbs**: park, leave, find a spot, price a stay.',
          '**Behaviour to class**: `ParkingLot` owns the spots and the open tickets, so it has `park(vehicle)` and `leave(ticketId)`. `Spot` owns its size and whether it is taken. `Vehicle` knows its type and which sizes fit it (`canUse(spotSize)`), so adding a new vehicle type touches one place. `Ticket` records the spot, the vehicle and the entry time.',
          '**Finding a spot**: choose the **smallest free spot that fits** (so a motorbike does not waste a large space). The rule is one method in `ParkingLot`, easy to swap for another strategy later.',
          '**Pricing**: `hours = ceil(minutes / 60)`, minimum one hour, with a rate per hour by vehicle type. It lives in its own small class, because pricing changes more often than parking.',
          '**Edge cases**: full lot returns "no space" rather than a null pointer; an unknown or already-used ticket is rejected; a vehicle already inside cannot park twice. Each is a one-line check in the class that owns the data.',
        ],
      },
    },
  ],
  takeaways: [
    'An O(1) LRU cache is a HashMap from key to node plus a doubly linked list ordered by recency.',
    'Doubly linked, because removing a node from the middle in O(1) needs its previous neighbour.',
    'Use sentinel head and tail nodes, and store the key in the node so eviction can clean the map.',
    'OO design: clarify requirements, list nouns (classes) and verbs (methods), give each behaviour to the class that owns the data.',
    'Put varying rules behind interfaces; keep classes single-purpose; prefer composition.',
    'Walk the happy path, then edge cases (full, unknown, duplicate, concurrent) to find the missing design.',
  ],
  exercises: [
    {
      title: 'Trace the LRU cache',
      prompt:
        'A cache has capacity 3. Apply these operations and write the order of keys from most to least recently used after each step, and say which key is evicted when one is: put(a), put(b), put(c), get(a), put(d), get(c), put(e), put(b). Then run the lab and build it for real.',
      hints: [
        'get and put both move the key to the front.',
        'Eviction removes the key at the back.',
        'Putting an existing key updates it and moves it to the front.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `put(a)   -> [a]
put(b)   -> [b, a]
put(c)   -> [c, b, a]
get(a)   -> [a, c, b]
put(d)   -> full: evict b      -> [d, a, c]
get(c)   -> [c, d, a]
put(e)   -> full: evict a      -> [e, c, d]
put(b)   -> full: evict d      -> [b, e, c]`,
        },
      ],
      explanation:
        'Tracing by hand first makes the implementation bugs obvious: forgetting to move on get, or to remove the evicted key from the map.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Build an LRU cache from a HashMap and your own doubly linked list (no LinkedHashMap), and a parking lot that finds the smallest fitting spot, issues tickets and prices stays.',
    minutes: 50,
    steps: [
      'Run `./lab ood-lru-cache`. `LruCache` is the hash map plus doubly linked list; the tests check order, eviction and that evicted keys really leave the map.',
      'Do not use `LinkedHashMap`: the test reflects over the class and fails if you do. Implement `get`, `put`, `size` and `keysMostRecentFirst()`.',
      '`ParkingLot` takes a list of spot sizes. `park(vehicle, entryMillis)` gives the vehicle the smallest free spot that fits it (ties to the lowest spot number) and returns a `Ticket`, or throws `LotFullException`. A vehicle with the same plate already inside is rejected with `IllegalStateException`.',
      '`leave(ticketId, exitMillis)` frees the spot and returns the fee: hours rounded up with a minimum of one, times the vehicle type\'s hourly rate (motorbike 1, car 2, truck 5). An unknown or already-closed ticket throws `NoSuchElementException`.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Why does an O(1) LRU cache use a doubly linked list rather than a singly linked one?',
      [
        'It needs half the memory',
        'Middle removal needs the previous node',
        'It makes hashing faster',
        'Singly linked lists can never hold keys',
      ],
      1,
      'On every get the node must be moved to the front, and on eviction removed from the back. Unlinking a node in O(1) requires a pointer to its predecessor, which only a doubly linked list has.',
    ),
    q(
      'Predict the output',
      'Capacity 2. Operations: put(a), put(b), get(a), put(c). Which keys remain, most recently used first?',
      ['c, a', 'c, b', 'a, b', 'b, a'],
      0,
      'get(a) makes a the newest, so b is the least recently used. put(c) evicts b, leaving c (newest) then a.',
    ),
    q(
      'Spot the bug',
      'After running for days the cache\'s memory keeps growing even though the list never exceeds capacity. What is wrong?',
      [
        'Eviction removes the wrong node',
        'The evicted key stays in the map',
        'get forgets to move the node',
        'The capacity is stored as an int',
      ],
      1,
      'The eviction unlinks the tail node but never calls map.remove on its key, so the map keeps a reference to every evicted node. The node must store its key to allow this.',
      `Node lru = tail.prev;
unlink(lru);                  // removed from the list...
// map.remove(lru.key);       // ...but never from the map`,
    ),
    q(
      undefined,
      'In the parking lot design, who should know which spot sizes a vehicle can use?',
      [
        'The Ticket class',
        'The Vehicle class itself',
        'A shared static utility class',
        'The payment service',
      ],
      1,
      'The rule belongs with the data it depends on. A Vehicle knows its type and which sizes fit, so adding a new vehicle type changes one place instead of an if-chain in the lot.',
    ),
    q(
      undefined,
      'Which sign suggests a rule should move behind an interface?',
      [
        'It is used in exactly one place',
        'It varies and keeps growing if-chains',
        'It has a descriptive method name',
        'It is covered by a unit test',
      ],
      1,
      'Rules that vary (fee policies, spot selection strategies) and appear as growing conditionals are better as separate implementations, so a change is a new class instead of an edit in many places.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain how an O(1) LRU cache is built and why each part is needed.',
      answer:
        'A HashMap from key to node gives O(1) lookup; a doubly linked list ordered most to least recently used gives O(1) move-to-front and remove-tail, because a node can unlink itself using its prev and next pointers. Sentinel head and tail avoid null checks; nodes store their key so eviction can also remove the key from the map.',
    },
    {
      prompt: 'List the steps of the object-oriented design method.',
      answer:
        'Clarify requirements and scope; list nouns as candidate classes and verbs as candidate methods; assign each behaviour to the class owning the data; draw relationships (has-a, refers-to); put varying rules behind interfaces; check edge cases (full, unknown, duplicate, concurrent); keep it as small as possible.',
    },
    {
      prompt: 'How would the parking lot choose a spot and compute a fee?',
      answer:
        'Choose the smallest free spot the vehicle fits (Vehicle.canUse(size)), ties to the lowest number, throwing a full-lot error if none; the ticket records spot, vehicle and entry time. Fee = hours rounded up (minimum one) times the hourly rate for the vehicle type, in its own pricing class so rates can change independently.',
    },
  ],
};
