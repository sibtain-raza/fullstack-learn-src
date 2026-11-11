import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const mockmvcSlices: LessonSource = {
  id: 'mockmvc-slices',
  title: 'Testing controllers with MockMvc',
  level: 'Intermediate',
  summary:
    'A web slice test loads only the HTTP layer of your application and sends it fake requests, so routing, JSON, validation and error bodies can be checked in milliseconds, without a server, a port or a database. What the slice contains, how to write the assertions, and what does not belong at this level.',
  objectives: [
    'Write a `@WebMvcTest` with a mocked service and assert status, headers and JSON',
    'Explain exactly what a slice test loads, and what it leaves out',
    'Test the error contract: validation failures and domain exceptions as problem responses',
  ],
  sections: [
    {
      heading: 'The question this level answers',
      paragraphs: [
        'Unit tests of a controller method would be nearly worthless: the method is a few lines, and everything that can go wrong happens **around** it. Is the URL mapped? Is `{id}` converted to a `long`? Does a blank title become a 400? Is the response written as JSON with the right field names? Does the `Location` header appear on create? Is a missing order turned into a 404 with the agreed body? None of that is in your Java code. It is in the annotations and in how the framework interprets them, and you only find out by sending a request through the framework.',
        'Starting a whole application with a real server and database for each of those checks would be slow and heavy. Spring offers the middle path: a **slice test**. It builds a Spring context containing only the web layer, and sends requests to it through a simulated servlet container. No port is opened and no network is involved, so a test takes milliseconds, and it still exercises the real routing, argument binding, validation, JSON conversion and exception handling.',
        'The question a web slice test answers is narrow: **does the HTTP layer map requests and responses the way the contract says?** It does not ask whether the business rule is right (that is a unit test of the service) or whether the SQL works (that is the next lesson).',
      ],
    },
    {
      heading: 'What @WebMvcTest builds',
      paragraphs: [
        '`@WebMvcTest` starts a Spring context with a deliberately small set of beans: your `@Controller` and `@RestController` classes, `@ControllerAdvice` and `@RestControllerAdvice`, the JSON converters, validation, filters, and Spring Security configuration if present. Everything else is left out: `@Service`, `@Repository`, `@Component`, the data source, Kafka, your own configuration.',
        'The omission matters because your controller\'s constructor asks for a service, and the service does not exist in this context. You provide it yourself as a **mock**, with `@MockitoBean`. The mock replaces the real bean in the context, and in each test you stub what it returns for that scenario. This is the rare case where a mock is the right double: the service sits outside the layer you are testing, and what you want to verify is how the controller turns the service\'s answer, or its exception, into HTTP.',
      ],
      walkthrough: {
        title: 'A test method running `GET /orders/7`',
        steps: [
          'Before the test, Spring builds the web slice once (it is cached and reused by other test classes with the same configuration): controllers, the advice, converters. Because the controller needs an `OrderService`, the `@MockitoBean` field supplies a Mockito mock for it.',
          'The test arranges the scenario: `when(orders.find(7)).thenReturn(Optional.of(order))`. Nothing real is called; the mock answers as instructed.',
          '`mvc.perform(get("/orders/7"))` hands a simulated request to the real `DispatcherServlet`, exactly as a servlet container would. No socket is used.',
          'Routing matches `GET /orders/{id}`, converts `7` to a `long`, and calls your controller method, which calls the mock service and builds the response record.',
          'Jackson writes the record as JSON into the simulated response. Any exception would pass through your real `@RestControllerAdvice`.',
          'The test then asserts on what came out: status, headers and body fields, with `andExpect`. If a mapping annotation were missing or the JSON field misnamed, a line here would fail with the actual response printed.',
        ],
      },
      code: [
        {
          lang: 'java',
          file: 'OrderControllerTest.java',
          code: `@WebMvcTest(OrderController.class)
class OrderControllerTest {

    @Autowired MockMvc mvc;
    @MockitoBean OrderService orders;                       // the only collaborator, replaced by a mock

    @Test
    void returnsAnExistingOrder() throws Exception {
        when(orders.find(7)).thenReturn(Optional.of(new Order(7, "asha", "KEY-1", 2, 998)));

        mvc.perform(get("/orders/7"))
                .andExpect(status().isOk())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_JSON))
                .andExpect(jsonPath("$.id").value(7))
                .andExpect(jsonPath("$.customer").value("asha"))
                .andExpect(jsonPath("$.costCents").doesNotExist());     // internal field must not leak
    }

    @Test
    void createsAnOrder() throws Exception {
        when(orders.place("asha", "KEY-1", 2)).thenReturn(new Order(8, "asha", "KEY-1", 2, 998));

        mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON)
                        .content("{\\"customer\\":\\"asha\\",\\"sku\\":\\"KEY-1\\",\\"quantity\\":2}"))
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", "/orders/8"));
    }
}`,
        },
      ],
    },
    {
      heading: 'Test the error contract',
      paragraphs: [
        'Error responses are part of your API. The frontend developer depends on them as much as on the success shape: which status for which failure, and what body to read. They are also where bugs hide, because nobody exercises them by hand. A slice test includes your real `@RestControllerAdvice`, so you can pin the contract down.',
        'Test each rule in the contract at the HTTP level. A body that fails validation gives **400**, with `application/problem+json` and an `errors` map naming the offending field. A service that signals "not found" (by returning empty, or by throwing a domain exception, which you can make the mock do with `thenThrow`) becomes **404** with a title and detail. An unexpected exception becomes a **500** that contains none of the exception\'s text.',
        'Do the validation tests **on the boundaries**, with the habit from the unit-testing lesson. If `quantity` must be from 1 to 100, test 0 (rejected), 1 (accepted), 100 (accepted) and 101 (rejected). Each pair is the difference between `@Min(1)` and `@Min(2)`, and between `@Max(100)` and `@Max(101)`. Also assert that when validation fails **the service is never called**, with `verifyNoInteractions(orders)`: this is one of the few places where verifying an interaction is exactly the point.',
        'Finally check what must **not** appear. Entities and internal fields have a way of leaking into responses through serialisation. An assertion that `$.costCents` does not exist, or that the 500 body does not contain a stack trace, guards against the quiet mistakes that become incident reports.',
      ],
      code: [
        {
          lang: 'java',
          file: 'error contract tests',
          code: `@ParameterizedTest
@ValueSource(ints = {0, 101, -5})
void rejectsAnOutOfRangeQuantity(int quantity) throws Exception {
    mvc.perform(post("/orders").contentType(MediaType.APPLICATION_JSON)
                    .content("{\\"customer\\":\\"asha\\",\\"sku\\":\\"KEY-1\\",\\"quantity\\":" + quantity + "}"))
            .andExpect(status().isBadRequest())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.errors.quantity").exists());

    verifyNoInteractions(orders);          // invalid input never reaches the service
}

@Test
void anUnknownOrderIsA404Problem() throws Exception {
    when(orders.find(99)).thenReturn(Optional.empty());

    mvc.perform(get("/orders/99"))
            .andExpect(status().isNotFound())
            .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
            .andExpect(jsonPath("$.title").value("Order not found"));
}`,
        },
      ],
    },
    {
      heading: 'What does not belong in a slice test',
      paragraphs: [
        'It is easy to put everything in a controller test because it feels like testing the whole feature. Resist it, since it makes the tests slower to write, harder to read, and uncertain about what they prove.',
        'Do not test **business rules** through the controller. "Orders of ten or more get a discount" is a rule of the service. Test it with plain unit tests of `OrderService` and a fake repository, with dozens of cases and no HTTP in sight. The controller test needs one case showing that the service result reaches the response.',
        'Do not test **SQL** here: the repository is not even loaded, and a mock of it proves nothing about the queries. That belongs to integration tests against a real database. And do not use `@SpringBootTest` for this layer when a slice will do: it loads everything and is many times slower.',
        'Other slices follow the same idea and are worth knowing: `@JsonTest` for serialisation of one type, `@DataJpaTest` for repositories with an embedded database, and `@SpringBootTest` for a full-context test when you need the real wiring. Choose the **smallest** slice that can catch the bug. The next two lessons place each of them in a strategy.',
      ],
      callout: {
        tone: 'tip',
        title: 'Mock the layer below, not the layer under test',
        body: 'A controller test mocks the service. A service test fakes the repository. Neither mocks the thing being tested. If you find yourself stubbing five collaborators to test one method, the method does too much, and the test is telling you so.',
      },
    },
  ],
  takeaways: [
    'A web slice test sends fake requests through the real routing, binding, validation, JSON and error handling.',
    '`@WebMvcTest` loads controllers, advice, converters and filters; services are replaced with `@MockitoBean`.',
    'Assert status, content type, `Location` and JSON paths, and what must not appear (internal fields, stack traces).',
    'Pin the error contract: 400 with field errors, 404 for missing, a generic 500; test validation boundaries.',
    'Verify the service is not called when validation fails.',
    'Business rules belong in service unit tests, SQL in integration tests, not in controller tests.',
  ],
  exercises: [
    {
      title: 'Which tests, and at which level?',
      prompt:
        'For each check, say whether it belongs in a **service unit test**, a **web slice test** or an **integration test with a database**, and why.\n\n(a) A quantity of 101 is rejected with a 400 naming the field. (b) Orders of ten or more units get a 10% discount. (c) A query that finds the ten most recent orders of a customer returns them newest first. (d) The `Location` header on create is `/orders/{id}`. (e) An unknown order id becomes a 404 problem document. (f) Two simultaneous reservations of the last unit cannot both succeed.',
      hints: [
        'Where does the rule live: in an annotation on the request, in service logic, or in SQL and locking?',
        'Which of these needs a real database to be meaningful?',
        'Which need an HTTP request but no database?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) Web slice       Validation annotations plus the advice that renders the 400: HTTP-layer behaviour.
(b) Service unit    A business rule: many cases, no HTTP, a fake repository.
(c) Integration     It is SQL and ordering; only a real database tells you the query is right.
(d) Web slice       A response header produced by the controller.
(e) Web slice       The service reports "not found"; the advice turns it into a 404 body.
(f) Integration     Locking and transactions need a real database and real concurrency.`,
        },
      ],
      explanation:
        'The rule of thumb is to place each check at the cheapest level that contains the code that could be wrong, and no higher.',
    },
  ],
  lab: {
    module: 'web',
    goal: 'You write the controller slice tests; the grader runs them against the correct controller (must pass) and against seven broken controllers, each with one plausible HTTP-layer mistake (all must be caught).',
    minutes: 50,
    steps: [
      'Run `./lab mockmvc-slices`. Read `OrderController`, `PlaceOrderRequest` and `ApiExceptionHandler` to learn the contract; the rules are listed in the comment at the top of `OrderController`.',
      'Open `web/src/test/java/labs/mockmvc_slices/OrderControllerTest.java`. It starts with a placeholder. Add `@WebMvcTest`, inject `MockMvc`, and replace the service with `@MockitoBean OrderService`.',
      'Write tests for: reading an existing order (status, JSON fields, and that `costCents` does not leak), a missing order (404 problem), creating an order (status 201 and `Location`), and validation (boundaries of `quantity`, a blank customer, and that the service is never called).',
      'Run `./lab mockmvc-slices` and read the names of the mutants that survived, for example `MAX_QUANTITY_NOT_ENFORCED`. Work out which request would behave differently, and add it.',
      'Do not edit `MutationCheckTest` or the controller classes. They are the grader and the code under test.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'This test passes even when the controller returns 200 for an unknown order. What is wrong with it?',
      [
        'It never checks the status code',
        'It should use `@SpringBootTest`',
        'The mock returns the wrong type',
        'It does not use a parameterised test',
      ],
      0,
      'The test asserts only a JSON path that happens to be absent for either status. Without `andExpect(status().isNotFound())` a controller that answers 200 with an empty body passes.',
      `@Test
void unknownOrder() throws Exception {
    when(orders.find(99)).thenReturn(Optional.empty());
    mvc.perform(get("/orders/99"))
            .andExpect(jsonPath("$.secret").doesNotExist());
}`,
    ),
    q(
      'Which is better',
      'You want to check that "a quantity of 101 is rejected with a 400". Which test is best?',
      [
        'A `@WebMvcTest` posting quantity 101',
        'A `@SpringBootTest` with a database',
        'A unit test of the service class',
        'A manual check with curl each release',
      ],
      0,
      'The rule lives in validation annotations on the request and in the advice that renders the 400, which are HTTP-layer behaviour. A web slice test exercises exactly that, in milliseconds, without a database.',
    ),
    q(
      undefined,
      'What does `@WebMvcTest` leave OUT of the Spring context?',
      [
        'Controllers and advice',
        'JSON converters',
        '`@Service` and `@Repository` beans',
        'Request validation',
      ],
      2,
      'The slice contains the web layer only. Services and repositories are not created, which is why the controller\'s service dependency is supplied by `@MockitoBean`.',
    ),
    q(
      'Predict the output',
      'Validation fails for the request below. Which assertion would be correct for the mocked service?',
      [
        '`verify(orders).place(any(), any(), anyInt())`',
        '`verifyNoInteractions(orders)`',
        '`verify(orders, times(2)).find(1)`',
        '`when(orders.place(any(), any(), anyInt())).thenReturn(null)`',
      ],
      1,
      'Invalid input is rejected before the controller method runs, so the service must not be called at all. `verifyNoInteractions` states that precisely.',
      `mvc.perform(post("/orders").contentType(APPLICATION_JSON)
        .content("{\\"customer\\":\\"\\",\\"sku\\":\\"KEY-1\\",\\"quantity\\":2}"))
   .andExpect(status().isBadRequest());`,
    ),
    q(
      undefined,
      'Where should the rule "orders of ten or more units get a discount" be tested?',
      [
        'In `@WebMvcTest` tests of the controller',
        'In plain unit tests of the service',
        'Only in end-to-end browser tests',
        'In the repository integration test',
      ],
      1,
      'It is a business rule in the service. Plain unit tests with a fake repository can cover many cases quickly, with no HTTP involved. The controller test needs only one case showing the result reaches the response.',
    ),
  ],
  recall: [
    {
      prompt: 'What is a web slice test, what does `@WebMvcTest` load, and why is the service mocked?',
      answer:
        'It builds a Spring context with only the web layer (controllers, advice, converters, validation, filters) and sends simulated requests through the real DispatcherServlet, with no server or database, so routing, binding, validation, JSON and error handling are tested in milliseconds. Services and repositories are not loaded, so the controller\'s service dependency is replaced with a `@MockitoBean` that each test stubs.',
    },
    {
      prompt: 'List what a good controller test asserts for a create endpoint and for a validation failure.',
      answer:
        'Create: status 201, the `Location` header, the JSON body fields, and that internal fields do not leak. Validation failure: status 400, content type `application/problem+json`, an `errors` entry naming the field, tests on the boundaries of each constraint, and `verifyNoInteractions` on the service.',
    },
    {
      prompt: 'Which kinds of check should not be placed in controller slice tests, and where do they go?',
      answer:
        'Business rules go in unit tests of the service with a fake repository. SQL, queries, locking and transactions go in integration tests against a real database. Use the smallest slice that can catch the bug; a full `@SpringBootTest` for HTTP checks is needlessly slow.',
    },
  ],
};
