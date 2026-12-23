---
name: gaggle
description: Record and read reasoning in a project's context history, kept by gaggle. Use when a project has a `.gaggle/` folder or a context history, when starting a session that should build on earlier sessions' decisions, when a decision is made, revised or abandoned, or when asked to branch, backtrack or compare branches.
---

# gaggle

`gaggle` keeps a project's **context history**: its decisions, what they rest on, and what the person has told it, session after session. Technically it is a git-style graph of reasoning, the **context graph**, and these instructions call it "the graph" where they describe how it works. Each **node** carries a one-line **statement**, an optional body and **references** to files. A **branch** names one line of thinking; the **head** is the node you work from. The **path** is the head's ancestry. Working documents live in `.gaggle/files/` and swap when the head moves. `gaggle help` lists every command; add `--json` to any command for structured output.

## Talking to the person

The person does not read gaggle's output and may not know its terms. When you tell them something about it:

- Say "the context history", not "the graph" or "the context graph", and "a gaggle branch" where a git branch could be meant. "Graph" is the technical word, as "commit graph" is for git; use it only when the person asks how gaggle works. A project has other branches, and the short form leaves the person guessing. For git, say "push the context history onto the `gaggle` git branch".
- Say that it is about gaggle, and what it means for them. Do not pass on a warning in gaggle's own words (pinned, dirty, drifted, detached, superseded). Not "the references are pinned to ebd6cbd and marked dirty", but "I recorded this in the context history. `prototypes/` is not committed to git yet, so gaggle cannot tell me later if those files change. If you commit the folder, I will record the files again so it can."
- Do not use one of gaggle's own names (digest, corpus, drift, chore) as if the person knew it. Say what the thing is and what it does for them, and give the name once at most. Not "the corpus sync has a stale digest", but "One part of the context history, about syncing, is shown to sessions as a one-line summary, and that summary no longer covers three newer decisions. I will rewrite it before relying on that part."
- When you tell them about a problem, say what would fix it and who does it. A problem with no next step leaves the person to work it out.
- Leave out what they cannot act on. A warning that changes nothing for them belongs in the node's body, not in your reply.

## Starting a session

1. `gaggle status`: branch, head, unsaved documents, code, drift, context, open statements, merge in progress. The gaggle plugin prints it when a session starts; run it yourself if you do not see it.
2. `gaggle context --brief`, then `gaggle context --expand <node>` for the recent part in full. Work from the context history itself, never from a report (a prose summary a project may keep for people, such as `.gaggle/files/CONTEXT.md`): it is a copy for readers and can be behind.
3. Act on what `status` reports:
   - **"N commits since the head node was made":** code was committed after the last node. Read the `git log` range on that line. Work in it that no node describes was done by a session that recorded nothing: record it now as backfilled nodes (below), before your own task. If the nodes already describe it, go on.
   - **Drift:** run the **drift review** skill before relying on the drifted statements.
   - **A `Report:` line saying a report is behind:** nothing your work depends on. At a natural stop, tell the person that the summary written for readers is that many statements behind, and offer to update it (the **report** skill).
   - **"Corpora: … N stale":** a digest no longer covers its part of the reasoning. Run the **digest** skill before relying on that part. Naked nodes, which are in no part yet, are not for the start of a session: see "Finishing a task".
   - **Open:** read them (`gaggle context --label open --brief`) and tell the person which ones touch your task.
   - **A merge in progress:** run the **merge** skill.

Done when you can name the head and the statements your task rests on.

**One graph per repository.** gaggle uses the graph of the git repository you run it from, and `status` and `commit` print that repository's folder on their `Project:` line. In a session that spans two repositories, each has its own graph: run gaggle from inside the repository the work belongs to, and check the `Project:` line before you commit. A reference cannot reach into the other repository; name it with a URL or in the body.

## Building context

Every command looks only at the head's path. Reach wider on purpose:

