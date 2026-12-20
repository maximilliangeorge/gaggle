---
name: drift-review
description: Settle drifted references in gaggle's context history, where a file a node rests on has changed since it was pinned. Use when `gaggle status` reports drift, when a reference prints as `[drifted → …]`, or when asked to review the context history against code changes.
---

# drift review

A reference is **drifted** when its file has changed since the node pinned it. Drift never changes the graph by itself; it is settled only by a new node that references the file at its current version.

## Steps

1. `gaggle drift` lists the drifted references by file: the nodes that rest on the file, then the command that shows the change.

   ```
   src/store.ts
     a1b2  "<statement>"  77c0b2 → e41a90  (+12 −3)
     c3d4  "<statement>"  77c0b2 → e41a90  (+12 −3)
     git diff 77c0b2 e41a90 -- src/store.ts

   src/graph.ts
     e5f6  "<statement>"  as read → e41a90  (+2 −0)
     git diff 5f0c2e19aa e41a90:src/graph.ts
   ```

   "as read" marks a node made while the file had uncommitted changes: the change is counted from the copy gaggle kept of what the agent read. Work file by file. Done when the list is empty.

2. For each file, run the command under it to read the change, once. Then read the statements listed for that file against it; `gaggle show <node>` gives a statement's reasoning.

3. Decide and record, referencing the file so the new node pins its current version. One node settles every reference to the file:
   - **Every statement still holds and nothing new is said:** `gaggle commit --chore -m "<file> still matches <nodes>" --ref <file>`.
   - **A statement no longer holds:** `gaggle commit -m "<what holds now>" --supersedes <node> --ref <file>`. The same node settles the file's other references, so say in its body that the others were checked and still hold.
   - **They still hold, with something worth saying:** a statement node (no `--chore`) with `--ref <file>` and the new statement.

   - **The file is gone** (`<file> (deleted)` in the list): decide the same way, and reference the file all the same, as in `gaggle commit --chore -m "<file> was deleted; <nodes> still hold" --ref <file>`. A deleted file can be referenced as long as a node on the path rests on it and the deletion is committed. A statement that was only about the file's content no longer holds: supersede it, saying where the content went if it moved.

   Ask the person when the change alters a decision they made.

4. Run `gaggle drift` again. A reference stops counting once a later node on the path references the same file at a newer version.

If a line has no counts and no command, the old version is not in this clone: compare against the file as described in the node's body, or ask.
