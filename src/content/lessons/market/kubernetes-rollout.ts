import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const kubernetesRollout: LessonSource = {
  id: 'mk-kubernetes-rollout',
  title: 'Running it on Kubernetes: probes, rolling updates that never lose capacity, disruption budgets and autoscaling',
  level: 'Advanced',
  summary:
    'Describe how the marketplace runs in a cluster as manifests you can test: three probes that ask different questions (and a drill proving liveness survives a database outage while readiness does not), a rolling update with zero unavailable pods, graceful termination, resource requests, a disruption budget and an autoscaler that agree with each other.',
  objectives: [
    'Explain Deployment, ReplicaSet, Pod and Service, and how a rolling update replaces pods',
    'Choose startup, liveness and readiness probes correctly, and show why liveness must not depend on the database',
    'Set resource requests and limits, a termination grace period, a preStop hook, a PodDisruptionBudget and an HPA that fit together',
    'Write tests that read the manifest and fail when a safety rule is removed',
  ],
  sections: [
    {
      heading: 'What Kubernetes does for you',
      paragraphs: [
        'Kubernetes is a system that keeps a **declared state** true. You write down what you want (three copies of this image, reachable on this port, restarted if they die) and controllers work continuously to make reality match. You never start a container by hand. The building blocks are small. A **Pod** is one or more containers scheduled together, the smallest unit you run. A **Deployment** declares how many identical pods you want and manages them through **ReplicaSets**, one per version of the pod template. A **Service** gives a set of pods one stable address and load-balances across the ones that are **ready**. A **ConfigMap** holds plain configuration and a **Secret** holds sensitive values, both injected as environment variables or files.',
        'The most useful property is **self-healing**: if a node dies, the Deployment controller notices pods are missing and creates replacements elsewhere; if a container exits, the kubelet restarts it. But self-healing only works on what Kubernetes can **observe**, and the way it observes your program is through the **probes** you define. A manifest without good probes is a deployment that restarts the wrong things, sends traffic to things that are not ready, and reports success for a rollout that broke the site. Most of this lesson is about telling Kubernetes the truth.',
        'The manifest is code, and like code it should be **reviewed and tested**. The marketplace keeps its manifest in `deploy/k8s/market.yaml` and a Go test reads it and enforces the safety rules. Without that, the first person who needs a deploy to go through quickly removes a probe, and nothing says so until the next bad rollout.',
      ],
    },
    {
      heading: 'Three probes, three questions',
      paragraphs: [
        'A **startup probe** asks "has the process finished starting?". It runs first and holds off the other two, so a slow start (running migrations) is not mistaken for a failure. Ours allows 30 tries at 2 seconds, up to a minute. A **liveness probe** asks "is this process stuck so badly that only a restart will help?", and if it fails repeatedly Kubernetes **kills and restarts the container**. A **readiness probe** asks "can this pod take traffic right now?", and if it fails the pod is **removed from the Service** (no traffic) but **not restarted**. Confusing the last two is the most common and most damaging probe mistake.',
        'The rule: **liveness must never depend on anything outside the process.** Suppose liveness checked the database. When the database has a five-minute outage every pod fails liveness, and Kubernetes **restarts all of them at once**: the restart storm is slow, the pods come back to a database that is still down, and when it recovers they all hit it together. Nothing a restart does can fix a database. Liveness should only detect a hung process (a deadlock): `/healthz` returns 200 if the program can answer. **Readiness** is where dependencies belong: `/readyz` pings the database with a one second timeout, and when it fails the pod stops receiving requests until the database is back, without anyone restarting anything.',
        'We tested exactly this on the running container. With everything up, both probes answered 200. We then **froze PostgreSQL** (`docker pause`). The result: **`/healthz` stayed 200** and **`/readyz` returned 503 after about one second**. In a cluster that means the pod would be taken out of rotation within a few seconds and kept alive, ready to resume. The unit test `TestLivenessIgnoresTheDatabaseButReadinessDoesNot` pins the behaviour with a fake dependency, and the manifest test requires that the two probes use **different paths**, so someone cannot "simplify" them into one.',
      ],
      code: [
        {
          lang: 'yaml',
          file: 'deploy/k8s/market.yaml',
          code: `startupProbe:
  httpGet: {path: /healthz, port: http}
  periodSeconds: 2
  failureThreshold: 30     # up to a minute to start (migrations) before the pod is considered failed
readinessProbe:
  httpGet: {path: /readyz, port: http}   # "can I take traffic now?" : checks the database
  periodSeconds: 5
  failureThreshold: 2
livenessProbe:
  httpGet: {path: /healthz, port: http}  # "is the process alive?" : must NOT depend on the database
  periodSeconds: 10
  failureThreshold: 3`,
        },
      ],
      walkthrough: {
        title: 'A rolling update to a new version',
        steps: [
          'You apply a new image tag. The Deployment creates a second ReplicaSet for the new pod template. With `maxSurge: 1` it starts **one** new pod, so for a moment there are four pods; with `maxUnavailable: 0` it may not remove any old pod yet.',
          'The new pod runs its startup probe while migrations run, then its readiness probe. Until `/readyz` returns 200 the Service sends it **no traffic**, so users never reach a pod that is still starting.',
          'Once the new pod is ready, the controller **terminates one old pod**. Its `preStop` hook sleeps for five seconds so the Service has time to stop routing to it, then Kubernetes sends SIGTERM and the program drains in-flight requests (up to 10 seconds) and exits with code 0.',
          'This repeats one pod at a time until all three are the new version. Capacity never dropped below three ready pods, and no request landed on a pod that was starting or stopping.',
          'If the new version never becomes ready (a broken build), the rollout **stalls with the old pods still serving**. `kubectl rollout status` times out and the pipeline runs `kubectl rollout undo`, restoring the previous ReplicaSet.',
        ],
      },
    },
    {
      heading: 'Capacity, shutdown and disruption',
      paragraphs: [
        '**Resources.** `requests` tell the scheduler what a pod needs (250 millicores of CPU, 128 MiB) so it can place pods sensibly and the autoscaler has a baseline. `limits` cap usage. We set a **memory limit** (256 MiB), because memory cannot be shared out later: a leaking pod without a limit grows until the node kills other pods. We set **no CPU limit** deliberately: a CPU limit makes Kubernetes throttle the container even when the node is idle, adding latency in bursts for no benefit, so you rely on requests for fair sharing. The test asserts both choices.',
        '**Termination.** When a pod is stopped, two things happen at about the same time: Kubernetes starts removing it from Service endpoints, and it sends SIGTERM. Removing endpoints takes a few seconds to reach every load balancer, so for a short time requests still arrive at a pod that is shutting down. The fix is a `preStop` hook (a five second sleep) that delays the SIGTERM until traffic has moved away. The `terminationGracePeriodSeconds` must cover the sleep **plus** the program\'s drain time **plus** margin: 5 + 10 + a margin gives our 40 seconds; set it shorter and Kubernetes sends SIGKILL in the middle of draining. The test computes this sum.',
        '**Disruption.** Nodes get drained for upgrades. A **PodDisruptionBudget** says how many pods may be evicted voluntarily: `minAvailable: 2` with three replicas lets one go at a time. The numbers must fit together. If `minAvailable` equals the replica count, **no pod may ever be evicted** and a node upgrade hangs forever; if the HPA can shrink to fewer replicas than the budget needs, the same happens. A **HorizontalPodAutoscaler** adds pods when average CPU utilisation exceeds 70% of the request, between a minimum of 3 and a maximum of 12; its minimum must be at least `minAvailable + 1` and equal to the Deployment\'s `replicas`, or the two controllers fight on every apply. Two tests check these relationships.',
        '**Prove the tests mean something.** We then broke the manifest on purpose in four ways and ran the tests: `maxUnavailable: 1` failed with `a deploy must not drop below the desired number of ready pods`; making both probes use `/healthz` failed with `liveness must not depend on the database, readiness must`; `readOnlyRootFilesystem: false` failed the security test; and one replica with a budget of two failed with `minAvailable = 2 with 1 replicas`. A check you have never seen fail is a check you cannot trust.',
      ],
      callout: {
        tone: 'deep',
        title: 'Why not just scale up for safety?',
        body: 'More replicas improve availability but also multiply database connections, cache load and cost, and they do not fix a bad deploy: three copies of a broken version are three failures. Probes, a safe rollout strategy and fast rollback are what protect you from bad releases; replicas protect you from lost nodes.',
      },
    },
  ],
  takeaways: [
    'A Deployment keeps a declared number of pods running; the Service sends traffic only to ready pods; probes are how Kubernetes learns the truth about your process.',
    'Startup probes protect slow starts, liveness detects a stuck process (never check dependencies there), readiness decides who gets traffic and is where the database check belongs.',
    'In our drill a frozen database left /healthz at 200 and turned /readyz to 503 in about one second: the pod left rotation without being restarted.',
    'Use maxUnavailable 0 and maxSurge 1 so a rollout adds a ready pod before removing an old one; a preStop sleep plus the drain time must fit inside terminationGracePeriodSeconds.',
    'Set requests and a memory limit but no CPU limit, make the PDB, HPA minimum and replicas agree, and test the manifest by reading it and breaking it on purpose.',
  ],
  recall: [
    {
      prompt: 'What happens to a pod that fails its readiness probe, and to one that fails its liveness probe?',
      answer: 'A failed readiness probe removes the pod from the Service without restarting it. A repeatedly failed liveness probe makes Kubernetes kill and restart the container.',
    },
    {
      prompt: 'Why must the liveness probe not check the database?',
      answer: 'A database outage would fail every pod\'s liveness and restart them all, which cannot fix the database and causes a restart storm; readiness should carry the dependency check instead.',
    },
    {
      prompt: 'Why does the pod need a preStop sleep before SIGTERM?',
      answer: 'Endpoint removal takes a few seconds to reach all load balancers, so the pod keeps receiving requests briefly; the sleep delays shutdown until traffic has moved away.',
    },
    {
      prompt: 'What breaks if the HPA minimum is lower than the PDB needs?',
      answer: 'The cluster could shrink to a size where no pod may be evicted, so node drains and upgrades hang forever.',
    },
  ],
  exercises: [
    {
      title: 'Add a network policy and test that it denies by default',
      prompt:
        'Add a `NetworkPolicy` to `market.yaml` that **selects all pods in the namespace**, allows ingress **only** to the market pods on port 8080 from pods labelled `app: gateway`, and allows egress only to DNS (port 53) and to the database and cache ports. Write a test that parses it and asserts: a default-deny policy exists (empty podSelector with policyTypes Ingress and Egress), the allow rule names the gateway label, and no ingress rule allows every source (an empty `from`).',
      hints: [
        'A policy with `podSelector: {}` and `policyTypes: [Ingress, Egress]` and no rules denies everything; further policies add allowances.',
        'Ingress rules have `from: [{podSelector: {matchLabels: {app: gateway}}}]` and `ports: [{port: 8080}]`.',
        'An ingress rule with no `from` key matches every source, so the test should reject an entry where `from` is missing or empty.',
      ],
      solution: [
        {
          lang: 'yaml',
          file: 'deploy/k8s/market.yaml',
          code: `apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
spec:
  podSelector: {}
  policyTypes: [Ingress, Egress]
---
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: market-from-gateway
spec:
  podSelector:
    matchLabels: {app: market}
  policyTypes: [Ingress, Egress]
  ingress:
    - from:
        - podSelector:
            matchLabels: {app: gateway}
      ports: [{port: 8080}]
  egress:
    - ports: [{port: 53, protocol: UDP}]
    - ports: [{port: 5432}, {port: 6379}]`,
        },
      ],
      explanation:
        'Without a network policy every pod can talk to every other pod. Default-deny plus explicit allowances means a compromised pod can reach only what it needs, which limits how far an attacker can move.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A Kubernetes manifest for your marketplace with three probes (liveness independent of the database), a zero-unavailable rolling update, a preStop hook, requests and a memory limit, a PodDisruptionBudget and an HPA, plus a /readyz endpoint and tests that read the manifest and fail when each rule is broken.',
    minutes: 120,
    steps: [
      'Add `/readyz` (pings the database with a one second timeout) beside `/healthz`, and test that liveness stays 200 while readiness fails when the database is unavailable.',
      'Write the ConfigMap, Deployment (3 replicas, maxUnavailable 0, maxSurge 1, probes, resources, security context, preStop and grace period), Service, PDB and HPA.',
      'Write the manifest tests: rollout safety, different probe paths, requests and memory limit with no CPU limit, locked-down container, no secrets in the ConfigMap, grace period larger than preStop plus drain, and PDB against replicas.',
      'Break the manifest four ways and confirm each failure message; then run the container, freeze the database with `docker pause`, and record the healthz and readyz status codes.',
    ],
  },
  quiz: [
    q(
      undefined,
      'The database is down for five minutes. Which design causes the least damage?',
      [
        'Readiness checks the database, and liveness checks only the process',
        'Liveness checks the database, and readiness checks only the process',
        'Both probes check the database so that nothing is ever missed',
        'Neither probe exists so Kubernetes cannot react to the outage',
      ],
      0,
      'Failing readiness stops traffic without restarting pods. Failing liveness would restart every pod, which cannot fix a database.',
    ),
    q(
      undefined,
      'A Deployment has 3 replicas, maxUnavailable 0 and maxSurge 1. What does a rolling update do first?',
      [
        'Starts one new pod and waits for it to be ready',
        'Stops one old pod to make room for a new one',
        'Stops all three old pods and starts three new ones',
        'Starts three new pods and stops all of the old ones',
      ],
      0,
      'With no unavailable pods allowed, it must surge by one and wait for readiness before removing any old pod.',
    ),
    q(
      undefined,
      'Why set a memory limit but no CPU limit?',
      [
        'Memory cannot be shared later, while a CPU limit throttles bursts needlessly',
        'CPU limits are not supported by Kubernetes on any current version',
        'Memory limits make containers start faster than they would otherwise',
        'CPU is billed per pod so a limit would make the bill much higher',
      ],
      0,
      'A leaking pod without a memory limit can exhaust the node. A CPU limit throttles the container even when CPU is free, adding latency.',
    ),
    q(
      'Spot the bug',
      'What will happen during a node upgrade with this configuration?',
      [
        'The drain hangs because no pod can ever be evicted',
        'The drain evicts every pod at once and the site goes down',
        'The drain succeeds but is slower than with other settings',
        'The drain fails because the HPA is not allowed to scale',
      ],
      0,
      'minAvailable equals the number of replicas, so the budget forbids evicting any pod and the drain waits forever.',
      `apiVersion: policy/v1
kind: PodDisruptionBudget
spec:
  minAvailable: 3   # the Deployment has replicas: 3
  selector: {matchLabels: {app: market}}`,
    ),
    q(
      undefined,
      'The preStop hook sleeps 5 seconds and the program drains for up to 10. What is the minimum sensible terminationGracePeriodSeconds?',
      [
        'More than 15 seconds, with margin to spare',
        'Exactly 5 seconds so that the sleep is covered',
        'Exactly 10 seconds so that the drain is covered',
        'Zero, because Kubernetes handles the shutdown for you',
      ],
      0,
      'The hook and the drain run one after the other, so the period must exceed their sum or Kubernetes sends SIGKILL during the drain.',
    ),
    q(
      undefined,
      'You deploy a build that crashes on start. What does a correctly configured rollout do?',
      [
        'Stalls with the old pods still serving, and can be rolled back',
        'Replaces every old pod and takes the whole site offline at once',
        'Keeps retrying the new version until it starts to work properly',
        'Deletes the old ReplicaSet to free the resources it was using',
      ],
      0,
      'New pods never become ready, so the controller never removes old ones. rollout status times out and rollout undo restores the previous version.',
    ),
  ],
};
