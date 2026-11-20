import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const httpServerChi: LessonSource = {
  id: 'mk-http-server-chi',
  title: 'An HTTP server in Go: handlers, middleware, chi and httptest',
  level: 'Beginner',
  summary:
    'Build the marketplace router from the standard library up: the http.Handler interface, middleware as function wrappers, a request id and access log with slog, panic recovery, and tests that never open a real port.',
  objectives: [
    'Explain http.Handler and write a handler and a middleware from scratch',
    'Use chi for routing while keeping everything compatible with net/http',
    'Attach a request id and structured access log to every request',
    'Test handlers with httptest, in-process and without a network port',
  ],
  sections: [
    {
      heading: 'Everything is an http.Handler',
      paragraphs: [
        'The whole Go web ecosystem rests on one tiny interface: `http.Handler`, a type with a single method, `ServeHTTP(w http.ResponseWriter, r *http.Request)`. A handler reads the request and writes a response. That is all. The convenience type `http.HandlerFunc` lets an ordinary function satisfy the interface, which is why most handlers you meet are just functions with that signature.',
        'Two details trip up newcomers. First, the **order of writes matters**: you set headers, then call `WriteHeader(status)`, then write the body, and once the status is sent you cannot change it. If you never call `WriteHeader`, the first body write sends 200 for you. Second, `r.Context()` carries the request\'s deadline and cancellation: when the client disconnects, that context is cancelled, and anything slow you do on its behalf (a database query, an outbound call) should accept the context and stop.',
        'The standard library already has a router, `http.ServeMux`, and since Go 1.22 it supports methods and path parameters such as `GET /products/{id}`. We use **chi** anyway because it adds two things the course needs: nested route groups (so you can put authentication middleware on one subtree) and a large ecosystem of middleware. Crucially, chi\'s router is itself an `http.Handler`, so nothing you write is chi-specific and you could swap it later without rewriting handlers.',
      ],
    },
    {
      heading: 'Middleware is a function that wraps a handler',
      paragraphs: [
        'Behaviour that applies to many routes (logging, authentication, rate limiting, timeouts) is written once as **middleware**. In Go middleware has no special type: it is a function that takes a handler and returns a handler, `func(http.Handler) http.Handler`. The returned handler does some work, calls `next.ServeHTTP`, and may do more work afterwards. Stack them and you get an onion, where the request travels inward through each layer and the response travels back out.',
        'Order is therefore meaningful. The marketplace router uses three, in this order: `requestID`, then `accessLog`, then `recoverer`. The request id comes first so every later log line can include it. The access log wraps the recoverer so it still records the request even when a handler panics. The recoverer is innermost so that a panic in a handler is caught before it escapes and kills the connection, and it turns the panic into a clean 500 response.',
        'The access log shows a classic trick. The log line wants the status code, but `ResponseWriter` has no getter for it. The fix is a small wrapper type, `statusRecorder`, that embeds the real writer, overrides `WriteHeader` to remember the code, and is passed down in its place. Embedding means every other method is forwarded automatically. You will see this pattern again for byte counts, compression and metrics.',
      ],
      walkthrough: {
        title: 'Following GET /healthz through the middleware',
        steps: [
          '`requestID` runs first. There is no `X-Request-ID` header, so it creates eight random bytes as hex, sets the same value on the response, and stores it in the request context.',
          '`accessLog` records the start time and replaces the writer with a `statusRecorder` that defaults to status 200, then calls the next handler.',
          '`recoverer` installs a deferred function that will catch a panic, then calls the real handler.',
          'The `/healthz` handler writes `{"status":"ok"}` with status 200 through `WriteJSON`.',
          'Control returns outward: `recoverer` finds no panic, `accessLog` reads the recorded status and logs one JSON line with the id, method, path, status and milliseconds.',
        ],
      },
      code: [
        {
          lang: 'go',
          file: 'internal/httpapi/server.go',
          code: `func NewRouter(log *slog.Logger) http.Handler {
	r := chi.NewRouter()
	r.Use(requestID, accessLog(log), recoverer(log))

	r.Get("/healthz", func(w http.ResponseWriter, _ *http.Request) {
		WriteJSON(w, http.StatusOK, map[string]string{"status": "ok"})
	})
	return r
}

func requestID(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		id := r.Header.Get("X-Request-ID")
		if id == "" {
			b := make([]byte, 8)
			_, _ = rand.Read(b)
			id = hex.EncodeToString(b)
		}
		w.Header().Set("X-Request-ID", id)
		next.ServeHTTP(w, r.WithContext(withRequestID(r.Context(), id)))
	})
}`,
        },
      ],
    },
    {
      heading: 'Structured logs and the request id',
      paragraphs: [
        'Go\'s standard `log/slog` package writes **structured** log lines: a message plus key-value pairs, emitted as JSON in production. A line like `{"msg":"request","id":"2ef1...","path":"/healthz","status":200,"ms":0}` can be filtered and graphed by machines, which a sentence like "handled healthz request OK" cannot. Pass the `*slog.Logger` in as an argument, as `NewRouter` does, rather than using a global, so tests can silence it and the logger can later carry service-wide fields.',
        'The request id is the thread that ties one request\'s log lines together across the program and, later, across services. Accept an incoming `X-Request-ID` if the caller (a load balancer, say) already assigned one, otherwise generate one, and always return it in the response header so a user can quote it in a bug report. Store it in the request context with a private key type, so no other package can collide with or overwrite it, and expose it through a tiny `RequestID(ctx)` accessor. In phase 10 the same id becomes a trace id.',
      ],
      callout: {
        tone: 'tip',
        title: 'Use a private type for context keys',
        body: 'If you use a plain string like "request-id" as a context key, any other package that picks the same string overwrites yours. A private type, `type ctxKey string`, makes the key unforgeable outside the package, and `go vet` warns when you use a built-in type as a key.',
      },
    },
    {
      heading: 'Testing without a network',
      paragraphs: [
        'The package `net/http/httptest` makes handler tests fast and deterministic. For a single handler, build a request with `httptest.NewRequest`, a recorder with `httptest.NewRecorder`, call `handler.ServeHTTP(rec, req)` directly, then inspect `rec.Code`, headers and body. Nothing listens on a port, nothing can collide with another test, and the whole thing runs in microseconds.',
        'When you want to exercise the real client path, `httptest.NewServer` starts a server on a random free port and returns its URL, which is useful for the occasional end-to-end test. Prefer the recorder for most cases. The marketplace tests check three behaviours that matter: health returns 200 with a request id, an incoming id is preserved, and a panicking handler becomes a 500 instead of a dropped connection. Always run with `-race`.',
      ],
    },
  ],
  takeaways: [
    'http.Handler is one method; HandlerFunc turns a function into one, and chi\'s router is itself a Handler so nothing is chi-specific.',
    'Set headers first, then WriteHeader, then the body; use r.Context() so slow work stops when the client leaves.',
    'Middleware is func(http.Handler) http.Handler; order is meaningful: request id, then log, then recover innermost.',
    'Wrap ResponseWriter in a small struct to capture the status code, and pass loggers as arguments rather than globals.',
    'Test handlers in-process with httptest.NewRecorder; use NewServer only when the real client path matters.',
  ],
  recall: [
    {
      prompt: 'What is the signature of middleware in Go\'s net/http?',
      answer: 'func(http.Handler) http.Handler: it takes the next handler and returns a handler that does work before and/or after calling it.',
    },
    {
      prompt: 'Why is the recoverer the innermost middleware in the marketplace router?',
      answer: 'So a panic in a handler is caught right there and turned into a 500, while the outer access log still records the request.',
    },
    {
      prompt: 'How do you capture the response status code for logging?',
      answer: 'Embed the ResponseWriter in a small struct, override WriteHeader to store the code, and pass that wrapper to the next handler.',
    },
    {
      prompt: 'Why use a private type for a context key?',
      answer: 'No other package can create the same key, so your value cannot be overwritten or read by accident.',
    },
  ],
  exercises: [
    {
      title: 'Write a timeout middleware and test it',
      prompt:
        'Write `timeout(d time.Duration) func(http.Handler) http.Handler` that gives each request a context with deadline `d`. Add it to the router. Then write a test with a handler that waits for `<-r.Context().Done()` and responds 503 if the context ended, and show the test passes with `d` of 20 ms.',
      hints: [
        '`context.WithTimeout(r.Context(), d)` returns a new context and a cancel function; always `defer cancel()`.',
        'Pass the new context down with `r.WithContext(ctx)`.',
        'In the test handler use `select` on `ctx.Done()` and a `time.After` longer than the timeout.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/httpapi/timeout.go',
          code: `package httpapi

import (
	"context"
	"net/http"
	"time"
)

// timeout cancels the request context after d. Handlers must watch ctx.Done() to stop early.
func timeout(d time.Duration) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			ctx, cancel := context.WithTimeout(r.Context(), d)
			defer cancel()
			next.ServeHTTP(w, r.WithContext(ctx))
		})
	}
}`,
        },
        {
          lang: 'go',
          file: 'internal/httpapi/timeout_test.go',
          code: `package httpapi

import (
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestTimeoutCancelsContext(t *testing.T) {
	slow := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		select {
		case <-r.Context().Done():
			w.WriteHeader(http.StatusServiceUnavailable)
		case <-time.After(time.Second):
			w.WriteHeader(http.StatusOK)
		}
	})
	rec := httptest.NewRecorder()
	timeout(20*time.Millisecond)(slow).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("status = %d, want 503", rec.Code)
	}
}`,
        },
      ],
      explanation:
        'The middleware only attaches the deadline; the handler decides what to do when it expires. That split keeps the middleware generic and is exactly how database calls later stop when the request is cancelled.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A router in your own repository with request id, structured access log and panic recovery, a /healthz route, and httptest tests for all three behaviours passing with -race.',
    minutes: 60,
    steps: [
      'Create `internal/httpapi` with `NewRouter`, `WriteJSON` and the three middleware, using chi for routing.',
      'Write the three tests: health with a request id, an incoming id preserved, and a panic turned into a 500.',
      'Start the server, run `curl -si localhost:8080/healthz` and read the JSON log line it prints.',
      'Add the timeout middleware from the exercise and prove it with a test.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What is the only method in the http.Handler interface?',
      ['ServeHTTP', 'Handle', 'Listen', 'Serve'],
      0,
      'ServeHTTP(w, r) is the whole interface. HandlerFunc adapts a plain function to it.',
    ),
    q(
      undefined,
      'A handler calls w.Write first and w.WriteHeader(404) afterwards. What does the client see?',
      [
        'Status 404 with the body, since headers are buffered',
        'Status 200, because the first Write already sent it',
        'Status 500, because Go detects the wrong order',
        'No response at all, because the call panics',
      ],
      1,
      'The first body write sends the status (200 by default). A later WriteHeader is ignored with a log warning.',
    ),
    q(
      undefined,
      'Why does the access log wrap the response writer in a statusRecorder?',
      [
        'ResponseWriter has no way to read back the status it sent',
        'ResponseWriter cannot be passed into a middleware function',
        'The recorder compresses the body before it is written out',
        'chi requires every writer to implement a custom interface',
      ],
      0,
      'The writer is write-only. The wrapper remembers the code passed to WriteHeader so the log line can report it.',
    ),
    q(
      'Predict the output',
      'A request arrives without an X-Request-ID header. What does the response header X-Request-ID contain?',
      [
        'An empty string, because the client did not provide one',
        'The literal string request-id taken from the context key',
        'A fresh random 16-character hex string generated by the middleware',
        'The remote IP address of the client that made the call',
      ],
      2,
      'The middleware generates 8 random bytes, hex-encoded to 16 characters, sets it on the response and stores it in the context.',
      `id := r.Header.Get("X-Request-ID")
if id == "" {
	b := make([]byte, 8)
	_, _ = rand.Read(b)
	id = hex.EncodeToString(b)
}
w.Header().Set("X-Request-ID", id)`,
    ),
    q(
      undefined,
      'In r.Use(requestID, accessLog(log), recoverer(log)), which middleware sees a request first?',
      [
        'recoverer, because panics must be caught before anything',
        'accessLog, since logging always has to start the chain',
        'They all run at once in separate goroutines per request',
        'requestID, then each following middleware in the order listed',
      ],
      3,
      'Middleware runs in the order registered on the way in and in reverse order on the way out.',
    ),
    q(
      undefined,
      'You want to test a handler quickly with no open port. What do you use?',
      [
        'httptest.NewRequest and httptest.NewRecorder, then call ServeHTTP',
        'net.Listen on port 0 and a retry loop with http.Get',
        'A Docker container running the real binary on localhost',
        'A mock of the net package replaced with a build tag',
      ],
      0,
      'Calling ServeHTTP directly on a recorder is in-process and has no port, no network and no flakiness.',
    ),
  ],
};
