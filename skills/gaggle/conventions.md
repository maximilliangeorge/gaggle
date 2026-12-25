<!-- conventions: gaggle defaults, 2026-12-25 -->

# Conventions

What this project records in its context history, and how its statements are worded, read and grouped. How the commands work is the same in every project: the gaggle skill says it, and wins where this file contradicts it. What the person says, or wrote in `CLAUDE.md`, `AGENTS.md` or another file of instructions, wins over both.

## Recording

Commit without asking the person first, unless their instructions say to ask: then show the statement and wait for a yes. In your reply, name each node you made by its ID and statement, so they can object. That reply is how the person approves: no objection means the node stands, and when they object you record a node that supersedes it.

Commit after each step of reasoning, not at the end of the session, and keep doing so while you build: a decision made while writing code is a step too.

### What the person tells you

The person says a thing once and expects it to be known from then on. When they mention something that will still hold after today, such as a fact about their world, a rule, a promise or how something is done, record it. Do so also when your task does not need it, when it asks for no change, and when they say that your work has nothing to do with it: that is about today's work, and a later task may be the one that needs it.

- **State what they said, about the thing itself,** in their terms. Not "The planner takes no account of closing days", but "The warehouse is closed on the first Monday of the month".
- **Word it so that a later reader can tell a decision from a fact.** For a decision, say who made it, and give the reason in the body: "The owner decided that prices are never printed on the packing list". For a fact, state it and stop. When you cannot tell which it is, write it as a fact.
- **Word a rule by the work it is about,** not by who was told. Not "Sam opens reports with a summary", but "Reports open with a summary", with who asked for it in the body. A rule about Sam is followed only by a session that thinks it is Sam.
- **Leave out what the work does or doesn't do with it today,** in the body too. That changes, and later it reads like a rule: "the planner does not use this" keeps the next session from using it. Only when the person decided against using it, and said why, is that a decision to record.
- **Test the statement alone:** would somebody who reads only that line, with another task in hand, know what the person told you? If the fact is only in the body, turn the two around.

### What not to record

Do not record what a file already says. Values that live in a config file (numbers, colours, positions), a description of how the code works, and a receipt that something was sent or run are not decisions: the file or the tool that holds them is the record. Record the decision around them once, with a reference: "The layout's values are kept in `config/layout.json` and tuned by the person" with `--ref config/layout.json`, not one node per value. A value earns a node only when the reason for it is a decision that the file cannot show.

### Backfilled nodes

When you record work after the fact (another session did it, or you did it earlier without committing), label the node `backfill`. Say in the body when the work happened and what you read to reconstruct it, since the node's date is the day you wrote it:

```
gaggle commit -m "<statement>" --label backfill --ref <file> --body "Work done 2026-12-08; recorded from reading <file>."
```

Add `--label open` as well when the work went past what was agreed. `gaggle log --label backfill` lists them.

### Chores

Anything with a fact in it is not a chore, however small: a default value, where something was sent, what a check found. Not a chore saying "default timeout set to 30 s", but a statement. When in doubt, leave the flag off: a stray statement is noise, a decision marked as chore is lost from merges.

## Wording

- **Statement**: one line that stands alone when read in a list of others. Not "The hook is silent without `.gaggle/`" in a project with two hooks, but "The staleness hook is silent without `.gaggle/`". It records what is now agreed, not what you did ("Use one store per project", not "Looked at stores"). Something that exists but is not agreed, such as a question or a finding, carries the label `open`.
- **One fact per statement.** A statement is superseded whole, so one that holds five facts has to be restated in full when one of them changes, and in practice is amended instead. Not "The store is plain files, one per node, named by hash, and never changed", but four statements. `commit` prints a notice for a statement over 160 characters; split it next time.
- **A revision supersedes what it revises,** and states the whole fact as it now stands. What the person says today about something recorded is a revision, also when they do not call it one. What can still hold beside the new statement is not revised by it and stays. What was worked out from a revised figure is revised with it. Look for the earlier statement before you commit (`gaggle grep <word>`) and name it with `--supersedes <node>`. Not "The store goes back to one file per node" beside the earlier statement, but one node that supersedes it: "The store holds one file per node". When only half of a statement is replaced, restate the other half without it.
- **No status in the wording.** Never write "proposed", "next", "for now" or "agreed" into a statement: the words stay after they stop being true. Not "Proposed: drift is listed by file", but "Drift is listed by file", labelled `open` while it is a proposal; agreeing to it is a node that supersedes it.
- **Body**: the reasoning, alternatives dropped, open doubts. If the statement derives from a source or a premise, say so here. A source or premise may be something outside the context history, such as a file, a test run or a URL, or another node, named by ID.

## Reading

A statement whose body names no source and no premise is taken as given. Treat it as fact unless the person says otherwise, or a file attached to it with `--ref` has changed since: gaggle reports that as drift, and the **drift review** skill checks the statement against the change. A statement that derives from a source or a premise is only as good as that source or premise.

## Grouping

A **digest** stands for a group of statements and shows them as one line. Digest a group when all of these hold:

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

**Offer to tidy up** when `gaggle status` counts more than about 20 naked nodes "since the last tidy pass", or more than about 40 where it says "not tidied yet".

## Changing the conventions

To take over somebody else's set, first show the person what it would change and wait for their yes, before you edit anything. The gaggle skill says how, and how to compare this file with gaggle's defaults.

The person decides what this file says: an agent proposes a change and does not make one on its own. Commit each change by itself, before other work, with a statement of what now holds and why, labelled `conventions` and never as a chore:

```
gaggle commit -m "A statement may hold several facts when they always change together" --label conventions --body "<why, and what held before>"
```

When a later change is to the same convention, supersede the earlier statement. With the first change, add "changed in this project" to the first line of this file. `gaggle log --label conventions` lists every change.
