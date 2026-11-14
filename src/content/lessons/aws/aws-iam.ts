import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const awsIam: LessonSource = {
  id: 'aws-iam',
  title: 'IAM: roles, policies and least privilege',
  level: 'Intermediate',
  summary:
    'How AWS decides whether a request is allowed: principals, policy documents, the evaluation rules (default deny, explicit deny wins), roles with temporary credentials instead of access keys, and writing least-privilege policies you can test.',
  objectives: [
    'Read an IAM policy document and say what it allows',
    'Apply the evaluation rules: implicit deny, allow, and explicit deny',
    'Explain roles, trust policies and temporary credentials from STS',
    'Write and test a least-privilege policy for a service',
  ],
  sections: [
    {
      heading: 'Every request is checked',
      paragraphs: [
        'The labs so far used dummy credentials because the emulator accepts anything. Real AWS is the opposite: **every** API call, whether from the console, the CLI or your Java service, is signed with credentials, and **IAM** (Identity and Access Management) decides whether that caller may perform that action on that resource. Nothing is allowed until something allows it. Most "it works locally and fails on AWS" problems are an `AccessDenied` from this check, and most serious cloud breaches are a policy that allowed too much.',
        'Three words carry the model. A **principal** is who is asking: an IAM **user** (a person or, in older setups, a program with long-lived keys), a **role** (an identity that is assumed temporarily), or an AWS **service** acting for you. An **action** is the API operation, named `service:Operation`, such as `s3:GetObject` or `sqs:SendMessage`. A **resource** is what it acts on, identified by an **ARN** (Amazon Resource Name) such as `arn:aws:s3:::invoices/2026/a.pdf` or `arn:aws:sqs:eu-west-1:123456789012:orders`.',
        'Permissions are written as **policies**: JSON documents attached to a principal (**identity-based** policies: what this role may do) or to a resource (**resource-based** policies, such as an S3 bucket policy or the permission that lets API Gateway invoke a Lambda function: who may touch this thing). Within one account, a request is allowed when either kind allows it and nothing denies it.',
      ],
      code: [
        {
          lang: 'json',
          file: 'orders-service-policy.json',
          code: `{
  "Version": "2012-10-17",
  "Statement": [
    { "Effect": "Allow",
      "Action": ["s3:GetObject"],
      "Resource": ["arn:aws:s3:::invoices/orders/*"] },
    { "Effect": "Allow",
      "Action": ["s3:ListBucket"],
      "Resource": ["arn:aws:s3:::invoices"] },
    { "Effect": "Allow",
      "Action": ["sqs:SendMessage"],
      "Resource": ["arn:aws:sqs:eu-west-1:123456789012:orders-events"] }
  ]
}`,
        },
      ],
    },
    {
      heading: 'How a request is decided',
      paragraphs: [
        'A policy is a list of **statements**. Each has an `Effect` (`Allow` or `Deny`), one or more `Action`s, one or more `Resource`s, and optionally a `Condition` (only from this network, only with encryption, only for objects with this tag). A statement **applies** to a request when the action matches, the resource matches, and the conditions hold. Actions and resources may contain wildcards: `*` matches any run of characters and `?` matches one, so `s3:Get*` covers `s3:GetObject` and `s3:GetObjectTagging`, and `arn:aws:s3:::invoices/orders/*` covers every key under that prefix. Action names are not case-sensitive; resource ARNs are.',
        'IAM collects every statement that applies, from all the policies involved, and decides in a fixed order. First, if **any** applying statement says `Deny`, the answer is **explicit deny**, and nothing can override it. Otherwise, if any applying statement says `Allow`, the request is **allowed**. Otherwise the answer is **implicit deny**: the default. The order of statements and policies never matters. This is why a `Deny` is used for guardrails ("nobody deletes this bucket, whatever else they are allowed") and why adding one more `Allow` can never undo a `Deny`.',
        'One detail trips up almost everyone with S3. A bucket and the objects in it are **different resources**: `arn:aws:s3:::invoices` is the bucket and `arn:aws:s3:::invoices/*` are the objects. `s3:ListBucket` is an action on the **bucket**; `s3:GetObject` and `s3:PutObject` are actions on **objects**. A policy that allows `s3:ListBucket` on `invoices/*` allows nothing, because no bucket matches that ARN, and the listing fails with `AccessDenied` although the policy "looks right".',
      ],
    },
    {
      heading: 'Roles and temporary credentials',
      paragraphs: [
        'A program could authenticate with an IAM user\'s **access key**: an id starting `AKIA` and a secret, valid until someone deletes it. Those keys end up in configuration files, CI variables and, regularly, public Git repositories, where bots find them within minutes. The modern rule is: **programs do not get long-lived keys. They get a role.**',
        'A **role** has no password or key of its own. It has a **trust policy** saying who may **assume** it (for example the Lambda service, or the ECS tasks service, or a role in another account) and permission policies saying what it may do. Assuming a role calls **STS** (Security Token Service), which returns **temporary credentials**: an access key starting `ASIA`, a secret and a **session token**, valid for a limited time, typically one hour. When they expire they are worthless, so a leaked set has a short life and nothing needs rotating.',
        'You almost never call STS yourself. You attach a role to the compute: an **execution role** on a Lambda function, a **task role** on an ECS task, an **instance profile** on an EC2 machine, a service account role on EKS. The platform assumes the role and makes the credentials available, and the AWS SDK\'s **default credentials provider chain** finds and refreshes them automatically. Your Java code builds a client with no credentials in it at all. Each service gets **its own role**, so the orders service cannot read what only billing needs.',
      ],
      walkthrough: {
        title: 'A Lambda function reads one object',
        steps: [
          'The function `invoice-mailer` is configured with the execution role `invoice-mailer-role`. The role\'s trust policy allows the principal `lambda.amazonaws.com` to call `sts:AssumeRole`.',
          'When the function starts, the Lambda service assumes the role through STS and receives temporary credentials (`ASIA…`, a secret, a session token, an expiry about an hour away). It places them in the function\'s environment.',
          'The Java code runs `S3Client.create()`. The default credentials chain finds the temporary credentials; no key appears in the code or configuration.',
          'The code calls `getObject("invoices", "orders/2026/a.pdf")`. The SDK signs the request with the temporary credentials and sends it to S3.',
          'S3 asks IAM: may the session of `invoice-mailer-role` perform `s3:GetObject` on `arn:aws:s3:::invoices/orders/2026/a.pdf`? IAM finds no applying `Deny`, finds the `Allow` on `arn:aws:s3:::invoices/orders/*`, and answers **allowed**.',
          'Later the same code asks for `payroll/b.pdf`. No statement applies, so the answer is **implicit deny** and S3 returns `AccessDenied`. The function could not read payroll even if a bug or an attacker made it try.',
        ],
      },
      callout: {
        tone: 'deep',
        title: 'The emulator does not enforce policies',
        body: 'Floci, like most local emulators, stores roles and policies but lets every request through by default. The lab therefore uses IAM\'s policy simulator (SimulatePrincipalPolicy), which evaluates the real rules without performing the action. On AWS the same simulator is the safe way to test a policy before you rely on it.',
      },
    },
    {
      heading: 'Least privilege in practice',
      paragraphs: [
        '**Least privilege** means a principal can do exactly what its job needs and nothing more, so that a bug, a leaked credential or a compromised dependency can reach as little as possible. In practice: name the **actions** instead of `s3:*`; name the **resources** instead of `*`, down to a prefix or a single queue; separate read from write; and give each service its own role. The usual objection is effort, and the usual result of skipping it is a role with `AdministratorAccess` attached "temporarily" three years ago.',
        'A workable routine: start with nothing, run the code, and add what is denied. AWS records each denial in CloudTrail with the exact action and resource, and **IAM Access Analyzer** can generate a policy from the activity it observed and flag statements that grant public or cross-account access. Test with the **policy simulator** before deploying, as the lab does, and review wildcards in code review the way you would review a `SELECT *` on a huge table.',
        'Watch for the common mistakes: `"Resource": "*"` because the ARN was annoying to work out; a prefix written as `invoices*` that also matches a bucket called `invoices-backup`; `iam:PassRole` or `iam:*` granted to a pipeline, which lets it give itself anything; and long-lived user keys kept "for the script". Above individual policies, organisations add **guardrails** that no account can override: service control policies and permission boundaries are explicit denies at a higher level, and they work for the reason you already know: an explicit deny always wins.',
      ],
    },
  ],
  takeaways: [
    'Every AWS request is signed and checked: a principal performs an action on a resource, and nothing is allowed by default.',
    'A statement applies when its action, resource and conditions match; wildcards * and ? are allowed in both.',
    'Evaluation: any applying Deny wins, otherwise any applying Allow allows, otherwise implicit deny. Order never matters.',
    'A bucket and its objects are different resources: ListBucket acts on the bucket, GetObject on the objects.',
    'Give programs roles, not access keys: STS issues temporary credentials that the SDK finds and refreshes itself.',
    'Least privilege: named actions, named resources, one role per service, tested with the policy simulator.',
  ],
  exercises: [
    {
      title: 'Write the policy, then break it',
      prompt:
        'A report service must: read objects under `reports/input/` in the bucket `acme-data`, write objects under `reports/output/`, list the bucket, and receive and delete messages from the queue `arn:aws:sqs:eu-west-1:111122223333:report-jobs`. It runs as an ECS task. Write the trust policy principal and the permission statements. Then answer: what does IAM decide for `s3:DeleteObject` on `reports/output/a.csv`, and what changes if a colleague adds a second policy with `Allow s3:*` on `*` while an organisation guardrail says `Deny s3:DeleteObject` on `*`? Run the lab to build an evaluator that answers such questions.',
      hints: [
        'Which actions apply to the bucket ARN and which to object ARNs?',
        'Consuming from SQS needs two actions, not one.',
        'Check for a Deny before you look at any Allow.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `Trust:   Principal {"Service": "ecs-tasks.amazonaws.com"}, Action sts:AssumeRole.
Allow    s3:GetObject                          on arn:aws:s3:::acme-data/reports/input/*
Allow    s3:PutObject                          on arn:aws:s3:::acme-data/reports/output/*
Allow    s3:ListBucket                         on arn:aws:s3:::acme-data
Allow    sqs:ReceiveMessage, sqs:DeleteMessage on arn:aws:sqs:eu-west-1:111122223333:report-jobs

s3:DeleteObject on reports/output/a.csv: no statement applies, so implicit deny.
With the extra Allow s3:* on *: an Allow now applies, but the guardrail's Deny also applies, and an explicit
deny beats every allow. The answer is explicit deny. Without the guardrail it would be allowed, which is why
a broad Allow added "to make it work" is dangerous.`,
        },
      ],
      explanation:
        'Bucket-level and object-level actions need different resource ARNs, each action is named, and the decision is always: deny first, then allow, otherwise the default deny.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A policy evaluator that agrees with IAM on every case, and an admin class that creates a service role, grants it a least-privilege policy, checks it with the policy simulator and obtains temporary credentials from STS.',
    minutes: 45,
    steps: [
      'Run `./lab aws-iam`. Begin with `PolicyEvaluator`, which needs no emulator: wildcard matching with `*` and `?`, then `evaluate` with the three decisions.',
      'In `IamAdmin`, `createServiceRole` creates a role whose trust policy names the service principal and returns the existing ARN when the role is already there. `grant` attaches statements as an inline policy.',
      '`simulate` asks IAM what the role may do with `SimulatePrincipalPolicy`. One test runs your evaluator and IAM\'s simulator on the same policy and expects them to agree on nine requests.',
      'Write `ordersServicePolicy`: read under one prefix, list the bucket, send to one queue. The tests check eight things it must **not** allow, including a prefix that only starts the same, and that no action contains a wildcard.',
      '`assume` calls STS and returns the temporary credentials: the key starts `ASIA`, there is a session token, and it expires.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'A role has only this policy. What does IAM decide for `s3:GetObject` on `arn:aws:s3:::docs/secret/plan.txt`?',
      [
        'Allowed, since the Allow is listed first',
        'Explicit deny',
        'Implicit deny',
        'Allowed, since `s3:Get*` is more specific',
      ],
      1,
      'Both statements apply to the request. Any applying Deny wins over every Allow, and the order of statements plays no part in the decision.',
      `{ "Version": "2012-10-17", "Statement": [
  { "Effect": "Allow", "Action": "s3:Get*", "Resource": "arn:aws:s3:::docs/*" },
  { "Effect": "Deny",  "Action": "s3:*",    "Resource": "arn:aws:s3:::docs/secret/*" }
] }`,
    ),
    q(
      'Spot the bug',
      'With this policy, reading objects works but listing the bucket fails with `AccessDenied`. Why?',
      [
        '`s3:ListBucket` must be written in lower case',
        '`s3:ListBucket` acts on the bucket ARN',
        'Two actions cannot share one statement',
        'Listing needs an explicit `Deny` removed',
      ],
      1,
      'ListBucket is an action on the bucket itself, arn:aws:s3:::acme-data, and this resource only matches objects inside it. Add a statement allowing ListBucket on the bucket ARN.',
      `{ "Effect": "Allow",
  "Action": ["s3:GetObject", "s3:ListBucket"],
  "Resource": ["arn:aws:s3:::acme-data/*"] }`,
    ),
    q(
      undefined,
      'A role has no policies attached. What may it do?',
      [
        'Everything, until a Deny is added',
        'Read-only actions on every service',
        'Nothing: every request is denied',
        'Whatever its trust policy lists',
      ],
      2,
      'The default is implicit deny: with no applying Allow, every request is refused. The trust policy only controls who may assume the role, not what the role may do.',
    ),
    q(
      'Which is better',
      'How should a Java service running on ECS obtain AWS credentials?',
      [
        'From an access key stored in the image',
        'From an access key in an environment file',
        'From the task role, through the SDK chain',
        'From a key committed to a private repo',
      ],
      2,
      'The task role gives the service temporary credentials that the SDK finds and refreshes automatically, so no long-lived key exists to leak or rotate.',
    ),
    q(
      undefined,
      'What distinguishes the credentials returned by STS `AssumeRole` from an IAM user access key?',
      [
        'They work in only one region',
        'They expire and include a session token',
        'They can perform only read actions',
        'They bypass explicit deny statements',
      ],
      1,
      'Temporary credentials have an expiry (typically an hour) and must be sent with their session token. Their permissions come from the role, and a Deny applies to them like to anyone.',
    ),
  ],
  recall: [
    {
      prompt: 'State the IAM evaluation rules.',
      answer:
        'Collect every statement whose action, resource and conditions match the request. If any of them is a Deny, the result is explicit deny and nothing overrides it. Otherwise, if any is an Allow, the request is allowed. Otherwise it is implicitly denied, which is the default for everything. The order of statements and policies does not matter.',
    },
    {
      prompt: 'What is a role, and why are roles preferred to access keys for programs?',
      answer:
        'A role is an identity with a trust policy (who may assume it) and permission policies (what it may do), and no long-lived secret. Assuming it through STS returns temporary credentials (key starting ASIA, secret, session token) that expire. Attached to Lambda, ECS, EC2 or EKS, the SDK finds and refreshes them itself, so nothing is stored, leaked or rotated, and each service has its own narrowly scoped role.',
    },
    {
      prompt: 'What does least privilege look like in a policy, and how do you get there?',
      answer:
        'Named actions instead of service:*, named resources down to a prefix or a single queue instead of *, bucket-level and object-level actions on their correct ARNs, read separated from write, one role per service. Start from nothing, add what is denied (CloudTrail, Access Analyzer), test with the policy simulator, and treat wildcards and iam:PassRole as review findings.',
    },
  ],
};
