---
name: restate
description: Bring the statements already in gaggle's context history in line with the project's conventions for how statements are worded, by superseding the ones that break a convention with restated ones. Use only when a person asks to restate or reword the statements of an existing context history, or agrees to bring named statements in line with a convention they just changed. Needs the person present to approve the plan.
---

# restate

A node is never changed after it is made, so a graph written under other conventions keeps their wording. This skill reads every statement on the path, also those folded behind a digest, finds the statements that break one of the project's conventions, and replaces each with new nodes that **supersede** it. Nothing is deleted: the old nodes stay in the graph and drop out of the context.

It changes wording and shape, never meaning. Where restating a statement would take a decision, the person decides.

A restate is tidying. Nothing calls for one: not an update of gaggle, and not a change to the conventions, whose old statements stay valid as they are.

## The conventions

They are the project's own: `.gaggle/files/conventions.md`, or gaggle's defaults, `conventions.md` in the gaggle skill's folder (`../gaggle/` from this one), where the project has none. Read the file in full before anything else. In gaggle's defaults each convention on wording comes with a statement that breaks it and what replaces it; in a file without such examples, take the rule as it is written.

- **Check what can be seen in a statement:** what is worth recording and how it is worded. When to commit, when to group and how to read a statement are not checked.
- **A chore that holds a fact** cannot be superseded into the context. The fact gets a statement of its own, which names the chore in its body.
- **A change made for new statements only** is not a reason to restate older ones. The body of the statement labelled `conventions` says so.
- **Where the project has no file,** offer first to give it one (step 4 of the **setup** skill), so that the pass has something to be measured against that an update does not change.

## Scope

- **The current branch**, by default: the statements on the head's path.
- **Every branch**, when the person asks for all of them. Each branch is checked against its own conventions. Superseding holds only on the path of the node that does it, so a statement that stands on three branches is restated three times, once on each, with the same wording where their conventions agree.
- **Named statements only**, when the pass follows a changed convention and the person agreed to bring just those in line. Skip steps 2 and 3, make the plan of those alone, and leave no marker: the rest was not checked.

## Steps

1. **A clean start.** `gaggle status`.
   - No graph: stop and suggest the **setup** skill. Unsaved working documents or a merge in progress: stop and say so.
   - Drift: run the **drift review** skill first. A restated node references its files at their current version, which is only honest once every reference has been checked against the file as it is now.
   - `gaggle corpus` lists the corpora and their digests. Note them: step 3 unfolds each one, and step 6 rewrites the digests this pass makes stale. A digest that is stale already is no reason to stop; it is rewritten once, at the end.
   - `gaggle branch` lists the branches. Covering the current branch only: say which branches the pass leaves alone. Covering every branch: note the current one, to come back to. Nodes that no branch reaches are left alone.

2. **What is already done.** `gaggle log <branch> --label restate`, for each branch covered. Each earlier pass ended with a chore that names the node the conventions were last changed at:

   ```
   7c1e  Restated to the conventions as of 5b20  (chore)
   ```

   With such a node on the path, `gaggle log <branch> --since 5b20 --label conventions` lists what changed in the conventions after it. Check the nodes before the marker only against those changes, and the nodes after it (`gaggle log <branch> --since 7c1e --no-chores`) against the whole file. When it lists nothing, only the nodes after the marker are left to check. With no marker, or with one that names a date ("Restated to the conventions of 2026-12-15", from before conventions were a file), check everything.

3. **Read.** `gaggle context <branch> --unfold <corpus>…`, naming every corpus from step 1, for the statements and bodies, and `gaggle log <branch>` for the chores, for each branch covered. Without `--unfold` a corpus shows as its digest's one line, and the statements behind it, which still stand, are never checked. Reading needs no checkout. Do not read with `--all`: it leaves out a statement that any one branch has superseded, though it still stands on the others. A statement on several branches is one finding; note the branches it stands on. For each statement, ask which conventions it breaks. Use the tools to find the other half of a pair: `gaggle refs <file>` for statements resting on the same file, `gaggle grep <word>` for an earlier statement on the same subject.

   Leave alone:
   - a long statement that holds one fact, or as many as the conventions allow;
   - wording you would have chosen differently that breaks no convention;
   - superseded nodes. They are already out of the context;
   - digests. A digest says what its corpus comes to, so its one line may hold several facts, and only the digest skill rewrites it.

