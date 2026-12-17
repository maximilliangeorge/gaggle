# Spec: the gaggle CLI and its skills

Written 2026-12-05 from [design.md](design.md), [GLOSSARY.md](../GLOSSARY.md) and the ADRs in [adr/](adr/). The design document stays the source of truth for the command reference and the file formats; this spec says what to build and how to test it. Where the two disagree, the design wins and this spec should be corrected.

Corpora and digests were added on 2026-12-17 from the design section of that name, and built the same day.

## Problem Statement

A person works with agents over many sessions on material that runs in several directions at once. Each session writes documents, but agents add text instead of revising it, each session sees only part of the material, and nothing records which direction of thinking a statement belongs to. After a few weeks the documents contradict each other, abandoned directions leak into current ones, and nobody, person or agent, can tell what is still agreed. Going back to an earlier point and trying another direction means copying files by hand and hoping nothing stale comes along.

## Solution

A command-line tool, `gaggle`, that keeps a graph of reasoning modelled on git. Each node holds a one-line statement, an optional body and references to files. A branch names one line of thinking; the head is the node a session works from. An agent working from a head sees only that head's path, so other directions stay out of view unless asked for. Backtracking is moving the head to an earlier node and branching from there; nothing is ever deleted or changed.

Working documents live beside the graph and have their own content per branch, swapping when the head moves. References to project files are pinned to a version, so the tool can say when a file has drifted since a node was made. Merges are manual: the tool lays out both sides and refuses to finish until every statement from both sides is kept or superseded.

A long path is read in parts. Nodes can belong to a corpus, a named part of the reasoning, and one node, the digest, stands for each corpus. The context then shows a corpus as its digest's one line, and the tool says when a digest no longer covers its corpus.

The CLI is deterministic and runs no model. Everything that needs judgement, such as writing a prose summary of the context, lives in a small set of agent skills shipped with the tool.

## User Stories

### Setting up

1. As a person, I want to run `gaggle init` in a git project, so that the project gets an empty graph with a `main` branch.
2. As a person, I want the graph kept in the repository's shared git folder, so that every worktree of the project sees the same graph without syncing.
3. As a person, I want each worktree's `.gaggle/` folder hidden from git automatically, so that working documents never show up in `git status` or in code pull requests.
4. As a person who has just cloned a project, I want `gaggle init` to tell me the remote already has a graph and offer to pull it, so that I continue from where the graph left off instead of starting a second one.
5. As an agent running `gaggle init` after a clone, I want it to pull the remote graph without asking and say what it did, so that I am never stuck at a prompt.
6. As an agent, I want `gaggle init --empty` to start a fresh graph even when the remote has one, so that I can take the other choice explicitly.
7. As a person running gaggle outside a git repository, I want it to stop and tell me to run `git init`, so that I know plain folders are not supported yet.
8. As a person, I want the first commit on an empty graph to become the root node, so that every path starts from one place.

### Making nodes

