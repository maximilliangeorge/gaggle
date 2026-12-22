# Retrofit benchmark

A local sanity check of the retrofit skill, run on projects you know well. It is not a published benchmark: its results stay on your machine.

```
bun run bench:retrofit <path to project> [--model <m>] [--seed <n>] [--passages <n>] [--no-plant]
bun run bench:retrofit resume <run folder>
bun run bench:retrofit verdict <run folder> <good|edits|unusable> "<notes>"
```

A run:

1. **Copies** the project into a run folder, removes the copy's remotes and starts an empty context history in it. The project itself is not touched.
2. **Plants** four items in the copy's docs, with an answer key kept outside the copy: two contradictions, one open question, and one change of mind in the git history.
3. **Runs the retrofit skill** from this checkout, unattended and with decision history for every source. Unattended, the skill stops at the plan, so nothing is saved to any context history.
4. **Checks the plan:**
   - every statement against the source it names (supported, partly, unsupported);
   - passages picked at random from the docs, for decisions the plan missed;
   - the planted items, for how many the plan reports.
5. **Asks for your verdict.** `review.md` shows the overview, ten statements picked at random beside their source, and what was flagged. You answer good, edits (usable with edits) or unusable, with notes.

The first two checks are judged by a second agent, so they measure agreement between two agents. The planted items and your verdict have a real answer.

## Where things go

Run folders live in `~/.gaggle-bench/retrofit/` (or `$GAGGLE_BENCH_DIR`), one per run: the copy, the plan, each check's result, `scorecard.md`, `review.md` and `verdict.json`. A run refuses a folder inside this repository.

This repository and its context history are public. Nothing about a project you run this on belongs in either: no name, path, doc text or result. The project's docs do go to the model provider, as in any session in that project.

A step that already has its result is skipped, so `resume` continues a run that stopped part-way.

## Stability, on a small sample

```
bun run bench:retrofit stability <path to project> --docs README.md,docs/design.md [--runs 3] [--model sonnet]
```

Retrofits only the named docs, several times, each in a copy of its own and without decision history, then has one agent match the plans fact by fact. `stability.md` in the run folder says how many statements each plan made, how many of the facts every plan holds, and how many facts each plan bundled into a statement with others. Nothing is planted and no verdict is asked. Four short docs and three runs take about six minutes; keep the sample small, since the cost grows with the docs.
