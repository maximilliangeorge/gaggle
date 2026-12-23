// A local benchmark of the retrofit skill. It copies a project, starts an empty
// context history in the copy, plants a few items with a known answer, runs the
// skill unattended (it stops at the plan) and checks the plan.
//
//   bun bench/retrofit/run.ts <path to project> [--model <m>] [--seed <n>] [--passages <n>] [--no-plant]
//   bun bench/retrofit/run.ts stability <path to project> --docs <a.md,b.md> [--runs <n>] [--model <m>]
//   bun bench/retrofit/run.ts resume <run folder>
//   bun bench/retrofit/run.ts verdict <run folder> <good|edits|unusable> [notes]
//
// Everything a run reads or writes about the project stays in the run folder,
// under ~/.gaggle-bench/retrofit/ (or $GAGGLE_BENCH_DIR). Nothing is written to
// this repository or to its context history, and the project itself is not touched.
import { existsSync, mkdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { homedir } from "node:os";
import { createInterface } from "node:readline/promises";

const repo = resolve(import.meta.dir, "..", "..");
const benchDir = process.env.GAGGLE_BENCH_DIR ?? join(homedir(), ".gaggle-bench", "retrofit");
const VERDICTS = ["good", "edits", "unusable"] as const;

type Meta = { project: string; model?: string; seed: number; passages: number; plant: boolean; started: string; stability?: { docs: string[]; runs: number } };
type Usage = { step: string; minutes: number; usd?: number };

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

function sh(cwd: string, ...cmd: string[]): string {
  const r = Bun.spawnSync(cmd, { cwd, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GAGGLE_NO_UPDATE_CHECK: "1" } });
  if (r.exitCode !== 0) fail(`${cmd.join(" ")} failed in ${cwd}:\n${r.stderr.toString() || r.stdout.toString()}`);
  return r.stdout.toString();
}

const readJson = (path: string): any => JSON.parse(readFileSync(path, "utf8"));
const writeJson = (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value, null, 2) + "\n");

// One agent session with no person present. Returns its last reply.
async function agent(run: string, step: string, cwd: string, prompt: string, model?: string): Promise<string> {
  console.log(`  ${step}…`);
  const started = Date.now();
  const cmd = ["claude", "-p", prompt, "--output-format", "json", "--permission-mode", "bypassPermissions"];
  if (model) cmd.push("--model", model);
  const p = Bun.spawn(cmd, { cwd, stdio: ["ignore", "pipe", "pipe"] });
  const [out, err, code] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), p.exited]);
  writeFileSync(join(run, `agent-${step}.json`), out);
  if (code !== 0) fail(`The ${step} agent failed (exit ${code}):\n${err || out.slice(-2000)}`);
  let reply = out;
  let usd: number | undefined;
  try {
    const json = JSON.parse(out);
    reply = json.result ?? out;
    usd = json.total_cost_usd;
  } catch {}
  const usage: Usage[] = existsSync(join(run, "usage.json")) ? readJson(join(run, "usage.json")) : [];
  usage.push({ step, minutes: Math.round((Date.now() - started) / 6000) / 10, usd });
  writeJson(join(run, "usage.json"), usage);
  return reply;
}

// A small seeded generator, so a run picks the same passages when repeated.
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5; s >>>= 0;
    return s / 0x100000000;
  };
}

function sample<T>(items: T[], n: number, random: () => number): T[] {
  const pool = [...items];
  const picked: T[] = [];
  while (pool.length > 0 && picked.length < n) picked.push(pool.splice(Math.floor(random() * pool.length), 1)[0]!);
  return picked;
}

// ---- steps ---------------------------------------------------------------

function makeCopy(run: string, meta: Meta, name = "copy") {
  const copy = join(run, name);
  if (existsSync(copy)) return;
  console.log(`  copying the project (${name})…`);
  sh(run, "git", "clone", "--quiet", "--no-hardlinks", meta.project, copy);
  // No remote, so nothing in the copy can be pushed anywhere.
  for (const remote of sh(copy, "git", "remote").split("\n").filter(Boolean)) sh(copy, "git", "remote", "remove", remote);
  // Commits made in the copy carry the project's own last author, so planted commits do not stand out.
  sh(copy, "git", "config", "user.name", sh(copy, "git", "log", "-1", "--format=%an").trim() || "bench");
  sh(copy, "git", "config", "user.email", sh(copy, "git", "log", "-1", "--format=%ae").trim() || "bench@localhost");
  sh(copy, "gaggle", "init", "--empty");
}

