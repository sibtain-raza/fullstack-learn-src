import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const blobStorageUploads: LessonSource = {
  id: 'blob-storage-uploads',
  title: 'Blob storage, large uploads and downloads: presigned URLs, chunking and dedup',
  level: 'Intermediate',
  summary:
    'How a system stores and moves large files: why files live in object storage and metadata in a database, presigned URLs that keep bytes off your servers, multipart and resumable uploads, checksums and content-hash deduplication, asynchronous processing, and serving through a CDN. The groundwork for Dropbox, YouTube and any upload feature.',
  objectives: [
    'Explain why files go to object storage and only their metadata to the database',
    'Design an upload flow with presigned URLs, multipart chunks and a completion step',
    'Make uploads resumable and verifiable with checksums, and deduplicate by content hash',
    'Describe the download path through a CDN and the asynchronous processing after upload',
  ],
  sections: [
    {
      heading: 'Files are not rows: object storage plus a metadata table',
      paragraphs: [
        'A relational database is built for small, structured rows that are queried, joined and updated. A 200 MB video or a 5 MB photo is the opposite: large, immutable, read whole, and never queried by content. Putting files in database columns bloats the database, slows backups and replication, and spends expensive transactional storage on cold bytes. The standard design splits the problem in two. The **bytes** go to **object storage** (Amazon S3, Google Cloud Storage, Azure Blob), which is cheap, practically unlimited, replicated across zones, and addressed by a bucket and a key. The **facts about the bytes** go to a database table: `file(id, owner_id, name, size, content_type, checksum, storage_key, status, created_at)`. The row is small and queryable, and it points at the object by key.',
        'Object stores trade features for scale and durability. They give you `PUT`, `GET`, `DELETE`, listing by prefix and **very high durability** (S3 advertises eleven nines), but no in-place edits (you replace the whole object), no real directories (a "folder" is just a key prefix such as `users/42/photos/`), and no transactions across objects. That is the right trade for files. Keys should not leak meaning or concentrate load: use an opaque id (`files/9f3c.../original`) instead of the user-supplied file name, which can contain odd characters and collide, and store the original name in the metadata row.',
        'Security follows from the split. Buckets are **private by default**, and access is granted per request, either by your service (which checks the user\'s permissions in your database first) or by a short-lived signed URL. Public buckets are a classic source of data leaks. Encrypt at rest (the store does this) and in transit (HTTPS), and for sensitive content consider per-tenant keys. The AWS lessons in this path showed S3 and presigned URLs against the local emulator; this lesson is about how to design the whole flow around them.',
      ],
    },
    {
      heading: 'Uploading: presigned URLs, multipart and resumable transfers',
      paragraphs: [
        'The naive upload sends the file to your API server, which then forwards it to storage. Every byte crosses your application tier twice, ties up a thread or connection for the whole transfer, and makes your servers the bottleneck for bandwidth. The better design uses a **presigned URL**: the client asks your API "I want to upload `photo.jpg`, 4 MB, `image/jpeg`", your service checks permissions and quota, creates a `file` row with status `PENDING`, and asks the storage SDK for a URL signed with a short expiry (for example 15 minutes) that allows exactly one `PUT` to one key. The client uploads **directly to storage** with that URL. Your servers handle a tiny JSON request instead of gigabytes. You can bind conditions into the signature, such as the exact content type and a maximum size, so the URL cannot be abused for something else.',
        'Large files need **multipart (chunked) upload**. A single 5 GB `PUT` fails if the connection drops at 4.9 GB and restarts from zero. In a multipart upload the client (or your service) initiates the upload and receives an upload id, uploads the file as parts (S3 allows parts of 5 MB to 5 GB, up to 10,000 parts), each with its own presigned URL, and then calls **complete** with the list of part numbers and ETags. Parts can be sent **in parallel**, a failed part is **retried alone**, and the upload is **resumable**: the client asks which parts exist (`ListParts`) and sends only the missing ones, even after a restart or across devices. Abandoned multipart uploads keep costing storage, so add a **lifecycle rule** that aborts incomplete uploads after a few days.',
        'Integrity and trust come from **checksums**. The client computes a hash (SHA-256) of the file or of each part and sends it; the storage verifies the bytes it received against it (S3 supports checksum headers), so corruption in transit is detected. Your metadata row stores the checksum. Do not trust the client for facts like the content type or size: after upload, a processor should **verify** them from the real bytes, since a file named `.jpg` may be an executable. And the **completion step** matters: the file row should move from `PENDING` to `UPLOADED` only when storage confirms the object exists, using either the client calling your `complete` endpoint (which checks the object with a `HEAD` request) or, more robustly, an **event from the storage** (S3 event notification to a queue) that your service consumes. Do not rely on the client\'s word alone, and do not expose a file to other users until the status is final.',
        'Resumable uploads for browsers and mobile networks follow the same idea at the protocol level: the **tus** open protocol and Google\'s resumable upload API let a client query how many bytes the server has and continue from the offset. Whichever you pick, the design questions are the same: where is the progress state kept, how long does an incomplete upload live, and who cleans it up.',
      ],
      code: [
        {
          lang: 'java',
          file: 'UploadService.java',
          code: `@Service
class UploadService {
  private final S3Presigner presigner;
  private final S3Client s3;
  private final FileRepository files;
  private final String bucket;
  UploadService(S3Presigner presigner, S3Client s3, FileRepository files, @Value("\${app.bucket}") String bucket) {
    this.presigner = presigner; this.s3 = s3; this.files = files; this.bucket = bucket;
  }

  /** Step 1: authorise, record a PENDING row, and hand the client a short-lived URL for one exact PUT. */
  UploadTicket start(long userId, String filename, String contentType, long size) {
    if (size > 5L * 1024 * 1024 * 1024) throw new IllegalArgumentException("Too large");
    if (!ALLOWED_TYPES.contains(contentType)) throw new IllegalArgumentException("Type not allowed");
    String key = "files/" + UUID.randomUUID() + "/original";            // opaque key, not the user's file name
    FileRecord rec = files.save(FileRecord.pending(userId, filename, contentType, size, key));

    PutObjectRequest put = PutObjectRequest.builder()
        .bucket(bucket).key(key).contentType(contentType).contentLength(size).build();   // bound into the signature
    String url = presigner.presignPutObject(r -> r.signatureDuration(Duration.ofMinutes(15)).putObjectRequest(put))
        .url().toString();
    return new UploadTicket(rec.id(), url);                              // bytes go straight to storage
  }

  /** Step 2: do not trust the client. Confirm that the object exists and matches, then publish it. */
  void complete(long userId, long fileId) {
    FileRecord rec = files.findOwned(fileId, userId).orElseThrow();
    HeadObjectResponse head = s3.headObject(b -> b.bucket(bucket).key(rec.storageKey()));   // 404 if missing
    if (head.contentLength() != rec.size()) throw new IllegalStateException("Size mismatch");
    files.markUploaded(fileId);                                           // PENDING -> UPLOADED, then enqueue processing
  }
}`,
        },
      ],
      walkthrough: {
        title: 'Uploading a 2 GB video over a flaky connection',
        steps: [
          'The client calls `POST /files` with the name, size (2 GB) and type. The API checks the user\'s quota, creates a `file` row with status `PENDING`, calls the storage SDK to **initiate a multipart upload**, and stores the returned upload id on the row.',
          'The API returns presigned URLs for each of 200 parts of 10 MB, each valid for an hour. Your servers have done a few milliseconds of work and will see none of the video bytes.',
          'The client uploads **8 parts in parallel**, computing a SHA-256 for each part and sending it in a header. Storage verifies each part against its checksum and returns an ETag. The client stores the part numbers and ETags locally.',
          'At part 117 the Wi-Fi drops and the app is closed. Later the user reopens it. The client asks `GET /files/{id}/parts`, which calls `ListParts`, and learns that parts 1 to 116 exist. It uploads only parts 117 to 200, **resuming** instead of restarting.',
          'The client calls `POST /files/{id}/complete` with all part numbers and ETags. The API calls the storage **complete** operation, then verifies the object with `HEAD` (size matches), moves the row to `UPLOADED`, and publishes a `FileUploaded` event.',
          'A worker consumes the event: it scans for malware, extracts metadata, and starts **transcoding** into several resolutions. When they finish, the row becomes `READY` and the owner is notified. A lifecycle rule aborts any multipart upload that is still incomplete after three days.',
        ],
      },
    },
    {
      heading: 'Deduplication, processing and downloads through a CDN',
      paragraphs: [
        'When many users store the same file, **deduplication** saves storage. Compute the **content hash** (SHA-256) of the file and use it as the identity of the bytes: store the object under `blobs/<hash>`, and keep a reference count or a table of `(file_id, hash)`. Before uploading, the client may send the hash first and ask "do you already have this?"; if so, the server just creates a metadata row that points to the existing blob, and the upload is **skipped entirely** (Dropbox-style instant uploads). Splitting large files into fixed or content-defined chunks and hashing each chunk gives deduplication and efficient sync of edited files, because only changed chunks transfer. The costs are hashing time on the client, reference counting and safe garbage collection (never delete a blob while any row refers to it), and a privacy subtlety: telling a user "that file already exists" can reveal that someone else has it, so deduplicate within a user or tenant, or require proof of possession.',
        '**Processing** happens asynchronously, after upload, because it is slow and can fail: virus scanning, image thumbnails, video transcoding, text extraction. The pattern is an event (storage notification or your own `FileUploaded` message) onto a queue, workers that consume it and write derived files to storage under their own keys, and a status field the UI polls or receives by push. Make the workers **idempotent** (the same event may arrive twice), use a dead-letter queue for failures, and keep the original so derived versions can be regenerated when requirements change. This is the same queue-and-worker shape as the notification system.',
        '**Downloads** repeat the presigned idea in reverse. For private files, the API checks permission and returns a short-lived signed GET URL, or a CDN-signed URL, and the client downloads straight from storage or the **CDN**. For public or widely shared content, put a CDN (CloudFront, Cloudflare) in front of the bucket: popular files are cached at edge locations near users, so latency drops and the origin sees a small fraction of the traffic. Set `Cache-Control` sensibly, and use **content-addressed or versioned keys** (the hash or a version in the path) so that a changed file has a new URL and never needs cache invalidation. Large video is delivered as small **segments** with adaptive bitrate (HLS or DASH), so playback can start quickly and switch quality as the network changes, and range requests allow resuming a download.',
        'For an interview, the checklist is short. State that bytes go to object storage and metadata to a database. Use presigned URLs so servers are not in the data path. Use multipart for large files, with parallel, resumable parts and a lifecycle cleanup. Verify with checksums and a completion step that does not trust the client. Process asynchronously with idempotent workers. Serve through a CDN with versioned URLs. And mention the cost levers: storage tiering to cheaper classes for old files, and deleting derived data you can regenerate.',
      ],
      code: [
        {
          lang: 'sql',
          file: 'files.sql',
          code: `-- Metadata lives in the database; bytes live in object storage under storage_key / blobs/<hash>
CREATE TABLE blob (
  hash        char(64) PRIMARY KEY,         -- SHA-256 of the bytes: the identity of the content
  size        bigint NOT NULL,
  storage_key text   NOT NULL,              -- blobs/<hash>
  ref_count   integer NOT NULL DEFAULT 0    -- delete the object only when this reaches 0
);

CREATE TABLE file (
  id          bigserial PRIMARY KEY,
  owner_id    bigint NOT NULL,
  name        text   NOT NULL,              -- the user's name for it; never used as a storage key
  content_type text  NOT NULL,
  blob_hash   char(64) REFERENCES blob(hash),
  status      text   NOT NULL,              -- PENDING, UPLOADED, SCANNED, READY, REJECTED
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX file_owner_idx ON file (owner_id, created_at DESC);

-- Instant upload: the client sends the hash first. If the blob exists, just add a reference.
INSERT INTO file (owner_id, name, content_type, blob_hash, status)
SELECT 42, 'holiday.mp4', 'video/mp4', b.hash, 'READY' FROM blob b WHERE b.hash = :hash;
UPDATE blob SET ref_count = ref_count + 1 WHERE hash = :hash;`,
        },
      ],
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Amazon S3 documentation on [multipart upload](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html), [presigned URLs](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html) and [checksums](https://docs.aws.amazon.com/AmazonS3/latest/userguide/checking-object-integrity.html) is the reference for this lesson, and the [tus protocol](https://tus.io/protocols/resumable-upload) specifies resumable uploads. Dropbox\'s engineering posts on its sync engine and block-level deduplication explain chunking at scale, and the AWS lesson earlier in this path has runnable S3 code against a local emulator. Check each link; they are cited from memory.',
      ],
    },
  ],
  takeaways: [
    'Store bytes in object storage and metadata in a database; the row points to the object by an opaque key.',
    'Presigned URLs let clients upload and download directly, keeping large transfers off your servers.',
    'Multipart uploads give parallelism, per-part retry and resumability; add a lifecycle rule for abandoned uploads.',
    'Verify with checksums and a server-side completion step; never trust client-declared type or size.',
    'Deduplicate by content hash with reference counting, and be careful with what a "file exists" answer reveals.',
    'Process files asynchronously with idempotent workers, and serve through a CDN using versioned or content-addressed URLs.',
  ],
  recall: [
    {
      prompt: 'Why not store large files in the database?',
      answer: 'They bloat storage, backups and replication and waste transactional capacity on cold bytes. Object storage is cheaper, more durable and scales, so the database keeps only the metadata and a key.',
    },
    {
      prompt: 'What does a presigned URL achieve, and what should it be limited by?',
      answer: 'It lets the client talk directly to storage without credentials, keeping bytes off your servers. Limit it by a short expiry, one key, one method and, where possible, the content type and size.',
    },
    {
      prompt: 'How does multipart upload make a 5 GB transfer resumable?',
      answer: 'The file is sent as numbered parts. Parts can be uploaded in parallel and retried alone, and after an interruption the client lists existing parts and uploads only the missing ones before calling complete.',
    },
    {
      prompt: 'Why must the completion step not trust the client?',
      answer: 'The client may lie about success, type or size. The server verifies that the object exists and matches (HEAD, checksum, or a storage event) before marking the file ready.',
    },
    {
      prompt: 'How does content-hash deduplication work, and what are its costs?',
      answer: 'Bytes are stored under their hash and rows reference them with a count, so an existing hash means the upload is skipped. Costs: hashing time, reference counting and safe garbage collection, and a privacy leak if "already exists" is revealed across users.',
    },
  ],
  exercises: [
    {
      title: 'Design a Dropbox-style upload and sync path',
      prompt:
        'Users upload files up to 10 GB from phones and laptops, edit them later, and expect that re-uploading an unchanged file is instant. (1) List the components and the data model. (2) Describe the upload flow with chunks, checksums and resumption. (3) Explain how an edit to a 10 GB file avoids re-uploading everything. (4) Describe how a file is shared by link and how download is made fast. (5) Name what you must clean up and the cost levers.',
      hints: [
        'Chunk the file and hash each chunk; the file is a list of chunk hashes.',
        'Before uploading, the client asks the server which chunk hashes it already has.',
        'Sharing needs a permission check and a signed, expiring URL; fast download needs a CDN.',
        'Cleanup involves incomplete uploads and chunks with a reference count of zero.',
      ],
      solution: [
        {
          lang: 'markdown',
          file: 'dropbox-design.md',
          code: `Components: API (auth, metadata, quotas), metadata DB (files, file_versions, chunk lists), object storage (chunks by hash),
queue + workers (scan, thumbnails), CDN for downloads, notification channel for sync.

Data model: file(id, owner, name, current_version) ; version(file_id, n, size, created_at) ; version_chunk(version, idx, chunk_hash)
chunk(hash PK, size, storage_key, ref_count).

Upload: client splits the file into ~4 MB chunks, hashes each with SHA-256, sends the list of hashes. Server replies with the hashes it
does NOT have. The client uploads only those, each via a presigned PUT with the checksum bound. When all chunks exist the client calls
commit(file, chunk_hash list); the server verifies each chunk with HEAD, writes a new version, increments ref_count, and publishes an event.
Resume: the client asks again which hashes are missing and continues.

Edit of a 10 GB file: only chunks whose hash changed are new, so a small edit uploads a few MB. A new version row points to mostly
the same chunk hashes. Content-defined chunking avoids shifting every chunk when bytes are inserted near the start.

Sharing: create a share link with a random token and permissions in the DB; on open, check it, then redirect to a short-lived signed CDN URL
(range requests allowed). Popular files are served from the edge.

Cleanup and cost: abort incomplete uploads by lifecycle rule; garbage-collect chunks with ref_count = 0 after a grace period;
move old versions to a cheaper storage class; cap version history.`,
        },
      ],
      explanation:
        'A file becomes a list of content-addressed chunks, which gives instant re-upload, resumption and cheap edits from the same mechanism. Presigned URLs keep servers out of the data path, a verified commit step publishes only complete versions, and reference counting with a grace period makes deletion safe.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A Spring Boot upload service on the local S3 emulator with presigned PUT URLs, a verified completion step, a multipart upload that resumes after a deliberate failure, and a hash-based instant upload.',
    minutes: 60,
    steps: [
      'Start the emulator and create a private bucket. Implement `start` and `complete` from the lesson, and upload a file with `curl --upload-file` to the presigned URL. Confirm that the row moves from PENDING to UPLOADED and that an expired URL is refused.',
      'Try to upload a file of a different size and content type than you declared and show that the signature or the completion check rejects it.',
      'Implement a multipart upload of a 50 MB file in 5 MB parts. Kill the client after part 4, call `ListParts`, resume with the missing parts and complete it.',
      'Add the `blob` table and the hash-first endpoint. Upload the same file twice and show that the second request creates no new object and increments `ref_count`.',
      'Add a lifecycle rule that aborts incomplete multipart uploads after one day and write down what it would save at 10,000 abandoned uploads.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'Users upload 1 GB videos. Which upload design scales best?',
      [
        'The client uploads directly to object storage using a presigned URL',
        'The client uploads to the API server, which forwards the bytes onward',
        'The client sends the video to the database as a binary column value',
        'The client emails the video to a mailbox that a worker reads later',
      ],
      0,
      'A presigned URL keeps the large transfer between the client and storage, so your servers handle only small requests. Proxying through the API doubles the bandwidth and ties up connections.',
    ),
    q(
      'Predict the output',
      'A multipart upload of 200 parts failed after part 116 was stored. What should the resuming client do?',
      [
        'List the stored parts and upload only parts 117 to 200',
        'Abort the upload and start again from part 1 for safety',
        'Upload all 200 parts again because ETags expire after a failure',
        'Call complete immediately, since 116 parts are enough to finish',
      ],
      0,
      'Multipart upload lets the client ask which parts exist and continue with the missing ones, which is what makes large uploads resumable. Completing early would produce a truncated file.',
      `GET /files/9/parts  ->  parts 1..116 present\n// next: ?`,
    ),
    q(
      undefined,
      'Why should the file record move to UPLOADED only after the server checks storage?',
      [
        'The client may be wrong or dishonest about success, type or size',
        'Object storage deletes unverified files after a short time delay',
        'The database cannot store a status value that came from a client',
        'Presigned URLs stop working until the server has marked the file',
      ],
      0,
      'Clients cannot be trusted for facts like completion, content type or size. The server confirms with a HEAD request, a checksum or a storage event before exposing the file.',
    ),
    q(
      'Spot the bug',
      'A user uploads `../../etc/passwd.jpg` and later uploads another file with the same name that overwrites the first. What went wrong?',
      [
        'The user-supplied file name was used as the storage key',
        'The object store does not allow file names with slashes in them',
        'The bucket was missing a lifecycle rule for incomplete uploads',
        'The presigned URL was valid for longer than fifteen minutes',
      ],
      0,
      'User-controlled names can collide, overwrite and contain odd characters. Use an opaque generated key for storage and keep the original name in the metadata row.',
      `String key = "uploads/" + request.getFilename();\nurl = presigner.presignPutObject(... key ...);`,
    ),
    q(
      undefined,
      'Two users upload the same file. With content-hash deduplication, what does the second upload do?',
      [
        'Adds a reference to the existing blob and skips transferring the bytes',
        'Stores a second copy because every user needs an independent object',
        'Replaces the first user\'s object with the newer upload immediately',
        'Fails with an error because a blob with that hash already exists',
      ],
      0,
      'The hash identifies the content, so an existing blob needs only a new metadata reference and a higher reference count. Deletion must wait until the count reaches zero.',
    ),
    q(
      undefined,
      'A popular image is updated in place at the same URL, but users keep seeing the old version from the CDN. What is the best fix?',
      [
        'Use a versioned or content-hash URL so a change gets a new address',
        'Disable the CDN for this image so every request reaches the origin',
        'Ask users to clear their browser cache whenever the image changes',
        'Set a one-year Cache-Control and wait for the entries to expire',
      ],
      0,
      'Versioned or content-addressed URLs make every change a new cache key, so there is no invalidation problem and the file can be cached for a very long time.',
    ),
  ],
};
