import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const frontendToBackend: LessonSource = {
  id: 'frontend-to-backend',
  title: 'What transfers from frontend',
  level: 'Beginner',
  summary:
    'You already speak HTTP, JSON, async and Git. This lesson maps that knowledge onto the server and names the four things that are new: shared state, concurrency, durability and trust.',
  objectives: [
    'Map frontend concepts onto their backend equivalents',
    'Explain why a field on a server object is shared by every user',
    'Name the four ideas that do not transfer: shared state, concurrency, durability, trust',
  ],
  sections: [
    {
      heading: 'The same request, from the other side',
      paragraphs: [
        'You have called APIs for years. Now you write the code that answers them. Your `fetch` call becomes a controller method, the JSON you typed by hand becomes a Java record, and the dev proxy in your bundler becomes a reverse proxy. The protocol in the middle does not change, and that is a real head start: you already know what a good API feels like from the consuming side.',
        'Most of your tooling has a direct twin. The table below is worth reading slowly, because for each row you can ask "what did the left side do for me?" and you will know what the right side is for before you have learned its syntax.',
        'Some instincts transfer too. You validate forms before submitting, so validating a request body at the edge of the server will feel natural. You design loading, empty and error states, so designing status codes and error bodies is the same habit applied one layer down. You read network tabs, so reading server logs for the same request is the other half of a picture you already hold.',
      ],
      code: [
        {
          lang: 'text',
          file: 'concept-map.txt',
          code: `You know                        On the server
fetch + JSON                    @RestController method + request/response records
npm + package.json              Maven + pom.xml (or Gradle)
TypeScript types                Java types, checked by the compiler and enforced at run time
Promise / async-await           Blocking calls on a thread, or CompletableFuture
zod / yup validation            Bean Validation (@NotBlank, @Size) on the request record
React context / providers       Dependency injection: Spring hands objects what they need
Component state                 A database row (durable) or a cache entry (fast)
Vite dev server                 Embedded Tomcat, started by Spring Boot
Static deploy                   A running process: health checks, migrations, rollbacks`,
        },
      ],
    },
    {
      heading: 'New idea 1: state is shared',
      paragraphs: [
        'In the browser, every user gets their own copy of your program. Open the app in two tabs and you have two JavaScript heaps, two stores, two of everything. A variable belongs to one person, and when they close the tab it is gone. You have never had to ask "whose variable is this?" because the answer was always "the one user looking at this tab".',
        'On the server there is **one** program, and every user talks to it. Spring creates one instance of each service class when the application starts and reuses that single object for every request. That object is called a **singleton**. A field on it is not "this user\'s data". It is everyone\'s data, all at once.',
        'This is the most common first bug for people coming from frontend, so look at it closely. The class below reads like a perfectly reasonable React-style store, and it is wrong.',
      ],
      code: [
        {
          lang: 'java',
          file: 'CartService.java',
          code: `@Service                                   // Spring makes exactly ONE of these
public class CartService {

    private final List<String> items = new ArrayList<>();   // shared by every user

    public void add(String item) {
        items.add(item);
    }

    public List<String> items() {
        return items;
    }
}`,
        },
      ],
      walkthrough: {
        title: 'Two users, one field',
        steps: [
          'The application starts. Spring creates one `CartService`, with one empty `items` list.',
          'Asha sends `POST /cart` with a keyboard. Her request runs `add("keyboard")` on that one object. The list is now `[keyboard]`.',
          'Ben sends `POST /cart` with a monitor. His request runs `add("monitor")` on **the same object**. The list is now `[keyboard, monitor]`.',
          'Asha opens her cart. `items()` returns `[keyboard, monitor]`. She sees Ben\'s monitor, and Ben sees her keyboard.',
          'The server restarts for a deploy. The object is recreated and the list is empty. Both carts are gone.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'A field on a service is global state',
        body: 'If a `@Service`, `@Component` or `@RestController` has a field that changes after startup, treat it as a bug until proven otherwise. Fields should hold collaborators (a repository, a client) and configuration, never data that belongs to one user or one request.',
      },
    },
    {
      heading: 'New ideas 2 and 3: concurrency and durability',
      paragraphs: [
        'The cart bug has two more layers, and each is its own new idea.',
        '**Concurrency.** JavaScript in the browser runs your code on one thread: one callback finishes before the next starts. A Java server runs many requests at the same instant on different threads. In the walkthrough above, Asha and Ben took turns. In production they do not. Two threads calling `items.add(...)` on a plain `ArrayList` at the same moment can lose an item or throw an exception, because `ArrayList` was never designed to be changed by two threads at once. You will spend a full lesson on this later. For now, the rule is: anything two requests can both touch needs a plan.',
        '**Durability.** Browser state is disposable by design. Server memory is disposable too, but users do not expect it to be. Servers restart on every deploy, crash, and run as several copies behind a load balancer. If Asha\'s first request reaches copy A and her second reaches copy B, anything kept in copy A\'s memory is invisible to her. Data that must survive lives in a database. Data that must be fast and shared lives in a cache such as Redis. Process memory is for things you can afford to lose.',
        'The fix for the cart is therefore not "use a thread-safe list". It is to move the state out of the object and key it by user. In this lesson\'s lab you will do that with a map keyed by user id, which fixes the sharing. In the data track you will replace the map with a database table, which fixes durability as well.',
      ],
      code: [
        {
          lang: 'java',
          file: 'CartService.java',
          code: `@Service
public class CartService {

    private final CartStore store;          // a collaborator, not user data

    public CartService(CartStore store) {
        this.store = store;
    }

    public void add(String userId, String item) {
        store.append(userId, item);         // the user arrives with every request
    }

    public List<String> items(String userId) {
        return store.itemsOf(userId);
    }
}`,
        },
      ],
    },
    {
      heading: 'New idea 4: nobody can be trusted',
      paragraphs: [
        'On the frontend, your code and your user are on the same side. On the backend, every request is input from a stranger. Requests do not have to come from your React app: anyone can send one with `curl`, a script, or a modified copy of your frontend. Whatever your UI prevents, the server must prevent again.',
        'That changes three habits. **Validation** on the client is a convenience; validation on the server is the real rule. **Identity** is never read from the request body ("userId": 42) because the sender can type any number; it comes from a verified session or token. **Authorisation** is checked for every object: being logged in does not mean this order is yours.',
        'A quick test you can apply to any endpoint you write: "what happens if I send this with curl, with someone else\'s id, a negative quantity and a 2 MB string?" If the answer is "the frontend would never do that", the endpoint is not finished.',
      ],
      callout: {
        tone: 'tip',
        title: 'Your advantage is the contract',
        body: 'You know what consumers want: predictable status codes, one error shape, pagination that does not shift, fields that are never sometimes-null. Many backend developers learn that late. Design each endpoint as the frontend developer who will have to call it.',
      },
    },
    {
      heading: 'How to use this path',
      paragraphs: [
        'Each lesson has the same shape. Read it, then do the short written exercise before looking at its solution. Then run the **lab**: a small piece of real code in the `jvm-path-labs` folder with failing tests. You make them pass, the lab prints a code, and you enter it here. After that come five quiz questions and three recall cards, which return in your daily review on a growing schedule.',
        'The order matters because understanding comes from producing, not recognising. Reading the cart example, you probably nodded. Fixing it yourself in the lab, with a test that shows two users seeing each other\'s items, is what makes you spot the same bug in your own code six weeks from now.',
        'Since you already know basic Java syntax, the Java track will feel partly familiar. Do not skip it: it concentrates on the parts that matter for servers (collections under concurrency, exceptions as API design, memory) and not on syntax. The on-ramp continues with how a request physically reaches your code.',
      ],
    },
  ],
  takeaways: [
    'A server is one program shared by every user; a field on a service is global state.',
    'Requests run at the same time on different threads, so shared data needs a plan.',
    'Process memory is lost on restart and not shared between copies: durable state goes in a database.',
    'Every request is untrusted input: validate, identify and authorise on the server.',
  ],
  exercises: [
    {
      title: 'Find the shared state',
      prompt:
        'This service remembers the "current user" so other methods can use it. Describe, step by step, what happens when Asha and Ben are logged in at the same time and Asha loads her profile. Then rewrite the two methods so the bug cannot happen.',
      starter: {
        lang: 'java',
        file: 'ProfileService.java',
        code: `@Service
public class ProfileService {

    private String currentUserId;

    public void login(String userId) {
        this.currentUserId = userId;
    }

    public Profile myProfile() {
        return profiles.findById(currentUserId);
    }
}`,
      },
      hints: [
        'How many `ProfileService` objects exist while the server is running?',
        'Write out the order: Asha logs in, Ben logs in, Asha asks for her profile. What is `currentUserId` at that point?',
        'The user must arrive with each request, as a method parameter, not be remembered between requests.',
      ],
      solution: [
        {
          lang: 'java',
          file: 'ProfileService.java',
          code: `@Service
public class ProfileService {

    private final ProfileRepository profiles;      // collaborator only

    public ProfileService(ProfileRepository profiles) {
        this.profiles = profiles;
    }

    // The caller passes the id taken from the verified session or token.
    public Profile profileOf(String userId) {
        return profiles.findById(userId);
    }
}`,
        },
      ],
      explanation:
        'There is one `ProfileService`, so there is one `currentUserId`. Asha logs in (field = asha), Ben logs in (field = ben), Asha loads her profile and gets Ben\'s. Removing the field removes the bug: the service keeps nothing between requests, so there is nothing to mix up.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'Two users add items to their carts and each sees only their own, without the service holding a per-user field.',
    minutes: 20,
    steps: [
      'Run `./lab frontend-to-backend` and read the failing test `usersDoNotSeeEachOthersItems`. It is the walkthrough above, as code.',
      'Open `CartService.java`. The shared `items` list is the bug. Change `add` and `items` to take a `userId` and keep one list per user in a `Map`.',
      'Make `items(userId)` return a copy, so a caller cannot change the stored list. An unknown user gets an empty list, not `null`.',
      'Run the lab again until every test passes, then enter the code it prints.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A Spring `@Service` has a field `private Cart cart`. How many users share that one `cart` object?',
      [
        'One: each user gets a new service',
        'One per browser tab that is open',
        'Every user of the application',
        'One per server thread in the pool',
      ],
      2,
      'Spring creates a single instance of the service and reuses it for every request, so its fields are shared by all users.',
    ),
    q(
      'Predict the output',
      'One `Counter` object is shared. Request A calls `hit()` twice and request B calls `hit()` once, one after another. What does a fourth call to `hit()` return?',
      ['1', '2', '3', '4'],
      3,
      'There is one object and one `count` field. Three earlier calls leave it at 3, so the fourth call returns 4. Nothing resets it between requests.',
      `class Counter {
    private int count = 0;
    int hit() { return ++count; }
}`,
    ),
    q(
      'Spot the bug',
      'This endpoint lets a customer view one of their orders. What is wrong with it?',
      [
        'It trusts a user id sent by the client',
        'It should use POST and not a GET',
        'It returns an entity instead of a record',
        'It is missing a `@Transactional`',
      ],
      0,
      'Anyone can send any `userId`. Identity must come from a verified session or token, and the order must be checked to belong to that user.',
      `@GetMapping("/orders/{id}")
Order get(@PathVariable long id, @RequestParam long userId) {
    return orders.findByIdAndUserId(id, userId);
}`,
    ),
    q(
      'Which is better',
      'Your app runs as three copies behind a load balancer. Where should a logged-in user\'s draft order be kept?',
      [
        'In a static map inside the service',
        'In a database or cache, keyed by user',
        'In a field on the controller class',
        'In whichever copy served them first',
      ],
      1,
      'The next request may reach a different copy, and any copy can restart. Only a shared store outside the process is visible to all of them.',
    ),
    q(
      undefined,
      'Your React form already blocks a negative quantity. Why must the server check it again?',
      [
        'Browsers often skip form validation',
        'JSON cannot represent negative values',
        'Requests can be sent without your UI',
        'Server checks make the page load faster',
      ],
      2,
      'The server cannot tell your frontend from curl or a script. Client-side validation helps honest users; server-side validation is the actual rule.',
    ),
  ],
  recall: [
    {
      prompt: 'Why is a changing field on a Spring service almost always a bug?',
      answer:
        'Spring creates one instance of the service and every request uses it, so the field is shared by all users. It is also changed by several threads at once and is lost on restart. Per-user data should be passed in with each request and stored in a database or cache.',
    },
    {
      prompt: 'Name the four ideas that do not carry over from frontend work, with one sentence each.',
      answer:
        '**Shared state**: one program serves everyone. **Concurrency**: requests run at the same time on different threads. **Durability**: memory is lost on restart and not shared between copies, so real data lives in a database. **Trust**: every request is untrusted input, so the server validates, identifies and authorises.',
    },
    {
      prompt: 'An endpoint takes `userId` in the request body and returns that user\'s data. What is wrong, and where should the identity come from?',
      answer:
        'The sender can put any id in the body, so anyone can read anyone\'s data. The identity must come from something the server verified, such as a session or a signed token, and each object must be checked to belong to that user.',
    },
  ],
};