9. As an agent, I want `gaggle commit -m "<statement>"` to make a node on top of the head and move the branch on, so that each step of reasoning is recorded where it happened.
10. As an agent, I want a node to be allowed with a statement alone and no document changed, so that I can record a decision without writing a file.
11. As an agent, I want `gaggle commit` to save every changed working document with the node, with no staging step, so that I cannot forget to add an edit.
12. As an agent, I want to add a longer body with `--body`, so that the reasoning behind a statement is kept next to it.
13. As an agent, I want to reference a project file or a URL with `--ref`, repeatable, so that a node points at the material it rests on.
14. As an agent, I want a reference to a project file pinned to the project's current git commit, so that it keeps its meaning after the file changes.
15. As an agent referencing a file with uncommitted code changes, I want the reference marked `dirty` and a copy of what I read kept, so that I can commit a node before the code is committed and its drift is still checked against what I read. A folder or a file over 1 MB gets no copy and a warning instead.
16. As an agent, I want each node to record the code branch and commit it was made on, so that the nodes behind a piece of code can be looked up later.
17. As an agent, I want to name earlier nodes a new node replaces with `--supersedes`, repeatable, so that the replaced statements drop out of the context.
18. As an agent, I want superseding to happen only when I say so, never inferred from wording, so that the graph never drops a statement on a guess.
19. As an agent, I want to mark a tidy-up node with `--chore`, so that it stays out of the context and out of merge lists while its document edits still apply.
20. As an agent that forgets `--chore`, I want the node to count as a statement, so that the worst outcome is some noise, never a lost decision.
21. As an agent, I want to attach a free-form `--label`, so that I can group nodes in my own way without the tool imposing a list.
22. As an agent or skill, I want to set the author with `--author` or `GAGGLE_AUTHOR`, falling back to git's `user.name`, so that each node says who wrote it and in what situation.
23. As an agent, I want `gaggle commit` to print the new node's ID, so that I can refer to it in later commands.
24. As an agent, I want `gaggle commit` refused when the head is not the tip of a branch, with a hint to run `gaggle branch <name>` first, so that no node is left that no branch reaches.
25. As an agent, I want nodes never to change after they are made, so that anything that cites a node can trust it.
26. As an agent, I want node IDs printed as the shortest unique prefix, never fewer than 4 characters, and accepted the same way, so that IDs stay short in text and commands.

### Branches and moving

27. As an agent, I want `gaggle branch` to list every branch with its latest statement, so that I can see the directions that exist.
28. As an agent, I want `gaggle branch <name> [node]` to start a branch at the head or at any earlier node, so that I can backtrack and try another direction.
29. As a person, I want to delete or rename a branch pointer, so that I can tidy the list without losing any node.
30. As an agent, I want nodes of a deleted branch to stay reachable by ID, so that nothing is ever lost.
31. As an agent, I want `gaggle checkout <branch or node>` to move the head and swap the working documents to that head's versions, so that the files match the direction I am working in.
32. As an agent, I want `gaggle checkout` refused while working documents have uncommitted changes, so that edits are never lost or carried into another direction.
33. As a person, I want moving the head never to touch the code branch or any project file, so that the graph and the code move independently.

### Building context

34. As an agent, I want `gaggle context` to give every statement and body on the head's path in order, minus superseded nodes and chores, so that I start a session from exactly what is agreed in this direction.
35. As an agent, I want `gaggle context --brief` to give statements only, so that I can get an overview cheaply.
36. As an agent, I want `gaggle context --expand <node>` to give bodies only from that node on, so that I can read the recent reasoning in full and the older part in brief.
37. As an agent, I want `gaggle log` to list the path one statement per line, filterable by label, author, date and `--since <node>`, so that I can find what changed and when.
38. As an agent, I want `gaggle show <node>…` to print nodes in full with body and references, so that I can read one decision completely.
39. As an agent, I want `gaggle grep <text>` to find nodes whose statement or body matches, so that I can look up earlier reasoning on a topic.
40. As an agent, I want `gaggle diff <a> <b>` to list statements on one branch or node but not the other, so that I can compare two directions.
41. As an agent, I want `gaggle refs <file>` to list nodes that reference a file, so that I can see which decisions rest on it.
42. As an agent, I want every context command to look only at the head's path unless given `--all` or a branch name, so that other directions stay out of view unless I ask for them.
43. As an agent, I want to name nodes from other branches explicitly to bring them into view, so that I can borrow a single idea without switching direction.
44. As an agent, I want `gaggle cherry-pick <node>` to copy a node's statement, body and references onto my branch with a `from` line, and to tell me when the original's document edits were not copied, so that I can adopt an idea from another direction knowingly.

### Drift

