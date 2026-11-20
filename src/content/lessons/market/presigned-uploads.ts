import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const presignedUploads: LessonSource = {
  id: 'mk-presigned-uploads',
  title: 'Product images: presigned uploads, object storage, verification and cleanup',
  level: 'Advanced',
  summary:
    'Let sellers upload photos without the bytes passing through your servers: how a presigned URL grants one exact action for a few minutes, why you still verify what actually arrived, how to avoid orphaned files, and how a CDN serves them.',
  objectives: [
    'Explain why uploads should go straight to object storage and what a presigned URL is',
    'Generate a presigned PUT URL for a server-chosen key, with a signed content type and length',
    'Verify the uploaded object before trusting it, and delete and reject what does not match',
    'Design cleanup for abandoned uploads, and serve images through a CDN with immutable keys',
  ],
  sections: [
    {
      heading: 'Do not carry the bytes yourself',
      paragraphs: [
        'The obvious way to upload a photo is a form that posts the file to your API, which stores it. It works for a demo and has three problems at scale. Every byte passes through your application servers, so ten sellers uploading 5 MB photos tie up connections and memory for as long as their slow mobile networks take. You must buffer or stream large bodies safely, and a slow client holds a goroutine and a file descriptor for the whole transfer. And your servers become the bandwidth bottleneck for something an object store does better.',
        'The better design uses **object storage** (Amazon S3 or any compatible service) and lets the browser send the file **directly** to it. But the bucket must not be open to the world, so how does the browser get permission? Through a **presigned URL**: your server, which holds the storage credentials, computes a URL for **one exact request** (this bucket, this key, the PUT method, this content type, valid for ten minutes) and signs it. The signature proves to the storage service that someone authorised to write that object created the URL. Anyone holding the URL can perform exactly that one action until it expires, and nothing else.',
        'The flow has three steps. The browser asks your API: "I want to upload a PNG of 480 KB for product 7". Your API checks the seller owns the product, validates the type and size, records a **pending upload**, and returns the presigned URL. The browser **PUTs the file straight to storage**. Then the browser tells your API "done", and the API **verifies the object** before marking the image ready. Your servers handle a few small JSON requests, never the megabytes.',
      ],
    },
    {
      heading: 'Starting an upload: decisions the server must keep',
      paragraphs: [
        'The server stays in charge of every decision that matters. **It picks the object key**: `products/<product id>/<random uuid>.png`. A key chosen by the client invites path tricks and lets one seller overwrite another\'s file, so the client never supplies even part of it. **It validates the content type** against a short allow-list (JPEG, PNG, WebP) and maps it to the extension, so a seller cannot upload an executable or an HTML page that would be served from your domain. **It validates the declared size** against a maximum (5 MB here) before signing anything, so an oversized request never gets a URL at all.',
        '**It checks ownership**: only the seller of the product may upload images for it, and "not yours" looks the same as "does not exist" (a 404), as everywhere else in the API. And it **records the intent first**: a `product_images` row with status `pending`, the key, the declared type and size. That row is what later lets the server verify the upload, and what lets a cleanup job find uploads that never finished.',
        'The URL itself is signed over the method, the key, the `Content-Type` and the `Content-Length` header, with a short expiry. Keep the lifetime short (minutes), because a leaked URL is a write permission until it expires. Return the headers the browser must send along with it (at least `Content-Type`), since the signature covers them and a mismatch is rejected.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/files/files.go',
          code: `// The key is chosen by the SERVER, never by the client: no path tricks, no overwriting another seller's file.
key := fmt.Sprintf("products/%s/%s.%s", productID, uuid.NewString(), ext)
// ...insert a pending product_images row with the key, content type and declared size...
req, err := s.Presign.PresignPutObject(ctx, &s3.PutObjectInput{
	Bucket: aws.String(s.Bucket), Key: aws.String(key),
	ContentType: aws.String(contentType), ContentLength: aws.Int64(size),
}, s3.WithPresignExpires(s.TTL))
if err != nil {
	return Upload{}, err
}
return Upload{ID: id, URL: req.URL, Method: req.Method, Headers: map[string]string{"Content-Type": contentType}}, nil`,
        },
      ],
      walkthrough: {
        title: 'One image from request to ready',
        steps: [
          'The seller\'s page calls `POST /products/7/images` with `{content_type: "image/png", size_bytes: 480000}`. The API checks the role (seller), then that product 7 belongs to this seller.',
          'It validates the type against the allow-list and the size against 5 MB, inserts a `pending` row with a server-chosen key, and returns a presigned PUT URL valid for ten minutes.',
          'The browser sends `PUT <url>` with the file and the `Content-Type` header **directly to the storage service**. Our servers are not involved.',
          'The browser calls `POST /uploads/<id>/complete`. The API loads the pending row and asks storage for the object\'s metadata (`HeadObject`): its real size and content type.',
          'If both match the declaration, the row becomes `ready`. If the object is missing the API answers 409; if it differs, the object is **deleted**, the row becomes `rejected`, and the API answers 422.',
        ],
      },
    },
    {
      heading: 'Never trust the upload: verify, then clean up',
      paragraphs: [
        'A signed URL narrows what a client can do, but you must not rely on it alone. We tested what happens when a client lies: the URL was signed for a 10 byte object and the client uploaded **4,000 bytes** to it. The storage emulator accepted the upload with a **200**. (Real S3 enforces a signed `Content-Length` and rejects the mismatch, but emulators and other S3-compatible stores differ, and you should not build your safety on a behaviour you have not checked.) The `Complete` step caught it anyway: it asked the storage for the object\'s true length, found it exceeded the limit, **deleted the object**, marked the row `rejected` and returned an error. The image never became `ready`, so it was never shown.',
        'For hard limits enforced by the storage service itself, use a **presigned POST** with a policy (`content-length-range`, a required `Content-Type`), which the service checks before accepting any byte. Also scan what you accept: validate the file is really an image (decode the header), strip metadata such as GPS coordinates, and re-encode to the sizes you serve; do this in a background job, and never serve the original upload directly. Treat user uploads as **untrusted input** even after verification.',
        'Uploads leave debris. A buyer closes the tab after the URL was issued, a seller gets the URL and never uploads, or the object arrives and the "complete" call never does. A **cleanup job** deletes `pending` and `rejected` rows older than an hour together with any object they left in storage (the test backdates a row and confirms that only the stale one is removed). Add a bucket **lifecycle rule** as a second line of defence, expiring anything under a `tmp/` prefix after a day.',
        'Finally, serve the images through a **CDN**. Put the bucket behind a CloudFront-style cache so browsers fetch from a nearby edge. Because every upload gets a **new random key**, an image URL never changes its content, so it can be cached for a year with `Cache-Control: public, max-age=31536000, immutable`; replacing a photo means a new key, and the old URL simply stops being referenced. This is the same reason deploys use hashed asset names.',
      ],
      callout: {
        tone: 'warn',
        title: 'Presigned URLs are bearer tokens',
        body: 'Anyone who sees the URL can use it until it expires, and URLs end up in logs, browser history and error reports. Keep expiries to minutes, never reuse a key, restrict the bucket\'s CORS rules to your own origins, and never presign a URL with write access to a prefix that is also publicly readable.',
      },
    },
  ],
  takeaways: [
    'Send files directly to object storage with presigned URLs so your servers handle small JSON requests, not megabytes.',
    'The server chooses the key, allow-lists the content type, caps the size, checks ownership and records a pending row before it signs anything.',
    'Never trust the upload: the complete step asks storage for the real size and type, deletes a mismatch and rejects it (a signed length was not enforced by our emulator).',
    'Use presigned POST policies for hard limits in the storage service, and validate, strip and re-encode images in a background job.',
    'Clean up pending and rejected uploads with a job and a lifecycle rule, and serve immutable random keys through a CDN.',
  ],
  recall: [
    {
      prompt: 'What does a presigned URL grant?',
      answer: 'The holder can perform exactly one request (one method on one object, with the signed headers) until the URL expires. It is a bearer token, so keep it short-lived.',
    },
    {
      prompt: 'Why must the server choose the object key?',
      answer: 'A client-chosen key allows path tricks and lets one user overwrite another\'s file. A server-generated random key under a product prefix prevents both.',
    },
    {
      prompt: 'Why call HeadObject in the complete step?',
      answer: 'Because the client says it uploaded, but only storage knows what arrived. Checking the real size and type catches an oversized or wrong-type object even if the signature did not enforce it.',
    },
    {
      prompt: 'Why is it safe to cache image URLs for a year?',
      answer: 'Every upload gets a new random key, so the content at a URL never changes; replacing a photo creates a new URL.',
    },
  ],
  exercises: [
    {
      title: 'Magic-number check before an image becomes ready',
      prompt:
        'Extend `Complete` so that, after the size and type match, it also downloads the **first 16 bytes** of the object (`GetObject` with `Range: bytes=0-15`) and checks the **magic number** against the declared type (PNG starts with `89 50 4E 47`, JPEG with `FF D8 FF`, WebP with `RIFF....WEBP`). A file declared `image/png` that starts with `<html>` must be deleted and rejected. Write a table-driven test for the signature function, and an integration test uploading HTML declared as PNG.',
      hints: [
        'Write a pure function `matchesType(contentType string, head []byte) bool` so the test needs no storage.',
        'A ranged read is `Range: aws.String("bytes=0-15")`; read the body fully and close it.',
        'On a mismatch, run the same reject path as for a size mismatch: delete the object, set status `rejected`, return `ErrRejected`.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/files/magic.go',
          code: `// matchesType checks the first bytes of a file against the content type it was declared as.
func matchesType(contentType string, head []byte) bool {
	switch contentType {
	case "image/png":
		return bytes.HasPrefix(head, []byte{0x89, 'P', 'N', 'G'})
	case "image/jpeg":
		return bytes.HasPrefix(head, []byte{0xFF, 0xD8, 0xFF})
	case "image/webp":
		return len(head) >= 12 && string(head[0:4]) == "RIFF" && string(head[8:12]) == "WEBP"
	}
	return false
}`,
        },
      ],
      explanation:
        'The Content-Type is just a label the client chose. The first bytes are what the file actually is, so checking them stops an HTML or script file being stored under an image name and then served from your domain.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'Image uploads in your marketplace: a start endpoint returning a presigned PUT URL for a server-chosen key, a complete endpoint that verifies the object with HeadObject, rejection and deletion of mismatches, and a cleanup job for stale uploads, tested against an S3-compatible emulator.',
    minutes: 110,
    steps: [
      'Create the `product_images` table and `Store.Start` with the allow-list, size cap, ownership check, server-chosen key and `PresignPutObject`.',
      'Write `Complete` using `HeadObject`; test the happy path, completing before uploading (409), and another seller completing (404).',
      'Upload 4,000 bytes against a URL signed for 10 and show `Complete` rejects and deletes the object; then add the magic-number check from the exercise.',
      'Write `CleanupStale`, backdate a row in the test, and prove only the stale pending upload is removed; document the CDN cache headers you would set.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why does the browser upload to object storage directly instead of through the API?',
      [
        'The API cannot read request bodies larger than one kilobyte',
        'Your servers avoid carrying every byte of every large upload',
        'Object storage refuses uploads that pass through any proxy',
        'Presigned URLs encrypt the file so that no one else can read it',
      ],
      1,
      'Direct upload keeps megabytes and slow connections off your application servers, which then only handle small JSON calls.',
    ),
    q(
      undefined,
      'Who should choose the object key for an upload?',
      [
        'The client, so that it can name the file as it wishes',
        'The server, using a random id under a product prefix',
        'The storage service, after the file has been uploaded',
        'The CDN, so that every edge location uses the same key',
      ],
      1,
      'A server-chosen random key prevents path tricks and overwriting another seller\'s file.',
    ),
    q(
      undefined,
      'A client uploads 4,000 bytes to a URL signed for 10 bytes and the storage answers 200. What protects you?',
      [
        'The signature, which always rejects any mismatched length',
        'The complete step, which checks the real size and deletes it',
        'The CDN, which refuses to cache objects that are too large',
        'The browser, which stops files bigger than the declared size',
      ],
      1,
      'Do not rely on the signature alone. Verifying the real object in the complete step catches and removes the mismatch.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this upload design?',
      [
        'The key contains the product id as a path prefix of the object',
        'The client supplies the filename that becomes part of the key',
        'The upload URL expires after only ten minutes of being issued',
        'The size limit is checked before the presigned URL is created',
      ],
      1,
      'A client-supplied name can contain ../ or collide with another file. The server should generate the whole key.',
      `func start(w http.ResponseWriter, r *http.Request) {
	var in struct{ Filename, ContentType string }
	json.NewDecoder(r.Body).Decode(&in)
	key := "products/" + productID + "/" + in.Filename // from the client
	url, _ := presign.PresignPutObject(ctx, &s3.PutObjectInput{Bucket: &bucket, Key: &key})
	json.NewEncoder(w).Encode(url)
}`,
    ),
    q(
      undefined,
      'A buyer opens an upload and never finishes. What stops these half-done uploads piling up?',
      [
        'A cleanup job and a bucket lifecycle rule remove stale ones',
        'The presigned URL deletes its own object when it expires',
        'The browser sends a delete request when the tab is closed',
        'The CDN removes any object that has no cache hits at all',
      ],
      0,
      'Pending rows and their objects are removed after a short age, with a lifecycle rule as a second safety net.',
    ),
    q(
      undefined,
      'Why can image URLs be cached for a year with the immutable directive?',
      [
        'Each upload gets a new random key, so a URL\'s content never changes',
        'Browsers ignore cache headers on any image for reasons of safety',
        'The CDN revalidates every request against the storage service',
        'Storage services never allow an object to be replaced at all',
      ],
      0,
      'Replacing a photo means a new key and a new URL, so the old URL\'s content is permanent.',
    ),
  ],
};
