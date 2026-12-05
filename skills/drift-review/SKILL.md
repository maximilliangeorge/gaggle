---
name: drift-review
description: Settle drifted references in a gaggle graph, where a file a node rests on has changed since it was pinned. Use when `gaggle status` reports drift, when a reference prints as `[drifted → …]`, or when asked to review the graph against code changes.
---

# drift review

A reference is **drifted** when its file has changed since the node pinned it. Drift never changes the graph by itself; it is settled only by a new node that references the file at its current version.

## Steps

1. `gaggle drift` lists one line per drifted reference:

   ```
   a1b2  "<statement>"  <file>  77c0b2 → e41a90  (+12 −3)
   ```

   Work through every line. Done when the list is empty.

2. For each line, read the change: `git diff <old> <new> -- <file>` (the versions are on the line), and `gaggle show <node>` for the statement and its reasoning.

3. Decide and record, referencing the file so the new node pins its current version:
   - **The statement no longer holds:** `gaggle commit -m "<what holds now>" --supersedes <node> --ref <file>`.
   - **It still holds and nothing new is said:** `gaggle commit --chore -m "<file> still matches <node>" --ref <file>`.
   - **It still holds, with something worth saying:** a statement node (no `--chore`) with `--ref <file>` and the new statement.

   Several references to one file can be settled by one node. Ask the person when the change alters a decision they made.

4. Run `gaggle drift` again. A reference stops counting once a later node on the path references the same file at a newer version.

If the old version is not in this clone (no line counts), compare against the file as described in the node's body, or ask.
