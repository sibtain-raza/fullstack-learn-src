import type { LessonSource } from '../../types';
import { q } from '../dsl';

export const terminalGit: LessonSource = {
  id: 'terminal-git',
  title: 'The terminal and Git workflow',
  level: 'Beginner',
  summary:
    'The two tools every backend job assumes. A shell you can use to inspect a running system, and a model of Git precise enough that you can predict what each command will do.',
  objectives: [
    'Combine shell commands with pipes, and read exit codes and environment variables',
    'Explain commits, branches and HEAD as a graph, and predict what a merge does',
    'Undo mistakes with the right tool: restore, revert or reset',
  ],
  sections: [
    {
      heading: 'The shell is where backends are operated',
      paragraphs: [
        'Frontend work can stay inside an editor and a browser. Backend work cannot: servers have no screen, logs are files or streams, and the build, the database client and the deploy tools are all commands. You do not need to be a shell expert, but you do need to be comfortable enough that the terminal is where you look first.',
        'The idea that makes the shell powerful is small: every command reads text and writes text, and the pipe `|` connects one command\'s output to the next command\'s input. So you do not need a tool that "counts errors per endpoint in a log". You need `grep` to filter lines, `cut` or `awk` to pick a column, `sort` to group them and `uniq -c` to count. Learn six or seven of these well and you can answer most questions about a running system without writing a program.',
        'Three more things come up constantly. **Exit codes**: every command finishes with a number, where 0 means success and anything else means failure. `&&` runs the next command only if the previous one succeeded, which is how build scripts and CI stop at the first error. **Environment variables**: named values a process inherits from the shell that started it. This is the standard way to give a server its configuration and secrets (`DATABASE_URL`, `SPRING_PROFILES_ACTIVE`) without writing them in code. **Standard output and standard error**: two separate streams. `>` redirects the first to a file and `2>&1` sends errors to the same place.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `# Which endpoints produce the most 500s?  (log line: "... GET /orders/7 500 12ms")
grep " 500 " app.log | awk '{ print $3 }' | sort | uniq -c | sort -rn | head -5

# Follow a log live, showing only errors
tail -f app.log | grep --line-buffered ERROR

# Build, and start the app only if the build succeeded
mvn -q package && java -jar target/app.jar

# Give one command an environment variable
SERVER_PORT=9090 java -jar target/app.jar

echo $?          # exit code of the last command: 0 = success`,
        },
      ],
    },
    {
      heading: 'Git is a graph of snapshots',
      paragraphs: [
        'Most Git confusion comes from memorising commands without a picture of what they act on. The picture is this. A **commit** is a snapshot of every tracked file, plus a message, plus a pointer to the commit it was made from (its parent). Commits never change. Because each points to its parent, the history is a graph you can walk backwards.',
        'A **branch** is not a copy of the code. It is a name that points at one commit, about forty bytes on disk. Making a commit on a branch moves that name forward to the new commit. **HEAD** is a pointer to the branch you currently have checked out, which is how Git knows which name to move.',
        'Between your files and a commit sits the **staging area** (also called the index). `git add` copies the current content of a file into it, and `git commit` turns exactly what is staged into a commit. That is why you can change five files and commit only two, and why a file you edited again after `git add` is committed in its earlier state.',
      ],
      walkthrough: {
        title: 'A feature branch, pointer by pointer',
        steps: [
          '`main` points at commit **C2**, and HEAD points at `main`.',
          '`git switch -c feature/greeting` creates a new name, `feature/greeting`, also pointing at **C2**, and moves HEAD to it. No files change and nothing is copied.',
          'You edit, `git add`, `git commit`. A new commit **C3** is created with parent C2. The current branch, `feature/greeting`, moves to C3. `main` still points at C2.',
          'A teammate\'s work lands on `main` as **C4** (parent C2). The history now forks: C3 and C4 share the parent C2.',
          '`git switch main` then `git merge feature/greeting`. Git combines the changes made on both sides since C2 and creates a **merge commit C5** with two parents, C4 and C3. `main` moves to C5.',
          '`git branch -d feature/greeting` deletes the name. Commit C3 is still there, reachable through C5. Deleting a merged branch loses nothing.',
        ],
      },
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `git log --oneline --graph --all
# *   c5f1a2e (HEAD -> main) Merge branch 'feature/greeting'
# |\\
# | * 9b3d7c1 Add greeting            <- C3
# * | 4e8a6f0 Update README           <- C4
# |/
# * 1a2b3c4 Add .gitignore            <- C2
# * 0f9e8d7 Add README`,
        },
      ],
    },
    {
      heading: 'Merge, fast-forward and rebase',
      paragraphs: [
        'When you merge a branch, one of two things happens. If the target branch has not moved since you branched off, Git just slides its pointer forward to your latest commit. This is a **fast-forward**: no new commit is made, because there is nothing to combine. If both sides have new commits, Git makes a merge commit with two parents, as in the walkthrough. `git merge --no-ff` forces a merge commit even when a fast-forward is possible, which some teams prefer because it keeps the feature visible as a unit in the history.',
        'A **conflict** occurs when both sides changed the same lines. Git stops and writes both versions into the file between `<<<<<<<`, `=======` and `>>>>>>>` markers. You edit the file to what it should be, `git add` it, and finish the merge with `git commit`. A conflict is not an error. It is Git declining to guess.',
        '**Rebase** is the alternative to merging. `git rebase main` takes the commits on your branch and re-creates them, one by one, on top of the latest `main`. The result is a straight line with no merge commit. The catch is in the word "re-creates": they are new commits with new ids. If anyone else already has the old ones, their history and yours now disagree. The rule that keeps you safe is simple: rebase commits that exist only on your machine or your own unshared branch, and never rebase a branch other people are working on.',
      ],
      callout: {
        tone: 'warn',
        title: 'Force pushing a shared branch destroys work',
        body: '`git push --force` replaces the remote branch with yours, discarding commits you do not have. On your own feature branch after a rebase, use `--force-with-lease`, which refuses if someone else pushed in the meantime. On `main`, never.',
      },
    },
    {
      heading: 'Undoing things',
      paragraphs: [
        'There are three different "undo" situations, and using the wrong command for one of them is how work gets lost.',
        '**You changed a file and want the last committed version back.** `git restore file` discards the edit. `git restore --staged file` takes it out of the staging area but keeps your edit. Nothing in history is touched.',
        '**A bad commit is already pushed and shared.** Use `git revert <commit>`. It creates a new commit that applies the opposite change. History only moves forward, so nobody else\'s copy breaks. This is the correct way to undo anything on `main`.',
        '**The last few commits exist only on your machine and you want to redo them.** `git reset --soft HEAD~1` removes the last commit but keeps its changes staged, ready to commit again differently. `git reset --hard` also throws the changes away, which is the one common command that can destroy uncommitted work. If you reset too far, `git reflog` lists every position HEAD has been in, and you can go back to it: commits are very hard to lose for good, uncommitted edits are easy to lose.',
      ],
      code: [
        {
          lang: 'bash',
          file: 'terminal',
          code: `git status                      # always first: what state am I in?
git diff                        # unstaged changes
git diff --staged               # what the next commit will contain

git restore src/App.java        # throw away my edit to one file
git revert 9b3d7c1              # undo a shared commit with a new commit
git reset --soft HEAD~1         # un-commit, keep the changes staged
git reflog                      # find a commit I thought I lost`,
        },
      ],
    },
    {
      heading: 'What belongs in a repository',
      paragraphs: [
        'A repository should hold what a person wrote and nothing a tool can regenerate. Build output (`target/`, `build/`), dependencies, IDE folders and logs are listed in `.gitignore` so they never get committed. Each pattern is one line: `target/` ignores a directory, `*.log` ignores by extension. A `.gitignore` only affects files that are not tracked yet. If a file was already committed, ignoring it later changes nothing until you remove it from the index with `git rm --cached`.',
        '**Secrets never go in a repository.** Not in a private one, not "temporarily". Git keeps history, so a password committed and then deleted is still in every clone. Configuration that differs between environments comes from environment variables, which is the reason the first section introduced them. If a secret is ever committed, treat it as leaked: rotate it first, clean the history second.',
        'Finally, commit in small steps with messages that say why. A commit that does one thing can be reviewed, reverted and understood. "Fix null check when order has no items" is useful in a year. "updates" is not.',
      ],
    },
  ],
  takeaways: [
    'Pipes combine small commands; exit code 0 means success and `&&` stops at the first failure.',
    'A commit is an unchangeable snapshot with a parent; a branch is a movable name for one commit.',
    'Merging either fast-forwards the pointer or creates a commit with two parents.',
    'Rebase rewrites commits, so use it only on work nobody else has.',
    'Undo shared history with `revert`; use `reset` only for local commits.',
    'Build output and secrets never belong in a repository.',
  ],
  exercises: [
    {
      title: 'Predict the graph',
      prompt:
        'Start from an empty repository on `main`. The commands below run in order (each `commit` records one new commit). Draw the commit graph at the end. Then answer: how many commits exist, which have two parents, and what does `main` point at? Would the merge have been a fast-forward without the commit marked (*)?',
      starter: {
        lang: 'bash',
        file: 'commands.sh',
        code: `git commit -m "A"
git commit -m "B"
git switch -c feature
git commit -m "C"
git commit -m "D"
git switch main
git commit -m "E"        # (*)
git merge feature`,
      },
      hints: [
        'When `feature` is created, which commit do both `main` and `feature` point at?',
        'After the commit marked (*), `main` and `feature` have each moved on from B. Can a pointer simply slide forward?',
        'A merge that cannot fast-forward creates one more commit.',
      ],
      solution: [
        {
          lang: 'text',
          file: 'graph.txt',
          code: `A --- B --- E --------- M   <- main (HEAD)
       \\               /
        C --- D ------      <- feature

6 commits: A, B, C, D, E and the merge commit M.
Only M has two parents (E and D).
main points at M. feature still points at D.

Without E, main would still be at B, an ancestor of D,
so Git would fast-forward main to D and create no merge commit (5 commits).`,
        },
      ],
      explanation:
        'A fast-forward is possible only when the branch being merged into has not moved since the fork. E moves `main`, so the two histories must be combined in a new commit with two parents.',
    },
  ],
  lab: {
    module: 'core',
    goal: 'A shell script of Git commands builds a small repository whose history has a feature branch, a real merge commit and working ignore rules.',
    minutes: 30,
    steps: [
      'Run `./lab terminal-git`. The tests run your script in an empty temporary folder and then inspect the repository it leaves behind.',
      'Open `workflow.sh` (it sits next to the Java labs, in `core/src/main/java/labs/terminal_git/`). It receives the folder as `$1`. Each TODO names one outcome the tests check.',
      'Work through the TODOs in order. Try each command by hand in a scratch folder first, then add it to the script.',
      'The merge must produce a merge commit, so `main` needs a commit of its own after the branch is created.',
      'When the tests pass, run `git log --oneline --graph --all` in a folder you ran the script on, and match it to the walkthrough.',
    ],
  },
  quiz: [
    q(
      'Predict the output',
      'The log has 40 lines containing " 500 ", of which 25 are for `/orders` and 15 for `/users`. What is the first line this prints?',
      ['40 /orders', '25 /orders', '15 /users', '/orders 25'],
      1,
      '`uniq -c` prefixes each distinct value with its count, `sort -rn` puts the largest count first, and `head -1` keeps that line: `25 /orders`.',
      `grep " 500 " app.log | awk '{ print $3 }' | sort | uniq -c | sort -rn | head -1`,
    ),
    q(
      undefined,
      'What is a Git branch?',
      [
        'A full copy of the project files',
        'A movable name for one commit',
        'A list of the files that changed',
        'A folder inside the .git folder',
      ],
      1,
      'A branch is a small pointer to a commit. Committing moves the current branch forward; creating a branch copies nothing.',
    ),
    q(
      'Which is better',
      'A commit that broke checkout was pushed to `main` an hour ago, and teammates have pulled it. How should you undo it?',
      [
        '`git reset --hard` and force push',
        '`git rebase` to drop the commit',
        '`git revert` the bad commit',
        '`git restore` the changed files',
      ],
      2,
      '`revert` adds a new commit that reverses the change, so everyone\'s history stays valid. Reset and rebase rewrite shared history and break every other clone.',
    ),
    q(
      'Spot the bug',
      'A developer wants to stop tracking a secrets file that was committed last week. After these commands `git status` is clean, but the file is still in the repository. Why?',
      [
        'Ignore rules skip tracked files',
        'The pattern needs a leading slash',
        'The commit message is too short',
        'Ignore files must not be committed',
      ],
      0,
      '`.gitignore` only stops untracked files from being added. An already-tracked file stays tracked until `git rm --cached` removes it from the index. And since it is in history, the secret must be rotated.',
      `echo "secrets.properties" >> .gitignore
git add .gitignore
git commit -m "Ignore secrets"`,
    ),
    q(
      undefined,
      '`main` has not changed since you created your branch. What does `git merge` do when you merge the branch into `main`?',
      [
        'Creates a commit with two parents',
        'Rewrites your commits onto main',
        'Reports a conflict for each file',
        'Moves main forward, no new commit',
      ],
      3,
      'This is a fast-forward: `main` is an ancestor of your branch, so its pointer simply slides forward. A merge commit is only needed when both sides have new commits.',
    ),
  ],
  recall: [
    {
      prompt: 'Describe what a commit, a branch and HEAD are, and what changes when you run `git commit`.',
      answer:
        'A commit is an unchangeable snapshot of the tracked files with a pointer to its parent. A branch is a name pointing at one commit. HEAD points at the current branch. `git commit` creates a new commit from the staging area, whose parent is the current commit, and moves the current branch to it.',
    },
    {
      prompt: 'When is a merge a fast-forward, when does it create a merge commit, and why is rebasing a shared branch dangerous?',
      answer:
        'Fast-forward when the target branch has no commits of its own since the fork: its pointer slides forward. A merge commit with two parents when both sides have new commits. Rebase re-creates commits with new ids, so anyone who has the old commits now has a history that disagrees with yours.',
    },
    {
      prompt: 'Give the right undo command for each: an unwanted edit to a file, a bad commit already pushed to `main`, a local commit you want to redo.',
      answer:
        '`git restore file` for the edit. `git revert <commit>` for the pushed commit, because it adds a new commit and keeps history valid for everyone. `git reset --soft HEAD~1` for the local commit, which removes it and keeps the changes staged.',
    },
  ],
};
