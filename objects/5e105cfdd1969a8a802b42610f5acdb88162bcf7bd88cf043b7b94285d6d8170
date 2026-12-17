---
status: accepted
---

# The store lives on a dedicated git branch

In a git project, the store is saved on its own git branch, which shares no history with the code. We chose this because the graph must not change when the code branch is switched, yet should still clone and push with the project.

The graph itself sits in the repository's shared git folder, `.git/gaggle/`, which every worktree sees. Each worktree has its own `.gaggle/` folder holding only its head and its working documents. Saving writes the graph onto the branch with git's low-level commands, without checking the branch out. After a clone, the tool fetches the branch and unpacks it into `.git/gaggle/`.

## Considered Options

- **Committed on the code branches.** Rejected: a code checkout swaps the store, so nodes made on one code branch vanish on another and the head can point at a node that is not on disk.
- **The branch checked out at `.gaggle/`.** This was the first version of this decision. It was revised on 2026-12-04: git checks a branch out in only one worktree at a time, so a second worktree could not have the graph.
- **Ignored by the project's repository, fully separate.** Kept as the choice outside git or on opt-out, with everything in `.gaggle/`. Not the default, because the graph is then not cloned or backed up with the project.

## Consequences

- Nodes never appear in code pull requests. A node links to code by recording the project's commit hash and branch, so the nodes behind a code branch are looked up, not shown in the diff.
- The graph reaches the branch and the remote through `gaggle push`, and comes back through `gaggle pull`. There is no separate local save.
- All worktrees of a repository share one graph with no syncing step.
