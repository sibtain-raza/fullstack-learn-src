import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const infrastructureAsCode: LessonSource = {
  id: 'infrastructure-as-code',
  title: 'Infrastructure as code with Terraform: state, plan, modules and safe changes',
  level: 'Advanced',
  summary:
    'Why servers and cloud resources are declared in files and reviewed like code, how Terraform works (configuration, providers, state, plan and apply), remote state with locking, modules and environments, how drift and dangerous changes are caught, and how a pipeline applies changes without handing everyone admin credentials.',
  objectives: [
    'Explain declarative infrastructure as code and the plan, apply and state cycle',
    'Write Terraform for a small AWS stack using variables, outputs and a module',
    'Set up remote state with locking and keep secrets out of version control',
    'Read a plan to spot destroy-and-recreate changes, and run Terraform from CI with least privilege',
  ],
  sections: [
    {
      heading: 'Why not click in the console',
      paragraphs: [
        'Everything in the AWS lessons so far was created with commands against a local emulator. In a real company nobody builds production by hand, and the reasons are the same as for source code. Clicking in a console leaves **no record** of who changed what, cannot be **reviewed** before it happens, cannot be **repeated** to build an identical staging copy, and cannot be **rolled back** after a mistake at 2 a.m. After a year, nobody knows why a security group has a rule, and the one person who set it up has left. **Infrastructure as code** (IaC) writes the desired infrastructure in files that live in Git, so changes go through pull requests, have history, and can be applied by a pipeline.',
        'There are two styles. **Imperative** tools run steps ("create this server, then attach this disk") and the result depends on the starting state. **Declarative** tools, which include Terraform, OpenTofu, CloudFormation and Pulumi, describe the **end state** ("there is a database with these settings") and the tool works out the steps to get there from whatever exists. Declarative is easier to reason about, because you read the file to know what should exist, and the tool is **idempotent**: running it twice changes nothing the second time.',
        'This lesson uses **Terraform** (and its open-source fork **OpenTofu**, which has the same language and workflow), the most widely used tool, because the concepts transfer. CloudFormation and CDK are AWS-only, and Pulumi uses general-purpose languages, but all of them share the same ideas: declared resources, a record of what exists, a preview of changes, and an apply step.',
      ],
    },
    {
      heading: 'How Terraform works: configuration, state, plan, apply',
      paragraphs: [
        'You write **configuration** in HCL files (`.tf`). A **provider** (such as `aws`) is a plugin that knows how to talk to one platform\'s API. A **resource** block declares one thing that should exist: `resource "aws_s3_bucket" "uploads" { ... }`, where `aws_s3_bucket` is the type and `uploads` is your local name for it. **Variables** are inputs, **outputs** are values to show or export, **data sources** read existing things you do not manage, and **references** between resources (`aws_s3_bucket.uploads.id`) tell Terraform the **dependency order** automatically, so it creates the bucket before the policy that mentions it.',
        'The key idea is the **state**. Terraform keeps a file (`terraform.tfstate`) that records which real resources correspond to which blocks in your configuration, with their current attributes. On each run it compares three things: the **configuration** (what you want), the **state** (what it believes exists) and, by calling the provider, the **real world**, and computes the difference. `terraform plan` prints that difference as a preview (`+` create, `~` update in place, `-` destroy, `-/+` destroy and recreate) and changes nothing. `terraform apply` executes it. Without state Terraform would not know which bucket is "yours", so **losing or corrupting the state is a serious incident**.',
        'The daily workflow is therefore: edit the files, run `terraform fmt` and `terraform validate`, run `terraform plan` and **read it**, get it reviewed in a pull request, then `terraform apply`. Reading the plan is the skill that matters most. A plan that shows a database as `-/+ must be replaced` would delete its data, and the line that tells you why is usually "forces replacement" beside one attribute. A plan with nothing but the changes you intended is the proof that your edit does what you think.',
      ],
      code: [
        {
          lang: 'hcl',
          file: 'main.tf',
          code: `terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.0"                 # pin the provider: upgrades should be deliberate
    }
  }
}

provider "aws" {
  region = var.region
}

variable "region" {
  type    = string
  default = "eu-west-1"
}

variable "environment" {
  type = string                          # no default: forces the caller to choose
}

resource "aws_s3_bucket" "uploads" {
  bucket = "acme-uploads-\${var.environment}"
  tags   = { Environment = var.environment, ManagedBy = "terraform" }
}

resource "aws_s3_bucket_public_access_block" "uploads" {
  bucket                  = aws_s3_bucket.uploads.id               # reference = dependency: created after the bucket
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_sqs_queue" "jobs" {
  name                       = "jobs-\${var.environment}"
  visibility_timeout_seconds = 60
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.jobs_dlq.arn
    maxReceiveCount     = 5
  })
}

resource "aws_sqs_queue" "jobs_dlq" {
  name                      = "jobs-dlq-\${var.environment}"
  message_retention_seconds = 1209600
}

output "bucket_name" {
  value = aws_s3_bucket.uploads.bucket
}

output "queue_url" {
  value = aws_sqs_queue.jobs.url
}`,
        },
      ],
    },
    {
      heading: 'Remote state, locking and secrets',
      paragraphs: [
        'By default the state is a local file, which is fine for a tutorial and dangerous for a team: two engineers with different copies will overwrite each other, and a laptop failure loses it. Production uses a **remote backend**: an S3 bucket (with **versioning** on, so a bad write can be rolled back, and **encryption**) holding the state, plus **locking** so that two applies cannot run at once. Recent Terraform versions support native S3 locking (`use_lockfile = true`), and older setups use a DynamoDB table for the lock. Terraform Cloud, GitLab and other platforms offer hosted state as well.',
        '**State contains secrets.** Anything a resource exposes as an attribute, such as a generated database password or an access key, is stored in plain text inside the state file. So: **never commit state to Git**, restrict access to the state bucket as tightly as production itself, and do not put secret values in `.tf` files or `.tfvars` that are committed. Mark sensitive variables and outputs with `sensitive = true` (this hides them from the console, not from the state), and prefer to let the cloud create the secret (RDS managed passwords, or Secrets Manager) and read it at run time through the secrets lesson\'s approach, instead of passing it through Terraform.',
        'Split the state into **small units**. One state file for an entire company means every plan is slow and a mistake anywhere has a huge blast radius. The common layout is one state per **environment and layer**: `network`, `data` and `app` for each of `dev`, `staging` and `prod`. Layers can read each other\'s outputs through the `terraform_remote_state` data source or, better, through normal data lookups by tag or name. Environments are best separated by **directories or separate state files with separate variable sets**, not by copying code, and often by separate cloud accounts so that a dev mistake cannot touch production.',
      ],
      code: [
        {
          lang: 'hcl',
          file: 'backend.tf',
          code: `terraform {
  backend "s3" {
    bucket       = "acme-terraform-state"          # created once, by hand or a bootstrap config: versioning + encryption on
    key          = "prod/app/terraform.tfstate"    # one key per environment and layer: small blast radius
    region       = "eu-west-1"
    encrypt      = true
    use_lockfile = true                            # native S3 locking (older setups: dynamodb_table = "tf-locks")
  }
}

# .gitignore, always:
#   .terraform/
#   *.tfstate
#   *.tfstate.*
#   *.tfvars        (if it can hold anything sensitive)`,
        },
      ],
    },
    {
      heading: 'Modules, environments and keeping changes safe',
      paragraphs: [
        'A **module** is a folder of Terraform files used as a reusable unit with its own inputs and outputs, like a function. A `queue-with-dlq` module that creates the main queue, the dead-letter queue and the redrive policy can be used ten times with different names, so every team gets the same safe defaults without copying code. Good modules are **small and opinionated**: they encode your company\'s standards (encryption on, public access blocked, mandatory tags) behind a few inputs. Avoid the extremes of one giant module for everything, or a module for every single resource, which only adds indirection. Pin module versions the same way as providers, and prefer a few well-reviewed internal modules to a long tail of copied snippets.',
        '**Drift** is when the real world no longer matches the code, usually because someone changed something by hand in the console during an incident. `terraform plan` reveals it as unexpected changes, and the options are to bring the code in line with the change you want to keep, or to apply and revert the manual edit. Schedule a **plan on a timer** in CI that alerts when it is not empty, so drift is found in days instead of discovered mid-outage. To bring existing resources under management, use `terraform import` (or `import` blocks), which attach a real resource to a block in your configuration without recreating it.',
        'Several habits prevent expensive accidents. Add **`lifecycle { prevent_destroy = true }`** to stateful resources such as databases and buckets, so a plan that would delete them fails loudly. Use `create_before_destroy` where a replacement must not cause downtime. Treat any `-/+` or `-` in a plan of a stateful resource as a stop sign, and look for the "forces replacement" attribute before approving. Use **policy checks** in CI (OPA, Sentinel, `tfsec`, `checkov`) to reject public buckets, unencrypted volumes or missing tags before anything reaches the cloud. And never use `terraform apply -auto-approve` outside an automated pipeline you trust, nor `terraform destroy` against a shared environment without a second pair of eyes.',
        'Finally, **who applies changes** matters as much as what they are. Engineers should not run `apply` against production from their laptops with personal admin keys. The standard pattern is a **pipeline**: a pull request runs `fmt`, `validate`, the policy scan and `plan`, and posts the plan as a comment for review; merging to the main branch runs `apply` with the saved plan, using short-lived credentials from the CI provider\'s **OIDC federation** with an IAM role scoped to that environment (as in the IAM and CI/CD lessons), so no long-lived access key sits in the CI settings. Tools such as Atlantis, Terraform Cloud and GitHub Actions workflows all implement this.',
      ],
      code: [
        {
          lang: 'hcl',
          file: 'modules.tf',
          code: `# modules/queue-with-dlq/main.tf: the company standard in one place
variable "name" {
  type = string
}
variable "max_receive" {
  type    = number
  default = 5
}

resource "aws_sqs_queue" "dlq" {
  name                      = "\${var.name}-dlq"
  message_retention_seconds = 1209600
  sqs_managed_sse_enabled   = true                 # encryption on, always
}
resource "aws_sqs_queue" "main" {
  name                    = var.name
  sqs_managed_sse_enabled = true
  redrive_policy = jsonencode({ deadLetterTargetArn = aws_sqs_queue.dlq.arn, maxReceiveCount = var.max_receive })
}
output "url" {
  value = aws_sqs_queue.main.url
}

# Using it, three times, with identical safe defaults
module "orders_queue" {
  source = "./modules/queue-with-dlq"
  name   = "orders-\${var.environment}"
}

module "emails_queue" {
  source      = "./modules/queue-with-dlq"
  name        = "emails-\${var.environment}"
  max_receive = 3
}

# A database that a mistaken plan must never delete
resource "aws_db_instance" "main" {
  identifier          = "app-\${var.environment}"
  engine              = "postgres"
  instance_class      = "db.t4g.medium"
  allocated_storage   = 50
  username            = "app"
  manage_master_user_password = true               # AWS creates and rotates it: no password in code or state
  deletion_protection = true
  lifecycle { prevent_destroy = true }
}`,
        },
        {
          lang: 'yaml',
          file: '.github/workflows/terraform.yml',
          code: `name: terraform
on:
  pull_request:
  push: { branches: [main] }
permissions:
  id-token: write          # OIDC: short-lived credentials, no stored access key
  contents: read
  pull-requests: write
jobs:
  plan:
    if: github.event_name == 'pull_request'
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aws-actions/configure-aws-credentials@v4
        with: { role-to-assume: arn:aws:iam::123456789012:role/terraform-plan-prod, aws-region: eu-west-1 }
      - uses: hashicorp/setup-terraform@v3
      - run: terraform fmt -check && terraform init && terraform validate && terraform plan -out=tfplan
      # post the plan as a PR comment; a human reads it before merge
  apply:
    if: github.ref == 'refs/heads/main'
    environment: production        # required reviewers gate this job
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: aws-actions/configure-aws-credentials@v4
        with: { role-to-assume: arn:aws:iam::123456789012:role/terraform-apply-prod, aws-region: eu-west-1 }
      - uses: hashicorp/setup-terraform@v3
      - run: terraform init && terraform apply -auto-approve`,
        },
      ],
      walkthrough: {
        title: 'Renaming an S3 bucket in Terraform, and what the plan teaches',
        steps: [
          'The code has `bucket = "acme-uploads-prod"`. An engineer edits it to `"acme-files-prod"` because the old name sounds wrong, and opens a pull request.',
          'CI runs `terraform plan`. Instead of "update in place", the plan shows `-/+ aws_s3_bucket.uploads must be replaced`, with `bucket` marked **forces replacement**. A bucket name cannot be changed, so Terraform would delete the bucket (and its objects) and create a new empty one.',
          'The reviewer reads the plan comment and spots the `-/+` on a stateful resource. They stop the merge. Nothing has changed in AWS yet, which is the whole value of the plan.',
          'The team decides to keep the old name and instead change a tag. They revert the edit. The new plan shows `~ update in place` for the tag and nothing else.',
          'To prevent a repeat, they add `lifecycle { prevent_destroy = true }` to the bucket. Now any future plan that would destroy it fails with an error before it can reach apply.',
          'After the merge, the pipeline applies the saved plan with the short-lived OIDC role. A week later a scheduled plan shows an unexpected change: someone added a bucket policy in the console. The team codifies it in Terraform, so the next plan is clean again.',
        ],
      },
      callout: {
        tone: 'warn',
        title: 'Read the plan like a diff of production',
        body: 'Look for `-` and `-/+` on databases, buckets, disks and queues, and for "forces replacement". A plan you did not read is an approval you did not give.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'Start with HashiCorp\'s [Terraform tutorials](https://developer.hashicorp.com/terraform/tutorials) and the [language documentation](https://developer.hashicorp.com/terraform/language), and read the [S3 backend](https://developer.hashicorp.com/terraform/language/backend/s3) page for locking details. [OpenTofu](https://opentofu.org/docs/) documents the open-source fork. Yevgeniy Brikman\'s book *Terraform: Up & Running* is the standard practical guide, and the [Google Cloud and AWS Well-Architected](https://docs.aws.amazon.com/wellarchitected/latest/framework/welcome.html) operational-excellence sections explain why IaC matters. For policy checks, see [Checkov](https://www.checkov.io/) and [Open Policy Agent](https://www.openpolicyagent.org/).',
      ],
    },
  ],
  takeaways: [
    'Infrastructure as code makes changes reviewable, repeatable and reversible; clicking in a console is none of those.',
    'Terraform compares configuration, state and the real world, shows a plan, then applies it; read the plan every time.',
    'State maps code to real resources and can hold secrets: store it remotely with versioning, encryption and locking, and never commit it.',
    'Split state by environment and layer, and keep production in a separate account to limit the blast radius.',
    '`-/+` and `-` on stateful resources are stop signs; add `prevent_destroy` and policy checks to catch them.',
    'Apply from a pipeline with short-lived OIDC credentials, not from laptops with personal admin keys.',
  ],
  recall: [
    {
      prompt: 'What does `terraform plan` compare, and what does it change?',
      answer: 'It compares the configuration, the state file and the real resources (via the provider) and prints the difference. It changes nothing; `apply` executes the plan.',
    },
    {
      prompt: 'Why is the state file sensitive, and what are the rules for it?',
      answer: 'It maps code to real resources and stores attributes, including secrets, in plain text. Keep it in a remote, versioned, encrypted backend with locking and tight access, never in Git.',
    },
    {
      prompt: 'What does `-/+ must be replaced` mean in a plan, and what do you check?',
      answer: 'The resource will be destroyed and recreated. Find the "forces replacement" attribute; for a database or bucket this means data loss, so stop and change the approach.',
    },
    {
      prompt: 'What is drift, and how do you detect it?',
      answer: 'The real infrastructure no longer matches the code, typically after a manual console change. A plan shows it, and a scheduled plan in CI that alerts on a non-empty result finds it early.',
    },
    {
      prompt: 'Why use OIDC federation for applying Terraform from CI?',
      answer: 'It gives the pipeline short-lived credentials for a scoped role, so no long-lived access key is stored in CI settings where it could leak.',
    },
  ],
  exercises: [
    {
      title: 'Turn a hand-built queue pair into a reviewed module',
      prompt:
        'A team created an SQS queue `payments` and its dead-letter queue by hand in the console. (1) Write a module `queue-with-dlq` and the root configuration for `dev` and `prod` using one variable. (2) Describe how you would bring the existing `prod` queues under Terraform without recreating them. (3) Write the `.gitignore` and the backend block with a state key per environment. (4) Name three things you check when reading the first plan, and one protection you add to the production queue.',
      hints: [
        'The module takes a name and a max receive count and outputs the queue URL.',
        'Existing resources are attached with import blocks that map an ID to a resource address; the plan after import should be empty or contain only the tags you add.',
        'State is per environment, so the key contains the environment name.',
        'In the plan look for creates where you expected imports, replacements, and anything that is not a queue.',
      ],
      solution: [
        {
          lang: 'hcl',
          file: 'envs/prod/main.tf',
          code: `terraform {
  backend "s3" {
    bucket       = "acme-terraform-state"
    key          = "prod/payments/terraform.tfstate"      # one state per environment
    region       = "eu-west-1"
    encrypt      = true
    use_lockfile = true
  }
}

module "payments" {
  source      = "../../modules/queue-with-dlq"
  name        = "payments-prod"
  max_receive = 5
}

# Attach the queues that already exist, instead of creating duplicates
import {
  to = module.payments.aws_sqs_queue.main
  id = "https://sqs.eu-west-1.amazonaws.com/123456789012/payments-prod"
}
import {
  to = module.payments.aws_sqs_queue.dlq
  id = "https://sqs.eu-west-1.amazonaws.com/123456789012/payments-prod-dlq"
}

# .gitignore: .terraform/  *.tfstate  *.tfstate.*  *.tfvars`,
        },
      ],
      explanation:
        'The module carries the standard (encryption, a dead-letter queue, a redrive policy) so dev and prod share it, and each environment has its own state key. Import blocks attach the real queues to the module\'s resources so nothing is recreated. In the first plan check that there are no creates or replacements for the queues, that the only changes are attributes you expect (such as tags), and that no unrelated resources appear. For protection, add `prevent_destroy` to the production queues, and run the apply from the pipeline.',
    },
  ],
  lab: {
    module: 'aws',
    needs: 'docker-floci',
    goal: 'A Terraform configuration with a reusable queue module that applies against the local AWS emulator, with remote-style state, a plan you can read, and a deliberately dangerous change caught before apply.',
    minutes: 55,
    steps: [
      'Install Terraform or OpenTofu. Configure the `aws` provider with the emulator endpoint overrides (`endpoints { sqs = "http://localhost:4566" ... }`, dummy credentials and the skip flags the emulator requires).',
      'Write the `queue-with-dlq` module and use it for `orders` and `emails`. Run `terraform init`, `plan`, `apply`, and check the queues with the AWS CLI. Run `plan` again and confirm that it reports no changes.',
      'Change a queue name and read the plan: find the `-/+` and the "forces replacement" line. Revert it. Add `prevent_destroy` to one queue and show that a destroy now fails.',
      'Create drift by deleting a queue with the CLI, run `plan`, and see Terraform propose to recreate it. Apply to restore.',
      'Write the backend block for S3 state with locking, and the GitHub Actions workflow with a plan job on pull requests and a gated apply job on main (you do not need to run it).',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The only edit is changing the bucket name shown here. What does the plan most likely show for this resource?',
      [
        '-/+ must be replaced: the bucket name forces a destroy and recreate',
        '~ update in place: only the name attribute is changed on the bucket',
        'No changes: Terraform ignores edits to the name attribute entirely',
        '+ create: a second bucket is added and the old one is kept as it is',
      ],
      0,
      'A bucket name cannot be changed in place, so the attribute forces replacement. Terraform deletes the bucket (and its contents) and creates a new one, which is exactly what the plan should make you notice.',
      `resource "aws_s3_bucket" "uploads" {\n  bucket = "acme-files-prod"   # was "acme-uploads-prod"\n}`,
    ),
    q(
      undefined,
      'Where should the Terraform state be stored for a team?',
      [
        'In a remote backend with versioning, encryption and locking',
        'In the Git repository next to the code, so everyone has it',
        'On each engineer\'s laptop, so that plans are fast to run',
        'In a shared folder that is open to read for the whole company',
      ],
      0,
      'Team state belongs in a remote backend with locking, so two applies cannot collide, and with versioning and encryption because the state can contain secrets. Committing it to Git exposes those secrets.',
    ),
    q(
      'Spot the bug',
      'A plan for this change is approved and applied, and the production database is gone. Which protection was missing?',
      [
        'A lifecycle block with prevent_destroy on the database resource',
        'A provider version constraint in the required_providers block',
        'An output block that prints the database endpoint after apply',
        'A variable with a default value for the instance class setting',
      ],
      0,
      '`prevent_destroy = true` makes any plan that would destroy the resource fail before apply. Changing an attribute that forces replacement would otherwise delete the database along with its data.',
      `resource "aws_db_instance" "main" {\n  identifier     = "app-prod"\n  engine         = "postgres"\n  engine_version = "17"        # edited: forces replacement\n  instance_class = "db.t4g.medium"\n}`,
    ),
    q(
      'Which is better',
      'How should a CI pipeline authenticate to AWS to run `terraform apply`?',
      [
        'OIDC federation to a scoped role that gives short-lived credentials',
        'A long-lived admin access key stored as a CI repository secret',
        'The personal access keys of the engineer who merged the change',
        'An access key committed in a private tfvars file in the repository',
      ],
      0,
      'OIDC lets the CI provider obtain temporary credentials for a role limited to that environment, so no long-lived key can leak from CI settings.',
    ),
    q(
      undefined,
      'Someone fixed an incident by editing a security group in the console. The next `terraform plan` shows a change to that group. What is this called, and what should you do?',
      [
        'Drift: decide whether to codify the change or revert it, then apply',
        'A provider bug: delete the state file and run the apply again',
        'A lock conflict: wait until the lock expires and retry the plan',
        'A module error: copy the resource out of the module and into root',
      ],
      0,
      'Drift is a difference between the real infrastructure and the code. Decide which is right: keep the fix by writing it into the configuration, or apply to revert the manual edit.',
    ),
    q(
      undefined,
      'A single state file holds every resource of every environment. What is the main problem?',
      [
        'Plans are slow and any mistake has a very large blast radius',
        'Terraform cannot read a state file that has more than 100 resources',
        'Resources in the same state file cannot reference each other',
        'The state file is encrypted only when it holds a single environment',
      ],
      0,
      'Large states make every plan slow and put everything at risk in one apply. Split state by environment and layer so each change touches a small, well-understood set of resources.',
    ),
  ],
};
