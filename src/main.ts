#!/usr/bin/env bun
// The command layer: parses arguments, decides whether it is at a terminal,
// runs a command and renders its result as plain text or JSON.
import { createInterface } from "node:readline";
import { parseArgs, type ParseArgsConfig } from "node:util";
import { App } from "./app";
import * as C from "./commands";
import { Refusal } from "./errors";
import { renderText, type Result } from "./render";
import * as U from "./update";

type Options = NonNullable<ParseArgsConfig["options"]>;

const SCOPE: Options = { all: { type: "boolean" } };
const LABELS: Options = { label: { type: "string", multiple: true }, "without-label": { type: "string", multiple: true } };

const COMMANDS: Record<string, { options: Options; usage: string }> = {
  init: { options: { empty: { type: "boolean" } }, usage: "gaggle init [--empty]" },
  push: { options: {}, usage: "gaggle push [remote]" },
  pull: { options: {}, usage: "gaggle pull [remote]" },
  status: { options: {}, usage: "gaggle status" },
  commit: {
    options: {
      message: { type: "string", short: "m" },
      body: { type: "string" },
      ref: { type: "string", multiple: true },
      supersedes: { type: "string", multiple: true },
      chore: { type: "boolean" },
      label: { type: "string", multiple: true },
      author: { type: "string" },
      keep: { type: "string", multiple: true },
      "keep-rest": { type: "boolean" },
      corpus: { type: "string", multiple: true },
      "digest-of": { type: "string" },
      digest: { type: "boolean" },
      take: { type: "string", multiple: true },
      confirm: { type: "string" },
      unfold: { type: "boolean" },
      reopen: { type: "string" },
    },
    usage: `gaggle commit -m "<statement>" [--body <text>] [--ref <file or URL>]… [--supersedes <node>]… [--unfold] [--chore] [--label <label>] [--reopen "<the person's words>"] [--author <author>] [--corpus <name>]… [--digest-of <corpus> [--take <node>]… | --digest | --confirm <digest>]`,
  },
  "cherry-pick": { options: {}, usage: "gaggle cherry-pick <node>" },
  branch: {
    options: { delete: { type: "boolean", short: "d" }, move: { type: "boolean", short: "m" } },
    usage: "gaggle branch [<name> [node]] | -d <name> | -m <old> <new>",
  },
  checkout: { options: {}, usage: "gaggle checkout <branch or node>" },
  merge: { options: { abort: { type: "boolean" }, "no-ff": { type: "boolean" } }, usage: "gaggle merge <branch> [--no-ff] | --abort" },
  context: {
    options: {
      ...SCOPE,
      ...LABELS,
      brief: { type: "boolean" },
      expand: { type: "string" },
      with: { type: "string", multiple: true },
      unfold: { type: "string", multiple: true },
    },
    usage: "gaggle context [branch or node] [--all] [--brief] [--expand <node>] [--with <node>]… [--unfold <corpus>]… [--label <l>]… [--without-label <l>]…",
  },
  log: {
    options: {
      ...SCOPE,
      ...LABELS,
      author: { type: "string" },
      since: { type: "string" },
      after: { type: "string" },
      before: { type: "string" },
      "no-chores": { type: "boolean" },
    },
    usage: "gaggle log [branch or node] [--all] [--label <l>]… [--without-label <l>]… [--author <a>] [--since <node>] [--after <date>] [--before <date>] [--no-chores]",
  },
  show: { options: {}, usage: "gaggle show <node>…" },
  corpus: { options: {}, usage: "gaggle corpus [name]" },
  // Case never matters; -i is taken because agents type it out of habit, and a refusal they do not see reads as "nothing found".
  grep: { options: { ...SCOPE, "ignore-case": { type: "boolean", short: "i" } }, usage: "gaggle grep <text>[\\|<text>]… [branch or node] [--all]" },
  diff: { options: { doc: { type: "string" } }, usage: "gaggle diff <a> [b] | --doc <document> <node> [node]" },
  refs: { options: SCOPE, usage: "gaggle refs <file> [branch or node] [--all]" },
  drift: { options: SCOPE, usage: "gaggle drift [branch or node] [--all]" },
  update: { options: {}, usage: "gaggle update" },
  "--version": { options: {}, usage: "gaggle --version" },
};

const HELP = `gaggle: a context history, kept as a git-style graph of reasoning.

${Object.values(COMMANDS)
  .map((c) => `  ${c.usage}`)
  .join("\n")}

Every command takes --json.`;

function isTerminal(env: NodeJS.ProcessEnv): boolean {
  // GAGGLE_TTY=1 or 0 overrides detection (used by tests).
  if (env.GAGGLE_TTY === "1") return true;
  if (env.GAGGLE_TTY === "0") return false;
  return !!process.stdin.isTTY && !!process.stderr.isTTY;
}

