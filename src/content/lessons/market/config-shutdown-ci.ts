import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const configShutdownCi: LessonSource = {
  id: 'mk-config-shutdown-ci',
  title: 'Config, graceful shutdown and CI: a server you can safely deploy',
  level: 'Beginner',
  summary:
    'Finish the skeleton: read configuration once and fail fast, set the HTTP timeouts that protect the server, drain in-flight requests on SIGTERM, and put the same checks behind a CI pipeline so every change is verified.',
  objectives: [
    'Load configuration from the environment with defaults and validation, and test it without touching the real environment',
    'Set the four http.Server timeouts and explain what each one protects against',
    'Shut down gracefully on SIGTERM using signal.NotifyContext and Server.Shutdown',
    'Run make check in a CI workflow so a red build blocks the merge',
  ],
  sections: [
    {
      heading: 'Configuration: read once, validate, fail fast',
      paragraphs: [
        'A running service needs to know things that differ between your laptop and production: which port to listen on, how verbose to log, where the database is. The twelve-factor rule is to keep these in **environment variables**, because they are language-neutral, they never get committed by accident, and every deployment system (Docker, Kubernetes, ECS) can set them. The marketplace reads them in one place, the `config` package, once at startup, and nowhere else. A handler that calls `os.Getenv` on its own is a configuration bug waiting to happen, because it cannot be tested and its failure shows up at request time.',
        '**Fail fast** is the principle that matters most. If `MARKET_ENV` is set to `staging`, which the program does not understand, it must refuse to start with a clear message and a non-zero exit code rather than guess. A process that crashes on boot is noticed within seconds by your deployment system; a process that runs with a wrong setting is noticed by a customer. In `config.Load` each value has a default, is parsed into a real type (a `time.Duration`, an `slog.Level`), and returns an error with the variable name if it is invalid.',
        'Notice the signature: `Load` takes a `lookup func(string) (string, bool)` rather than calling `os.LookupEnv` directly. Production passes `os.LookupEnv`, and tests pass a function that reads from a map. That tiny seam means configuration tests never modify the real environment, so they run in parallel and cannot leak into each other. Passing the thing you depend on as an argument is the cheapest dependency injection there is.',
      ],
      code: [
        {
          lang: 'go',
          file: 'internal/config/config.go',
          code: `func Load(lookup func(string) (string, bool)) (Config, error) {
	get := func(key, fallback string) string {
		if v, ok := lookup(key); ok && v != "" {
			return v
		}
		return fallback
	}

	cfg := Config{
		Addr: get("MARKET_ADDR", ":8080"),
		Env:  get("MARKET_ENV", "dev"),
	}
	if cfg.Env != "dev" && cfg.Env != "prod" {
		return Config{}, fmt.Errorf("MARKET_ENV must be dev or prod, got %q", cfg.Env)
	}

	timeout, err := time.ParseDuration(get("MARKET_SHUTDOWN_TIMEOUT", "10s"))
	if err != nil || timeout <= 0 {
		return Config{}, fmt.Errorf("MARKET_SHUTDOWN_TIMEOUT must be a positive duration")
	}
	cfg.ShutdownTimeout = timeout
	return cfg, nil
}`,
        },
      ],
    },
    {
      heading: 'The four timeouts a public server needs',
      paragraphs: [
        'A bare `http.ListenAndServe` has **no timeouts at all**. A client that opens a connection and sends one byte every minute holds a goroutine and a file descriptor forever, and a few thousand of them take the server down. This is the classic slow-client (Slowloris) attack, and it needs no cleverness. The fix is to build the `http.Server` yourself and set four fields.',
        '`ReadHeaderTimeout` (we use 5 s) limits how long a client may take to send the request headers, which is the cheapest defence against slow senders. `ReadTimeout` (15 s) limits reading the entire request including the body. `WriteTimeout` (30 s) limits how long the response may take to write, so it must be longer than your slowest legitimate handler. `IdleTimeout` (60 s) closes keep-alive connections nobody is using. None of these replaces a per-handler context deadline for slow work, but together they bound how long any single connection can cost you.',
      ],
      callout: {
        tone: 'warn',
        title: 'Streaming responses need a different WriteTimeout',
        body: 'The server-sent events in phase 7 stay open for minutes, and a 30 second WriteTimeout would cut them off. When we get there we will lift the deadline for that one route with http.ResponseController instead of weakening it for every route.',
      },
    },
    {
      heading: 'Graceful shutdown: finish what you started',
      paragraphs: [
        'A deployment replaces old instances with new ones. If the platform simply kills the old process, every request in flight is cut and users see errors, even though nothing is wrong. The polite protocol is that the platform sends **SIGTERM**, waits a grace period (30 s by default in Kubernetes), and only then sends SIGKILL. Your job is to use that window: stop accepting new connections, let current requests finish, then exit.',
        'Go gives you both halves. `signal.NotifyContext(ctx, os.Interrupt, syscall.SIGTERM)` returns a context that is cancelled when the signal arrives, so shutdown becomes a normal `select` on `ctx.Done()`. Then `srv.Shutdown(ctx)` closes the listeners, waits for active requests to complete, and returns when they are done or when its own context expires. Give it a bounded context (our `ShutdownTimeout`, 10 s) so a stuck request cannot hold the process hostage.',
        'One subtle point: `ListenAndServe` returns `http.ErrServerClosed` immediately when you call `Shutdown`, and that is a success, not a failure. The code must treat it as expected and keep waiting for `Shutdown` itself to return, which is why `main` runs the server in a goroutine and selects between its error channel and the signal.',
      ],
      walkthrough: {
        title: 'What happens when Kubernetes sends SIGTERM to a pod',
        steps: [
          'The signal arrives and the context from `signal.NotifyContext` is cancelled, waking the `select` in `run`.',
          '`run` logs "shutting down" and creates a fresh context with the 10 second shutdown timeout.',
          '`srv.Shutdown` closes the listening socket, so the load balancer\'s new connections fail over to other pods, and waits for requests already in progress.',
          'The goroutine running `ListenAndServe` returns `http.ErrServerClosed`, which is ignored as the expected result.',
          '`Shutdown` returns once the last request finishes, `run` logs "stopped" and returns nil, and the process exits with code 0 well before the grace period ends.',
        ],
      },
    },
    {
      heading: 'CI: the same check, on every change',
      paragraphs: [
        'Continuous integration means a machine runs your checks on every push, so a broken change is caught in minutes by something that is not tired or in a hurry. Because we already wrapped formatting, vet and tests in `make check`, the pipeline is almost trivial: check out the code, install the Go version named in `go.mod`, run `make check`. Using `go-version-file: go.mod` keeps the pipeline and the project from drifting apart.',
        'The value comes from the **policy**, not the YAML. Mark the check as required in the repository settings so that a pull request cannot merge while it is red, and keep the pipeline fast (ours takes well under a minute), because a slow pipeline gets bypassed. In the last phase you will extend this same workflow with a Docker build and a deployment job; the early investment is what makes that a small step.',
      ],
      code: [
        {
          lang: 'yaml',
          file: '.github/workflows/ci.yml',
          code: `name: ci
on:
  push:
    branches: [main]
  pull_request:

jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-go@v5
        with:
          go-version-file: go.mod
      - run: make check`,
        },
      ],
    },
  ],
  takeaways: [
    'Read configuration once in one package, parse into real types, and exit non-zero on a bad value instead of guessing.',
    'Pass the lookup function as an argument so tests use a map and never touch the real environment.',
    'Set ReadHeaderTimeout, ReadTimeout, WriteTimeout and IdleTimeout; a bare ListenAndServe has none and is open to slow-client exhaustion.',
    'On SIGTERM stop accepting connections, drain in-flight requests with Server.Shutdown under a bounded context, and treat ErrServerClosed as success.',
    'Wrap checks in make check, run it in CI on every push, and make a red build block merges.',
  ],
  recall: [
    {
      prompt: 'Why should a service refuse to start on an invalid setting?',
      answer: 'A crash on boot is noticed in seconds by the deploy system, while a silently wrong setting is noticed by customers. Fail fast surfaces the mistake immediately.',
    },
    {
      prompt: 'Name the four http.Server timeouts and what ReadHeaderTimeout protects against.',
      answer: 'ReadHeaderTimeout, ReadTimeout, WriteTimeout and IdleTimeout. ReadHeaderTimeout defends against clients that send headers very slowly and hold connections open.',
    },
    {
      prompt: 'What sequence does graceful shutdown follow on SIGTERM?',
      answer: 'The signal context is cancelled, Shutdown closes the listeners and waits for in-flight requests within a timeout, ListenAndServe returns ErrServerClosed, and the process exits cleanly.',
    },
    {
      prompt: 'Why does Load take a lookup function instead of calling os.LookupEnv?',
      answer: 'Tests can pass a map-backed function, so they never modify the real environment and can run in parallel without leaking state.',
    },
  ],
  exercises: [
    {
      title: 'Add a required setting and a drain test',
      prompt:
        'Add `MARKET_DB_URL` to `Config` as **required in prod and optional in dev**, and extend the table-driven test with the cases "prod without a URL fails", "dev without a URL passes" and "prod with a URL passes". Then write a test that starts `http.Server` on `httptest.NewUnstartedServer`, begins a request to a handler that takes 200 ms, calls `Shutdown`, and proves the in-flight request still completes with 200.',
      hints: [
        'Validate after `Env` is known: `if cfg.Env == "prod" && cfg.DBURL == ""` returns an error naming the variable.',
        'For the drain test use a handler that sleeps 200 ms and signal "started" on a channel so you call `Shutdown` while it is running.',
        '`httptest.Server.Config.Shutdown(ctx)` shuts down the underlying server; call `Start()` first.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/config/config_dburl_test.go',
          code: `package config

import "testing"

func TestDBURLRequiredInProd(t *testing.T) {
	cases := []struct {
		name string
		env  map[string]string
		ok   bool
	}{
		{"prod without url", map[string]string{"MARKET_ENV": "prod"}, false},
		{"dev without url", map[string]string{"MARKET_ENV": "dev"}, true},
		{"prod with url", map[string]string{"MARKET_ENV": "prod", "MARKET_DB_URL": "postgres://x"}, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := Load(lookupFrom(c.env))
			if (err == nil) != c.ok {
				t.Fatalf("error = %v, want ok=%v", err, c.ok)
			}
		})
	}
}`,
        },
        {
          lang: 'go',
          file: 'internal/httpapi/drain_test.go',
          code: `package httpapi

import (
	"context"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestShutdownDrainsInFlightRequest(t *testing.T) {
	started := make(chan struct{})
	srv := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		close(started)
		time.Sleep(200 * time.Millisecond)
		w.WriteHeader(http.StatusOK)
	}))
	srv.Start()

	done := make(chan int, 1)
	go func() {
		res, err := http.Get(srv.URL)
		if err != nil {
			done <- -1
			return
		}
		res.Body.Close()
		done <- res.StatusCode
	}()

	<-started
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	if err := srv.Config.Shutdown(ctx); err != nil {
		t.Fatal(err)
	}
	if code := <-done; code != http.StatusOK {
		t.Fatalf("in-flight request got %d, want 200", code)
	}
}`,
        },
      ],
      explanation:
        'The config test pins a rule that depends on another value, which is why validation runs after Env is parsed. The drain test is the proof that Shutdown waits rather than cuts: the request began before shutdown and still returns 200.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'Your server reads validated config, sets the four timeouts, exits cleanly on Ctrl-C after finishing an in-flight request, and a CI workflow runs make check on every push.',
    minutes: 60,
    steps: [
      'Create `internal/config` with `Load` and `FromEnv`, table-driven tests for defaults and bad values, and run with `-race`.',
      'Write `cmd/market/main.go` with the four timeouts and `signal.NotifyContext`, then run it, hit `/healthz`, press Ctrl-C and read the "shutting down" and "stopped" log lines.',
      'Start it with `MARKET_ENV=staging` and confirm it exits with a message and code 1.',
      'Add `.github/workflows/ci.yml`, push the repository to GitHub, and confirm the check runs; then add the drain test from the exercise.',
    ],
  },
  quiz: [
    q(
      undefined,
      'MARKET_ENV is set to staging, which the program does not accept. What should happen?',
      [
        'Log a warning and fall back to dev so traffic keeps flowing',
        'Exit with a clear error and a non-zero status at startup',
        'Start normally and fail on the first request that uses it',
        'Retry reading the variable every second until it changes',
      ],
      1,
      'Fail fast: a crash on boot is visible immediately, while a guessed value hides the mistake.',
    ),
    q(
      undefined,
      'A client opens connections and sends one header byte per minute. Which setting defends against this most directly?',
      [
        'IdleTimeout, because the connection is quiet most of the time',
        'WriteTimeout, because the server never gets to write anything',
        'ShutdownTimeout, because the process should restart eventually',
        'ReadHeaderTimeout, because the headers never finish arriving',
      ],
      3,
      'ReadHeaderTimeout bounds how long the server waits for request headers, which is exactly what a slow sender stretches out.',
    ),
    q(
      undefined,
      'srv.ListenAndServe() returns http.ErrServerClosed. How should run treat it?',
      [
        'As an expected result after Shutdown, not as a failure',
        'As a fatal error that must make the process exit 1',
        'As a signal to call ListenAndServe again immediately',
        'As a sign that the port is already used by another app',
      ],
      0,
      'ErrServerClosed is what ListenAndServe returns after a Shutdown call. It means a graceful stop is in progress.',
    ),
    q(
      'Predict the output',
      'What does Load return for these inputs?',
      [
        'A Config with ShutdownTimeout 0s and a nil error',
        'A Config with ShutdownTimeout 10s because the value is ignored',
        'An error, because the timeout value is not positive',
        'A panic, because ParseDuration rejects the string "0s"',
      ],
      2,
      '0s parses fine but is not positive, so the explicit check returns an error naming the variable.',
      `cfg, err := config.Load(func(k string) (string, bool) {
	if k == "MARKET_SHUTDOWN_TIMEOUT" {
		return "0s", true
	}
	return "", false
})`,
    ),
    q(
      undefined,
      'Why does the CI workflow use go-version-file: go.mod?',
      [
        'GitHub Actions cannot install Go unless it reads go.mod first',
        'It makes tests run faster by caching the Go standard library',
        'It lets CI skip go vet since the module file is trusted',
        'It keeps the pipeline and the project on the same Go version',
      ],
      3,
      'One source of truth for the Go version prevents the pipeline from drifting away from what developers use.',
    ),
    q(
      undefined,
      'During shutdown, what does srv.Shutdown(ctx) do that srv.Close() does not?',
      [
        'It waits for in-flight requests to finish before returning',
        'It restarts the listener on the next free port available',
        'It writes pending log lines to disk before exiting at all',
        'It blocks new requests but also cancels active ones at once',
      ],
      0,
      'Shutdown drains: it closes listeners and waits for active requests, up to the context deadline. Close drops connections immediately.',
    ),
  ],
};
