# Design

State of the design after the ideation sessions of 2026-12-03 and 2026-12-04. The interview is complete; the user confirmed this document on 2026-12-04. Terms are defined in [GLOSSARY.md](../GLOSSARY.md). The tool is called `gaggle`, with its store in `.gaggle/`. It was a working name until 2026-12-09, when the user said to assume it.

## Problem

Over many agent sessions, documents pile up and contradict each other. Agents add text instead of revising it, each session sees only part of the material, and nothing says which direction of thinking a statement belongs to. The problem is worst for explorations that deliberately run in several directions.

## Idea

A graph of reasoning modelled on git. Each node builds on its parent, a branch names one line of thinking, and an agent working from a node sees only that node's path. Other directions stay out of view unless asked for. Backtracking is moving the head to an earlier node and branching from there; nothing is deleted.
 
## Agreed

### Scope

- A personal, single-user tool for now.
- A command-line tool, written to feel like git. An agent is the main caller: every command prints plain text and has a `--json` option.
- **Agents put gaggle's output in plain words for the person.** They say it is about gaggle and what it means, instead of passing on terms such as pinned, dirty or drifted, and say "the gaggle graph" and "a gaggle branch". A line such as "the references are pinned to ebd6cbd and marked dirty" told a person nothing (2026-12-09). The rule lives in the gaggle skill.
- **Interactive only at a terminal.** When a person runs a command at a terminal, gaggle may explain and ask, as `init` does after a clone ("origin has a gaggle graph: 142 nodes, 5 branches. Pull it? [Y/n]"). When an agent calls it, gaggle takes the default, prints what it did, and offers a flag for the other choice, such as `init --empty`.
- The CLI is deterministic. No model runs inside it. Work that needs a model, such as writing a summary, lives in a set of agent skills shipped with gaggle.
- Nodes are written by agents, either unattended or with the person present. **An agent commits without asking** and names each node it made in its reply (Q95, decided 2026-12-09). **The person green-lights every node by reading that reply:** no objection counts as approval, and an objection is settled by a node that supersedes the one objected to. Recording is the purpose of the tool, and a wrong node costs one superseding node. The rule lives in the gaggle skill, not the CLI; a project's own instructions win, and the retrofit skill keeps its approve-first plan.

### Nodes

- A node has a statement, an optional body, a list of references, an optional free-form label and an author. The tool enforces no list of labels.
- The **statement** is a required one-line text, as a message is part of a git commit. A node can be a statement alone, with no document changed.
- Nodes are never changed after they are made.
- **Open statements:** a statement usually records what is agreed. One that records something not agreed (work that went past the graph, a finding that conflicts with a statement, a question, a proposal) carries the label `open` and supersedes nothing. It stays in the context beside the statements it conflicts with until a later node supersedes it. This is a convention of the skills. The CLI knows the label in one place only: `gaggle status` counts the open statements in the context, so every session sees them (2026-12-15).
- **One fact per statement, and no status in the wording** (2026-12-15). After a week of real use, 16 statements amended an earlier one without superseding it, and 7 still began "Proposed" or "Next" after the thing was built. A statement is superseded whole, so one holding several facts gets amended instead of restated. The gaggle skill now asks for one fact per statement, says an amendment always supersedes and restates, and keeps "proposed", "next" and "agreed" out of the wording: a proposal is an open statement of the thing itself, and agreeing to it is a node that supersedes it. The skill also says what not to record: what a file already says, such as the values in a config file.
- **Notices from `commit`, never refusals** (2026-12-15). A statement over 160 characters draws a warning that it may hold several facts. After a commit with references, `commit` lists the statements in the context that reference the same file ("Also resting on `<file>`"), or only their number when more than five do, and prints the line that supersedes one afterwards: a chore with `--supersedes`. It lists and infers nothing, so superseding is still only ever set by the caller. A chore lists nothing.
- **Backfilled nodes:** a node written after the fact, from reading the result, carries the label `backfill`, and its body says when the work happened and what was read. Also a convention of the skills. A field for the date of the work was considered and left out: it serves a rare case, and the node would still sit after newer nodes on the path.
- **Superseding:** a node can name earlier nodes it replaces: `gaggle commit -m "<statement>" --supersedes a1b2`. The superseded node drops out of the context. Superseding is set when the node is made; the tool never infers it from the wording.
- **Chores:** `gaggle commit --chore -m "fix typo"` marks a node as tidy-up only: one that no later session needs to read. It is left out of merge lists and out of the context, but its document changes still apply. A node without the flag counts as a statement, so an agent that forgets the flag only adds noise, and no real decision is lost. Making statements opt-in was considered and rejected, because a forgotten flag would let a real decision slip past merges unseen.
- **Author:** a free-text line on every node. It is set with `--author` or the `GAGGLE_AUTHOR` environment variable, and otherwise taken from git's `user.name`. The skills set it to describe the situation, such as `claude (unattended)` or `claude with Max`. The CLI attaches no meaning to it.

