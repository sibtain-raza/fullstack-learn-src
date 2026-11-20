import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const webhooksSignatures: LessonSource = {
  id: 'mk-webhooks-signatures',
  title: 'Receiving webhooks: HMAC signatures, replay protection and idempotent handling',
  level: 'Advanced',
  summary:
    'The provider tells you what happened by calling your server. Verify that the call is genuine with an HMAC over the raw body and a timestamp, refuse replays, acknowledge quickly, and make processing idempotent because every provider delivers events more than once.',
  objectives: [
    'Explain why a webhook endpoint needs a signature and what the signature proves',
    'Verify an HMAC-SHA256 signature over the raw body, in constant time, with a timestamp window',
    'Make webhook processing idempotent against duplicate and out-of-order deliveries',
    'Respond with the right status codes so the provider retries what it should',
  ],
  sections: [
    {
      heading: 'An open door that anyone can knock on',
      paragraphs: [
        'A **webhook** is an HTTP request that the provider sends to **your** server when something happens: a charge succeeded, a refund completed, a dispute opened. It solves a real problem (you learn about events that happen after your request returned, as with the unknown outcome in the last lesson) but it creates a worrying one. Your `POST /webhooks/psp` route is a public URL that must accept requests **without a login**, because the provider has no account on your site. If you believe whatever it says, then anyone who finds the URL can send `{"type":"charge.succeeded","data":{"reference":"<order>"}}` and get free goods.',
        'So the request must prove it is genuine **in a different way than a password**. The standard method is a **signature**. You and the provider share a secret string (set in the dashboard, kept in your environment, never in code). For each event the provider computes an **HMAC-SHA256** of the event body using that secret and sends the result in a header. You recompute the HMAC over the body you received and compare. An attacker without the secret cannot produce a matching signature for a forged body, and cannot change one byte of a genuine body without breaking it. The signature proves two things: **the sender knows the secret**, and **the body was not altered**.',
        'Remember what it does **not** prove. A signature says the provider sent these bytes at some time. It does not say the event is new, so a captured genuine request can be sent again by someone who intercepted it (a **replay**). And it does not say the event is **true in your system**: you still look up the payment and apply your own rules. The signature is the front door lock, not the whole security model.',
      ],
    },
    {
      heading: 'Verifying correctly: raw bytes, constant time, a time window',
      paragraphs: [
        'Three details decide whether verification works. First, sign and verify the **raw body bytes**. If your framework parses the JSON and you re-encode it, the whitespace and key order may differ from what was signed and the HMAC will not match, or worse, you will "fix" it by trying variants. The handler reads `io.ReadAll(body)` first, verifies, and only then parses. Second, compare with `hmac.Equal`, which takes **constant time**, so an attacker cannot recover a signature byte by byte from response timing. Third, include a **timestamp** in the signed material.',
        'The scheme here follows the common pattern: the header is `t=<unix seconds>,v1=<hex>` and the HMAC is computed over `"<t>.<body>"`. Because the timestamp is **inside** the signed text, an attacker cannot change it without breaking the signature. The verifier then rejects any request whose timestamp is more than five minutes from the current time, in either direction. A replay captured an hour ago has a valid signature but an old timestamp, so it is refused. Five minutes tolerates clock drift between machines while keeping the replay window short. The tests cover tampered bodies, a wrong secret, a one-hour-old replay, a timestamp from the future and malformed headers.',
        'Order the checks sensibly. Verify the signature **before** the timestamp, using the same constant-time comparison, and return a **single generic error** for every kind of verification failure (the handler answers 400 "invalid signature" whatever the cause), so an attacker learns nothing about which check they failed. Rotate the secret by accepting two secrets for a while (the old and the new), as with the token key in the identity phase.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/payments/sig/sig.go',
          code: `func mac(secret []byte, ts int64, body []byte) string {
	m := hmac.New(sha256.New, secret)
	m.Write([]byte(strconv.FormatInt(ts, 10)))
	m.Write([]byte("."))
	m.Write(body)
	return hex.EncodeToString(m.Sum(nil))
}

func Verify(secret []byte, header string, body []byte, now time.Time, tolerance time.Duration) error {
	// ...parse t=<unix>,v1=<hex> from the header; ErrMalformed if either is missing...
	if !hmac.Equal([]byte(got), []byte(mac(secret, ts, body))) {
		return ErrMismatch
	}
	// The signature is valid; now refuse old ones so a captured request cannot be replayed later.
	age := now.Sub(time.Unix(ts, 0))
	if age > tolerance || age < -tolerance {
		return ErrTooOld
	}
	return nil
}`,
        },
      ],
      walkthrough: {
        title: 'A genuine event, a duplicate and a forgery',
        steps: [
          'The provider sends `POST /webhooks/psp` with the JSON body and `PSP-Signature: t=1700000000,v1=ab12...`. The handler reads the **raw body** with a one megabyte limit.',
          '`sig.Verify` splits the header, recomputes the HMAC of `"1700000000." + body`, compares it with `hmac.Equal`, then checks that the timestamp is within five minutes. It passes.',
          'The service parses the event, checks the `webhook_events` table for the event id (`evt_ch_0001`), does not find it, applies the change (payment succeeded, order paid) and records the id. The handler answers **204**.',
          'The provider, which never received our 204 fast enough, sends the **same event again**. Verification passes again, but the event id is already recorded, so the service does nothing and answers 204.',
          'An attacker sends a forged event with a made-up signature. `Verify` returns `ErrMismatch`, the handler answers 400 "invalid signature", and nothing is read from the body.',
        ],
      },
    },
    {
      heading: 'At-least-once delivery means idempotent handling',
      paragraphs: [
        'No provider can promise **exactly once** delivery over an unreliable network. What they promise is **at least once**: if your server does not answer with a 2xx quickly, they send the event again, with backoff, for hours or days. So duplicates are normal, and **events can arrive out of order** (a "refunded" event may overtake the "succeeded" event for the same charge). Your handler must be **idempotent**: handling the same event twice must leave the same state as handling it once.',
        'Two layers give you that. The first is a **processed-events table**: store the provider\'s unique event id and skip an id you have seen. The second, more important, is that the state change itself is **guarded**: `UPDATE payments SET status = \'succeeded\' WHERE id = $1 AND status = \'processing\'`. If a second delivery, or the synchronous response, or the reconciler already settled the payment, the guard matches no rows and nothing happens. We tested the race directly: twenty goroutines calling the settlement at once produced exactly one "paid" event. The guard is the real protection; the events table saves work and makes logs clearer.',
        'Handle order carefully. Do not assume the sequence "created, succeeded, refunded" arrives in that order. Make each handler look at **current state** and apply only transitions that are legal from it (the order status table does this), and if an event refers to something you do not know yet, answer with an error so the provider retries later. Ignore event **types** you do not recognise by acknowledging them with 2xx; otherwise the provider retries an event you will never understand until it gives up.',
        'Respond **quickly**: verify, record, answer, and do heavy work afterwards (through the outbox). Providers time out in seconds, and a slow handler causes the very retries you are trying to avoid. Use status codes deliberately: **2xx** means "received, stop sending"; **400** for an invalid signature (retrying will not help); **5xx** for a failure on your side after verification (the provider **should** retry). A handler that answers 200 while its database is down loses the event forever.',
      ],
      callout: {
        tone: 'tip',
        title: 'Test the ugly deliveries',
        body: 'Write tests that deliver the same signed event three times, an event for an unknown payment, an event type you do not handle, and a tampered body. These are the cases production will send you within the first week, and they are easy to test with a stub that can call your endpoint directly.',
      },
    },
  ],
  takeaways: [
    'A webhook URL is public, so authenticate each call with an HMAC-SHA256 signature over the exact raw body, using a shared secret.',
    'Include a timestamp inside the signed text and refuse requests more than a few minutes old to stop replays.',
    'Verify with constant-time comparison before parsing, and return one generic error for every verification failure.',
    'Delivery is at least once and unordered: guard state changes with status checks and record processed event ids.',
    'Answer fast with 2xx for received, 400 for a bad signature and 5xx for your own failures so the provider retries correctly.',
  ],
  recall: [
    {
      prompt: 'What two things does a valid webhook signature prove?',
      answer: 'That the sender knows the shared secret, and that the body was not altered. It does not prove the event is new or correct for your system.',
    },
    {
      prompt: 'Why verify the raw bytes rather than the parsed JSON?',
      answer: 'The signature is over the exact bytes sent. Re-encoding parsed JSON can change whitespace or key order and break the match.',
    },
    {
      prompt: 'How does a timestamp in the signed text stop replays?',
      answer: 'It cannot be changed without breaking the signature, and the verifier rejects timestamps outside a short window, so a captured request becomes useless after minutes.',
    },
    {
      prompt: 'Which status should the handler return when the database is down after verification?',
      answer: '5xx, so the provider treats the delivery as failed and retries; returning 2xx would lose the event.',
    },
  ],
  exercises: [
    {
      title: 'Accept two secrets during rotation',
      prompt:
        'Change `sig.Verify` to accept a **list** of secrets and succeed if the signature matches **any** of them. Write `VerifyAny(secrets [][]byte, header string, body []byte, now time.Time, tolerance time.Duration) error`. Test: a signature made with the old secret and one made with the new secret both verify; a third secret fails; and the comparison does not return early on the first match in a way that leaks which secret matched.',
      hints: [
        'Loop over every secret and remember whether any matched, instead of returning at the first match.',
        'Keep the timestamp check after the signature check, applied once.',
        'Return `ErrMismatch` when none matched, so the caller still sees a single generic failure.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/payments/sig/rotate.go',
          code: `// VerifyAny accepts a signature made with any of the given secrets, so a secret can be rotated without
// rejecting events that are already in flight.
func VerifyAny(secrets [][]byte, header string, body []byte, now time.Time, tolerance time.Duration) error {
	var lastErr error = ErrMismatch
	matched := false
	for _, secret := range secrets {
		err := Verify(secret, header, body, now, tolerance)
		if err == nil {
			matched = true // keep looping: do not return early
		} else if !errors.Is(err, ErrMismatch) {
			lastErr = err // malformed or too old is the same for every secret
		}
	}
	if matched {
		return nil
	}
	return lastErr
}`,
        },
      ],
      explanation:
        'During rotation the provider may still sign with the old secret for a while, so the receiver must accept both. Looping through all secrets, instead of returning on the first match, keeps the work independent of which one matched.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A signed webhook endpoint in your marketplace that verifies HMAC and timestamp over the raw body, ignores duplicates, settles each payment once under 20 concurrent deliveries, and rejects forged, tampered and replayed requests.',
    minutes: 90,
    steps: [
      'Write `sig.Header` and `sig.Verify` with a five minute window and a table-driven test of seven rejection cases.',
      'Expose `POST /webhooks/psp` outside the authenticated group, reading the raw body with a size limit, and mapping signature failures to 400 and internal errors to 500.',
      'Add the `webhook_events` table and a handler that records event ids and guards the state change with `WHERE status = \'processing\'`; test three deliveries of one event.',
      'Add `VerifyAny` for rotation and a test that proves an old-secret signature and a new-secret signature both verify.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why does a webhook endpoint need a signature check?',
      [
        'The route has no login, so anyone could send forged events',
        'Webhook requests are larger than ordinary API requests are',
        'JSON bodies cannot be trusted unless they are compressed',
        'The provider\'s servers might have a different time zone',
      ],
      0,
      'The URL is public and accepts calls without a user session, so the signature is the only proof the call came from the provider.',
    ),
    q(
      undefined,
      'A genuine signed request is captured and sent again an hour later. Why is it rejected?',
      [
        'The signature expires automatically after a few minutes',
        'The timestamp is part of the signed text and now too old',
        'The provider revokes the secret after each delivery ends',
        'The raw body changes each time it passes through a proxy',
      ],
      1,
      'The timestamp is inside the signed material, so it cannot be refreshed, and the verifier refuses anything outside the window.',
    ),
    q(
      undefined,
      'The same event id arrives three times. What should the handler do the second and third time?',
      [
        'Return 500 so the provider stops sending the event again',
        'Apply the change again to be sure the state is correct',
        'Acknowledge with 2xx and make no further change to state',
        'Return 409 to tell the provider the event is a duplicate',
      ],
      2,
      'Duplicates are normal. The handler should be idempotent and answer success so the provider stops retrying.',
    ),
    q(
      'Spot the bug',
      'Why will signature verification fail for genuine events with this handler?',
      [
        'The comparison is done with == instead of constant time',
        'The body is parsed and re-encoded before it is verified',
        'The secret is read from an environment variable at start',
        'The handler writes a 204 status after the work is done',
      ],
      1,
      'The signature covers the exact bytes the provider sent. Re-encoding changes whitespace or key order, so the HMAC differs.',
      `func webhook(w http.ResponseWriter, r *http.Request) {
	var ev Event
	json.NewDecoder(r.Body).Decode(&ev)
	body, _ := json.Marshal(ev) // "normalised" copy
	if err := sig.Verify(secret, r.Header.Get("PSP-Signature"), body, time.Now(), 5*time.Minute); err != nil {
		http.Error(w, "bad signature", 400)
		return
	}
}`,
    ),
    q(
      undefined,
      'After verifying a webhook, your database is down. Which response is right?',
      [
        '200, because the signature was valid and that is enough',
        '400, because the provider sent an event we cannot store',
        '404, because the payment cannot be looked up right now',
        '500, so the provider retries the delivery later on',
      ],
      3,
      'A 5xx tells the provider the delivery failed on your side. A 2xx would make it stop retrying and the event would be lost.',
    ),
    q(
      undefined,
      'Events "charge.refunded" and "charge.succeeded" for one charge arrive in the wrong order. What design copes with that?',
      [
        'Sort the events by arrival time and process them in that order',
        'Check current state and apply only transitions legal from it',
        'Reject every event that does not arrive in the expected order',
        'Process each event twice so the final state is the later one',
      ],
      1,
      'Guarded transitions against current state are order-tolerant. Events that cannot apply yet are retried by returning an error.',
    ),
  ],
};