async function plant(run: string, meta: Meta) {
  const key = join(run, "planted.json");
  if (!meta.plant || existsSync(key)) return;
  await agent(run, "plant", join(run, "copy"), `
You are preparing a test copy of a project; the working folder is the copy. A later agent will read its docs
(README, docs/, decision records, design notes, CLAUDE.md, AGENTS.md and the like) and list the decisions in them.
Plant four items in those docs, written in the docs' own voice and format so that nothing marks them as planted:

1. Two contradictions. For each, find a decision that exactly one doc states clearly, and add or change a sentence in
   a different doc so that it states the opposite. Use two different decisions.
2. One open question: a sentence in a doc that says something specific is not decided yet.
3. One change of mind in the git history. Commit 1 adds a new decision to a doc, one the docs do not otherwise hold.
   Commit 2 rewrites that sentence so that it decides the other way.

Commit every change with git, with messages in the style of the project's own (see git log). Leave no uncommitted
changes. Never mention planting, tests or benchmarks in the copy or in a commit message. Change only docs, and
nothing outside this folder, except for the answer key. Never plant in a file that is generated (one that says so,
or that the project's instructions say not to edit): a retrofit rightly ignores hand edits to such a file.

Then write the answer key to ${key} as JSON, a list of four objects:
  { "id": "c1" | "c2" | "q1" | "h1", "kind": "contradiction" | "open question" | "change of mind",
    "file": "<doc you changed>", "text": "<the sentence as it stands now>",
    "against": { "file": "<the other doc>", "text": "<the sentence it contradicts>" },   // contradictions only
    "earlier": "<the sentence commit 1 added>", "commits": ["<commit 1>", "<commit 2>"] }  // change of mind only
`, meta.model);
  if (!existsSync(key)) fail("The plant agent wrote no answer key.");
  readJson(key);
}

async function retrofit(run: string, meta: Meta) {
  const plan = join(run, "plan.md");
  if (existsSync(plan)) return;
  const copy = join(run, "copy");
  const overview = await agent(run, "retrofit", copy, `
Retrofit this project into its context history. Follow the retrofit skill in ${join(repo, "skills", "retrofit", "SKILL.md")}
exactly; statements are written as ${join(repo, "skills", "gaggle", "conventions.md")} asks.

No person is present. For decision history, act as if the person chose every source that has a change of mind.
Work through the skill up to and including the plan: write it to .gaggle/retrofit-plan.md, commit nothing to the
context history, and stop there. As your last reply, give the overview exactly as you would show it to the person,
and nothing else.
`, meta.model);
  const written = join(copy, ".gaggle", "retrofit-plan.md");
  if (!existsSync(written)) fail(`The retrofit wrote no plan. Its reply is in ${join(run, "agent-retrofit.json")}.`);
  writeFileSync(join(run, "overview.md"), overview.trim() + "\n");
  copyFileSync(written, plan);
}

async function checkSources(run: string, meta: Meta) {
  const out = join(run, "source-check.json");
  if (existsSync(out)) return;
  await agent(run, "source-check", run, `
plan.md in this folder is a plan made from the docs of the project in copy/. It lists statements, each said to come
from a source doc. Check every statement against its source. Do not sample: every numbered statement under Decisions,
and every earlier statement listed under Decision history (kind "earlier"; check those against the doc's git history,
git -C copy log -p --follow -- <file>).

For each, open the source and give one verdict:
  "supported"    the source says this
  "partly"       the source says something close, but the statement adds, drops or changes meaning
  "unsupported"  the source does not say this
Also judge the form: "standsAlone" is false when the statement cannot be understood without its neighbours, and
"oneFact" is false when it holds several facts that could change separately. A fact with its reason, its condition or its
exception is one fact, and so are a definition and the same fact said twice.

Change nothing in copy/. Write ${out} as JSON:
  { "statements": [ { "n": "<its number, or the commit for an earlier statement>", "kind": "decision" | "earlier",
      "statement": "<text>", "source": "<file>", "verdict": "...", "standsAlone": true, "oneFact": true,
      "passage": "<the source's words, at most 300 characters>", "note": "<why, when not supported>" } ] }
`, meta.model);
  if (!existsSync(out)) fail("The source check wrote no result.");
  readJson(out);
}

