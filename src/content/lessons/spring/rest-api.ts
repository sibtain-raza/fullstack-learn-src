import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const restApi: LessonSource = {
  id: 'rest-api',
  title: 'REST APIs with Spring MVC',
  level: 'Beginner',
  summary:
    'Turning the HTTP rules you already know into controller code: resources and URLs, reading and writing JSON, returning the right status with `ResponseEntity`, and paginating lists so one request can never return a million rows.',
  objectives: [
    'Design resource URLs and map each operation to a method and status code',
    'Bind JSON bodies, path variables and query parameters, and control the response with `ResponseEntity`',
    'Paginate a collection endpoint with enforced limits',
  ],
  sections: [
    {
      heading: 'Resources, not actions',
      paragraphs: [
        'A REST API is organised around **resources**: the nouns of your system, each with a URL. The HTTP method supplies the verb. So you do not design `/createTask`, `/getTaskById` and `/deleteTask`. You design one collection, `/tasks`, and one item, `/tasks/{id}`, and let `POST`, `GET`, `PUT` and `DELETE` say what to do with them. You have consumed APIs shaped like this for years; the conventions below are the ones clients, caches, proxies and other developers assume.',
        'Use plural nouns for collections. Identify one item by appending its id. Nest only to express real ownership, and only one level deep: `/customers/42/orders` is the orders of customer 42, but once you have an order id, `/orders/7` is enough. Filtering, sorting and paging go in the **query string**, because they select from the collection without naming a different resource: `/tasks?done=false&page=0&size=20`.',
        'Not everything is a clean create, read, update or delete. For an operation that is really an action on a resource, such as cancelling an order, a sub-resource with `POST` is the common, readable choice: `POST /orders/7/cancellation`. It is better to be clear than to force every action into `PATCH`.',
      ],
      code: [
        {
          lang: 'text',
          file: 'a task API',
          code: `Method  URL                    Meaning                 Success              Failures
GET     /tasks?page=0&size=20  one page of tasks       200 + page object    400 bad page/size
POST    /tasks                 create a task           201 + Location       400 invalid body
GET     /tasks/{id}            read one                200 + task           404
PUT     /tasks/{id}            replace one             200 + task           400, 404
DELETE  /tasks/{id}            remove one              204, no body         404`,
        },
      ],
    },
    {
      heading: 'A controller for that table',
      paragraphs: [
        'Each row of the table becomes one method. `@RequestMapping("/tasks")` on the class sets the common prefix. `@PathVariable` binds a URL segment, `@RequestParam` binds a query parameter (with a default when it is optional), and `@RequestBody` asks Spring to parse the JSON body into a Java object, using Jackson. The reverse happens on the way out: the object you return is written as JSON.',
        'Request and response bodies are **records**, separate from whatever you store, as the layering lesson argued. `TaskRequest` contains only what a client may set. `TaskResponse` contains what a client may see. The id is not in the request, because the server assigns it.',
        'When a method simply returns an object, Spring answers 200. To choose another status or add headers, return a **`ResponseEntity`**, which is a status, headers and a body in one value. Creating a resource is the standard example: the status is 201 and a `Location` header gives the URL of the new item.',
      ],
      code: [
        {
          lang: 'java',
          file: 'TaskController.java',
          code: `public record TaskRequest(String title, boolean done) {}
public record TaskResponse(long id, String title, boolean done) {}

@RestController
@RequestMapping("/tasks")
public class TaskController {

    private final TaskService tasks;

    public TaskController(TaskService tasks) { this.tasks = tasks; }

    @PostMapping
    public ResponseEntity<TaskResponse> create(@RequestBody TaskRequest request) {
        TaskResponse created = tasks.create(request);
        return ResponseEntity
                .created(URI.create("/tasks/" + created.id()))     // 201 + Location header
                .body(created);
    }

    @GetMapping("/{id}")
    public TaskResponse get(@PathVariable long id) {              // 200 by default
        return tasks.find(id).orElseThrow(() -> new TaskNotFoundException(id));
    }

    @PutMapping("/{id}")
    public TaskResponse replace(@PathVariable long id, @RequestBody TaskRequest request) {
        return tasks.replace(id, request).orElseThrow(() -> new TaskNotFoundException(id));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> delete(@PathVariable long id) {
        if (!tasks.delete(id)) throw new TaskNotFoundException(id);
        return ResponseEntity.noContent().build();                 // 204, empty body
    }
}

@ResponseStatus(HttpStatus.NOT_FOUND)                              // this exception means 404
class TaskNotFoundException extends RuntimeException {
    TaskNotFoundException(long id) { super("No task with id " + id); }
}`,
        },
      ],
    },
    {
      heading: 'One request through Spring MVC',
      paragraphs: [
        'It helps to know what Spring does between receiving the bytes and calling your method, because each stage produces its own error status without your code running at all.',
      ],
      walkthrough: {
        title: '`PUT /tasks/7` with a JSON body',
        steps: [
          '**Routing.** The DispatcherServlet looks for a handler matching `PUT` and `/tasks/7`. No match on the path gives 404; a path match with the wrong method gives 405.',
          '**Path variable.** It converts the segment `7` to a `long` for `@PathVariable long id`. If the URL were `/tasks/abc`, the conversion fails and Spring answers **400** before your method is called.',
          '**Content negotiation.** The request\'s `Content-Type` must be one the method can read. A JSON endpoint sent `text/plain` gets **415 Unsupported Media Type**.',
          '**Body.** Jackson parses the JSON into a `TaskRequest`. Malformed JSON, or a string where a boolean is expected, gives **400**. Unknown properties are ignored by default, and missing ones become `null`, `0` or `false`.',
          '**Your method runs** with typed arguments and returns a `TaskResponse`, or throws `TaskNotFoundException`.',
          '**Result.** A returned object is serialised to JSON with status 200. A thrown exception is translated: here `@ResponseStatus` turns it into 404. An exception with no translation becomes 500.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Missing fields are not errors by default',
        body: 'A body of `{}` binds successfully: `title` is null and `done` is false. Spring MVC parses; it does not judge. Rejecting a null or blank title is validation, which is the next lesson. Until then a controller will happily create a task with no title.',
      },
    },
    {
      heading: 'PUT, PATCH and idempotency',
      paragraphs: [
        '`PUT` means **replace**: the body is the complete new state of the resource. A field left out of a `PUT` is not "unchanged"; it is set to its default. That strictness is what makes `PUT` idempotent, as the HTTP lesson defined it: sending the same request twice leaves the same result, so a client can retry it safely after a timeout.',
        '`PATCH` means **modify part of** a resource, sending only the fields to change. It is convenient for clients, and it is harder to implement correctly, because "absent" and "explicitly null" must be told apart. Many APIs offer `PUT` only and add narrowly scoped actions where needed. Start with `PUT`.',
        '`POST` is the one non-idempotent method in the table: two identical `POST /tasks` requests create two tasks. For a to-do list that is a nuisance. For "create payment" it is a double charge. The standard defence, which you will implement in the system design track, is an **idempotency key**: the client sends a unique header with the request, and the server stores it with the result and returns the stored result if the same key arrives again.',
        'A related rule: never trust derived values from the client. If a request includes a price, a total or a user id that the server can work out itself, the server must work it out itself. Accept identifiers and quantities; compute money and ownership.',
      ],
    },
    {
      heading: 'Pagination is not optional',
      paragraphs: [
        'An endpoint that returns "all tasks" works with 20 rows in development. With two million rows in production, the same call loads them all into memory, serialises hundreds of megabytes of JSON, and takes the service down, possibly along with the database. Every endpoint that returns a list must be bounded from the first version.',
        'The simplest scheme is **offset pagination**: the client sends a page number and a page size, and the response carries the items plus enough information to render paging controls. Three rules matter. Give `size` a **default**, so a client that sends nothing gets a small page. Enforce a **maximum**, so a client cannot send `size=1000000`. Reject nonsense (`page=-1`, `size=0`) with 400 instead of guessing. And always sort by something stable, such as the id, or the same item can appear on two pages.',
        'Offset pagination has two weaknesses on large or busy collections. Reaching page 50,000 makes the database read and discard a million rows. And if new items are inserted while a user pages, everything shifts, so items are repeated or skipped. **Cursor pagination** fixes both: the response includes an opaque `next` token (typically the last id seen), and the client sends it back to get the items after it. Use offset pages for small, admin-style lists and cursors for feeds and anything large; the data track returns to the query behind each.',
      ],
      code: [
        {
          lang: 'java',
          file: 'TaskController.java',
          code: `public record PageResponse<T>(List<T> items, int page, int size, long total) {}

@GetMapping
public PageResponse<TaskResponse> list(@RequestParam(defaultValue = "0") int page,
                                       @RequestParam(defaultValue = "20") int size) {
    if (page < 0 || size < 1) {
        throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "page must be >= 0 and size >= 1");
    }
    int capped = Math.min(size, 100);                  // the client asked; the server decides
    return tasks.page(page, capped);
}`,
        },
      ],
    },
  ],
  takeaways: [
    'Model nouns as resources (`/tasks`, `/tasks/{id}`); the HTTP method is the verb.',
    '`@PathVariable`, `@RequestParam` and `@RequestBody` bind the URL, query string and JSON body.',
    'Return `ResponseEntity` to set status and headers: 201 with `Location` for create, 204 for delete.',
    'Spring answers 400, 404, 405 and 415 by itself when binding or routing fails.',
    '`PUT` replaces the whole resource and is safe to retry; `POST` is not.',
    'Every list endpoint is paginated, with a default size and an enforced maximum.',
  ],
  exercises: [
    {
      title: 'Design the endpoints',
      prompt:
        'A library system has books and loans. Write the method, URL and success status for each operation, and one likely failure status. Use REST conventions; do not invent verbs in URLs unless the operation is really an action.\n\n(a) List books, optionally only those by one author, 25 per page. (b) Add a book. (c) Show one book. (d) Correct a book\'s details. (e) Remove a book. (f) List the loans of member 12. (g) A member returns the book of loan 88.',
      hints: [
        'Filters and paging are query parameters, not path segments.',
        'Which operation is an action on a loan and not a plain update?',
        'What does a successful create return besides the body?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) GET    /books?author=...&page=0&size=25    200            400 (size too large / negative)
(b) POST   /books                              201 + Location 400 (invalid body)
(c) GET    /books/{id}                         200            404
(d) PUT    /books/{id}                         200            404, 400
(e) DELETE /books/{id}                         204            404 (or 409 if it is on loan)
(f) GET    /members/12/loans                   200            404 (no such member)
(g) POST   /loans/88/return                    200 or 204     404, 409 (already returned)`,
        },
      ],
      explanation:
        'Six of the seven are plain resource operations. Only (g) is an action, modelled as a sub-resource with POST. Note 409 Conflict for requests that are well formed but clash with the current state.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'A complete task API in Spring MVC: create with 201 and `Location`, read, replace, delete, and a paginated list with an enforced maximum page size.',
    minutes: 45,
    steps: [
      'Run `./lab rest-api`. `TaskStore` (in-memory storage) and the request and response records are given. You write `TaskController`.',
      'Implement `POST /tasks` first and make its test pass: status 201, a `Location` header, and the created task as the body.',
      'Add `GET /tasks/{id}`, `PUT /tasks/{id}` and `DELETE /tasks/{id}`. An unknown id is 404 for all three. Decide how to produce the 404: an exception annotated with `@ResponseStatus`, or `ResponseStatusException`.',
      'Add `GET /tasks` with `page` (default 0) and `size` (default 20, capped at 100). Negative pages and sizes below 1 are 400.',
      'Two tests need no code from you: `/tasks/abc` and malformed JSON are already answered with 400 by Spring. Read them to see where framework behaviour ends and yours begins.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A client sends `GET /tasks/abc`. What happens?',
      [
        'The method runs with `id` equal to 0',
        'Spring answers 400 without calling it',
        'Spring answers 404 without calling it',
        'The method throws NumberFormatException',
      ],
      1,
      'The path matches, but `abc` cannot be converted to `long`. Spring fails the binding and returns 400 Bad Request before your method is invoked.',
      `@GetMapping("/tasks/{id}")
TaskResponse get(@PathVariable long id) {
    return tasks.find(id).orElseThrow();
}`,
    ),
    q(
      'Spot the bug',
      'This endpoint creates the task correctly. What is wrong with its response?',
      [
        'It returns 200 and no Location',
        'It must return a `void` type',
        'It should use `@PutMapping`',
        'It needs a `@PathVariable` id',
      ],
      0,
      'Returning the object directly gives 200. A create should answer 201 Created with a `Location` header pointing at the new resource: `ResponseEntity.created(uri).body(created)`.',
      `@PostMapping("/tasks")
TaskResponse create(@RequestBody TaskRequest request) {
    return tasks.create(request);
}`,
    ),
    q(
      'Spot the bug',
      'What can a client do to this endpoint?',
      [
        'Request a negative page number',
        'Receive items in a random order',
        'Ask for millions of rows at once',
        'Skip the first page of results',
      ],
      2,
      'There is no upper bound on `size`, so `?size=5000000` loads the whole table into memory. Cap it (for example `Math.min(size, 100)`) and reject values below 1.',
      `@GetMapping("/tasks")
List<TaskResponse> list(@RequestParam(defaultValue = "0") int page,
                        @RequestParam(defaultValue = "20") int size) {
    return tasks.page(page, size);
}`,
    ),
    q(
      'Which is better',
      'Which URL design follows REST conventions for cancelling order 7?',
      [
        '`GET /orders/cancel?id=7`',
        '`POST /cancelOrder/7`',
        '`DELETE /orders?cancel=7`',
        '`POST /orders/7/cancellation`',
      ],
      3,
      'The order is the resource and cancelling is an action on it, modelled as a sub-resource with POST. A GET must never change state, and verbs do not belong in the path of a resource.',
    ),
    q(
      undefined,
      'A `PUT /tasks/7` body omits the `done` field. With a record `TaskRequest(String title, boolean done)`, what is stored?',
      [
        'The previous value of `done`',
        'An error: the field is required',
        '`done` set to false',
        '`done` set to null',
      ],
      2,
      'Jackson gives a missing primitive its default, so `done` is false, and PUT replaces the whole resource. Keeping the previous value would be PATCH semantics.',
    ),
  ],
  recall: [
    {
      prompt: 'Write the five standard endpoints for a `tasks` resource with their methods and success statuses.',
      answer:
        '`GET /tasks` 200 (a page), `POST /tasks` 201 with a `Location` header, `GET /tasks/{id}` 200, `PUT /tasks/{id}` 200 (full replacement), `DELETE /tasks/{id}` 204 with no body. Unknown ids give 404.',
    },
    {
      prompt: 'Which errors does Spring MVC produce by itself before your controller method runs?',
      answer:
        '404 when no handler matches the path, 405 when the path matches but not the method, 400 when a path variable or parameter cannot be converted or the JSON body is malformed, and 415 when the content type is not supported.',
    },
    {
      prompt: 'What three rules should a paginated list endpoint enforce, and when is cursor pagination better than offsets?',
      answer:
        'A default page size, a maximum page size, and rejection of invalid values (negative page, size below 1), with a stable sort order. Cursors are better for large or frequently changing collections: deep offsets are slow, and inserts shift offset pages so items repeat or are skipped.',
    },
  ],
};