45. As an agent, I want `gaggle drift` to list the references whose file has changed since it was pinned, by file, with the nodes resting on each file, old and new versions, line counts and the command that shows the change, so that one read of one change settles every decision resting on that file.
45a. As an agent, I want a file I read before it was committed to count as drifted only when it is later committed with other content, so that committing my own work does not make my own nodes drift.
46. As an agent, I want every command that prints a reference to mark it as drifted where it applies, so that I never read a stale reference without noticing.
47. As an agent, I want a reference to stop counting as drifted once a later node on the path references the same file at a newer version, so that drift is settled by recording a decision, not by a flag.
48. As a person, I want a code change alone never to change anything in the graph, so that the graph only moves when someone decides something.

### Status

49. As an agent, I want `gaggle status` to show the branch, head and its statement, changed working documents, code branch and commit, a drift count with the number of files, and how far the graph is ahead of the last push, so that I can orient myself in one call.
49a. As an agent, I want `gaggle status` to say how many code commits were made since the head node, so that work a session did without recording it is noticed and backfilled.
49b. As an agent, I want `gaggle status` to give the number of statements in the context, whether a bake covers them, and how many are open, so that a missing bake and unsettled questions are seen at the start of every session.
49c. As an agent, I want `gaggle commit` to warn about a long statement and to list the statements resting on the files my node references, so that a revision that should supersede an earlier statement is caught. Neither ever refuses the commit.
49d. As an agent, I want `gaggle context` and `gaggle log` to take `--label` and `--without-label`, so that a long path can be read in part.

### Merging

50. As an agent, I want `gaggle merge <branch>` to keep the working documents at my branch's versions and put the other side's versions and the pre-split versions beside them, read-only, so that I can write the combined documents myself.
51. As an agent, I want a document that exists on only one side put beside the working documents rather than copied in, so that I decide whether it belongs.
52. As an agent, I want the merge to list, for each side, the statements made since the branches split, minus chores and statements that side already superseded, so that I see exactly what has to be settled.
53. As an agent, I want the merge commit refused until every listed statement is kept or superseded, so that no decision from either side slips through unseen.
54. As an agent, I want `--keep-rest` to keep every listed statement I did not supersede, so that settling a long list is not tedious.
55. As an agent, I want the merge node to have two parents and record only what it supersedes, so that after the merge the merge node is the new shared point and settled statements do not come back.
56. As an agent, I want `gaggle merge` refused while working documents have uncommitted changes, so that a merge never mixes with unsaved edits.
57. As an agent, I want `gaggle merge --abort` to restore everything to how it was, so that I can back out of a merge safely.

### Parallel agents and worktrees

58. As a person running two agents in two worktrees, I want each worktree to have its own head and working documents over one shared graph, so that the agents do not overwrite each other's files.
59. As the second of two agents committing on the same branch at once, I want my node kept, the branch left at the first agent's node, and a message that my node sits off the branch, so that I can merge or start a new branch without losing work.

### Syncing

60. As a person, I want `gaggle push [remote]` to write the graph onto a dedicated `gaggle` git branch and push it, without checking that branch out, so that the graph is backed up and travels with the project.
61. As a person, I want `gaggle pull [remote]` to fetch the `gaggle` branch and add its nodes, so that work from another machine joins my graph.
62. As a person, I want a branch that moved on both sides to keep the local pointer and report the other, so that pulling never silently discards my direction.
63. As a person, I want nodes never to appear in code pull requests, so that code review stays about code.

### Calling conventions

64. As an agent, I want every command to have a `--json` option, so that I can read results reliably.
65. As an agent, I want every command to print plain text by default, so that the output reads well in a transcript.
66. As an agent, I want a refused command to exit with a non-zero code and say why and what to run instead, so that I can recover without guessing.
67. As an agent, I want gaggle never to prompt when it is not at a terminal, so that unattended runs never hang.
68. As a person at a terminal, I want gaggle to explain and ask where a choice matters, so that I understand what it is about to do.
69. As a person, I want gaggle as a single file with nothing else to install, so that it is easy to put on any machine.

### Skills