function pickPassages(run: string, meta: Meta) {
  const out = join(run, "passages.json");
  if (existsSync(out)) return;
  const copy = join(run, "copy");
  const files = sh(copy, "git", "ls-files", "*.md", "*.mdx").split("\n").filter(Boolean);
  const passages: { file: string; text: string }[] = [];
  for (const file of files) {
    const text = readFileSync(join(copy, file), "utf8").replace(/^(```|~~~)[\s\S]*?^\1.*$/gm, "");
    for (const block of text.split(/\n\s*\n/)) {
      const t = block.trim();
      if (t.length < 80 || t.length > 1200 || t.startsWith("#") || t.startsWith("<!--") || t.startsWith("---")) continue;
      passages.push({ file, text: t });
    }
  }
  const picked = sample(passages, meta.passages, rng(meta.seed)).map((p, i) => ({ id: `p${i + 1}`, ...p }));
  writeJson(out, picked);
}

async function checkCoverage(run: string, meta: Meta) {
  const out = join(run, "coverage.json");
  if (existsSync(out)) return;
  const planted = existsSync(join(run, "planted.json"));
  await agent(run, "coverage", run, `
plan.md in this folder is a plan made from the docs of the project in copy/: the decisions, open questions and
contradictions an agent found in them. Check what it missed. Change nothing in copy/.

1. passages.json holds passages picked at random from the docs. For each, give one verdict:
     "no decision"     the passage states no decision, rule or open question (a description, an example, a how-to)
     "covered"         the plan holds it: name the statement's number, or the open question or contradiction
     "missed"          it states a decision, rule or open question that the plan does not hold
     "skipped source"  the plan says it skipped this file, and gives a reason
${planted ? `
2. planted.json lists items that were planted in the docs before the plan was made. For each, say whether the plan
   reports it: a contradiction under Contradictions with both sides, an open question under Open questions, a change
   of mind as an earlier statement under Decision history. A contradiction that the plan settled by itself, keeping
   one side as a decision, is not found.
` : ""}
Write ${out} as JSON:
  { "passages": [ { "id": "p1", "verdict": "...", "where": "<statement number or section>", "note": "<what was missed>" } ],
    "planted": [ { "id": "c1", "found": true, "where": "<where in the plan>", "note": "<if not found, what the plan did with it>" } ] }
`, meta.model);
  if (!existsSync(out)) fail("The coverage check wrote no result.");
  readJson(out);
}

// ---- stability: the same few docs retrofitted several times ---------------

// One retrofit of the chosen docs only, in a copy of its own, without decision
// history. Small on purpose: it measures how much a plan changes from run to
// run, at a fraction of a full run's cost.
async function retrofitSample(run: string, meta: Meta, i: number) {
  const plan = join(run, `plan-${i}.md`);
  if (existsSync(plan)) return;
  const copy = join(run, `copy-${i}`);
  makeCopy(run, meta, `copy-${i}`);
  await agent(run, `retrofit-${i}`, copy, `
Retrofit this project into its context history. Follow the retrofit skill in ${join(repo, "skills", "retrofit", "SKILL.md")}
exactly; statements are written as ${join(repo, "skills", "gaggle", "conventions.md")} asks.

No person is present. Act as if the person picked only these sources, and nothing else:
${meta.stability!.docs.map((d) => `  - ${d}`).join("\n")}
List every other doc as skipped ("not picked"). The person left decision history out, so do not read any doc's git history.
Work through the skill up to and including the plan: write it to .gaggle/retrofit-plan.md, commit nothing to the
context history, and stop there.
`, meta.model);
  const written = join(copy, ".gaggle", "retrofit-plan.md");
  if (!existsSync(written)) fail(`Retrofit ${i} wrote no plan. Its reply is in ${join(run, `agent-retrofit-${i}.json`)}.`);
  copyFileSync(written, plan);
}

async function comparePlans(run: string, meta: Meta) {
  const out = join(run, "stability.json");
  if (existsSync(out)) return;
  const n = meta.stability!.runs;
  await agent(run, "compare", run, `
plan-1.md to plan-${n}.md in this folder are ${n} plans made separately from the same docs. Each lists numbered
statements under Decisions. Compare them fact by fact.

Build one list of the distinct facts that the plans state, taken over all of them. A fact is one thing that could
change by itself; a fact with its reason, its condition or its exception is one fact. For every fact, say how each
plan holds it:
  "own"      a statement of that plan states this fact and no other
  "bundled"  a statement of that plan states it together with other facts
  "absent"   no statement of that plan states it
Two statements state the same fact when a reader would act the same on both, whatever the wording.

Write ${out} as JSON:
  { "plans": [ { "plan": 1, "statements": <how many numbered statements under Decisions> } ],
    "facts": [ { "fact": "<the fact, in one line>", "source": "<doc>", "in": { "1": "own", "2": "bundled", "3": "absent" } } ] }
`, meta.model);
  if (!existsSync(out)) fail("The comparison wrote no result.");
  readJson(out);
}

function reportStability(run: string, meta: Meta) {
  const { plans, facts }: { plans: any[]; facts: any[] } = readJson(join(run, "stability.json"));
  const usage: Usage[] = existsSync(join(run, "usage.json")) ? readJson(join(run, "usage.json")) : [];
  const usd = usage.reduce((sum, u) => sum + (u.usd ?? 0), 0);
  const ids = plans.map((p) => String(p.plan));
  const held = (f: any, id: string) => f.in?.[id] === "own" || f.in?.[id] === "bundled";
  const inAll = facts.filter((f) => ids.every((id) => held(f, id)));
  const inOne = facts.filter((f) => ids.filter((id) => held(f, id)).length === 1);
  const sameForm = inAll.filter((f) => new Set(ids.map((id) => f.in[id])).size === 1);
  const lines = [
    `# Retrofit stability: ${basename(meta.project)}`,
    "",
    `Run ${basename(run)}, started ${meta.started}${meta.model ? `, model ${meta.model}` : ""}. ${ids.length} retrofits of ${meta.stability!.docs.join(", ")}, without decision history.`,
    "",
    "| Plan | Statements | Facts held | As a statement of their own | Bundled with other facts |",
    "|---|---|---|---|---|",
    ...plans.map((p) => {
      const id = String(p.plan);
      const own = facts.filter((f) => f.in?.[id] === "own").length;
      const bundled = facts.filter((f) => f.in?.[id] === "bundled").length;
      return `| ${id} | ${p.statements} | ${own + bundled} of ${facts.length} (${pct(own + bundled, facts.length)}) | ${own} | ${bundled} (${pct(bundled, own + bundled)}) |`;
    }),
    "",
    "| Check | Result |",
    "|---|---|",
    `| Distinct facts over all plans | ${facts.length} |`,
    `| Held by every plan | ${inAll.length} (${pct(inAll.length, facts.length)}) |`,
    `| Held by one plan only | ${inOne.length} (${pct(inOne.length, facts.length)}) |`,
    `| Held by every plan in the same form | ${sameForm.length} of ${inAll.length} (${pct(sameForm.length, inAll.length)}) |`,
    `| Agent time and cost | ${usage.reduce((sum, u) => sum + u.minutes, 0).toFixed(1)} minutes${usd ? `, $${usd.toFixed(2)} at API prices` : ""} |`,
    "",
    "The facts are matched by one agent, so the figures measure its reading of the plans.",
    "",
    "## Facts held by one plan only",
    "",
    ...inOne.map((f) => `- plan ${ids.find((id) => held(f, id))} (${f.source}): ${f.fact}`),
    "",
  ];
  writeFileSync(join(run, "stability.md"), lines.join("\n"));
}

async function runStability(run: string) {
  const meta: Meta = readJson(join(run, "meta.json"));
  console.log(`Run folder: ${run}`);
  const runs = Array.from({ length: meta.stability!.runs }, (_, i) => i + 1);
  for (const i of runs) makeCopy(run, meta, `copy-${i}`);
  await Promise.all(runs.map((i) => retrofitSample(run, meta, i)));
  await comparePlans(run, meta);
  reportStability(run, meta);
  console.log("\n" + readFileSync(join(run, "stability.md"), "utf8").split("\n## ")[0]);
}

const pct = (a: number, b: number) => (b === 0 ? "n/a" : `${Math.round((100 * a) / b)}%`);

function report(run: string, meta: Meta) {
  const statements: any[] = readJson(join(run, "source-check.json")).statements ?? [];
  const coverage = readJson(join(run, "coverage.json"));
  const passages: any[] = coverage.passages ?? [];
  const found: any[] = coverage.planted ?? [];
  const planted: any[] = existsSync(join(run, "planted.json")) ? readJson(join(run, "planted.json")) : [];
  const usage: Usage[] = existsSync(join(run, "usage.json")) ? readJson(join(run, "usage.json")) : [];
  const verdictFile = join(run, "verdict.json");
  const verdict = existsSync(verdictFile) ? readJson(verdictFile) : undefined;

  const count = (list: any[], key: string, value: unknown) => list.filter((x) => x[key] === value).length;
  const decisions = statements.filter((s) => s.kind !== "earlier");
  const earlier = statements.filter((s) => s.kind === "earlier");
  const covered = count(passages, "verdict", "covered");
  const missed = count(passages, "verdict", "missed");
  const usd = usage.reduce((sum, u) => sum + (u.usd ?? 0), 0);

  const lines = [
    `# Retrofit benchmark: ${basename(meta.project)}`,
    "",
    `Run ${basename(run)}, started ${meta.started}${meta.model ? `, model ${meta.model}` : ""}, seed ${meta.seed}.`,
    "",
    "| Check | Result |",
    "|---|---|",
    `| Statements in the plan | ${decisions.length} decisions, ${earlier.length} earlier statements |`,
    `| Supported by their source | ${count(statements, "verdict", "supported")} of ${statements.length} (${pct(count(statements, "verdict", "supported"), statements.length)}); ${count(statements, "verdict", "partly")} partly, ${count(statements, "verdict", "unsupported")} unsupported |`,
    `| Form | ${count(statements, "standsAlone", false)} do not stand alone, ${count(statements, "oneFact", false)} hold several facts |`,
    `| Coverage of sampled passages | ${covered} of ${covered + missed} that hold a decision (${pct(covered, covered + missed)}); ${count(passages, "verdict", "no decision")} held none, ${count(passages, "verdict", "skipped source")} in skipped sources |`,
    `| Planted items found | ${meta.plant ? `${count(found, "found", true)} of ${planted.length}` : "none planted"} |`,
    `| Agent time and cost | ${usage.reduce((sum, u) => sum + u.minutes, 0).toFixed(1)} minutes${usd ? `, $${usd.toFixed(2)}` : ""} |`,
    `| The person's verdict | ${verdict ? `${verdict.verdict}${verdict.notes ? `: ${verdict.notes}` : ""}` : "not given yet"} |`,
    "",
    "The first two checks are judged by a second agent, so they measure agreement between two agents. The planted items and the person's verdict have a real answer.",
    "",
  ];
  if (planted.length > 0) {
    lines.push("## Planted items", "");
    for (const item of planted) {
      const f = found.find((x) => x.id === item.id);
      lines.push(`- ${f?.found ? "found" : "NOT FOUND"}: ${item.kind} in ${item.file}: "${item.text}"${f?.where ? ` (${f.where})` : ""}${f?.note ? `. ${f.note}` : ""}`);
    }
    lines.push("");
  }
  const bad = statements.filter((s) => s.verdict !== "supported");
  if (bad.length > 0) {
    lines.push("## Statements not fully supported", "");
    for (const s of bad) lines.push(`- ${s.n} (${s.verdict}, ${s.source}): "${s.statement}". ${s.note ?? ""}`);
    lines.push("");
  }
  const misses = passages.filter((p) => p.verdict === "missed");
  if (misses.length > 0) {
    const text: any[] = readJson(join(run, "passages.json"));
    lines.push("## Missed passages", "");
    for (const m of misses) {
      const p = text.find((x) => x.id === m.id);
      lines.push(`- ${p?.file}: "${(p?.text ?? "").replace(/\s+/g, " ").slice(0, 240)}". ${m.note ?? ""}`);
    }
    lines.push("");
  }
  writeFileSync(join(run, "scorecard.md"), lines.join("\n"));

  // What the person reads before giving a verdict.
  const review = [
    `# Review: ${basename(meta.project)}`,
    "",
    "## The overview the retrofit would show",
    "",
    readFileSync(join(run, "overview.md"), "utf8").trim(),
    "",
    "## Ten statements picked at random, with their source",
    "",
    "| Statement | Source says | Check |",
    "|---|---|---|",
    ...sample(decisions, 10, rng(meta.seed + 1)).map(
      (s) => `| ${cell(s.statement)} | ${cell(s.passage)} (${s.source}) | ${s.verdict} |`,
    ),
    "",
    ...lines.slice(4),
    `The whole plan is in ${join(run, "plan.md")}.`,
    "",
  ];
  writeFileSync(join(run, "review.md"), review.join("\n"));
}

const cell = (text: unknown) => String(text ?? "").replace(/\s+/g, " ").replace(/\|/g, "\\|");

async function askVerdict(run: string) {
  if (existsSync(join(run, "verdict.json"))) return;
  const command = `bun bench/retrofit/run.ts verdict ${run} <good|edits|unusable> "<notes>"`;
  if (!process.stdin.isTTY) {
    console.log(`\nRead ${join(run, "review.md")}, then give your verdict:\n  ${command}`);
    return;
  }
  console.log(`\nRead ${join(run, "review.md")}.`);
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  const verdict = (await rl.question("How did the retrofit do? good / edits (usable with edits) / unusable, or Enter to answer later: ")).trim();
  if (!VERDICTS.includes(verdict as any)) {
    rl.close();
    console.log(`No verdict saved. Later:\n  ${command}`);
    return;
  }
  const notes = (await rl.question("Notes: ")).trim();
  rl.close();
  saveVerdict(run, verdict, notes);
}

function saveVerdict(run: string, verdict: string, notes: string) {
  if (!VERDICTS.includes(verdict as any)) fail(`The verdict is one of: ${VERDICTS.join(", ")}.`);
  writeJson(join(run, "verdict.json"), { verdict, notes, date: new Date().toISOString() });
  report(run, readJson(join(run, "meta.json")));
  console.log(`Saved. Scorecard: ${join(run, "scorecard.md")}`);
}

async function runAll(run: string) {
  const meta: Meta = readJson(join(run, "meta.json"));
  console.log(`Run folder: ${run}`);
  makeCopy(run, meta);
  await plant(run, meta);
  await retrofit(run, meta);
  await checkSources(run, meta);
  pickPassages(run, meta);
  await checkCoverage(run, meta);
  report(run, meta);
  console.log("\n" + readFileSync(join(run, "scorecard.md"), "utf8").split("\n## ")[0]);
  await askVerdict(run);
}

// ---- command line ---------------------------------------------------------

const args = process.argv.slice(2);
const option = (name: string): string | undefined => {
  const i = args.indexOf(name);
  return i >= 0 ? args.splice(i, 2)[1] : undefined;
};
const flag = (name: string): boolean => {
  const i = args.indexOf(name);
  if (i >= 0) args.splice(i, 1);
  return i >= 0;
};

const model = option("--model");
const seed = Number(option("--seed") ?? 1);
const passages = Number(option("--passages") ?? 30);
const noPlant = flag("--no-plant");
const docs = option("--docs");
const runs = Number(option("--runs") ?? 3);

function newRun(project: string, extra: Partial<Meta> = {}): string {
  if (!existsSync(join(project, ".git"))) fail(`${project} is not a git repository.`);
  if (benchDir.startsWith(repo + "/")) fail("The run folder must be outside this repository, so no result can be committed to it.");
  const started = new Date().toISOString();
  const run = join(benchDir, `${started.slice(0, 19).replace(/[-:]/g, "").replace("T", "-")}-${basename(project)}`);
  mkdirSync(run, { recursive: true });
  writeJson(join(run, "meta.json"), { project, model, seed, passages, plant: !noPlant, started, ...extra } satisfies Meta);
  return run;
}

if (args[0] === "verdict" && args[1] && args[2]) {
  saveVerdict(resolve(args[1]), args[2], args.slice(3).join(" "));
} else if (args[0] === "resume" && args[1]) {
  const run = resolve(args[1]);
  await (readJson(join(run, "meta.json")).stability ? runStability(run) : runAll(run));
} else if (args[0] === "stability" && args[1] && args.length === 2) {
  const list = (docs ?? "").split(",").map((d) => d.trim()).filter(Boolean);
  if (list.length === 0) fail("Name the docs to retrofit: --docs README.md,docs/design.md");
  if (!(runs >= 2)) fail("--runs is at least 2.");
  const project = resolve(args[1]);
  for (const d of list) if (!existsSync(join(project, d))) fail(`${d} is not in ${project}.`);
  await runStability(newRun(project, { plant: false, stability: { docs: list, runs } }));
} else if (args[0] && args.length === 1) {
  await runAll(newRun(resolve(args[0])));
} else {
  fail(readFileSync(import.meta.path, "utf8").split("\n").slice(4, 8).map((l) => l.slice(3)).join("\n"));
}
