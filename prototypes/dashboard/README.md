# Dashboard prototype

Static HTML sketches of a read-only dashboard for exploring a gaggle graph. Nothing here is built or wired to the CLI; open a file in a browser to look at it. Sketched on 2026-12-09.

## Files

- `reader.html`: the current direction. A narrow index of statements beside a reader that shows one node whole.
- `reader-with-branches.html`: the same with two gaggle branches (body cut short to save space).
- `looks.html`: three other looks for the same index and reader, switched with the buttons at the top or the keys 1, 2, 3. Each also tries one change to the layout: facts beside the body (Workbench), matches stacked to read in a row (Sheets), the body exactly as written (Log). None is chosen.
- `views.html`: the Workbench look split into views with one job each: Read (find a node and read it), Path (one gaggle branch's nodes by day, with splits and merges as single lines), Branches (a drawing of where gaggle branches leave and rejoin, and a list of them) and a compare page reached from a split. Made after `branching.html` was called too messy. Proposed, not agreed.
- `branching.html`: dropped as too messy, everything was in one view. The Workbench look with three screens about gaggle branches and the path: the path as a dated list under a strip of every node, a split shown side by side, and the graph as it stood at an earlier node with the commands to start again from there. Its `store-layout` branch, the times, the counts and the nodes `1c7e`, `a41f` and `77e0` are made up. Proposed, not agreed; it goes against "No branch map" below.
- `earlier-option-d.html`: search with the node opening inside the list. Dropped: it breaks when a body is long.
- `earlier-options-a-b-c.html`: the path as a list, a "what needs you" page, and a branch map. Dropped: they redraw `log`, `status` and `diff` and do not start from what a person looks for.

## What the sketch assumes

The person said the reader "makes sense as a UX sketch". The rest is proposed, not agreed.

- A person comes with a word in mind, so search is the way in. It matches words in statements and bodies, like `gaggle grep`; it runs no model.
- A body can be long, so the body is the main thing on screen and the index only points to it. Each index row gives the body's length, and shows the words around a match that is inside a body.
- The reader leaves nothing out of the node: statement, whole body, references with their pinned commit, what it replaced, labels, author, date, code position, saved working documents.
- The dashboard only reads. It never moves a head, and offers commands to copy instead of writing nodes.
- Scope follows the CLI: one gaggle branch's path unless "All" is chosen. It starts on the gaggle branch of the worktree the dashboard was opened from, and drift is judged against that worktree's code.
- A node names the gaggle branches that carry it. At a split the reader has two "After it" links; at a merge, two "Before it" links.
- A node replaced on one gaggle branch but standing on another is flagged in the index, and the reader names the replacing node per branch.
- Replaced nodes and chores are left out by default, as in `gaggle context`.
- No branch map.

## Open questions

1. Is the body shown exactly as written, as plain text, with no Markdown rendering?
2. Is one node at a time enough, or should several long bodies be readable in a row?
3. Is a side-by-side comparison of two gaggle branches out of the first version?
4. Under "All", is a replaced node hidden only when every gaggle branch has replaced it?
5. How is the dashboard started and served (a `gaggle` command, a separate tool, a static export)? Not discussed.

## Made-up content in the sketches

The statements, IDs, match counts and file counts come from this project's graph on 2026-12-09. Made up: the long body of `9cb8` (text taken from `docs/adr/0002-store-on-a-dedicated-git-branch.md`), the nodes `3fa1`, `9d17`, `51ac` and `c40e`, the `plain-folders` and `store-layout` branches, and the drift on `docs/spec.md`.