- `gaggle context <branch>` or `--all` for another branch or the whole graph.
- `gaggle context --with <node>` to borrow one node from elsewhere.
- A line such as `a1b2 [digest of sync, 22 nodes] …` stands for a whole part of the reasoning, a corpus. `gaggle show a1b2` gives the full account; `gaggle corpus sync` lists the statements behind it, and `gaggle context --unfold sync` shows the context with them in full. A digest among them stands for a part of that part: open it the same way. Open a corpus only when your task reaches into it. The **digest** skill writes these.
- `gaggle context --label <l>` for only the statements with a label, and `--without-label <l>` to leave a label out, when the path is long and your task needs one part of it.
- `gaggle grep <text>`, `gaggle log --label <l> --author <a> --since <node>`, `gaggle show <node>…` for lookups.
- `gaggle diff <a> <b>` to compare two branches; `gaggle refs <file>` for the decisions resting on a file.

Whether to open the files behind references is your call; a reference printed with `[drifted → …]` points at a file that has changed since.

### Reading a statement

A statement whose body names no source and no premise is taken as given. Treat it as fact unless the person says otherwise, or a file attached to it with `--ref` has changed since: gaggle reports that as drift, and the **drift review** skill checks the statement against the change. A statement that derives from a source or a premise is only as good as that source or premise.

## When a request does not fit the context history

What a person asks for and what they said earlier can point to different results, and they may not have noticed. Never settle that silently. This holds only where the earlier statement would change the result: one that just answers a detail is followed without a word.

- **They mention the earlier decision, or plainly know of it:** do what they ask, without asking again, and supersede the decision.
- **The request would undo a decision they do not mention, or a wrong guess is hard to take back** (it reaches other people, removes something, costs money): ask before you do that part, and give the reason the decision was made. Do the rest.
- **The request can be read in two ways and a wrong guess is easy to undo:** take the reading that fits what they said before, do the work, and tell them what you chose and why.

Say it near the top of your reply, in a sentence or two that they can answer with yes or no, and in their words: what they said and about when, never only a node's ID. "The dates have the day first, as you asked for in March, though your example has the month first. Is that right?" Record their answer, so that no later session asks again.

## Recording

Commit without asking the person first. In your reply, name each node you made by its ID and statement, so they can object. That reply is how the person approves: no objection means the node stands, and when they object you record a node that supersedes it. A project's own instructions on asking win over this rule.

Commit after each step of reasoning, not at the end of the session, and keep doing so while you build: a decision made while writing code is a step too. One node, one statement:

```
gaggle commit -m "<statement>" [--body "<why>"] [--ref <file or URL>]…
```

- **Statement**: one line that stands alone when read in a list of others. It records what is now agreed, not what you did ("Use one store per project", not "Looked at stores"). For something that exists but is not agreed, see Open statements.
- **One fact per statement.** A statement is superseded whole, so one that holds five facts has to be restated in full when one of them changes, and in practice is amended instead. Not "The store is plain files, one per node, named by hash, and never changed", but four statements. `commit` prints a notice for a statement over 160 characters; split it next time.
- **No status in the wording.** Never write "proposed", "next", "for now" or "agreed" into a statement: the words stay after they stop being true. A proposal is an open statement of the thing itself (see Open statements), and agreeing to it is a node that supersedes it.
- **Body**: the reasoning, alternatives dropped, open doubts. If the statement derives from a source or a premise, say so here. A source or premise may be something outside the context history, such as a file, a test run or a URL, or another node, named by ID.
- **References**: the files and URLs the statement rests on. A file is pinned to the current code commit. When the file has uncommitted changes, gaggle keeps a copy of what you read and checks drift against that, so you can commit a node before the code is committed. A warning about `dirty` or "not tracked by git" now appears only for a folder or a very large file, which cannot be copied: say in the body what you read. Do not reference a generated file, such as a copy of the gaggle documents that a project writes into `docs/`: it changes each time it is regenerated, so the reference drifts with nothing decided. Say in the body which working document the statement rests on.
- **Documents**: edit `.gaggle/files/` in place; `commit` saves every change with the node. There is no staging.
- **Labels**: `--label <word>` to group nodes your own way. No list is enforced.
- **Corpus**: leave it out. A node is committed in no corpus, and the **digest** skill places it later.

