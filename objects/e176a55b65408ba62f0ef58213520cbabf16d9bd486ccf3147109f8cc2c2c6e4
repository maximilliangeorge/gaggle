---
name: report
description: Write or update a report, a prose summary for people of what a project's context history agrees on, kept as a working document such as CONTEXT.md. Use only when a person asks for a report, a summary or a readable overview of the context history, or agrees to bring an existing report up to date. Agents do not work from a report. (Called a bake before 2026-12-20.)
---

# report

A **report** is a working document (such as `.gaggle/files/CONTEXT.md`) that says in readable prose what the head's context agrees on. It is written **for people**: someone who wants to read where the project stands without running gaggle, for example in the project's readable copy on GitHub.

**Agents do not work from a report.** A report is a copy, and a copy can be behind. A session starts from `gaggle status` and `gaggle context`, and looks things up with `gaggle show`, `grep` and `refs`. When the context is too long to read at the start of every session, the tool for that is a digest (the **digest** skill), not a report.

Write a report only when a person asks for one. Do not suggest one because the context is long.

To the person, call it a report or a summary of what is agreed. Reports written before 2026-12-20 were called bakes.

A report is committed as a chore, so each branch keeps its own and it swaps on checkout. The CLI has no report command: this skill is the whole mechanism.

## Where people read it

A working document is not in git, so a report does not show up for someone browsing the repository. It reaches them through the project's readable copy, when the project keeps one (the **setup** skill, step 5): the recipe copies working documents, the report with them. If the person wants the report on GitHub and the project has no readable copy, say so and offer to set one up.

## Format

```
<!-- report at p7 -->
# Context

Paragraph of prose stating what is agreed. [p2 p4]

Another paragraph. [p6]
```

- **First line**: `<!-- report at <node> -->`, the head the report reflects. `gaggle status`, the hook and later updates read it. A report that starts with the earlier `<!-- baked at <node> -->` is still recognised; change the line to the new form when you next update it.
- **Citations**: every paragraph ends with the short IDs of the nodes it rests on, in brackets. A paragraph without a citation cannot be kept stable, so every paragraph has one.
- **References** appear at their pinned versions only (`src/a.ts at 77c0b2e`), never with drift markers, so code commits never change the file.
- Prose, not a listing: group related statements, state the current position, and leave out superseded ones (the context already does). Write for a reader who does not know gaggle's terms: say "replaced" for superseded, and explain a term the first time it is needed.

## Writing the first report

1. `gaggle status`: the head must have no unsaved document changes other than the report itself. Note the head's short ID: this is the node the report is written at.
2. `gaggle context` (with `--expand` for long paths, and `--unfold <corpus>` for each part behind a digest) to read every statement on the path.
3. Write the report in the format above. Every statement in the context is covered by at least one paragraph's citation.
4. `gaggle commit --chore -m "Write the report CONTEXT.md at <node>"`.
5. Tell the person where the file is and, if the project keeps a readable copy, the command that puts it there.

## Updating a report

The wording of a report stays stable: only paragraphs that cite a changed node are rewritten.

1. Read the node from the first line. Run `gaggle log --since <node> --no-chores` for the new nodes, and `gaggle show` each one.
2. Work out the **affected** paragraphs: those citing a node that a new node supersedes, or that a new node revises. List them by their citations before editing.
3. Rewrite only the affected paragraphs, and add paragraphs for new statements that no existing paragraph covers. Update the first line to the current head.
4. **Check**: compare the old and new files paragraph by paragraph (`git diff --no-index` on a saved copy works). Every paragraph not on your affected list is byte-for-byte unchanged. If one moved, restore it.
5. `gaggle commit --chore -m "Update the report CONTEXT.md at <node>"`.

Done when the check in step 4 passes and the report's first line names the head that the commit was made on.

## When a report is behind

Where a report exists, `gaggle status` has a `Report:` line:

```
Report: CONTEXT.md is 2 statements behind (written at p7)
```

Without a report, status says nothing about one. `hooks/stale-check.sh` prints the same notice after `gaggle commit`, `checkout`, `merge`, `cherry-pick` and `pull`:

```
The report CONTEXT.md is 2 statements behind (written at p7)
```

A report is behind once a non-chore node is added to the path or the head moves past it. Other branches, uncommitted edits and code commits never put it behind.

The notice is for the person, not a task for you: your own work does not depend on the report. At a natural stop, such as the end of the session or before the readable copy is regenerated, tell the person how far behind it is and offer to update it. Do not update it after every node.

The gaggle Claude Code plugin registers the hook as a PostToolUse hook on Bash. It reads the tool call from standard input and stays quiet for other commands and in projects without `.gaggle/`. Where a project uses gaggle but the `gaggle` binary is missing, it says so instead of checking.
