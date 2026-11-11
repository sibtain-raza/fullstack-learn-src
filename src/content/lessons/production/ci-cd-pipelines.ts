import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const ciCdPipelines: LessonSource = {
  id: 'ci-cd-pipelines',
  title: 'CI/CD pipelines in practice',
  level: 'Intermediate',
  summary:
    'The difference between continuous integration, delivery and deployment, a GitHub Actions workflow with a build matrix, caching and a gated deploy, and what makes a pipeline trustworthy: building the artifact once, least-privilege permissions, secrets handled safely and a promotion path that cannot skip its checks.',
  objectives: [
    'Distinguish continuous integration, continuous delivery and continuous deployment',
    'Write a GitHub Actions workflow with a matrix, dependency caching and a gated deploy job',
    'Apply least privilege to pipeline permissions and secrets, and promote one artifact through environments',
  ],
  sections: [
    {
      heading: 'Three different promises',
      paragraphs: [
        'People say "CI/CD" as if it were one thing. It is three practices, and each is a promise about what happens to a change after you write it.',
        '**Continuous integration (CI)** means every change is merged into the shared branch **often** (at least daily), and each merge is **verified automatically**: the code compiles, the tests pass, the static analysis is clean. The point is to find out within minutes that your change conflicts with someone else\'s or breaks something, while the change is small and fresh in your mind, instead of discovering it a month later at a merge that takes a week. **Continuous delivery** extends it: every change that passes the checks produces a **releasable artifact**, built, tested and ready, and releasing to production is a decision a person can make at any time with one click. **Continuous deployment** goes one step further and removes the click: every change that passes all the checks goes to production automatically.',
        'Most teams do CI everywhere, delivery for most services, and full deployment only where their tests, monitoring and rollback are strong enough to trust. The choice is not about tooling. It is about how much you trust the checks: continuous deployment is only responsible when a failing change is caught by the pipeline or by automatic rollback, and not by a customer.',
        'What all three need is the same basic discipline from the developer: **small changes**, merged often, behind a **trunk-based** workflow (short-lived branches that merge to the main branch quickly) and **feature flags** to ship unfinished work switched off. Long-lived branches are the enemy of CI: the longer a branch lives, the more it diverges and the more painful and risky its merge becomes.',
      ],
    },
    {
      heading: 'A GitHub Actions workflow',
      paragraphs: [
        'GitHub Actions describes a pipeline in a YAML file under `.github/workflows/`. The vocabulary is small. A **workflow** is triggered by **events** (`push`, `pull_request`, a schedule, a manual dispatch). It contains **jobs**, which run in parallel on separate machines called **runners** unless one declares `needs` on another, which makes it wait. Each job is a list of **steps**: either `uses` (run a reusable **action**, such as `actions/checkout`) or `run` (a shell command). A **matrix** repeats a job for each combination of values, such as several Java versions, in parallel.',
        'Look at what the workflow below does for each of the habits from earlier lessons. It runs on every pull request and every push to `main`. The `build` job uses a matrix to test on two Java versions, and `cache: maven` stores the downloaded dependencies between runs, so that builds take minutes and not many. `./mvnw -B verify` runs everything the earlier testing lessons described, with the Maven wrapper so the build tool version is pinned. The `docker` job builds the image **only on main**, after `build` succeeded, and tags it with the commit SHA. The `deploy` job waits for it, targets a protected **environment**, and is the only job that ever sees production credentials.',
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

permissions:
  contents: read                         # least privilege: the default token can only read the repo

concurrency:
  group: ci-\${{ github.ref }}
  cancel-in-progress: true               # a newer push to the same branch cancels the older run

jobs:
  build:
    runs-on: ubuntu-latest
    timeout-minutes: 20
    strategy:
      matrix:
        java: [17, 21]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: \${{ matrix.java }}
          cache: maven                    # reuse downloaded dependencies between runs
      - run: ./mvnw -B verify

  docker:
    needs: build                          # only after every matrix leg passed
    if: github.ref == 'refs/heads/main'   # never build release images for pull requests
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: docker build -t registry.example.com/shop-api:\${{ github.sha }} .
      - run: docker push registry.example.com/shop-api:\${{ github.sha }}

  deploy:
    needs: docker
    if: github.ref == 'refs/heads/main'
    runs-on: ubuntu-latest
    environment: production               # protected: requires approval, holds the production secrets
    steps:
      - run: ./deploy.sh registry.example.com/shop-api:\${{ github.sha }}
        env:
          DEPLOY_TOKEN: \${{ secrets.DEPLOY_TOKEN }}     # a reference, never a literal`,
        },
      ],
    },
    {
      heading: 'A pipeline you can trust',
      paragraphs: [
        '**Build once, promote the same artifact.** The image that passed the tests in staging must be **exactly** the image that reaches production, identified by an immutable tag (the commit SHA) or, better, by its content **digest**. If production rebuilds from source, you are deploying something nobody tested, built at a different time, perhaps with a different dependency version. Each environment should only **choose which already-built artifact to run** and supply its own configuration.',
        '**Fast checks first, with the whole thing kept fast.** The testing lesson\'s ordering applies: lint and unit tests fail in seconds, integration tests take minutes, deploy last. Cache dependencies, run independent jobs in parallel, and cancel superseded runs. A pipeline that is slow or flaky gets bypassed, and one that is bypassed is not protecting anything.',
        '**Least privilege for the pipeline itself.** A pipeline is code that runs with credentials, which makes it an attractive target. Give the workflow the minimum token permissions (`permissions: contents: read`), and widen them per job only where needed. Prefer **short-lived credentials** obtained at run time (OpenID Connect federation to your cloud provider) to long-lived keys stored as secrets. Keep production secrets in an **environment** that requires approval and is available only to the deploy job, never to jobs that run on pull requests.',
        '**Handle secrets safely.** Never write a secret in the YAML, in a script, or in a build argument (the container lesson explained why). Reference it as `${{ secrets.NAME }}`; the platform masks it in logs, but only if it can recognise it, so never print or transform it. Be careful with **pull requests from forks**: they run untrusted code, so by default they receive no secrets, and workflow triggers such as `pull_request_target` that do hand secrets to such code are a well-known way to leak them.',
        '**Pin what you depend on.** An action referenced as `@main` runs whatever its author last pushed, which is a supply-chain risk: pin to a version tag, and for sensitive workflows to a full commit SHA. The same goes for base images and tools. And protect the branch itself: require the pipeline to pass and a review before merging to `main`, so that the pipeline is a gate and not a suggestion.',
      ],
      walkthrough: {
        title: 'A change from commit to production',
        steps: [
          'A developer opens a pull request. The workflow runs `build` on Java 17 and 21 in parallel, with cached dependencies. The `docker` and `deploy` jobs are skipped, because their condition requires `main`.',
          'Branch protection blocks the merge until both matrix legs are green and a teammate has approved. A red build here costs minutes, not an incident.',
          'The PR is merged. The same workflow runs on `main`. `build` passes again, so `docker` builds **one** image and pushes it with the tag of the merge commit\'s SHA, `shop-api:3f9c2ab`.',
          '`deploy` waits for the `production` environment\'s approval rule. A person with the right role approves. Only now does the job receive the production deploy token.',
          'The job rolls the cluster to **exactly** `shop-api:3f9c2ab`, the image already built and tested, using the health-gated rolling update from the previous lessons. The pipeline watches the rollout and the post-deploy smoke checks.',
          'If the checks fail, the pipeline redeploys the previous SHA. Because every release is an immutable tag, "the version before" is unambiguous and rollback is the same operation as a deploy.',
        ],
      },
    },
  ],
  takeaways: [
    'CI verifies every small change automatically; delivery keeps every green build releasable; deployment releases it automatically.',
    'Trunk-based development and feature flags are what make frequent integration possible.',
    'A workflow is events, jobs (parallel unless `needs`), steps and runners; a matrix repeats a job per combination.',
    'Build the artifact once, tag it with the commit SHA, and promote that exact artifact through environments.',
    'Least privilege: minimal token permissions, short-lived credentials, production secrets only in a protected environment.',
    'Never put secrets in YAML; pin actions and images; gate merges on the pipeline.',
  ],
  exercises: [
    {
      title: 'Spot the pipeline risks',
      prompt:
        'This workflow works, and has **six** problems. List each with the risk and the fix.',
      starter: {
        lang: 'yaml',
        file: 'ci.yml',
        code: `name: ci
on: push

jobs:
  build-and-deploy:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@main
      - uses: actions/setup-java@v4
        with:
          distribution: temurin
          java-version: 17
      - run: ./mvnw package -DskipTests
      - run: docker build -t registry.example.com/shop-api:latest .
      - run: docker push registry.example.com/shop-api:latest
      - run: ./deploy.sh
        env:
          DEPLOY_TOKEN: abc123-super-secret`,
      },
      hints: [
        'Where are the tests, and what runs on pull requests?',
        'Which tag identifies the version that was deployed?',
        'Where does the deploy credential come from, and who can see it?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answers.txt',
          code: `1. actions/checkout@main     Unpinned action: runs whatever its author last pushed. Pin a version tag (@v4) or SHA.
2. -DskipTests                No verification at all. Run ./mvnw verify.
3. on: push only              Pull requests are never checked before merge. Add pull_request, and gate the merge on it.
4. The :latest tag            Not immutable: no one can say what is deployed, and rollback is impossible.
                              Tag with \${{ github.sha }}.
5. A literal DEPLOY_TOKEN     A secret in the repository. Use \${{ secrets.DEPLOY_TOKEN }} (and rotate this one).
6. One job does everything    Build, image and production deploy run for every push with no gate, no approval and
                              the production token available to all of it. Split into build / docker / deploy,
                              deploy only on main, in a protected environment.`,
        },
      ],
      explanation:
        'Each problem breaks one of the trust rules: verification, an immutable artifact, secret handling, pinned dependencies, or separation of the privileged step.',
    },
  ],
  lab: {
    module: 'production',
    goal: 'You write a GitHub Actions workflow that passes a policy linter (triggers, matrix, cache, least privilege, no literal secrets, pinned actions, gated deploy), and implement the promotion gate that stops a different artifact or an unapproved release reaching production.',
    minutes: 55,
    steps: [
      'Run `./lab ci-cd-pipelines`. `production/src/main/resources/labs/ci_cd_pipelines/ci.yml` holds only comments listing the rules. The tests parse it as YAML and check each one.',
      'Write the workflow: triggers on pushes to `main` and on pull requests, workflow-level `permissions: contents: read`, a `build` job with a Java matrix of 17 and 21, Maven caching in `setup-java`, and `./mvnw -B verify`.',
      'Add the `docker` job (needs `build`, only on `main`, image tagged with `github.sha`, never `latest`) and the `deploy` job (needs `docker`, only on `main`, `environment: production`, secrets only as `${{ secrets.X }}` references). Give every job a `timeout-minutes` and pin every `uses` to a version.',
      'Then `PromotionGate`: a release can reach `staging` once built; it can reach `production` only after it passed smoke tests in staging, with the **same digest**, and with an approval from someone other than its author.',
      'The tests include the attacks: a rebuilt artifact, a self-approved release, skipping staging, and approving as a non-approver.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A team deploys to production only after a manager clicks "approve" on a build that already passed every check. Which practice is this?',
      [
        'Continuous integration only',
        'Continuous delivery',
        'Continuous deployment',
        'Trunk-based development',
      ],
      1,
      'Every green build is releasable and a person decides when to ship it. Continuous deployment would release automatically with no click.',
    ),
    q(
      'Spot the bug',
      'Staging passed, but production behaves differently from staging. What is wrong with this deploy job?',
      [
        'It rebuilds the artifact for production',
        'It uses too few matrix legs',
        'It caches Maven dependencies',
        'It runs on Ubuntu instead',
      ],
      0,
      'Rebuilding for production deploys something that was never tested, built at another time, possibly with different dependencies. Build once and promote the exact same artifact (by SHA or digest).',
      `deploy-production:
  steps:
    - uses: actions/checkout@v4
    - run: ./mvnw -B package -DskipTests
    - run: ./deploy.sh target/app.jar`,
    ),
    q(
      'Which is better',
      'Where should the production deploy credential live?',
      [
        'In the workflow YAML file',
        'In a protected environment secret',
        'In a repository variable',
        'In the Dockerfile as an ENV',
      ],
      1,
      'A protected environment makes the secret available only to jobs that target it, behind an approval rule. Anything in the YAML, a variable or an image is readable far more widely.',
    ),
    q(
      undefined,
      'Why is `uses: some-org/some-action@main` a risk?',
      [
        'It always runs more slowly',
        'It runs whatever was last pushed',
        'Main branches cannot be cloned',
        'It disables the build cache',
      ],
      1,
      'A branch reference changes whenever the author pushes, so a compromised or careless update runs in your pipeline with its credentials. Pin to a version tag, or a commit SHA for sensitive workflows.',
    ),
    q(
      undefined,
      'What does `permissions: contents: read` at the top of a workflow do?',
      [
        'Gives the token only read access to the repo',
        'Prevents the workflow reading any files',
        'Lets the workflow publish packages',
        'Hides secrets from all log output',
      ],
      0,
      'It limits the automatic GITHUB_TOKEN to reading repository contents, so a compromised step cannot push code or modify releases. Widen it per job only where a job needs more.',
    ),
  ],
  recall: [
    {
      prompt: 'Define continuous integration, delivery and deployment, and what each requires of the developer.',
      answer:
        'CI: every small change is merged to the shared branch often and verified automatically (compile, tests, analysis). Delivery: every green build is a releasable artifact, shipped by a human decision. Deployment: every green build goes to production automatically. They need small changes merged often (trunk-based, feature flags) and enough trust in tests, monitoring and rollback for the level chosen.',
    },
    {
      prompt: 'Describe the structure of a GitHub Actions workflow and what a matrix, `needs` and an environment do.',
      answer:
        'Events trigger a workflow of jobs that run in parallel on runners; each job is a list of steps (`uses` an action or `run` a command). A matrix repeats a job per combination (for example Java versions). `needs` makes a job wait for another. An environment is a named, protected target that can require approval and holds secrets only for jobs that use it.',
    },
    {
      prompt: 'List the rules that make a pipeline trustworthy.',
      answer:
        'Build the artifact once and promote that exact immutable artifact (SHA or digest) through environments; run fast checks first and keep the pipeline fast; minimal token permissions and short-lived credentials; secrets only by reference, in a protected environment, never available to untrusted pull-request code; pin actions and images; protect the main branch so the pipeline is a gate.',
    },
  ],
};
