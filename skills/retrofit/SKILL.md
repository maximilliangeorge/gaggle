---
name: retrofit
description: Seed an empty gaggle graph from a project's existing docs, one node per decision, each referencing its source. Use only when a person asks to retrofit, import or migrate an existing project's context into gaggle. Needs the person present to approve the plan.
---

# retrofit

Reads a project's existing docs and turns what they agree on into nodes, so the graph starts from the project's real state instead of from nothing. It runs once, into an empty graph, with the person approving every statement before anything is committed.

The project's docs stay where they are and are not edited. Each node **references** the doc it came from, pinned at the current code commit, so `gaggle drift` reports when that doc changes later.

## Steps

1. **An empty graph.** `gaggle log --all --json`. If `gaggle status` says there is no graph, stop and suggest the **setup** skill. If `nodes` is not empty, stop and say:

   > The graph already has <n> nodes. Retrofit only starts from an empty graph. To start over, run this yourself; it deletes the graph for every worktree and cannot be undone:
   > `rm -rf .git/gaggle && gaggle init --empty`

   Never run that line yourself. Docs added after a retrofit go in by hand, as ordinary commits with `--ref` (the gaggle skill).

2. **Inventory.** List the files that may hold reasoning: `README*`, `docs/`, decision records (`adr/`, `decisions/`, `rfc/`), design notes and specs, glossaries, `CLAUDE.md`, `AGENTS.md`, the project's own agent skills, `CONTRIBUTING*`, `TODO*`. Leave out this retrofit's own files. Skim the code layout enough to understand what the docs talk about. Give each file a one-line verdict:

   ```
   docs/adr/0002-store-on-a-git-branch.md   1 decision
   docs/design.md                           ~40 decisions, 1 open question
   CHANGELOG.md                             skip: what changed, not why
   ```

   Read git history only when the person asks; commit messages mostly say what changed, not why. Run `git status --short` on the sources: a source with uncommitted edits or untracked gets references marked `dirty`. Note which ones under Warnings; do not commit them.

3. **Extract.** Turn each source into candidate statements, written as the gaggle skill asks: one line that stands alone and states what is agreed.
   - **One node per decision**, not per document. A doc of 30 points gives about 30 statements.
   - **Today's state only.** Do not invent earlier nodes in order to supersede them. A rejected direction is a statement of its own: "Not a `bake` command in the CLI; baking is a skill."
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

   ## Skipped
   - CHANGELOG.md: what changed, not why

   ## Warnings
   - docs/design.md has uncommitted edits: its references will be marked dirty
   ```

   In chat, give a short summary: the counts, then the open questions and contradictions in full, then one line per source section with its count ("docs/design.md, Storage: 9 decisions"). Every statement is in the file.

   The person settles **each contradiction and open question one by one**, and approves **decisions by section**: keep a section, cut it, or open it to cut or reword single statements. Do not commit anything until every section has an answer and they say the plan is approved. With no person present, stop here and leave the plan for them.

   Done when every section is kept or cut and no contradiction or open question is left unsettled.

5. **Commit**, in plan order: open questions last, everything else grouped by source, decision records oldest first. For each statement:

   ```
   GAGGLE_AUTHOR="claude (retrofit)" gaggle commit -m "<statement>" \
     --body "<the reasoning the source gives, short>. From <file>, <section>." \
     --ref <source file>… [--label open]
   ```

   An inferred statement references the code file and says "Inferred from code; confirmed by <person>." in its body. Do not edit `.gaggle/files/` and write no bake here. Delete `.gaggle/retrofit-plan.md` when every node is committed.

   Done when `gaggle log --author "claude (retrofit)"` lists one node per approved statement.

6. **Report**, in a few lines:
   - how many nodes were committed, from how many sources;
   - the open questions again, each with its node ID, and `gaggle log --label open` to find them later;
   - how each contradiction was settled;
   - the undo line from step 1, saying it deletes the whole graph;
   - suggestions: a bake (the **bake** skill) now that there is enough to summarise, and `gaggle push` when there is a remote.

## Left out on purpose

Retrofit edits no project file, makes no git commit and does not push. Project docs are referenced, never moved into `.gaggle/files/`; a doc moves there only if the person asks. It does not run on a graph that has nodes, so there is no merging an import into existing work.
