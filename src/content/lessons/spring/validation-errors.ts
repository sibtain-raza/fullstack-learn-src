import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const validationErrors: LessonSource = {
  id: 'validation-errors',
  title: 'Validation and error contracts',
  level: 'Intermediate',
  summary:
    'Reject bad input at the edge with Bean Validation, and turn every failure, expected or not, into one predictable JSON shape with a single exception handler. Errors are part of your API, and clients depend on them as much as on success responses.',
  objectives: [
    'Validate request bodies declaratively with constraint annotations and `@Valid`',
    'Map validation failures, domain exceptions and unexpected errors to RFC 9457 problem responses',
    'Keep internal details out of error responses while logging them for yourself',
  ],
  sections: [
    {
      heading: 'Two kinds of "wrong"',
      paragraphs: [
        'The previous lesson ended on a warning: Spring MVC parses a request body, it does not judge it. A body of `{}` becomes a perfectly valid Java object with a null title. Something has to say no, and it helps to separate two kinds of problem, because they are handled in different places.',
        '**Shape problems** can be decided by looking at the request alone: a required field is missing, an email has no `@`, a quantity is negative, a title is 5,000 characters long. These are checked at the edge, before any business code runs, with **Bean Validation**.',
        '**State problems** depend on what the system already contains: the email is already registered, the order has already shipped, the account has too little money. No annotation can know these. The service discovers them and throws a domain exception, as in the layering lesson.',
        'Both end the same way for the client: a 4xx response that says what went wrong. The rest of this lesson is about making those responses uniform, so a frontend can handle every error from your API with one piece of code.',
      ],
    },
    {
      heading: 'Bean Validation on the request record',
      paragraphs: [
        'Bean Validation is a standard set of annotations you place on fields, or record components, to declare rules. Spring Boot includes it through `spring-boot-starter-validation`. The rules live on the request DTO, right next to the data they describe, and they double as documentation.',
        'The annotations do nothing until validation is **triggered**. In a controller, that trigger is `@Valid` on the `@RequestBody` parameter. Forgetting it is the classic mistake: the annotations are all there, the code compiles, and nothing is ever checked. For a nested object or a list of objects, put `@Valid` on that component too, or validation stops at the top level.',
        'A handful of constraints cover most needs. `@NotNull` rejects null. `@NotBlank` rejects null, empty and whitespace-only strings, and is almost always what you want for required text. `@Size(min, max)` bounds the length of a string or collection. `@Min`, `@Max` and `@Positive` bound numbers. `@Email` and `@Pattern` check formats. `@Past` and `@Future` check dates. Each takes a `message` that is returned to the client.',
      ],
      code: [
        {
          lang: 'java',
          file: 'SignupRequest.java',
          code: `public record SignupRequest(
        @NotBlank(message = "name is required")
        @Size(max = 80, message = "name must be at most 80 characters")
        String name,

        @NotBlank(message = "email is required")
        @Email(message = "email must be a valid address")
        String email,

        @Min(value = 13, message = "age must be at least 13")
        int age,

        @Valid                                   // validate the nested object too
        @NotNull(message = "address is required")
        Address address) {

    public record Address(@NotBlank(message = "city is required") String city) {}
}

@PostMapping("/users")
ResponseEntity<UserResponse> signup(@Valid @RequestBody SignupRequest request) {   // <- the trigger
    ...
}`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'A primitive cannot be "missing"',
        body: 'A missing `int age` in the JSON becomes 0, not null, so `@NotNull` on a primitive can never fail. Either use a range constraint such as `@Min(13)`, which rejects the 0, or declare the component as `Integer` when "absent" and "zero" must be told apart.',
      },
    },
    {
      heading: 'One shape for every error',
      paragraphs: [
        'Left alone, a Spring application answers errors in several different shapes depending on where they happened. Clients then need special cases, and some responses leak internals. The fix is a single class annotated **`@RestControllerAdvice`**. It holds `@ExceptionHandler` methods, each of which takes one exception type and returns the response for it. It applies to every controller, so error handling is written once.',
        'For the body, use the standard format instead of inventing one. **RFC 9457 "Problem Details"** defines a small JSON object with the media type `application/problem+json`: `type` (a URI identifying the kind of problem), `title` (a short, fixed summary), `status` (the HTTP status again), `detail` (an explanation of this occurrence), and `instance` (the request path). You may add your own fields, such as a map of field errors. Spring models it as the `ProblemDetail` class.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ApiExceptionHandler.java',
          code: `@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    // 1. Shape problems: @Valid failed
    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail invalid(MethodArgumentNotValidException e) {
        Map<String, String> errors = new TreeMap<>();
        for (FieldError error : e.getBindingResult().getFieldErrors()) {
            errors.putIfAbsent(error.getField(), error.getDefaultMessage());
        }
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Request validation failed");
        problem.setTitle("Invalid request");
        problem.setProperty("errors", errors);
        return problem;
    }

    // 2. State problems: domain exceptions from the service
    @ExceptionHandler(EmailAlreadyUsedException.class)
    ProblemDetail duplicate(EmailAlreadyUsedException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONFLICT, e.getMessage());
        problem.setTitle("Email already registered");
        return problem;
    }

    // 3. Everything else: our bug. Log it all, reveal nothing.
    @ExceptionHandler(Exception.class)
    ProblemDetail unexpected(Exception e) {
        log.error("Unhandled exception", e);
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(
                HttpStatus.INTERNAL_SERVER_ERROR, "Something went wrong on our side.");
        problem.setTitle("Internal error");
        return problem;
    }
}`,
        },
        {
          lang: 'json',
          file: 'response: 400 application/problem+json',
          code: `{
  "type": "about:blank",
  "title": "Invalid request",
  "status": 400,
  "detail": "Request validation failed",
  "instance": "/users",
  "errors": {
    "address.city": "city is required",
    "age": "age must be at least 13",
    "email": "email must be a valid address"
  }
}`,
        },
      ],
      walkthrough: {
        title: '`POST /users` with a bad email, from request to response',
        steps: [
          'The DispatcherServlet routes the request to `signup`. Jackson parses the JSON into a `SignupRequest`. The JSON is well formed, so this succeeds.',
          'Because the parameter has `@Valid`, Spring runs the validator on the object. Every constraint is checked, not just the first, and each violation is recorded with its field path.',
          'There are violations, so Spring throws `MethodArgumentNotValidException`. **Your controller method is never called**, and the service never sees the bad data.',
          'Spring looks for an `@ExceptionHandler` whose parameter type matches. It finds `invalid(...)` in the advice class.',
          'The handler builds a `ProblemDetail` with status 400 and a field-to-message map, and returns it. Spring writes it as `application/problem+json`.',
          'The frontend reads `errors` and shows each message beside its input. It needs no knowledge of this endpoint: every validation failure in the API has this shape.',
        ],
      },
    },
    {
      heading: 'Mapping failures to statuses',
      paragraphs: [
        'The handler class is where the status-code decisions from the HTTP lesson become code. A useful default mapping: validation failures and unreadable bodies are **400**. A missing resource is **404**. A request that is well formed but conflicts with current state, such as a duplicate email or cancelling a shipped order, is **409**. Not authenticated is **401** and not permitted is **403**, both normally produced by the security layer. Anything you did not anticipate is **500**.',
        'Spring picks the **most specific** matching handler. `EmailAlreadyUsedException` goes to its own handler even though the `Exception` handler would also match. That lets you keep one catch-all at the bottom without it swallowing the specific cases.',
        'Do not catch these exceptions in controllers. A controller full of `try`/`catch` blocks that build error responses by hand is repeating, slightly differently each time, what the advice class does once. Let exceptions leave the controller; that is what they are for.',
        'When several exception types share a status, give them a common base class (`NotFoundException`) or an interface, and handle that. Fifty one-line handler methods are a sign the exception hierarchy needs a little structure.',
      ],
    },
    {
      heading: 'What an error must never contain',
      paragraphs: [
        'An error response is read by strangers. Whatever you put in it, an attacker can read too, and they will send malformed requests precisely to see what comes back. So an error must never include a stack trace, an exception class name, a SQL statement, a file path, or the message of an exception you did not write. `e.getMessage()` on a database exception can contain table names and the offending values.',
        'This is why the catch-all handler above returns a fixed sentence. The full exception goes to the **log**, where you can read it, and the client gets something safe. A common refinement is to generate an id for each error, write it in the log line and include it in the response, so a user can quote it to support and you can find the exact trace.',
        'For domain exceptions that **you** wrote, returning the message is fine and useful, because you chose its words: "Only 2 of A-1 left, 5 requested". The rule is about who authored the text, not about the status code.',
        'Finally, validate again where it matters. Constraint annotations protect the HTTP door. A service called from a scheduled job or a message consumer does not pass through that door, so the essential rules, the ones that protect money or data integrity, must also hold in the service. Validation at the edge is about good error messages; rules in the service are about correctness.',
      ],
    },
  ],
  takeaways: [
    'Shape problems are validated at the edge; state problems are thrown by the service.',
    'Constraint annotations do nothing without `@Valid` on the parameter (and on nested objects).',
    'One `@RestControllerAdvice` turns every exception into a response; controllers do not catch.',
    'Use RFC 9457 `ProblemDetail` bodies so every error has the same shape.',
    'Unexpected exceptions get a generic 500 body and a full log entry: never leak internals.',
  ],
  exercises: [
    {
      title: 'Annotate and predict',
      prompt:
        'Add Bean Validation annotations to this record so that the rules in the comments are enforced. Then write the `errors` object the API should return for the request body shown. Finally: what would happen if the controller parameter were `@RequestBody CreateEvent request` with no `@Valid`?',
      starter: {
        lang: 'java',
        file: 'CreateEvent.java',
        code: `public record CreateEvent(
        String title,          // required, at most 100 characters
        Integer capacity,      // required, between 1 and 500
        String contactEmail,   // optional, but a valid email when present
        List<String> tags) {}  // at most 5 tags

// Request body:
// { "title": "  ", "capacity": 0, "contactEmail": "not-an-email", "tags": ["a","b"] }`,
      },
      hints: [
        'Which constraint rejects a string that is only spaces?',
        '`@Email` accepts null, which is what "optional" needs.',
        'What triggers validation in a controller?',
      ],
      solution: [
        {
          lang: 'java',
          file: 'CreateEvent.java',
          code: `public record CreateEvent(
        @NotBlank(message = "title is required")
        @Size(max = 100, message = "title must be at most 100 characters")
        String title,

        @NotNull(message = "capacity is required")
        @Min(value = 1, message = "capacity must be at least 1")
        @Max(value = 500, message = "capacity must be at most 500")
        Integer capacity,

        @Email(message = "contactEmail must be a valid address")   // null passes
        String contactEmail,

        @Size(max = 5, message = "at most 5 tags")
        List<String> tags) {}

// "errors": {
//   "capacity": "capacity must be at least 1",
//   "contactEmail": "contactEmail must be a valid address",
//   "title": "title is required"
// }
// Without @Valid: no constraint is checked. The method runs with a blank title and capacity 0.`,
        },
      ],
      explanation:
        'All violations are reported together, which lets a form show every problem at once. `capacity` is an `Integer` so that a missing value is null and can be reported as "required" instead of silently becoming 0.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'A signup API rejects invalid input with field-level messages and answers every failure, including unexpected ones, as an RFC 9457 problem document.',
    minutes: 40,
    steps: [
      'Run `./lab validation-errors`. The controller and service work, but anything is accepted and errors come back in Spring\'s default shapes.',
      'Add constraints to `SignupRequest` (the rules and exact messages are in its comment), and trigger validation in the controller.',
      'Create the handler for validation failures in `ApiExceptionHandler`: status 400, title "Invalid request", and an `errors` object mapping each field to its message.',
      'Map `UserNotFoundException` to 404 and `EmailAlreadyUsedException` to 409, with the exception\'s message as the detail.',
      'Add the catch-all: 500 with a fixed detail. The test `GET /users/boom` makes the service throw an exception whose message contains a fake password. That text must not appear in the response.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A request with an empty `title` is accepted and saved. Why?',
      [
        'The record needs a `@Validated`',
        '`@NotBlank` allows empty strings',
        'The parameter is missing `@Valid`',
        'Records cannot carry constraints',
      ],
      2,
      'Constraint annotations are only checked when validation is triggered. Without `@Valid` on the `@RequestBody` parameter, Spring binds the object and calls the method.',
      `record TaskRequest(@NotBlank String title) {}

@PostMapping("/tasks")
TaskResponse create(@RequestBody TaskRequest request) {
    return tasks.create(request);
}`,
    ),
    q(
      'Predict the output',
      'The request body is `{}`. Which constraint violations are reported?',
      [
        'Both `name` and `age`',
        'Only `name`',
        'Only `age`',
        'None: the body is valid',
      ],
      1,
      '`name` is null, which `@NotBlank` rejects. `age` is a primitive `int`, so a missing value becomes 0 and `@NotNull` can never fail on it. Use `Integer` or a range constraint.',
      `record Signup(@NotBlank String name, @NotNull int age) {}`,
    ),
    q(
      'Spot the bug',
      'What is wrong with this catch-all handler?',
      [
        'It should return status 400',
        'It exposes internal messages',
        'It must rethrow the exception',
        'It cannot be in an advice class',
      ],
      1,
      'The message of an arbitrary exception can contain SQL, table names, paths or data. Log the exception and return a fixed, generic detail instead.',
      `@ExceptionHandler(Exception.class)
ProblemDetail unexpected(Exception e) {
    return ProblemDetail.forStatusAndDetail(
            HttpStatus.INTERNAL_SERVER_ERROR, e.getMessage());
}`,
    ),
    q(
      'Which is better',
      'A signup request uses an email that is already registered. Where is this detected, and which status fits?',
      [
        'A constraint annotation; 400',
        'The controller method; 422',
        'The service layer; 409',
        'The exception handler; 500',
      ],
      2,
      'It depends on existing data, so only the service can know. It throws a domain exception that the advice class maps to 409 Conflict.',
    ),
    q(
      undefined,
      'Both `handle(Exception e)` and `handle(OrderNotFoundException e)` exist in the advice class. An `OrderNotFoundException` is thrown. Which runs?',
      [
        'The one declared first in the class',
        'The handler for `Exception`',
        'Both, in declaration order',
        'The handler for the specific type',
      ],
      3,
      'Spring chooses the handler whose parameter type is closest to the thrown exception, so the specific handler wins and the catch-all only sees what nothing else matched.',
    ),
  ],
  recall: [
    {
      prompt: 'Trace what happens when a `@Valid @RequestBody` parameter fails validation, up to the response.',
      answer:
        'Jackson binds the JSON to the object, then the validator checks every constraint. Violations cause `MethodArgumentNotValidException` and the controller method is not called. Spring finds the matching `@ExceptionHandler` in the `@RestControllerAdvice`, which builds a 400 `ProblemDetail` with a field-to-message map, written as `application/problem+json`.',
    },
    {
      prompt: 'What are the standard fields of an RFC 9457 problem document, and how do you add field errors?',
      answer:
        '`type` (URI for the kind of problem), `title` (short fixed summary), `status`, `detail` (explanation of this occurrence) and `instance` (the request path). Extra members are allowed, so add a property such as `errors` holding a map of field name to message, via `problem.setProperty("errors", map)`.',
    },
    {
      prompt: 'What must an error response never contain, and what do you do instead for unexpected exceptions?',
      answer:
        'No stack traces, exception class names, SQL, file paths or messages from exceptions you did not write. For unexpected exceptions, log the full exception (ideally with an error id) and return a 500 with a fixed generic detail, optionally including that id.',
    },
  ],
};