### What the person tells you

The person says a thing once and expects it to be known from then on. When they mention something that will still hold after today, such as a fact about their world, a rule, a promise or how something is done, record it. Do so also when your task does not need it, when it asks for no change, and when they say that your work has nothing to do with it: that is about today's work, and a later task may be the one that needs it.

- **State what they said, about the thing itself,** in their terms. Not "The planner takes no account of closing days", but "The warehouse is closed on the first Monday of the month".
- **Word it so that a later reader can tell a decision from a fact.** For a decision, say who made it, and give the reason in the body: "The owner decided that prices are never printed on the packing list". For a fact, state it and stop. When you cannot tell which it is, write it as a fact.
- **Leave out what the work does or doesn't do with it today,** in the body too. That changes, and later it reads like a rule: "the planner does not use this" keeps the next session from using it. Only when the person decided against using it, and said why, is that a decision to record.
- **Test the statement alone:** would somebody who reads only that line, with another task in hand, know what the person told you? If the fact is only in the body, turn the two around.

### What not to record

Do not record what a file already says. Values that live in a config file (numbers, colours, positions), a description of how the code works, and a receipt that something was sent or run are not decisions: the file or the tool that holds them is the record. Record the decision around them once, with a reference: "The layout's values are kept in `config/layout.json` and tuned by the person" with `--ref config/layout.json`, not one node per value. A value earns a node only when the reason for it is a decision that the file cannot show.

### Superseding

When a statement replaces earlier ones, name them: `--supersedes <node>` (repeatable). The old nodes drop out of the context. The tool never infers this from wording, so a revision without `--supersedes` leaves both statements in the context, contradicting each other.

An amendment always supersedes and restates. If you are about to write "in place of", "goes back to", "no longer", "stays" or "is out", an earlier statement is changing: find it, supersede it, and state the whole fact as it now stands.

To find what your new statement replaces, look where it is likely to be, not through the whole context: `gaggle refs <file>` for the statements resting on the file you are about to reference, or `gaggle grep <word>`. After a commit with `--ref`, gaggle lists the statements that rest on the same file ("Also resting on …"), or gives their number when more than five do. Read that list every time. If your node replaced one and you forgot to say so, settle it at once with the line gaggle prints: `gaggle commit --chore -m "<old> is replaced by <new>" --supersedes <old>`.

**Never change a digest without first reading the nodes under it and making the change there.** A digest is a line such as `a1b2 [digest of <name>, 22 nodes] …`, and it only reports what those nodes say or what follows from them. `gaggle corpus <name>` lists them. Supersede the one that changed with a plain statement; gaggle then reports the digest as stale, and the **digest** skill rewrites it from the nodes. `commit` refuses a plain statement that supersedes a digest while nodes under it would come back. Two cases are not a mistake: when the whole part is dropped, supersede the digest and every node under it in one statement; when a conclusion is overturned and the nodes under it still hold, add `--unfold`.

### Open statements

Some things need recording though nobody agreed to them: work that went past what the graph agreed, a finding that conflicts with a statement, a question. Record each as a statement of the fact, labelled `open`, and supersede nothing:

```
gaggle commit -m "The prototype adds a second layout, which is not agreed" --label open --body "<what conflicts, naming the nodes>"
```

Name the nodes it conflicts with in the body. Both stay in the context until the person settles it, with a node that supersedes the open node and, if the decision changed, the agreed one. `gaggle status` counts them and `gaggle context --label open --brief` lists them; tell the person about each one you add.

