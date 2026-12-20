---
name: bake
description: Write or refresh a bake, a prose summary of the context in gaggle's context history, kept as a working document such as CONTEXT.md. Use when asked to bake or summarise the context history, when the stale-bake hook reports a bake is stale, or when a session needs the agreed state in one readable file.
---

# bake

A **bake** is a working document (such as `.gaggle/files/CONTEXT.md`) that summarises the head's context in readable prose. It is committed as a chore, so each branch keeps its own and it swaps on checkout. The CLI has no bake command: this skill is the whole mechanism.

## Format

```
<!-- baked at p7 -->
# Context

Paragraph of prose stating what is agreed. [p2 p4]

Another paragraph. [p6]
```

- **First line**: `<!-- baked at <node> -->`, the head the bake reflects. The hook and later rebakes read it.
- **Citations**: every paragraph ends with the short IDs of the nodes it rests on, in brackets. A paragraph without a citation cannot be kept stable, so every paragraph has one.
- **References** appear at their pinned versions only (`src/a.ts at 77c0b2e`), never with drift markers, so code commits never change the file.
- Prose, not a listing: group related statements, state the current position, and leave out superseded ones (the context already does). `gaggle context` is the listing.

## Baking for the first time

`gaggle status` says "no bake" on its `Context:` line until a working document carries the marker. The first bake is worth writing once the context is too long to read at the start of every session, at about 40 statements.

1. `gaggle status`: the head must have no unsaved document changes other than the bake itself. Note the head's short ID: this is the baked-at node.
2. `gaggle context` (with `--expand` for long paths) to read every statement on the path.
3. Write the bake in the format above. Every statement in the context is covered by at least one paragraph's citation.
4. `gaggle commit --chore -m "Bake CONTEXT.md at <node>"`.

## Rebaking

The wording of a bake stays stable: only paragraphs that cite a changed node are rewritten.

1. Read the baked-at node from the first line. Run `gaggle log --since <node> --no-chores` for the new nodes, and `gaggle show` each one.
2. Work out the **affected** paragraphs: those citing a node that a new node supersedes, or that a new node revises. List them by their citations before editing.
3. Rewrite only the affected paragraphs, and add paragraphs for new statements that no existing paragraph covers. Update the first line to the current head.
4. **Check**: compare the old and new files paragraph by paragraph (`git diff --no-index` on a saved copy works). Every paragraph not on your affected list is byte-for-byte unchanged. If one moved, restore it.
5. `gaggle commit --chore -m "Rebake CONTEXT.md at <node>"`.

Done when the check in step 4 passes and the bake's first line names the head that the commit was made on.

## Staleness hook

`hooks/stale-check.sh` reports stale bakes after `gaggle commit`, `checkout`, `merge`, `cherry-pick` and `pull`:

```
CONTEXT.md is stale: 2 new nodes since p7
```

`gaggle status` says the same on its `Context:` line ("CONTEXT.md baked at p7, 2 statements since"), so a session sees it at the start too.

A bake is stale once a non-chore node is added to the path or the head moves past it. Other branches, uncommitted edits and code commits never make it stale. The notice is information: rebake when the summary is about to be relied on, not after every node.

The gaggle Claude Code plugin registers it as a PostToolUse hook on Bash. It reads the tool call from standard input and stays quiet for other commands and in projects without `.gaggle/`. Where a project uses gaggle but the `gaggle` binary is missing, it says so instead of checking.
