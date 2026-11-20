import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const serverlessLambda: LessonSource = {
  id: 'mk-serverless-lambda',
  title: 'Serverless with AWS Lambda: an event-driven thumbnail function, cold starts, idempotency and when not to use it',
  level: 'Advanced',
  summary:
    'Write the function that makes a thumbnail whenever a seller uploads a photo: an ordinary Go function over interfaces, tested without AWS, that ignores its own output to avoid an infinite loop, handles duplicate notifications, decodes S3 keys and reports partial failures. Cross-compile it into a ten-megabyte bootstrap binary and weigh serverless honestly against containers.',
  objectives: [
    'Explain the serverless model, its billing and its limits, including cold starts and concurrency',
    'Write a Lambda handler in Go over interfaces so it is testable without AWS',
    'Avoid the classic traps: self-triggering loops, duplicate deliveries, URL-encoded keys and partial failures',
    'Choose between functions and containers for a workload, and say what serverless costs you',
  ],
  sections: [
    {
      heading: 'What serverless means',
      paragraphs: [
        '"Serverless" does not mean there are no servers; it means **you do not manage them**. With **AWS Lambda** you upload a function and say what triggers it. The platform runs your code when an event arrives, starts as many copies as the load needs, and stops them when it is quiet. You pay for the **time your code actually runs**, rounded to a millisecond, and for the memory you allocate, and nothing while it is idle. For a workload that arrives in bursts or rarely, such as "make a thumbnail when a photo is uploaded", that is a good deal: no instance idles between uploads and a burst of a thousand photos fans out to many parallel copies without you doing anything.',
        'The model has a few rules that shape the code. A function is **stateless**: any copy may be the one that runs next, so anything that must last goes to a database or object store. An invocation is **short**: Lambda has a maximum duration of 15 minutes, and a function that needs more belongs elsewhere. Memory is chosen per function (and CPU scales with it). **Concurrency** is the number of copies running at once; there is an account limit, and you can reserve or cap it per function, which also protects a downstream database from being overwhelmed by a burst.',
        'The trade-off that people meet first is the **cold start**. When no warm copy is free, the platform must create an execution environment, load your code and run its initialisation before handling the event. That adds latency to some requests, from tens of milliseconds to seconds depending on the runtime and package size. Go is a good fit: it compiles to one static binary with fast start-up, and our `bootstrap` is **10.06 MiB** built with `GOOS=linux GOARCH=arm64 CGO_ENABLED=0 -tags lambda.norpc -ldflags="-s -w"` for the custom runtime (`provided.al2023`). Anything done in `main` before `lambda.Start`, such as creating the AWS client, runs once per cold start and is reused by every later invocation in that environment, so create clients there and not inside the handler.',
      ],
    },
    {
      heading: 'The thumbnail function, and its four traps',
      paragraphs: [
        'The package `internal/lambdathumb` holds the body, written as an ordinary Go function: `Handler.Handle(ctx, events.S3Event) error`. It depends on a small `Store` interface (get, put, exists), so tests use an in-memory map and `cmd/thumbnail/main.go` is the only file that touches the AWS SDK. For each record it decodes the key, fetches the image, shrinks it so the longest side is at most 128 pixels, encodes it in the same format and writes it under `thumbs/`. Our first test uploads an 800 by 400 PNG and checks the thumbnail is **128 by 64**, keeping the shape; a 40 by 30 icon stays 40 by 30, because it never enlarges.',
        '**Trap one: the function triggers itself.** The function listens to the uploads bucket and writes its output to the same bucket. Every thumbnail is a new object, which fires the function again, which creates a thumbnail of the thumbnail, and so on for ever, billing you each time. This is a well-known, expensive mistake. The defence is simple: the handler returns immediately for any key starting with `thumbs/`, and a test proves that for such a key it makes **zero** reads and zero writes. Better still, configure the trigger with a key prefix filter such as `uploads/`, or write output to a different bucket; do both.',
        '**Trap two: duplicate deliveries.** S3 notifications are delivered **at least once**, so the same event can arrive twice, and a failed invocation is retried. The handler checks whether the thumbnail already exists and returns without work if it does. A test sends the same event twice and asserts exactly **one** read and **one** write. This is the idempotency principle from the payments phase applied to a function: with at-least-once delivery, the handler must be safe to run more than once.',
        '**Trap three: encoded keys.** S3 puts the object key in the event URL-encoded, with a plus sign for a space, so `red shoe.png` arrives as `red+shoe.png`. Using it raw looks up an object that does not exist. The handler calls `url.QueryUnescape` first, and the test uploads `red shoe.png` and checks the thumbnail appears under the decoded name. **Trap four: partial failure.** An event can carry several records. If one is a corrupt image, the handler must not abandon the others. It processes every record and returns `errors.Join` of the failures, naming the key. In the test, `a.png`, a corrupt `b.png` and `c.png` arrive together: both good ones are done, and the error names `b.png`. Returning an error makes Lambda retry the event; for an asynchronous trigger, configure a **dead-letter queue or on-failure destination** so a message that keeps failing is parked instead of retried until it expires. Files that are not images are skipped without error, because retrying a text file will never help.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/lambdathumb/thumb.go',
          code: `func (h Handler) one(ctx context.Context, bucket, rawKey string) error {
	// S3 sends keys URL-encoded, with a plus sign for a space.
	key, err := url.QueryUnescape(rawKey)
	if err != nil {
		return err
	}
	// The function writes into the bucket it listens to: without this, every thumbnail triggers it again, for ever.
	if strings.HasPrefix(key, ThumbPrefix) {
		return nil
	}
	out := ThumbPrefix + key
	if ok, err := h.Store.Exists(ctx, bucket, out); err != nil {
		return err
	} else if ok {
		return nil // notifications are delivered at least once: a duplicate must do no work
	}
	raw, err := h.Store.Get(ctx, bucket, key, MaxBytes) // bounded read: never trust the size of an upload
	if err != nil {
		return err
	}
	img, format, err := image.Decode(bytes.NewReader(raw))
	if err != nil {
		return fmt.Errorf("not a decodable image: %w", err)
	}
	// ... shrink, encode in the same format, h.Store.Put(ctx, bucket, out, ct, buf.Bytes())
}`,
        },
      ],
      walkthrough: {
        title: 'A seller uploads a photo',
        steps: [
          'The seller\'s browser uploads `red shoe.png` straight to S3 with a presigned URL. S3 stores the object and sends a notification to Lambda with the key `red+shoe.png`.',
          'Lambda starts a warm or cold execution environment. On a cold start `main` runs once, loading the AWS configuration and creating the S3 client; then `Handle` is called with the event.',
          'The handler decodes the key to `red shoe.png`, sees it is not under `thumbs/`, checks `thumbs/red shoe.png` does not exist yet, downloads at most 10 MiB and decodes the image.',
          'It shrinks the image to at most 128 pixels on the longest side and writes `thumbs/red shoe.png`. That write triggers a second invocation; the handler sees the `thumbs/` prefix and returns at once without touching S3.',
          'S3 happens to deliver the first notification twice. The second invocation finds the thumbnail already exists and returns without work, so the seller gets one thumbnail and you are billed for two milliseconds of checking.',
        ],
      },
    },
    {
      heading: 'Testing, deploying and choosing',
      paragraphs: [
        'Because the handler takes an interface, the whole behaviour is tested in milliseconds with no AWS account: eight tests cover the thumbnail shape, small images, the self-trigger guard, duplicates, encoded keys, non-images, partial failure and JPEG staying JPEG. What these tests do **not** prove is the wiring: that the IAM role allows reading and writing the bucket, that the trigger and prefix filter are configured, that memory and timeout are enough, and that the real S3 client behaves as the interface assumed. Those need a deployed test in a staging account or an emulator, and **we did not deploy this function** in this course; the Terraform lesson\'s bucket and role are where you would add the function, its role with only the S3 permissions it needs, a log group with a retention period and an on-failure destination.',
        'Operational points to plan for. Set a **timeout** just above the longest normal run, not the maximum. Pick **memory** by measurement, since more memory also means more CPU and can lower the total cost. Watch **errors, throttles, duration and the age of the oldest event**, and alert on them. Cap **reserved concurrency** to protect downstream systems. Keep the **package small** for faster cold starts, and use **provisioned concurrency** (kept-warm copies at a cost) only for latency-sensitive paths.',
        'So when is serverless the right answer, and when is it not? It fits **event-driven glue** (react to an upload, a queue message or a schedule), **spiky or rare** workloads, and small services where you want no servers to patch. It fits poorly for **steady high traffic**, where an always-on container is cheaper per request; for **long-running** work beyond 15 minutes; for **latency-critical** paths that cannot tolerate cold starts; for workloads needing **special hardware** or large local state; and when you need **portability**, since the event shapes and limits tie you to one provider. The marketplace\'s API stays on containers behind the proxy, because it has steady traffic and needs connection pooling to PostgreSQL, which short-lived functions handle badly (each concurrent copy opens its own connection, so a burst can exhaust the database; a pooler such as RDS Proxy exists for this reason). The thumbnailer is the textbook serverless job. Choosing both for different jobs is not inconsistent; it is the point.',
      ],
      callout: {
        tone: 'warn',
        title: 'The recursion bill',
        body: 'A function that writes to the bucket that triggers it, with no prefix filter and no guard, can run millions of times in a few hours. Use separate buckets or a prefix filter, add the in-code guard, set reserved concurrency, and create a billing alarm so a mistake is a notification, not a surprise invoice.',
      },
    },
  ],
  takeaways: [
    'Lambda runs your function on events, scales copies automatically and bills for execution time; functions are stateless and limited to 15 minutes.',
    'Cold starts add latency to some invocations; Go compiled to a 10.06 MiB static bootstrap starts quickly, and clients are created once in main, not in the handler.',
    'Guard the four traps: ignore your own output (no self-trigger loop), make duplicates harmless, URL-decode S3 keys, and process every record, returning errors.Join for failures.',
    'Write the handler over a Store interface so it is tested without AWS; the wiring (IAM, triggers, limits) still needs a deployed test, which was not done here.',
    'Use functions for spiky event-driven glue and containers for steady, latency-sensitive or connection-heavy services such as the API.',
  ],
  recall: [
    {
      prompt: 'What is a cold start and what reduces its cost in Go?',
      answer: 'The extra latency of creating an execution environment and running initialisation; a small static binary and one-time client creation in main keep it low.',
    },
    {
      prompt: 'How does the thumbnail function avoid triggering itself?',
      answer: 'It returns immediately for keys under the thumbs/ prefix (and the trigger should also use a prefix filter or a separate bucket).',
    },
    {
      prompt: 'Why must the handler be idempotent?',
      answer: 'S3 notifications and retries deliver events at least once, so the same event can run twice and must not repeat the work.',
    },
    {
      prompt: 'Why is the API not a good fit for Lambda in this project?',
      answer: 'It has steady traffic and needs pooled database connections, while many short-lived concurrent functions each open their own and can exhaust PostgreSQL.',
    },
  ],
  exercises: [
    {
      title: 'Skip oversized and unsupported uploads cheaply',
      prompt:
        'A 500 MB upload would be read up to the limit and then fail, wasting time and money. Add `Head(ctx, bucket, key) (size int64, err error)` to the `Store` interface and make the handler check the size first, returning a clear error for anything over `MaxBytes` **without downloading it**. Update the in-memory store, and test that an oversized object causes zero Get calls and an error naming the size.',
      hints: [
        'S3 HeadObject returns the size without the body, which costs almost nothing.',
        'Check the size after the `thumbs/` and extension checks and before `Get`.',
        'Count Get calls in the in-memory store to prove none were made.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/lambdathumb/thumb.go',
          code: `type Store interface {
	Get(ctx context.Context, bucket, key string, maxBytes int64) ([]byte, error)
	Put(ctx context.Context, bucket, key, contentType string, body []byte) error
	Exists(ctx context.Context, bucket, key string) (bool, error)
	Head(ctx context.Context, bucket, key string) (int64, error) // size only, no body
}

// in one(), before Get:
size, err := h.Store.Head(ctx, bucket, key)
if err != nil {
	return err
}
if size > MaxBytes {
	return fmt.Errorf("object is %d bytes, over the %d byte limit", size, MaxBytes)
}`,
        },
      ],
      explanation:
        'Asking the store for the size first turns a costly failure into a cheap one. The same idea applies to any pipeline: validate with metadata before paying for the data.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A Go Lambda function for your marketplace that makes thumbnails of uploaded images, written over a Store interface, with tests for shape-preserving shrinking, no enlargement, the self-trigger guard, duplicate events, URL-encoded keys, non-image and corrupt files, partial failure and JPEG output, plus a cross-compiled arm64 bootstrap binary.',
    minutes: 100,
    steps: [
      'Write the `Store` interface, an in-memory implementation counting reads and writes, and `Shrink`; test the 800 by 400 case and a small image.',
      'Write `Handle` and `one` with the key decoding, prefix guard, existence check, bounded read and error joining; test the loop guard with zero reads, duplicates and the partial failure event.',
      'Write `cmd/thumbnail/main.go` with the S3 adapter and `lambda.Start`; cross-compile with `GOOS=linux GOARCH=arm64 CGO_ENABLED=0 -tags lambda.norpc` and note the binary size.',
      'Write down the IAM permissions, trigger prefix, timeout, memory, reserved concurrency and on-failure destination you would configure, and which part you cannot prove without deploying.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A function writes thumbnails to the same bucket that triggers it. What is the risk if nothing prevents it?',
      [
        'Each thumbnail triggers the function again, in a loop that keeps running and billing',
        'The bucket stops accepting new uploads after the function has written one thumbnail',
        'The function cannot read the original image once a thumbnail exists in the bucket',
        'S3 deletes the original upload when the function writes a new object next to it',
      ],
      0,
      'Output objects are new events. Without a prefix guard or filter the function triggers itself endlessly.',
    ),
    q(
      undefined,
      'S3 delivers the same upload notification twice. What should a well-written handler do on the second one?',
      [
        'Notice the thumbnail already exists and finish without repeating the work',
        'Create a second thumbnail with a different name so that nothing is overwritten',
        'Return an error so that the platform keeps retrying the notification forever',
        'Delete the first thumbnail and create it again so that it is always the newest',
      ],
      0,
      'Delivery is at least once, so the handler checks and skips: idempotency.',
    ),
    q(
      undefined,
      'The event key is red+shoe.png but the object is stored as red shoe.png. What is the fix?',
      [
        'Decode the key with url.QueryUnescape before using it to look up the object',
        'Rename every object in the bucket so that the names never contain a space',
        'Ask the seller to upload files whose names do not contain spaces or pluses',
        'Replace each plus sign with a minus sign before the object is looked up',
      ],
      0,
      'S3 URL-encodes keys in events, with plus for a space, so they must be decoded before use.',
    ),
    q(
      'Spot the bug',
      'Why is this a poor way to start a Lambda function written in Go?',
      [
        'The client is created inside the handler, so every invocation pays for it again',
        'The handler returns an error value, which Lambda does not allow a function to do',
        'The context is passed to the client, which makes the invocation run for longer',
        'The function is registered with lambda.Start, which only works for small events',
      ],
      0,
      'Work done in main runs once per cold start and is reused; doing it in the handler repeats it for every event.',
      `func main() {
	lambda.Start(func(ctx context.Context, ev events.S3Event) error {
		cfg, _ := config.LoadDefaultConfig(ctx)
		client := s3.NewFromConfig(cfg) // created on every invocation
		return process(ctx, client, ev)
	})
}`,
    ),
    q(
      undefined,
      'Which workload is the best fit for Lambda?',
      [
        'Creating a thumbnail whenever a photo is uploaded, in occasional bursts',
        'Serving the main marketplace API with steady traffic all through the day',
        'Running a four hour data migration that reads every row in the database',
        'Holding thousands of open WebSocket connections to the order tracking page',
      ],
      0,
      'Spiky, short, event-driven work is the serverless sweet spot. Steady, long-running or connection-heavy work is not.',
    ),
    q(
      undefined,
      'Which part of this function do the unit tests NOT prove?',
      [
        'That the IAM role and trigger configuration allow it to run in AWS',
        'That a duplicate event does not produce a second thumbnail at all',
        'That a corrupt image in a batch does not stop the other records',
        'That the thumbnail keeps the aspect ratio of the original upload',
      ],
      0,
      'Tests over an in-memory store cover the logic. Permissions, triggers and limits need a deployed test.',
    ),
  ],
};