70. As an agent, I want a **gaggle** skill that tells me when to commit, when to supersede, when to mark a chore, how to set the author, and how to build context with the commands, so that I use the graph well without being told each time.
71. As an agent, I want a **bake** skill that writes a prose summary of the context into a working document such as `CONTEXT.md`, whose first line names the node it was baked at, so that later sessions can read the state in one file.
72. As an agent rebaking, I want each paragraph to cite the nodes it rests on, and only paragraphs citing a changed node rewritten, so that the wording of the summary stays stable and every change is meaningful.
73. As an agent, I want the bake skill to check afterwards that untouched paragraphs are exactly as they were, so that a rebake never drifts in wording.
74. As an agent, I want the bake committed as a chore, so that it has its own version per branch and swaps on checkout without entering the context.
75. As an agent, I want a hook shipped with the skills that runs after `commit`, `checkout` and `merge` and tells me when a bake is stale ("CONTEXT.md is stale: 2 new nodes since p7"), so that I decide when to rebake.
76. As an agent, I want a bake to go stale only when a non-chore node is added to the path or the head moves, never because of other branches, uncommitted edits or code changes, so that the notice means something.
77. As an agent, I want a bake to show references only at their pinned versions, without drift markers, so that code commits never change the baked file.
78. As an agent, I want a **merge** skill that walks me through reading both sides, writing the combined documents and settling every statement, so that merges are done consistently.
79. As an agent, I want a **drift review** skill that works through `gaggle drift` and settles each drifted reference with a node that supersedes or confirms the old one, so that drift gets resolved rather than ignored.
80. As a person, I want the project's `CLAUDE.md` to point agents at the graph and the gaggle skill, which reads the bake first, so that new sessions find the summary without searching.
81. As a person adopting gaggle in an existing project, I want a **retrofit** skill that reads the project's docs, proposes one statement per decision with a reference to its source, calls out open questions and contradictions, and commits only what I approve into an empty graph, so that the graph starts from the project's real state.
81a. As a person whose graph was written under older conventions, I want a **restate** skill that finds the statements breaking a current convention, proposes restated ones in a plan I approve by group, and supersedes the old ones, so that a graph follows a change to gaggle though its nodes are never rewritten. I want `gaggle update` to say when the conventions changed, so that I know to ask for it.

### Corpora and digests

Specified and built 2026-12-17. The examples use a corpus named `sync`.

