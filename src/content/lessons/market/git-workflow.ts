import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const gitWorkflow: LessonSource = {
  id: 'mk-git-workflow',
  title: 'Git as a safety net: branches, merges, conflicts, bisect and hooks for a team shipping a marketplace',
  level: 'Beginner',
  summary:
    'Use version control the way a team does: small branches and pull requests, merges that conflict only where people really disagree, git bisect to find the commit that broke the build in five steps among thirty-two, revert instead of rewriting published history, and a hook that refuses to commit a secret. Every claim is demonstrated by a test that runs real git.',
  objectives: [
    'Explain commits, branches and merges as a graph of snapshots, and what a conflict means',
    'Choose between merge, rebase and revert, and say which are safe on shared branches',
    'Use git bisect to find the commit that introduced a bug, and automate it with a script',
    'Use hooks, .gitignore and repository hosting settings to keep secrets and broken code out',
  ],
  sections: [
    {
      heading: 'History as a graph you can trust',
      paragraphs: [
        'Version control answers three questions a team asks every day: what changed, who changed it and why, and how do I go back. Git stores a project as a graph of **commits**. Each commit is a complete snapshot of the files, a message, an author, and a pointer to its parent. A **branch** is only a movable label on a commit, which is why creating one is instant and free. `main` is the line the team deploys from; a **feature branch** such as `feature/discount` is where one change is built without disturbing anyone else.',
        'The unit of collaboration is the **pull request**: a request to merge one branch into another, on a repository host such as GitHub, with a diff, a discussion, automatic checks (the CI pipeline from Phase 11) and an approval rule. The habits that make it work are small and boring. Keep branches short-lived, because a branch that lives for two weeks accumulates two weeks of other people\'s changes to merge against. Keep commits focused, with a message that says why, because the person debugging in a year (often you) reads messages, not diffs. Protect `main`: require a passing pipeline and a review, and forbid force-pushes, so the history everyone builds on cannot be rewritten under them.',
        'A commit in git is identified by a hash of its content and its parents. That has a consequence: **you cannot change a commit, only make a new one**. "Amending" or "rebasing" creates new commits with new hashes and moves the label. That is harmless on a branch only you have, and harmful on a branch others have already pulled, because their history now disagrees with yours. The rule that follows is the most important one in this lesson: **never rewrite history that others have**. To undo a published change, add a new commit that reverses it.',
      ],
    },
    {
      heading: 'Merges, conflicts and the tests that prove them',
      paragraphs: [
        'The package `internal/gitdemo` has tests that create a temporary repository and run real git commands, so what the lesson says here was observed. First, **two branches editing different lines merge without help**: one changed `a=1` to `a=10`, the other changed `c=3` to `c=30`, and the merge produced `a=10`, `b=2`, `c=30` with no questions. Git compares each branch with their common ancestor and applies both sets of changes when they do not overlap.',
        'Second, **two branches editing the same line conflict**. One branch changed `price=100` to `price=90` and the other changed it to `price=110`. Git cannot know which price is right, so it stops, reports `CONFLICT`, and writes both versions into the file between the markers `<<<<<<<`, `=======` and `>>>>>>>`. Only a human who knows the business can choose. The test then ran `git merge --abort` and checked that the working tree was clean again, which is your escape hatch when a merge goes badly. After choosing, you delete the markers, `git add` the file and commit.',
        'Conflicts are a symptom, not a disaster. Most come from long-lived branches and from two people changing the same function for different reasons. Reduce them by merging `main` into your branch often, by keeping files and functions small, and by agreeing who owns what. A conflict in a generated file (a lock file, a compiled output) usually means the file should not be in the repository, or should be regenerated rather than merged by hand.',
        '**Merge** joins two lines and keeps the true shape of history, including the merge commit. **Rebase** replays your commits on top of the latest `main`, giving a straight line but rewriting your commits; use it on your own unpublished branch to tidy up, never on a shared one. **Squash merge** collapses a branch into one commit on `main`, which keeps `main` readable when branches contain noisy work-in-progress commits. Teams choose one convention and write it down; the cost of mixing them is confusing history.',
      ],
      walkthrough: {
        title: 'Shipping a discount feature safely',
        steps: [
          'Create a branch from an up-to-date `main` with `git switch -c feature/discount`. Make small commits with messages that say why, for example "Apply seller discount before tax so totals match invoices".',
          'Push the branch and open a pull request. The CI pipeline runs the full checks; a teammate reviews the diff and asks for a test of the zero-discount case, which you add as one more commit.',
          'Meanwhile someone merged a change to the same price function. You merge `main` into your branch, git reports a conflict on one line, you read both intents, combine them, run the tests and commit the resolution.',
          'The pipeline is green and the review is approved, so the pull request is squash-merged into `main`. The branch is deleted. The deploy pipeline builds the commit-tagged image.',
          'A week later the discount turns out to double-count on refunds. You do not rewrite `main`: you run `git revert` on the squash commit, push the new commit, and ship the fix while you investigate on a new branch.',
        ],
      },
    },
    {
      heading: 'Bisect, revert and hooks',
      paragraphs: [
        'The most underused git command is **bisect**. A test that passed last month fails today and forty commits landed in between. Instead of reading them, mark one good and one bad commit and let git do a **binary search**: it checks out the middle, you say good or bad, and it halves the range. With a script that exits 0 for good and non-zero for bad, `git bisect run` does the whole search unattended. Our test built 32 commits where the price function broke at commit 21. Bisect named commit #21 as the first bad one in **5 steps**, which is log base 2 of 32. With 1,000 commits it needs about 10. This works best when commits are small and each one builds, which is another reason for the habits above.',
        '**Revert** is the safe undo. The test committed a good file, then a bad one, then ran `git revert`: history grew from two commits to three, the file returned to its good content, and nothing was rewritten. A teammate who already pulled the bad commit simply pulls the revert. Contrast with `git reset --hard` followed by a force-push, which makes their history diverge from yours and is how work gets lost.',
        '**Hooks** are scripts git runs at certain points. A `pre-commit` hook can refuse a commit that breaks a rule. Our test installed one that rejects any staged file ending in `.env`, then tried to commit one with `DATABASE_URL=postgres://secret`; git printed `refusing to commit a .env file` and the commit did not happen. Hooks live in `.git/hooks` and are not shared by cloning, so teams distribute them with a tool or set `core.hooksPath` to a directory in the repository; and because a developer can skip a hook, **the same check must also run in CI**, where it cannot be skipped.',
        'Finally, secrets and generated files. Put `.env`, build outputs, editor folders and local databases in `.gitignore` from day one. Never commit a secret: removing it in a later commit does **not** remove it from history, and anyone with the repository can read it. If it happens, **rotate the secret first** (assume it is public), then clean the history if you must. Add a secret scanner to CI and to the repository host\'s push protection, because the cheapest leak to fix is the one that never lands.',
      ],
      callout: {
        tone: 'warn',
        title: 'Rewriting shared history',
        body: 'git push --force on a shared branch can erase other people\'s commits. If you must update a rebased branch of your own, use --force-with-lease, which refuses when someone else has pushed since you last looked.',
      },
    },
  ],
  takeaways: [
    'A commit is an immutable snapshot with a parent; a branch is a movable label, which is why branching is cheap.',
    'Never rewrite history others have: undo a published change with git revert, which adds a commit instead of erasing one.',
    'Different-line edits merge automatically; same-line edits conflict and need a human, and git merge --abort returns you to a clean tree.',
    'git bisect binary-searches history: it found the first bad commit among 32 in 5 steps, and about 10 steps would cover 1,000.',
    'Hooks and .gitignore keep secrets out locally, CI repeats the check where it cannot be skipped, and a leaked secret must be rotated first.',
  ],
  recall: [
    {
      prompt: 'Why is it safe to create a branch for every small change?',
      answer: 'A branch is only a label pointing at a commit, so it costs nothing to create or delete.',
    },
    {
      prompt: 'Why should you never rebase or force-push a shared branch?',
      answer: 'Rewriting creates new commits with new hashes, so teammates\' histories no longer match yours and their work can be lost or duplicated.',
    },
    {
      prompt: 'How many steps does git bisect need for 32 commits and why?',
      answer: 'About five, because each test halves the range and log2(32) is 5.',
    },
    {
      prompt: 'Why does a pre-commit hook not replace a CI check?',
      answer: 'A developer can skip or lack a local hook, while CI runs for every pull request and cannot be bypassed.',
    },
  ],
  exercises: [
    {
      title: 'Add a hook that blocks large files',
      prompt:
        'Add a test to `internal/gitdemo` that installs a `pre-commit` hook refusing any staged file larger than 100 KB, then commits a 10 KB file (allowed) and a 200 KB file (refused with a clear message). Make sure the refused commit leaves the repository with only the first commit.',
      hints: [
        'Use `git diff --cached --name-only` to list staged files and `wc -c` to measure each one.',
        'The hook must exit non-zero to stop the commit and print why.',
        'After the refused commit, check `git rev-list --count HEAD` equals 1.',
      ],
      solution: [
        {
          lang: 'go',
          file: 'internal/gitdemo/gitdemo_test.go',
          code: `func TestAHookCanRefuseALargeFile(t *testing.T) {
	r := newRepo(t)
	hook := "#!/bin/sh\\nfor f in $(git diff --cached --name-only); do\\n  size=$(wc -c < \\"$f\\")\\n  if [ \\"$size\\" -gt 102400 ]; then echo \\"refusing $f: $size bytes is over 100 KB\\"; exit 1; fi\\ndone\\n"
	r.write(".git/hooks/pre-commit", hook)
	r.write("small.bin", strings.Repeat("x", 10*1024))
	r.git("add", "-A")
	r.git("commit", "-q", "-m", "small is fine")
	r.write("big.bin", strings.Repeat("x", 200*1024))
	r.git("add", "-A")
	out, err := r.try("commit", "-q", "-m", "too big")
	if err == nil || !strings.Contains(out, "refusing big.bin") {
		t.Fatalf("the hook should have refused: %v %s", err, out)
	}
	if n := r.git("rev-list", "--count", "HEAD"); n != "1" {
		t.Fatalf("%s commits, want 1", n)
	}
}`,
        },
      ],
      explanation:
        'A hook turns a team rule into something the tool enforces. Because it can be skipped, the same limit should also be checked in CI.',
    },
  ],
  lab: {
    module: 'market',
    goal: 'A set of Go tests that drive real git in a temporary repository to demonstrate an automatic merge, a same-line conflict and its abort, a bisect that finds a planted bad commit in about five steps among 32, a revert that preserves history, and a pre-commit hook that refuses a committed secret file.',
    minutes: 60,
    steps: [
      'Write a helper that creates a temporary repository with a fixed identity and runs git commands, failing the test on error.',
      'Write the merge tests: different lines merge cleanly; the same line conflicts with the three markers, and `merge --abort` leaves a clean tree.',
      'Create 32 commits where a price script breaks at commit 21, write a check script, and run `git bisect run`; assert the first bad commit and that it took at most six steps.',
      'Write the revert test and the pre-commit hook test; then set up branch protection and a secret scanner on your real repository host.',
    ],
  },
  quiz: [
    q(
      undefined,
      'A bad commit is already on the shared main branch. What is the safest way to undo it?',
      [
        'Run git revert, which adds a new commit that reverses the change',
        'Run git reset --hard and then force-push the result to the branch',
        'Delete the main branch and recreate it from an older known commit',
        'Rebase the main branch so that the bad commit is dropped from it',
      ],
      0,
      'Revert adds a commit and rewrites nothing, so everyone who already pulled the bad commit just pulls the fix.',
    ),
    q(
      undefined,
      'Two branches both changed the same line of price.txt. What does git do when they are merged?',
      [
        'It stops with a conflict and writes both versions between markers in the file',
        'It keeps the version from the branch that was created first and discards the other',
        'It keeps the version from the newest commit and discards the other without telling you',
        'It merges the two values together into one line by adding the numbers up for you',
      ],
      0,
      'Git cannot judge which edit is right, so it marks the conflict and waits for a person to decide.',
    ),
    q(
      undefined,
      'There are 1,000 commits between a good state and a bad one. About how many steps does git bisect need?',
      [
        'About ten, because each step halves the range of commits left to test',
        'About five hundred, because it has to test every second commit in turn',
        'About one thousand, because every commit has to be checked at least once',
        'About one hundred, because it tests one commit in every ten by default',
      ],
      0,
      'Binary search halves the range at each step, and log2(1000) is just under 10.',
    ),
    q(
      'Predict the output',
      'What happens when the last command runs?',
      [
        'The commit is refused with a message and the history is unchanged',
        'The commit succeeds because .env files are only checked on a push',
        'The commit succeeds and the hook deletes the file from the commit',
        'The commit is refused, and the hook has already removed the file',
      ],
      0,
      'The hook exits non-zero when it sees a staged file ending in .env, and git aborts the commit before creating it.',
      `# .git/hooks/pre-commit
#!/bin/sh
if git diff --cached --name-only | grep -q '\\.env$'; then
  echo 'refusing to commit a .env file'; exit 1
fi

$ git add -f .env
$ git commit -m "add config"`,
    ),
    q(
      undefined,
      'A database password was committed and pushed, then removed in the next commit. What should you do first?',
      [
        'Rotate the password, because it remains readable in the repository history',
        'Nothing, because the removal commit has already hidden it from other people',
        'Force-push so that the history looks clean, and keep using the same password',
        'Make the repository private and keep the same password, as the history is hidden',
      ],
      0,
      'Anyone with the repository can read old commits. Assume the secret is public and replace it before anything else.',
    ),
    q(
      undefined,
      'Why should a feature branch be short-lived?',
      [
        'A long-lived branch collects many conflicting changes from other people',
        'Git deletes branches automatically that are older than one week at most',
        'A branch becomes slower to switch to as the days since its creation grow',
        'Pull requests cannot be opened from a branch that is more than a day old',
      ],
      0,
      'The longer a branch lives, the more of main changes underneath it, and the larger and more painful its merge becomes.',
    ),
  ],
};