A proposal is recorded the same way: state the thing itself ("Drift is listed by file"), label it `open`, and leave "proposed" out of the wording. When the person agrees, or the thing is built as proposed, commit a node that supersedes the open one and states it without the label. Until that node exists the proposal still counts as open, whatever a later statement says. After a commit that supersedes no open statement, gaggle lists the open ones ("Open: …"), newest first. Read that list every time: if your node carried one out or answered it, settle it at once with the line gaggle prints.

### Backfilled nodes

When you record work after the fact (another session did it, or you did it earlier without committing), label the node `backfill`. Say in the body when the work happened and what you read to reconstruct it, since the node's date is the day you wrote it:

```
gaggle commit -m "<statement>" --label backfill --ref <file> --body "Work done 2026-12-08; recorded from reading <file>."
```

Add `--label open` as well when the work went past what was agreed. `gaggle log --label backfill` lists them.

### Chores

`--chore` marks a node that no later session needs to read: a typo fix, reformatting, an update of a report, a confirmation from a drift review or of a digest, a node that only supersedes one you forgot to. Chores stay out of the context and merge lists; their document edits still apply. Anything with a fact in it is not a chore, however small: a default value, where something was sent, what a check found. When in doubt, leave the flag off: a stray statement is noise, a decision marked as chore is lost from merges.

### Author

Set the author to describe the situation, through `GAGGLE_AUTHOR` or `--author`:

- `claude (unattended)` when no person is present;
- `claude with <name>` when working with someone.

## Finishing a task

**Before you say a task is done**, check that the work and the context history still agree. Where they don't, settle it, by fixing the work or superseding the statement, rather than leaving both. Ask the person when in doubt.

**Offer to tidy up** when the context history has grown. Look at the `Corpora:` line of `gaggle status`: more than about 20 naked nodes "since the last tidy pass", or more than about 40 where it says "not tidied yet". Then tell the person so in one line at the end of your reply, and offer it: "31 decisions in the context history are not grouped yet; shall I tidy them?" On yes, run the tidy pass of the **digest** skill. Offer it once in a session, and carry on as usual when they decline. Make no offer when no person is present, or on another gaggle branch than `main`.

## Branching and backtracking

- New branch from here: `gaggle branch <name>` (the worktree moves onto it).
- Back to an earlier point: `gaggle checkout <node>`, then `gaggle branch <name>`.
- Switch branch: `gaggle checkout <branch>`. Commit or discard document edits first; checkout refuses while documents have unsaved changes.
- Adopt one idea from another branch: `gaggle cherry-pick <node>`. It copies the statement, body and references, not document edits.
- Join two branches: the **merge** skill.

Nothing is deleted: `gaggle branch -d` removes only the pointer.

## When a command refuses

A refusal exits non-zero with a reason and a `try:` line (JSON: `error.reason`, `error.hint`). Run the hint. When the refusal says the project has no context history yet, suggest the **setup** skill to the person instead of creating a graph yourself. If `commit` reports your node "sits off the branch", another agent moved the branch first: your node is saved; run `gaggle branch <name>` and then `gaggle merge <their branch>`.

## Syncing

`gaggle push` and `gaggle pull` carry the graph on the project's `gaggle` git branch. Run them when the person asks, or as the project's instructions say.

Until it is pushed the graph exists on one machine only. At the end of a session in which you made nodes, look at the `Push:` line of `gaggle status` and, when it shows nodes not pushed and the project has a remote, tell the person how many and that `gaggle push` would back them up. Pushing stays their call.

## Updates

When `gaggle status` warns that gaggle is out of date, tell the person; `gaggle update` updates the tool and these skills. Run it only when they ask.

After an update, tell the person to restart the session so the new skills load. When the update's output says the conventions for statements changed (`conventionsChanged` in JSON), the statements already in a project's graph may break the new ones: tell the person, and in the new session offer the **restate** skill over every branch. The same holds for each other project with a context history.
