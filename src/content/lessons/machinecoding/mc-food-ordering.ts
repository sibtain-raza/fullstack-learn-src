import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mcFoodOrdering: LessonSource = {
  id: 'mc-food-ordering',
  title: 'Machine coding: food ordering with restaurant selection and capacity',
  level: 'Intermediate',
  summary:
    'A Flipkart-style food ordering problem: restaurants with menus, ratings and a limited number of concurrent orders, and a customer order that must be routed to one restaurant by a selection strategy (lowest price or highest rating). Covers atomic capacity reservation, order completion, and the extensions.',
  objectives: [
    'Model restaurants, menu items, orders and capacity, and validate an order against a restaurant\'s menu',
    'Select a restaurant through a strategy interface (lowest price, highest rating) and add a rule without edits',
    'Reserve capacity atomically so a restaurant never accepts more orders than it can process',
    'Complete orders to free capacity, and handle the failure cases cleanly',
  ],
  designFirst:
    'Set a 60-minute timer and attempt it first. Commands: `ADD_RESTAURANT id rating maxOrders`, `ADD_ITEM restaurantId itemName price`, `ORDER orderId strategy item1:qty item2:qty ...` where strategy is `LOWEST_PRICE` or `HIGHEST_RATING`, `COMPLETE orderId`, `STATUS`. An order is served by exactly one restaurant that has **all** the items and spare capacity. Print `Order <id> assigned to <restaurant>` or `Order <id> cannot be fulfilled`.',
  sections: [
    {
      heading: 'The problem and where it varies',
      paragraphs: [
        'This problem, reported in Flipkart machine-coding rounds, is a small routing system. Restaurants each sell some items at their own price, have a rating, and can only handle a limited number of orders at a time (a kitchen is not infinitely parallel). A customer places an order for several items, and the system chooses **one** restaurant that can serve the whole order. The statement gives two selection rules, lowest total price and highest rating, and the natural extension is a third (the nearest restaurant, or the fastest one). That list of variants is the **strategy seam**: `RestaurantSelectionStrategy` takes the candidates and picks the best according to its rule.',
        'The flow has three stages that are worth separating in code. **Filter**: from all restaurants, keep those that stock every requested item and have spare capacity, since a restaurant that cannot fulfil the order is not a candidate whatever its price. **Select**: the strategy ranks the remaining candidates. **Reserve**: claim one unit of the winner\'s capacity, and if that fails because another order took the last slot a moment ago, try the next candidate. The third stage is where concurrency enters, and it is the same claim-then-fallback pattern as the ride-booking problem, now with a counter instead of a boolean.',
        'Two details are easy to miss. **Price comparison** requires the total for the *whole order* at each restaurant (sum of price times quantity), not the price of one item, because the cheapest restaurant for one item may not be the cheapest for the basket. And **capacity** is released only when an order **completes** (or is cancelled), so `COMPLETE` must find the restaurant that holds the order and free exactly one unit, once: a second `COMPLETE` for the same order must not free a second unit.',
      ],
    },
    {
      heading: 'The solution',
      paragraphs: [
        '`Restaurant` holds its menu (`Map<String, Long>` of item to price in paise), its rating, and an atomic counter of active orders with the maximum. `tryReserve` increments the counter only while it is below the maximum, using a compare-and-set loop (or `AtomicInteger.updateAndGet`), and `release` decrements it. `canServe` checks that all items are on the menu, and `priceFor` computes the basket total. `OrderService` keeps orders in a map, runs filter, select and reserve, and records which restaurant holds each order. The ordering of the candidates for ties is by restaurant id so that the output is deterministic.',
      ],
      code: [
        {
          lang: 'java',
          file: 'FoodOrdering.java',
          code: `import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

record OrderLine(String item, int quantity) {}

class Restaurant {
  final String id; final double rating; private final int maxOrders;
  private final Map<String, Long> menu = new ConcurrentHashMap<>();      // item -> price in paise
  private final AtomicInteger active = new AtomicInteger();               // orders in progress

  Restaurant(String id, double rating, int maxOrders) { this.id = id; this.rating = rating; this.maxOrders = maxOrders; }

  void addItem(String name, long price) { menu.put(name, price); }
  boolean canServe(List<OrderLine> lines) { return lines.stream().allMatch(l -> menu.containsKey(l.item())); }
  boolean hasCapacity() { return active.get() < maxOrders; }
  long priceFor(List<OrderLine> lines) { return lines.stream().mapToLong(l -> menu.get(l.item()) * l.quantity()).sum(); }

  /** Claim one unit of capacity. Succeeds for at most maxOrders concurrent holders, whatever the interleaving. */
  boolean tryReserve() {
    while (true) {
      int current = active.get();
      if (current >= maxOrders) return false;
      if (active.compareAndSet(current, current + 1)) return true;        // lost the race? loop and re-read
    }
  }
  void release() { active.decrementAndGet(); }
  int active() { return active.get(); }
}

interface RestaurantSelectionStrategy {
  /** Candidates in order of preference. Ties are broken by id so output is deterministic. */
  List<Restaurant> rank(List<Restaurant> candidates, List<OrderLine> lines);
}

class LowestPriceStrategy implements RestaurantSelectionStrategy {
  public List<Restaurant> rank(List<Restaurant> c, List<OrderLine> lines) {
    return c.stream().sorted(Comparator.<Restaurant>comparingLong(r -> r.priceFor(lines)).thenComparing(r -> r.id)).toList();
  }
}
class HighestRatingStrategy implements RestaurantSelectionStrategy {
  public List<Restaurant> rank(List<Restaurant> c, List<OrderLine> lines) {
    return c.stream().sorted(Comparator.<Restaurant>comparingDouble(r -> -r.rating).thenComparing(r -> r.id)).toList();
  }
}

class OrderService {
  private final Map<String, Restaurant> restaurants = new ConcurrentHashMap<>();
  private final Map<String, Restaurant> orderToRestaurant = new ConcurrentHashMap<>();   // only active orders
  private final Map<String, RestaurantSelectionStrategy> strategies =
      Map.of("LOWEST_PRICE", new LowestPriceStrategy(), "HIGHEST_RATING", new HighestRatingStrategy());

  void addRestaurant(String id, double rating, int maxOrders) { restaurants.put(id, new Restaurant(id, rating, maxOrders)); }
  void addItem(String restaurantId, String item, long price) { get(restaurantId).addItem(item, price); }

  Optional<Restaurant> order(String orderId, String strategyName, List<OrderLine> lines) {
    if (lines.isEmpty()) throw new IllegalArgumentException("An order needs at least one item");
    RestaurantSelectionStrategy strategy = Optional.ofNullable(strategies.get(strategyName))
        .orElseThrow(() -> new IllegalArgumentException("Unknown strategy " + strategyName));
    if (orderToRestaurant.containsKey(orderId)) throw new IllegalArgumentException("Order " + orderId + " already exists");

    List<Restaurant> candidates = restaurants.values().stream()                     // 1. filter
        .filter(r -> r.canServe(lines) && r.hasCapacity()).toList();
    for (Restaurant r : strategy.rank(candidates, lines)) {                          // 2. select, in preference order
      if (r.tryReserve()) {                                                          // 3. reserve atomically; fall through if it just filled up
        orderToRestaurant.put(orderId, r);
        return Optional.of(r);
      }
    }
    return Optional.empty();
  }

  void complete(String orderId) {
    Restaurant r = orderToRestaurant.remove(orderId);                                // remove is atomic: a second COMPLETE finds nothing
    if (r == null) throw new NoSuchElementException("No active order " + orderId);
    r.release();
  }

  private Restaurant get(String id) { Restaurant r = restaurants.get(id); if (r == null) throw new IllegalArgumentException("Unknown restaurant " + id); return r; }
}`,
        },
        {
          lang: 'java',
          file: 'Demo.java',
          code: `import java.util.*;

/** Try it: javac FoodOrdering.java Demo.java && java Demo */
public class Demo {
  static String where(Optional<Restaurant> r) { return r.map(x -> x.id).orElse("nobody is free"); }

  public static void main(String[] args) {
    OrderService service = new OrderService();
    service.addRestaurant("spice-garden", 4.5, 1);          // rated 4.5, one order at a time
    service.addRestaurant("quick-bites", 4.1, 2);           // rated 4.1, two orders at a time
    service.addItem("spice-garden", "biryani", 25_000);     // prices are in paise
    service.addItem("quick-bites", "biryani", 18_000);
    List<OrderLine> lines = List.of(new OrderLine("biryani", 2));

    System.out.println("o1 cheapest    -> " + where(service.order("o1", "LOWEST_PRICE", lines)));
    System.out.println("o2 best rated  -> " + where(service.order("o2", "HIGHEST_RATING", lines)));
    System.out.println("o3 best rated  -> " + where(service.order("o3", "HIGHEST_RATING", lines)));   // spice-garden is full now
    System.out.println("o4 best rated  -> " + where(service.order("o4", "HIGHEST_RATING", lines)));   // both are full
    service.complete("o1");                                                                         // frees a slot at quick-bites
    System.out.println("o5 cheapest    -> " + where(service.order("o5", "LOWEST_PRICE", lines)));
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Three orders against two restaurants, one with capacity 1',
        steps: [
          'Setup: R1 (rating 4.5, max 2 orders) sells pizza at 300 and pasta at 200. R2 (rating 4.8, max 1 order) sells pizza at 320 and pasta at 150. Both can serve an order for one pizza and one pasta: R1 totals 500, R2 totals 470.',
          '`ORDER o1 LOWEST_PRICE pizza:1 pasta:1`. Filter keeps both (both stock both items, both have capacity). `LowestPriceStrategy` ranks R2 (470) before R1 (500). `R2.tryReserve()` moves active from 0 to 1 and succeeds. Output: `Order o1 assigned to R2`.',
          '`ORDER o2 HIGHEST_RATING pizza:1 pasta:1`. R2 now has `active = 1 = max`, so the filter drops it, leaving R1 as the only candidate even though R2 has the better rating. R1 reserves (0 to 1). Output: `Order o2 assigned to R1`.',
          '`ORDER o3 LOWEST_PRICE pizza:1`. The filter keeps R1 (capacity 1 of 2 used). `tryReserve` succeeds. In a concurrent scenario, if o3 and a fourth order raced for R1\'s last slot, the compare-and-set loop lets exactly one win, and the loser falls through to the next candidate or gets `cannot be fulfilled`.',
          '`COMPLETE o1` removes o1 from the map (atomic) and releases one unit from R2, so R2 has capacity again. A second `COMPLETE o1` finds no entry and prints `Error: No active order o1`, so the capacity is not freed twice.',
          '`ORDER o4 LOWEST_PRICE burger:1`. No restaurant stocks burgers, so the filter yields no candidates and the output is `Order o4 cannot be fulfilled`. The interviewer then adds "nearest restaurant": a new strategy class with the customer\'s location, and one more entry in the strategy map.',
        ],
      },
    },
    {
      heading: 'Extensions and the failure checklist',
      paragraphs: [
        '**Likely follow-ups.** A **nearest-restaurant** strategy needs the customer\'s location in the order and restaurants\' locations (distance as in the ride problem). **Partial fulfilment**: if no single restaurant has all items, split across restaurants, which changes the model from "pick one" to a covering problem (greedy by most items covered). **Preparation time and capacity over time**: capacity as "orders per 30 minutes" needs a time window, as in the slot booking lesson. **Cancelling an order** is `complete` without the fee, and **menu changes** (an item sells out) require the menu operations to be thread-safe, which is why the menu is a `ConcurrentHashMap`. **Ratings** from completed orders update a running average (store sum and count, and compute the average, so you do not lose precision by averaging averages).',
        '**Concurrency review.** The shared state is the active-order counter and the order map. The counter is protected by compare-and-set, which is the lock-free equivalent of check-then-act. The order map uses `put` after a successful reservation and `remove` on completion, both atomic. One subtle race remains and is worth naming: between `hasCapacity()` in the filter and `tryReserve()`, the state can change, which is acceptable because **the reservation is the authority** and the filter is only an optimisation. This is the same "search is advice, booking is the truth" principle as in the slot booking lesson.',
        'Before you finish, test: an order with an unknown item, an order with quantity zero or negative (reject), a duplicate order id, completing an unknown order, and a restaurant at capacity (skipped in favour of the next candidate). Add a concurrent test where 100 threads place an order each against restaurants with total capacity 10, and assert that exactly 10 orders succeed and that no restaurant exceeds its maximum.',
      ],
    },
  ],
  takeaways: [
    'Structure an order as filter (can serve and has capacity), select (strategy), reserve (atomic), falling through to the next candidate on failure.',
    'Compare restaurants by the total for the whole basket, not by one item price.',
    'Reserve capacity with a compare-and-set loop so at most maxOrders holders exist whatever the interleaving.',
    'The filter is advice and the reservation is authority; a candidate that fills up between the two is simply skipped.',
    'Complete an order by atomically removing it from the map and releasing exactly one unit, so repeats cannot free twice.',
    'New selection rules (nearest, fastest) are new strategy classes registered by name.',
  ],
  recall: [
    {
      prompt: 'What are the three stages of placing an order?',
      answer: 'Filter the restaurants that stock all items and have capacity, rank them with the selection strategy, then atomically reserve capacity on the best one, falling through to the next if it just filled up.',
    },
    {
      prompt: 'How do you reserve capacity safely without a lock?',
      answer: 'A compare-and-set loop on an AtomicInteger: read the count, return false if it is at the maximum, otherwise try to set count + 1 and retry if another thread changed it.',
    },
    {
      prompt: 'Why must COMPLETE remove the order from the map atomically?',
      answer: 'So a repeated COMPLETE finds nothing and cannot release a second unit of capacity. The remove returns the restaurant once.',
    },
    {
      prompt: 'Why compare whole-basket totals?',
      answer: 'The cheapest restaurant for a single item is not necessarily cheapest for the whole order, so each candidate is priced for all items and quantities.',
    },
    {
      prompt: 'Which extension changes the model from "pick one restaurant"?',
      answer: 'Partial fulfilment across restaurants: it becomes a covering problem, handled greedily by choosing the restaurant that covers the most remaining items.',
    },
  ],
  exercises: [
    {
      title: 'Add a nearest strategy and order cancellation with a fee',
      prompt:
        'Extend the program: (1) `NEAREST` strategy: orders and restaurants have (x, y) locations, and the nearest candidate wins (ties by id); (2) `CANCEL orderId` frees capacity and records a cancellation, rejecting a cancel after `COMPLETE`; (3) a rating update on completion (`COMPLETE orderId rating`) that keeps a correct running average; (4) state what you changed in existing classes.',
      hints: [
        'The strategy interface needs the customer location; you can pass it through a small Order object instead of the list of lines.',
        'Cancel and complete both end an active order, so they can share the removal logic.',
        'Keep the sum of ratings and the count, and compute sum / count when asked.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'Extensions.java',
          code: `// Strategies now receive a request object with the lines and the customer's location
record OrderRequest(String id, List<OrderLine> lines, Point customer) {}

class NearestStrategy implements RestaurantSelectionStrategy {
  public List<Restaurant> rank(List<Restaurant> c, OrderRequest req) {
    return c.stream().sorted(Comparator.<Restaurant>comparingDouble(r -> r.location().distanceTo(req.customer())).thenComparing(r -> r.id)).toList();
  }
}
// LowestPriceStrategy and HighestRatingStrategy change only their method signature (they use req.lines()).

// In Restaurant: a running average that is exact (store sum and count, never an average of averages)
private double ratingSum; private int ratingCount;
synchronized void addRating(double stars) { ratingSum += stars; ratingCount++; }
synchronized double rating() { return ratingCount == 0 ? initialRating : ratingSum / ratingCount; }

// In OrderService: cancel and complete share the atomic removal
private Restaurant endOrder(String orderId) {
  Restaurant r = orderToRestaurant.remove(orderId);                       // second call finds nothing
  if (r == null) throw new NoSuchElementException("No active order " + orderId + " (unknown, completed or cancelled)");
  r.release();
  return r;
}
void cancel(String orderId) { endOrder(orderId); }
void complete(String orderId, double rating) { endOrder(orderId).addRating(rating); }
// Changed: the strategy method signature, Restaurant (location, rating), and one shared method in the service.`,
        },
      ],
      explanation:
        'The new strategy needs the customer location, so the strategy input becomes a request object and the two existing strategies change only their signature. Cancel and complete share one atomic removal so capacity is freed exactly once, and ratings keep a sum and a count so that the average is exact.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A food-ordering program with three selection strategies, atomic capacity reservation, and a concurrent test where 100 threads place orders against a total capacity of 10 and exactly 10 succeed.',
    minutes: 80,
    steps: [
      'Attempt the problem in 60 minutes. Write a sample input with a tie in price, a restaurant at capacity, an order with an unknown item and a repeated `COMPLETE`.',
      'Compare with the solution and refactor to the filter, select and reserve stages if your code mixed them.',
      'Write the concurrent test and assert exactly 10 successes with no restaurant above its maximum. Then replace the compare-and-set loop with a plain read-then-write and watch the test fail.',
      'Add the nearest strategy, cancellation and running-average ratings from the exercise.',
      'Add partial fulfilment (greedy cover across restaurants) behind a flag and test a basket that no single restaurant can serve.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A restaurant with capacity 10 sometimes ends up with 12 active orders. What is the defect?',
      [
        'The capacity check and the increment are not one atomic step',
        'The menu is a ConcurrentHashMap instead of a regular HashMap for items',
        'The strategy is chosen by a name from a map instead of a switch statement',
        'The active counter is an int field instead of a long value in the class',
      ],
      0,
      'Several threads read the same count below the maximum and all increment. A compare-and-set loop (or a lock) makes check and increment one atomic step.',
      `boolean tryReserve() {\n  if (active < maxOrders) {\n    active++;\n    return true;\n  }\n  return false;\n}   // called from many threads`,
    ),
    q(
      undefined,
      'Restaurant A has the lowest price for pizza, but restaurant B is cheaper for the whole basket. Which should LOWEST_PRICE choose?',
      [
        'B, because the strategy compares the total for the whole order',
        'A, because pizza is the first item in the customer\'s order',
        'A, because the lowest single item price decides the total cost',
        'Neither, because the basket must always be split across restaurants',
      ],
      0,
      'The customer pays for the whole basket, so each candidate is priced for all items and quantities, and the lowest total wins.',
    ),
    q(
      'Predict the output',
      'The order "o1" is completed twice. With the lesson\'s design, what happens on the second COMPLETE?',
      [
        'An error: the order is no longer active, and capacity is not released again',
        'The restaurant releases a second unit of capacity for the order',
        'The command is ignored silently and the active count is unchanged',
        'The order is placed again with the next best restaurant in the list',
      ],
      0,
      'The first complete removes the order from the map atomically. The second finds nothing and reports an error, so capacity cannot be freed twice.',
      `service.complete("o1");   // frees one unit\nservice.complete("o1");   // ?`,
    ),
    q(
      'Which is better',
      'A new "nearest restaurant" rule is requested. What is the best change?',
      [
        'A new RestaurantSelectionStrategy class registered under a new name',
        'An if statement inside the order method for the new rule name',
        'A copy of the order method for each of the available rules',
        'A field in Restaurant that the order method sorts by at runtime',
      ],
      0,
      'Selection rules are the variant, so each is a strategy class. The order method and the other strategies are untouched.',
    ),
    q(
      undefined,
      'The filter says a restaurant has capacity, but tryReserve fails a moment later. What should the service do?',
      [
        'Fall through to the next ranked candidate',
        'Fail the whole order with an error since the filter result was wrong',
        'Retry the same restaurant in a loop until its capacity is freed again',
        'Ignore the failure and assign the order to the restaurant anyway',
      ],
      0,
      'The filter is only an optimisation. Capacity can be taken between the check and the claim, so the claim decides, and the service tries the next candidate.',
    ),
    q(
      undefined,
      'How should a restaurant\'s average rating be updated when an order completes?',
      [
        'Keep the sum and the count of ratings and divide when asked',
        'Average the old average with the new rating each time it arrives',
        'Replace the rating with the latest value given by the customer',
        'Store only the highest rating that the restaurant has ever received',
      ],
      0,
      'Averaging averages weights recent ratings too heavily and loses precision. A running sum and count give the exact mean.',
    ),
  ],
};