### Working documents

- Working documents live in the worktree's `.gaggle/files/`. They are edited in place and have their own content on each branch.
- Moving the head swaps the working documents to that head's versions.
- Only files inside `.gaggle/files/` are swapped. Project files are never swapped, only referenced.
- No staging step: `gaggle commit` saves every changed working document with the node. In git, staging lets you split a messy set of code edits into tidy commits. Here the main caller is an agent, which can just commit after each step. Staging would add a hidden state an agent can forget about ("edited, but not added"), and would leave half-saved edits behind when the head moves. Git itself offers the same shortcut as `git commit -a`. Staging can be added later if it is missed.

### References and drift

- A reference to a project file is pinned: in git, to the project's commit hash; in a plain folder, to a hash of the file's content, with a copy of the file kept in `objects/`. Either way it keeps its meaning after the file moves on.
- A reference to a file with uncommitted code changes, or to a file git does not track, is marked `dirty` in the node, and **a copy of the content that was read is kept in `objects/`** (decided 2026-12-09, built 2026-12-15). The node names the copy on a `content <object> <file>` line of its own, so a gaggle from before the line existed still reads the reference. No warning is printed, since nothing is left for the agent to do. Agents commit a node after each step, before the code is committed, so this is the normal case: in one graph 128 of 161 references were dirty.
- **Drift for a reference with a copy:** the file has drifted when a code commit since the pinned one touched it and left it other than as it was read. Committing the file exactly as it was read is not drift; neither is leaving it uncommitted while other files are committed. The line counts and the command that shows the change compare the copy with the file at the current commit. In git the comparison costs one call in the usual case.
- A folder, and a file over 1 MB, get no copy: the reference is marked `dirty` and a warning is printed, as before. Its drift is compared from the pinned commit, so a file git did not track shows as wholly added once it is committed.
- A node records the code branch and commit it was made on. Moving the head never switches the code branch.
- **Drift** is a reference whose file has changed since it was pinned. `gaggle drift` lists the drifted references by file: the file, one line per node resting on it (`a1b2  "<statement>"  77c0b2 → e41a90  (+12 −3)`, with `as read` in place of the old version when a copy was kept), then the command that shows the change. One read of one change then settles every reference to the file; a flat list had put one file referenced by ten nodes on ten lines (2026-12-15). `gaggle status` gives both counts on one line ("100 drifted references in 43 files"), and every command that prints a reference marks it: `ref <file> 77c0b2 [drifted → e41a90]`.
- Drift can warrant a review of the graph, but a code change alone never changes anything in the graph.
- Drift is settled only by a new node that references the file at its current version. That node supersedes the old one if the decision changed, or confirms it (as a chore if it adds nothing) if it still holds. A reference stops counting as drifted once a later node on the path references the same file at a newer version.

### Context

