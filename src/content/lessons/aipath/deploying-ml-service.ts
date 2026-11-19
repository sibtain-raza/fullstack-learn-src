import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const deployingMlService: LessonSource = {
  id: 'aip-deploying-ml-service',
  title: 'Deploying a model service: FastAPI, containers, GPUs, Kubernetes and autoscaling',
  level: 'Advanced',
  summary:
    'How to package and run a model behind an API as a dependable service: a FastAPI app with model loading at startup, input bounds, concurrency limits, deadlines, health and readiness endpoints and request IDs, container images for ML (base images, weights, secrets, non-root, GPU containers), Kubernetes for model services (probes, resources, GPU scheduling, rollouts, autoscaling on the right signal), the managed alternatives, and a deployment checklist. Includes a runnable, tested service with a fake model.',
  objectives: [
    'Build an async model-serving API that loads the model once, bounds inputs and concurrency, enforces deadlines and exposes liveness and readiness',
    'Package it in a container with pinned dependencies, handled weights and secrets, and understand GPU container requirements',
    'Describe how Kubernetes runs it: probes, resource requests, GPU scheduling, rolling updates, pod disruption and autoscaling on queue or concurrency',
    'Choose between self-managed and managed serving, and use a pre-launch checklist covering reliability, cost, security and rollback',
  ],
  sections: [
    {
      heading: 'The service: a model behind an API, built to behave under load',
      paragraphs: [
        'A model in a notebook is not a service. Between the two lie the problems that the backend path of this app covers for ordinary services (HTTP, validation, timeouts, observability, containers, deployment), plus some that models add: **large artefacts** (weights of gigabytes), **slow startup** (loading takes seconds to minutes), **expensive concurrency** (one request may saturate a GPU), and **resource-bound compute** (inference blocks a thread or a device for a while). This lesson shows how to wrap a model so that it behaves well, using **FastAPI** and Python\'s asynchronous features (named for their popularity; any web framework works, and the research for this path did not verify framework details, so check the current FastAPI and Uvicorn documentation). If the model is a hosted API (an LLM provider), most of this still applies to your own gateway service: validation, limits, deadlines, retries and observability.',
        'The essential behaviours, each visible in the code below. **Load once at startup**, never per request: a lifespan hook loads the model into memory before the service reports itself ready. **Validate and bound the input**: maximum text length, allowed fields and sizes, so that one request cannot send a million tokens and monopolise the model or run up cost (unbounded input is both a cost and a denial-of-service risk). **Limit concurrency** with a semaphore sized to what the hardware can handle, and queue or reject the excess (HTTP 429 or 503) instead of letting latency explode. **Set a deadline** on every request so that a stuck call returns an error (504) instead of hanging forever. **Keep the event loop free**: inference is CPU or GPU-bound, so run it in a thread (`asyncio.to_thread`) or, better for heavy models, in a separate worker process or an inference server such as vLLM (the serving lesson), because a blocking call inside an `async` handler freezes every other request. Expose **liveness** (`/healthz`: the process is alive) and **readiness** (`/readyz`: the model is loaded and the service can take traffic) separately, because an orchestrator should restart a dead process but only route traffic to a ready one. Attach a **request id** to every response and log line, record the **model version** in responses and logs, and emit the metrics of the observability lesson (latency, tokens, errors).',
        '**Batching and throughput.** Many models are far more efficient when they process several inputs together (a GPU running a batch of 32 costs little more than a batch of 1). A service can add **micro-batching**: collect requests for a few milliseconds (say up to 10 ms or 16 requests), run them as one batch and return results to each caller, trading a small latency increase for much higher throughput. Inference servers (vLLM for language models, NVIDIA Triton, Hugging Face Text Embeddings Inference and similar, named from memory and to be verified) implement dynamic batching for you and are usually better than writing your own. **Statelessness** matters for scaling: keep the service stateless (no per-user state in memory) so that any replica can serve any request, and put sessions and memory in a database (the agent-memory lesson). **Graceful shutdown**: on a termination signal, mark the service not ready, finish in-flight requests, then exit, so that rolling deployments do not drop requests.',
      ],
      code: [
        {
          lang: 'python',
          file: 'model_service.py',
          code: `import asyncio
import time
import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request
from pydantic import BaseModel, Field


class FakeModel:
    """Stand-in for a real model so the service can be tested without GPUs or API keys. Same interface as the real one."""
    version = "classifier-2025-01"
    def predict(self, texts: list[str]) -> list[dict]:
        return [{"label": "payment" if "refund" in t.lower() else "other", "score": 0.9} for t in texts]


class PredictIn(BaseModel):
    text: str = Field(min_length=1, max_length=2000)             # validate and BOUND the input: unbounded prompts are a cost and DoS risk


class PredictOut(BaseModel):
    label: str
    score: float
    model_version: str
    request_id: str


state: dict = {}
DEADLINE_S = 5.0                                               # per-request deadline in seconds; configurable so tests can shrink it


@asynccontextmanager
async def lifespan(app: FastAPI):
    state["model"] = FakeModel()                                # load ONCE at startup, never per request
    state["sem"] = asyncio.Semaphore(8)                         # bound concurrent inference: protects memory and tail latency
    state["ready"] = True
    yield
    state["ready"] = False                                      # on shutdown, readiness goes false first so the load balancer drains us


app = FastAPI(lifespan=lifespan)


@app.middleware("http")
async def add_request_id_and_timing(request: Request, call_next):
    rid = request.headers.get("x-request-id", uuid.uuid4().hex[:12])
    t0 = time.perf_counter()
    response = await call_next(request)
    response.headers["x-request-id"] = rid
    response.headers["x-latency-ms"] = f"{(time.perf_counter() - t0) * 1000:.1f}"
    return response


@app.get("/healthz")                                            # liveness: the process is up
def healthz():
    return {"status": "ok"}


@app.get("/readyz")                                             # readiness: the model is loaded and we can take traffic
def readyz():
    if not state.get("ready"):
        raise HTTPException(status_code=503, detail="not ready")
    return {"status": "ready", "model_version": state["model"].version}


@app.post("/predict", response_model=PredictOut)
async def predict(body: PredictIn, request: Request):
    try:
        async with asyncio.timeout(DEADLINE_S):                 # a deadline: never let a request hang forever
            async with state["sem"]:
                # real models are CPU/GPU-bound: run them in a thread (or a separate worker) so the event loop stays responsive
                out = (await asyncio.to_thread(state["model"].predict, [body.text]))[0]
    except TimeoutError:
        raise HTTPException(status_code=504, detail="inference timed out")
    return PredictOut(**out, model_version=state["model"].version, request_id=request.headers.get("x-request-id", ""))


# ---- test it without running a server ----
from fastapi.testclient import TestClient

with TestClient(app) as client:                                 # the context manager runs startup and shutdown
    print(client.get("/readyz").json())
    r = client.post("/predict", json={"text": "Where is my refund?"}, headers={"x-request-id": "abc123"})
    print(r.status_code, r.json(), r.headers["x-request-id"])
    print(client.post("/predict", json={"text": ""}).status_code, "<- empty input is rejected with 422")
    print(client.post("/predict", json={"text": "x" * 5000}).status_code, "<- oversized input is rejected with 422")`,
        },
      ],
    },
    {
      heading: 'Containers, GPUs and Kubernetes',
      paragraphs: [
        '**Containers** make the service reproducible: the same image runs on your laptop, in CI and in production. For ML images, the usual practices apply with some additions. **Pin dependencies** (a lock file with exact versions; ML libraries are fragile across versions and CUDA builds), use a **slim base image** and a **multi-stage build** to keep images small, run as a **non-root user**, and never bake **secrets** (API keys) into the image: inject them at runtime from the platform\'s secret store. **Weights** need a deliberate choice: **bake them into the image** (simple, reproducible, huge images and slow pulls), **download at startup** from a model hub or object store (small image, slow cold start, a runtime dependency on the network and the hub, so pin the revision and cache), or **mount a shared volume** (fast start for many replicas, more infrastructure). Whichever you choose, record the model version and hash with the image. For safe loading use safetensors rather than pickle (the open-model ecosystem lesson).',
        '**GPU containers** need the host to provide the **NVIDIA driver** and the **NVIDIA Container Toolkit** (so that containers can see GPUs), and an image with a **CUDA runtime** compatible with both the driver and your framework build (for example the framework\'s own GPU image or an NVIDIA CUDA base image; compatibility rules between driver, CUDA and framework versions are a classic source of failures, so check current documentation). A GPU is a scarce, expensive resource: schedule exactly what you need, watch utilisation, and remember that an idle GPU costs the same as a busy one, the economics from the serving lesson. Tell the container what it may use with environment variables and runtime flags, and make the service **fail fast with a clear error** if a GPU is expected and absent, instead of silently falling back to a CPU that is a hundred times slower.',
        '**Kubernetes** (see the platform lessons *Containers and zero-downtime deploys* and *Kubernetes essentials* in the backend path for the fundamentals) runs the containers. For a model service, the points that matter: a **Deployment** with several replicas behind a **Service**; **readiness probes** that pass only after the model has loaded, and a **startup probe** with a generous timeout so that a slow load is not killed as unhealthy; **liveness probes** that detect a hung process; **resource requests and limits** for CPU and memory (memory limits that are too low cause out-of-memory kills during model load), and **GPU resources** requested as `nvidia.com/gpu` (with the NVIDIA device plugin installed), usually on a dedicated GPU node pool with taints so that only GPU workloads land there; **rolling updates** with `maxUnavailable` and `maxSurge` settings so that capacity is kept during a release (surging needs spare GPUs, which cost money), and a **PodDisruptionBudget** so that node maintenance does not take every replica at once; and **graceful termination** with a long enough `terminationGracePeriodSeconds` to drain in-flight requests.',
        '**Autoscaling** needs care. Scaling on **CPU utilisation**, the default, is usually the wrong signal for models, because GPU-bound services can be saturated while CPU is low. Better signals: **concurrent requests or queue depth per replica**, **requests per second against a measured capacity**, or **GPU utilisation** (exposed through custom or external metrics), using the Horizontal Pod Autoscaler with those metrics or KEDA for event-driven scaling (named from memory; verify the current options). Know your **cold start**: if loading a model takes three minutes, an autoscaler that reacts to a spike will be too late, so keep a **minimum number of warm replicas**, scale up early and scale down slowly, and consider scheduled scaling for predictable peaks. Use **spot or preemptible** instances for tolerant workloads (batch inference) and on-demand ones for latency-sensitive endpoints, with fallbacks. For canary and shadow rollouts, use the staged-rollout practices of the MLOps lesson, with the model version and the golden-set gate in the pipeline.',
        '**Managed alternatives.** You do not have to run Kubernetes. Cloud and platform services host models behind endpoints: serverless GPU platforms, managed endpoints from the major clouds, hosted open-model inference providers, and Hugging Face Inference Endpoints (named from memory, with features and prices that change quickly, so check current documentation). They trade control and unit cost for operations effort: scale-to-zero, built-in autoscaling and simple deployment, with limits on customisation, cold starts and data-residency options. Decide with the build-versus-buy reasoning of the serving lesson: team skills, volume and utilisation, latency and privacy needs, and the cost of an on-call rotation for GPU infrastructure. Whatever you choose, keep the service behind the thin interface and gateway of the earlier lessons so that the hosting choice is reversible.',
      ],
      code: [
        {
          lang: 'dockerfile',
          file: 'Dockerfile',
          code: `# Multi-stage build; versions pinned; non-root; no secrets baked in. Check current base image tags before using.
FROM python:3.12-slim AS build
WORKDIR /app
COPY requirements.lock .
RUN pip install --no-cache-dir --prefix=/install -r requirements.lock

FROM python:3.12-slim
RUN useradd --create-home --uid 10001 app
WORKDIR /app
COPY --from=build /install /usr/local
COPY --chown=app:app src/ ./src/
# Weights: either COPY them here (big image, simple), or download at startup with a PINNED revision into a cache volume.
ENV MODEL_REVISION=2025-01-15 HF_HOME=/models
USER app
EXPOSE 8000
# one worker per container: scale by replicas, so the orchestrator (not the process) owns concurrency
CMD ["uvicorn", "src.model_service:app", "--host", "0.0.0.0", "--port", "8000", "--timeout-graceful-shutdown", "30"]`,
        },
        {
          lang: 'yaml',
          file: 'deployment.yaml',
          code: `apiVersion: apps/v1
kind: Deployment
metadata: { name: classifier }
spec:
  replicas: 2
  strategy:
    rollingUpdate: { maxUnavailable: 0, maxSurge: 1 }        # keep full capacity during a release (needs one spare node or GPU)
  selector: { matchLabels: { app: classifier } }
  template:
    metadata: { labels: { app: classifier } }
    spec:
      terminationGracePeriodSeconds: 60                       # drain in-flight requests before exit
      containers:
        - name: api
          image: registry.example.com/classifier:2025-01-15   # immutable tag; never "latest"
          ports: [{ containerPort: 8000 }]
          env:
            - name: API_KEY
              valueFrom: { secretKeyRef: { name: classifier-secrets, key: api-key } }   # injected at runtime, not in the image
          resources:
            requests: { cpu: "1", memory: 4Gi }                # too-low memory limits cause OOM kills during model load
            limits: { memory: 6Gi }                             # for a GPU model add:  nvidia.com/gpu: 1  (requests and limits)
          startupProbe:                                         # allow a slow model load without being killed
            httpGet: { path: /healthz, port: 8000 }
            failureThreshold: 60
            periodSeconds: 5
          readinessProbe:                                       # receives traffic only once the model is loaded
            httpGet: { path: /readyz, port: 8000 }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /healthz, port: 8000 }
            periodSeconds: 10
---
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata: { name: classifier }
spec:
  minAvailable: 1                                               # node maintenance may not take every replica at once
  selector: { matchLabels: { app: classifier } }`,
        },
      ],
      walkthrough: {
        title: 'Taking an embedding-and-classify service from notebook to production',
        steps: [
          '**Start:** a notebook loads a sentence-embedding model and a classifier and labels support tickets. The team needs an API that handles 40 requests per second at peak with p95 latency under 300 ms, for a service with two replicas minimum.',
          '**Wrap it.** A FastAPI app loads both models in a lifespan hook, validates text length (at most 2,000 characters), limits concurrent inference with a semaphore of 8, enforces a 5-second deadline, exposes `/healthz` and `/readyz`, and returns the model version and a request id. A `FakeModel` with the same interface lets CI run the whole API test suite in seconds without weights.',
          '**Find the bottleneck.** A load test shows inference on one CPU core handles 18 requests per second, and long inputs blow up latency. They switch to a small distilled model, add micro-batching of up to 16 requests within 8 ms, and cap input length. Throughput per replica rises to 55 requests per second at p95 120 ms, with no GPU needed.',
          '**Containerise.** A multi-stage image with a lock file, a non-root user and the model downloaded at startup from the hub with a pinned revision and cached on a volume. They measure cold start (40 seconds) and set a startup probe of 5 minutes so that a slow load is not treated as a failure.',
          '**Kubernetes.** Two replicas with rolling updates (`maxUnavailable: 0`), readiness gated on model load, memory requests that avoid out-of-memory kills during loading, a pod disruption budget, and autoscaling on in-flight requests per pod (target 6) from 2 to 8 replicas, with a slow scale-down. CPU-based scaling had reacted too late in a first test.',
          '**Launch safely.** They canary 5 percent of traffic, compare labels with the old service on the golden set and live samples, watch latency, error rate and cost, and keep the previous image tag for rollback. A load test at 1.5 times expected peak, a failed-replica test and a rollback drill are in the pre-launch checklist, along with alerts on readiness failures and p95 latency.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Never scale a model service on CPU alone',
        body: 'GPU-bound and batching services can be saturated while CPU looks idle. Scale on in-flight requests, queue depth or measured capacity, and keep warm replicas because model load takes time.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'For the platform fundamentals, read *Containers and zero-downtime deploys* and *Kubernetes essentials* in the backend path of this app. The FastAPI and Uvicorn documentation cover lifespan hooks, dependencies and deployment; the Docker and Kubernetes documentation cover multi-stage builds, probes, resources and autoscaling; the NVIDIA Container Toolkit and device plugin documentation cover GPUs; and the vLLM, Triton and Text Embeddings Inference projects document inference servers with dynamic batching (all named from memory and not fetched, so confirm current versions and flags). The MLOps and serving lessons of this track cover rollout strategy and capacity maths.',
      ],
    },
  ],
  takeaways: [
    'Wrap the model in a service that loads once at startup, bounds input size, limits concurrency, enforces deadlines and exposes separate liveness and readiness checks.',
    'Keep the event loop free: run inference in a thread, a worker process or an inference server, and use micro-batching for throughput.',
    'Keep the service stateless, log request ids and model versions, and shut down gracefully so rolling releases drop nothing.',
    'Containers: pinned dependencies, slim multi-stage images, non-root, secrets injected at runtime, and a deliberate weights strategy (bake, download with pinned revision, or mount).',
    'GPUs need the driver, container toolkit and compatible CUDA; schedule them on dedicated nodes and fail fast if the GPU is missing.',
    'On Kubernetes use startup and readiness probes, right-sized memory, rolling updates and disruption budgets; autoscale on in-flight requests or queue depth with warm minimum replicas, and consider managed endpoints.',
  ],
  recall: [
    {
      prompt: 'Why separate liveness from readiness?',
      answer: 'Liveness says the process is alive and should be restarted if not; readiness says the model is loaded and traffic may be routed, so a slow-loading replica is not restarted or sent requests too early.',
    },
    {
      prompt: 'Why bound input size and concurrency in a model API?',
      answer: 'Unbounded inputs and unlimited concurrent requests raise cost, exhaust memory and blow up tail latency, and enable denial of service.',
    },
    {
      prompt: 'Why is CPU a poor autoscaling signal for model services?',
      answer: 'GPU-bound or batching services can be saturated while CPU is low; in-flight requests, queue depth or measured capacity track real load.',
    },
    {
      prompt: 'What are three ways to handle model weights in a container?',
      answer: 'Bake them into the image, download them at startup with a pinned revision and a cache, or mount a shared volume, each trading image size, cold start and dependencies.',
    },
    {
      prompt: 'Why keep warm minimum replicas for a model service?',
      answer: 'Loading a model takes seconds to minutes, so scaling up on demand reacts too late to a spike.',
    },
  ],
  exercises: [
    {
      title: 'Ship a model service with tests, a container and a load test',
      prompt:
        '(1) Wrap a model you built earlier (classifier, embedder or an LLM gateway) in the FastAPI template with input bounds, a semaphore, a deadline, health and readiness endpoints, request ids and model version in responses. (2) Write tests with `TestClient` and a fake model covering readiness before and after startup, validation errors, the timeout path (a fake that sleeps) and request-id propagation. (3) Write the Dockerfile and build it, recording the image size and the cold-start time. (4) Load-test at concurrency 1, 8 and 32 and record p50 and p95 latency and throughput, then add micro-batching or a smaller model and measure again. (5) Write a Kubernetes deployment with probes, resource requests and a disruption budget, and describe the autoscaling signal and warm minimum you would choose and why. (6) Run through the pre-launch checklist and note what you could not test locally.',
      hints: [
        'Test the timeout path with a fake model that sleeps longer than the deadline.',
        'Use `with TestClient(app)` so that startup and shutdown hooks run.',
        'Measure cold start from container start to the first successful readiness check.',
        'Keep the load test shape realistic: real input lengths and a mix of short and long requests.',
      ],
      solution: [
        {
          lang: 'python',
          file: 'test_service.py',
          code: `import model_service
from model_service import app, state

from fastapi.testclient import TestClient

def test_not_ready_until_the_model_is_loaded():
    with TestClient(app) as client:
        state["ready"] = False                                 # simulate a replica that has not finished loading
        assert client.get("/readyz").status_code == 503
        assert client.get("/healthz").status_code == 200       # alive, but not ready for traffic
        state["ready"] = True
        assert client.get("/readyz").status_code == 200

def test_validation_bounds_input():
    with TestClient(app) as client:
        assert client.post("/predict", json={"text": ""}).status_code == 422
        assert client.post("/predict", json={"text": "x" * 5000}).status_code == 422

def test_request_id_is_propagated():
    with TestClient(app) as client:
        r = client.post("/predict", json={"text": "refund please"}, headers={"x-request-id": "rid-1"})
        assert r.headers["x-request-id"] == "rid-1" and r.json()["request_id"] == "rid-1"

def test_slow_model_hits_the_deadline():
    class Slow:
        version = "slow"
        def predict(self, texts):
            import time; time.sleep(0.3)
            return [{"label": "x", "score": 0.1}]
    with TestClient(app) as client:
        state["model"], model_service.DEADLINE_S = Slow(), 0.05   # shrink the deadline in the service's own module
        try:
            assert client.post("/predict", json={"text": "hi"}).status_code == 504
        finally:
            model_service.DEADLINE_S = 5.0`,
        },
      ],
      explanation:
        'The service is tested with a fake model and no server process. Readiness, validation and request-id behaviour are deterministic, and the deadline path is exercised with a deliberately slow fake, which in a real project would use a configurable deadline.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A tested model-serving API with bounds, concurrency limit, deadline, health and readiness and request ids; a container image with measured size and cold start; load-test results at three concurrency levels; Kubernetes manifests with probes and a disruption budget; and a completed pre-launch checklist.',
    minutes: 180,
    steps: [
      'Wrap your model in the service template and write the TestClient tests with a fake model.',
      'Write and build the Dockerfile with a pinned revision strategy for weights, and record image size and cold start.',
      'Load-test at concurrency 1, 8 and 32 with realistic inputs, add micro-batching or a smaller model, and compare.',
      'Write the Deployment, Service and PodDisruptionBudget with probes and resources, and choose an autoscaling signal with a warm minimum.',
      'Write the pre-launch checklist (load test at 1.5 times peak, failed-replica test, rollback drill, alerts, secrets, cost) and mark what you verified.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why should the model be loaded in a startup hook instead of inside the request handler?',
      [
        'Loading takes minutes and would repeat on every request',
        'Request handlers cannot import any libraries that load model weights',
        'Startup hooks make the model more accurate than a handler would',
        'The model can only be used once before it needs a fresh restart',
      ],
      0,
      'Per-request loading would add the full load time to every call. Loading once and reporting readiness afterwards keeps requests fast.',
    ),
    q(
      'Spot the bug',
      'An async handler calls a blocking GPU inference function directly. Under load, health checks time out and unrelated requests stall. What is wrong?',
      [
        'The blocking call freezes the event loop: use a thread or worker',
        'The handler should be synchronous because async handlers cannot call models',
        'The health check endpoint should run the same inference call each time',
        'The semaphore must be removed so that every request runs at the same moment',
      ],
      0,
      'A blocking call inside an async handler stops the event loop from serving anything else. Offload inference to threads, processes or an inference server.',
      `@app.post("/predict")\nasync def predict(body):\n    return model.predict(body.text)   # blocks the loop`,
    ),
    q(
      'Which is better',
      'What is the best autoscaling signal for a GPU-bound model service?',
      [
        'In-flight requests or queue depth per replica',
        'CPU utilisation averaged across all of the pods',
        'The number of lines of code in the latest release',
        'Memory used by the logging sidecar in each pod',
      ],
      0,
      'GPU-bound services can be saturated with low CPU. Concurrency or queue depth reflects real load.',
    ),
    q(
      undefined,
      'A model takes three minutes to load. Which Kubernetes setting prevents it from being killed during startup?',
      [
        'A startup probe with a generous failure threshold',
        'A liveness probe with a one second timeout and no threshold',
        'A readiness probe that always returns success at once',
        'A pod disruption budget with a minimum of zero replicas',
      ],
      0,
      'A startup probe holds off the other probes while a slow load completes, so the pod is not restarted prematurely.',
    ),
    q(
      'Predict the output',
      'With the example service, what status code does a POST to `/predict` return for a body with an empty `text` field?',
      [
        '422, because validation rejects it before the handler runs',
        '200, because the empty string is a valid input for any model',
        '504, because the model times out while reading an empty input',
        '404, because there is no model for an input of length zero',
      ],
      0,
      'The `min_length=1` constraint makes FastAPI return 422 Unprocessable Entity during request validation.',
      `client.post("/predict", json={"text": ""}).status_code`,
    ),
    q(
      undefined,
      'Where should an API key for the model provider live in a containerised deployment?',
      [
        'In the platform secret store, injected into the container at runtime',
        'In the Dockerfile as an ENV line so that every build includes it',
        'In the image layers, inside a configuration file in the repository',
        'In the request logs, so that engineers can find it easily later',
      ],
      0,
      'Secrets baked into images leak through registries and layers. Inject them at runtime from a secret store.',
    ),
  ],
};
