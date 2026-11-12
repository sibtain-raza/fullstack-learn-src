import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsSecretsConfig: LessonSource = {
  id: 'aws-secrets-config',
  title: 'Secrets Manager, Parameter Store and configuration',
  level: 'Intermediate',
  summary:
    'Where an AWS application keeps passwords and settings: Secrets Manager versus SSM Parameter Store versus environment variables, caching with a TTL, rotation, and least-privilege access.',
  objectives: [
    'Choose between Secrets Manager, Parameter Store and plain environment variables',
    'Read secrets and parameters with a time-to-live cache and understand its staleness',
    'Describe secret versions and rotation',
    'Apply least privilege and avoid leaking secrets through logs and errors',
  ],
  sections: [
    {
      heading: 'Configuration and secrets are different problems',
      paragraphs: [
        'The twelve-factor lesson said to keep configuration in the environment, not in code. That is a good start and it stops short for two reasons. **Secrets** (database passwords, API keys, signing keys) must be **access-controlled, audited and rotatable**, which an environment variable baked into a container image or a deployment script is not. And **settings** (feature flags, endpoints, limits) often need to change **without redeploying**. AWS offers two managed services that cover both.',
        '**AWS Secrets Manager** stores secrets with encryption, fine-grained IAM access, an **audit trail** of who read what, **versioning**, and built-in **automatic rotation** (for example rotating an RDS database password on a schedule by running a function that changes it in the database and in the secret). It costs per secret per month and per API call. **SSM Parameter Store** stores hierarchical parameters (`/prod/orders/db/url`) as plain **String** or encrypted **SecureString**, with IAM control, versions and path-based reads, and the standard tier is **free**. Rule of thumb: Secrets Manager for credentials that need rotation and audit; Parameter Store for configuration and for secrets you are happy to rotate yourself; plain environment variables only for non-sensitive values and for bootstrap (such as which parameter path to read).',
        'Both are read through the SDK, and in a Spring Boot application you can also load them into the `Environment` at startup, for example with Spring Cloud AWS\'s `spring.config.import=aws-parameterstore:/prod/orders/`, so your code just uses `@Value` or `@ConfigurationProperties` as usual. The access itself is governed by **IAM**: give the service\'s role permission only for the specific secret or path it needs (`secretsmanager:GetSecretValue` on one ARN, `ssm:GetParametersByPath` on one path), never `*`.',
      ],
    },
    {
      heading: 'Reading efficiently: caching and its staleness',
      paragraphs: [
        'Calling Secrets Manager on **every request** is slow (a network call each time), costly (billed per call) and fragile (a throttling error or outage in the secrets service takes your request path down). So applications **cache** the value in memory. A **time-to-live (TTL) cache** keeps each value for a fixed time, say five minutes, then fetches it again. The AWS SDKs ship caching clients for exactly this. The cache turns thousands of calls into one every few minutes.',
        'The price is **staleness**, and you should be able to say how much you accept. If a secret is rotated, services keep using the old value until their TTL expires, so the **old credential must stay valid for at least the TTL** after rotation. Rotation schemes handle this with two versions: `AWSCURRENT` (new) and `AWSPREVIOUS` (old), and the old password keeps working briefly. A shorter TTL means faster pickup and more calls; a longer one means fewer calls and slower pickup. Provide an **evict or refresh** path for emergencies, and on an authentication failure with a cached credential, **refresh once and retry**, because the failure may simply mean the secret rotated.',
        'Secrets Manager keeps **versions** with staging labels, which is how rotation avoids downtime: it creates a new version, tests it, then moves `AWSCURRENT` to it. Writing a new value with `PutSecretValue` creates a new version without disturbing the old one. Every read is an auditable event (via CloudTrail on real AWS), which is part of the value of using it.',
      ],
      code: [
        {
          lang: 'java',
          file: 'CachedSecret.java',
          code: `class CachedSecret {
    private String value;
    private Instant fetched = Instant.MIN;

    String get() {
        if (clock.instant().isBefore(fetched.plus(ttl))) return value;        // fresh: no AWS call
        value = secrets.getSecretValue(b -> b.secretId(name)).secretString();   // expired: fetch again
        fetched = clock.instant();
        return value;
    }
    void evict() { fetched = Instant.MIN; }     // emergency: force the next read to refetch
}`,
        },
      ],
    },
    {
      heading: 'Not leaking secrets',
      paragraphs: [
        'Most secret leaks are not hacks; they are accidents. A secret **logged** in a debug line, included in an **exception message** that is returned to a client, committed to **Git** in a properties file, printed by a **startup banner** that dumps the environment, or sent to a **monitoring** tool inside a URL. Defences are habits: never log or return a secret value (log the secret\'s **name**, not its content); give configuration classes a `toString` that masks secrets; keep `.env` files and local credentials in `.gitignore`; scan repositories for secrets in CI; and use short-lived credentials where possible (IAM roles instead of access keys, which the SDK obtains and refreshes automatically).',
        'Apply **least privilege** at every layer. Each service gets its own role allowed to read **only its own** secrets; developers do not get read access to production secrets by default; and a secret is scoped to one purpose so a leak has limited reach. Encrypt with a **customer-managed KMS key** if your policy requires controlling who can decrypt. When a leak is suspected, the response is to **rotate**, which is far easier when rotation is automated and every consumer already tolerates the version switch. A secret that cannot be rotated without an outage is a liability.',
      ],
      walkthrough: {
        title: 'Rotating a database password with a five-minute cache',
        steps: [
          'The orders service reads `prod/orders/db` from Secrets Manager through a cache with a **5-minute TTL**. The current value is password P1 in version `AWSCURRENT`.',
          'Rotation starts. Secrets Manager creates a **new version** with password P2 (staged as `AWSPENDING`), sets P2 in the database **alongside** P1 (both valid), and tests that P2 works.',
          'It then moves `AWSCURRENT` to P2 and `AWSPREVIOUS` to P1. The database still accepts **both** passwords.',
          'The orders service, still within its TTL, keeps using the cached **P1** and works fine. When the TTL expires it fetches again and receives **P2**; connections already open keep working and new ones use P2.',
          'Only after more than the TTL (and a margin) does rotation retire P1 in the database. No request ever failed, because the old credential outlived every cache.',
          'If a service had a bug and cached P1 forever, it would break at that final step. The lab\'s TTL test and an explicit `evict` model that failure: staleness is bounded by the TTL, and you can force a refresh when authentication fails.',
        ],
      },
      callout: {
        tone: 'tip',
        title: 'Log the name, never the value',
        body: 'When something goes wrong with configuration, log which secret or parameter was read and from which version, never what it contained. A reviewer should be able to grep your logs and find no credential.',
      },
    },
  ],
  takeaways: [
    'Secrets need access control, audit and rotation; settings need to change without a redeploy: use Secrets Manager and Parameter Store.',
    'Secrets Manager suits rotating credentials with an audit trail (paid); Parameter Store suits configuration and simple secrets (standard tier free).',
    'Cache values with a TTL: it cuts latency, cost and dependency on the service, at the price of bounded staleness.',
    'Rotation keeps the old credential valid for longer than the cache TTL; refresh and retry once on an authentication failure.',
    'Grant each service a role allowed to read only its own secrets or parameter path.',
    'Never log, return or commit secret values; log names and versions instead.',
  ],
  exercises: [
    {
      title: 'Plan the secrets',
      prompt:
        'A service needs: a database password that must rotate every 30 days with an audit trail, a third-party API key rotated by hand twice a year, a feature flag that ops flips during incidents without a deploy, and the name of the environment (prod or staging). Decide where each lives and how the service reads it, including cache lifetime for each. Then say what the cache TTL implies for the password rotation and how the service reacts to an authentication error. Run the lab to build the client.',
      hints: [
        'Which of these needs automatic rotation?',
        'How quickly must the feature flag take effect?',
        'What must be true of the old password during rotation?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `DB password:  Secrets Manager with automatic rotation (30 days) and the audit trail; cache TTL about 5 minutes.
API key:      Parameter Store SecureString (or Secrets Manager); changes rarely, so a longer TTL (30-60 minutes) is fine.
Feature flag: Parameter Store String; short TTL (10-30 seconds) so ops changes apply within seconds.
Environment:  a plain environment variable; it is not secret and it tells the service which parameter path to read.
Rotation:     the old password stays valid for longer than the 5 minute TTL (AWSPREVIOUS) so cached copies keep working.
Auth error:   evict the cached secret, read again once, retry the connection once; if it still fails, alert.`,
        },
      ],
      explanation:
        'Different values change at different speeds, so they get different homes and different TTLs. The common rule is that the cache lifetime sets how long the old value must keep working.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A configuration client for Secrets Manager and Parameter Store: create-or-update secrets, plain and encrypted parameters, a TTL cache driven by a clock with exact expiry, eviction, paginated reads by path, and a counter of real AWS calls.',
    minutes: 45,
    steps: [
      'Start the emulator and run `./lab aws-secrets-config`. Each test uses a unique name prefix, so runs never collide.',
      '`putSecret` creates the secret, and when it already exists (`ResourceExistsException`) stores a new version with `putSecretValue`. `putParameter` always overwrites, as a `SecureString` when asked.',
      '`secret(name)` and `parameter(name)` are cached for the TTL using the injected clock (expired exactly at the TTL). A missing name throws `NoSuchElementException` and caches nothing. Secrets and parameters with the same name are cached separately. `fetchCount()` counts real AWS reads.',
      '`parametersByPath(path)` is recursive, decrypts, and follows `nextToken` because SSM returns at most 10 per page (the test creates 23). `evict(name)` forgets both cached kinds.',
    ],
  },
  quiz: [
    q(
      'Which is better',
      'A database password must rotate automatically every 30 days with an audit trail of who read it. Where should it live?',
      [
        'An environment variable in the image',
        'A properties file in the repository',
        'AWS Secrets Manager with rotation',
        'An unencrypted Parameter Store string',
      ],
      2,
      'Secrets Manager provides encrypted storage, IAM control, an audit trail and managed rotation. An image variable or repo file cannot rotate or be audited, and a plain string is not protected.',
    ),
    q(
      'Predict the output',
      'A client caches a secret with a 5-minute TTL. The secret changes at minute 1. What does a read at minute 4 return?',
      [
        'The new value',
        'The old cached value',
        'An error for being stale',
        'Both values, one after another',
      ],
      1,
      'The cached copy is fresh until the TTL expires at minute 5, so the old value is served at minute 4. That bounded staleness is the cost of caching, and why the old credential must stay valid during rotation.',
    ),
    q(
      'Spot the bug',
      'Latency is high and the secrets bill is large. Throttling errors appear during traffic spikes. What is the problem?',
      [
        'The secret is too large',
        'It fetches the secret per request',
        'The region is set incorrectly',
        'Rotation runs too often',
      ],
      1,
      'Calling Secrets Manager on every request adds a network round trip each time, bills per call and risks throttling. Cache the value with a TTL and refresh on authentication failure.',
      `@GetMapping("/orders")
List<Order> orders() {
    String password = secrets.getSecretValue(b -> b.secretId("prod/orders/db")).secretString();
    return repository.findAll(connect(password));
}`,
    ),
    q(
      undefined,
      'A request fails with an authentication error using a cached database password. What is the best first response?',
      [
        'Retry with the same value forever',
        'Evict the cache, refetch and retry once',
        'Disable authentication on the database',
        'Log the password to investigate',
      ],
      1,
      'The secret may have been rotated, so refreshing once and retrying handles the normal case. Logging the password would leak it, and endless retries only add load.',
    ),
    q(
      undefined,
      'What is the safest thing to write to the logs about a secret?',
      [
        'Its value in a debug line',
        'Its name and version only',
        'The first four characters',
        'Its value, base64 encoded',
      ],
      1,
      'The name and version identify what was read without exposing it. Partial or encoded values still leak information, and base64 is not encryption.',
    ),
  ],
  recall: [
    {
      prompt: 'Compare Secrets Manager, Parameter Store and environment variables.',
      answer:
        'Secrets Manager: encrypted secrets with IAM, audit trail, versions and automatic rotation, paid. Parameter Store: hierarchical String or SecureString parameters with IAM and versions, standard tier free, good for settings and simple secrets. Plain environment variables: only for non-sensitive values and bootstrap, since they cannot be audited or rotated.',
    },
    {
      prompt: 'How does TTL caching of secrets work and what is its cost?',
      answer:
        'Keep each value in memory for a fixed time and fetch again after it expires, so most reads make no AWS call (faster, cheaper, less dependent on the service). The cost is bounded staleness: after a rotation the old credential must stay valid for at least the TTL; provide eviction and refresh-once-and-retry on authentication failure.',
    },
    {
      prompt: 'List the practices that stop secrets leaking.',
      answer:
        'Never log or return secret values (log names and versions), mask secrets in toString, keep local credentials out of Git and scan for them in CI, use IAM roles and short-lived credentials, give each service a role scoped to its own secrets, and make rotation automatic so a suspected leak is fixed quickly.',
    },
  ],
};
