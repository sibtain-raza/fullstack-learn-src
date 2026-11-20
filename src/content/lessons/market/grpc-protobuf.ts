import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const grpcProtobuf: LessonSource = {
  id: 'mk-grpc-protobuf',
  title: 'Extracting the payments service: gRPC, protobuf contracts, deadlines and compatibility',
  level: 'Advanced',
  summary:
    'Split payments out of the monolith on purpose: define the contract in protobuf, serve it over gRPC, keep business outcomes out of transport errors, carry deadlines and request ids across the call, retry only what is safe, and change the contract without breaking callers, checked by buf.',
  objectives: [
    'Decide when to extract a service and what must be true first',
    'Write a protobuf contract with safe field numbering, a zero-value enum and a response that carries business outcomes',
    'Map module errors to gRPC status codes and keep a declined card a normal response',
    'Propagate deadlines and request ids, add a retry policy for UNAVAILABLE, and use buf to catch breaking changes',
  ],
  sections: [
    {
      heading: 'Should this be a service at all?',
      paragraphs: [
        'Splitting a service out of a monolith is a **trade, not an upgrade**. You gain independent deployment, independent scaling, isolated failure and a team boundary. You pay with a network between two pieces of code that used to share a stack: calls can be slow or fail, versions drift, data is split, debugging crosses processes, and every call that was a function is now a request with a timeout. Extract when a **concrete pressure** justifies it: the payments code must be deployed on a different (stricter) schedule and audit scope; it needs to scale or fail independently; a separate team owns it; or its load profile differs sharply.',
        'The marketplace is well placed to extract **payments** because the earlier phases prepared it. The module owns its tables and nobody else reads them. It talks to orders through a small interface. Its outcomes (paid, declined, pending) and its idempotency (the payment row is unique per order, and the provider key derives from it) already assume that a call can be repeated. If those were missing, a service split would turn every hidden coupling into a network failure. This is why phase 0 insisted on module boundaries: **you can only split along a seam that already exists**.',
        'What stays true after the split: payments still needs its database tables (here the same PostgreSQL, but in a real split the service would own a separate database and orders would learn about payments through events, as in the outbox lesson). That boundary change is bigger than the transport change, so do it in steps: first make the call remote, keep the data shared, then separate the data once the contract is stable.',
      ],
    },
    {
      heading: 'The contract, written in protobuf',
      paragraphs: [
        '**gRPC** is a remote procedure call system built on HTTP/2 and **Protocol Buffers** (protobuf). You describe the service and its messages in a `.proto` file, a code generator produces Go types and client and server stubs, and calls are typed function calls on both sides. Compared with a hand-written JSON API you get a precise **contract** that both sides generate code from, compact binary messages, streaming, deadlines and cancellation built in, and the same contract usable from any language.',
        'Several protobuf rules look fussy and exist for compatibility. Every field has a **number** (`string order_id = 2;`), and on the wire the number, not the name, identifies the field. So you may rename a field freely, but you must **never change or reuse a number**: an old client would read the new meaning silently. Unknown fields are **skipped**, which makes adding fields safe in both directions; our test sends a `PayRequest` with an extra field 99 from a "newer client", and the old server reads the fields it knows and ignores the rest. Missing fields read as **zero values**, and so every enum must start with `..._UNSPECIFIED = 0`: a response that omits the outcome must not read as success. The client treats `OUTCOME_UNSPECIFIED` as an error, never as paid.',
        'The most important design choice here is what goes in the **response** and what goes in the **error**. gRPC calls fail with a status code (`NOT_FOUND`, `UNAVAILABLE`, `DEADLINE_EXCEEDED`, `INTERNAL`) which retry policies, load balancers and dashboards all act on. If a **declined card** were an error, a retry policy might retry it and a dashboard would show the payments service as failing every time a customer has no money. A decline is a **normal business outcome**, so `Pay` returns successfully with `outcome = OUTCOME_DECLINED`. Errors are reserved for things going wrong: bad input (`INVALID_ARGUMENT`), no such order (`NOT_FOUND`), the provider breaker open (`UNAVAILABLE`), the deadline (`DEADLINE_EXCEEDED`), and everything else a generic `INTERNAL` with the detail in the server log, not sent to the caller.',
      ],
      code: [
        {
          lang: 'protobuf',
          file: 'proto/payments/v1/payments.proto',
          code: `service Payments {
  rpc Pay(PayRequest) returns (PayResponse);
  rpc GetPayment(GetPaymentRequest) returns (Payment);
}

message PayRequest {
  string buyer_id = 1;
  string order_id = 2;
  string source = 3;  // a token for the card; never the card number
}

enum Outcome {
  OUTCOME_UNSPECIFIED = 0;  // the zero value must mean "not set", never "success"
  OUTCOME_PAID = 1;
  OUTCOME_DECLINED = 2;
  OUTCOME_PENDING = 3;
}

message PayResponse {
  Outcome outcome = 1;
  Payment payment = 2;
}`,
        },
      ],
      walkthrough: {
        title: 'A payment crossing the process boundary',
        steps: [
          'The HTTP handler calls `Pay(ctx, buyer, order, source)` on the `paymentsrpc.Client`. The handler is unchanged: the client implements the same Go interface the in-process service did.',
          'The client interceptor copies the request id from the context into gRPC **metadata** (`x-request-id`), and the call carries the context\'s **deadline** as a `grpc-timeout` header automatically.',
          'The server interceptor reads the metadata into its own context, and a `defer recover()` ensures a bug in any handler becomes `INTERNAL` rather than killing the process.',
          '`Server.Pay` calls the payments module. If the card was declined it returns a **normal response** with `OUTCOME_DECLINED`; if the breaker is open it returns the status `UNAVAILABLE`.',
          'The client maps the response back to the errors the handler already understands: `OUTCOME_DECLINED` becomes `ErrDeclined`, `UNAVAILABLE` becomes `ErrUnavailable`, and the handler turns them into 402 and 503 exactly as before.',
        ],
      },
    },
    {
      heading: 'Deadlines, retries and health',
      paragraphs: [
        '**Deadlines propagate.** When the client\'s context has 300 ms left, gRPC sends that budget to the server, and the server\'s handler context expires at the same moment. The test checks the server sees a deadline no later than 300 ms away, and that a handler waiting five seconds returns promptly with `DEADLINE_EXCEEDED` when the caller\'s 100 ms runs out. This is what stops a slow chain of services from each waiting its full individual timeout: one budget covers the whole request, as in the circuit breaker lesson.',
        '**Retries** are configured as a **service config** on the client: up to 3 attempts, 20 ms backoff doubling to a 200 ms cap, only for `UNAVAILABLE`. That code means "the call was not processed", so repeating is safe, and `Pay` is additionally idempotent by design. The test makes the first two attempts fail with `UNAVAILABLE` and shows the third succeeds, and shows a `NOT_FOUND` is attempted **once**, because waiting will not make an order appear. Never put a non-idempotent method under a retry policy without an idempotency key.',
        '**Health checking**: the standard `grpc.health.v1.Health` service answers "are you serving?" and is what Kubernetes probes and load balancers call. During shutdown, set the status to `NOT_SERVING` first so that new traffic is routed away, then drain with `GracefulStop`. The `payments` command does this, and a test flips the status and watches the probe change.',
        '**Evolving the contract** safely is a discipline you can automate. `buf breaking --against .git#branch=HEAD` compares your `.proto` with the last committed version and lists changes that break callers. We tried two bad edits: deleting field 3 `source` and changing `amount_cents` from `int64` to `int32`. buf reported: `Previously present field "3" with name "source" on message "PayRequest" was deleted.` and `Field "3" with name "amount_cents" on message "Payment" changed type from "int64" to "int32".` An additive change (a new field 4) passed with no output. Run `buf lint` and `buf breaking` in CI so that a breaking change cannot merge by accident, and when you must remove a field, mark its number and name `reserved` so nobody reuses it.',
      ],
      callout: {
        tone: 'warn',
        title: 'A service split makes every call fallible',
        body: 'A call that cannot fail inside a process can fail in four ways across a network: refused, slow, answered wrongly, or answered but lost. Every call site now needs a deadline, a decision about retries, and a defined behaviour when the service is down. If you cannot say what the checkout does when payments are unavailable, you are not ready to split.',
      },
    },
  ],
  takeaways: [
    'Extract a service only for a concrete pressure and only along a seam that already exists; make the call remote first, separate the data later.',
    'In protobuf, never change or reuse a field number, start every enum at UNSPECIFIED, rely on unknown fields being skipped, and reserve removed fields.',
    'Return business outcomes (paid, declined, pending) in the response and reserve gRPC status codes for real failures that policies and dashboards can act on.',
    'Deadlines and request ids cross the wire automatically or via interceptors; retry only UNAVAILABLE on idempotent methods, with a service config.',
    'Serve the health service, set NOT_SERVING before draining, and run buf lint and buf breaking in CI to catch incompatible changes.',
  ],
  recall: [
    {
      prompt: 'Why must a protobuf field number never be reused?',
      answer: 'The number identifies the field on the wire. Reusing it gives old messages a different meaning, and old clients read the new value as the old field.',
    },
    {
      prompt: 'Why is a declined card a response and not a gRPC error?',
      answer: 'A decline is a normal business outcome. As an error, retry policies and dashboards would treat a customer with no money as a broken service.',
    },
    {
      prompt: 'What does the retry policy retry, and why only that?',
      answer: 'Only UNAVAILABLE, meaning the call was not processed, so repeating is safe (and Pay is idempotent). NOT_FOUND and others will not improve with a retry.',
    },
    {
      prompt: 'What did buf breaking report for deleting a field and narrowing a type?',
      answer: 'It listed the previously present field number and name as deleted, and the field whose type changed from int64 to int32; additive changes passed silently.',
    },
  ],
  exercises: [
    {
      title: 'Add a field and reserve a removed one, checking with buf',
      prompt:
        'Evolve the contract twice. First **add** `string reference = 4;` to `PayRequest` (an optional caller reference) and show `buf breaking` passes. Second, **remove** `source` and replace it with `payment_method_id = 5`, but keep the old field safe: add `reserved 3; reserved "source";`. Run `buf breaking` and read what it still complains about, then explain in two sentences why a **rollout** still needs both fields for a while (the removed one cannot be deleted in the same release as the new one is introduced). Regenerate the Go code and make the tests compile.',
      hints: [
        'Adding a field with a new number is compatible in both directions: old servers skip it, old clients never set it.',
        'Reserving a number does not make deleting the field backward compatible; buf still reports the deletion, because callers that send it will now be ignored.',
        'A safe rollout is expand and contract: ship the new field, update callers, wait until no caller sends the old one, then delete and reserve.',
      ],
      solution: [
        {
          lang: 'protobuf',
          file: 'proto/payments/v1/payments.proto',
          code: `message PayRequest {
  string buyer_id = 1;
  string order_id = 2;
  reserved 3;            // was: string source. The number can never mean anything else.
  reserved "source";     // and the name cannot return with a different meaning.
  string reference = 4;  // added: an optional caller reference
  string payment_method_id = 5;
}`,
        },
      ],
      explanation:
        'Reservation protects the future (no one can reuse the number), not the past (callers that still send the old field are now ignored). That is why removal is a third step of expand and contract, after every caller has moved to the new field.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'The payments module behind a gRPC service in your marketplace: a protobuf contract, a server that keeps outcomes out of errors, a client that adapts to the existing interface, tests over an in-memory connection for outcomes, deadlines, request ids, panics, health, retries and unknown fields, and buf lint and breaking checks.',
    minutes: 130,
    steps: [
      'Write `payments.proto` with an UNSPECIFIED-first enum and a response carrying the outcome; generate Go code with `protoc` and the two plugins.',
      'Implement `Server.Pay` mapping each module error to either a response outcome or a status code, and a `Client` that maps them back so the HTTP handler does not change.',
      'Write the bufconn tests: outcomes, deadline reaching the server, request id in metadata, panic contained, health flipping to NOT_SERVING, UNAVAILABLE retried three times and NOT_FOUND once, and an unknown field tolerated.',
      'Add `buf.yaml`, run `buf lint`, commit, then try a field deletion and a type change and read `buf breaking` output; revert them and add a compatible field.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A declined card is returned from Pay. Which design is better and why?',
      [
        'A normal response with an outcome of declined, as it is expected',
        'A gRPC error with code INTERNAL so that the client notices it',
        'A gRPC error with code UNAVAILABLE so that the call is retried',
        'No response at all so the client waits for the final answer',
      ],
      0,
      'A decline is a business result. As an error, it would trigger retries and make dashboards show the service as broken.',
    ),
    q(
      undefined,
      'Which change to a protobuf message is safe for old clients and servers?',
      [
        'Adding a new field with a new field number',
        'Renumbering a field to make the file tidier',
        'Changing a field type from int64 to int32 now',
        'Reusing the number of a deleted field for a new one',
      ],
      0,
      'Old code skips unknown numbers. The other changes change what the bytes on the wire mean.',
    ),
    q(
      undefined,
      'Why must the first value of every enum be an UNSPECIFIED zero?',
      [
        'A message that omits the field reads as zero, which must not mean success',
        'Protobuf refuses to compile an enum whose first value is not zero',
        'The zero value is the one that is sent first over the network',
        'gRPC uses the zero value to select the compression to be used',
      ],
      0,
      'Missing fields read as the zero value. If that were OUTCOME_PAID, a broken or older server could look like it took money.',
    ),
    q(
      'Spot the bug',
      'What problem does this retry policy have for the Pay method?',
      [
        'It retries DEADLINE_EXCEEDED, when the first attempt may still be running',
        'It limits the calls to three attempts in the policy that it has',
        'It uses exponential backoff between each of the retry attempts',
        'It is attached to the service instead of to one single method',
      ],
      0,
      'After a deadline the first attempt may have succeeded. Retrying a call whose outcome is unknown is only safe if the method is idempotent, and even then it exceeds the caller\'s budget.',
      `{"methodConfig":[{"name":[{"service":"market.payments.v1.Payments"}],
  "retryPolicy":{"maxAttempts":3,"initialBackoff":"0.02s","maxBackoff":"0.2s",
  "backoffMultiplier":2,"retryableStatusCodes":["UNAVAILABLE","DEADLINE_EXCEEDED"]}}]}`,
    ),
    q(
      undefined,
      'The client\'s context has 300 ms left when it calls the payments service. What does the server\'s handler context have?',
      [
        'A deadline of about the same moment, sent by gRPC with the call',
        'No deadline, because contexts do not cross a network connection',
        'A fresh ten second deadline that the server picks for itself',
        'A deadline equal to the server\'s idle connection timeout setting',
      ],
      0,
      'gRPC transmits the remaining time, so the server stops working when the caller would stop waiting.',
    ),
    q(
      undefined,
      'You delete field 3 from a message and add `reserved 3;`. What does buf breaking still do?',
      [
        'It reports the deletion, because senders of that field are now ignored',
        'It passes silently because the number is protected by reserved',
        'It removes the reservation so the number can be used again',
        'It renames the field to keep the old clients working fine',
      ],
      0,
      'Reserving protects against reuse, not against the effect of removal on existing callers, so removal still needs an expand-and-contract rollout.',
    ),
  ],
};
