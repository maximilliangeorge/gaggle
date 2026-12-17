# gaggle

A git-style graph of reasoning. Agents record each step of the reasoning as a **node**, and tell the person what they recorded so the person can object: a one-line statement, an optional body, and references to the files it rests on. Branches hold alternative lines of thinking, working documents travel with the graph, and every session starts from the agreed context instead of rereading everything. The point is that documents written across many agent sessions stop contradicting each other.

## Install

```
curl -fsSL https://raw.githubusercontent.com/maximilliangeorge/gaggle/main/install.sh | sh
```

This needs git and [Bun](https://bun.sh). It builds `gaggle` from a source clone in `~/.local/share/gaggle/src`, puts it in `~/.local/bin`, and installs the Claude Code plugin with the agent skills and two hooks. `gaggle update` updates both; `gaggle status` says when an update is available (`GAGGLE_NO_UPDATE_CHECK=1` turns that off).

## Use

In a git repository, ask your agent to "set up gaggle here" (the **setup** skill), or run `gaggle init` yourself. Then:

```
gaggle status                          # branch, head, code, drift, context, open statements
gaggle commit -m "Use one store per project" --body "Why…" --ref src/store.ts
gaggle context --brief                 # the agreed statements on this branch
gaggle branch idea && gaggle commit -m "Try two stores"
gaggle merge idea                      # a manual merge, guided by the merge skill
gaggle push                            # share the graph on the `gaggle` git branch
```

`gaggle help` lists every command; every command takes `--json`.

## Skills

The plugin ships eight skills: **gaggle** (recording and reading), **bake** (prose summaries of the context), **digest** (folding a part of a long graph into one node), **merge**, **drift-review** (settling references whose files changed), **setup** and **retrofit** (seeding an empty graph from a project's existing docs) and **restate** (bringing older statements in line with the current conventions), plus two hooks: one prints `gaggle status` when a session starts, the other reports stale summaries.

## Develop

```
bun install
bun test            # the full suite, against real temporary git repositories
bun run typecheck
bun run gaggle …    # run from source
```

The design lives in `docs/design.md`, the vocabulary in `GLOSSARY.md`.
