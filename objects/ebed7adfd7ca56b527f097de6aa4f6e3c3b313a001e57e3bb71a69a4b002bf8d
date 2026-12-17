---
status: accepted
---

# Plain-file store, not a git repository

The graph is stored as plain files in git's style: each node and each saved document version is a file named by a hash of its content, and files are only ever added. We chose this over making the store a git repository (one node per git commit) because a nested git repository cannot be versioned inside the project's own repository, and because the tool should run with no git installed.

## Considered Options

- **A git repository inside the project, one node per commit.** Rejected: git will not track a nested repository as ordinary files, and committing its internal data gives unreadable diffs and constant conflicts.
- **Nodes as commits in the project's own history.** Rejected: thinking branches and code branches become the same thing, and nodes land in pull requests and CI.

## Consequences

- We write the graph operations ourselves: walking a path, comparing nodes, copying a node across branches and merging.
- The store itself never depends on git. Git, when present, is used around it: to back up and share the store, to pin a reference to a code commit and detect drift, and to keep the worktree's `.gaggle/` out of the project's tracking.
