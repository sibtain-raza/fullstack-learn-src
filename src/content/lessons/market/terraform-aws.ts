import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const terraformAws: LessonSource = {
  id: 'mk-terraform-aws',
  title: 'Infrastructure as code with Terraform: state, immutable registries, private buckets and a least-privilege deploy role',
  level: 'Advanced',
  summary:
    'Describe the marketplace cloud resources in files you can review and repeat: how Terraform plans and applies, why state needs a locked remote backend, how to harden a registry and an uploads bucket, how to write an OIDC trust that only one repository can use, and how to test the files for the rules you depend on. The configuration here is written and policy-tested but has not been applied.',
  objectives: [
    'Explain declarative infrastructure, the plan and apply cycle and what the state file records',
    'Configure a remote backend with encryption and locking, and explain why state must never be committed',
    'Write an ECR repository with immutable tags and scanning, and an S3 bucket that is private, encrypted, versioned and cleaned',
    'Write a least-privilege OIDC deploy role and a test that fails when a safety rule is removed',
  ],
  sections: [
    {
      heading: 'Declare it, review it, repeat it',
      paragraphs: [
        'Clicking resources into existence in a cloud console works once and fails every time after. Nobody remembers which boxes were ticked, a second environment is a second round of clicking, and a mistake cannot be reviewed because it was never written down. **Infrastructure as code** describes the resources in text files kept in version control, so a change to the cloud goes through the same pull request, review and history as a change to the application.',
        'Terraform is **declarative**: you describe what should exist, not the steps to create it, and the tool works out the difference. The cycle has two commands. `terraform plan` reads your files, reads the **state** (its record of what it created) and asks the cloud what actually exists, then prints exactly what it would add, change or destroy. `terraform apply` performs those changes. The plan is the review artifact: a reviewer reads "1 to add, 1 to change, 0 to destroy" and the details before anything happens, and a line saying `destroy` on a database is the moment to stop.',
        'Be clear about what we can and cannot claim here. Terraform is not installed in this course environment, so the configuration in `deploy/terraform/main.tf` has **not been planned or applied**. What we did verify is the part a machine can check without a cloud account: a Go test that reads the file and enforces the rules below, and we proved that test fails when the rules are broken. Before applying real infrastructure you would also run `terraform fmt`, `terraform validate` and `terraform plan` and read the plan carefully.',
      ],
    },
    {
      heading: 'State, and why it needs a safe home',
      paragraphs: [
        'The **state file** maps each resource in your files to the real cloud object (this `aws_s3_bucket.images` is the bucket with that name), plus every attribute Terraform learned, and sometimes secrets such as generated passwords. Without it Terraform cannot know what it manages. That makes state both **critical** and **sensitive**, which dictates three rules. Never commit it to git. Never keep it only on one laptop, because the next person would plan against nothing and try to create everything again. And protect it against two people applying at once, which can corrupt it.',
        'The answer is a **remote backend**. Ours is an S3 bucket with `encrypt = true` and a DynamoDB table for **locking**: when someone runs apply, Terraform takes a lock in the table, and a second apply fails fast with a message naming who holds it. The bucket itself should be private, versioned (so a bad state write can be rolled back) and accessible only to the pipeline role and a few administrators. The test requires the `backend "s3"` block and a `dynamodb_table`, because a configuration without them quietly falls back to a local state file.',
        'A related discipline: **pin versions**. `required_version = ">= 1.6"` and `version = "~> 5.0"` on the provider stop an upgrade you did not choose from changing behaviour, and the dependency lock file is committed so every run uses the same provider build. And separate **environments** by state, not by copying files: the same configuration with different variable values (`var.env`) produces development and production, each with its own state key, so they differ only in the values you pass.',
      ],
      code: [
        {
          lang: 'hcl',
          file: 'deploy/terraform/main.tf',
          code: `terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 5.0" }
  }
  backend "s3" {
    bucket         = "market-terraform-state"
    key            = "market/prod/terraform.tfstate"
    region         = "us-east-1"
    dynamodb_table = "market-terraform-locks"
    encrypt        = true
  }
}`,
        },
      ],
    },
    {
      heading: 'Hardened resources: the registry and the uploads bucket',
      paragraphs: [
        'The **container registry** (ECR) stores the images the pipeline pushes. Two settings carry most of its safety. `image_tag_mutability = "IMMUTABLE"` makes a tag permanent: once `market:3f2a9c` is pushed, nobody can push different code under that name, which is exactly the guarantee a commit-tagged deploy relies on. `scan_on_push = true` scans each image for known vulnerabilities. A lifecycle policy keeps only the last 30 images so the registry does not grow without bound.',
        'The **uploads bucket** holds seller photos, which are untrusted files from the internet. Defaults are rarely safe enough, so every protection is stated explicitly. A **public access block** with all four options true makes it impossible to expose the bucket publicly, even if someone later attaches a permissive policy; images are served through a CDN with its own read access, not by opening the bucket. **Server-side encryption** protects data at rest. **Versioning** keeps earlier versions, so an overwritten or deleted photo can be recovered. And a lifecycle rule with `abort_incomplete_multipart_upload { days_after_initiation = 1 }` cleans up the half-finished uploads that the presigned-upload lesson warned about, which otherwise stay and cost money forever.',
        'Naming and tags matter more than they look. `default_tags` on the provider adds `app`, `env` and `managed_by = "terraform"` to every resource, so the bill can be split by application and anyone looking at a resource knows it is managed by code and must not be edited by hand. Hand edits create **drift**: the real resource no longer matches the file, and the next apply either reverts the edit or fails. Running `terraform plan` on a schedule and alerting on a non-empty plan catches drift early.',
      ],
      walkthrough: {
        title: 'Changing the bucket through a pull request',
        steps: [
          'An engineer edits `main.tf` to turn on versioning for the uploads bucket and opens a pull request. The Go policy test runs in CI and passes because the file still blocks public access and encrypts the bucket.',
          'The pipeline runs `terraform fmt -check` and `terraform validate`, then `terraform plan` and posts the plan to the pull request: "1 to add (aws_s3_bucket_versioning), 0 to change, 0 to destroy".',
          'A reviewer reads the plan, not just the diff. Nothing is destroyed, the new resource is what was intended, and the pull request is approved and merged.',
          'On merge the pipeline takes the state lock, runs `terraform apply` with the exact plan that was reviewed, and releases the lock. A second apply started at the same moment would have failed on the lock.',
          'The state in the remote backend now records the new resource. A scheduled plan later shows no changes; if someone edits the bucket in the console, that plan will show the drift.',
        ],
      },
    },
    {
      heading: 'A deploy role that can only deploy, and a test that guards the file',
      paragraphs: [
        'The pipeline needs a cloud identity, and the OIDC design from the CI/CD lesson makes it a **role** that GitHub tokens may assume. The role has two parts. The **trust policy** says who may assume it: the OIDC provider for `token.actions.githubusercontent.com`, with a condition on the token\'s `sub` claim equal to `repo:YOUR-ORG/market:environment:production`. That one line is the security boundary: without it, **any GitHub repository** could assume your role, because the provider is shared by everyone. The **permissions policy** says what the role may do, and it should be small: describe the cluster and push images, not create users, not delete buckets.',
        'Least privilege is a habit of asking "what is the smallest set of actions that makes this job work?" and resisting `"*"`. Wildcards are shortcuts that become incidents. Start narrow, run the pipeline, and add only the actions an `AccessDenied` message names. Where you must use a wildcard resource (the ECR token action cannot be scoped), say so in a comment and narrow the rest as far as possible.',
        'Then **test the file**. A Go test reads `main.tf` and fails if any of these are missing: immutable tags, scan on push, the public access block settings, encryption, versioning, the S3 backend with a lock table, the `sub` condition on the trust policy, the multipart cleanup rule. It also fails if an IAM statement allows `actions = ["*"]` or if something that looks like a credential (`access_key`, `secret_key` or `password` assigned a string) appears in the source. We proved it by breaking the file: changing `IMMUTABLE` to `MUTABLE` and turning off `restrict_public_buckets` produced `missing "image_tag_mutability = \\"IMMUTABLE\\"": an image tag must never be re-pointed at different code` and the matching public-bucket message. A static check does not replace `terraform plan`, but it catches the removal of a protection the moment it is proposed.',
      ],
      callout: {
        tone: 'warn',
        title: 'Secrets and state',
        body: 'Anything Terraform creates with a secret value (a database password, an access key) is written to the state file in plain text. Prefer resources that generate and store the secret in a secret manager, mark outputs as sensitive, and keep the state bucket tightly locked down. Never put a secret in a .tf file or a variable default.',
      },
    },
  ],
  takeaways: [
    'Infrastructure as code makes cloud changes reviewable and repeatable; terraform plan is the review artifact and apply performs exactly that plan.',
    'State maps files to real resources and can contain secrets: keep it in an encrypted, versioned remote backend with locking, never in git.',
    'Make registry tags immutable and scan on push; make the uploads bucket private with a public access block, encryption, versioning and multipart cleanup.',
    'The OIDC trust must pin the repository and environment in the sub claim, and the role should hold only the actions the pipeline needs.',
    'The file here is policy-tested but not applied; always run fmt, validate and plan, read the plan, and test the rules you rely on so removing one fails the build.',
  ],
  recall: [
    {
      prompt: 'What does terraform plan do that makes it the review artifact?',
      answer: 'It compares your files, the state and the real cloud and prints exactly what it would add, change or destroy, before anything happens.',
    },
    {
      prompt: 'Why use a remote backend with a DynamoDB lock table?',
      answer: 'State is critical and sensitive. A shared encrypted backend avoids a lost local copy, and the lock stops two applies from running at once and corrupting it.',
    },
    {
      prompt: 'Why does image_tag_mutability IMMUTABLE matter for the pipeline?',
      answer: 'A commit-tagged image name can then never be re-pointed at different code, so a deploy and a rollback refer to exactly one build.',
    },
    {
      prompt: 'What does the sub condition in the OIDC trust policy prevent?',
      answer: 'Any other GitHub repository assuming the role, since the identity provider is shared by everyone; the condition pins one repository and environment.',
    },
  ],
  exercises: [
    {
      title: 'Enforce a cost and safety rule: every resource is taggable and the lifecycle keeps 30 images',
      prompt:
        'Write a test that reads `main.tf` and fails if the provider block lacks `default_tags` containing `managed_by`, or if the ECR lifecycle policy keeps more than 50 images (a runaway registry costs money). Extract the number with a regular expression, assert it is between 1 and 50, then break the file by setting it to 5000 and confirm the failure message.',
      hints: [
        'Match `countNumber = (\\d+)` and convert it with `strconv.Atoi`.',
        'Check the provider block contains `default_tags` and the text `managed_by`.',
        'Restore the file after the break so the other tests pass again.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/deploycheck/files_test.go',
          code: `func TestTagsAndRegistryRetentionAreSane(t *testing.T) {
	tf := read(t, "../../deploy/terraform/main.tf")
	if !strings.Contains(tf, "default_tags") || !strings.Contains(tf, "managed_by") {
		t.Error("the provider must tag every resource so the bill can be split and hand edits are recognised")
	}
	m := regexp.MustCompile(\`countNumber\\s*=\\s*(\\d+)\`).FindStringSubmatch(tf)
	if m == nil {
		t.Fatal("the registry has no lifecycle policy: images would accumulate for ever")
	}
	if n, _ := strconv.Atoi(m[1]); n < 1 || n > 50 {
		t.Errorf("the lifecycle keeps %d images: keep between 1 and 50", n)
	}
}`,
        },
      ],
      explanation:
        'Cost and hygiene rules are easy to forget and easy to check. A bound on retention and a mandatory tag are the kind of guardrail a test can hold for years without anyone remembering why it exists.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A Terraform file for your marketplace with a locked remote backend, an immutable scanned registry with a retention policy, a private encrypted versioned uploads bucket with multipart cleanup, and an OIDC deploy role pinned to one repository, plus a Go test that fails when each protection is removed.',
    minutes: 100,
    steps: [
      'Write the `terraform` block with a pinned version, the provider with `default_tags`, and the S3 backend with encryption and a DynamoDB lock table.',
      'Write the ECR repository (immutable, scan on push) with a lifecycle policy, and the uploads bucket with public access block, encryption, versioning and the multipart cleanup rule.',
      'Write the OIDC trust policy with the `sub` condition and a narrow permissions policy for the deploy role; add outputs for the repository URL.',
      'Write the policy test; break the file in two ways (mutable tags, public bucket) and read the failure messages; if you have Terraform installed run fmt, validate and plan and read the plan.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does terraform plan do?',
      [
        'Shows what would be added, changed or destroyed without doing it',
        'Creates every resource in the files straight away in the cloud',
        'Deletes the state file so the next apply starts again fresh',
        'Uploads the configuration files to the remote backend bucket',
      ],
      0,
      'Plan is a dry run that reports the difference between your files and reality, which is what makes review possible.',
    ),
    q(
      undefined,
      'Why must the state file not be committed to git?',
      [
        'It can contain secrets and must be shared safely with locking',
        'Git cannot store files that are larger than one kilobyte each',
        'Terraform refuses to read a state file that is in a repository',
        'The file changes constantly so git would run out of history space',
      ],
      0,
      'State holds resource details and sometimes plaintext secrets. It belongs in an encrypted remote backend with a lock.',
    ),
    q(
      undefined,
      'Which setting stops someone re-pushing different code under an existing image tag?',
      [
        'image_tag_mutability set to IMMUTABLE',
        'scan_on_push set to the value true',
        'A lifecycle policy that keeps thirty images',
        'default_tags with a managed_by tag on it',
      ],
      0,
      'Immutable tags make a pushed tag permanent, which the commit-tagged deploy depends on.',
    ),
    q(
      'Spot the bug',
      'What is wrong with this trust policy for the deploy role?',
      [
        'Any GitHub repository can assume the role because sub is not restricted',
        'The role uses OIDC instead of a long-lived access key and secret',
        'The principal is the GitHub identity provider for the AWS account',
        'The action is AssumeRoleWithWebIdentity for web identity tokens',
      ],
      0,
      'The identity provider is shared by every GitHub repository. Without a condition on the sub claim, any of them could assume your role.',
      `data "aws_iam_policy_document" "deploy_trust" {
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = ["arn:aws:iam::123456789012:oidc-provider/token.actions.githubusercontent.com"]
    }
  }
}`,
    ),
    q(
      undefined,
      'Someone edits the uploads bucket in the console. What does a later terraform plan show?',
      [
        'Drift: the difference between the real bucket and the files',
        'Nothing, because Terraform never reads the real cloud state',
        'An error, because manual edits make the state file invalid',
        'A request to delete the bucket and all of its objects at once',
      ],
      0,
      'Plan compares reality with the files, so a hand edit appears as a change Terraform wants to revert.',
    ),
    q(
      undefined,
      'What does the multipart cleanup rule on the uploads bucket remove?',
      [
        'Half-finished uploads that were abandoned and still cost money',
        'Every image older than the number of days in the rule setting',
        'Old versions of objects after the bucket has versioning turned on',
        'Public access settings that were left over from an earlier policy',
      ],
      0,
      'abort_incomplete_multipart_upload deletes the parts of uploads that never completed, which otherwise accumulate silently.',
    ),
  ],
};
