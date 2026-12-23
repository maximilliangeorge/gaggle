---
name: retrofit
description: Seed gaggle's empty context history from a project's existing docs, one node per decision, each referencing its source. Use only when a person asks to retrofit, import or migrate an existing project's context into gaggle. Needs the person present to approve the plan.
---

# retrofit

Reads a project's existing docs and turns what they agree on into nodes, so the graph starts from the project's real state instead of from nothing. It runs once, into a graph that has no statements yet, with the person approving every statement before anything is committed.

The project's docs stay where they are and are not edited. Each node **references** the doc it came from, pinned at the current code commit, so `gaggle drift` reports when that doc changes later.

## Steps

1. **A graph with no statements.** `gaggle log --all --no-chores --json`. If `gaggle status` says there is no graph, stop and suggest the **setup** skill. Chores do not count: setup leaves one, with the project's conventions. If `nodes` is not empty, stop and say:

   > The context history already has <n> statements. Retrofit only starts from an empty one. To start over, run this yourself; it deletes the context history for every worktree, the project's conventions with it, and cannot be undone. Then ask for setup again, which puts gaggle's default conventions back:
   > `rm -rf .git/gaggle && gaggle init --empty`

   Never run that line yourself. Docs added after a retrofit go in by hand, as ordinary commits with `--ref` (the gaggle skill).

