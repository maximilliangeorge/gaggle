// The staleness hook shipped with the report skill, run after commit, checkout
// and merge the way an agent's harness would run it.
import { expect, test } from "bun:test";
import { chmodSync, existsSync, mkdirSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { GIT_ENV, gaggleProject, gitProject, Project, sh, tempDir } from "../helpers";

const HOOK = resolve(import.meta.dir, "../../skills/report/hooks/stale-check.sh");
const MAIN = resolve(import.meta.dir, "../../src/main.ts");

// A `gaggle` on PATH that runs this checkout's source.
const BIN = (() => {
  const bin = join(tempDir(), "bin");
  mkdirSync(bin);
  writeFileSync(join(bin, "gaggle"), `#!/bin/sh\nexec bun ${JSON.stringify(MAIN)} "$@"\n`);
  chmodSync(join(bin, "gaggle"), 0o755);
  return bin;
})();

function hook(p: Project, stdin?: string): string {
  const r = Bun.spawnSync(["sh", HOOK], {
    cwd: p.dir,
    stdin: stdin === undefined ? "ignore" : Buffer.from(stdin),
    env: { ...process.env, PATH: `${BIN}:${process.env.PATH}` },
  });
  if (r.exitCode !== 0) throw new Error(`hook failed: ${r.stderr.toString()}`);
  return r.stdout.toString();
}

function reported(marker = "report") {
  const p = gaggleProject();
  p.commit("One");
  const at = p.commit("Two");
  p.doc("CONTEXT.md", `<!-- ${marker} at ${at} -->\nWe agree on one and two. [${at}]\n`);
  p.commit("Write the report", "--chore");
  return { p, at };
}

test("a fresh report is quiet; a new statement puts it behind", () => {
  const { p, at } = reported();
  expect(hook(p)).toBe("");
  p.commit("Three");
  expect(hook(p).trim()).toBe(`The report CONTEXT.md is 1 statement behind (written at ${at})`);
  p.commit("Four");
  expect(hook(p).trim()).toBe(`The report CONTEXT.md is 2 statements behind (written at ${at})`);
});

test("a report written under the earlier name, with a baked-at line, is still followed", () => {
  const { p, at } = reported("baked");
  expect(hook(p)).toBe("");
  p.commit("Three");
  expect(hook(p).trim()).toBe(`The report CONTEXT.md is 1 statement behind (written at ${at})`);
  expect(p.ok(["status"]).reports).toEqual([{ path: "CONTEXT.md", at, since: 1 }]);
});

test("chores, uncommitted edits, code commits and other branches never put a report behind", () => {
  const { p } = reported();
  p.ok(["branch", "elsewhere"]);
  p.commit("On another branch");
  p.ok(["checkout", "main"]);
  p.commit("tidy", "--chore");
  p.doc("notes.md", "unsaved\n");
  p.write("code.ts", "x\n");
  p.codeCommit();
  expect(hook(p)).toBe("");
});

test("after checkout the notice follows that branch's own report, and a merge puts it behind", () => {
  const { p, at } = reported();
  p.ok(["branch", "side"]);
  p.commit("Side statement");
  // The side branch's report (inherited) is now behind; main's is not.
  expect(hook(p)).toContain("1 statement behind");
  p.ok(["checkout", "main"]);
  expect(hook(p)).toBe("");
  p.ok(["merge", "side", "--no-ff"]);
  p.ok(["commit", "-m", "Take side in", "--keep-rest"]);
  expect(hook(p).trim()).toBe(`The report CONTEXT.md is 2 statements behind (written at ${at})`);
});

test("as an agent hook it answers only gaggle commands, in the harness's format", () => {
  const { p, at } = reported();
  p.commit("Three");
  const other = JSON.stringify({ tool_name: "Bash", tool_input: { command: "ls -la" } });
  expect(hook(p, other)).toBe("");
  const call = JSON.stringify({ tool_name: "Bash", tool_input: { command: 'gaggle commit -m "Three"' } });
  const out = JSON.parse(hook(p, call));
  expect(out.hookSpecificOutput.hookEventName).toBe("PostToolUse");
  expect(out.hookSpecificOutput.additionalContext).toBe(`The report CONTEXT.md is 1 statement behind (written at ${at})`);
});

// A PATH holding only what the hook itself needs, without gaggle.
function pathWithoutGaggle(): string {
  const bin = join(tempDir(), "bin");
  mkdirSync(bin);
  for (const tool of ["sh", "cat", "grep", "find", "sort", "head", "sed", "awk", "dirname", "pwd"]) {
    const found = Bun.which(tool);
    if (found) Bun.spawnSync(["ln", "-s", found, join(bin, tool)]);
  }
  return bin;
}

function hookWithoutGaggle(dir: string, stdin?: string): { code: number; out: string } {
  const r = Bun.spawnSync(["/bin/sh", HOOK], {
    cwd: dir,
    stdin: stdin === undefined ? "ignore" : Buffer.from(stdin),
    env: { ...process.env, PATH: pathWithoutGaggle() },
  });
  return { code: r.exitCode ?? -1, out: r.stdout.toString() };
}

test("without gaggle on PATH it says so where a graph is in use, and stays quiet elsewhere", () => {
  const { p } = reported();
  const call = JSON.stringify({ tool_name: "Bash", tool_input: { command: "gaggle status" } });
  const r = hookWithoutGaggle(p.dir, call);
  expect(r.code).toBe(0);
  const msg = JSON.parse(r.out).hookSpecificOutput.additionalContext;
  expect(msg).toContain("gaggle is not on PATH");
  expect(msg).toContain("install.sh | sh");
  expect(hookWithoutGaggle(p.dir).out).toContain("gaggle is not on PATH");
  // A project that does not use gaggle hears nothing.
  const plain = tempDir();
  expect(hookWithoutGaggle(plain, call)).toEqual({ code: 0, out: "" });
});

// The session-start notice shipped with the gaggle skill.
const START = resolve(import.meta.dir, "../../skills/gaggle/hooks/session-start.sh");

function sessionStart(dir: string, path = `${BIN}:${process.env.PATH}`): string {
  const r = Bun.spawnSync(["/bin/sh", START], {
    cwd: dir,
    stdin: Buffer.from(JSON.stringify({ hook_event_name: "SessionStart", source: "startup" })),
    env: { ...process.env, ...GIT_ENV, PATH: path, GAGGLE_NO_UPDATE_CHECK: "1" },
  });
  if (r.exitCode !== 0) throw new Error(`hook failed: ${r.stderr.toString()}`);
  return r.stdout.toString();
}

test("a session in a project with a graph starts with gaggle status; other projects hear nothing", () => {
  const p = gaggleProject();
  p.commit("Here we are");
  p.write("a.txt", "a\n");
  p.codeCommit();
  const out = sessionStart(p.dir);
  expect(out).toContain("records its reasoning in a context history");
  expect(out).toContain("On branch main at");
  expect(out).toContain("1 commit since the head node was made");
  expect(out).toContain("Context: 1 statement\n");
  // From a subfolder, and in a second worktree that has never run gaggle.
  mkdirSync(join(p.dir, "sub"));
  expect(sessionStart(join(p.dir, "sub"))).toContain("On branch main at");
  const second = join(tempDir(), "second");
  p.git("worktree", "add", "-q", second, "-b", "feature");
  expect(sessionStart(second)).toContain("On branch main at");
  // Without the binary it says how to get it.
  expect(sessionStart(p.dir, `${pathWithoutGaggle()}:${dirname(Bun.which("git")!)}`)).toContain("gaggle is not on PATH");
  // A git project without a graph, and a folder outside git, are left alone.
  expect(sessionStart(gitProject().dir)).toBe("");
  expect(sessionStart(tempDir())).toBe("");
});

// A project whose context history was pushed to a bare repository, for clones
// in which `gaggle init` has not been run.
function pushedProject(): { p: Project; bare: string } {
  const p = gaggleProject();
  p.commit("Here we are");
  const bare = join(tempDir(), "shared.git");
  p.git("init", "-q", "--bare", "-b", "main", bare);
  p.git("remote", "add", "origin", bare);
  p.git("push", "-q", "origin", "main");
  p.ok(["push"]);
  return { p, bare };
}

function cloneOf(bare: string, ...options: string[]): Project {
  const dir = join(tempDir(), "clone");
  sh(tempDir(), ["git", "clone", "-q", ...options, bare, dir]);
  return new Project(dir);
}

test("in a clone where gaggle init has not been run, the session-start notice names it", () => {
  const { bare } = pushedProject();
  const c = cloneOf(bare);
  // The remote is gone, so the notice can only come from what the clone holds.
  renameSync(bare, `${bare}.away`);
  const out = sessionStart(c.dir);
  expect(out).toContain("context history");
  expect(out).toContain("`gaggle init`");
  expect(out.trim().split("\n")).toHaveLength(1);
  // From a subfolder and in a second worktree as well.
  mkdirSync(join(c.dir, "sub"));
  expect(sessionStart(join(c.dir, "sub"))).toBe(out);
  const second = join(tempDir(), "second");
  c.git("worktree", "add", "-q", second, "-b", "feature");
  expect(sessionStart(second)).toBe(out);
  // Without the binary it says how to get it.
  const withoutGaggle = `${pathWithoutGaggle()}:${dirname(Bun.which("git")!)}`;
  expect(sessionStart(c.dir, withoutGaggle)).toContain("install.sh | sh");
  // The hook set nothing up.
  expect(c.exists(".gaggle")).toBe(false);
  expect(c.exists(".git/gaggle")).toBe(false);
  // Once init has pulled the context history, the usual notice takes over in both worktrees.
  renameSync(`${bare}.away`, bare);
  c.ok(["init"]);
  expect(sessionStart(c.dir)).toContain("On branch main at");
  expect(sessionStart(second)).toContain("On branch main at");
  expect(sessionStart(c.dir)).not.toContain("gaggle init");
});

test("the notice in a clone gives commands that work when the remote is not called origin", () => {
  const { p, bare } = pushedProject();
  const c = cloneOf(bare, "-o", "upstream");
  const out = sessionStart(c.dir);
  expect(out).toContain("upstream");
  expect(out).not.toContain("gaggle pull");
  c.ok(["init"]);
  expect(c.ok(["status"]).statements).toBe(1);

  // init asks origin alone where there is one; a context history on another remote needs a pull.
  const plain = join(tempDir(), "plain.git");
  p.git("init", "-q", "--bare", "-b", "main", plain);
  p.git("push", "-q", plain, "main");
  const two = cloneOf(plain);
  expect(sessionStart(two.dir)).toBe("");
  two.git("remote", "add", "shared", bare);
  two.git("fetch", "-q", "shared");
  expect(sessionStart(two.dir)).toContain("`gaggle init` and then `gaggle pull shared`");
  two.ok(["init"]);
  two.ok(["pull", "shared"]);
  expect(two.ok(["status"]).statements).toBe(1);
});

test("a git branch that only happens to be called gaggle is no context history", () => {
  const p = gitProject();
  const bare = join(tempDir(), "code.git");
  p.git("init", "-q", "--bare", "-b", "main", bare);
  p.git("push", "-q", bare, "main", "main:gaggle", "main:feat/gaggle");
  expect(sessionStart(cloneOf(bare).dir)).toBe("");
});

test("without a conventions file of its own, a project's session-start notice names gaggle's defaults", () => {
  const p = gaggleProject();
  p.commit("Here we are");
  p.write("AGENTS.md", "Ask before you add to the context history.\n");
  const defaults = resolve(import.meta.dir, "../../skills/gaggle/conventions.md");
  expect(existsSync(defaults)).toBe(true);
  const out = sessionStart(p.dir);
  expect(out).toContain(defaults);
  expect(out.indexOf("Context: 1 statement")).toBeLessThan(out.indexOf(defaults));
  // The missing file is not named: sessions that looked for it took its absence for "no conventions".
  expect(out).not.toContain(".gaggle/files/conventions.md");
  // The person's own rules are looked up here too.
  expect(out).toContain("grep -n");
  // Then it asks for the whole list: told of the conventions alone, sessions read those and searched the rest.
  expect(out.lastIndexOf("gaggle context --brief")).toBeGreaterThan(out.indexOf("grep -n"));
  // After that come only the rules that a session needs even when it opens none of these files.
  const rules = out.slice(out.indexOf("Rules for every task:")).trim().split("\n");
  expect(rules).toHaveLength(9);
  expect(rules[1]).toContain("newest word holds");
  expect(rules[1]).toContain("--supersedes");
  expect(rules[2]).toContain("both stand");
  expect(rules[3]).toContain("worked out");
  expect(rules[4]).toContain("--label open");
  expect(rules[8]).toContain("never carried out");
  // Without this, a session undid what the person had just set, to fit an older decision.
  expect(rules[8]).toContain("Never change something the person set after that decision");
  expect(out.indexOf("Rules for every task")).toBeGreaterThan(out.lastIndexOf("gaggle context --brief"));
  // Once the project has its own file, only that one is named.
  p.doc("conventions.md", "# Conventions\n");
  p.commit("Add gaggle's default conventions", "--chore");
  expect(sessionStart(p.dir)).not.toContain(defaults);
});

test("the session-start notice names the project's conventions file, also in a worktree new to gaggle", () => {
  const p = gaggleProject();
  p.commit("Here we are");
  p.doc("conventions.md", "# Conventions\n");
  p.commit("Add gaggle's default conventions", "--chore");
  const file = (dir: string) => join(realpathSync(dir), ".gaggle/files/conventions.md");
  expect(sessionStart(p.dir)).toContain(file(p.dir));
  mkdirSync(join(p.dir, "sub"));
  expect(sessionStart(join(p.dir, "sub"))).toContain(file(p.dir));
  const second = join(tempDir(), "second");
  p.git("worktree", "add", "-q", second, "-b", "feature");
  const out = sessionStart(second);
  expect(out).toContain(file(second));
  expect(out).toContain("gaggle context --brief");
  // Named after the status, which is what an agent acts on first.
  expect(out.indexOf("On branch main at")).toBeLessThan(out.indexOf(file(second)));
});

test("the session-start notice gives a command that finds the person's own rules for the context history", () => {
  const p = gaggleProject();
  p.doc("conventions.md", "# Conventions\n");
  p.commit("Add gaggle's default conventions", "--chore");
  const lookup = () => sessionStart(p.dir).match(/grep -n .*$/m)?.[0] ?? "";
  // A file is named only when it is there: a project with AGENTS.md alone is not told of a CLAUDE.md.
  p.write("AGENTS.md", "Prices are in kronor.\nAsk before you add to the context history.\n");
  expect(lookup()).toContain(join(realpathSync(p.dir), "AGENTS.md"));
  expect(lookup()).not.toContain(join(realpathSync(p.dir), "CLAUDE.md"));
  p.write("CLAUDE.md", "In gaggle, `open` marks what is agreed.\n");
  const found = Bun.spawnSync(["sh", "-c", lookup()], { cwd: p.dir }).stdout.toString();
  expect(found).toContain("Ask before you add");
  expect(found).toContain("`open` marks what is agreed");
  expect(found).not.toContain("kronor");
});
