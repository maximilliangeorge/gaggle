# gaggle

A context history for a project: a git-style graph of the reasoning behind it. Agents record each step of the reasoning as a **node**, and tell the person what they recorded so the person can object: a one-line statement, an optional body, and references to the files it rests on. Branches hold alternative lines of thinking, working documents travel with the graph, and every session starts from the agreed context instead of rereading everything. The point is that documents written across many agent sessions stop contradicting each other.

## Install

```
curl -fsSL https://raw.githubusercontent.com/maximilliangeorge/gaggle/main/install.sh | sh
```

This needs git and [Bun](https://bun.sh). It builds `gaggle` from a source clone in `~/.local/share/gaggle/src`, puts it in `~/.local/bin`, and installs the Claude Code plugin with the agent skills and two hooks. `gaggle update` updates both; `gaggle status` says when an update is available (`GAGGLE_NO_UPDATE_CHECK=1` turns that off).

## Use

In a git repository, ask your agent to "set up gaggle here" (the **setup** skill), or run `gaggle init` yourself. Then:

```
gaggle status                          # branch, head, code, drift, context, open statements
gaggle commit -m "Use one store per project" --body "Why…" --ref src/store.ts
gaggle context --brief                 # the agreed statements on this branch
gaggle branch idea && gaggle commit -m "Try two stores"
gaggle merge idea                      # take the branch in; manual when both sides moved (the merge skill)
gaggle push                            # push the context history onto the `gaggle` git branch
```

`gaggle help` lists every command; every command takes `--json`.

## Does it help?

Yes, when later work depends on something said earlier, also when it has changed since. We compared gaggle with Claude Code's own memory on public benchmarks and on one of our own.

### On public benchmarks

We played three public benchmarks in which facts and rules change over time, each with four kinds of memory. The score is the share of rules followed or questions answered correctly.

| gaggle 0.1.3, played on 2026-12-25 | Without memory | Claude Code's own memory | gaggle | Told everything again |
|---|---|---|---|---|
| [MemoryCode](https://github.com/for-ai/MemoryCode), coding rules that change over many sessions | 1% | 15% | 88% | 98% |
| [StateMemBench](https://huggingface.co/datasets/emmatliu/StateMemBench), exceptions that end and totals whose input changed | 2% | 31% | 65% | 76% |
| [MemProbe](https://github.com/jq-ding/MemProbe), updated facts and false alarms | 9% | 48% | 61% | 74% |

"Told everything again" has no memory at all. Those sessions get what they need in the same message as the question: the rules that hold now on MemoryCode, and the whole earlier conversation on the other two. The column shows how well the model does when nothing had to be remembered, so it is a practical ceiling for a memory.

- **The gains over Claude Code's own memory on MemoryCode and StateMemBench are significant.** On MemoryCode gaggle did better in all 22 histories. On StateMemBench it did better in 49 of 124 histories and worse in 8.
- **The gain on MemProbe is not significant** (p = 0.08). gaggle did better in 9 of 16 groups of histories and worse in 4.
- **Rules that had changed** were followed 89% of the time with gaggle and 10% with Claude Code's own memory, on MemoryCode.
- **The likely reason is how often sessions record.** Claude Code's own memory stayed unchanged in 77% of the sessions that were there to learn from, and gaggle's context history in 16%.

How we played them:

- We improved gaggle on one part of each benchmark, fixed the version, and then played the other part once. The table shows that other part. We had written down the measures and the bar for success before: a significant gain on at least two of the three and no significant loss.
- The tests are two-sided paired permutation tests, with Holm's correction for three tests.
- All sessions ran Claude Haiku 5.5 in Claude Code 2.1.354. We have not tested other models.
- Both memories were told in every session to read their memory and to record what later sessions need.
- Claude Code can also save memories in a pass after a turn. We have not checked whether that pass ran in this setup.
- gaggle cost 2.9 times as much as Claude Code's own memory: $27 against $9 for the whole run.
- The scores cannot be compared with published ones. We used other models, played the histories as Claude Code sessions, and corrected MemoryCode's scorer.

We also played 27 coding tasks from [sde-bench](https://github.com/hindsightai/hindsight-datasets), three times each. Each task depends on a fact that was only said in an earlier chat. We had used these tasks while improving gaggle, so they are weaker evidence.

| Tasks solved at the first try, of 81 | Without memory | Claude Code's own memory | gaggle 0.1.3 |
|---|---|---|---|
| Sessions told to use their memory and record | 5 | 64 | 71 |
| Sessions not told | | 6 | 67 |

### On our own benchmark

Fresh agent sessions work through a made-up project one task at a time. In passing, the person says things that a later task needs. The table counts how often the later work gets them right.

<!-- results:start -->
|                                  | Without memory | Claude Code's own memory | gaggle ea0f26c |
|----------------------------------|----------------|--------------------------|----------------|
| Needs something said earlier     | 15/96, 16%     | 23/96, 24%               | 84/96, 88%     |
| The same, told again in the task | 94/96, 98%     | 96/96, 100%              | 96/96, 100%    |
| Needs no memory                  | 24/28, 86%     | 25/28, 89%               | 22/28, 79%     |

Checks passed over 30 sessions in a made-up project. A session that asked a justified question before doing the task is left out of the count. Model claude-haiku-5-5, gaggle played on 2026-12-25.
<!-- results:end -->

The first row is the one that needs a memory. In the second row the same facts are told again in the task, which shows that the tasks can be done. Each column is two runs through all sessions, so small differences can be chance. The tests are ours and not public, because they hold the answers.

## Ways of working

A gaggle branch is separate from a git branch: switching one never moves the other. That leaves several ways to organise work.

### Example 1: One line of reasoning

The default. Every session records on the gaggle branch `main`. Something not yet agreed is recorded as a statement with the label `open`, and a later node that supersedes it settles it.

```
gaggle commit -m "Drift is listed by file" --label open
gaggle context --label open --brief    # what is still not agreed
```

### Example 2: No code

Explore reasoning paths without disturbing what is agreed by giving each a dedicated gaggle branch. Working documents have their own content on each branch, so a design document can be rewritten there while `main` keeps its version.

```
gaggle branch flat-store               # the worktree moves onto it
gaggle commit -m "Keep the store in one file"
gaggle diff main flat-store            # statements on one branch and not the other
gaggle checkout main                   # back, with main's documents
```

### Example 3: Paired worktrees

When the alternative needs code too, give it a git worktree with a git branch and a gaggle branch of the same name. The worktree keeps the pair together, since it has one git branch, one gaggle branch and its own working documents. The pairing is a convention; gaggle does not enforce it.

```
git worktree add -b try-x ../project-try-x
cd ../project-try-x
gaggle branch try-x                    # a new worktree starts on main, so make the pair
```

In a single checkout the pair comes apart on `git switch`, which leaves the gaggle branch where it was. `gaggle status` says so when the git branch and the gaggle branch each have a namesake of the other kind and the names differ.

To take the exploration in, merge both, from the main checkout:

```
git merge try-x
gaggle merge try-x
```

When `main` has no nodes of its own since the split, `gaggle merge` moves it on to the branch and makes no merge node. Otherwise the merge is manual: every statement from both sides is kept or superseded. Afterwards remove the worktree and the git branch, and keep the gaggle branch as the record of what was tried:

```
git worktree remove ../project-try-x && git branch -d try-x
```

An exploration that is dropped is cleaned up the same way, without the merges. Its statements stay reachable on the gaggle branch, and `gaggle cherry-pick <node>` copies one finding from it to `main`.

### Example 4: Parallel agents

Give each agent a worktree and a gaggle branch of its own, as above. All worktrees share one context history, but an agent sees only the path of its own branch, so the agents do not sway each other. Compare the results with `gaggle diff <a> <b>` and merge the one that holds, or both.

### Example 5: Backtracking

To start again from before a decision, move to the earlier node and branch from there. Nothing is deleted: the first attempt stays on its own branch.

```
gaggle checkout a1b2
gaggle branch second-try
```

## Conventions

How gaggle works is the same in every project. What is worth recording, how a statement is worded and read, and when statements are grouped are the project's own **conventions**, in one file: `.gaggle/files/conventions.md`. Agents read it at the start of a session and follow it.

Setup puts gaggle's [defaults](skills/gaggle/conventions.md) there. From then on the file changes only when you change it: `gaggle update` leaves it alone, so an update never changes the rules under a project or asks you to rework old statements.

- **Change a rule** by telling your agent ("statements may hold several facts when they always change together"). It edits the file and records what changed and why.
- **Try other rules** on a gaggle branch. Each branch has its own file, and `gaggle checkout main` brings yours back.
- **Use somebody else's rules** by putting their file in place of yours. It tells your agents what to do, so read it first, as you would somebody else's `CLAUDE.md`. The first line says where a set comes from.
- **After an update,** ask your agent what is new in gaggle's defaults, and take what you like.

A project without the file follows the defaults that come with the installed gaggle.

What you write in `CLAUDE.md`, `AGENTS.md` or another file of instructions for your agents always wins, over the conventions and over gaggle's own skills. For example: "Ask me before you record anything in the context history." Name gaggle or the context history in such a rule, since that is what your agents look for.

## Skills

The plugin ships eight skills: **gaggle** (recording and reading), **report** (a prose summary for people; agents work from the context history itself), **digest** (folding a part of a long graph into one node), **merge**, **drift-review** (settling references whose files changed), **setup** and **retrofit** (seeding an empty graph from a project's existing docs) and **restate** (bringing older statements in line with the project's conventions), plus two hooks: one prints `gaggle status` when a session starts and names the project's conventions, or names `gaggle init` in a clone that has not pulled the context history yet, the other reports stale summaries.

## Develop

```
bun install
bun test            # the full suite, against real temporary git repositories
bun run typecheck
bun run gaggle …    # run from source
```

The design, the spec and the vocabulary live in this project's own context history, not in git. After cloning, `gaggle init` pulls it: the design and the spec appear as working documents in `.gaggle/files/`, and `gaggle corpus vocabulary` lists the terms. [docs/](docs/) is a generated copy for reading here; `bun run docs` rewrites it before a push.

## A readable copy in git

Working documents and digests live in the context history, so someone browsing a repository without gaggle sees none of them. A project can keep a generated copy in git for those readers. This is optional, and gaggle has no command for it, because how the copy is made differs from project to project:

- **The material** is already readable: the working documents in `.gaggle/files/`, and every command's `--json`.
- **The recipe** is one command the project owns that writes the copy: a script, a site build, or an agent step.
- **The trigger** is whatever runs the recipe: a person, a line in the project's instructions for agents, a git hook, or CI.

The **setup** skill offers to write a recipe that fits the project. This repository's own is [scripts/docs.ts](scripts/docs.ts), run with `bun run docs` before each push.
