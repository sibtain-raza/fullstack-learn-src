import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const pythonServices: LessonSource = {
  id: 'aip-python-services',
  title: 'Python services: a model behind FastAPI, tested, containerised and ready to deploy',
  level: 'Intermediate',
  summary:
    'Turning a model call into a small, reliable HTTP service: typed request and response contracts with Pydantic, one pooled async client, timeouts that map to honest status codes, a streaming endpoint, a health check, tests that need no network or API key, API-key authentication, and a Dockerfile that builds quickly and runs as a non-root user. Most AI engineer postings expect you to ship something other people can call.',
  objectives: [
    'Expose a model call as a FastAPI endpoint with validated input and a typed response',
    'Share one pooled HTTP client, set timeouts, and map provider failures to 502 and 504',
    'Test the service with a fake model through dependency overrides, with no network or key',
    'Package it in a container that caches dependencies, runs as a non-root user and takes secrets from the environment',
  ],
  sections: [
    {
      heading: 'An endpoint is a contract',
      paragraphs: [
        'Everything in this path so far runs on your machine in a script or notebook. A job asks for more: a service that other programs call, that survives bad input, slow providers and restarts, and that someone else can run. The usual shape in Python is **FastAPI** (a web framework built on type hints) served by **uvicorn** (an async server). FastAPI uses **Pydantic** models to describe the request and the response, so the contract is code: a request that does not match is rejected with a 422 before your function runs, and the response is validated and documented automatically at `/docs`. For an LLM service that validation has a direct money benefit, because rejecting an empty or ten-thousand-character question costs nothing, while passing it to the model costs tokens.',
        'Three decisions in the sample below matter more than the framework. **First, the model client is created once per process**, in the application\'s lifespan, and reused by every request. Creating a client per request throws away connection pooling and adds a handshake to every call. The lifespan function also closes the client on shutdown, which is the graceful-shutdown hook. **Second, the endpoint depends on a small interface** (`Llm`) rather than on a provider, injected with `Depends`. The real implementation lives in one class, and tests replace it with a fake, so no test needs a network or an API key. **Third, failures are translated**: a provider timeout becomes a 504 and any other provider error becomes a 502, so callers and dashboards can tell "your request was bad" (4xx) from "our upstream failed" (5xx) from "it was slow" (504). Returning a 500 with a stack trace for everything teaches nobody anything.',
        'The sample also has a **streaming** endpoint. Users judge a chat feature by the time to the first token, so sending text as it is produced matters. The simplest standard way is **server-sent events**: the response has the content type `text/event-stream` and each message is a line `data: ...` followed by a blank line, ending with a sentinel such as `[DONE]`. `StreamingResponse` takes an async generator, which maps neatly onto a provider\'s streaming API (the sample yields one piece to stay provider-neutral; replace it with your provider\'s stream). A **health endpoint** that answers without calling the model gives the platform a cheap way to know the process is alive. Keep it separate from any readiness check that touches dependencies.',
      ],
      code: [
        {
          lang: 'python',
          file: 'app.py',
          code: `import os
from contextlib import asynccontextmanager
from typing import AsyncIterator, Protocol

import httpx
from fastapi import Depends, FastAPI, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field


class Llm(Protocol):
    async def complete(self, question: str) -> str: ...
    def stream(self, question: str) -> AsyncIterator[str]: ...


class HttpLlm:
    """The real client. Provider details live here, so the endpoint and its tests never see them."""

    def __init__(self, client: httpx.AsyncClient, url: str, key: str):
        self.client, self.url, self.key = client, url, key

    async def complete(self, question: str) -> str:
        response = await self.client.post(
            self.url, headers={"Authorization": f"Bearer {self.key}"}, json={"question": question}
        )
        response.raise_for_status()
        return response.json()["answer"]

    async def stream(self, question: str) -> AsyncIterator[str]:
        yield await self.complete(question)       # replace with the provider's streaming call


@asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.http = httpx.AsyncClient(timeout=httpx.Timeout(20.0, connect=3.0))   # one pooled client for the whole process
    yield
    await app.state.http.aclose()                                                  # graceful shutdown


app = FastAPI(lifespan=lifespan)


def get_llm() -> Llm:
    return HttpLlm(app.state.http, os.environ["LLM_URL"], os.environ["LLM_API_KEY"])   # secrets come from the environment


class AskRequest(BaseModel):
    question: str = Field(min_length=1, max_length=2000)       # reject bad input before it costs tokens


class AskResponse(BaseModel):
    answer: str


@app.get("/healthz")
async def healthz() -> dict:
    return {"status": "ok"}                                    # liveness: the process is up, no model call


@app.post("/ask", response_model=AskResponse)
async def ask(body: AskRequest, llm: Llm = Depends(get_llm)) -> AskResponse:
    try:
        return AskResponse(answer=await llm.complete(body.question))
    except httpx.TimeoutException:
        raise HTTPException(status_code=504, detail="model timed out")
    except httpx.HTTPError:
        raise HTTPException(status_code=502, detail="model provider failed")


@app.post("/ask/stream")
async def ask_stream(body: AskRequest, llm: Llm = Depends(get_llm)) -> StreamingResponse:
    async def events():
        async for piece in llm.stream(body.question):
            yield f"data: {piece}\\n\\n"                         # server-sent events framing
        yield "data: [DONE]\\n\\n"
    return StreamingResponse(events(), media_type="text/event-stream")`,
        },
        {
          lang: 'python',
          file: 'test_app.py',
          code: `import httpx
from fastapi.testclient import TestClient

from app import app, get_llm


class FakeLlm:
    def __init__(self, error: Exception | None = None):
        self.error = error

    async def complete(self, question: str) -> str:
        if self.error:
            raise self.error
        return f"echo: {question}"

    async def stream(self, question: str):
        for word in question.split():
            yield word


def client(llm) -> TestClient:
    app.dependency_overrides[get_llm] = lambda: llm       # no network, no key, no cost
    return TestClient(app)


def test_ask_returns_the_answer():
    r = client(FakeLlm()).post("/ask", json={"question": "hi"})
    assert r.status_code == 200 and r.json() == {"answer": "echo: hi"}


def test_empty_and_oversized_questions_are_rejected_before_the_model():
    c = client(FakeLlm())
    assert c.post("/ask", json={"question": ""}).status_code == 422
    assert c.post("/ask", json={"question": "x" * 2001}).status_code == 422


def test_provider_timeout_becomes_504_and_failure_502():
    assert client(FakeLlm(httpx.ReadTimeout("slow"))).post("/ask", json={"question": "hi"}).status_code == 504
    assert client(FakeLlm(httpx.ConnectError("down"))).post("/ask", json={"question": "hi"}).status_code == 502


def test_stream_uses_sse_framing_and_ends_with_done():
    r = client(FakeLlm()).post("/ask/stream", json={"question": "a b"})
    assert r.headers["content-type"].startswith("text/event-stream")
    assert r.text == "data: a\\n\\ndata: b\\n\\ndata: [DONE]\\n\\n"


def test_health_needs_no_model():
    assert TestClient(app).get("/healthz").json() == {"status": "ok"}`,
        },
      ],
      callout: {
        tone: 'tip',
        title: 'Fake the model, not the framework',
        body: 'Tests that override the model dependency exercise the real routing, validation, status codes and streaming framing. Mocking inside the framework would test your mocks.',
      },
    },
    {
      heading: 'Packaging it so it runs the same everywhere',
      paragraphs: [
        'A **container image** bundles the code, the Python version and the dependencies, so "it works on my machine" becomes "it works in this image". The Dockerfile below follows habits worth copying. It starts from a slim official Python base, **copies the dependency list before the code** so the slow `pip install` layer is cached until the requirements change, runs as a **non-root user** (a compromised process then has fewer rights), and binds uvicorn to `0.0.0.0` because inside a container `127.0.0.1` is unreachable from outside. A `.dockerignore` keeps virtual environments, git history and `.env` files out of the image, since anything copied into an image can be extracted from it.',
        '**Secrets never go into the image.** The provider URL and key arrive as environment variables when the container starts (`--env-file` locally, the platform\'s secret store in production), which is why `get_llm` reads `os.environ` at request time rather than baking values in at build time. Pin your dependencies with a lock file so that a build next month installs the same versions you tested. Model-serving images that bundle weights are a different, much heavier subject, covered in the serving lesson; this one is an application service that calls a model over HTTP.',
      ],
      code: [
        {
          lang: 'dockerfile',
          file: 'Dockerfile',
          code: `FROM python:3.12-slim

ENV PYTHONUNBUFFERED=1 PIP_NO_CACHE_DIR=1
WORKDIR /app

# Copy the dependency list first: this layer is rebuilt only when requirements change, not on every code edit
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY app.py .

# Do not run as root inside the container
RUN useradd --create-home appuser
USER appuser

EXPOSE 8000
# Bind to 0.0.0.0 so the port is reachable from outside the container; secrets arrive as environment variables at run time
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "8000"]

# requirements.txt (pin exact versions with a lock file in a real project):
#   fastapi
#   uvicorn
#   httpx
#
# .dockerignore:  .venv  __pycache__  .git  .env
# build:  docker build -t ask-service .
# run:    docker run --rm -p 8000:8000 --env-file .env.local ask-service`,
        },
      ],
    },
    {
      heading: 'Running it for real',
      paragraphs: [
        'Deployment targets differ (a container service on a cloud, a Kubernetes cluster, a small VM), but they ask the same questions, and the answers belong in the service. **Timeouts at every layer**: the client timeout to the provider must be shorter than the platform\'s request timeout, which must be shorter than the caller\'s, or you get gateway errors with no explanation. **Concurrency**: async handlers let one process wait on many model calls at once, but you still need a cap (a semaphore around provider calls, as in the Python lesson) so a spike does not exhaust rate limits. **Authentication and rate limits**: a public endpoint that spends your tokens is an open wallet, so require a key (see the exercise) and limit requests per caller. **Logs and request ids**: write one structured log line per request with an id, the status, the latency and token counts, and never the full prompt if it may contain personal data, which feeds the observability lesson.',
        'Finally, treat the first deploy as an experiment with a rollback. Ship the image, call `/healthz`, send one real request, watch the logs, and keep the previous version one command away. A model service you can redeploy in minutes and roll back in seconds is worth more in an interview, and at work, than a clever one nobody can run.',
      ],
      walkthrough: {
        title: 'One request through the service',
        steps: [
          '**Request arrives.** A caller sends `POST /ask` with `{"question": "What is our refund window?"}` and an API key header. The authentication dependency compares the key in constant time and lets the request through.',
          '**Validation.** FastAPI parses the body into `AskRequest`. A question of 0 or more than 2000 characters would be rejected here with a 422, before any model call or cost.',
          '**Dependency injection.** `get_llm` builds the real client around the shared pooled `httpx.AsyncClient` stored on `app.state`, using the URL and key from the environment. In tests the same dependency returns a fake.',
          '**The model call.** The handler awaits `llm.complete`. While it waits, the event loop serves other requests. A read timeout raises `httpx.TimeoutException`; other failures raise `httpx.HTTPError`.',
          '**Translation.** The timeout becomes a 504 "model timed out" and any other provider error a 502, so the caller can tell a slow upstream from a failed one. On success the answer is wrapped in `AskResponse` and validated on the way out.',
          '**After the response.** One structured log line records the request id, status, latency and token counts. On shutdown the lifespan closes the shared client.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The FastAPI documentation ([fastapi.tiangolo.com](https://fastapi.tiangolo.com)) covers dependencies, lifespan events, testing and streaming in detail, and the Docker documentation ([docs.docker.com](https://docs.docker.com)) covers image layering, multi-stage builds and `.dockerignore`. Framework details change between versions, so check the current docs for the lifespan and testing APIs rather than copying this lesson\'s snippets blindly. Hiring analyses in 2026 list Python as the most common requirement and ask for deployment experience (containers and a cloud) alongside LLM and RAG skills, which is why this lesson sits beside the model-API one.',
      ],
    },
  ],
  takeaways: [
    'Describe requests and responses with Pydantic models, so bad input is rejected before it costs tokens and the contract is documented automatically.',
    'Create one pooled async client per process in the lifespan and close it on shutdown; do not build a client per request.',
    'Depend on a small interface and inject it, so tests swap in a fake model and need no network or key.',
    'Map failures honestly: 4xx for bad requests, 504 for provider timeouts, 502 for other provider failures.',
    'Build images that cache dependencies, run as a non-root user and bind to 0.0.0.0, and keep secrets in environment variables, never in the image.',
    'Set timeouts at every layer, cap concurrency, require authentication, log per request, and always keep a rollback ready.',
  ],
  recall: [
    {
      prompt: 'Why create the HTTP client in the lifespan instead of in each request?',
      answer: 'One pooled client reuses connections and avoids a handshake per call, and the lifespan closes it cleanly on shutdown.',
    },
    {
      prompt: 'How do you test an endpoint that calls a paid model?',
      answer: 'Inject the model through a dependency and override it with a fake in tests, so the real routing and validation run with no network or key.',
    },
    {
      prompt: 'What status codes should provider failures map to?',
      answer: '504 when the provider times out and 502 for other provider errors, which separates upstream problems from bad requests (4xx).',
    },
    {
      prompt: 'Why copy requirements.txt before the code in a Dockerfile?',
      answer: 'The slow install layer is cached and rebuilt only when the requirements change, not on every code edit.',
    },
    {
      prompt: 'Where do API keys belong when running in a container?',
      answer: 'In environment variables supplied at run time or in the platform secret store, never baked into the image.',
    },
  ],
  exercises: [
    {
      title: 'Protect the endpoint with an API key',
      prompt:
        'Add a dependency `require_key` that reads the `x-api-key` header and compares it with the `SERVICE_API_KEY` environment variable in constant time. It must return 401 for a missing or wrong key, and it must also return 401 when the server has no key configured at all, so a forgotten variable never leaves the service open. Attach it to `/ask` and test all three cases.',
      hints: [
          'Use `secrets.compare_digest` instead of `==` so the comparison time does not leak how many characters matched.',
          'Check for an empty expected key first: comparing an empty header with an empty key would otherwise match.',
          'Attach it with `dependencies=[Depends(require_key)]` on the route, and use `monkeypatch.setenv` in tests.',
        ],
      solution: [
          {
            lang: 'python',
            file: 'ex_auth.py',
            code: `import os
import secrets

from fastapi import Header, HTTPException


async def require_key(x_api_key: str = Header(default="")) -> None:
    expected = os.environ.get("SERVICE_API_KEY", "")
    # compare_digest takes the same time however many characters match; an empty expected key must never let anyone in
    if not expected or not secrets.compare_digest(x_api_key, expected):
        raise HTTPException(status_code=401, detail="missing or wrong API key")


# in app.py:   @app.post("/ask", dependencies=[Depends(require_key)])`,
          },
          {
            lang: 'python',
            file: 'test_ex_auth.py',
            code: `from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from ex_auth import require_key

demo = FastAPI()


@demo.get("/private", dependencies=[Depends(require_key)])
async def private() -> dict:
    return {"ok": True}


def test_key_is_required(monkeypatch):
    monkeypatch.setenv("SERVICE_API_KEY", "s3cret")
    c = TestClient(demo)
    assert c.get("/private").status_code == 401
    assert c.get("/private", headers={"x-api-key": "nope"}).status_code == 401
    assert c.get("/private", headers={"x-api-key": "s3cret"}).status_code == 200


def test_an_unset_server_key_locks_everyone_out(monkeypatch):
    monkeypatch.delenv("SERVICE_API_KEY", raising=False)
    assert TestClient(demo).get("/private", headers={"x-api-key": ""}).status_code == 401`,
          },
        ],
      explanation:
        'Failing closed matters as much as checking the key: the empty-key branch stops a missing environment variable from silently making the service public. The constant-time comparison is a cheap habit that closes a timing side channel.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A containerised FastAPI service in front of a real model API with validation, one pooled client, 502 and 504 mapping, a streaming endpoint, API-key auth, a green test suite that uses a fake model, and an image you have built and run locally.',
    minutes: 120,
    steps: [
      'Write the service from the lesson around your own provider, keeping the provider details inside one class.',
      'Write tests with a fake model for validation errors, 502, 504, the streaming framing and authentication.',
      'Write the Dockerfile and `.dockerignore`, build the image, and run it with an env file; call `/healthz` and `/ask` with curl.',
      'Add one structured log line per request with an id, status and latency, and check that no prompt text is logged.',
      'Deploy the image to any container host you can reach, call it once, then redeploy the previous version to practise a rollback.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why should the HTTP client for the provider be created once in the lifespan rather than inside each request handler?',
      [
        'It reuses pooled connections across requests',
        'It makes the provider answer much faster for every user',
        'FastAPI forbids clients inside handlers',
        'It removes the need for any timeout',
      ],
      0,
      'A shared client keeps connections open and avoids a handshake for every call, and the lifespan hook closes it on shutdown.',
    ),
    q(
      'Spot the bug',
      'A request with an empty question reaches the model and is billed. What is missing from the model?',
      [
        'Length limits on the question field',
        'A second route for empty questions',
        'An async keyword on the class itself',
        'A longer provider timeout setting',
      ],
      0,
      'Field constraints reject bad input with a 422 before the handler runs, so nothing is sent to the model or billed.',
      `class AskRequest(BaseModel):
    question: str`,
    ),
    q(
      'Which is better',
      'The provider times out. Which response should your service return?',
      [
        '504 with a short message that the model was slow',
        '200 with an empty answer so callers continue',
        '500 with the complete stack trace placed inside the response body',
        '404 because the model result was not found',
      ],
      0,
      'A 504 tells callers and dashboards the upstream was slow. A 200 hides the failure and a 500 with a trace leaks internals.',
    ),
    q(
      'Predict the output',
      'What does the streaming test expect as the response body for the question "a b", given the fake model yields each word?',
      [
        'data: a, data: b and data: [DONE], each ending in a blank line',
        'A single JSON object containing both words as a list value',
        'Only the final word followed by a newline character',
        'Nothing, because streaming bodies cannot be read',
      ],
      0,
      'Server-sent events frame each piece as a data line plus a blank line, and the sentinel [DONE] closes the stream.',
      `r = client.post("/ask/stream", json={"question": "a b"})
assert r.text == "data: a\\n\\ndata: b\\n\\ndata: [DONE]\\n\\n"`,
    ),
    q(
      undefined,
      'Where should the provider API key live when the service runs in a container?',
      [
        'In an environment variable set at run time',
        'In a constant defined inside the application source file',
        'In the Dockerfile as an ENV line',
        'In a file copied into the image',
      ],
      0,
      'Anything inside an image can be extracted, so secrets are supplied at run time from the environment or a secret store.',
    ),
    q(
      'Which is better',
      'Which Dockerfile ordering rebuilds fastest after a small code edit?',
      [
        'Copy requirements, install, then copy the code',
        'Copy everything first, then run the install',
        'Install dependencies after the final command',
        'Copy the code twice before installing anything',
      ],
      0,
      'Putting the install before the code means the slow layer is reused from cache until the requirements actually change.',
    ),
  ],
};
