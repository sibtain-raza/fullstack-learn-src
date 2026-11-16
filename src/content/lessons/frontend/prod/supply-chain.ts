import type { LessonSource } from '../../../types';
import { q } from '../../dsl';

export const supplyChain: LessonSource = {
  id: 'prod-supply-chain',
  title: 'Dependencies, third-party scripts, secrets and CI security',
  level: 'Advanced',
  summary:
    'How attackers reach your users through code you did not write, what a package manager will run on your machine, how to vet and update dependencies, keep secrets out of the repository and the bundle, and harden the CI pipeline that builds your app.',
  objectives: [
    'Explain the main supply-chain attacks on npm projects and the controls that reduce each',
    'Vet a new dependency, including one suggested by an AI assistant, and update dependencies safely',
    'Keep secrets out of source and bundles, and harden third-party scripts and CI workflows',
  ],
  sections: [
    {
      heading: 'You ship other people\'s code',
      paragraphs: [
        'A typical frontend project lists thirty direct dependencies and ends up with **well over a thousand packages**, once the dependencies of dependencies are counted. Each one is code written by someone you have never met, and it runs with your privileges in two places: on **developers\' machines and CI** during install and build, and in **your users\' browsers** once bundled. A single compromised package can steal environment variables from a build server, inject a script into your production bundle, or read data from every visitor. This is the **software supply chain**, and attacks on it have become routine.',
        'The common attacks are worth knowing by name. **Typosquatting**: a malicious package with a name close to a popular one (`reakt`, `lodahs`). **Dependency confusion**: a public package published with the same name as your private internal one, which the package manager may prefer. **Compromised maintainer or build**: an attacker takes over a legitimate package, through a phished account or a stolen token, and publishes a bad version. **Malicious install scripts**: packages can declare `postinstall` scripts that run **arbitrary code at install time**, before you have run anything. And **protestware or abandoned packages** that change behaviour, or stop receiving security fixes.',
        'There is a modern variant tied to AI assistants: tools sometimes **invent plausible package names** that do not exist, and attackers register those names with malicious code, hoping that someone installs the suggestion without checking. The rule is simple and old: **never install a package you have not looked at**, however it was recommended.',
      ],
    },
    {
      heading: 'Controls for dependencies',
      paragraphs: [
        'Start with the basics, which stop a great deal. **Commit the lockfile** and install in CI with the frozen command (`npm ci`, `pnpm install --frozen-lockfile`), so every machine gets exactly the versions you reviewed, with their checksums. **Review the lockfile diff** in pull requests, since that is where a surprising new package appears. **Limit install scripts**: pnpm blocks them by default for dependencies unless you approve them, and npm can be told to ignore them (`ignore-scripts`), running only the few builds that you trust. Prefer **fewer, well-maintained dependencies**: before adding one, ask whether a few lines of code or a platform feature would do.',
        '**Vet before you add.** Check that the package really is the one you intend, its **age, maintainers and release history**, weekly downloads, the linked **repository** and whether it is active, its **size** and its own dependencies, whether it publishes with **provenance** (a signed link from the package to its source and build, which npm supports) and its **security score** (OpenSSF Scorecard). Treat very new packages with few downloads that mimic a famous name as suspect. **Scan continuously**: `npm audit`, GitHub Dependabot alerts, or databases such as OSV report known vulnerabilities, and an automated updater (Renovate or Dependabot) proposes upgrades as pull requests that run through your CI.',
        'Be thoughtful about **how fast** you update. Applying every new release at once means that a freshly published malicious version reaches you within minutes. Configure a **cooldown**, a minimum release age of a few days before an update is proposed, so that the community and registries have time to catch bad releases, while letting security fixes through faster. Keep a **software bill of materials (SBOM)** or at least know how to list every dependency, so that when a package is announced as compromised you can find out within minutes whether you use it, and where.',
      ],
      code: [
        {
          lang: 'text',
          file: '.npmrc and renovate.json',
          code: `# .npmrc
ignore-scripts=true            # do not run dependency install scripts by default
engine-strict=true
save-exact=true                # record exact versions, not ranges

# pnpm-workspace.yaml (pnpm): only these packages may run build scripts
# onlyBuiltDependencies: [esbuild, sharp]

# renovate.json: updates arrive as PRs, with a cooldown, grouped and reviewed
{
  "extends": ["config:recommended"],
  "minimumReleaseAge": "3 days",
  "vulnerabilityAlerts": { "minimumReleaseAge": null },
  "packageRules": [{ "matchUpdateTypes": ["minor", "patch"], "groupName": "safe updates" }]
}

# Quick checks before adding a package
#   npm view <name> time maintainers repository dist.unpackedSize
#   npm audit --omit=dev
#   open https://osv.dev/ and https://securityscorecards.dev/`,
        },
      ],
      walkthrough: {
        title: 'Checking an assistant\'s suggested package',
        steps: [
          'An assistant suggests `pnpm add react-super-form-validator` for a form. You do not recognise the name.',
          'Before installing, you run `npm view react-super-form-validator`. It was published two days ago, has one maintainer and no repository link.',
          'You search the registry for the well-known options and find that the real, established library is called differently. The suggested name looks invented.',
          'You check that the package you intended (for example React Hook Form with Zod) exists, has years of releases, thousands of dependants and a linked, active repository.',
          'You install that one, and review the lockfile diff in the pull request to confirm that only expected packages were added, with install scripts disabled.',
          'Renovate will propose later updates with a three-day cooldown, and `npm audit` runs in CI, so a later compromise would be flagged.',
        ],
      },
    },
    {
      heading: 'Third-party scripts and the browser',
      paragraphs: [
        'Scripts you load from another origin, analytics, chat widgets, tag managers, ad scripts and CDN-hosted libraries, run with **full access to your page**: they can read form fields, steal tokens in `localStorage`, and change the DOM. A tag manager is especially risky, since whoever controls it can add any script to your site without a code review. Treat each as a dependency with its own risk, **keep the list short**, review who can edit tag manager containers, and remove the ones nobody owns.',
        'Use the browser\'s tools to limit them. **Subresource Integrity (SRI)** adds an `integrity="sha384-..."` hash and `crossorigin="anonymous"` to a `<script>` or `<link>` tag, and the browser refuses to run the file if its content differs, which protects you if a CDN is compromised. It works only for files that do not change, so pin the version. Better still, **self-host** libraries from your own origin. A **Content Security Policy** restricts which origins may supply scripts at all, and **sandboxed iframes** (`<iframe sandbox>`) isolate widgets that need no access to your page. Load non-essential scripts late, and never put them on pages that handle passwords or payments.',
      ],
      code: [
        {
          lang: 'html',
          file: 'sri.html',
          code: `<!-- SRI: the browser checks the file against the hash before running it -->
<script
  src="https://cdn.example.com/lib@3.2.1/lib.min.js"
  integrity="sha384-oqVuAfXRKap7fdgcCY5uykM6+R9GqQ8K/uxy9rx7HNQlGYl1kPzQho1wx4JwY8wC"
  crossorigin="anonymous"></script>

<!-- A widget that needs no access to your page: sandboxed, with no allow-same-origin -->
<iframe src="https://chat.example.com/widget" sandbox="allow-scripts allow-forms" title="Support chat"></iframe>`,
        },
      ],
    },
    {
      heading: 'Secrets, and securing the pipeline',
      paragraphs: [
        '**Secrets never belong in the repository or the bundle.** That includes API keys, database URLs, signing keys and tokens. Anything in git is in the history forever and in every clone, and anything in the frontend bundle, including `NEXT_PUBLIC_` and `VITE_` variables, is public. Keep secrets in the hosting platform\'s secret store or a secrets manager, inject them at runtime on the server, and commit only a `.env.example` with fake values and a `.gitignore` entry for the real file. Turn on **secret scanning** and **push protection** in your repository host and a pre-commit scanner such as **gitleaks**, so a key is blocked before it reaches the remote. If a secret is ever committed, **assume it is compromised**: **rotate it first**, then clean the history, since a deleted commit can still be fetched.',
        'The **CI pipeline** is a high-value target, because it holds secrets and builds what you ship. Give workflows **least privilege**: set `permissions: contents: read` by default and grant more only per job, and use short-lived credentials via **OpenID Connect** to cloud providers instead of long-lived keys stored as secrets. **Pin third-party actions to a full commit SHA**, since a tag can be moved to malicious code. Be careful with **pull requests from forks**: never run untrusted code with secrets, and avoid `pull_request_target` combined with checking out the PR\'s code, a well-known path to leaking secrets. Protect the main branch, require reviews and signed commits if needed, and restrict who can publish packages, using two-factor authentication and **trusted publishing** with provenance.',
        'Finally, plan for the day it goes wrong. Know how to **list and update** a compromised dependency across all your projects, how to **rotate** every secret quickly, how to **roll back** a deployment, and who to tell. The cost of having a plan is an afternoon, and the value is measured in hours of exposure during a real incident.',
      ],
      callout: {
        tone: 'warn',
        title: 'A leaked secret is a compromised secret',
        body: 'Deleting a key from the latest commit does not remove it from history, forks or caches. Revoke and replace it immediately, then investigate what it could access, and only then tidy the repository.',
      },
    },
    {
      heading: 'Go deeper',
      paragraphs: [
        'The OWASP [npm security cheat sheet](https://cheatsheetseries.owasp.org/cheatsheets/NPM_Security_Cheat_Sheet.html) and [Top Ten](https://owasp.org/www-project-top-ten/) cover the risks, and npm documents [`npm audit`](https://docs.npmjs.com/cli/commands/npm-audit) and [provenance](https://docs.npmjs.com/generating-provenance-statements). Check packages with [OSV](https://osv.dev/) and the [OpenSSF Scorecard](https://securityscorecards.dev/), and read the [pnpm settings](https://pnpm.io/settings) for script control. MDN explains [Subresource Integrity](https://developer.mozilla.org/en-US/docs/Web/Security/Subresource_Integrity), GitHub has a guide to [hardening Actions](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions), and [gitleaks](https://github.com/gitleaks/gitleaks) scans for secrets. [Renovate](https://docs.renovatebot.com/) automates updates.',
      ],
    },
  ],
  takeaways: [
    'A project depends on thousands of packages, and each runs with your privileges at install, build or in the browser.',
    'Typosquatting, dependency confusion, compromised maintainers and install scripts are the main attacks.',
    'Commit the lockfile, install frozen, review lockfile diffs, and limit install scripts.',
    'Vet packages before adding them, especially names suggested by an assistant, and use a cooldown on updates.',
    'Use SRI, self-hosting, CSP and sandboxed iframes to limit third-party scripts.',
    'Keep secrets out of git and bundles, scan for them, rotate leaks, and run CI with least privilege and pinned actions.',
  ],
  recall: [
    {
      prompt: 'What is typosquatting?',
      answer: 'Publishing a malicious package with a name very close to a popular one, hoping that people install it by mistake.',
    },
    {
      prompt: 'Why can install scripts be dangerous?',
      answer: 'A package can run arbitrary code at install time on your machine or CI server, before you have run anything yourself.',
    },
    {
      prompt: 'What does Subresource Integrity do?',
      answer: 'The browser compares the downloaded file with a declared hash and refuses to run it if it differs, which protects against a compromised CDN.',
    },
    {
      prompt: 'What must you do first when a secret is committed?',
      answer: 'Rotate it, treating it as compromised, and only then clean the history, since the secret may already be copied.',
    },
  ],
  exercises: [
    {
      title: 'Harden a project',
      prompt:
        'Review the project below. List at least eight supply-chain or secret-handling problems, the attack each allows and the fix, then write the corrected `.npmrc`, the workflow permissions and the script tag.',
      starter: {
        lang: 'text',
        file: 'project.txt',
        code: `- package.json uses "^" ranges and CI runs "npm install". No lockfile review.
- An assistant suggested "express-validate-all" and it was installed without checking.
- Renovate merges any update the minute it is published.
- .env with a live payment key was committed once and later deleted in a new commit.
- The page loads https://cdn.example.net/lib.js with no integrity attribute and a chat widget with full page access.
- GitHub Actions: "uses: some-org/deploy@v1", permissions not set, the deploy token is a long-lived secret,
  and a workflow on pull_request_target checks out the PR code and runs npm test with secrets available.
- Everyone on the team can publish to the npm scope.`,
      },
      hints: [
        'Which items let untrusted code run with secrets, and which let bad versions arrive fast?',
        'What does deleting a file in a later commit do to the old one?',
        'What can be pinned, restricted or verified in the pipeline?',
      ],
      solution: [
        {
          lang: 'text',
          file: 'answer.txt',
          code: `1. Ranges plus npm install: versions can change silently. Commit the lockfile, use npm ci or pnpm
   --frozen-lockfile, save-exact, and review lockfile diffs.
2. Unvetted assistant package: may be invented or typosquatted. Check npm view, age, maintainers, repo, downloads.
3. Instant auto-merge of updates: a malicious release reaches you in minutes. Add a release-age cooldown, require CI
   and review, and let security fixes through on a faster path.
4. Committed live key: still in history. Rotate the key now, then clean history and enable push protection and gitleaks.
5. Script without SRI: a compromised CDN runs code on every visitor. Add integrity and crossorigin, pin the version,
   or self-host.
6. Chat widget with full access: sandbox the iframe or load it late with a CSP, and keep it off sensitive pages.
7. Unpinned action: pin to a full commit SHA. No permissions set: default to contents: read, grant per job.
   Long-lived deploy token: use OIDC with short-lived credentials.
8. pull_request_target running PR code with secrets: untrusted code can steal the secrets. Use pull_request without
   secrets for untrusted code, or split the privileged step so it never executes PR code.
9. Everyone can publish: restrict publish rights, require 2FA and use trusted publishing with provenance.

.npmrc:  ignore-scripts=true  save-exact=true
workflow:  permissions: { contents: read }   uses: some-org/deploy@<full-commit-sha>
<script src="https://cdn.example.net/lib@3.2.1/lib.min.js" integrity="sha384-..." crossorigin="anonymous"></script>`,
        },
      ],
      explanation:
        'Each item lets code or credentials the team has not reviewed reach the build or the browser. The fixes pin and verify what is installed, add cooldowns and least privilege, and make leaked secrets worthless by rotating them.',
    },
  ],
  lab: {
    module: 'frontend',
    goal: 'A project hardened step by step: lockfile and frozen installs, install scripts restricted, an audit and update policy, SRI on a CDN script, secret scanning with a blocked commit, and a workflow with least privilege and pinned actions.',
    minutes: 70,
    steps: [
      'Audit your project: run `npm audit` or `pnpm audit`, list the five biggest transitive dependency trees with `npm ls --all`, and use `npm view` and OSV on three packages you do not recognise.',
      'Add `.npmrc` with `ignore-scripts` and `save-exact`, switch CI to the frozen install, and add Renovate with a minimum release age. Open a pull request that updates a package and review its lockfile diff.',
      'Install gitleaks as a pre-commit hook, try committing a fake key and see it blocked, then document the rotation steps. Add SRI to one CDN script, and break the hash to see the browser block it.',
      'Harden the GitHub Actions workflow: set `permissions: contents: read`, pin actions to commit SHAs, and replace a stored cloud key with OIDC if you deploy to a cloud. Write a half-page incident plan for a compromised dependency.',
    ],
  },
  quiz: [
    q(
      undefined,
      'What does a frozen-lockfile install in CI guarantee?',
      [
        'The exact reviewed versions are installed',
        'Every package is the newest release',
        'No install scripts are ever run',
        'The bundle is smaller than before',
      ],
      0,
      'It installs only what the lockfile records and fails on a mismatch, so CI builds the same dependency tree that was reviewed, with the same checksums.',
    ),
    q(
      undefined,
      'An assistant suggests a package you have never heard of. What should you do first?',
      [
        'Check it exists and look at its age and repository',
        'Install it and see whether tests pass',
        'Copy its name into the lockfile directly',
        'Run it with elevated permissions to test',
      ],
      0,
      'Assistants sometimes invent package names that attackers then register. A quick look at publish date, maintainers and repository reveals most suspicious packages.',
    ),
    q(
      'Spot the bug',
      'A hacked CDN could run code on every visitor of this page. What would prevent it?',
      [
        'Adding integrity and crossorigin',
        'Moving the script tag up into the head',
        'Renaming the script file to something new',
        'Using a shorter URL for the same script',
      ],
      0,
      'Subresource Integrity makes the browser compare the file with a known hash and refuse it if it changed, so a compromised CDN cannot silently alter it.',
      `<script src="https://cdn.example.net/lib.js"></script>`,
    ),
    q(
      undefined,
      'A live API key was committed and then deleted in the next commit. What is the right response?',
      [
        'Rotate the key, then clean the history',
        'Nothing, because it was deleted',
        'Only add it to the gitignore file',
        'Wait to see if anyone notices',
      ],
      0,
      'The key remains in history and clones, so treat it as compromised. Revoke and replace it first, and only afterwards tidy the repository.',
    ),
    q(
      'Spot the bug',
      'Forked pull requests can steal deployment secrets in this workflow. What is the dangerous combination?',
      [
        'pull_request_target running the PR\'s own code',
        'A job named build and a job named test',
        'Using the ubuntu runner image',
        'Setting a timeout on the job',
      ],
      0,
      'That trigger runs with the base repository\'s secrets, so checking out and executing a contributor\'s code lets them read those secrets.',
      `on: pull_request_target\njobs:\n  test:\n    steps:\n      - uses: actions/checkout@v4\n        with: { ref: \${{ github.event.pull_request.head.sha }} }\n      - run: npm test`,
    ),
    q(
      'Which is better',
      'Dependency updates should arrive without exposing you to a just-published malicious release. What helps?',
      [
        'A minimum release age for updates',
        'Merging every update the instant it appears',
        'Using only wildcard version ranges for packages',
        'Disabling the lockfile entirely for speed',
      ],
      0,
      'A cooldown gives registries and the community time to detect and pull bad releases, while CI and review still check each proposed update.',
    ),
  ],
};
