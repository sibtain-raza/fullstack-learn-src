import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const projectStructure: LessonSource = {
  id: 'project-structure',
  title: 'Layering a backend that stays readable',
  level: 'Intermediate',
  summary:
    'Controller, service, repository: what each layer is responsible for, which direction dependencies may point, and what belongs in a DTO versus a domain object. The structure exists so that each kind of change touches one place.',
  objectives: [
    'Assign a piece of logic to the controller, service or repository and justify it',
    'State the dependency rule and spot a violation in an import list',
    'Separate request and response DTOs from domain objects and entities',
  ],
  sections: [
    {
      heading: 'Why layers at all',
      paragraphs: [
        'A small endpoint can live entirely in one method: read the request, check it, compute something, write to the database, format the response. It works, and for the first week it is the fastest way to write code. The cost arrives later, and it arrives as three specific problems.',
        'You cannot **test** the business rule without sending an HTTP request and having a database. You cannot **reuse** it: when the same order must be created from a message queue or a nightly import, the logic is locked inside a method that expects an HTTP request. And you cannot **change** one concern without risking the others: a tweak to the JSON format is an edit to the same method that calculates money.',
        'Layering is the standard answer. It splits the code by **reason to change**. How the outside world talks to you (HTTP, JSON) changes for one set of reasons. Business rules change for another. How data is stored changes for a third. Put each in its own place and a change of one kind stays in one place.',
      ],
    },
    {
      heading: 'Three layers and what each one owns',
      paragraphs: [
        'The **controller** (the web layer) translates between HTTP and Java. It reads the path, parameters and body, turns them into typed values, calls one service method, and turns the result or the exception into a status code and a response body. It contains no business decisions. A useful test: if the rule would still apply when the same operation is triggered from a queue or a command line, it does not belong in the controller.',
        'The **service** (the business layer) is where the application\'s behaviour lives. It enforces rules ("a quantity must be between 1 and 100", "an order cannot be cancelled after shipping"), coordinates the steps of a use case, and decides what is saved. It knows nothing about HTTP: no status codes, no request objects, no JSON. It speaks in domain terms and signals problems with domain exceptions such as `InvalidOrderException`. In Spring this is also where transactions begin.',
        'The **repository** (the persistence layer) stores and retrieves. It hides whether the data is in PostgreSQL, in memory or behind another service. It contains no business rules: it saves what it is given and finds what it is asked for. The service depends on a repository **interface**, which is the seam that lets a test substitute an in-memory version.',
      ],
      code: [
        {
          lang: 'java',
          file: 'three layers',
          code: `// web: HTTP in, HTTP out. No rules.
@RestController
class OrderController {
    private final OrderService orders;

    @PostMapping("/orders")
    ResponseEntity<OrderResponse> place(@RequestBody PlaceOrderRequest request) {
        Order order = orders.place(request.customer(), request.sku(), request.quantity());
        return ResponseEntity.status(201).body(OrderResponse.from(order));
    }
}

// service: the rules. No HTTP.
@Service
class OrderService {
    private final OrderRepository repository;
    private final PriceList prices;

    Order place(String customer, String sku, int quantity) {
        if (quantity < 1 || quantity > 100) throw new InvalidOrderException("quantity must be 1 to 100");
        long unitPrice = prices.priceOf(sku).orElseThrow(() -> new InvalidOrderException("unknown sku " + sku));
        return repository.save(new Order(null, customer, sku, quantity, unitPrice * quantity));
    }
}

// repository: storage. No rules.
interface OrderRepository {
    Order save(Order order);
    Optional<Order> findById(long id);
}`,
        },
      ],
      walkthrough: {
        title: '`POST /orders` with quantity 500, through the layers',
        steps: [
          'The **controller** receives the request. It parses the JSON body into a `PlaceOrderRequest`. If the body were not valid JSON, or `quantity` were not a number, it would answer 400 here: that is a translation failure, and translation is its job.',
          'It calls `orders.place("asha", "A-1", 500)`. It passes plain values, not the HTTP request.',
          'The **service** checks the business rule: 500 is outside 1 to 100. It throws `InvalidOrderException`. It does not know or care that an HTTP request caused the call.',
          'The **repository** is never reached. Nothing was saved.',
          'The exception travels back up to the web layer, where one exception handler (you will write it in the Spring track) translates `InvalidOrderException` to **400** with a message.',
          'Now imagine the same order arriving from a nightly CSV import. The import code calls the same `orders.place(...)`. The rule is enforced identically, and no controller is involved.',
        ],
      },
    },
    {
      heading: 'The dependency rule',
      paragraphs: [
        'Layers only help if dependencies point one way: **web depends on service, service depends on repository, and nothing points back up.** A service that imports a controller class, or returns a `ResponseEntity`, has tied the business rules to HTTP again. A repository that calls a service creates a cycle in which nothing can be understood or tested on its own.',
        'You can check the rule mechanically by reading the `import` lines at the top of each file. A service file importing anything from the `web` package is a violation. So is a controller importing a repository: it means the controller is skipping the service and doing the business work itself. The lab for this lesson includes exactly such a check as a test, and larger projects automate it with a library called ArchUnit.',
        'There is one refinement. The rule constrains **source dependencies**, not the direction of calls. A service needs to send an email after an order is placed, and you do not want the business layer importing an SMTP library. So the service defines an interface in its own package, `ReceiptSender`, and the infrastructure code implements it. The service calls outward at run time, but the import points inward, from the email adapter to the service\'s interface. This arrangement is called **ports and adapters** (or hexagonal architecture): the core defines the ports it needs, and the outside world provides adapters. You do not need to adopt it wholesale. Use it at each boundary you want to be able to fake or replace.',
      ],
      callout: {
        tone: 'warn',
        title: 'The pass-through service',
        body: 'The opposite failure is a service whose every method is a single line calling the repository, while the rules sit in the controller. The layers exist on paper and separate nothing. If a service method has no logic, ask where the rule for that use case really is. Often the honest answer is "in the controller", and it should move.',
      },
    },
    {
      heading: 'DTOs, domain objects and entities',
      paragraphs: [
        'Three kinds of object look alike at first and should usually be kept apart. A **DTO** (data transfer object) is the shape of a request or a response: `PlaceOrderRequest`, `OrderResponse`. It is a record, it mirrors the JSON, and it exists for the API\'s consumers. A **domain object** represents a business concept with its rules. An **entity** is a class mapped to a database table, which you will meet in the data track. In a small service the domain object and the entity are often the same class, and that is fine.',
        'What must not be shared is the DTO and the entity. Returning an entity straight from a controller looks efficient and causes three problems. Every column becomes part of your public API, including ones that should stay private, such as a password hash or an internal cost. Renaming a database column silently changes the JSON your clients receive. And accepting an entity as a request body lets the caller set fields they should not control, such as `id`, `status` or `ownerId`, which is a real security hole known as mass assignment.',
        'So the controller converts: request DTO in, domain values to the service, domain object back, response DTO out. The mapping is a few boring lines, usually a static factory such as `OrderResponse.from(order)`. Those lines are the price of being able to change your database without breaking your clients, and your API without migrating your database.',
      ],
      code: [
        {
          lang: 'java',
          file: 'Dtos.java',
          code: `public record PlaceOrderRequest(String customer, String sku, int quantity) {}

public record OrderResponse(long id, String sku, int quantity, long totalCents) {
    static OrderResponse from(Order order) {              // explicit, boring, safe
        return new OrderResponse(order.id(), order.sku(), order.quantity(), order.totalCents());
    }
}
// Not exposed: the customer's internal id, cost price, audit columns.`,
        },
      ],
    },
    {
      heading: 'Packages: by layer or by feature',
      paragraphs: [
        'There are two common ways to arrange packages. **Package by layer** puts all controllers in `web`, all services in `service`, all repositories in `repository`. It is easy to grasp, and it is what most tutorials and this lesson\'s lab use. Its weakness shows as the project grows: one feature is spread over three or four packages, and every class has to be `public` so the other packages can see it.',
        '**Package by feature** groups everything about orders in `orders`, everything about customers in `customers`, with the layers as classes inside each. A feature can then be read in one folder, and classes that other features should not touch can be package-private, so the compiler enforces the boundary. Most teams move to this once a service has more than a handful of features. The layering rules are the same either way; only the folder arrangement differs.',
        'Whichever you choose, keep the main application class in the root package so that component scanning covers everything beneath it, keep configuration classes together, and name things for what they are: `OrderController`, `OrderService`, `OrderRepository`. A new team member should be able to guess where the cancellation rule lives without searching.',
      ],
      code: [
        {
          lang: 'text',
          file: 'layout.txt',
          code: `By layer                           By feature
com.shop                           com.shop
├── ShopApplication                ├── ShopApplication
├── web                            ├── orders
│   ├── OrderController            │   ├── OrderController
│   └── CustomerController         │   ├── OrderService
├── service                        │   ├── OrderRepository
│   ├── OrderService               │   └── Order
│   └── CustomerService            ├── customers
├── repository                     │   ├── CustomerController
│   ├── OrderRepository            │   ├── CustomerService
│   └── CustomerRepository         │   └── CustomerRepository
└── domain                         └── config`,
        },
      ],
    },
  ],
  takeaways: [
    'Layers separate code by reason to change: transport, business rules, storage.',
    'Controllers translate HTTP; services hold the rules; repositories store and fetch.',
    'Dependencies point inward only: web to service to repository, never back.',
    'A rule that must hold however the operation is triggered belongs in the service.',
    'Never expose or accept entities at the API: map to and from DTO records.',
    'Package by feature scales better; the layering rules are the same.',
  ],
  exercises: [
    {
      title: 'Where does it go?',
      prompt:
        'For each piece of logic, say whether it belongs in the **controller**, the **service** or the **repository**, and give the reason in one sentence.\n\n(a) Turning the path segment `/orders/42` into the number 42. (b) "An order may be cancelled only while its status is NEW or PAID." (c) Choosing status 404 when an order is not found. (d) The SQL that finds a customer\'s ten most recent orders. (e) Recalculating the total from catalogue prices instead of trusting a total sent by the client. (f) Leaving `costPrice` out of the JSON that is returned.',
      hints: [
        'Ask of each: would this still be needed if the operation were triggered by a scheduled job instead of HTTP?',
        'Status codes and JSON shapes are transport concerns.',
        'Queries are storage concerns, whatever they are used for.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) controller   Parsing the URL is translating HTTP into typed values.
(b) service      A business rule: it holds whichever way a cancellation arrives.
(c) controller   A status code is HTTP. The service only reports "not found"
                 (an empty Optional or a domain exception).
(d) repository   How data is fetched is a storage detail behind an interface.
(e) service      A business rule about money; it must apply to every caller.
(f) controller   The response DTO decides what the API exposes (the mapping from
                 domain object to DTO lives with the web layer).`,
        },
      ],
      explanation:
        'One question settles most cases: if the trigger were not HTTP, would this still have to happen? If yes, it is business logic and belongs in the service. If it only exists because of HTTP, it is the controller\'s. If it is about how data is fetched or stored, it is the repository\'s.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A single do-everything handler is split into a controller, a service and a repository, with a test that fails if a layer imports the wrong package.',
    minutes: 45,
    steps: [
      'Run `./lab project-structure`. Read `FatHandler.java` first: it works, and it is the behaviour you must preserve. Notice that it parses text, enforces rules, prices the order, stores it and formats the reply in one method.',
      'Implement `service/OrderService`: the rules and the pricing. It receives typed values and throws `InvalidOrderException`. It must not know about paths, status codes or text formats.',
      'Implement `web/OrderController`: parse the request text, call the service, and map results and exceptions to a `Response` with the right status. It must not use the repository.',
      'The repository and domain classes are given. Do not move rules into them.',
      '`LayerRulesTest` reads the `import` lines of your files. If it fails, a layer is reaching somewhere it should not.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'Which layering rule does this service break?',
      [
        'A service must not throw exceptions',
        'A service must not know about HTTP',
        'A service must not call a repository',
        'A service must not have constructors',
      ],
      1,
      'Returning `ResponseEntity` and choosing status codes ties the business layer to HTTP, so it cannot be reused from a job or a queue. It should return the order or throw a domain exception.',
      `@Service
class OrderService {
    ResponseEntity<Order> cancel(long id) {
        Order order = repository.findById(id).orElse(null);
        if (order == null) return ResponseEntity.status(404).build();
        if (order.shipped()) return ResponseEntity.status(409).build();
        return ResponseEntity.ok(repository.save(order.cancelled()));
    }
}`,
    ),
    q(
      'Spot the bug',
      'A reviewer rejects this controller on the basis of its imports alone. Why?',
      [
        'It imports a class from `java.util`',
        'It uses the repository directly',
        'It imports a domain object type',
        'It has more than three imports',
      ],
      1,
      'A controller importing a repository is bypassing the service, which means business decisions are being made in the web layer. Web should depend on service only.',
      `package com.shop.web;

import com.shop.domain.Order;
import com.shop.repository.OrderRepository;
import java.util.List;`,
    ),
    q(
      'Which is better',
      'The rule "a customer may hold at most five open orders" must apply to the REST API and to a nightly import. Where should it be implemented?',
      [
        'In the REST controller method',
        'In the import job\'s main loop',
        'In the order service method',
        'In the repository\'s save method',
      ],
      2,
      'Both entry points call the service, so a rule placed there is enforced once for every caller. In the controller it would be missing from the import.',
    ),
    q(
      undefined,
      'Why should a controller return a response DTO and not the database entity?',
      [
        'Entities cannot be turned into JSON',
        'DTOs are faster to load from disk',
        'Records use less memory than classes',
        'The API should not mirror the schema',
      ],
      3,
      'Exposing the entity makes every column part of the public API, leaks private fields, and couples clients to the database schema. A DTO is a deliberate, stable contract.',
    ),
    q(
      undefined,
      'A service must send an email but should not depend on an SMTP library. What does "ports and adapters" suggest?',
      [
        'The service defines an interface it needs',
        'The controller sends the email itself',
        'The repository stores the email first',
        'The service extends a mail base class',
      ],
      0,
      'The service declares a port such as `ReceiptSender` in its own package, and infrastructure code implements it. The import points from the adapter to the core, so the business layer stays free of infrastructure.',
    ),
  ],
  recall: [
    {
      prompt: 'What is each of the controller, service and repository responsible for, and what must each not contain?',
      answer:
        'Controller: translate HTTP to typed values and results to status codes and DTOs; no business rules. Service: business rules and the steps of a use case; no HTTP types or status codes. Repository: storing and fetching data behind an interface; no business rules.',
    },
    {
      prompt: 'State the dependency rule and how you can check it by reading a file.',
      answer:
        'Dependencies point one way: web depends on service, service on repository, never the reverse. Check the `import` lines: a service must not import from the web package, a controller must not import a repository, and a repository must not import service or web classes.',
    },
    {
      prompt: 'Why are entities kept out of request and response bodies?',
      answer:
        'Returning an entity exposes every column (including private ones) and ties the API to the schema, so a column rename changes the JSON. Accepting one lets callers set fields such as id, status or owner (mass assignment). Request and response DTO records, mapped explicitly, keep the API and the schema independent.',
    },
  ],
};
