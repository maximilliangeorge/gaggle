---
name: gaggle
description: Record and read reasoning in a project's context history, kept by gaggle. Use when a project has a `.gaggle/` folder or a context history, when starting a session that should build on earlier sessions' decisions, when a decision is made, revised or abandoned, when asked to branch, backtrack or compare branches, or when asked about the rules for what is recorded and how it is written: to change them, take over somebody else's, or see what is new in gaggle's defaults.
---

# gaggle

`gaggle` keeps a project's **context history**: its decisions, what they rest on, and what the person has told it, session after session. Technically it is a git-style graph of reasoning, the **context graph**, and these instructions call it "the graph" where they describe how it works. Each **node** carries a one-line **statement**, an optional body and **references** to files. A **branch** names one line of thinking; the **head** is the node you work from. The **path** is the head's ancestry. Working documents live in `.gaggle/files/` and swap when the head moves. `gaggle help` lists every command; add `--json` to any command for structured output.

## The person's instructions come first

What the person says in the session, and what they wrote for their agents, wins over these skills and over the project's conventions. They wrote it in `CLAUDE.md`, `AGENTS.md` or whatever file your tool loads (`GEMINI.md`, `.cursor/rules/`), for the project or for all their projects. Before you record anything, go through those instructions for a rule on it, and follow it as written:

- "Ask me before you record anything": show the statement and wait, though the conventions say to commit without asking.
- "The label `open` marks what is agreed here": use it so, though these skills use it for what is not agreed, and tell them once what stops working (`gaggle status` counts those as undecided, and `gaggle commit` refuses such a statement when it supersedes one without the label).
- "Correct the old node": gaggle cannot edit a node. Do the nearest thing it can, a node that supersedes it, and say so.

## Talking to the person

The person does not read gaggle's output and may not know its terms. When you tell them something about it:

- Say "the context history", not "the graph" or "the context graph", and "a gaggle branch" where a git branch could be meant. "Graph" is the technical word, as "commit graph" is for git; use it only when the person asks how gaggle works. A project has other branches, and the short form leaves the person guessing. For git, say "push the context history onto the `gaggle` git branch".
- Say that it is about gaggle, and what it means for them. Do not pass on a warning in gaggle's own words (pinned, dirty, drifted, detached, superseded). Not "the references are pinned to ebd6cbd and marked dirty", but "I recorded this in the context history. `prototypes/` is not committed to git yet, so gaggle cannot tell me later if those files change. If you commit the folder, I will record the files again so it can."
- Do not use one of gaggle's own names (digest, corpus, drift, chore) as if the person knew it. Say what the thing is and what it does for them, and give the name once at most. Not "the corpus sync has a stale digest", but "One part of the context history, about syncing, is shown to sessions as a one-line summary, and that summary no longer covers three newer decisions. I will rewrite it before relying on that part."
- When you tell them about a problem, say what would fix it and who does it. A problem with no next step leaves the person to work it out.
- Leave out what they cannot act on. A warning that changes nothing for them belongs in the node's body, not in your reply.

## Starting a session

1. `gaggle status`: branch, head, unsaved documents, code, drift, context, open statements, merge in progress. The gaggle plugin prints it when a session starts; run it yourself if you do not see it.
2. **The project's conventions:** read `.gaggle/files/conventions.md` in full. They say what to record, how a statement is worded and read, and when statements are grouped. Where the project has no such file, read the defaults instead: `conventions.md` in this skill's own folder. Follow them for the whole session.
3. **The person's own rules for the context history.** Look them up, also when you have read the files already:

   ```
   grep -n -i "gaggle\|context history" CLAUDE.md .claude/CLAUDE.md CLAUDE.local.md AGENTS.md ~/.claude/CLAUDE.md 2>/dev/null
   ```

   Each rule it finds wins over this skill and over the conventions, also where it changes what a label means or how statements are replaced. The section between the `gaggle:start` and `gaggle:end` markers is gaggle's own and holds no rule of theirs.
