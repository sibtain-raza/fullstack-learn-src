import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsS3: LessonSource = {
  id: 'aws-s3',
  title: 'Set up a local AWS and use S3 object storage',
  level: 'Intermediate',
  summary:
    'Start a local AWS emulator with Docker, then learn how S3 really works: buckets, flat keys, prefixes, pagination, pre-signed URLs, and how a Spring service should hold an S3 client.',
  objectives: [
    'Run the Floci AWS emulator and point the AWS CLI and SDK at it',
    'Explain buckets, keys and prefixes, and why S3 is not a file system',
    'List objects correctly with pagination and delete in batches',
    'Use pre-signed URLs so clients upload and download without passing through your servers',
  ],
  sections: [
    {
      heading: 'A local AWS you can break for free',
      paragraphs: [
        'The fastest way to learn AWS is to use it, but a real account costs money, needs a card, and a mistake can be expensive or public. An **AWS emulator** is a program that speaks the same HTTP APIs as AWS on your own machine, so the **same SDK code** runs against it by changing one setting: the **endpoint URL**. This track uses **Floci**, a free, open-source emulator that runs in Docker and covers many services, including all the ones used here. Your code is written against the real AWS SDK for Java v2, so it carries over to a real account with only configuration changes.',
        'Set it up once. Docker needs to be running (on a Mac without Docker Desktop, `brew install colima docker` then `colima start`). Then start the emulator with `docker run -d --name floci -p 4566:4566 -p 6379-6399:6379-6399 -v /var/run/docker.sock:/var/run/docker.sock -e FLOCI_RUN_AS_ROOT=true floci/floci:latest` (the extra port range is for the Redis lesson; do not publish 9300-9399, the emulator needs them for Kafka). Check it with `curl localhost:4566/_floci/health`, which lists the running services. After a reboot you only need `colima start` and `docker start floci`. To use the AWS command line against it, export `AWS_ENDPOINT_URL=http://localhost:4566`, `AWS_ACCESS_KEY_ID=test`, `AWS_SECRET_ACCESS_KEY=test` and `AWS_DEFAULT_REGION=us-east-1`, and then `aws s3 mb s3://my-bucket` and `aws s3 ls` work as they would on AWS. The credentials are dummy values: the emulator does not check them.',
        'Know what an emulator is **not**. It is a development and test tool: it does not enforce real IAM permissions, real limits or real durability, and its data lives in memory unless you turn on persistence. Code that passes here has proven your **logic and API usage**, not your security policy or your production behaviour. Before production, run the same tests against a real AWS account with a throwaway bucket. In the labs, one small class (`Aws`) builds the clients with the emulator endpoint, so the application code you write contains no emulator-specific lines.',
      ],
    },
    {
      heading: 'S3: buckets, keys and prefixes',
      paragraphs: [
        '**S3** (Simple Storage Service) stores **objects**: a blob of bytes up to 5 TB, plus metadata such as the content type, under a **key**, inside a **bucket**. A bucket name is unique across all of AWS (so real names look like `acme-prod-invoices-eu`), and a bucket lives in one region. S3 is built for durability and enormous scale, and it is the default place to put anything large or file-like: uploads, images, backups, logs, exports, static websites, data lake files. It is **not** a file system and **not** a database.',
        'The most important thing to understand is that the **key space is flat**. A key like `invoices/2026/04/inv-17.pdf` is just a string. There are no real folders; the console draws them by treating `/` as a separator. What you get is **prefix listing**: "give me every key that starts with `invoices/2026/04/`". There is no rename or move (copy then delete), no append (an object is replaced whole), and no query by content or by metadata. Design your **key naming** around how you will list and expire things: date prefixes make "everything from April" a prefix, and a per-customer prefix makes a customer\'s data easy to find and delete.',
        '**Listing is paged.** `ListObjectsV2` returns at most **1,000 keys** per call and sets `isTruncated` plus a `nextContinuationToken` when there are more. Code that reads only the first response works in a demo with five files and silently loses data in production with five thousand. The SDK offers paginators, and in the lab you will write the loop yourself so the mechanism is clear. Deleting follows the same scale logic: `DeleteObjects` removes up to 1,000 keys per request, which is far faster and cheaper than one request each.',
        'On the Java side, an `S3Client` is **thread-safe and expensive to create**: build one and share it (a Spring `@Bean`), and close it on shutdown. Credentials should never be in your code or properties: on AWS the client finds them from the environment or, best, from an **IAM role** attached to the service. Large uploads should use **multipart upload** (the SDK\'s transfer manager does it for you), and there is a strong default to keep buckets **private** with S3 Block Public Access on, since publicly readable buckets are a classic cause of data leaks.',
      ],
      code: [
        {
          lang: 'java',
          file: 'ListAll.java',
          code: `// WRONG: returns at most 1,000 keys and ignores the rest
s3.listObjectsV2(b -> b.bucket(bucket).prefix("invoices/")).contents();

// RIGHT: follow the continuation token until the listing is complete
List<String> keys = new ArrayList<>();
String token = null;
do {
    var page = s3.listObjectsV2(b -> b.bucket(bucket).prefix("invoices/").continuationToken(token));
    page.contents().forEach(o -> keys.add(o.key()));
    token = page.isTruncated() ? page.nextContinuationToken() : null;
} while (token != null);`,
        },
      ],
    },
    {
      heading: 'Pre-signed URLs: let the client talk to S3 directly',
      paragraphs: [
        'Suppose users upload profile photos. The naive design sends the file to your server, which forwards it to S3: your servers carry every byte twice, need to be sized for upload bandwidth, and hold connections open for slow mobile uploads. A **pre-signed URL** removes your server from the data path. Your service, which has AWS credentials, **signs** a URL for one specific operation on one specific key with an **expiry** (say 5 minutes) and hands it to the client. The client then uploads or downloads **straight to S3** using plain HTTP, with no AWS credentials of its own. Your server only authorises the request and produces the URL.',
        'The signature covers the HTTP method, the bucket and key, the expiry and the signed headers, so the URL cannot be reused for a different object or after it expires. But **anyone who holds the URL can use it until then**: treat it like a short-lived password, keep the lifetime short, never log it, and generate it only after checking that the user is allowed to access that key. For uploads, constrain what the URL permits (the key, content type and size limits) so a user cannot overwrite someone else\'s file or upload a 5 GB blob into a photo slot.',
      ],
      walkthrough: {
        title: 'A direct browser upload with a pre-signed URL',
        steps: [
          'The browser asks `POST /photos/upload-url` with the file name and content type. Your service checks the user is logged in and the type is an allowed image type.',
          'The service chooses the key **itself**: `users/42/photos/<random-uuid>.jpg`. The client never picks the key, so it cannot overwrite another user\'s object.',
          'It signs a **PUT** URL for that exact key and a 5-minute lifetime, and returns `{url, key}`.',
          'The browser sends the file straight to that URL with an HTTP PUT. The bytes go to S3 and never touch your servers; no AWS credentials are exposed to the browser.',
          'The browser then calls `POST /photos` with the key. Your service confirms the object exists with a **HEAD request** (`headObject`) and records the key in the database. If the user never calls back, a lifecycle rule deletes unreferenced uploads after a day.',
          'To show the photo, your service returns a pre-signed **GET** URL for the key (or serves it through a CDN). After five minutes the link stops working, which is why sharing it widely is not a data leak.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Keep the emulator out of production code paths',
        body: 'The only emulator-specific facts are the endpoint, the dummy credentials and path-style bucket addressing, and they belong in one factory class driven by configuration. If emulator checks leak into your service classes, your tests prove less than you think.',
      },
    },
  ],
  takeaways: [
    'An emulator speaks the real AWS API locally, so SDK code is the same and only the endpoint changes; it proves logic, not IAM or durability.',
    'S3 stores objects under flat string keys in a bucket; "folders" are only prefixes, and there is no rename or append.',
    'Design key names around how you will list and expire data.',
    'ListObjectsV2 returns at most 1,000 keys per call: follow the continuation token; delete in batches with DeleteObjects.',
    'Share one thread-safe S3Client, take credentials from the environment or an IAM role, keep buckets private.',
    'Pre-signed URLs take your servers out of the data path; choose the key yourself, keep the lifetime short and treat the URL as a secret.',
  ],
  exercises: [
    {
      title: 'Design an invoice archive',
      prompt:
        'Your app generates about 50,000 PDF invoices a month. Customers can download their own, finance needs "all invoices for April", and legal requires deleting a customer\'s invoices on request and removing everything after 7 years. Propose the bucket and key layout, how downloads work without exposing the bucket, and how deletion and retention are done. Then run the lab to build the document store.',
      hints: [
        'What do you list by most often: customer, month or both?',
        'Who should be able to read the objects directly?',
        'Lifecycle rules act on prefixes and ages.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Keys:      invoices/<yyyy>/<mm>/<customerId>/<invoiceId>.pdf  (month listing is a prefix; keep a database index for per-customer lookups)
           or invoices/<customerId>/<yyyy>/<mm>/... if per-customer deletion matters most - choose by the dominant access pattern.
Downloads: bucket private, Block Public Access on. The API checks the customer owns the invoice, then returns a pre-signed GET URL
           valid for a few minutes (or streams via a CDN with signed URLs).
Deletion:  list the customer's prefix and DeleteObjects in batches of 1,000 (page through the listing).
Retention: a lifecycle rule that expires objects after 7 years (and transitions old ones to a cheaper storage class).
Listing:   always paginate; never assume one page.`,
        },
      ],
      explanation:
        'Because S3 can only list by prefix, the key layout is the index. Decide the dominant question first, and keep a database for the rest.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A document store on S3 against the local emulator: idempotent bucket creation, put and get with content type, existence checks, paginated listing by prefix, batch deletion and pre-signed download URLs.',
    minutes: 50,
    steps: [
      'Start the emulator (see above), then run `./lab aws-s3`. The tests create a throwaway bucket, so they never touch anything else. If the emulator is down the first test says so.',
      '`createBucketIfMissing()` must not fail when the bucket already exists. `put` stores UTF-8 text with a content type; `get` returns empty (not an exception) for a missing key; `exists` and `contentType` use a HEAD request.',
      '`list(prefix)` is the paging exercise: the test uses a page size of 10 with 25 keys. `deletePrefix` returns how many keys it deleted and uses `deleteObjects` in batches of at most 1,000.',
      '`presignedGetUrl(key, lifetime)` uses `Aws.presigner()`. The test downloads the object through the URL with a plain HTTP client that has no AWS credentials.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'A report lists a customer\'s invoices as below. It works in testing with 20 files but misses invoices in production. What is wrong?',
      [
        'The prefix should end with a slash',
        'It reads only the first page',
        'listObjectsV2 cannot filter by prefix',
        'The bucket must be listed in sorted order',
      ],
      1,
      'ListObjectsV2 returns at most 1,000 keys per response. The code must follow the continuation token until isTruncated is false, or it silently drops everything past the first page.',
      `List<S3Object> invoices = s3.listObjectsV2(
        b -> b.bucket("acme-invoices").prefix("cust-42/")).contents();`,
    ),
    q(
      'Which is better',
      'Users upload 20 MB videos from mobile networks. Which design keeps your servers cheapest?',
      [
        'Upload to the API, which stores to S3',
        'Upload directly with a pre-signed URL',
        'Make the bucket publicly writable',
        'Give each phone long-lived AWS keys',
      ],
      1,
      'A pre-signed URL lets the client send bytes straight to S3, so your servers handle only a small authorisation request. A public bucket or shared keys would be unsafe.',
    ),
    q(
      'Predict the output',
      'A bucket holds the keys "a/1.txt", "a/2.txt" and "ab/3.txt". How many keys does a listing with the prefix "a/" return?',
      ['1', '2', '3', 'It depends on the folder'],
      1,
      'Prefix matching is plain string matching: "a/1.txt" and "a/2.txt" start with "a/", but "ab/3.txt" does not. There are no real folders, only key strings.',
    ),
    q(
      undefined,
      'How do you rename an object in S3?',
      [
        'Call rename on the object',
        'Copy to the new key, then delete',
        'Edit the key in its metadata',
        'Move it between two buckets',
      ],
      1,
      'S3 objects are immutable and keys are not editable. A rename is a copy to the new key followed by deletion of the old one, which is not atomic.',
    ),
    q(
      undefined,
      'What does passing the emulator\'s tests tell you about your production IAM policy?',
      [
        'It proves the policy is correct',
        'Nothing, permissions are not enforced',
        'It proves the policy is too strict',
        'It proves the bucket is private',
      ],
      1,
      'The emulator does not enforce real IAM permissions, so green tests show that your code and API usage work, not that a real role may perform them. Verify permissions against a real account.',
    ),
  ],
  recall: [
    {
      prompt: 'How do you point AWS code at the local emulator and what are its limits?',
      answer:
        'Override the endpoint (http://localhost:4566) with dummy credentials and region us-east-1 (path-style addressing for S3) in one factory class or through AWS_ENDPOINT_URL; the SDK code is otherwise identical. Limits: it does not enforce real IAM, limits or durability and keeps data in memory, so it proves logic, not production behaviour; test against real AWS before production.',
    },
    {
      prompt: 'Explain S3\'s key model and listing behaviour.',
      answer:
        'Objects live under flat string keys in a bucket; folders are just prefixes, with no rename (copy then delete) or append. Listing is by prefix and paged at 1,000 keys, so follow the continuation token; DeleteObjects removes up to 1,000 keys per call. Design key names around the listing and expiry you will need.',
    },
    {
      prompt: 'How do pre-signed URLs work and what must you watch for?',
      answer:
        'Your service, holding credentials, signs a URL for one operation on one key with an expiry; the client uses it over plain HTTP, so bytes bypass your servers. The URL is a bearer secret until it expires: keep it short-lived, authorise before signing, choose the key yourself and constrain uploads (type and size), and never log it.',
    },
  ],
};
