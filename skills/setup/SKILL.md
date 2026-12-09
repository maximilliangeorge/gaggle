---
name: setup
description: Get a project ready to use a gaggle graph, whatever state it is in (no graph yet, a fresh clone, a second worktree, already set up). Use only when a person asks to set up gaggle in a project; safe to run again.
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
   - **Refused with "no gaggle graph yet":** run `gaggle init`. In a fresh clone it pulls the graph from the remote's `gaggle` branch; otherwise it starts an empty one. If the person wants a new, empty graph although the remote has one, explain `gaggle init --empty`, which refuses once a graph has been pulled until `.git/gaggle/` is deleted. Never delete `.git/gaggle/` yourself.
   - **Works:** the graph is already there. In a new worktree this first command has put the worktree on `main` with its documents; nothing more is needed.

   Done when `gaggle status` succeeds. Note the branch, the head and how many nodes it reports.

4. **The pointer.** Make sure `CLAUDE.md` at the repository root holds this section, exactly, between the markers:

   ```
   <!-- gaggle:start -->
   ## Reasoning graph

   This project records its reasoning in a gaggle graph. Start each session with the gaggle skill (`gaggle status`, then the context).

   When you mention it to the person, say "the gaggle graph", not "the graph", and "a gaggle branch" where a git branch could be meant.
   <!-- gaggle:end -->
   ```

   - Markers present: replace what lies between them with the text above; touch nothing else in the file.
   - Markers missing: add the section at the end of the file.
   - No `CLAUDE.md`: create it with only this section.

   If an `AGENTS.md` exists at the root, give it the same section the same way. Do not create an `AGENTS.md`.

5. **Report**, in a few lines: what was done (graph created, graph pulled, or already in place), the branch and head, and whether the pointer was added, updated or already current. End with these suggestions, as they apply:
   - "Run `gaggle push` to share the graph with origin": only when `gaggle status` reports the graph was never pushed and `git remote` lists a remote.
   - "Ask for a retrofit to seed the graph from the existing docs": when the graph has no nodes and the repository has docs (a `docs/` folder, decision records, or a README beyond a few lines).
   - "Ask for a bake once there are a few nodes": when the graph has nodes but no bake yet.

## Left out on purpose

Setup does not write a bake, set an author (the gaggle skill covers authors per session), push, or commit the `CLAUDE.md` change. The person decides on those.