2. **Inventory.** List the files that may hold reasoning: `README*`, `docs/`, decision records (`adr/`, `decisions/`, `rfc/`), design notes and specs, glossaries, `CLAUDE.md`, `AGENTS.md`, the project's own agent skills, `CONTRIBUTING*`, `TODO*`. Leave out this retrofit's own files. Skim the code layout enough to understand what the docs talk about. Give each file a one-line verdict:

   ```
   docs/adr/0002-store-on-a-git-branch.md   1 decision
   docs/design.md                           ~40 decisions, 1 open question
   CHANGELOG.md                             skip: what changed, not why
   ```

   Code commits are not read: their messages mostly say what changed, not why. Run `git status --short` on the sources: a source with uncommitted edits or untracked gets references marked `dirty`. Note which ones under Warnings; do not commit them.

   **Measure the docs' history.** For each source git tracks: `git log --follow --oneline -- <file> | wc -l` for the commits that changed it, and `git log --follow --numstat --format= -- <file>` summed for the lines added and removed. The lines removed or rewritten are what matter: a change of mind takes something out, and lines only added are new decisions, which today's state already holds. Then estimate how many changes of mind the history holds. The estimate is yours, never the line count: read the removed lines (`git log -p --follow -- <file> | grep '^-[^-]'`) and count changes of mind, not edits. Rewording and typo fixes are not, and neither is a list or count that only grew ("six skills" → "seven skills"). A change of mind that several sources show (a name settled in the design, the README and `CLAUDE.md`) counts once. A source that became a generated file is read only up to the commit that made it generated, and one that was always generated has no history to read.

   **The overview.** The person may not know what a retrofit is. Before extracting, show them one overview, in this order and in plain words, with every example taken from their own docs:

   > **What a retrofit does.** I read your docs and write each decision in them as one short statement in the context history, linked to the doc it came from. Your docs are not changed, and nothing is saved until you approve it.
   >
   > An example from your docs. docs/design.md says:
   >
   > *"All worktrees of a repository share one graph. Each has its own head and its own working documents."*
   >
   > That becomes three statements, each of which can later be replaced on its own:
   > - All worktrees of a repository share one graph.
   > - Each worktree has its own head.
   > - Each worktree has its own working documents.
   >
   > **What I found**
   >
   > | Doc | Decisions | Needs your answer | Decision history |
   > |---|---|---|---|
   > | docs/design.md | ~90 | 1 open question | 3 changes |
   > | skills/ (8 files) | ~20 | 1 contradiction with README | 8 changes |
   > | README, CLAUDE.md | ~8 | none | same as docs/design.md |
   > | docs/adr/ | 2 | none | none |
   > | CHANGELOG.md | skipped | says what changed, not why | |
   > | **Total** | **~120** | **2** | **11** |
   >
   > **What happens next**
   > 1. You answer 2 things I can't decide: 1 open question and 1 contradiction between docs. One at a time.
   > 2. You approve about 120 statements in 10 groups, such as "docs/design.md, Storage: 9 statements". You can keep a group, cut it, or open it to reword single statements.
   > 3. I save what you approved. One command undoes the whole retrofit, and I'll show it when I'm done.
   >
   > **Do you want to include decision history?** Doing so derives a history of decisions from how your docs changed in git. For example, skills/gaggle answered "should an agent ask before recording?" three ways:
   >
   > | When | What the doc said |
   > |---|---|
   > | 2026-12-05 | Ask when the person is present; record freely when unattended. |
   > | 2026-12-07 | No rule yet; follow the person's or the project's instructions. |
   > | 2026-12-09 (today's) | Record without asking, and name each statement in the reply. |
   >
   > The earlier decisions go into the context history marked as replaced, and add 11 statements for you to approve. I'd include them for docs/design.md and skills/, where the changes are real decisions. You may leave them out, which saves only the current state of the docs.

   Sort the table by decisions. Give counts of answers and groups, never a time estimate. Sources with nothing to read share a row, and a source whose changes another row already counts says so. Keep commit and line counts out of the overview: they go in the plan's Decision history part. Leave the decision-history question out when no source has a change of mind. The person picks the sources whose history to include, or none, which is the default; without an answer it is none. Suggest the sources whose changes are real decisions.

3. **Extract.** Turn each source into candidate statements. What to record and how a statement is worded are the project's conventions: `.gaggle/files/conventions.md`, or gaggle's defaults, `conventions.md` in the gaggle skill's folder (`../gaggle/` from this one), where the project has none. Read them first; where they ask for something else than the points below, they win.
   - **One node per decision**, not per document. A doc of 30 points gives about 30 statements.
   - **One fact per statement,** as gaggle's defaults ask. A sentence or bullet in a doc often holds several rules, joined by "and", a semicolon or a list. Split them: "`merge` refuses to start while documents have unsaved edits, and `merge --abort` restores everything" is two statements. A fact keeps its reason, its condition and its exception: "Branch names have no length limit, since a limit would refuse names agents already use" is one. Never join facts to keep the plan short: the person approves by section, so the count costs them little, and a statement of three facts has to be restated whole when one changes.
   - **Today's state only**, unless the person chose a source's history. Do not invent earlier nodes in order to supersede them. A rejected direction is a statement of its own: "Not a `report` command in the CLI; a report is written by a skill."
   - **History, for the sources the person chose.** Walk the source's diffs oldest first (`git log -p --reverse --follow -- <file>`). Where a commit changes what a statement says, the old wording and the new one are two versions in a **chain**, which ends in today's statement. A statement the doc dropped with no replacement ends its chain in a statement of the rejected direction ("Not X"). Take only what the doc said at some commit, never a step between two commits, and leave out changes of wording alone, and lists or counts that only grew. A statement that never changed has no chain.
   - **Agreeing histories:** a change of mind that several chosen sources show is one chain, listed under the source that shows it most fully, with the others in parentheses. Its nodes reference every one of them, and a version's body names the commit in each source where it changed.
   - **Open questions** become statements of the question, labelled `open`.
   - **Vocabulary** a glossary fixes is a decision too, one node per term, so a term can be superseded on its own: "Call it a node, not an entry or a record."
   - **Inferred from code:** a decision no doc states but the code shows, such as "Built with TypeScript on Bun" from `bun.lock`, is proposed marked *inferred from code*. It references the file it was read from. Descriptions of the code ("`src/cli/` holds one file per command") are never proposed: the code already says it, and they go stale with the next refactor.
   - **Agreeing sources:** a decision stated in several places is one statement, listed under the source that states it most fully, with the others in parentheses. Its node references every one of them.
   - **Contradictions:** when two sources disagree, keep both out of the list and put them under Contradictions with their sources. A later addition that only goes further is not a contradiction; keep the fuller version. Never pick one yourself. If a doc names which source wins ("the design wins where they disagree"), say so in the plan as a suggestion; the person still decides.

4. **The plan.** Write it to `.gaggle/retrofit-plan.md`, which git does not see and `commit` does not save, and show it to the person. Order:

   ```
   # Retrofit plan

   ## Sources (5)
   - docs/adr/0001-plain-file-store.md   1 decision
   - CHANGELOG.md                        skip: what changed, not why
   ...

   ## Open questions found (3)
   - "Who writes nodes: ask before each commit or not?"  docs/design.md, Open
   ...

   ## Contradictions (1): pick one, reword, or drop both
   - README.md: "Config lives in ~/.foo"
     docs/design.md, Storage: "Config lives in the project"

   ## Decisions (42)
   ### docs/adr/0001-plain-file-store.md (1)
   1. Store the graph as plain files, not a git repository.
   ### docs/design.md, Storage (9)
   2. Each worktree keeps its own head. (also README.md)
   ...
   ### bun.lock (inferred from code)
   15. Built with TypeScript on Bun.

   ## Decision history (2 chains, 5 earlier statements)
   ### docs/design.md (2)
   16. Each worktree keeps its own head.
       - a1b2c3d 2026-10-02: "All worktrees share one head."
       - d4e5f6a 2026-10-19: "Each branch keeps its own head."
   ...

   ## Skipped
   - CHANGELOG.md: what changed, not why

   ## Warnings
   - docs/design.md has uncommitted edits: its references will be marked dirty
   ```

   In chat, give a short summary: the counts, then the open questions and contradictions in full, then one line per source section with its count ("docs/design.md, Storage: 9 decisions"). Every statement is in the file.

   A chain hangs under the decision it ends in, so cutting a decision cuts its chain; the Decision history part is approved by source, and gives each source's commits and lines removed, like a section.

   The person settles **each contradiction and open question one by one**, and approves **decisions by section**: keep a section, cut it, or open it to cut or reword single statements. Do not commit anything until every section has an answer and they say the plan is approved. With no person present, stop here and leave the plan for them.

   Done when every section is kept or cut and no contradiction or open question is left unsettled.

5. **Commit**, in plan order: open questions last, everything else grouped by source, decision records oldest first. For each statement:

   ```
   GAGGLE_AUTHOR="claude (retrofit)" gaggle commit -m "<statement>" \
     --body "<the reasoning the source gives, short>. From <file>, <section>." \
     --ref <source file>… [--label open]
   ```

   An inferred statement references the code file and says "Inferred from code; confirmed by <person>." in its body.

   A chain is committed in its place in that order, oldest version first, each later one with `--supersedes` the one before; the last is today's statement. The earlier versions carry `--label backfill`, and their body says where they come from, since a node is dated the day it is written and its reference pins today's commit: "From docs/design.md at a1b2c3d (2026-10-02); superseded at d4e5f6a." When chains from several sources touch, commit them in the order of their git dates. Do not edit `.gaggle/files/` and write no report here. Delete `.gaggle/retrofit-plan.md` when every node is committed.

   Done when `gaggle log --author "claude (retrofit)"` lists one node per approved statement.

6. **Tell the person**, in a few lines:
   - how many nodes were committed, from how many sources;
   - the open questions again, each with its node ID, and `gaggle log --label open` to find them later;
   - how each contradiction was settled;
   - the undo line from step 1, saying it deletes the whole context history, the project's conventions with it, so setup is run again afterwards;
   - a suggestion: `gaggle push` when there is a remote.

## Left out on purpose

Retrofit edits no project file, makes no git commit and does not push. It never reads code commits for reasoning, and reads a doc's history only when the person chose it. Project docs are referenced, never moved into `.gaggle/files/`; a doc moves there only if the person asks. It does not run on a graph that has statements, so there is no merging an import into existing work.