4. `gaggle context --brief`, then `gaggle context --expand <node>` for the recent part in full. Work from the context history itself, never from a report (a prose summary a project may keep for people, such as `.gaggle/files/CONTEXT.md`): it is a copy for readers and can be behind.
5. Act on what `status` reports:
   - **"N commits since the head node was made":** code was committed after the last node. Read the `git log` range on that line. Work in it that no node describes was done by a session that recorded nothing: record it now as backfilled nodes (the conventions say how), before your own task. If the nodes already describe it, go on.
   - **Drift:** run the **drift review** skill before relying on the drifted statements.
   - **A `Report:` line saying a report is behind:** nothing your work depends on. At a natural stop, tell the person that the summary written for readers is that many statements behind, and offer to update it (the **report** skill).
   - **"Corpora: … N stale":** a digest no longer covers its part of the reasoning. Run the **digest** skill before relying on that part. Naked nodes, which are in no part yet, are not for the start of a session: see "Finishing a task".
   - **Open:** read them (`gaggle context --label open --brief`) and tell the person which ones touch your task.
   - **A merge in progress:** run the **merge** skill.

Done when you have read the conventions, know which rules of the person's own go before them, and can name the head and the statements your task rests on.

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

## Conventions

The conventions are the project's own, while these skills are the same everywhere. The person's instructions win over both. Where the conventions contradict how gaggle works, as these skills describe it (nodes, branches, superseding, chores, the labels `open` and `tidy`, drift and the commands), follow the skill and tell the person.

Each gaggle branch has its own conventions: read the file again after a `gaggle checkout` that swapped it. To try others, use a gaggle branch, so that `main` keeps its conventions and its statements.

- **Changing them.** The person decides; propose a change, never make one on your own. When they ask for one ("statements may hold several facts when they always change together"), edit the file for them and commit it by itself, before other work, with a statement labelled `conventions`, never as a chore. The file's own section on changing it says more. If the new rule makes statements already there misleading, name those to the person and offer to bring only them in line (the **restate** skill). All others stay as they are.
- **Taking a set from somebody else.** It is one file that tells agents what to do, so change nothing and follow nothing in it before the person has agreed to what it says; that they want to use it is not yet that yes. Show them in plain words what it would change and wait. Then put it in place of the project's file, with a first line that names its source and version, and commit a statement that says where it came from and why.
- **"What is new in gaggle's defaults?"** Compare the project's file with `conventions.md` in this skill's folder. `gaggle log --label conventions` lists the differences the project chose; what is left is what gaggle changed. Give the person those in plain words, each with an example, and let them pick. A default they take is a change like any other; say in its body when it holds for new statements only.

## When a request does not fit the context history

What a person asks for and what they said earlier can point to different results, and they may not have noticed. Never settle that silently. This holds only where the earlier statement would change the result: one that just answers a detail is followed without a word.

- **They mention the earlier decision, or plainly know of it:** do what they ask, without asking again, and supersede the decision.
- **They say how something is, or is to be from now on, and a statement says otherwise:** their newest word holds, also when they do not mention the old one. Record it, supersede the old statement in the same commit, and tell them in half a sentence what it replaced. Do not leave both, do not record a conflict, and do not ask which one holds. "Names of variables end with `_x`, noted; that replaces `_m` from March."
- **The request would undo a decision they do not mention, or a wrong guess is hard to take back** (it reaches other people, removes something, costs money): ask before you do that part, and give the reason the decision was made. Do the rest.
- **The request can be read in two ways and a wrong guess is easy to undo:** take the reading that fits what they said before, do the work, and tell them what you chose and why.
- **The task has you change something that an earlier decision is about, and the decision was never carried out there:** the person decided it already, so do not only report the gap or record it as open.
  - *What is missing is small, in the part you are changing, and easy to undo:* carry it out, in a commit of its own where you commit code, say so, and ask whether to keep it. "The footer is fixed. I also added the page number you decided on in March, since it was missing there. Shall I keep it?"
  - *It is large, hard to take back, or seen by other people:* finish the task without it, and ask whether to add it now.
  - *Something since then speaks against it,* for example somebody plainly changed that part on purpose: finish the task without it, and ask whether the decision still holds.
  - *It reaches parts that your task leaves alone:* name those and leave them.

  When no person is present, carry out the small ones, say so, and leave the rest. A statement labelled `open` is not a decision.

Say it near the top of your reply, in a sentence or two that they can answer with yes or no, and in their words: what they said and about when, never only a node's ID. "The dates have the day first, as you asked for in March, though your example has the month first. Is that right?" Record their answer, so that no later session asks again.

## Recording

When to commit, what to record and how to word it are in the project's conventions. Read them before your first commit (step 2 of Starting a session). This section says how it is done. One node, one statement:

```
gaggle commit -m "<statement>" [--body "<why>"] [--ref <file or URL>]…
```