- The CLI gives the agent a set of commands for putting together the context a task needs. There is no single fixed context, and no model decides relevance.
- The starting point is the nodes on the head's path, in order, minus superseded nodes and chores, plus any nodes named by ID from other branches.
- `context` and `log` can be narrowed by label: `--label <l>` keeps nodes carrying any of the labels named, `--without-label <l>` drops them. The labels stay free-form; this only lets a label a project already uses shape what a session reads (2026-12-15).
- Every command looks only at the head's path unless given `--all` or a branch name, so other directions stay out of view unless asked for.
- Whether the files behind references are loaded is left to the layer that uses the tool.
- The commands are listed under [Command reference](#command-reference).

### Baked summaries

- A baked file is a summary of the context in readable prose, such as `CONTEXT.md`. A plain listing would only repeat `gaggle context`.
- **Baking exists only as a skill.** The CLI has no `bake` command. The bake skill uses `log`, `commit --chore` and working documents.
- **A bake is a working document**, such as `.gaggle/files/CONTEXT.md`, whose first line names the node it was baked at (`<!-- baked at p7 -->`). The skill commits it as a chore. It therefore has its own content per branch, swaps on checkout, is shared across worktrees through the graph, and never makes itself stale. No list of bakes is kept; a bake is just another working document. Agents find it through the gaggle skill, which the project's `CLAUDE.md` points to.
- **Stable wording through citations:** each paragraph ends with the nodes it rests on, as in `[p4 p6]`. On a rebake, only paragraphs citing a changed node are rewritten, new nodes are added, and every other paragraph stays exactly as it was. The skill works out which paragraphs are affected and checks afterwards that the rest are untouched.
- **The first bake is prompted by `status`** (2026-12-15), which says "no bake" on its `Context:` line until a working document carries the marker, and otherwise names each bake with the statements added since. A graph of 126 nodes had no bake after a week, because the hook is silent when there is none. The CLI names no size at which to bake; the gaggle skill suggests about 40 statements.
- **Staleness is a notice, not an action.** A baked file is stale once a non-chore node is added to the path or the head moves. Nodes on other branches, uncommitted edits and code changes never make it stale. The skill checks with `gaggle log --since <baked-at node>`. A hook shipped with the skills runs that check after `commit`, `checkout` and `merge` and tells the agent, as in `CONTEXT.md is stale: 2 new nodes since p7`. The agent decides when to rebake.
- A baked reference shows only its pinned version, with no drift marker, so code commits never alter the file. Every change to the file makes an agent read it again, so it changes only when the graph moves.
- **No separate cache.** Each branch keeps its own summary, so switching back restores it without a model call. Checking out an older node restores the summary as it was then, and the freshness check shows whether it still fits.

### Corpora and digests

Agreed and built 2026-12-17. [spec.md](spec.md) says how the gaps below are filled. The graph so far has one dimension, time. This adds a second, abstraction, so that a session can read a part of the reasoning through one node instead of through all of its nodes.

- **A corpus** is a named part of the reasoning that nodes belong to. A node can be in several corpora: a rough sort of this graph's 200 statements found about one in five with two homes, and with exactly one corpus those would all end up at the top. A corpus exists only because nodes name it; no list of corpora is kept.
- **A corpus is not a label and not a branch.** A label is a free-form mark the CLI attaches no meaning to, while the tool acts on a corpus. A branch says which version of the reasoning a session is in; a corpus says which part. With a corpus as a branch, one alternative that touches three corpora would need three branches kept together, superseding could not cross corpora, and a merge would run once per corpus. As a place on one path, a branch forks every corpus at once. The cost: two agents in different corpora still commit to the same tip.
- **A digest** is the node that stands for a corpus. It is a concept of its own: the surface through which the rest of the graph reads that corpus's reasoning, and the premise other reasoning rests on.
- **A digest lives in another corpus, and that is the only thing that puts its own corpus under that one.** No naming scheme fixes the levels. A corpus can sit under several corpora, so the levels need not form a strict pyramid. An upper level is the whole of which the lower levels are parts.
- **A node added to a corpus makes its digest stale, and every digest above it.** The CLI reports this at once at every level, as a lookup. A skill rewrites stale digests at the start of a session or when asked, and stops at the first level whose wording still holds.
- **Until a stale digest is rewritten, the context shows it followed by the nodes added to its corpus since**, so a session never reads something wrong and no commit waits on a model.
- **A node that names no corpus belongs to the top**, so a forgotten name still makes the top digest stale.
- **A digest says two things separately:** the corpus it lives in, as any node does, and the corpus it stands for. With one way to say both, a digest of sync would count as one more node in sync and make itself stale. The digest of the top names no corpus on either side.
- **A corpus has at most one current digest in each corpus it sits under.** A second one has to supersede the first, so "the digest of sync" in a given corpus always means one node.
- **`gaggle context` folds a corpus only once a digest stands for it**, and shows that digest in place of the corpus's nodes. In a graph where no node names a corpus every node belongs to the top, so the output is what it is today and shrinks only as digests are written. `gaggle context --unfold sync` gives the nodes of sync in full and keeps every other corpus as its digest.
- **A digest also goes stale when a node of its corpus is superseded**, including by a node that lives elsewhere, as when a statement is moved to another corpus.
- **Nodes are committed naked, in no corpus, as the normal case.** Naming a corpus at commit is allowed and never asked for, so no session has to decide where a node goes while it works. A naked node belongs to the top and is shown in full, so it is never hidden and makes no digest but the top one stale.
- **The digest is the node that places nodes in its corpus**, listing them itself. A corpus therefore begins with its first digest, written when a group at the top has grown too big, and the link from a digest to the nodes it stands for is in the node, not only in its prose. This is also how a graph whose nodes name no corpus takes corpora on: nodes are never changed, and restating every node would double the graph.
- **Later nodes join a corpus through a new digest** that supersedes the old one and takes them in, so tidying up leaves no stale digest behind. When the top fills with digests, the same step places digests under a higher digest, and the levels grow upward.
- **The CLI names no size at which to digest.** `status` says how many statements the context shows; the digest skill suggests digesting past about 40.
- **When a digest is warranted is a judgement the digest skill holds.** A digest saves reading only in sessions whose task lies elsewhere, and costs a rewrite or a confirmation whenever its corpus changes. The skill asks for a group that is settled, that most sessions read around, that comes to one line another line of reasoning could rest on, that has about 8 statements or more, and whose edge is clear; it keeps open statements, the part under work and what every session needs at the top. A digest that sessions keep unfolding, or that is stale more often than not, is undone.
- **First use of the built commands** (2026-12-17): the three trial corpora were digested on the gaggle branch `digest-real` of this graph. The brief context went from 254 lines to 207, and from 28,165 characters to 22,379. A node added to drift marked its digest stale and was shown after it, and a confirmation cleared the mark.
- **`gaggle status` reports corpora on one line**, as in "Corpora: 3 digests, 1 stale (sync); 12 naked nodes".
- **One new command, `gaggle corpus`,** lists each corpus with its digest, the number of nodes in it and what it sits under; `gaggle corpus sync` lists the nodes of sync alone, for a session that has already read the context. Nothing else is added beside the options on `commit` and `context`.
- **A bake stays as it is:** prose over whatever `gaggle context` shows, so it gets shorter as corpora are folded.
- **A folded corpus shows as its digest's one line.** `gaggle show <digest>` gives the body and `--unfold` the nodes, so there are three depths to read at.
- **A digest points at what it leaves out**, as in "with rules for branches that were deleted", without giving the rules. In the first trial this is what made an agent open the right corpus.
- **A digest keeps the reason for each rejected direction**, since "why not X" otherwise needs an unfold.
- **First trial, by hand** (2026-12-17): three corpora of this graph (storage, drift, merge; 50 of 239 statements) were digested on the gaggle branch `digest-trial`, and two fresh agents answered the same eight questions, one from the folded context and one from every statement. Both answered all eight correctly. The agent with the folded context opened all three corpora, each time because the digest said something was there without saying what ("with a few exceptions", "rules for branches that moved or were deleted"). So a digest worked as a signpost and misled nobody, but it saved nothing on questions that reach into every corpus. A digest's body was a little over half the size of the one-line statements it stood for (3,528 characters against 6,253); the saving is in the one line. One run, with digests and questions by the same author, and four of the eight questions aimed at details.
- **Second trial** (2026-12-17): the same three corpora folded to one line each, and seven questions about bakes, which sit in none of them. Both agents answered all seven correctly, and the one with the folded context opened no corpus. It read 20,965 characters against 26,444, a fifth less, with 50 of 239 statements folded. Same limits as the first trial.
- **A digest is one line saying what its corpus comes to, with the full account in its body**, each paragraph citing the nodes it rests on, as in a bake, so that only the paragraphs citing a changed node are rewritten.
- A chore never makes a digest stale.
- `commit` refuses a digest that would make a loop, such as the digest of storage placed in sync while the digest of sync lives in storage: each would make the other stale forever.
- A merge is refused while two digests of the same corpus remain in the same place. Superseding one of each pair is enough: one merge node cannot be the new digest of two corpora, and nothing can be committed before the merge node. The digest left current is stale, and the digest skill rewrites it next.
- **A digest that still holds is confirmed, not rewritten:** `gaggle commit --confirm <digest>` records, as a chore, that the digest still covers its corpus. Without it the tool would go on reporting that digest as stale, or the same text would be committed again.
- **A digest skill** writes and rewrites digests, from the lowest stale one upward, and says when a digest is worth writing.
- The nodes of one corpus, in path order, have no name of their own.

### Conflicts

- **Merging is manual.** These are ideas, not code, so the tool never combines documents. A merge ends when the merger commits documents they wrote themselves, in a node with two parents.
- **What a merge sets up:** the working documents stay at the current branch's versions. The other branch's versions and the versions from before the split are put beside them, read-only. A document that exists on only one side is also only put beside them; the merger copies it in if wanted.
- **Which statements a merge lists:** on each side, the nodes after the last node both branches share, minus chores and nodes that side already superseded. After a merge, the merge node is the new shared point, so settled statements do not come back.
- **Settling them:** the merge commit is refused until every listed statement is kept or superseded. `--keep-rest` keeps every statement not named. The merge node records only what it supersedes.
- **Contradicting statements** are settled in the same step. The tool cannot see that two statements contradict each other; it shows both sides, and the merger supersedes the losers.
- `merge` refuses to start while working documents have uncommitted changes, and `merge --abort` restores everything to how it was.
- **Two agents on one branch:** the second agent's node is kept, the branch stays with the first agent's node, and the second agent is told that its node sits off the branch, so that it can merge or start a new branch. This works like a rejected `git push`, except that the work is already saved.
- **Copying across branches** is explicit: `cherry-pick` copies a node's statement, body and references, never its document edits.

### Storage

- Plain files, not a git repository. See [ADR 0001](adr/0001-plain-file-store-not-a-git-repository.md).
- In a git project, the graph lives in the repository's shared git folder, `.git/gaggle/`, which every worktree sees. Each worktree's `.gaggle/` holds only its head and working documents, and is hidden from git through `.git/info/exclude`. Because that folder looks empty to a person, gaggle keeps a short `README.md` in it that points to `.git/gaggle/` and to `gaggle log`. See [ADR 0002](adr/0002-store-on-a-dedicated-git-branch.md).
- `gaggle push` writes the graph onto a dedicated `gaggle` git branch, without checking that branch out, and pushes it. `gaggle pull` fetches it and takes in its nodes. There is no separate local save, because `.git/gaggle/` and the branch sit in the same `.git` folder.
- Git repositories come first. Plain folders come later, with everything in `.gaggle/`.
- **One seam for both kinds of project.** Everything that differs sits behind one interface: setting up the store at `init`, where the graph is stored, hiding `.gaggle/`, how a reference is pinned, how drift is detected, and syncing. The rest of gaggle never asks which kind of project it is in.
- A node is a plain-text file in the style of a git commit: header lines, a blank line, the statement, then the body. Header lines: `parent` (two on a merge), `supersedes`, `chore`, `from` (on a cherry-pick), `documents`, `code`, `ref` (with `dirty` where it applies), `content` (the copy of a dirty file), `corpus`, `digest`, `takes`, `confirms`, `label`, `author`, `date`. Branch pointers and the head are one-line files holding a node ID.
- A node's ID is the SHA-256 hash of its file. Commands print and accept the shortest unique prefix, never fewer than 4 characters.

```
.git/gaggle/      shared by every worktree
├─ nodes/         one small text file per node, named by its hash
├─ objects/       saved document versions and copies of dirty files, named by their hash
└─ branches/      one pointer file per branch

<worktree>/.gaggle/
├─ README.md      says where the nodes are and how to read them
├─ HEAD           the node this worktree works from
├─ BRANCH         the branch the head is on (empty when detached)
├─ merge/         during a merge only: state.json, theirs/ and base/ (read-only)
└─ files/         working documents for that head
```

### Worktrees and parallel agents

- All worktrees of a repository share one graph. Each has its own head and its own working documents.
- Two worktrees may work from the same graph branch at once. A clash is handled as under Conflicts.

### Implementation

- TypeScript on Bun, compiled into a single file that runs without anything else installed.

### Installation and updates

Agreed 2026-12-07 after a grilling session on setup.

- **One line installs everything:** `curl -fsSL https://raw.githubusercontent.com/maximilliangeorge/gaggle/main/install.sh | sh`. The script keeps a source clone in `~/.local/share/gaggle/src` (`GAGGLE_SRC`), builds it with Bun (required; the script points to bun.sh when it is missing), stamps the commit into the binary, and puts the binary in `~/.local/bin` (`GAGGLE_BIN_DIR`). It warns when that folder is not on PATH and never edits shell files. Running it again updates. Prebuilt release binaries can come later.
- **The repository is a Claude Code plugin.** `install.sh` adds the source clone as a plugin source and installs `gaggle@gaggle`, or refreshes it on a later run. Without `claude` it prints the two commands. The plugin brings all skills and registers the two hooks (`hooks/hooks.json`), so no project's settings are edited.
- **A session-start hook prints `gaggle status`** (2026-12-15) in any project whose repository holds a graph, and is silent elsewhere. The line in `CLAUDE.md` alone was tested for a week and was not enough: one day had 6 code commits and no node, and a feature built then appeared nowhere in the graph. The hook is `skills/gaggle/hooks/session-start.sh`; it finds the graph through the shared git folder, so it also works in a worktree that has never run gaggle. Without the binary it gives the install line. The line in `CLAUDE.md` stays, for agents that do not load the plugin.
- **`gaggle --version`** prints the stamped commit, or `dev` when run from source.
- **`gaggle update`** fast-forwards the source clone and reruns its `install.sh`. With no clone, or a clone with local changes, it refuses with a hint and never resets or stashes anything.
- **The update notice** appears only in `gaggle status`, as a warning: "gaggle 24a3bf4 is out of date (latest 9e1c0d2); run `gaggle update`". `status` reads the last result from `~/.local/share/gaggle/update-check`; when that is over a day old it starts a background `git ls-remote` of `main` and does not wait, so the next `status` shows the result. Offline, the old result stays and no retry happens that day. "Newer" means `main` differs from the stamped commit. `dev` builds never check; `GAGGLE_NO_UPDATE_CHECK=1` turns the check off.
- **The hook without the binary:** in a project without `.gaggle/` the hook is silent. Where `.gaggle/` exists and `gaggle` is not on PATH, it tells the agent (after a gaggle command) that bakes were not checked, with the install line.

### Setup

A **setup** skill gets a project ready, whatever state it is in, and is safe to run again. It runs only when a person asks; the gaggle skill suggests it when a command finds no graph.

- It checks that `gaggle` runs (otherwise it gives the install line) and that the folder is a git repository (otherwise it stops; it never runs `git init`).
- **No graph yet, or a fresh clone:** `gaggle init`, which pulls the remote's graph when there is one. It never deletes `.git/gaggle/`; `--empty` is explained only when asked for.
- **Second worktree, or already set up:** `gaggle status`, then a report.
- It keeps a marked section (`<!-- gaggle:start -->` … `<!-- gaggle:end -->`) in `CLAUDE.md`, and in `AGENTS.md` when that exists, pointing agents at the graph: added when missing, replaced on a rerun. The section also tells agents to say "the gaggle graph" and "a gaggle branch" to the person, since "the graph" alone left a person guessing (2026-12-09).
- It writes no bake, sets no author and does not push. It ends by suggesting `gaggle push` (when there is a remote and the graph was never pushed) and a bake later, or a retrofit when the graph is empty and the repository has docs.

### Retrofit

Agreed 2026-12-07. A **retrofit** skill seeds an empty graph from a project's existing docs. It runs only when a person asks, and needs the person present to approve its plan.

- **Docs stay where they are.** Each node references the doc it came from, pinned at the current code commit, so drift reports later changes to it. A doc moves into `.gaggle/files/` only when the person asks. The retrofit edits no project file and makes no git commit.
- **One node per decision**, not per document, so a single point can later be superseded on its own.
- **Today's state only.** No earlier nodes are invented to be superseded; a rejected direction becomes a statement of its own. Git history is read only when the person asks.
- **Code is a source of candidates, never of unconfirmed nodes.** A decision only the code shows ("Built with TypeScript on Bun") is proposed marked *inferred from code* and committed only if the person keeps it. Descriptions of the code are never proposed.
- **Plan first.** An inventory of sources with a verdict each, then the proposed statements, written to `.gaggle/retrofit-plan.md`. Open questions come first, labelled `open`, and are repeated in the final report. Contradictions between sources are shown with both sources and settled by the person; the skill never picks one. The person settles contradictions and open questions one by one and approves decisions by section ("docs/design.md, Storage: 9 decisions"), opening a section only to cut or reword single statements; a dry run on this repository gave 148 decisions, too many to approve line by line. Nothing is committed before the person approves. Unattended, it stops at the plan.
- **Glossary terms** become one node each, so a term can be superseded on its own.
- **Only into an empty graph.** With any node in the graph it refuses, and prints the start-over line, `rm -rf .git/gaggle && gaggle init --empty`, which it never runs itself. The same line is the undo after a retrofit, printed in its report. Docs added later go in by hand.
- Nodes carry the author `claude (retrofit)`. The report ends by suggesting a bake and `gaggle push`.

### Restate

Agreed 2026-12-16. A node is never changed, and its ID is the hash of its file, so no update can rewrite the nodes a graph already holds. A **restate** skill does it softly instead: an agent reads the context, finds the statements that break a current convention, and commits new nodes that supersede them. The old nodes stay in the graph and drop out of the context.

- **The conventions are a dated table in the skill**: one row per convention, with a statement that breaks it and what replaces it. A change to how statements are written adds a row; that row is the migration.
- **A pass ends with a marker**: a chore labelled `restate`, "Restated to the conventions of 2026-12-15". The next pass checks the nodes before it only against newer rows. This is a convention of the skill; the CLI attaches no meaning to the label.
- **It runs when a person asks, and after an update.** `gaggle update` prints one line when the update changed the skill's file ("The conventions for statements changed; ask your agent to restate each project's gaggle graph"), and the gaggle skill passes it on. The CLI compares the file between the two commits and does not read the table. Nothing prompts a pass in a project that was not open when the update ran.
- **Scope:** the current branch's path, or every branch when the person asks or the pass follows an update. Superseding holds only on the path of the node that does it, so a statement that stands on several branches is restated on each, with the same wording. A later merge of two such branches lists both copies.
- **Plan first**, in `.gaggle/restate-plan.md`, approved by group as in a retrofit. The skill changes wording and shape, never meaning: whether a proposal was agreed, or which of two conflicting statements holds, goes to the person one by one. Unattended, it stops at the plan.
- **Drift review runs first**, because a restated node references its files at their current version.
- **The reasoning moves along:** the old body is carried into the new nodes, with the ID and date of the node restated, since the new node carries today's date.
- Nodes carry the author `claude (restate)`. The report gives an undo per branch, which moves the branch back and keeps the restated nodes under another name; it suits only the time before the pass is built on or pushed.

## Command reference

Where a command means the same as in git, it takes git's name. Every command has `--json`.

### Setting up and syncing

| Command | What it does |
|---|---|
| `gaggle init` | Creates an empty graph with one branch, `main`; the first commit is the root. In a clone whose remote has a `gaggle` branch, pulls it instead (asks first at a terminal; `--empty` starts fresh). Outside git it stops and says to run `git init`, until plain folders are built. |
| `gaggle push [remote]` | Writes the graph onto the `gaggle` branch and pushes it to `origin` or the named remote. |
| `gaggle pull [remote]` | Fetches the `gaggle` branch and adds its nodes. A branch that moved on both sides keeps the local pointer, and the other is reported. |
| `gaggle status` | Branch and head with its statement, changed working documents, code branch and commit (and the code commits made since the head node), drifted references and the files they are in, the number of statements the context shows and whether a bake covers them, digests and which are stale, the number of open statements, and how far the graph is ahead of the last push. Warns when a newer gaggle is available. |
| `gaggle update` | Updates gaggle and its plugin from the source clone. Says when the conventions for statements changed. |
| `gaggle --version` | The commit this binary was built from. |

### Making nodes

| Command | What it does |
|---|---|
| `gaggle commit -m "<statement>"` | Makes a node from the head and moves the branch on. Refuses when the head is not a branch's tip, and asks for `gaggle branch <name>` first, so no node is left that no branch reaches. It saves every changed working document. Options: `--body`, `--ref <file or URL>` (repeatable), `--supersedes <node>` (repeatable), `--chore`, `--label` (repeatable), `--author`, `--corpus <name>` (repeatable); for a digest `--digest-of <corpus>` with `--take <node>` (repeatable), or `--digest` for the top; `--confirm <digest>` for a chore saying a digest still holds; on a merge commit also `--keep <node>` (repeatable) and `--keep-rest`. Prints the new node's ID, and the statements that rest on the same files. |
| `gaggle cherry-pick <node>` | Copies a node from another branch: same statement, body and references, plus a `from` line. Says so if the original also edited documents, which are not copied. |

### Branches and moving

| Command | What it does |
|---|---|
| `gaggle branch` | Lists every branch with its latest statement. |
| `gaggle branch <name> [node]` | Makes a branch at the head or the given node. A branch made at the head takes the worktree along, so the next commit lands on it. |
| `gaggle branch -d <name>` / `-m <old> <new>` | Removes or renames a branch pointer. Nodes are never deleted; a removed branch's nodes stay reachable by ID. |
| `gaggle checkout <branch or node>` | Moves the head and swaps the working documents. Refuses while working documents have uncommitted changes. Never touches the code branch. |
| `gaggle merge <branch>` | Starts a manual merge: puts the other side's documents and the pre-split versions beside the working documents, and lists both sides' statements. The merge ends with `gaggle commit`, which is refused until every listed statement is kept (`--keep <node>`) or superseded (`--keep-rest` keeps the rest). `--abort` backs out. |

### Building context

All of these look only at the head's path unless given `--all` or a branch name.

| Command | What it gives |
|---|---|
| `gaggle context` | Every statement and body on the path, superseded nodes and chores left out, and each corpus that has a digest shown as that digest's one line. `--unfold <corpus>` (repeatable) shows a corpus in full; `--brief` gives statements only; `--expand <node>` gives bodies only from that node on; `--with <node>` (repeatable) adds nodes named from elsewhere; `--label <l>` and `--without-label <l>` (repeatable) narrow it by label. |
| `gaggle log` | The path, one statement per line. Newest first. Filters: `--label`, `--without-label`, `--author`, `--since <node>` (nodes on the path that are not on that node's path), `--after <date>`, `--before <date>`, `--no-chores`. |
| `gaggle show <node>…` | Nodes in full, with body and references; for a digest also the nodes it takes and whether it is stale. |
| `gaggle corpus [name]` | Every corpus with its digest, its number of nodes and what it sits under; with a name, the statements of that corpus. |
| `gaggle grep <text>` | Nodes whose statement or body matches. |
| `gaggle diff <a> <b>` | Statements on one branch or node but not the other. |
| `gaggle refs <file>` | Nodes that reference the file. |
| `gaggle drift` | References whose file has changed since it was pinned, by file, with the command that shows each change. |

## Skills

The first set of skills bundled with gaggle, shipped as the gaggle Claude Code plugin:

- **gaggle:** the basics: what to do with each line of `status` at the start of a session, when to commit, supersede and mark a chore, what not to record, how to set the author, and how to build context with the commands. It ships the session-start hook.
- **bake:** writes and refreshes summaries, and ships the staleness hook.
- **digest:** writes and rewrites digests, from the lowest stale one upward, and says when a digest is worth writing.
- **merge:** walks through a manual merge: reading both sides, writing the documents, settling every statement.
- **drift review:** works through `gaggle drift` and settles each drifted reference with a superseding or confirming node.
- **setup:** gets a project ready to use a graph (see Setup).
- **retrofit:** seeds an empty graph from a project's existing docs (see Retrofit).
- **restate:** brings the statements already in a graph in line with the current conventions (see Restate).

## Implementation choices

Choices made while building the first version (2026-12-05), where the design above left a gap. Each is the loosest that worked and can be changed.

- **The branch a worktree is on** is kept in `.gaggle/BRANCH` beside `HEAD`. `checkout <node>` detaches. A commit from a detached head is allowed only when exactly one branch has that head as its tip; otherwise it is refused with the `gaggle branch <name>` hint.
- **Off-branch commits:** a commit always writes its node, then moves the branch only if it still points at the node the worktree started from (a compare-and-swap). If it does not, the worktree is left detached on the new node and told to branch and merge.
- **Merge lists after a merge:** a merge node on one side that already took in part of the other side is that side's new shared point. The merge node and everything before it are not listed again. `diff` is a plain difference and does not apply this rule.
- **Keeping statements in a merge** is done with `--keep <node>` on the merge commit; only supersedes are recorded in the merge node.
- **Drift** compares the pinned commit with the project's current commit; uncommitted code edits are not drift. Superseded nodes are skipped.
- **Pull** fast-forwards a branch that only moved on the remote, and moves a worktree's head along with it when the worktree has no unsaved edits. A remote branch whose tip this graph already had but whose name is gone here counts as deleted and is not recreated.
- **Push** fetches first and refuses when the remote has nodes this graph lacks (`gaggle pull` first). The `gaggle` git branch gets one commit per push; history on it is a by-product, not a feature.
- **Status** also says when the worktree's branch has moved on past its head (another worktree committed, or a pull moved it), with `gaggle checkout <branch>` to follow it.
- **Code commits since the head node** (2026-12-15): `status` compares the code commit recorded on the head node with the current one and prints "6 commits since the head node was made (git log a1b1ad6..HEAD)". It is how a session that recorded nothing is noticed; the gaggle skill says to read that range and backfill what no node describes. The count is of commits the head node's commit does not hold, so a node made just before its own code was committed leaves a count of 1, and after a code branch switch it counts that branch's commits. The agent reads the range to tell; the tool does not guess.
- **`log --json`, `context --brief --json` and the head in `status --json`** leave `refs` out, as they leave `body` out, since they do not load references. They used to print an empty list, which read as "no references" (2026-12-15).
- **Terminal detection** can be forced with `GAGGLE_TTY=1` or `0`; `GAGGLE_DATE` fixes the date written into nodes. Both exist for tests.
- **The staleness hook** is `skills/bake/hooks/stale-check.sh`. It uses `gaggle log --since <node> --no-chores` and also runs after `cherry-pick` and `pull`, which can move the path too.

## Open

- **Branches in real use:** the first week of real use ran on one path. Proposals were written onto the main line as statements, not explored on gaggle branches, so branching and merging are still untested outside the test suite (2026-12-15).
- **Corpora and digests, not yet designed** (2026-12-17): a separate space that only borrows digests as premises without being a part of anything.
- **A fairer test of the graph:** give a fresh agent a task with the graph and without it, instead of asking it to describe the project.

## Rejected directions

- A single slot per question, with one current answer that is overwritten in place.
- A tree of questions and options with a status on each option.
- Fixed layers of evidence, shared core and theses, with the same set of files per thesis.
- Committing the graph on the code branches, or checking the `gaggle` branch out at `.gaggle/` (see ADR 0002).
- A `bake` command in the CLI; baking is a skill.
- A stored list of bakes and a separate summary cache.
