import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const cicdPipeline: LessonSource = {
  id: 'mk-cicd-pipeline',
  title: 'A CI/CD pipeline you can trust: checks, immutable images, keyless deploys and automatic rollback',
  level: 'Advanced',
  summary:
    'Turn a merge into a safe release: run the same checks as the laptop against real services, scan for vulnerabilities on every push and every night, build one image per commit, deploy with short-lived credentials instead of stored keys, wait for the rollout to prove itself and roll back when it does not, and test the workflow file itself.',
  objectives: [
    'Describe continuous integration, delivery and deployment, and what each stage of the marketplace pipeline protects',
    'Write a workflow with least-privilege permissions, service containers, caching and concurrency control',
    'Tag images by commit, deploy through OIDC with no stored cloud keys, and gate production behind an environment',
    'Verify a rollout, undo it on failure, and enforce the pipeline rules with a test that reads the workflow',
  ],
  sections: [
    {
      heading: 'What the pipeline is for',
      paragraphs: [
        '**Continuous integration** means every change is built and tested by a machine, on a clean checkout, minutes after it is pushed, so a break is found by the person who just made it. **Continuous delivery** means every change that passes is also packaged into a release candidate that could go to production. **Continuous deployment** goes one step further and ships it automatically. The marketplace pipeline is continuous delivery with an automated deploy to production, guarded by a protected environment that can require a human approval.',
        'A pipeline is a set of **jobs**, each a list of **steps**, connected by `needs:` into a graph. Ours has three. **check** runs formatting, vet, the whole test suite with the race detector, a vulnerability scan and the protobuf compatibility check. **image** builds the container once the checks pass. **deploy** rolls that exact image out, and only on the main branch. Ordering matters because each stage is more expensive and more dangerous than the last: failing fast on cheap checks means you never build or ship something already known to be broken.',
        'The deepest rule of delivery is **build once, deploy the same thing everywhere**. The image tested in CI must be the image that runs in production, identified by an immutable name. If staging and production each rebuild from source, you are shipping something nobody tested. So the image is tagged with the **commit hash** (`ghcr.io/org/market:<sha>`), never only `latest`, because `latest` is a moving target: a deploy that says "run latest" cannot say what it ran, and a rollback to "the previous latest" is impossible.',
      ],
    },
    {
      heading: 'The check job: the laptop, but clean',
      paragraphs: [
        'The check job runs the same `make check` developers run locally, which is the point of putting the checks behind one command. It differs in one way that matters: it starts from nothing. Postgres and Redis run as **service containers** next to the job, with a health check so tests start only when the database accepts connections, and the tests find them through the `MARKET_TEST_DB` and `MARKET_TEST_REDIS` variables. Tests that need Kafka or the cloud emulators skip themselves when their variables are unset, so the same suite runs everywhere without false failures.',
        'Speed keeps a pipeline used. `actions/setup-go` with `cache: true` restores the module and build caches keyed by `go.sum`, and `go-version-file: go.mod` makes the pipeline use the exact Go version the project declares, so the two cannot drift. `concurrency` with `cancel-in-progress: true` cancels an older run when a newer push arrives on the same branch, since the older result no longer matters. A slow pipeline gets bypassed, so watch its duration like any other metric.',
        'Two checks guard what unit tests cannot. **govulncheck** reports known vulnerabilities in code the program actually calls (on Go 1.27.1 it found 13 in the standard library; after pinning a patched toolchain it found none). It runs on every push and also on a **nightly schedule** (`cron: "17 3 * * *"`), because new vulnerabilities are published against code that has not changed. The **buf** action lints the protobuf files and runs `buf breaking` against `main`, so a change that would break callers of the gRPC service fails before merge.',
      ],
      code: [
        {
          lang: 'yaml',
          file: '.github/workflows/ci.yml',
          code: `on:
  push:
    branches: [main]
  pull_request:
  schedule:
    - cron: "17 3 * * *"   # nightly: new vulnerabilities are published against old code

permissions:
  contents: read          # the least a workflow needs; each job asks for more only if it must

concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true   # a newer push makes the older run pointless`,
        },
      ],
    },
    {
      heading: 'Deploying without a stored key',
      paragraphs: [
        'The classic way to let a pipeline deploy to AWS is to create an access key and store it as a repository secret. That key is long-lived, powerful, copied into logs by mistake and readable by anyone who can edit the workflow, and when it leaks the attacker has your cloud until someone notices. The modern alternative is **OpenID Connect (OIDC)**. GitHub issues each job a short-lived signed token that states which repository, branch and environment it runs in. AWS is configured to trust GitHub as an identity provider and to let a specific **role** be assumed by tokens whose `sub` claim matches exactly `repo:ORG/market:environment:production`. The job exchanges its token for credentials that expire in about an hour. There is **no secret to steal**, and a fork or a different branch simply cannot assume the role.',
        'The deploy job asks for `id-token: write` (the right to request that token) and nothing more, runs in `environment: production`, which an administrator can protect with required reviewers, and uses `aws-actions/configure-aws-credentials` with `role-to-assume`. The role itself is least-privilege: it may describe the cluster and push images, not manage IAM or delete buckets. If the role is compromised the damage is bounded by what it can do, which is the reason to keep its permissions small.',
        'The rollout is verified, not assumed. `kubectl set image` changes the Deployment to the commit-tagged image, and `kubectl rollout status --timeout=180s` **blocks until the new pods are ready or the timeout passes**, failing the job on a stalled rollout. Because the manifest uses `maxUnavailable: 0`, a new version that never becomes ready leaves the old pods serving, so a bad release costs a failed pipeline, not an outage. A final step with `if: failure()` runs `kubectl rollout undo`, restoring the previous ReplicaSet. Rolling back should be a boring, automated, rehearsed action, never a heroic one.',
      ],
      walkthrough: {
        title: 'A merge to main, end to end',
        steps: [
          'A pull request merges. The push to `main` starts the workflow. A concurrent run on the same ref, if any, is cancelled.',
          'The `check` job starts Postgres and Redis service containers, restores the Go cache, runs `make check` (format, vet, tests with `-race`), then govulncheck and the buf compatibility check. Any failure stops the pipeline here.',
          'The `image` job builds the Docker image and pushes it as `ghcr.io/ORG/market:<commit sha>`. The tag is the commit, so this image is identified with exactly this code.',
          'The `deploy` job waits for the `production` environment (a reviewer may have to approve), assumes the deploy role through OIDC, and runs `kubectl set image` with the commit-tagged image, then `kubectl rollout status`.',
          'New pods start one at a time, pass their readiness probe and take traffic as old ones drain. If a pod never becomes ready the status command times out, the job fails, and the `failure()` step runs `kubectl rollout undo`.',
        ],
      },
    },
    {
      heading: 'Test the pipeline itself',
      paragraphs: [
        'A workflow is code that guards everything else, and like any code it decays: someone adds `:latest` to unblock a release, widens a permission, pastes an access key. The repository therefore has a test that reads `.github/workflows/ci.yml` and fails when a rule is broken. It requires read-only default permissions, a commit-tagged image and no `:latest`, no `AWS_ACCESS_KEY_ID` or `secrets.AWS` anywhere, `role-to-assume` with `id-token: write`, a `needs: check` before the image is built, a deploy job that depends on the image, runs only on main, uses a protected environment, checks the rollout and can undo it, a nightly schedule, and a version on every `uses:` action.',
        'We proved it works by breaking the file: replacing the commit tag with `latest` produced `never deploy ":latest": a deploy must name exactly the commit it runs` and `images must be tagged with the commit`. Two honest limits apply. The workflow has not been run on a real GitHub repository in this course, so what we verified is the **policy**, and the Go checks it calls were run locally. And pinning actions by a version tag is the minimum; for supply-chain safety pin third-party actions to a full commit SHA and let a bot propose updates, because a tag can be moved by whoever controls the action.',
        'Finally, measure the pipeline as a system. The numbers that matter are **lead time** (merge to production), **deployment frequency**, **change failure rate** (the share of deploys that cause an incident) and **time to restore**. Fast, boring, automated deploys make changes small, small changes fail less and are easier to roll back, and that is the real return on all of this machinery.',
      ],
      callout: {
        tone: 'warn',
        title: 'Never let untrusted code reach your secrets',
        body: 'Workflows triggered by pull requests from forks must not receive secrets or write permissions. Keep deploy jobs on pushes to protected branches only, and treat any text from a pull request (titles, branch names) as untrusted input in scripts: it can inject shell commands.',
      },
    },
  ],
  takeaways: [
    'Build once and deploy the same image everywhere, tagged with the commit hash, never only latest.',
    'The check job runs the same make check as a laptop against real service containers, with caching and cancelled superseded runs.',
    'Run govulncheck on every push and nightly, and run buf breaking so incompatible API changes fail before merge.',
    'Deploy with OIDC and a least-privilege role scoped to one repository and environment: no long-lived keys, nothing to steal.',
    'Verify with rollout status, undo on failure, protect production with an environment, and test the workflow file against these rules.',
  ],
  recall: [
    {
      prompt: 'Why tag images with the commit hash rather than latest?',
      answer: 'The tag names exactly the code that runs and never changes, so a deploy is reproducible and a rollback can target a specific previous version.',
    },
    {
      prompt: 'How does OIDC remove the need for a stored cloud key?',
      answer: 'GitHub issues each job a short-lived signed token naming its repository and environment; AWS trusts it and lets a specific role be assumed with expiring credentials.',
    },
    {
      prompt: 'Why run the vulnerability scan on a nightly schedule too?',
      answer: 'New vulnerabilities are published against code that has not changed, so a scan on pushes alone would miss them.',
    },
    {
      prompt: 'What makes a bad release a failed pipeline instead of an outage?',
      answer: 'maxUnavailable 0 keeps old pods serving until new ones are ready, rollout status fails when they never are, and rollout undo restores the previous version.',
    },
  ],
  exercises: [
    {
      title: 'Require approval and a time limit on production deploys',
      prompt:
        'Add a `timeout-minutes: 10` to the deploy job so a hung rollout cannot hold the pipeline forever, and add a test that every job in the workflow sets `timeout-minutes` (a job with no limit defaults to six hours). Then break the file by removing the timeout from one job and confirm the test names it.',
      hints: [
        'Add `timeout-minutes: 10` directly under `runs-on:` in each job.',
        'In the test, split the file at each `\\n  <name>:` job header under `jobs:` and check each block contains `timeout-minutes:`.',
        'The job headers are the lines with exactly two spaces of indentation followed by a name and a colon.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/deploycheck/files_test.go',
          code: `func TestEveryJobHasATimeout(t *testing.T) {
	ci := read(t, "../../.github/workflows/ci.yml")
	jobs := ci[strings.Index(ci, "\\njobs:"):]
	headers := regexp.MustCompile(\`(?m)^  ([a-z]+):\\s*$\`).FindAllStringSubmatchIndex(jobs, -1)
	for i, h := range headers {
		end := len(jobs)
		if i+1 < len(headers) {
			end = headers[i+1][0]
		}
		if !strings.Contains(jobs[h[0]:end], "timeout-minutes:") {
			t.Errorf("job %q has no timeout-minutes: a hung step would hold a runner for six hours", jobs[h[2]:h[3]])
		}
	}
}`,
        },
      ],
      explanation:
        'A default of six hours turns one stuck step into a blocked deploy queue and a large bill. An explicit limit per job is a cheap guard that a test can enforce for every job, including ones added later.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A GitHub Actions workflow for your marketplace with check, image and deploy jobs, service containers, caching, concurrency control, govulncheck on push and nightly, buf checks, commit-tagged images, an OIDC role-based deploy with rollout verification and undo, and a test that fails when any of those rules is broken.',
    minutes: 100,
    steps: [
      'Write the `check` job with Postgres and Redis service containers, `go-version-file: go.mod`, caching and `make check`; add govulncheck and the buf action, and a nightly schedule.',
      'Write the `image` job (needs check) that builds with buildx and tags the image with `${{ github.sha }}`, pushing only on main.',
      'Write the `deploy` job (needs image, main only, `environment: production`, `id-token: write`) that assumes a role with OIDC, runs `kubectl set image` and `rollout status`, and undoes on failure.',
      'Write the workflow policy test (read-only permissions, no latest, no stored AWS keys, needs ordering, versioned actions) and prove it by breaking the file two ways.',
    ],
  },
  quiz: [
    q(
      undefined,
      'Why is deploying the image tagged latest a problem?',
      [
        'The tag moves, so the deploy cannot say what it ran or be rolled back',
        'Container registries refuse to store images that use the latest tag',
        'The latest tag makes the image larger than a commit tagged image',
        'Kubernetes cannot pull an image unless its tag is a version number',
      ],
      0,
      'A moving tag breaks reproducibility. A commit-hash tag names exactly one build.',
    ),
    q(
      undefined,
      'What does OIDC give the deploy job instead of an access key stored as a secret?',
      [
        'Short-lived credentials from a role that only this repository can assume',
        'A permanent key that is hidden from the workflow logs by GitHub',
        'A copy of the cloud account password that expires every thirty days',
        'A shared token that every repository in the organisation can reuse',
      ],
      0,
      'The job proves its identity with a signed token and receives expiring credentials. There is no long-lived secret to leak.',
    ),
    q(
      undefined,
      'The pipeline builds the image only after checks pass. Why order it that way?',
      [
        'Cheap checks fail first, so nothing known to be broken is built or shipped',
        'Docker cannot build an image while the tests are still running at all',
        'The registry only accepts images that were pushed after the test run',
        'GitHub Actions requires jobs to run in alphabetical order by name',
      ],
      0,
      'Failing fast on the cheapest stage saves time and keeps broken code from becoming a release candidate.',
    ),
    q(
      'Spot the bug',
      'What is the biggest risk in this deploy job?',
      [
        'It stores a long-lived cloud key in a repository secret',
        'It runs only after the image job has finished successfully',
        'It deploys only when the branch being pushed to is main',
        'It waits for the rollout to finish before it reports success',
      ],
      0,
      'A stored access key can be copied, leaked in logs and read by anyone who can edit the workflow. Use OIDC and a scoped role.',
      `deploy:
  needs: image
  if: github.ref == 'refs/heads/main'
  steps:
    - uses: aws-actions/configure-aws-credentials@v4
      with:
        aws-access-key-id: \${{ secrets.AWS_ACCESS_KEY_ID }}
        aws-secret-access-key: \${{ secrets.AWS_SECRET_ACCESS_KEY }}
        aws-region: us-east-1`,
    ),
    q(
      undefined,
      'A new image never becomes ready. With maxUnavailable 0, what do users experience?',
      [
        'Nothing, because the old pods keep serving while the rollout stalls',
        'An outage, because every old pod is removed before the new ones start',
        'Half of the requests fail until the rollout has been undone by hand',
        'A slower site, because the new pods share traffic with the old ones',
      ],
      0,
      'The controller never removes old pods until new ones are ready, so a broken release stalls instead of causing downtime.',
    ),
    q(
      undefined,
      'Why does a test read the workflow file?',
      [
        'Rules like no latest tag can be removed quietly, and a test notices',
        'GitHub refuses to run a workflow that has not been tested first',
        'The test replaces the need to run the pipeline at any time at all',
        'Workflow files cannot contain comments unless a test checks them',
      ],
      0,
      'Pipeline rules decay under deadline pressure. A test makes removing one a visible, failing change.',
    ),
  ],
};