4. **The plan.** Write it to `.gaggle/restate-plan.md`, which git does not see and `commit` does not save, and show it to the person. Group by convention, each item with the old nodes and the new statements in full, with the corpora it is in, and with the branches it stands on when the pass covers more than one:

   ```
   # Restate plan

   193 statements read, 31 to restate, 4 for you to decide.
   Digests that go stale and are rewritten at the end: storage, sync.

   ## For you to decide (4)
   - a1b2 "Proposed: a dashboard shows the graph"
     Is this agreed, still a proposal, or dropped?
   - c3d4 "Nodes are JSON" and e5f6 "Nodes go back to plain text"
     e5f6 reads as replacing c3d4. Does c3d4 still hold in any part?

   ## One fact per statement (12)
   - 8d88 (main, idea; in storage) "Store the graph as plain files in git's style: each node and saved document version is a file named by a hash of its content, and files are only ever added."
     → "The store is plain files."
     → "A node and a saved document version are each a file named by the hash of its content."
     → "Files in the store are only ever added."

   ## No status in the wording (7)
   ...
   ```

   Put a statement under **For you to decide** whenever restating it needs a fact you cannot check: whether a proposal was agreed, which of two conflicting statements holds, whether a recorded value is a decision. For a proposal, look first: if the code or a later statement shows it was built as proposed, it is agreed.

   In chat, give the counts, then every item for the person to decide in full, then one line per group ("One fact per statement: 12"). The person settles the first group one by one and approves the others by group, opening a group only to cut or reword single items. Commit nothing until they say the plan is approved. With no person present, stop here and leave the plan for them.

5. **Commit**, group by group. Note the branch's head first; the closing summary needs it. Covering every branch, do one branch at a time: `gaggle checkout <branch>`, note its head, commit the items that stand on it, then its marker; a statement on several branches gets the same wording on each. Return to the branch you started on at the end. For each new statement:

   ```
   GAGGLE_AUTHOR="claude (restate)" gaggle commit -m "<statement>" \
     --supersedes <old node>… \
     --body "<the old node's reasoning that belongs to this fact>. Restates <old node> of <its date>." \
     [--ref <the old node's references that this fact rests on>]… [--label <the old node's labels>]… \
     [--corpus <each corpus the old node is in>]…
   ```

   - **Carry the reasoning.** The old body leaves the context with its node. Move each part of it to the new node it belongs to; do not shorten it to a pointer.
   - **Carry the references and labels** the fact rests on. When one node becomes several, each takes only its own.
   - **Carry the corpora.** `gaggle show <old node>` gives them on its `corpus` line. A restated node committed without `--corpus` is naked: the fact leaves its corpus and is shown at the top for good. Put a node in no corpus the old one was not in, and name no new corpus; that is the digest skill's call.
   - **Several nodes for one old node:** every one names the old node with `--supersedes`.
   - **The date** on a restated node is today's, so the body gives the date of the node it restates.

   End the pass with the marker. It names the newest node on the path that changed the conventions: the first line of `gaggle log <branch> --label conventions`, or, when nothing has changed them, the chore that added the file ("Add gaggle's default conventions" in `gaggle log <branch>`):

   ```
   GAGGLE_AUTHOR="claude (restate)" gaggle commit --chore --label restate -m "Restated to the conventions as of <node>"
   ```

   In a project with no conventions file there is no such node: name the defaults and their date, as the first line of the file gives them. The next pass then checks everything.

   Every branch covered gets its own marker. Commit the marker also when nothing needed restating, so the next pass can skip what this one read. Delete `.gaggle/restate-plan.md`.

   Done when `gaggle context <branch> --brief` shows none of the old statements and every approved new one, for each branch covered.

6. **Digests.** Superseding a node makes the digest of each corpus it is in stale, and that digest's body still cites the old node. `gaggle status` names the stale ones. Until they are rewritten the context shows each digest followed by the restated nodes, so nothing is read wrongly. Rewrite them with the **digest** skill, from the lowest upward: each new digest supersedes the old one and cites the restated nodes in place of those they replaced. Its one line changes only if what the corpus comes to has changed, which a restate should never cause; if it seems to, a restated statement changed meaning, so stop and tell the person.

   Covering every branch, do this on each branch before leaving it.

   Done when `gaggle status` reports no stale digest and `gaggle context <branch> --brief` shows no restated node outside its digest.

7. **Tell the person**, in a few lines:
   - how many statements were read, how many were restated into how many, and how the person's decisions went;
   - which digests were rewritten;
   - what was left alone and why, when the person might expect otherwise;
   - the undo, one line per branch covered, which moves the branch back and keeps the restated nodes under another name. It is for before anyone has built on the pass or pushed it:

     ```
     gaggle branch -m <branch> <branch>-restated && gaggle branch <branch> <head before the pass> && gaggle checkout <branch>
     ```

   - suggestions: when the graph has a report, an update of it, offered as "bringing the summary written for readers up to date" (its citations now name superseded nodes; do it after the digests, since a report is written over what the context shows), and `gaggle push` when there is a remote.

## Left out on purpose

Restate edits no project file and no working document, makes no git commit and does not push. Unless it covers every branch, it does not touch the others. It names no corpus, writes no first digest and moves no naked node into a corpus: whether a group is worth folding is the digest skill's judgement. It never decides whether a statement still holds: that is the drift review's job for code changes and the person's for everything else.