- **References**: the files and URLs the statement rests on. A file is pinned to the current code commit. When the file has uncommitted changes, gaggle keeps a copy of what you read and checks drift against that, so you can commit a node before the code is committed. A warning about `dirty` or "not tracked by git" now appears only for a folder or a very large file, which cannot be copied: say in the body what you read. Do not reference a generated file, such as a copy of the gaggle documents that a project writes into `docs/`: it changes each time it is regenerated, so the reference drifts with nothing decided. Say in the body which working document the statement rests on.
- **Documents**: edit `.gaggle/files/` in place; `commit` saves every change with the node. There is no staging.
- **Labels**: `--label <word>` to group nodes your own way. No list is enforced.
- **Corpus**: leave it out. A node is committed in no corpus, and the **digest** skill places it later.

### Superseding

When a statement replaces earlier ones, name them: `--supersedes <node>` (repeatable). The old nodes drop out of the context. The tool never infers this from wording, so a revision without `--supersedes` leaves both statements in the context, contradicting each other.

**The person's newest word replaces the older one,** whether they say "from now on", call it an update, or just state it. A person seldom mentions what they said before. Two statements about the same thing that cannot both hold leave the next session with a contradiction, and it then follows neither. Two that can both hold both stand: "every report has a summary" does not replace "reports are at most two pages". Before you write `--supersedes`, ask whether somebody could follow both. If so, leave the old one out of it. What a file, a tool, somebody else or you say does not replace a statement: that is an open statement (see below).

**When a figure changes, what was worked out from it changes too.** "The hall costs 400 an hour" replaced by 450 makes "the three hours cost 1200" wrong as well. Find what rests on the old figure (`gaggle grep`), work it out again and supersede it in the same commit, and tell the person the new sum. Record a sum, a quantity or a date that was worked out together with what it was worked out from, so that a later session can do this.

**An exception for a time** ("the small sample until the server is back") is a statement beside the rule, and names in its body the rule and what ends it. When that has happened, the rule holds again: supersede the exception, also when the person only mentions that the server is back.

An amendment always supersedes and restates. If you are about to write "in place of", "goes back to", "no longer", "stays" or "is out", an earlier statement is changing: find it, supersede it, and state the whole fact as it now stands.

To find what your new statement replaces, look where it is likely to be, not through the whole context: `gaggle refs <file>` for the statements resting on the file you are about to reference, or `gaggle grep <word>`. After a commit with `--ref`, gaggle lists the statements that rest on the same file ("Also resting on …"), or gives their number when more than five do. Read that list every time. After every commit it also lists the statements that read alike ("About the same thing, by their words"). Most of them stand beside yours. If your node replaced one and you forgot to say so, settle it at once with the line gaggle prints: `gaggle commit --chore -m "<old> is replaced by <new>" --supersedes <old>`.

**Never change a digest without first reading the nodes under it and making the change there.** A digest is a line such as `a1b2 [digest of <name>, 22 nodes] …`, and it only reports what those nodes say or what follows from them. `gaggle corpus <name>` lists them. Supersede the one that changed with a plain statement; gaggle then reports the digest as stale, and the **digest** skill rewrites it from the nodes. `commit` refuses a plain statement that supersedes a digest while nodes under it would come back. Two cases are not a mistake: when the whole part is dropped, supersede the digest and every node under it in one statement; when a conclusion is overturned and the nodes under it still hold, add `--unfold`.

### Open statements

Some things need recording though nobody agreed to them: work that went past what the graph agreed, a finding of yours that conflicts with a statement, a question. Something new that the person says is none of these, also when it contradicts a statement: it replaces that one. Record each as a statement of the fact, labelled `open`, and supersede nothing:

```
gaggle commit -m "The prototype adds a second layout, which is not agreed" --label open --body "<what conflicts, naming the nodes>"
```

Name the nodes it conflicts with in the body. Until then the agreed one holds: do what it says, and tell the person the doubt. "Not checked yet" is no reason to leave out what was decided. Both stay in the context until the person settles it, with a node that supersedes the open node and, if the decision changed, the agreed one. `gaggle status` counts them and `gaggle context --label open --brief` lists them; tell the person about each one you add.

`gaggle commit` refuses an open statement that supersedes an agreed one, since a problem with a decision, or a question about it, leaves the decision standing. The exception is a decision that the person reopens, as in "I am no longer sure about the two columns, leave that open". Then the open statement takes its place, with their words: `--supersedes <node> --label open --reopen "I am no longer sure about the two columns, leave that open"`. Only what they said in this session counts. When you suggested reopening it and they did not answer that, it stands.

