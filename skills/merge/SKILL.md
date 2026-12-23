---
name: merge
description: Walk through a manual gaggle merge of two branches of reasoning. Use when asked to merge gaggle branches, when `gaggle status` shows a merge in progress, or when a commit reports its node sits off the branch.
---

# merge

A gaggle merge is manual: the tool never combines documents and cannot see that two statements contradict. You read both sides, write the combined documents, and settle every listed statement. The merge ends with a merge node: a node with two parents.

## When only the other branch moved

If your branch has no nodes of its own since the other branch split off, `gaggle merge <branch>` moves your branch on to the other one's tip, swaps the working documents and makes no merge node: there is nothing on your side to weigh its statements against. It prints the statements taken. Tell the person which they are, and stop here. The other branch's conventions come along with its statements: when `conventions.md` is among the documents swapped, say so, say what changed in it (`gaggle diff --doc conventions.md <your old head>`), and read it again. `gaggle merge <branch> --no-ff` asks for the manual pass anyway.

## Steps

1. **Start.** On the receiving branch, with no unsaved document edits: `gaggle merge <branch>`. It prints:
   - the statements to settle on each side (made since the branches split, minus chores and what that side already superseded);
   - the documents: the working copies stay at your branch's versions; the other side's versions are in `.gaggle/merge/theirs/` and the pre-split versions in `.gaggle/merge/base/`, read-only.

   Done when you have the full list (`gaggle status` repeats it).

2. **Settle the conventions first,** when `conventions.md` is among the changed documents. Every other statement is judged by the result. Compare `base` → ours and `base` → theirs, and find the statements labelled `conventions` among those listed: they say why each rule changed. Show the person where the two sides differ, in plain words with an example, and let them choose. Write the outcome into `.gaggle/files/conventions.md`, and note which of those statements are kept and which superseded. Where a rule is taken from one side, that side's statement about it is kept and says so: do not repeat it in the merge statement. A rule that ends up as neither side had it is stated there, superseding both sides' statements about it. When the combined file is neither side's file, give the merge node `--label conventions`. With no person present, back out (`gaggle merge --abort`) and say why. When the file did not change on either side, go on.

   A side that has no `conventions.md` split off before it was added and followed gaggle's defaults: take the other side's file, unless the person wants otherwise.

3. **Read both sides.** `gaggle show` every listed node. For each document marked as changed, compare `base` → ours and `base` → theirs. Done when you can say, for every listed statement, whether it stands, falls, or conflicts with one on the other side.

4. **Write the documents.** Edit `.gaggle/files/` so each document reflects the combined position. A document only on the other side is not copied in automatically: copy it from `.gaggle/merge/theirs/` if it belongs. Leave the read-only copies untouched; they are removed when the merge ends.

5. **Settle every statement.** Each listed statement is either kept (`--keep <node>`) or superseded (`--supersedes <node>`). Where two statements contradict, supersede the loser, or supersede both and state the combined position in the merge statement, worded as the conventions ask. Ask the person when the choice is a judgement they have not made.

6. **Commit.**

   ```
   gaggle commit -m "<the combined position>" --keep <node>… --supersedes <node>…
   ```

   `--keep-rest` keeps everything not named, once you have gone through the list. The merge node is refused while any statement is open; the refusal names them. Done when the commit succeeds.

## Backing out

`gaggle merge --abort` restores the working documents and removes the read-only copies.

## Two agents on one branch

When `commit` says your node sits off the branch, another worktree moved the branch first. Your node is saved. Run `gaggle branch <name>` to put a branch on it, then `gaggle merge <the original branch>` and follow the steps above.
