import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const deployModels: LessonSource = {
  id: 'aip-deploy-models',
  title: 'Deploying model workloads: choosing where to run, GPU sizing, autoscaling and Kubernetes basics',
  level: 'Advanced',
  summary:
    'Where and how to run a model you serve yourself: the ladder from hosted API to managed endpoint, serverless GPU, a dedicated GPU machine and a cluster; sizing memory for weights and cache; why cold starts are the defining problem; autoscaling on work in flight instead of CPU; the few Kubernetes objects a model service needs; safe rollouts; and the utilisation arithmetic that decides whether any of it is cheaper than an API.',
  objectives: [
    'Choose between a hosted API, a managed endpoint, serverless GPU, a dedicated GPU and a cluster using volume, latency and operations as the criteria',
    'Size a GPU deployment from weights and cache, and explain cold starts and how to reduce them',
    'Autoscale on in-flight work with a cooldown, and compute the break-even volume against an API',
    'Read and write a minimal Kubernetes Deployment for a GPU model server with the right probes',
  ],
  sections: [
    {
      heading: 'The ladder of places to run a model',
      paragraphs: [
        'The serving lesson explained how an inference server works. This one is about where it lives and how it keeps living. Think of a ladder, from least to most responsibility. At the bottom is a **hosted API**: you send requests and pay per token, with nothing to operate. Next is a **managed endpoint**, where a platform runs your chosen or fine-tuned model on its GPUs and you pay for the capacity. Then **serverless GPU**, which starts containers on demand and can scale to zero, so you pay only while requests run. Then a **dedicated GPU** machine or instance that you rent by the hour and manage yourself, and finally a **cluster** (usually Kubernetes) with GPU nodes, autoscaling and several models. Every step up buys control, privacy or lower cost at high volume, and charges for it in engineering time and in capacity you pay for even when idle.',
        'Choose by four criteria. **Volume**: steady high volume favours owned capacity, while spiky or low volume favours pay-per-use. **Latency**: a model that is already loaded answers in milliseconds to seconds, while one that has to start cold can take minutes, which rules scale-to-zero out of interactive features unless you accept that. **Control and data rules**: some data cannot leave your environment, and some models are not offered by any provider. **Operations capacity**: a cluster needs people who can run it. The honest default for most teams is to stay on a hosted API until the numbers from the cost lesson say otherwise, and to move one rung at a time, measuring at each step.',
        'Size the machine with the arithmetic from the inference lesson. The weights need parameters times bytes per parameter (a 7-billion-parameter model at 16-bit precision is about 14 GB), and the KV cache grows with the number of concurrent sequences and their lengths, plus working memory and headroom. A model that barely fits has no room for batching, so throughput collapses. Quantisation shrinks the weights and frees memory for the cache, which is why it appears in almost every real deployment. Pick the smallest GPU where the model, a realistic cache and a safety margin fit, then load test to find how many concurrent requests one replica serves at your latency target, because that number drives everything below.',
      ],
    },
    {
      heading: 'Cold starts, autoscaling and Kubernetes basics',
      paragraphs: [
        'The defining problem of model deployment is the **cold start**. Starting a replica means scheduling onto a GPU node, pulling a container image that can be many gigabytes, loading tens of gigabytes of weights into GPU memory and warming up. Expect minutes, not seconds. This shapes every other decision. Keep at least one replica running for interactive traffic. Bake or cache weights close to the node (a persistent volume or local disk) instead of downloading them on every start. Prefer smaller or quantised models where quality allows. And make the health checks understand loading: a **readiness** probe should only report ready once the model can answer, with a generous initial delay, and a **liveness** probe must not kill a pod that is still legitimately loading.',
        '**Autoscaling** needs the right signal. CPU utilisation is a poor guide because a GPU can be saturated while the CPU idles. Scale on **work in flight**: concurrent requests, queue depth or time-in-queue. The `desired_replicas` function divides in-flight work by what one replica can serve and clamps to a minimum and maximum. The maximum is a deliberate cost and quota limit. The scale-down side needs care: because a new replica takes minutes to appear, scaling down eagerly and up again causes flapping, so hold capacity for a cooldown before removing it. Scale-to-zero is a cost option for rare workloads, and the price is a cold start on the first request after idle.',
        'Kubernetes gives you the vocabulary. A **Deployment** keeps a number of identical pods running and performs rolling updates. A **Service** gives them one stable address. **Resource requests and limits** tell the scheduler what a pod needs, including GPUs, which appear as an extended resource such as `nvidia.com/gpu` and require the cluster\'s GPU device plugin or operator. **Node selectors and taints** keep GPU workloads on GPU nodes and other workloads off them. A **HorizontalPodAutoscaler** can scale on custom metrics such as in-flight requests if a metrics adapter exposes them, and a **PodDisruptionBudget** limits how many replicas maintenance can take down at once. The manifest below is a minimal model server: one GPU per pod, a readiness probe that waits two minutes before the first check. Treat it as a shape to adapt, because details depend on your cluster and serving framework.',
      ],
      code: [
        {
          lang: 'python',
          file: 'scaling.py',
          code: `import math


def desired_replicas(in_flight: int, per_replica: int, current: int, min_r: int = 1, max_r: int = 8, scale_down_after_idle: int = 0) -> int:
    """Scale on work in flight (concurrent requests or queue depth), not on CPU: a GPU can be saturated while the CPU idles.
    per_replica is how many concurrent requests one replica serves at an acceptable latency, found by load testing."""
    needed = math.ceil(in_flight / per_replica) if in_flight > 0 else 0
    target = max(min_r, min(max_r, needed))
    if target < current and scale_down_after_idle > 0:
        return current                    # hold capacity during the cool-down: loading a model takes minutes, so do not flap
    return target


def breakeven_requests_per_hour(gpu_usd_per_hour: float, api_usd_per_request: float, own_usd_per_request_marginal: float = 0.0) -> float:
    """Hourly volume above which a dedicated GPU is cheaper than paying per request, if the GPU is kept busy."""
    saving_per_request = api_usd_per_request - own_usd_per_request_marginal
    if saving_per_request <= 0:
        return math.inf
    return gpu_usd_per_hour / saving_per_request`,
        },
        {
          lang: 'python',
          file: 'test_scaling.py',
          code: `import math

import yaml

from scaling import breakeven_requests_per_hour, desired_replicas

DEPLOYMENT = """
apiVersion: apps/v1
kind: Deployment
metadata:
  name: llm-server
spec:
  replicas: 2
  selector:
    matchLabels: {app: llm-server}
  template:
    metadata:
      labels: {app: llm-server}
    spec:
      containers:
        - name: server
          image: registry.example.com/llm-server:1.4.2
          ports: [{containerPort: 8000}]
          resources:
            requests: {cpu: "4", memory: 32Gi}
            limits: {nvidia.com/gpu: 1, memory: 32Gi}
          readinessProbe:
            httpGet: {path: /ready, port: 8000}
            initialDelaySeconds: 120
            periodSeconds: 10
"""


def test_scales_on_work_in_flight():
    assert desired_replicas(in_flight=30, per_replica=8, current=2) == 4
    assert desired_replicas(in_flight=0, per_replica=8, current=2, min_r=1) == 1
    assert desired_replicas(in_flight=500, per_replica=8, current=2, max_r=8) == 8


def test_holds_capacity_during_cooldown_instead_of_flapping():
    assert desired_replicas(in_flight=4, per_replica=8, current=5, scale_down_after_idle=300) == 5


def test_breakeven():
    assert round(breakeven_requests_per_hour(2.0, 0.004)) == 500
    assert breakeven_requests_per_hour(2.0, 0.004, own_usd_per_request_marginal=0.005) == math.inf


def test_manifest_parses_and_requests_a_gpu_with_a_slow_start_probe():
    doc = yaml.safe_load(DEPLOYMENT)
    container = doc["spec"]["template"]["spec"]["containers"][0]
    assert container["resources"]["limits"]["nvidia.com/gpu"] == 1
    assert container["readinessProbe"]["initialDelaySeconds"] >= 60`,
        },
        {
          lang: 'yaml',
          file: 'llm-server.yaml',
          code: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: llm-server
spec:
  replicas: 2
  selector:
    matchLabels: {app: llm-server}
  template:
    metadata:
      labels: {app: llm-server}
    spec:
      containers:
        - name: server
          image: registry.example.com/llm-server:1.4.2
          ports: [{containerPort: 8000}]
          resources:
            requests: {cpu: "4", memory: 32Gi}
            limits: {nvidia.com/gpu: 1, memory: 32Gi}
          readinessProbe:
            httpGet: {path: /ready, port: 8000}
            initialDelaySeconds: 120
            periodSeconds: 10`,
        },
      ],
      callout: {
        tone: 'warn',
        title: 'A liveness probe can cause a restart loop',
        body: 'If a liveness check fails while the model is still loading, Kubernetes kills the pod, which starts loading again, forever. Use a readiness probe with a long initial delay, and give the liveness probe a longer one still, or a startup probe.',
      },
    },
    {
      heading: 'Rollouts, artefacts and the cost arithmetic',
      paragraphs: [
        'Treat a new model version like any release. Store the **model artefact** in a registry or object store with a version and checksum, prefer the safetensors format and load only from sources you control, and pin the version in the deployment (not a moving tag). Roll out gradually: run the new version on **shadow traffic** or a small **canary** slice, compare its quality and latency with the current one using the eval gate from the CI lesson, and keep the previous version warm for a fast rollback. Add the serving metrics to your dashboards from the observability lesson: time to first token, tokens per second, queue depth, GPU memory and utilisation, and error rates.',
        'Finally, the arithmetic that decides whether to own the GPU at all. **Utilisation dominates cost.** A GPU rented for 2 dollars an hour costs the same whether it serves 2,000 requests or none in that hour, so cost per request is the hourly price divided by the requests you actually serve. The exercise computes cost per thousand requests from price, capacity and utilisation: at full utilisation a 2,000-requests-per-hour GPU costs about one dollar per thousand, and at 10% utilisation about ten dollars. The `breakeven_requests_per_hour` function gives the volume above which a dedicated GPU beats paying an API per request, assuming you keep it busy: with an API price of 0.4 cents per request and a 2-dollar GPU, that is about 500 requests an hour. Below it, the API wins, and above it only a steadily busy GPU does. Include the people cost, spare capacity for failures and spikes, and the engineering time, which the simple formula leaves out, before concluding anything.',
      ],
      walkthrough: {
        title: 'Moving a feature from a hosted API to its own GPU',
        steps: [
          '**The baseline.** The feature calls a hosted API at about 0.4 cents per request and handles roughly 300 requests per hour on average, with a morning peak.',
          '**Break-even.** A dedicated GPU costs 2 dollars an hour, so the break-even is about 500 requests an hour. The average is below it, so the API is cheaper today.',
          '**What would change it.** A second feature shares the model and the combined average reaches 900 requests an hour, comfortably above break-even. The team now has a case.',
          '**Size and load test.** A quantised 8-billion-parameter model fits on one 24 GB GPU with room for the cache. Load testing shows one replica serves about 8 concurrent requests inside the latency target.',
          '**Deploy.** They run one always-on replica (no scale-to-zero, because the feature is interactive) with the weights on a persistent volume, a readiness probe with a two-minute delay, and an autoscaler on in-flight requests capped at three replicas.',
          '**Release safely.** Shadow traffic compares the self-hosted model with the API on the golden set. Quality is within the agreed tolerance and p95 latency is better, so they shift traffic gradually and keep the API as a fallback.',
        ],
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The Kubernetes documentation ([kubernetes.io](https://kubernetes.io/docs/)) covers Deployments, probes, resource limits, autoscaling and GPU scheduling, and the documentation for your serving framework (vLLM or another) explains its readiness endpoints and memory settings. Managed and serverless GPU offerings differ in cold-start behaviour, pricing and limits, and change often, so read current provider documentation and run your own load test before relying on any figure in this lesson. The numbers here are illustrative, not quotes from any provider.',
      ],
    },
  ],
  takeaways: [
    'Stay on a hosted API until the numbers say otherwise, then move one rung at a time: managed endpoint, serverless GPU, dedicated GPU, cluster.',
    'Size from weights plus KV cache plus headroom, then load test to learn how many concurrent requests one replica serves at your latency target.',
    'Cold starts take minutes, so keep a warm replica for interactive traffic, cache weights near the node and make readiness probes wait for the model.',
    'Autoscale on work in flight (concurrent requests or queue depth), not CPU, with a cap and a scale-down cooldown to avoid flapping.',
    'A Kubernetes model service needs a Deployment, a Service, a GPU resource limit, GPU node placement, and probes that understand loading.',
    'Utilisation drives cost: a GPU is cheaper than an API only above a break-even volume that it actually keeps busy.',
  ],
  recall: [
    {
      prompt: 'Why is scale-to-zero a poor fit for an interactive feature?',
      answer: 'The first request after idle pays a cold start of minutes while the image and weights load.',
    },
    {
      prompt: 'Why not autoscale a GPU model server on CPU utilisation?',
      answer: 'The GPU can be saturated while the CPU is idle. Concurrent requests or queue depth track the real load.',
    },
    {
      prompt: 'What does a readiness probe protect against for a model server?',
      answer: 'Receiving traffic before the model has finished loading. It should wait for the model to answer.',
    },
    {
      prompt: 'How do you compute break-even against an API?',
      answer: 'Divide the GPU\'s hourly price by the API price per request, giving the hourly volume above which owning is cheaper if the GPU stays busy.',
    },
    {
      prompt: 'What belongs in a safe model rollout?',
      answer: 'A pinned versioned artefact, shadow or canary traffic checked against the eval gate, serving metrics, and a warm previous version for rollback.',
    },
  ],
  exercises: [
    {
      title: 'Cost per thousand requests at a given utilisation',
      prompt:
        'Write `cost_per_1k_requests(gpu_usd_per_hour, capacity_per_hour, utilisation)` for a GPU you pay for by the hour, where capacity is what it could serve flat out and utilisation is the share you use. Reject non-positive capacity and utilisation outside 0 to 1. Test that at 10% utilisation the cost per thousand requests is ten times the cost at full utilisation.',
      hints: [
          'Requests actually served per hour are capacity multiplied by utilisation.',
          'Cost per thousand requests is 1,000 times the hourly price divided by requests actually served.',
          'Use assertions for the input checks so bad values fail loudly.',
        ],
      solution: [
          {
            lang: 'python',
            file: 'ex_cost.py',
            code: `def cost_per_1k_requests(gpu_usd_per_hour: float, capacity_per_hour: float, utilisation: float) -> float:
    """What 1,000 requests really cost on a GPU you pay for by the hour. Capacity is what it could serve flat out;
    utilisation is the share of that you actually use. Idle hours still cost money."""
    assert capacity_per_hour > 0 and 0 < utilisation <= 1
    return 1000 * gpu_usd_per_hour / (capacity_per_hour * utilisation)`,
          },
          {
            lang: 'python',
            file: 'test_ex_cost.py',
            code: `from ex_cost import cost_per_1k_requests


def test_cost_rises_sharply_as_utilisation_falls():
    full = cost_per_1k_requests(2.0, 2000, 1.0)
    tenth = cost_per_1k_requests(2.0, 2000, 0.1)
    assert round(full, 2) == 1.00
    assert round(tenth / full) == 10`,
          },
        ],
      explanation:
        'Idle hours cost the same as busy ones, so the price per request is inversely proportional to utilisation. This single relationship explains why owning a GPU only pays off for steady load.',
    },
  ],
  lab: {
    module: 'ai',
    goal: 'A self-hosted model service with a load-tested per-replica capacity, a Deployment manifest with GPU limits and loading-aware probes, an autoscaling rule on in-flight requests with a cooldown, a break-even calculation against your API option, and a shadow comparison on your golden set.',
    minutes: 150,
    steps: [
      'Serve a small open model behind your FastAPI service or an inference server, and measure the largest concurrency that meets your latency target.',
      'Write the Kubernetes Deployment and Service (or the equivalent for your platform) with a GPU limit, a readiness probe with a realistic delay and a pinned image and model version.',
      'Implement the scaling rule from in-flight requests with a minimum, a maximum and a cooldown, and test it with the scaling functions.',
      'Compute break-even and cost per thousand requests at three utilisation levels, and write down the volume at which you would move off the API.',
      'Run shadow traffic through the self-hosted model, compare quality and latency with the API on your golden set, and write the rollout and rollback plan.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A model server\'s pod is killed again and again while it loads its weights. What is the most likely cause?',
      [
        'A liveness probe that fails during model loading',
        'A readiness probe with a long initial delay',
        'A GPU limit that is set to exactly one device',
        'A service that exposes a single stable address for the pods',
      ],
      0,
      'Kubernetes restarts pods that fail liveness checks. If the check runs while the model is still loading, the pod restarts and loading begins again.',
    ),
    q(
      'Which is better',
      'Which signal should trigger scaling out a GPU model server?',
      [
        'Requests in flight or queue depth',
        'CPU utilisation on the host machine',
        'The time of day on the cluster clock',
        'The number of log lines per second',
      ],
      0,
      'In-flight work reflects the real load on the GPU, while CPU use can stay low even when the GPU is saturated.',
    ),
    q(
      'Predict the output',
      'A GPU costs 2 dollars an hour and an API costs 0.4 cents per request. What hourly volume does the break-even function return?',
      [
        'About 500 requests per hour',
        'About 50 requests per hour',
        'About 5,000 requests per hour',
        'About 8 requests per hour',
      ],
      0,
      '2.0 divided by 0.004 is 500. Above that volume, a busy dedicated GPU is cheaper than paying per request.',
      `breakeven_requests_per_hour(2.0, 0.004)`,
    ),
    q(
      'Spot the bug',
      'The autoscaler removes replicas the moment traffic dips, then adds them again minutes later. What is missing?',
      [
        'A cooldown that holds capacity before scaling down',
        'A larger CPU request on each of the pods',
        'A second Service in front of every replica',
        'A lower minimum number of replicas than the one now set',
      ],
      0,
      'A new replica needs minutes to load, so removing capacity at once causes flapping. Holding it for a cooldown avoids that.',
      `replicas = ceil(in_flight / per_replica)   # applied immediately, up or down`,
    ),
    q(
      undefined,
      'Why is utilisation the main driver of cost for a rented GPU?',
      [
        'Idle hours cost as much as busy ones',
        'Busy hours cost more than idle ones',
        'Cost depends only on the model name',
        'Utilisation changes the hourly price directly',
      ],
      0,
      'The hourly price is fixed, so the cost per request is that price divided by the requests you really serve.',
    ),
    q(
      'Which is better',
      'A team wants to try a new model version in production. What is the safest first step?',
      [
        'Send shadow or canary traffic and compare against the gate',
        'Replace the running version for every user at once, today',
        'Delete the old version to save storage space',
        'Skip testing because the benchmark scores improved',
      ],
      0,
      'Gradual exposure measured against your own golden set catches regressions that benchmarks miss, and the old version stays ready for rollback.',
    ),
  ],
};
