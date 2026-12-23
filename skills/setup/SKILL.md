---
name: setup
description: Get a project ready to keep a context history with gaggle, whatever state it is in (none yet, a fresh clone, a second worktree, already set up). Use only when a person asks to set up gaggle in a project; safe to run again.
---

# setup

Gets the project to the point where `gaggle status` works and agents are pointed at the graph. Run it only when a person asks. Running it again changes nothing that is already in place.

## Steps

1. **gaggle runs.** `gaggle --version`. If the command is not found, stop and give the person the install line:

   ```
   curl -fsSL https://raw.githubusercontent.com/maximilliangeorge/gaggle/main/install.sh | sh
   ```

2. **A git repository.** `git rev-parse --show-toplevel`. If this is not a git repository, stop and say: "This folder is not a git repository. gaggle needs one for now; run `git init` if you want this folder to be one." Do not run `git init` yourself.

3. **The graph.** `gaggle status`.
   - **Refused with "no context history yet":** run `gaggle init`. In a fresh clone it pulls the graph from the remote's `gaggle` branch; otherwise it starts an empty one. If the person wants a new, empty graph although the remote has one, explain `gaggle init --empty`, which refuses once a graph has been pulled until `.git/gaggle/` is deleted. Never delete `.git/gaggle/` yourself.
   - **Works:** the graph is already there. In a new worktree this first command has put the worktree on `main` with its documents; nothing more is needed.

   Done when `gaggle status` succeeds. Note the branch, the head and how many nodes it reports.

4. **The conventions.** What a project records and how its statements are worded, read and grouped is kept in a file of its own, `.gaggle/files/conventions.md`.
   - **The file is there:** change nothing, whatever it holds.
   - **It is missing:** look at `gaggle status` first. With unsaved working documents or a merge in progress, leave this step out and tell the person why: the commit would save the other edits too. Otherwise copy gaggle's defaults, `conventions.md` in the gaggle skill's folder (`../gaggle/` from this one), as they are, and commit them:

     ```
     cp "<the gaggle skill's folder>/conventions.md" .gaggle/files/conventions.md
     gaggle commit --chore -m "Add gaggle's default conventions"
     ```

   Done when the file is there and `gaggle status` shows no unsaved working documents.

5. **The pointer.** Make sure the project's instructions for agents hold this section, exactly, between the markers:

   ```
   <!-- gaggle:start -->
   ## Context history

   This project records its reasoning in a context history, kept by gaggle. Start each session with the gaggle skill (`gaggle status`, then the context).

   When you mention it to the person, say "the context history", not "the graph", and "a gaggle branch" where a git branch could be meant.
   <!-- gaggle:end -->
   ```

   - Markers present: replace what lies between them with the text above; touch nothing else in the file.
   - Markers missing: add the section at the end of the file.
   - A `Readable docs:` paragraph between the markers (step 6 writes it) is the project's own: keep it as it is, after the text above.

   Which file, at the repository root:

   - **Only `CLAUDE.md`** (or `.claude/CLAUDE.md`): that one. Do not create an `AGENTS.md`.
   - **Only `AGENTS.md`:** that one. Do not create a `CLAUDE.md`: Claude Code reads `AGENTS.md` only while there is no `CLAUDE.md`, so a new one would hide the project's instructions.
   - **Both:** each of them. When one is a link to the other, or `CLAUDE.md` takes the other in with a line `@AGENTS.md`, only `AGENTS.md`. A `CLAUDE.md` that holds nothing but this section comes from an earlier setup and hides `AGENTS.md` from Claude Code: tell the person, and offer to delete it once `AGENTS.md` has the section.
   - **Neither:** create `CLAUDE.md` with only this section.
   - **Another tool's file is there too** (`GEMINI.md`, `.cursor/rules/`, `.github/copilot-instructions.md`): leave it alone, and offer to add the section to it.

6. **A readable copy in git (optional).** Working documents and digests live in the graph, so a person browsing the repository without gaggle sees none of them. A project can keep a generated copy in git for those readers. Skip this step when the section already holds a `Readable docs:` paragraph, or when the graph has no digests yet and no working documents besides `conventions.md`. Otherwise ask once: "Do you want a readable copy of the gaggle documents kept in git, for people who browse the repository?" If no, go on.

   gaggle has no command for this, because how the copy is made differs from project to project. It has three parts, and the project owns the last two:

   - **The material** is already readable: the working documents in `.gaggle/files/`, and `gaggle status --json`, `gaggle corpus --json`, `gaggle corpus <name> --json`, `gaggle show <digest> --json` and `gaggle context --brief --json`.
   - **The recipe** is one command, kept in git, that writes the copy. Write it to fit the project: in the language the project already uses, into the folder its docs live in, run the way its other tasks are run (a package script, a make target, a plain shell script). It can copy the working documents, write a page per digest, feed a site generator, or include a report (a prose summary for readers, the **report** skill). [scripts/docs.ts](https://github.com/maximilliangeorge/gaggle/blob/main/scripts/docs.ts) in gaggle's own repository is one to start from.
   - **The trigger** is what runs the recipe: a person, an agent following the paragraph below, a git hook, or a CI job. Ask the person when it should run (before each git commit, before each push, in CI) and set up only that.

   Every recipe follows these:

   - Each generated text file starts with a line saying it is generated and which file to edit instead, so no agent edits the copy.
   - It refuses while `gaggle status --json` lists unsaved working documents, so the copy always matches a node.
   - Run twice, it changes nothing the second time.
   - It removes only files it generated, and never overwrites a file it did not.

   Then add the paragraph to the section from step 5, between the markers, in each file that holds it, worded for this project:

   ```
   Readable docs: `<command>` writes `<folder>` from the context history. Run it <when>. Edit the working documents in `.gaggle/files/`, never the generated files.
   ```

   Done when the recipe has run once, a second run changes nothing, and the paragraph is in place. Do not commit the result.

7. **Tell the person**, in a few lines: what was done (graph created, graph pulled, or already in place), the branch and head, whether the conventions were added or already there, whether the pointer was added, updated or already current, and the recipe and its trigger if a readable copy was set up. When you added the conventions, say what that means for them: "This project now has its own rules for what is recorded and how, in `.gaggle/files/conventions.md`. Updates of gaggle leave them alone, so tell me if you want something different." End with these suggestions, as they apply:
   - "Run `gaggle push` to push the context history onto origin's `gaggle` git branch": only when `gaggle status` reports the graph was never pushed and `git remote` lists a remote.
   - "Ask for a retrofit to seed the context history from the existing docs": when the graph has no statements (`gaggle log --all --no-chores` lists nothing) and the repository has docs (a `docs/` folder, decision records, or a README beyond a few lines).

## Left out on purpose

Setup does not write a report, set an author (the gaggle skill covers authors per session), push, or commit the change to `CLAUDE.md` or `AGENTS.md` or the readable copy. The person decides on those.
