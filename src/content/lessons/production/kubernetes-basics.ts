import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const kubernetesBasics: LessonSource = {
  id: 'kubernetes-basics',
  title: 'Kubernetes essentials',
  level: 'Intermediate',
  summary:
    'Kubernetes as a control loop that keeps reality matching what you declared. Pods, Deployments and Services, how a rolling update stays within its surge and unavailability limits, configuration and secrets, probes and resources, and the kubectl commands that explain most failures.',
  objectives: [
    'Describe how Pods, Deployments, ReplicaSets and Services relate, and what a control loop is',
    'Write a Deployment with probes, resources, security settings and a Service that selects it',
    'Diagnose CrashLoopBackOff, ImagePullBackOff, Pending and OOMKilled with `kubectl describe` and logs',
  ],
  sections: [
    {
      heading: 'Declare the state you want',
      paragraphs: [
        'The last lesson produced a container image and a rule for replacing instances safely. Someone has to run those containers, restart the ones that crash, spread them over machines, route traffic to them and replace them during a deploy, and at any scale beyond a handful of containers that cannot be done by hand. **Kubernetes** does it. You do not tell it what to do step by step. You **declare the state you want**, in YAML ("run three copies of this image, each with these limits"), and Kubernetes works continuously to make reality match.',
        'The idea underneath is the **control loop**. A controller repeatedly compares the **desired** state (what you declared) with the **actual** state (what is running), and acts to close the gap: if a pod dies, there are now two where three are wanted, so it starts another. If a machine disappears, its pods are recreated elsewhere. You never restart anything by hand; you change the declaration, and the loop does the rest. This is why Kubernetes configuration is kept in Git and applied, not typed as commands.',
        'Four objects cover most of what a backend developer touches. A **Pod** is the smallest unit that runs: one or more containers sharing a network address and storage. Pods are disposable, with new names and addresses each time, and you almost never create one directly. A **Deployment** declares "keep N identical pods running from this template" and manages updates; it creates a **ReplicaSet** for each version of the template, and the ReplicaSet keeps the right number of pods alive. A **Service** gives a set of pods one stable name and address and spreads requests across the ready ones, because the pods behind it come and go. A **ConfigMap** and a **Secret** hold configuration and credentials, supplied to pods as environment variables or files.',
      ],
    },
    {
      heading: 'A complete Deployment and Service',
      paragraphs: [
        'Read the manifest below as a list of promises. The Deployment says three replicas of one image. Its `selector` says which pods it owns, and the pod template\'s **labels** must match it, because labels are how everything in Kubernetes finds everything else. The Service has no list of pods either: its `selector` picks pods by label, and it only sends traffic to the ones that are **ready**.',
        '**Probes** tell Kubernetes about the application\'s health, as the last lesson described. The `readinessProbe` decides whether a pod receives traffic; failing it removes the pod from the Service without restarting it. The `livenessProbe` decides whether the container is stuck and must be restarted. Point them at the Spring Boot Actuator readiness and liveness endpoints.',
        '**Resources** are requests and limits. A **request** is what the scheduler reserves when choosing a machine: asking for too little overloads machines, too much wastes money. A **limit** is the ceiling the container is held to: exceed the **memory** limit and the container is killed (`OOMKilled`), exceed the CPU limit and it is throttled. As the container lesson said, size the JVM heap as a percentage of the memory limit.',
        'Two more fields protect you. The `strategy` controls the rolling update: `maxUnavailable: 0` means no old pod is removed until a new one is ready, and `maxSurge: 1` allows one extra pod during the change, so capacity never dips. `terminationGracePeriodSeconds` gives the application time to drain before it is killed. And a `securityContext` with `runAsNonRoot: true` and `allowPrivilegeEscalation: false` makes the cluster refuse a container that would run as root.',
      ],
      code: [
        {
          lang: 'yaml',
          file: 'deployment.yaml',
          code: `apiVersion: apps/v1
kind: Deployment
metadata:
  name: shop-api
  labels: { app: shop-api }
spec:
  replicas: 3
  selector:
    matchLabels: { app: shop-api }              # which pods this Deployment owns ...
  strategy:
    type: RollingUpdate
    rollingUpdate: { maxUnavailable: 0, maxSurge: 1 }
  template:
    metadata:
      labels: { app: shop-api }                 # ... so the template's labels must match
    spec:
      terminationGracePeriodSeconds: 30
      containers:
        - name: shop-api
          image: registry.example.com/shop-api:3f9c2ab        # the git SHA: immutable, never "latest"
          ports: [{ containerPort: 8080 }]
          envFrom:
            - configMapRef: { name: shop-config }              # ordinary settings
          env:
            - name: DB_PASSWORD
              valueFrom:
                secretKeyRef: { name: db-credentials, key: password }   # secrets by reference
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: 8080 }
            periodSeconds: 5
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: 8080 }
            initialDelaySeconds: 30
            failureThreshold: 3
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits:   { memory: 768Mi }
          securityContext: { runAsNonRoot: true, allowPrivilegeEscalation: false }
---
apiVersion: v1
kind: Service
metadata:
  name: shop-api
spec:
  selector: { app: shop-api }                   # picks the READY pods carrying this label
  ports:
    - port: 80                                  # what callers use: http://shop-api
      targetPort: 8080                          # where the container listens`,
        },
      ],
    },
    {
      heading: 'A rolling update, tick by tick',
      paragraphs: [
        'When you change the image tag, the Deployment creates a new ReplicaSet and shifts pods from the old one to the new one within two limits. **`maxSurge`** is how many pods above the desired count may exist during the update, and **`maxUnavailable`** is how many pods below the desired count may be missing. Together they set the pace and the risk: a large surge is fast and costs extra capacity for a while; `maxUnavailable: 0` is the safest, never reducing capacity, at the price of needing room for the surge.',
      ],
      walkthrough: {
        title: '3 replicas, maxSurge 1, maxUnavailable 0',
        steps: [
          'Start: 3 old pods, all ready. The rule is "at least 3 ready at all times" (3 minus 0 unavailable) and "at most 4 pods in total" (3 plus 1 surge).',
          '**Step 1.** No old pod may be removed yet, since that would leave 2 ready. Kubernetes starts **1 new pod** (total 4, the maximum). Ready pods: 3.',
          '**Step 2.** The new pod passes its readiness probe: ready pods are now 4. One old pod can go without breaking "at least 3": remove it. Total 3 again, with 3 ready (2 old, 1 new).',
          '**Step 3.** There is room for one more surge pod, so start a second new pod (total 4). Ready: 3.',
          '**Step 4.** It becomes ready (4 ready), so another old pod is removed. Now 1 old, 2 new.',
          'The pattern repeats until there are 0 old pods and 3 new ready pods. Capacity never fell below 3 and the pod count never exceeded 4. If a new pod **never** becomes ready (a broken release), the update stalls here with the old pods still serving: the failed rollout costs nothing, and `kubectl rollout undo` restores the previous ReplicaSet.',
        ],
      },
    },
    {
      heading: 'Debugging with kubectl',
      paragraphs: [
        'When something is wrong, work from the outside in: is the Deployment at its desired replica count, are the pods `Running` and `Ready`, and what do the events and logs say. `kubectl get pods` shows the state at a glance. `kubectl describe pod <name>` shows the **events** at the bottom, which usually name the problem outright. `kubectl logs <pod>` shows the application\'s output, and `kubectl logs <pod> --previous` shows the output of the **crashed** container before the last restart, which is where the exception that killed it is. `kubectl rollout status` and `kubectl rollout undo` manage a deploy.',
        'Four statuses account for most failures. **`ImagePullBackOff`**: the image cannot be pulled: a typo in the name or tag, a tag that was never pushed, or missing registry credentials. The events say which. **`CrashLoopBackOff`**: the container starts, exits, and Kubernetes keeps restarting it with growing delays. The cause is in `logs --previous`: a startup failure, bad configuration, an unreachable database. **`Pending`**: the pod cannot be scheduled; `describe` shows why, usually that no machine has the CPU or memory you **requested**, or a volume cannot be attached. **`OOMKilled`**: shown as the last state in `describe`, meaning the container exceeded its memory limit, so look at the heap setting and the limit.',
        'A pod that is `Running` but not `Ready` is a different problem: the container is alive and the **readiness probe** is failing, so it receives no traffic. Check the probe\'s path and port first (a very common mistake is a probe that points at a path the application does not serve), then the application\'s own health output. A Service with no endpoints, shown by `kubectl get endpoints`, means no ready pod carries the label in its selector, so check that the labels match exactly.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `kubectl get deployment shop-api                 # READY 3/3? UP-TO-DATE? AVAILABLE?
kubectl get pods -l app=shop-api                # STATUS and RESTARTS of each pod
kubectl describe pod shop-api-6d9c7-xk2lp       # the Events section names the problem
kubectl logs shop-api-6d9c7-xk2lp --previous    # why the PREVIOUS container died
kubectl get endpoints shop-api                  # empty = no ready pod matches the Service selector
kubectl rollout status deployment/shop-api      # watch a rollout; stalls if new pods never get ready
kubectl rollout undo deployment/shop-api        # go back to the previous ReplicaSet`,
        },
      ],
    },
  ],
  takeaways: [
    'Kubernetes is a control loop: you declare desired state and controllers close the gap to actual state.',
    'A Deployment keeps N pods from a template (via ReplicaSets); a Service gives them one stable address.',
    'Labels connect everything: the selector must match the template labels, and the Service selects by label.',
    'Readiness gates traffic, liveness restarts; set requests, limits, a non-root security context and a grace period.',
    '`maxSurge` and `maxUnavailable` bound a rolling update; a release whose pods never become ready stalls harmlessly.',
    'Diagnose with `describe` (events), `logs --previous` (the crash) and `get endpoints` (selector mismatches).',
  ],
  exercises: [
    {
      title: 'Read the symptom',
      prompt:
        'For each symptom, say what it means and which command or field you check first.\n\n(a) `ImagePullBackOff`. (b) `CrashLoopBackOff` with 14 restarts. (c) A pod stuck in `Pending`. (d) Last state `OOMKilled`. (e) The pod is `Running` but `0/1` ready. (f) `kubectl get endpoints shop-api` shows `<none>` although three pods are Ready. (g) During an update with 4 replicas, maxSurge 1 and maxUnavailable 1, what is the fewest ready pods and the most total pods the update may reach?',
      hints: [
        'Which of these are about the image, the container process, the scheduler, memory, a probe, or labels?',
        'For (f), what connects a Service to pods?',
        'For (g), apply desired minus unavailable, and desired plus surge.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `(a) The image cannot be pulled: wrong name or tag, tag never pushed, or missing registry credentials.
    kubectl describe pod: the Events say which.
(b) The container starts and exits repeatedly: a startup failure, bad config, unreachable database.
    kubectl logs <pod> --previous shows the exception that killed the last run.
(c) The scheduler cannot place it: no machine has the requested CPU or memory, or a volume cannot attach.
    kubectl describe pod: Events from the scheduler.
(d) The container exceeded its memory limit and was killed. Check the limit and the JVM heap
    (MaxRAMPercentage) and the real usage.
(e) The readiness probe is failing, so no traffic is sent. Check the probe path and port against what the
    application serves, then its health output.
(f) No Ready pod carries the labels in the Service's selector: the labels do not match exactly.
(g) At least 3 ready pods (4 - 1) and at most 5 pods in total (4 + 1).`,
        },
      ],
      explanation:
        'Each status points at one layer: the registry, the container, the scheduler, the memory limit, the probe, or the labels. Find the layer and the cause is usually in the events or the previous logs.',
    },
  ],
  lab: {
    module: 'production',
    goal: 'You write a production Deployment and Service as YAML that pass a manifest linter, and a rolling-update simulator that proves capacity never drops below the limit while the surge never exceeds it.',
    minutes: 55,
    steps: [
      'Run `./lab kubernetes-basics`. The two manifests, `deployment.yaml` and `service.yaml` in `production/src/main/resources/labs/kubernetes_basics/`, contain only comments describing the rules. The tests parse them with a YAML library and check each rule, including that the Service and the Deployment agree.',
      'Write the Deployment: three or more replicas, a pinned image tag, matching selector and template labels, `RollingUpdate` with `maxUnavailable: 0` and `maxSurge: 1`, readiness and liveness probes on the Actuator endpoints, CPU and memory requests with a memory limit, the password from a `secretKeyRef`, settings from a ConfigMap, a grace period of at least 30 seconds, and a non-root security context.',
      'Write the Service: it must select the same label the pods carry and map port 80 to the container\'s 8080.',
      'Then `RollingUpdateSimulator.simulate(replicas, maxSurge, maxUnavailable)`: each tick, new pods from the last tick become ready, old pods are removed only while ready pods stay at or above `replicas - maxUnavailable`, and new pods are started up to `replicas + maxSurge` in total.',
      'The simulator tests check the invariants on several settings, including `maxUnavailable = 0`, and that a configuration that can never make progress is rejected.',
    ],
  },
  quiz: [
    q(
      'Spot the bug',
      'The Service shows no endpoints although the pods are Running and Ready. What is wrong?',
      [
        'The label values do not match',
        'The port is too high a number',
        'The image tag is not pinned',
        'Replicas must be an odd number',
      ],
      0,
      'A Service sends traffic only to ready pods whose labels match its selector. The selector says `shop-api` and the pods say `shop`, so nothing matches.',
      `kind: Service
spec:
  selector: { app: shop-api }
---
kind: Deployment
spec:
  template:
    metadata:
      labels: { app: shop }`,
    ),
    q(
      'Predict the output',
      'A Deployment has 3 replicas, maxSurge 1 and maxUnavailable 0. What is the largest number of pods that exists during an update?',
      ['3', '4', '5', '6'],
      1,
      'The total may be at most replicas plus maxSurge: 3 + 1 = 4. With maxUnavailable 0, ready capacity also never falls below 3.',
    ),
    q(
      'Which is better',
      'A new release crashes on startup. Which statement about a rolling update is true?',
      [
        'All old pods are removed first',
        'The update stalls, old pods keep serving',
        'Kubernetes reverts the image by itself',
        'Traffic is sent to the crashing pods',
      ],
      1,
      'New pods never become ready, so the update does not remove the old ones (within `maxUnavailable`). Users keep being served by the old version, and `kubectl rollout undo` restores it.',
    ),
    q(
      undefined,
      'A pod is in `CrashLoopBackOff`. Which command shows why it died?',
      [
        '`kubectl get endpoints`',
        '`kubectl logs <pod> --previous`',
        '`kubectl rollout status`',
        '`kubectl scale --replicas=0`',
      ],
      1,
      'The current container may have just started; `--previous` shows the output of the container that crashed before the last restart, where the exception or error message is.',
    ),
    q(
      undefined,
      'What is the difference between the readiness and liveness probes?',
      [
        'Readiness restarts, liveness gates traffic',
        'Both only affect how pods are scheduled',
        'Readiness gates traffic, liveness restarts',
        'There is no practical difference',
      ],
      2,
      'A failing readiness probe removes the pod from the Service without restarting it (the application may recover). A failing liveness probe tells Kubernetes the container is stuck and should be restarted.',
    ),
  ],
  recall: [
    {
      prompt: 'Explain the control loop and how Deployments, ReplicaSets, Pods and Services relate.',
      answer:
        'You declare desired state; controllers repeatedly compare it with actual state and act to close the gap (restart a dead pod, recreate pods after a machine loss). A Deployment declares N pods from a template and creates a ReplicaSet per template version; the ReplicaSet keeps that many pods alive. Pods are disposable. A Service selects ready pods by label and gives them one stable address and load balancing.',
    },
    {
      prompt: 'Describe a rolling update with maxSurge and maxUnavailable, and what happens when the new version is broken.',
      answer:
        'Total pods may be at most replicas + maxSurge and ready pods at least replicas - maxUnavailable. New pods start, and as each becomes ready old ones are removed within those limits, until only new ones remain. If new pods never become ready the update stalls with the old pods still serving, and `kubectl rollout undo` restores the previous ReplicaSet.',
    },
    {
      prompt: 'Name four pod problems and the first thing to check for each.',
      answer:
        'ImagePullBackOff: the image name, tag and registry credentials in `describe` events. CrashLoopBackOff: `logs --previous` for the startup error. Pending: `describe` for scheduling events such as insufficient CPU or memory requested. OOMKilled: the memory limit and JVM heap setting. Running but not Ready: the readiness probe path and port; Service with no endpoints: label mismatch with the selector.',
    },
  ],
};
