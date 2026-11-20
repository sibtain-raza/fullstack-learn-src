import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const containerImages: LessonSource = {
  id: 'mk-container-images',
  title: 'Shipping a Go service as a container image: multi-stage builds, distroless, non-root and a patched toolchain',
  level: 'Intermediate',
  summary:
    'Package the marketplace as a small, reproducible, locked-down image: build in one stage and run in another, produce a static binary, run as a non-root user on a read-only filesystem, pin versions, scan for known vulnerabilities, and prove the container drains cleanly on SIGTERM.',
  objectives: [
    'Explain what an image and a layer are, and why a multi-stage build ships only the binary',
    'Write a Dockerfile with cache-friendly ordering, a static Go binary, a pinned base and a non-root user',
    'Run the image with a read-only root filesystem and dropped capabilities, and verify graceful shutdown',
    'Scan with govulncheck, pin the patched toolchain, and write a test that guards the Dockerfile rules',
  ],
  sections: [
    {
      heading: 'What you are shipping',
      paragraphs: [
        'A **container image** is a read-only bundle of a filesystem plus a few instructions (which program to start, as which user). A **container** is a running instance of an image, isolated from the rest of the machine by the kernel. The point is that **what you tested is exactly what runs**: the same files, the same libraries, the same binary, on a laptop, in CI and in production, with no "works on my machine". An image is built from **layers**, one per Dockerfile instruction, each stored and cached by its content hash, so an unchanged layer is reused instead of rebuilt and downloaded.',
        'Go is unusually well suited to this, because the compiler produces **one statically linked executable**: no runtime, no interpreter, no dependency installation on the target machine. If you build with `CGO_ENABLED=0` the binary does not even need the C library, so it can run in an image that contains almost nothing else. That has three practical benefits. The image is **small**: ours is **55.9 MB**, against the **374 MB** Go builder image that compiled it. It is **fast to pull and start**, which matters when an autoscaler adds a pod during a spike. And it has a **small attack surface**: there is no shell, no package manager and no curl for an intruder to use.',
        'The principle to keep in mind is that **anything in the image can be attacked or can break**, and nothing you do not need should be there. The compiler, the source code, the test files, the git history and your `.env` file are all things that must not ship. Everything in this lesson is a way of leaving them out.',
      ],
    },
    {
      heading: 'A multi-stage Dockerfile, line by line',
      paragraphs: [
        'A **multi-stage build** uses several `FROM` lines. Early stages have the heavy tools and exist only to produce files; the final stage copies just those files. The marketplace Dockerfile has two: `build` (the Go toolchain, `golang:1.27.4-alpine`) and the runtime stage (`gcr.io/distroless/static-debian12:nonroot`). **Distroless** images contain only what a static program needs (certificates, time zone data, a passwd file with a non-root user) and no shell. If an attacker finds a way to run commands in your container, there is no `sh` to run them with.',
        'The order of instructions is a performance decision. **Copy `go.mod` and `go.sum` first and run `go mod download`, and only then copy the source.** Docker caches each layer and invalidates it, and every layer after it, when its inputs change. Your source changes on every commit, but your dependencies change rarely; with this order a code change reuses the cached dependency layer and rebuilds in seconds, while the other order would re-download every module each time. The flags on the build matter too: `CGO_ENABLED=0` gives the static binary, `-trimpath` removes your local file paths from it, and `-ldflags="-s -w"` strips the symbol table and debug information to shrink it.',
        'Pin everything. `FROM golang:latest` means a rebuild next month may use a different compiler and produce a different binary from the same commit; `FROM golang:1.27.4-alpine` does not. A **`.dockerignore`** keeps `.git`, `bin`, `.env`, deployment files and docs out of the build context: they would otherwise be sent to the builder, invalidate caches when they change, and risk being copied into the image by a careless `COPY . .`. Run as a user that is not root with `USER nonroot:nonroot`: if the process is compromised, it has no administrative rights inside the container, and combined with a read-only filesystem it cannot even write a file.',
      ],
      code: [
        {
          lang: 'dockerfile',
          file: 'Dockerfile',
          code: `# ---- build stage: has the whole Go toolchain, never shipped ----
FROM golang:1.27.4-alpine AS build
WORKDIR /src
# Copy the module files first so this layer is cached until dependencies change.
COPY go.mod go.sum ./
RUN go mod download
COPY . .
# CGO off gives a static binary with no libc; -trimpath and -s -w drop build paths and debug symbols.
ARG SERVICE=market
ARG BUILD_ENV=
RUN env \${BUILD_ENV} CGO_ENABLED=0 GOOS=linux go build -trimpath -ldflags="-s -w" -o /out/app ./cmd/\${SERVICE}

# ---- run stage: no shell, no package manager, runs as a non-root user ----
FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/app /app
USER nonroot:nonroot
EXPOSE 8080
ENTRYPOINT ["/app"]`,
        },
      ],
      walkthrough: {
        title: 'What happens on docker build',
        steps: [
          'The build context (the project minus everything in `.dockerignore`) is sent to the builder. `FROM golang:1.27.4-alpine` pulls the pinned toolchain image if it is not cached.',
          '`COPY go.mod go.sum` and `RUN go mod download` run. If neither file changed since the last build, both layers come from the cache and nothing is downloaded.',
          '`COPY . .` copies the source and `go build` compiles it into one static binary, `/out/app`. The `ARG SERVICE` lets the same Dockerfile build the gateway or the payments service by passing a different value.',
          'The second `FROM` starts a fresh, tiny image. `COPY --from=build` takes only `/out/app` from the first stage, so the compiler, the module cache and the source stay behind and are discarded.',
          'The final image is tagged. `docker history` would show a handful of small layers; the 374 MB builder is not part of it, and the image weighs 55.9 MB.',
        ],
      },
    },
    {
      heading: 'Running it locked down, and proving it behaves',
      paragraphs: [
        'We ran the image the way production will: `docker run --read-only --cap-drop ALL --security-opt no-new-privileges`. `--read-only` mounts the root filesystem read-only, so a compromised process cannot drop a file or modify the binary. `--cap-drop ALL` removes every Linux capability, the fine-grained privileges that normally let root do special things. `no-new-privileges` stops the process from ever gaining more rights than it started with. The service started and answered health and readiness checks with `{"status":"ok"}` and `{"status":"ready"}`, which shows it needs none of those privileges and writes nothing to disk. If a service refuses to start read-only, that tells you where it was writing, which is worth knowing.',
        'Then we checked **graceful shutdown**. `docker stop` sends SIGTERM, waits for the grace period, then SIGKILL. The container logged `shutting down` and `stopped` and exited with **code 0** immediately because no request was in flight; with a request running, the `http.Server.Shutdown` from phase 0 waits for it. This matters: an orchestrator that kills a container that ignores SIGTERM cuts every in-flight request, which users see as errors during every deploy. The first process in the container must be your program (the `ENTRYPOINT` in exec form, `["/app"]`), not a shell script that wraps it, or the signal goes to the shell and never reaches Go.',
        'Two practical problems appeared while building, and both are worth knowing. On our small build VM (about 2 GB of memory shared with other containers) the Go **compiler was killed for lack of memory** (`compile: signal: killed`) at the first large package. The cure is to limit the build\'s parallelism: `--build-arg BUILD_ENV="GOMAXPROCS=1 GOGC=50 GOFLAGS=-p=1"`, which compiled the same code successfully. The Dockerfile exposes this as an argument instead of hard-coding it, because a CI runner with more memory does not need it. And in our environment the optional first line `# syntax=docker/dockerfile:1` made BuildKit fetch a frontend image first and the build sat for more than twenty minutes with no output; removing the line fixed it. Treat both as reminders to **read the failing step\'s message** and to **put a time limit on builds** in CI, rather than waiting on a hung one.',
      ],
    },
    {
      heading: 'Vulnerabilities, supply chain and a test that guards the file',
      paragraphs: [
        'An image is only as safe as the code and libraries inside it. **govulncheck** is Go\'s official scanner, and unlike a plain dependency listing it reports only vulnerabilities in code your program **actually calls**, which removes most of the noise. Run on the marketplace module with the Go toolchain we were using (1.27.1), it found **13 vulnerabilities in the standard library** reachable from our server, in `net/http`, `net/http/internal/http2`, `crypto/tls`, `crypto/x509`, `mime/multipart` and `html/template`, each with a fixed version. They were fixed by upgrading Go itself: after pinning `toolchain go1.27.4` in `go.mod` and building with the matching image, `govulncheck ./...` printed **"No vulnerabilities found."** The lesson is that the language runtime is a dependency too, and it needs patching on a schedule.',
        'Make the scan part of the pipeline so it keeps running when nobody is thinking about it: CI runs `govulncheck ./...` on every change, and a nightly job runs it against `main` even when nothing changed, because **new vulnerabilities are published against old code**. Add image scanning (Trivy or your registry\'s scan-on-push) for the operating system layer, though distroless leaves very little to find. Prefer **immutable, versioned tags** (the commit hash) and consider pinning base images by **digest** (`@sha256:...`) so that a base image cannot change underneath a rebuild; update the digests deliberately, with a bot that opens a pull request.',
        'Finally, **test the rules** so they cannot be quietly removed. The repository has a test that reads the Dockerfile and fails if there is only one stage, if any `FROM` is unpinned or `:latest`, if there is no `USER`, if the runtime stage installs packages, if the build downloads and pipes a script into a shell, if `CGO_ENABLED=0` is missing, or if the dependency layer is not copied before the source. We proved it works by breaking the file: removing `USER` and changing the base to `golang:latest` produced the failures `image "golang:latest" is not pinned to a version` and `no USER line: the process would run as root`. A rule that nobody enforces lasts until the first deadline.',
      ],
      callout: {
        tone: 'warn',
        title: 'Secrets do not belong in an image',
        body: 'Anything you COPY or pass as a build argument is stored in a layer and can be read by anyone who can pull the image, even if a later layer deletes it. Pass secrets at run time through the environment or a mounted file from a secret store, never at build time.',
      },
    },
  ],
  takeaways: [
    'An image is layers; a container is a running image. Go\'s static binary lets the runtime image be tiny: 55.9 MB against a 374 MB builder.',
    'Use a multi-stage build: compile in one stage, copy only the binary into a distroless final stage, so no compiler, source or shell ships.',
    'Order instructions for the cache: go.mod and go.sum, then go mod download, then the source; build with CGO_ENABLED=0, -trimpath and stripped symbols.',
    'Pin base images, add a .dockerignore, run as a non-root user, and run read-only with all capabilities dropped; the process must be PID 1 to receive SIGTERM.',
    'Scan with govulncheck (13 stdlib findings on Go 1.27.1, none on 1.27.4), pin the patched toolchain, scan again on a schedule, and test the Dockerfile rules.',
  ],
  recall: [
    {
      prompt: 'Why copy go.mod and go.sum and download modules before copying the source?',
      answer: 'Layers are cached until their inputs change. Source changes every commit but dependencies rarely do, so this order reuses the dependency layer and avoids re-downloading modules.',
    },
    {
      prompt: 'What does a multi-stage build leave out of the final image?',
      answer: 'The compiler, module cache, source code and build tools: only the binary is copied from the build stage into the small runtime stage.',
    },
    {
      prompt: 'Why must the container\'s main process be the Go program rather than a shell wrapper?',
      answer: 'SIGTERM is delivered to PID 1. A wrapper shell would receive it and not forward it, so Go would never drain and the container would be killed mid-request.',
    },
    {
      prompt: 'Why does govulncheck report fewer findings than a list of vulnerable dependencies?',
      answer: 'It reports only vulnerabilities in functions your code can actually reach, which removes findings in code you never call.',
    },
  ],
  exercises: [
    {
      title: 'Build the payments service from the same Dockerfile and run it read-only',
      prompt:
        'Build a second image from the **same** Dockerfile with `--build-arg SERVICE=payments`, tagged `market-payments:phase11`. Run it read-only with all capabilities dropped and the environment it requires (`MARKET_DB_URL`, `MARKET_PSP_URL`, `MARKET_WEBHOOK_SECRET`). Show that its `/healthz` answers, that `docker stop` exits with code 0, and compare the two image sizes. Then write a test that fails if the Dockerfile ever stops being parameterised by `SERVICE`.',
      hints: [
        'The service name is the directory under `cmd/`, so `--build-arg SERVICE=payments` compiles `./cmd/payments`.',
        'The payments service listens on `PAYMENTS_HTTP_ADDR` (default `:8081`) for health and webhooks and on `PAYMENTS_GRPC_ADDR` for gRPC.',
        'In the test, assert the Dockerfile contains `ARG SERVICE=` and builds `./cmd/${SERVICE}` rather than a hard-coded path.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/deploycheck/files_test.go',
          code: `func TestOneDockerfileBuildsEveryService(t *testing.T) {
	df := read(t, "../../Dockerfile")
	if !strings.Contains(df, "ARG SERVICE=") {
		t.Error("the Dockerfile must take the service name as an argument so one file builds them all")
	}
	if !strings.Contains(df, "./cmd/\${SERVICE}") {
		t.Error("the build line must compile ./cmd/\${SERVICE}, not one fixed service")
	}
	for _, svc := range []string{"market", "payments", "gateway"} {
		if _, err := os.Stat("../../cmd/" + svc + "/main.go"); err != nil {
			t.Errorf("cmd/%s/main.go is missing: the image for it could not be built", svc)
		}
	}
}`,
        },
      ],
      explanation:
        'One parameterised Dockerfile means one set of rules (pinned, non-root, static) applies to every service, so a fix lands everywhere at once, and the test makes sure no service quietly gets its own weaker copy. In our build the payments image was 31 MB against 55.9 MB for the main service, because it links far fewer libraries, and it answered `/healthz` with a 200 and exited with code 0 on `docker stop`.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A multi-stage Dockerfile and .dockerignore for your marketplace producing a small non-root image, run read-only with all capabilities dropped, answering health and readiness, exiting 0 on SIGTERM, with a govulncheck run that reports no vulnerabilities and a test that guards the Dockerfile rules.',
    minutes: 90,
    steps: [
      'Write the two-stage Dockerfile and `.dockerignore`; build it, and record the final image size and the builder image size.',
      'Run it with `--read-only --cap-drop ALL --security-opt no-new-privileges`, call `/healthz` and `/readyz`, then `docker stop` it and record the exit code and the shutdown log lines.',
      'Run `govulncheck ./...`; if it reports standard-library findings, pin the fixed toolchain in go.mod, rebuild and run it again until it reports none.',
      'Write the Dockerfile policy test (multi-stage, pinned bases, USER, no runtime package install, CGO_ENABLED=0, dependency layer first), then break the file in two ways and watch it fail.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why does the marketplace image weigh 55.9 MB when the Go builder image is 374 MB?',
      [
        'Only the compiled binary is copied into a small runtime stage',
        'The Go compiler removes unused code from the builder image',
        'Docker compresses the final image more than any base image',
        'Alpine images are always smaller than any distroless images',
      ],
      0,
      'A multi-stage build discards the toolchain and source; only the static binary is copied into the distroless final stage.',
    ),
    q(
      undefined,
      'A developer changes one Go file and the build re-downloads every module. What is the likely cause?',
      [
        'The Dockerfile copies the whole source before downloading modules',
        'The Dockerfile pins its base images to exact version numbers',
        'The binary is built with CGO_ENABLED set to the value zero',
        'The runtime stage runs as the non-root user called nonroot',
      ],
      0,
      'If COPY . . comes before go mod download, any source change invalidates the dependency layer. Copy go.mod and go.sum first.',
    ),
    q(
      undefined,
      'docker stop on your container takes the full 10 second grace period and then kills it. What is the most likely cause?',
      [
        'The process is wrapped in a shell script and never sees SIGTERM',
        'The image runs as a non-root user which cannot be stopped',
        'The root filesystem is read-only so the process cannot exit',
        'The base image is pinned and so it ignores signals sent to it',
      ],
      0,
      'SIGTERM goes to PID 1. A shell wrapper does not forward it, so the program keeps running until SIGKILL.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this Dockerfile?',
      [
        'The final stage installs curl, adding a shell and tools to attack',
        'The first stage uses a pinned version of the Go compiler image',
        'The final stage uses a USER line that selects a non-root user',
        'The binary is built with the CGO_ENABLED value set to zero',
      ],
      0,
      'Installing tools into the runtime stage defeats the point of a minimal image: an intruder gets a shell and utilities. Keep the runtime stage to the binary.',
      `FROM golang:1.27.4-alpine AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -o /out/app ./cmd/market

FROM alpine:3.20
RUN apk add --no-cache curl bash
COPY --from=build /out/app /app
ENTRYPOINT ["/app"]`,
    ),
    q(
      undefined,
      'govulncheck on Go 1.27.1 found 13 standard library vulnerabilities. What was the fix?',
      [
        'Upgrade the Go toolchain to a patched version such as 1.27.4',
        'Remove the vulnerable packages from the go.mod requirements',
        'Add the findings to an ignore list and run the scan again',
        'Rebuild the image with the same toolchain but a new tag',
      ],
      0,
      'Standard library bugs live in the toolchain. Pinning the patched Go version fixed them, and the rescan reported none.',
    ),
    q(
      undefined,
      'A build argument holds an API key and is used in a RUN step. Why is that unsafe?',
      [
        'Layers store it, so anyone who can pull the image can read it',
        'Docker refuses to start any build that has an argument in it',
        'The key is sent to the registry in clear text on every pull',
        'Build arguments are limited to the length of sixteen characters',
      ],
      0,
      'Build-time values end up in image layers and history, even if a later step deletes them. Pass secrets at run time.',
    ),
  ],
};