async function askYesNo(question: string): Promise<boolean> {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  const answer: string = await new Promise((res) => {
    rl.question(`${question} [Y/n] `, res);
    rl.once("close", () => res(""));
  });
  rl.close();
  return !/^\s*n/i.test(answer);
}

async function run(argv: string[], env: NodeJS.ProcessEnv): Promise<Result | "help"> {
  const [name, ...rest] = argv;
  if (!name || name === "help" || name === "--help" || name === "-h") return "help";
  const spec = COMMANDS[name];
  if (!spec) throw new Refusal(`unknown command ${name}`, "gaggle help");
  let parsed;
  try {
    parsed = parseArgs({
      args: rest,
      options: { ...spec.options, json: { type: "boolean" }, help: { type: "boolean", short: "h" } },
      allowPositionals: true,
      strict: true,
    });
  } catch (e: any) {
    throw new Refusal(e.message.split("\n")[0], spec.usage);
  }
  const o = parsed.values as any;
  const pos = parsed.positionals;
  if (o.help) return "help";
  const cwd = process.cwd();
  const tty = isTerminal(env);

  if (name === "init") return C.init(cwd, env, o, tty ? askYesNo : null);
  if (name === "--version") return { type: "version" as const, version: U.version(env) };
  if (name === "update") return U.update(env);
  const app = App.open(cwd, env);
  switch (name) {
    case "push":
      return C.push(app, pos[0]);
    case "pull":
      return C.pull(app, pos[0]);
    case "status": {
      const notice = U.updateNotice(env);
      return { ...C.status(app), warnings: notice ? [notice] : [] };
    }
    case "commit":
      if (pos.length) throw new Refusal(`unexpected argument ${pos[0]}`, spec.usage);
      return C.commit(app, o);
    case "cherry-pick":
      if (pos.length !== 1) throw new Refusal("name one node to copy", spec.usage);
      return C.cherryPick(app, pos[0]!);
    case "branch":
      if (o.delete) {
        if (pos.length !== 1) throw new Refusal("name one branch to delete", spec.usage);
        return C.branchDelete(app, pos[0]!);
      }
      if (o.move) {
        if (pos.length !== 2) throw new Refusal("give the old and the new name", spec.usage);
        return C.branchRename(app, pos[0]!, pos[1]!);
      }
      if (pos.length === 0) return C.branchList(app);
      return C.branchCreate(app, pos[0]!, pos[1]);
    case "checkout":
      if (pos.length !== 1) throw new Refusal("name one branch or node", spec.usage);
      return C.checkout(app, pos[0]!);
    case "merge":
      return C.merge(app, pos[0], o);
    case "context":
      return C.context(app, pos[0], o);
    case "log":
      return C.log(app, pos[0], o);
    case "show":
      return C.show(app, pos);
    case "corpus":
      return C.corpus(app, pos[0]);
    case "grep":
      return C.grep(app, pos[0], pos[1], o);
    case "diff":
      return o.doc ? C.docDiff(app, o.doc, pos[0], pos[1]) : C.diff(app, pos[0], pos[1]);
    case "refs":
      return C.refs(app, pos[0], pos[1], o);
    case "drift":
      return C.drift(app, pos[0], o);
  }
  throw new Refusal(`unknown command ${name}`, "gaggle help");
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2);
  const json = argv.includes("--json");
  try {
    const result = await run(argv, process.env);
    if (result === "help") {
      process.stdout.write(json ? JSON.stringify({ ok: true, usage: HELP }) + "\n" : HELP + "\n");
      return 0;
    }
    const warnings: string[] = "warnings" in result && Array.isArray(result.warnings) ? result.warnings : [];
    if (json) {
      process.stdout.write(JSON.stringify({ ok: true, ...result, warnings }) + "\n");
    } else {
      const text = renderText(result);
      if (text) process.stdout.write(text + "\n");
      for (const w of warnings) process.stderr.write(`warning: ${w}\n`);
    }
    return 0;
  } catch (e) {
    if (e instanceof Refusal) {
      if (json) {
        process.stdout.write(JSON.stringify({ ok: false, error: { reason: e.reason, hint: e.hint ?? null } }) + "\n");
      } else {
        process.stderr.write(`gaggle: ${e.reason}\n`);
        if (e.hint) process.stderr.write(`  try: ${e.hint}\n`);
      }
      return 1;
    }
    const msg = e instanceof Error ? e.message : String(e);
    if (json) process.stdout.write(JSON.stringify({ ok: false, error: { reason: msg, hint: null, internal: true } }) + "\n");
    else process.stderr.write(`gaggle: internal error: ${msg}\n`);
    return 2;
  }
}

// Not process.exit: it can end the process before a pipe has taken all of
// standard output, which cut output off at 64 KB for a slow reader.
process.exitCode = await main();
