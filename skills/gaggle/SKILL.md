---
name: gaggle
description: Record and read reasoning in a gaggle graph. Use when a project has a `.gaggle/` folder or a gaggle graph, when starting a session that should build on earlier sessions' decisions, when a decision is made, revised or abandoned, or when asked to branch, backtrack or compare branches.
---

# gaggle

`gaggle` keeps a git-style graph of reasoning. Each **node** carries a one-line **statement**, an optional body and **references** to files. A **branch** names one line of thinking; the **head** is the node you work from. The **path** is the head's ancestry. Working documents live in `.gaggle/files/` and swap when the head moves. `gaggle help` lists every command; add `--json` to any command for structured output.

## Talking to the person

The person does not read gaggle's output and may not know its terms. When you tell them something about it:

- Say "the gaggle graph", not "the graph", and "a gaggle branch" where a git branch could be meant. A project has other graphs and other branches, and the short forms leave the person guessing.
- Say that it is about gaggle, and what it means for them. Do not pass on a warning in gaggle's own words (pinned, dirty, drifted, detached, superseded). Not "the references are pinned to ebd6cbd and marked dirty", but "I recorded this in the gaggle graph. `prototypes/` is not committed to git yet, so gaggle cannot tell me later if those files change. If you commit the folder, I will record the files again so it can."
- When you report a problem, say what would fix it and who does it. A problem with no next step leaves the person to work it out.
- Leave out what they cannot act on. A warning that changes nothing for them belongs in the node's body, not in your reply.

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

Commit without asking the person first. In your reply, name each node you made by its ID and statement, so they can object. That reply is how the person approves: no objection means the node stands, and when they object you record a node that supersedes it. A project's own instructions on asking win over this rule.

Commit after each step of reasoning, not at the end of the session, and keep doing so while you build: a decision made while writing code is a step too. One node, one statement:

```
gaggle commit -m "<statement>" [--body "<why>"] [--ref <file or URL>]…
```

- **Statement**: one line that stands alone when read in a list of others. It records what is now agreed, not what you did ("Use one store per project", not "Looked at stores"). For something that exists but is not agreed, see Open statements.
- **Body**: the reasoning, alternatives dropped, open doubts.
- **References**: the files and URLs the statement rests on. A file is pinned to the current code commit; a warning about `dirty` means the code was uncommitted, so say in the body what you read. A warning that the file is "not tracked by git" means no code commit holds it at all: its drift cannot be checked until it is committed, so the body is the only record of what you read.
- **Documents**: edit `.gaggle/files/` in place; `commit` saves every change with the node. There is no staging.
- **Labels**: `--label <word>` to group nodes your own way. No list is enforced.

### Superseding

When a statement replaces earlier ones, name them: `--supersedes <node>` (repeatable). The old nodes drop out of the context. The tool never infers this from wording, so a revision without `--supersedes` leaves both statements in the context, contradicting each other. Check `gaggle context --brief` for statements your new one replaces before committing.

### Open statements

Some things need recording though nobody agreed to them: work that went past what the graph agreed, a finding that conflicts with a statement, a question. Record each as a statement of the fact, labelled `open`, and supersede nothing:

```
gaggle commit -m "The prototype adds a second layout, which is not agreed" --label open --body "<what conflicts, naming the nodes>"
```

Name the nodes it conflicts with in the body. Both stay in the context until the person settles it, with a node that supersedes the open node and, if the decision changed, the agreed one. `gaggle log --label open` lists them; tell the person about each one you add.

### Backfilled nodes

When you record work after the fact (another session did it, or you did it earlier without committing), label the node `backfill`. Say in the body when the work happened and what you read to reconstruct it, since the node's date is the day you wrote it:

```
gaggle commit -m "<statement>" --label backfill --ref <file> --body "Work done 2026-12-08; recorded from reading <file>."
```

Add `--label open` as well when the work went past what was agreed. `gaggle log --label backfill` lists them.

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
