---
name: gaggle
description: Record and read reasoning in a gaggle graph. Use when a project has a `.gaggle/` folder or a gaggle graph, when starting a session that should build on earlier sessions' decisions, when a decision is made, revised or abandoned, or when asked to branch, backtrack or compare branches.
---

# gaggle

`gaggle` keeps a git-style graph of reasoning. Each **node** carries a one-line **statement**, an optional body and **references** to files. A **branch** names one line of thinking; the **head** is the node you work from. The **path** is the head's ancestry. Working documents live in `.gaggle/files/` and swap when the head moves. `gaggle help` lists every command; add `--json` to any command for structured output.

## Starting a session

1. `gaggle status`: branch, head, unsaved documents, drift, merge in progress.
2. Read the bake if there is one (such as `.gaggle/files/CONTEXT.md`). Otherwise `gaggle context --brief`, then `gaggle context --expand <node>` for the recent part in full.
3. If `status` reports drift, run the **drift review** skill before relying on the drifted statements. If a merge is in progress, run the **merge** skill.

Done when you can name the head and the statements your task rests on.

## Building context

Every command looks only at the head's path. Reach wider on purpose:

- `gaggle context <branch>` or `--all` for another branch or the whole graph.
- `gaggle context --with <node>` to borrow one node from elsewhere.
- `gaggle grep <text>`, `gaggle log --label <l> --author <a> --since <node>`, `gaggle show <node>…` for lookups.
- `gaggle diff <a> <b>` to compare two branches; `gaggle refs <file>` for the decisions resting on a file.

Whether to open the files behind references is your call; a reference printed with `[drifted → …]` points at a file that has changed since.

## Recording

> **Placeholder, open question Q95:** whether to ask the person before each commit is not decided. This skill sets no rule yet; follow the person's or the project's instructions on it.

Commit after each step of reasoning, not at the end of the session. One node, one statement:

```
gaggle commit -m "<statement>" [--body "<why>"] [--ref <file or URL>]…
```

- **Statement**: one line that stands alone when read in a list of others. It records what is now agreed, not what you did ("Use one store per project", not "Looked at stores").
- **Body**: the reasoning, alternatives dropped, open doubts.
- **References**: the files and URLs the statement rests on. A file is pinned to the current code commit; a warning about `dirty` means the code was uncommitted, so say in the body what you read.
- **Documents**: edit `.gaggle/files/` in place; `commit` saves every change with the node. There is no staging.
- **Labels**: `--label <word>` to group nodes your own way. No list is enforced.

### Superseding

When a statement replaces earlier ones, name them: `--supersedes <node>` (repeatable). The old nodes drop out of the context. The tool never infers this from wording, so a revision without `--supersedes` leaves both statements in the context, contradicting each other. Check `gaggle context --brief` for statements your new one replaces before committing.

### Chores

`--chore` marks tidy-up that adds no statement: typo fixes, reformatting, a rebake. Chores stay out of the context and merge lists; their document edits still apply. When in doubt, leave the flag off: a stray statement is noise, a decision marked as chore is lost from merges.

### Author

Set the author to describe the situation, through `GAGGLE_AUTHOR` or `--author`:

- `claude (unattended)` when no person is present;
- `claude with <name>` when working with someone.

## Branching and backtracking

- New branch from here: `gaggle branch <name>` (the worktree moves onto it).
- Back to an earlier point: `gaggle checkout <node>`, then `gaggle branch <name>`.
- Switch branch: `gaggle checkout <branch>`. Commit or discard document edits first; checkout refuses while documents have unsaved changes.
- Adopt one idea from another branch: `gaggle cherry-pick <node>`. It copies the statement, body and references, not document edits.
- Join two branches: the **merge** skill.

Nothing is deleted: `gaggle branch -d` removes only the pointer.

## When a command refuses

A refusal exits non-zero with a reason and a `try:` line (JSON: `error.reason`, `error.hint`). Run the hint. When the refusal says the project has no gaggle graph yet, suggest the **setup** skill to the person instead of creating a graph yourself. If `commit` reports your node "sits off the branch", another agent moved the branch first: your node is saved; run `gaggle branch <name>` and then `gaggle merge <their branch>`.

## Syncing

`gaggle push` and `gaggle pull` carry the graph on the project's `gaggle` git branch. Run them when the person asks, or as the project's instructions say.

## Updates

When `gaggle status` warns that gaggle is out of date, tell the person; `gaggle update` updates the tool and these skills. Run it only when they ask.
