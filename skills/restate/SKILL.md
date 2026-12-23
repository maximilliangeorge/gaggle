---
name: restate
description: Bring the statements already in gaggle's context history in line with how gaggle asks for them to be written now, by superseding the ones that break a convention with restated ones. Use only when a person asks to restate or reword the statements of an existing context history, or to migrate it to newer conventions, for example after `gaggle update` changed the conventions. Needs the person present to approve the plan.
---

# restate

A node is never changed after it is made, so a graph written under older habits keeps them. This skill reads every statement on the path, also those folded behind a digest, finds the statements that break a convention in the list below, and replaces each with new nodes that **supersede** it. Nothing is deleted: the old nodes stay in the graph and drop out of the context.

It changes wording and shape, never meaning. Where restating a statement would take a decision, the person decides.

## The conventions

Each has the date it came in. A graph restated after that date has already been checked against it.

| Since | Convention | A statement that breaks it | What replaces it |
|---|---|---|---|
| 2026-12-05 | A statement stands alone when read in a list. | "The hook is silent without `.gaggle/`", in a graph that now has two hooks. | The same statement with the thing named: "The staleness hook is silent without `.gaggle/`." |
| 2026-12-05 | A revision supersedes what it revises. | "The store goes back to one file per node", with the earlier statement still in the context. Or half of a statement that a later one has replaced or repeats. | One node that supersedes both and states the whole fact as it now stands. For a half, the old statement without it. |
| 2026-12-09 | A statement that is not agreed carries the label `open`. | A question or an unagreed finding with no label. | The same statement, labelled `open`. |
| 2026-12-15 | One fact per statement. | "The store is plain files, one per node, named by hash, and never changed." | One node per fact, each superseding the old node. |
| 2026-12-15 | No status in the wording. | "Proposed: drift is listed by file." | "Drift is listed by file." Labelled `open` if it is still a proposal, unlabelled if it was agreed or built. |
| 2026-12-15 | The graph does not record what a file already says. | One node per value in a config file. | One node for the decision around them, referencing the file, superseding them all. |
| 2026-12-15 | A chore holds no fact. | A chore saying "default timeout set to 30 s". | A statement node for the fact. A chore cannot be superseded into the context, so the new node only names it in its body. |
| 2026-12-23 | A statement of what a person said tells a decision from a fact, and leaves out what the work does with it today. | "The planner takes no account of closing days", or a body that adds "the planner does not use this" to a fact. | "The warehouse is closed on the first Monday of the month." For a decision, who made it: "The owner decided that prices are never printed on the packing list", with the reason in the body. |

When gaggle changes how statements are written, a row is added here. That row is the migration, and `gaggle update` says when the table has changed.

## Scope

- **The current branch**, by default: the statements on the head's path.
- **Every branch**, when the person asks for all of them or the pass follows a `gaggle update`. Superseding holds only on the path of the node that does it, so a statement that stands on three branches is restated three times, once on each, with the same wording.

## Steps

1. **A clean start.** `gaggle status`.
   - No graph: stop and suggest the **setup** skill. Unsaved working documents or a merge in progress: stop and say so.
   - Drift: run the **drift review** skill first. A restated node references its files at their current version, which is only honest once every reference has been checked against the file as it is now.
   - `gaggle corpus` lists the corpora and their digests. Note them: step 3 unfolds each one, and step 6 rewrites the digests this pass makes stale. A digest that is stale already is no reason to stop; it is rewritten once, at the end.
   - `gaggle branch` lists the branches. Covering the current branch only: say which branches the pass leaves alone. Covering every branch: note the current one, to come back to. Nodes that no branch reaches are left alone.

2. **What is already done.** `gaggle log <branch> --label restate`, for each branch covered. Each earlier pass ended with a chore that names a date:

   ```
   7c1e  Restated to the conventions of 2026-12-15  (chore)
   ```

   With such a node on the path, check the nodes before it only against conventions newer than its date, and the nodes after it (`gaggle log --since 7c1e --no-chores`) against all of them. With none, check everything.

3. **Read.** `gaggle context <branch> --unfold <corpus>…`, naming every corpus from step 1, for the statements and bodies, and `gaggle log <branch>` for the chores, for each branch covered. Without `--unfold` a corpus shows as its digest's one line, and the statements behind it, which still stand, are never checked. Reading needs no checkout. Do not read with `--all`: it leaves out a statement that any one branch has superseded, though it still stands on the others. A statement on several branches is one finding; note the branches it stands on. For each statement, ask which rows of the table it breaks. Use the tools to find the other half of a pair: `gaggle refs <file>` for statements resting on the same file, `gaggle grep <word>` for an earlier statement on the same subject.

   Leave alone:
   - a long statement that holds one fact;
   - wording you would have chosen differently that breaks no row;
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

   End the pass with the marker, using the date of the newest row in the table above:

   ```
   GAGGLE_AUTHOR="claude (restate)" gaggle commit --chore --label restate -m "Restated to the conventions of <date>"
   ```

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