A proposal is recorded the same way: state the thing itself ("Drift is listed by file"), label it `open`, and leave "proposed" out of the wording. When the person agrees, or the thing is built as proposed, commit a node that supersedes the open one and states it without the label. Until that node exists the proposal still counts as open, whatever a later statement says. After a commit that supersedes no open statement, gaggle lists the open ones ("Open: …"), newest first. Read that list every time: if your node carried one out or answered it, settle it at once with the line gaggle prints.

### Chores

`--chore` marks a node that no later session needs to read: a typo fix, reformatting, an update of a report, a confirmation from a drift review or of a digest, a node that only supersedes one you forgot to. Chores stay out of the context and merge lists; their document edits still apply. The conventions say what is never a chore.

### Author

Set the author to describe the situation, through `GAGGLE_AUTHOR` or `--author`:

- `claude (unattended)` when no person is present;
- `claude with <name>` when working with someone.

## Finishing a task

**Before you say a task is done**, check that the work and the context history still agree. Where they don't, settle it, by fixing the work or superseding the statement, rather than leaving both. Ask the person when in doubt.

**Offer to tidy up** when the context history has grown. Look at the `Corpora:` line of `gaggle status` and compare it with the numbers in the conventions. When it is past them, tell the person so in one line at the end of your reply, and offer it: "31 decisions in the context history are not grouped yet; shall I tidy them?" On yes, run the tidy pass of the **digest** skill. Offer it once in a session, and carry on as usual when they decline. Make no offer when no person is present, or on another gaggle branch than `main`.

**Offer the project its own conventions** when it has no `.gaggle/files/conventions.md`, once, at the end of a task: "This project follows gaggle's default rules for what is recorded and how, and an update of gaggle can change those. Shall I give it a copy of its own?" On yes, copy the defaults and commit them as step 4 of the **setup** skill says. On no, carry on as before and record that the person decided it, so that no later session asks again; when such a statement is there, do not offer. Make no offer when no person is present, or on another gaggle branch than `main`: a branch from before the file was added follows the defaults.

## Branching and backtracking

- New branch from here: `gaggle branch <name>` (the worktree moves onto it).
- Back to an earlier point: `gaggle checkout <node>`, then `gaggle branch <name>`.
- Switch branch: `gaggle checkout <branch>`. Commit or discard document edits first; checkout refuses while documents have unsaved changes.
- Adopt one idea from another branch: `gaggle cherry-pick <node>`. It copies the statement, body, references and labels, not document edits, so an open statement stays open. A chore arrives as a statement without its labels. A statement labelled `conventions` is not cherry-picked, since the edit to `conventions.md` would be left behind and the statement and the file would disagree: make the same edit by hand and commit it with the same statement and label.
- Join two branches: the **merge** skill.

Nothing is deleted: `gaggle branch -d` removes only the pointer.

## When a command refuses

A refusal exits non-zero with a reason and a `try:` line (JSON: `error.reason`, `error.hint`). Run the hint. When the refusal says the project has no context history yet, suggest the **setup** skill to the person instead of creating a graph yourself. The exception is a clone of a project that has one, which the session-start notice points out: there `gaggle init` pulls what exists and creates nothing new, so run the commands the notice names, then start the session as above. If `commit` reports your node "sits off the branch", another agent moved the branch first: your node is saved; run `gaggle branch <name>` and then `gaggle merge <their branch>`.

## Syncing

`gaggle push` and `gaggle pull` carry the graph on the project's `gaggle` git branch. Run them when the person asks, or as the project's instructions say.

Note the head before a pull. When the head moved, `gaggle diff --doc conventions.md <old head>` shows whether the pull changed the conventions: tell the person what changed, and read the file again.

Until it is pushed the graph exists on one machine only. At the end of a session in which you made nodes, look at the `Push:` line of `gaggle status` and, when it shows nodes not pushed and the project has a remote, tell the person how many and that `gaggle push` would back them up. Pushing stays their call.

## Updates

When `gaggle status` warns that gaggle is out of date, tell the person; `gaggle update` updates the tool and these skills. Run it only when they ask.

After an update, tell the person to restart the session so the new skills load. An update never changes a project's own conventions and never calls for a restate. When its output says that gaggle's default conventions changed (`conventionsChanged` in JSON), say so, and that each project with a conventions file keeps its own; they can ask what is new (see Conventions). A project without the file follows the new defaults from the next session on.