82. As an agent, I want `gaggle commit` with no corpus named to work as it does today, so that I never have to decide where a node goes while I work. Such a node is naked and belongs to the top.
83. As an agent, I want `--corpus <name>` on `commit`, repeatable, so that I can put a node in one or several corpora when I already know where it goes.
84. As an agent, I want a corpus to exist as soon as a node names it, with no command that creates one, so that there is no list to keep in step.
85. As an agent, I want `gaggle commit --digest-of sync --take a1b2 --take c3d4 -m "<statement>" --body "<account>"` to make the digest of sync and place the named nodes in sync, so that a group of naked nodes becomes a corpus in one step and no node is changed.
86. As an agent, I want `--take` refused for a node that is not on the head's path, and refused without `--digest-of`, so that only a digest places nodes.
87. As an agent, I want a later digest of sync to supersede the earlier one and take more nodes, with the nodes the earlier digests took still counted in sync, so that I name only the new nodes.
88. As an agent, I want a digest to live where any node lives: in the corpora it names with `--corpus`, in a corpus whose digest takes it, or otherwise at the top, so that placing a digest is what puts its corpus under another.
89. As an agent, I want `commit` to refuse a digest of sync when a current digest of sync already lives in the same place and is not named in `--supersedes`, and to print the line that supersedes it, so that "the digest of sync" in a given place is always one node.
90. As an agent, I want a notice when a digest supersedes one that lived in another place ("a1b2 lived in storage; this digest is at the top"), so that a corpus does not move by accident. It never refuses.
91. As an agent, I want `gaggle commit --digest` to make the digest of the top, which names no corpus on either side and takes no nodes, so that the whole path has one statement of what it comes to.
92. As an agent, I want `commit` to refuse a node that would put a corpus under itself, directly or through other corpora, so that no two digests make each other stale forever.
93. As an agent, I want `gaggle context` to show a digest as one line, marked with its corpus and the number of nodes it stands for, and to leave out the nodes that digest covers, so that I read a part of the reasoning through one node.
94. As an agent, I want a node that is in several corpora left out only when every corpus it is in has a digest that covers it, so that folding one corpus never hides a node another corpus still shows in full.
95. As an agent, I want a stale digest shown with a mark that says how many nodes joined its corpus and how many were superseded since, and the nodes that joined shown in full, so that I never read a digest as complete when it is not.
96. As an agent, I want `gaggle context --unfold sync`, repeatable, to show the nodes of sync in full and keep every other corpus as its digest, so that I open only the part my task reaches into.
97. As an agent, I want `gaggle show <digest>` to print the digest's body, the nodes it takes and whether it is stale, so that the full account is one step from the one line.
98. As an agent, I want a digest to be stale once a node joins its corpus or a node of its corpus is superseded after the digest was written, and never because of a chore, so that the mark means the corpus changed.
99. As an agent, I want a digest to be stale also while a digest living in its corpus is stale, so that a change at the bottom is reported at every level at once.
100. As an agent, I want `gaggle commit --confirm <digest>` to record that a digest still covers its corpus, as a chore, so that rewriting can stop at the first level whose wording still holds without committing the same text again.
101. As an agent, I want `gaggle status` to report corpora on one line ("Corpora: 3 digests, 1 stale (sync); 12 naked nodes"), and to leave the line out when the path has no corpus and no digest, so that a stale digest is seen at the start of every session.
102. As an agent, I want the number of statements `status` gives to be the number `gaggle context` shows, and the number of open statements to count the whole path, so that the size tells me when to digest and no open statement is hidden by a fold.
103. As an agent, I want `gaggle corpus` to list each corpus with its digest, whether the digest is stale, the number of nodes in it and what it sits under, so that I see the levels in one call.
104. As an agent, I want `gaggle corpus sync` to list the nodes of sync one statement per line, so that I can open one corpus without reading the rest of the context again.
105. As an agent, I want `log`, `grep`, `refs`, `drift`, `diff` and the statements `commit` lists as resting on a file to look at every node on the path, folded or not, so that folding changes what I read and never what the tool checks.
106. As an agent merging, I want the merge commit refused while two current digests of the same corpus live in the same place, so that the merged path has one digest of each corpus in each place. Superseding one of the pair is enough; the other is then stale and is rewritten afterwards.
107. As an agent, I want `gaggle cherry-pick` of a digest, or of a node that names a corpus, to copy the statement, body and references only, and to say that the corpus was not copied, so that a digest can be borrowed as a plain statement.
108. As a person with a graph whose nodes name no corpus, I want every command to print what it prints today, so that corpora cost nothing until a digest is written.
109. As a person with two worktrees or a fresh clone, I want corpora and digests to need nothing beyond the nodes, so that they follow the graph wherever it goes.

The digest skill:

