---
name: digest
description: Write or rewrite a digest, the node that stands for a corpus (a named part of the reasoning in gaggle's context history), so the context shows that part as one line. Use when `gaggle status` reports a stale digest, when the context has grown past about 40 statements and a group of them belongs together, or when asked to digest, fold, group or tidy a context history, to rename a part of it, or to partition a digest that has grown too big.
---

# digest

A **corpus** is a named part of the reasoning that nodes belong to. A **digest** is the node that stands for a corpus: one line saying what the corpus comes to, and a body with the full account. Once a digest stands for a corpus, `gaggle context` shows that one line in place of the corpus's nodes. A node in no corpus is **naked**: it belongs to the top and is shown in full.

A digest is the one kind of node that rests on other nodes. It takes three forms: a summary of its parts (most of this skill), an index of its entries, or a conclusion from its premises. Each has a section below.

The CLI writes no digest and judges none. It records which nodes a digest takes and reports when a digest is **stale**: a node joined its corpus, or a node of its corpus was superseded, after the digest was written.

## Reading at three depths

- `gaggle context`: a corpus as its digest's one line, as in `a1b2 [digest of sync, 22 nodes] <statement>`.
- `gaggle show <digest>`: the digest's body.
- `gaggle corpus <name>` for the statements of one corpus, or `gaggle context --unfold <name>` for the whole context with that corpus in full. A digest inside the corpus shows there as its own one line, `[digest of push, 9 nodes]`: open it the same way.

Open a corpus when the task reaches into it, or when the digest points at something it leaves out that the task needs. `gaggle corpus` lists every corpus with its digest and what it sits under.

## When a digest is warranted

Nodes are committed naked. Do not name a corpus while working, and do not digest because a group exists: a digest is a node somebody has to keep right.

**What it costs and what it saves.** A digest saves the reading of its corpus's statements in every session whose task lies elsewhere. It costs the writing, a rewrite or a confirmation each time the corpus changes (at every level above it too), and one more step for every session that does reach into the corpus. In one graph, folding 50 of 250 statements into three digests cut the brief context by a fifth. So a digest pays only when its corpus is read around far more often than it is read into or changed.

Digest a group when all of these hold:

- **The context is too long to read at the start of a session.** `gaggle status` shows more than about 40 statements. Below that, nothing needs folding.
- **The group is settled.** Its nodes have not been added to or superseded for some sessions, and no open statement sits among them. A part under active work makes its digest stale with every node, and a stale digest shows the new nodes anyway, so it saves nothing and costs a rewrite each time.
- **Most sessions do not need it node by node.** Ask of the last few tasks: would each have opened this corpus? If most would, leave it in full. How the store lays out its files is read around; the rules for writing a statement are read by every session.
- **It comes to something.** You can write one line that another line of reasoning could rest on. If the best line is "Various decisions about X", the group is a topic, not a whole, and a digest of it tells a reader nothing but to open it.
- **Nothing a person said gets lost behind it.** What a person has said or decided stays visible: as a statement at the top, or in the digest's own line. What describes how the thing you build works folds best.
- **It is big enough for the one line to matter:** about 8 statements or more. Folding three statements into one saves two lines and adds a node to maintain.
- **Its edge is clear.** A node that belongs to two groups stays shown until both are digested. When a third of a group's nodes also belong elsewhere, the groups are cut wrong: cut again before digesting.

Leave at the top, in full:

- what every session needs: the purpose, the scope, the rules for working;
- anything labelled `open`, and the statements it conflicts with;
- the part being worked on now;
- recent nodes in general. Group by what the nodes are about, never by when they were made, by a label such as `backfill`, or by what the work does with them today. "Things the planner does not handle" is no group: the closing days belong with the warehouse.

**A report or a digest?** They are for different readers. A report is prose for people and agents do not work from it, so it shortens no session. A digest is what shortens the context for agents: it hides a part behind one line. A report is written over what the context shows, so it shortens too as corpora are folded.

**Start with the oldest settled part,** and stop when the context is readable again. Tell the person which groups you see, with the line each would come to and why it meets the points above, and digest the ones they agree to. A node that belongs to two groups goes into both: name it in each digest.

**Undo a digest that does not pay.** If sessions keep unfolding a corpus, or its digest is stale more often than not, it was folded too early: unfold it for good (see Refusals) and say so to the person.

## Writing a digest

1. Read the nodes in full: `gaggle show <node>…` for each one the digest will take.
   Then go through them once more for what a person said or decided, and for rules that a later session could break. For each, the digest's line has to state the rule itself, or the node stays at the top. Neither a mention in the body nor a topic in the line counts: "rules for publishing" does not tell a session that results never leave the machine, and it will not know to look. Ask of every other node: would a session whose task touches this open the digest from its line alone? If not, better the line, or leave the node at the top.
2. Write the **statement**: one line saying what the corpus comes to, which stands alone as a premise. Not "Notes on syncing", but "The graph travels on one git branch, and pulling never discards a local direction".
3. Write the **body**, in paragraphs that each end with the short IDs of the nodes they rest on, as in `[p2 p4]`. Every node the digest takes is cited by at least one paragraph.
   - **Point at what is left out, without giving it.** "Branches that were deleted or moved on both sides have rules of their own. [p5 p9]" tells a reader when to open the corpus.
   - **Keep the reason for each rejected direction.** "Why not X" is asked often, and without the reason it costs an unfold.
   - **Keep a decision and a fact apart,** in the line as well. For a decision, say who made it. State a fact without adding what the work does or doesn't do with it today, also when a node says so: that changes, and in a digest it reads like a rule.
   - **Name what is open.** An open statement inside a folded corpus is still counted by `status`, but nobody reads it unless the digest says it is there.
4. Commit it, naming each node it takes:

```
gaggle commit --digest-of sync --take p2 --take p4 --take p5 -m "<statement>" --body "<account>"
```

The digest lives at the top unless you place it: `--corpus <name>` puts it in another corpus, and that is what puts sync under that one. Set the author to `claude (digest)`.

Done when `gaggle context --brief` shows the digest's line and none of the nodes it took, and you can point to where each rule and each thing a person decided among them is still visible.

## Rewriting stale digests

`gaggle status` names the stale ones ("Corpora: 3 digests, 1 stale (sync); 12 naked nodes"). Until a stale digest is rewritten the context shows it with the nodes that joined since, so nothing is read wrongly; rewrite at the start of a session or when asked, not after every node.

**Never change a digest without first reading the nodes under it and making the change there.** A digest says only what those nodes say or what follows from them. When something changed and no node records it yet, commit that node first, superseding the node it replaces, and then rewrite the digest.

Work from the lowest stale digest upward. `gaggle corpus` shows what sits under what. For each:

1. `gaggle show <digest>` lists what changed under `stale:`; its JSON names the nodes in `joined` and `superseded`. Read those nodes.
2. Look also for naked nodes that belong in this corpus, and take them in the new digest.
3. Rewrite only the paragraphs that cite a changed node, add paragraphs for what joined, and leave every other paragraph exactly as it was. Restate the one line only if what the corpus comes to has changed.
4. Commit the new digest in the same place as the old one, superseding it, and naming only the nodes it adds:

```
gaggle commit --digest-of sync --corpus <where the old one lived> --supersedes <old digest> --take <new node> -m "<statement>" --body "<account>"
```

A notice that the old digest "lived in" another place means the corpus moved: supersede again in the right place unless the move was meant.

5. Go one level up. The digest there is now stale, since the one below it was replaced. Read it against the new one. **If its wording still holds, confirm it and stop:**

```
gaggle commit --confirm <digest> -m "<digest> still covers <corpus>"
```

If it does not hold, rewrite it the same way and go up again.

Confirm only a digest whose account already says what changed under it. A node that joined the digest's own corpus is hidden once the digest is confirmed, so confirm over it only when the body already states what the node states; otherwise rewrite.

Done when `gaggle status` reports no stale digest.

## The tidy pass

One routine that brings the whole context history in order. Run it when a person asks, or accepts the offer the gaggle skill makes at the end of a task. It runs only on the gaggle branch `main` (two branches that each write a digest of one corpus block their merge) and never unattended. Leave every statement worded as it is: restating is the **restate** skill's work.

1. **Rewrite the stale digests,** as above.
2. **Check the corpus names** against the project's vocabulary. Where a term has changed, rename the corpus (below).
3. **Take naked nodes into the corpora that exist.** Go through all of them on the first pass, and through those made since the last one after that. Give each corpus its new digest, with the paragraphs rewritten that the taken nodes touch. Check the digest's line again: a node it does not lead to stays at the top.
4. **Look at the digests that have grown,** past about 40 nodes or 1,000 words of body, and propose to partition the ones that lend themselves to it (below).
5. **Propose new groups** among the naked nodes that are left. Give the person the line each would come to and what it holds, and digest only the groups they agree to. "Tidy it up, fold what you think fits" is agreement given beforehand.
6. **Leave the marker,** also when nothing was folded. `gaggle status` counts new naked nodes from it, and without it the next session offers the same pass again:

```
gaggle commit --chore --label tidy -m "Tidied: <n> nodes folded, <n> left at the top" --body "<what was folded, renamed, and left at the top and why>"
```

Tell the person in plain words what is now behind one line, what was renamed or partitioned and how much is still shown in full, so they can object.

Done when `gaggle status` reports no stale digest, the marker is made, and you can say for every node still at the top since the last pass why it stays: every session needs it, it is `open`, it is being worked on, or it fits no group yet.

## Partitioning a digest

To **partition** a digest is to give parts of its corpus digests of their own, inside it. The top keeps its one line, and a session that opens the corpus reads a line for each part and opens only the one it needs.

Size is a reason to look, not a reason to partition. Past about 40 nodes or 1,000 words of body, ask whether the corpus has layers.

**A good idea when all of these hold:**

- **A task needs one part, not the whole.** Name the last few tasks that opened the corpus, or the likely next ones: each lands in one part.
- **Each part comes to something.** It has a line of its own that another line of reasoning could rest on, and about 8 nodes or more. Nodes that fit no part stay directly in the corpus; if that is most of them, there are no parts yet.
- **The edges are clear.** Few nodes belong to two parts, and a change in one part seldom touches another. That is the other gain: a new node then makes one short digest stale, and the outer one often only needs a confirmation.
- **The whole still comes to something.** The outer line holds over all the parts and leads a session to them.

**A bad idea when any of these holds:**

- **It is read as a whole:** steps that follow from each other, the premises of a conclusion, a procedure. Whoever opens it would open every part.
- **It is looked up by name:** an index, such as a vocabulary.
- **It is only wordy.** Shorten the body first.
- **It is being reworked,** so the edges will move. Wait until it settles.
- **The parts would be named by time or by kind** ("early decisions", "open questions", "the rest") and not by what they are about.
- **The parts share no line** beyond "various things about X". They are separate subjects: tell the person, and give them digests side by side at the top.

Each layer is one more step before a session reaches a node, and one more line that has to lead to it. So check a rule or a thing a person said at both levels: the outer line states it, or the node goes back to the top. Two layers are enough until one part has itself grown so that all of the above holds for it.

Propose it to the person as you would a new group, with the outer line and the line of each part. Then work from the inside out:

1. Commit a digest for each part, placed in the corpus with `--corpus`, taking its nodes:

```
gaggle commit --digest-of push --corpus sync --take p2 --take p4 … -m "<statement>" --body "<account>"
```

2. Rewrite the outer digest, superseding the old one. A part's paragraphs move to its own digest; the outer body keeps a sentence or two for each part, citing the part's digest, and full paragraphs only for the nodes directly in the corpus.

Done when `gaggle corpus sync` shows one line for each part and none of the nodes in it, and `gaggle status` reports no stale digest.

To undo a part, supersede its digest with a chore. Its nodes are then directly in the outer corpus again; rewrite the outer digest to take their account back in.

## Renaming a corpus

A digest that supersedes the digest of a corpus with another name renames that corpus: every node of it belongs to the new name, and the old name leads there. Name no nodes with `--take` that are already in it:

```
gaggle commit --digest-of report --supersedes <digest of bake> -m "<statement>" --body "<account>"
```

`commit` says so ("bake is now report, 18 nodes"). If you see that line without having meant a rename, supersede the new digest with one of the old name. Superseding the digests of two corpora in one digest joins them.

## An index digest

Most digests say what a corpus comes to. Some corpora are instead a set of entries that sessions look up by name: the terms of a vocabulary, the options of a command, the fields of a format. A line that sums such a corpus up ("The vocabulary is fixed") hides the one thing every session needs from it, which is what entries exist.

For such a corpus, write an **index digest**:

- **The line names every entry,** as in "The fixed terms: node, statement, chore, path, branch." A session then knows from the context alone which words are defined, and opens the digest for a definition.
- **The body gives each entry a paragraph of its own,** starting with the entry's name and ending with the node it rests on, so `gaggle show <digest>` reads as the reference page.
- **A new entry makes the digest stale,** and the rewrite adds its name to the line and a paragraph to the body. Never confirm an index digest over a new entry.

Use it only when both hold: the entries are parallel (each could be read without the others), and sessions need to know which entries exist far more often than they need any one in full. A corpus of reasoning that leads somewhere gets an ordinary digest; listing its nodes' topics in the line says nothing.

`gaggle commit` warns when the line passes 160 characters, as an index line often does. Keep each name short and let the warning stand. When the line no longer fits one screen line or two, the entries belong in more than one index, side by side: never partition an index, since a name moved a level down is no longer seen.

## A conclusion as a digest

A digest can also stand for a line of reasoning: the nodes under it are premises, and its line is what follows from them. The tests under "When a digest is warranted" are for summaries and do not apply here: two premises are enough, at any length of context. Write a conclusion as a digest when the premises exist to reach it, so that sessions need the conclusion and not the steps.

- **A premise that sessions need on its own is not taken.** A digest hides what it takes. A standing decision or a rule for working stays a plain node: write the conclusion as a plain node too, and name the premise in its body.
- **The line states the conclusion,** and the body gives the argument, each step ending with the premises it rests on.
- **Name the corpus after what is concluded.**
- **When a premise is superseded, the digest is stale.** Read the conclusion against the change. If it still follows, confirm it. If it does not, rewrite it, and name the new conclusion in your reply like any node: a conclusion that changes is a decision that changes.
- **When the conclusion is overturned and the premises still hold,** supersede the digest with a plain statement and `--unfold`: the premises come back into the context as nodes of their own.

## When the top fills with digests

The same step works a level up: write a digest of a new corpus that takes the digests belonging together, as in `--digest-of infrastructure --take <digest of sync> --take <digest of storage>`. `gaggle commit --digest` writes the digest of the top itself, which names no corpus and takes no nodes: one line for the whole path.

## Refusals

- **"would have two digests in …":** a corpus has one current digest in each place. Add `--supersedes <the other one>`.
- **"under itself":** the digest would sit in a corpus that already sits under its own. Place it elsewhere.
- **In a merge**, two digests of one corpus from the two sides: supersede one of each pair on the merge commit, then rewrite the one that is left, which is stale.

To unfold a corpus for good, supersede its digest with a chore: `gaggle commit --chore -m "sync is read in full again" --supersedes <digest>`.
