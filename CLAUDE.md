# gaggle

A personal command-line tool: a context history, kept as a git-style graph of reasoning, that keeps documents written across many agent sessions from contradicting each other. The design is settled and a first version is built: the CLI in `src/`, its tests in `test/`, the agent skills and the staleness hook in `skills/`. The repository is also the Claude Code plugin (`.claude-plugin/`, `hooks/hooks.json`), installed with the CLI by `install.sh`.

## Read first

The docs live in this project's context history, not in git. `gaggle init` pulls it in a fresh clone.

- `.gaggle/files/design.md`: what is agreed, the command reference, and what is still open. Update it as decisions land; don't restate it elsewhere.
- `.gaggle/files/spec.md`: what to build and how to test it, derived from the design. The design wins where they disagree.
- `.gaggle/files/adr/`: decision records. Ask before writing a new one.
- The vocabulary is the corpus `vocabulary` in the context history: `gaggle corpus` names its digest, and `gaggle show <digest>` prints every term with its definition and the words to avoid. Use its terms. A new term is a node in the graph, and the digest is rewritten to take it in. An entry lists words to avoid only where a similar word risks confusion or drift; a rejected word that would not come up by itself is left out, since naming it keeps it in play.

`docs/` in git is a generated copy of all of this for people who browse the repository: never edit it, and do not read it in place of the context history.

These files are working documents: `git status` does not show them, and an edit is saved by the next `gaggle commit`, which saves every changed working document. Check `gaggle status` for unsaved edits before ending a session.

## Code

- TypeScript on Bun. `bun test` runs every test, `bun run typecheck` checks types, `bun run build` compiles `dist/gaggle`. `bun run gaggle <args>` runs the source.
- Tests live at the two seams the spec names: the CLI (`test/cli/`, through `test/helpers.ts`) and the project-kind contract (`test/kind/contract.ts`). A new project kind must pass the contract unchanged.

## Branches

- Each feature is built on a git branch of its own, made from `main` and named `feat/<name>`. There is no `develop` branch: `main` is what ships, and a feature is compared with the last release on it.
- Each agent works in a git worktree of its own, so that several can work at once: `git worktree add -b feat/<name> ../gaggle-<name> main`, then `gaggle branch feat/<name>` in it, which gives the reasoning a gaggle branch of the same name. The main checkout stays on `main`.
- A feature that needs another one branches from that one. To try two together, merge both into a branch made for the trial and thrown away after it.
- Finished features are merged into a release candidate, `release/<version>`, made from `main` for that one release. New features still branch from `main`, not from the candidate. The candidate is checked as a whole, since features that work alone can disturb each other.
- Only a release candidate is merged into `main`, and only when the person says so. Afterwards remove the worktrees and the git branches of what went in, and keep the gaggle branches.

The tool's name is `gaggle`. It was a working name until 2026-12-09, when the user said to assume it.

## Working with the user

- Use plain language and give one concrete example per question. Abstract questions lose them. Draw examples from how the tool is used (commands, nodes, branches, documents), not from a particular subject matter.
- Describe the tool's purpose in general terms. Don't tie it to a domain or a sample project, in the docs or in explanations.
- Propose the loosest thing that works. Fixed schemas, fixed file sets and enforced categories have been turned down repeatedly.
- Before recommending a design, walk through what actually happens in real use: inside a git repository, when the code branch is switched, with two worktrees, after a clone. Earlier designs were dropped once those cases were played out.
- For design questions, use rounds of numbered questions, each with a recommended answer, worded so that "yes" accepts the recommendation.

## Publishing

- The repository is public (github.com/maximilliangeorge/gaggle). Commits use the GitHub no-reply address, set in this repository's git config; never commit with a personal email address.
- `install.sh` on `main` is what the one-line install runs, so a push to `main` ships to everyone who installs or runs `gaggle update`. Run the full suite before pushing.
- Readable docs: `bun run docs` writes `docs/` from the context history (the recipe is `scripts/docs.ts`). Run it before a `git push` of `main`, not at each commit, and commit what it changed as a commit of its own. It refuses while working documents have unsaved edits.

<!-- gaggle:start -->
## Context history

This project records its reasoning in a context history, kept by gaggle. Start each session with the gaggle skill (`gaggle status`, then the context).

When you mention it to the person, say "the context history", not "the graph", and "a gaggle branch" where a git branch could be meant.
<!-- gaggle:end -->