110. As an agent, I want a **digest** skill that says when a digest is worth writing (the context shows more than about 40 statements, and a group of them belongs together), so that the top is tidied as a project grows and not before.
111. As an agent, I want the skill to write a digest as one line saying what the corpus comes to and a body whose paragraphs each cite the nodes they rest on, so that a rewrite changes only the paragraphs citing a changed node.
112. As an agent, I want the skill to make a digest point at what it leaves out without giving it, and keep the reason for each rejected direction, so that a reader knows when to open the corpus and seldom has to for "why not".
113. As an agent, I want the skill to rewrite stale digests from the lowest one upward, at the start of a session or when asked, and to confirm the first digest whose wording still holds and stop there, so that one new node costs as little rewriting as the change deserves.
114. As an agent, I want the skill to take the naked nodes that belong to a corpus into the rewritten digest, and to place digests under a higher digest when the top fills with them, so that the levels grow as the project does.
115. As an agent, I want the **gaggle** skill to say how to read at three depths (the digest's line in the context, `gaggle show` for its body, `--unfold` or `gaggle corpus <name>` for the nodes), so that a session opens a corpus only when its task reaches into it.

## Implementation Decisions

### Language and packaging

- TypeScript on Bun, compiled into one executable that runs with nothing else installed. Git is required at runtime for git projects only.
- The skills ship in the same repository as the CLI, as agent skills plus the staleness hook. The repository is a Claude Code plugin, installed together with the CLI by `install.sh` (see Further Notes).

### Modules

The CLI is split into a few deep modules, each with a small interface hiding a lot of behaviour.

1. **Command layer.** Parses arguments, decides whether it is at a terminal, and renders every result as plain text or JSON. Commands return plain data; rendering is the only place output formats live. A refusal is a typed result with a reason and a suggested command, rendered as a message and a non-zero exit.
2. **Graph.** Everything about nodes and branches that does not depend on the kind of project: the node file format (header lines, blank line, statement, body, as in design.md), hashing a node with SHA-256 to get its ID, shortest-unique-prefix lookup with a minimum of 4 characters, walking a path, assembling the context (dropping superseded nodes and chores), the `log`, `grep`, `diff` and `refs` queries, the merge list (statements since the last shared node, minus chores and already superseded ones), cherry-pick, and corpora: which nodes are in a corpus, which digests are current, where each lives, what each covers and whether it is stale. All of it is worked out from the nodes on the path each time; nothing about corpora is stored beside them. It reads and writes through the store interface and never touches git.
3. **Store.** Content-addressed, add-only storage of nodes and document versions, plus branch pointers as one-line files. Moving a branch pointer is a compare-and-swap: it succeeds only if the pointer still holds the node the caller expected. This is what implements the "second agent's node sits off the branch" rule without locks held across commands.
4. **Worktree.** The per-worktree state: the head, the working documents, detecting which documents changed since the head, swapping documents on checkout, and the in-progress merge (the read-only other-side and pre-split copies, the list to settle, and enough saved state for `--abort`).
5. **Project kind (the seam).** One interface that hides every difference between a git project and a plain folder, as design.md requires. The rest of gaggle never asks which kind it is in. Its operations:
   - set up the store at `init`, and say where the graph lives (the shared git folder for git, `.gaggle/` for a plain folder);
   - hide the worktree's `.gaggle/` from the project (`.git/info/exclude` for git);
   - report the current code branch and commit, if any;
   - pin a reference to a project file (git: the project's commit hash plus whether the file is dirty; plain folder: a content hash and a saved copy);
   - detect drift for a pinned reference (the new version, added/removed line counts and a command that shows the change, or nothing), given the content that was read when the pin was dirty;
   - count the code versions recorded since an earlier one;
   - push and pull the graph (git: write the graph onto the `gaggle` branch with git's low-level commands without checking it out, then push; fetch and unpack on pull); report whether a remote already has a graph, for `init`.
   The git implementation is built now. The plain-folder implementation comes later and must pass the same contract tests.
6. **Skills.** Eight skills (gaggle, bake, digest, merge, drift review, setup, retrofit, restate) and two hooks. The digest skill adds no hook, since `gaggle status` carries the notice. The staleness hook is a small deterministic script that runs `gaggle log --since <baked-at node>` for each bake it finds and prints a staleness notice. The session-start hook prints `gaggle status` in a project that holds a graph. Neither holds model logic; the judgement lives in the skill text.

### Behaviour decided beyond design.md

These fill gaps the design leaves open. Each is the loosest choice that works and can be changed.

- **Deterministic dates for tests.** The date written into a node comes from `GAGGLE_DATE` when set, otherwise the clock. Combined with `GAGGLE_AUTHOR`, this makes node IDs reproducible.
- **Forcing terminal mode.** Terminal detection can be overridden by an environment variable, so tests can drive the interactive paths (such as the `init` prompt after a clone) and agents can never be forced into them by accident.
- **JSON output** goes to standard output, one JSON document per command. Warnings (such as a dirty reference) appear in the JSON as a list and on standard error in plain-text mode.
- **Exit codes:** 0 on success, non-zero on a refusal or error. A commit whose node ended up off the branch is a success with a warning, since the node is saved.
- **Bakes are found by their first line.** The hook treats any working document whose first line is a `baked at` marker as a bake. No list of bakes is kept.

### Corpora and digests: choices beyond design.md

Made 2026-12-17 while writing the stories above. The design names the rules; these are the names and the gaps.

- **Header lines.** `corpus <name>` (repeatable) says where a node lives. `digest <name>` says which corpus it stands for; a bare `digest` line marks the digest of the top. `takes <node>` (repeatable) names the nodes a digest places in its corpus. `confirms <node>` names the digest a chore confirms. The parser skips lines it does not know, so a gaggle from before these lines reads such a graph as it reads one today: every node in full, digests as ordinary statements.
- **Options on `commit`:** `--corpus <name>`, `--digest-of <name>`, `--digest`, `--take <node>`, `--confirm <digest>`. A corpus name is one word of letters, digits, `-` and `_`.
- **Membership adds up.** A node is in a corpus when it names it, or when any digest of that corpus on the path takes it, superseded digests included. A new digest names only the nodes it adds. A node leaves a corpus only by being superseded.
- **When a node joins.** A node that names a corpus joins at its own commit. A node a digest takes joins at that digest's commit.
- **What a digest covers.** The path up to the digest, or up to the latest chore on the path that confirms it. A digest is stale when, after that point, a node that is not a chore joined its corpus or a node of its corpus was superseded, or when a current digest living in its corpus is stale.
- **Which nodes the context leaves out.** A node that is in at least one corpus, where every corpus it is in has a current digest and every current digest of each covers the point at which the node joined. Everything else is shown, so a doubt always shows more, never less.
- **The top is never folded.** The digest of the top is shown as its one line and hides nothing.
- **Superseding a digest with a node that is not a digest** is allowed and unfolds the corpus for good: its nodes show in full again.
- **Marks in the output.** A digest line reads `a1b2 [digest of sync, 22 nodes] <statement>`, and a stale one `[digest of sync, 22 nodes, stale: 2 joined, 1 superseded]`. A node shown from a corpus carries `[sync]`. In `--json`, a node has `corpora`, `digestOf` (null for the top) and `takes` where they are set, so a node in no corpus prints as before; a current digest also has `digest`, with `nodes`, `stale`, `joined` and `superseded`.
- **`--confirm` makes its node a chore** without `--chore`, and is refused for a node that is not a current digest on the path.
- **Naked nodes in `status`** are counted without digests.

### Q95, settled after the first version

- **Q95, who writes nodes:** decided on 2026-12-09. An agent commits without asking and names each node in its reply. The rule is in the gaggle skill, and the CLI behaves the same either way.

## Testing Decisions

### What makes a good test

A test checks what a user of gaggle can observe: command output, JSON fields, exit codes, the working documents on disk, and what git shows. It never reaches into internal functions or asserts on private data structures, so the internals can be rebuilt without rewriting tests. Each test sets up a real temporary project, runs real commands, and reads the result the way an agent would.

### Seam 1: the CLI (main seam)

- Every user story above that the CLI serves is tested here.
- Each test makes a temporary git repository, runs `gaggle <args> --json`, and checks output, exit code and files. Push and pull tests add a bare repository as `origin` and a second clone. Parallel-agent tests add a second worktree.
- `GAGGLE_DATE` and `GAGGLE_AUTHOR` are set so node IDs are stable and assertable.
- Interactive paths are tested by forcing terminal mode and feeding the answer on standard input.
- The staleness hook is tested the same way: run it after `commit`, `checkout` and `merge` and check its notice.
- Key scenarios to cover end to end: branching from an earlier node and checking out back and forth with documents swapping; superseding and chores dropping out of the context; a full merge with refusal until settled, `--keep-rest` and `--abort`; two worktrees committing on one branch; drift appearing after a code commit and being settled by a later node; init after a clone at a terminal and from an agent; push and pull with a branch moved on both sides.
- Corpora and digests, end to end: a path whose nodes name no corpus prints the same `context` and `status` as before; a digest taking nodes folds them to one line; a node in two corpora stays shown until both are digested; a node added to a corpus marks its digest stale, and every digest above, and is shown after it; superseding a node of a corpus marks the digest stale, and a chore does not; `--confirm` clears the mark on one level and on those above it; a second digest in the same place is refused until it supersedes the first; a loop of corpora is refused; `--unfold` opens one corpus and leaves the others folded; a merge with a digest of the same corpus on both sides is refused until one is superseded; `cherry-pick` of a digest copies no corpus; two worktrees and a clone after `pull` see the same folds.

### Seam 2: the project kind

- A contract test suite written against the project-kind interface, not against the git implementation. It covers: setting up and locating the store, hiding `.gaggle/`, reporting the code branch and commit, pinning a reference (clean and dirty), detecting drift with line counts, drift for a file read before it was recorded, counting the versions recorded since an earlier one, and a push/pull round trip including a remote that already has a graph.
- The suite runs against the git implementation now, using real temporary repositories. When the plain-folder implementation is built, the same suite runs against it unchanged; a kind passes only when the whole suite passes.
- These tests exist so a second project kind can be added and trusted without re-running every CLI scenario against it first. The CLI suite remains the final check.

### Not tested directly

- The graph, store and worktree modules have no tests of their own; they are covered through the CLI seam.
- The skills' prose is not unit-tested. The hook is tested through the CLI seam. Skill behaviour is checked by trying the skills in real sessions.

### Prior art

The first version's tests set the pattern: a small helper (`test/helpers.ts`) makes a temporary project, runs gaggle with a fixed date and author, and returns parsed JSON, exit code and standard error. Bun's built-in test runner is used.

## Out of Scope

- Plain-folder projects. The seam and its contract suite are built now; the plain-folder implementation comes later.
- More than one user, permissions, or any server.
- A staging step. It can be added later if it is missed.
- Any automatic combining of documents during a merge, and any detection that two statements contradict each other.
- A `bake` command in the CLI, a stored list of bakes, or a separate summary cache.
- Any model running inside the CLI.
- Fixed schemas, fixed sets of files, or an enforced list of labels.
- A stored list of corpora, a command that creates or renames one, and any size at which the CLI asks for a digest.
- Writing or rewriting a digest in the CLI; that is the digest skill.
- A separate line of reasoning that only borrows digests as premises without being a part of anything. It is open in the design.

## Further Notes

- Installation is settled (2026-12-07; details in `docs/design.md`, Installation and updates, and Setup): one `curl … install.sh | sh` line builds the CLI from a source clone and installs the repository as a Claude Code plugin; `gaggle update` reruns it; `gaggle status` mentions a newer version once a day at most; a **setup** skill gets a project ready.
- The exact layout of the read-only copies a merge puts beside the working documents is left to the implementation, as long as they are clearly separate from the working documents and never saved by `commit`.
- The tool's name is `gaggle` (assumed final on 2026-12-09); the store folder `.gaggle/` and the `gaggle` git branch follow it.
- No issue tracker was set up when this spec was written, so it lives in the repository instead of an issue. If one is added, this spec can be posted there with the `ready-for-agent` label.
