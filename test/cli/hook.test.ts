// The staleness hook shipped with the bake skill, run after commit, checkout
// and merge the way an agent's harness would run it.
import { expect, test } from "bun:test";
import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { GIT_ENV, gaggleProject, gitProject, tempDir, type Project } from "../helpers";

const HOOK = resolve(import.meta.dir, "../../skills/bake/hooks/stale-check.sh");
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

function baked() {
  const p = gaggleProject();
  p.commit("One");
  const at = p.commit("Two");
  p.doc("CONTEXT.md", `<!-- baked at ${at} -->\nWe agree on one and two. [${at}]\n`);
  p.commit("Bake the context", "--chore");
  return { p, at };
}

test("a fresh bake is quiet; a new statement makes it stale", () => {
  const { p, at } = baked();
  expect(hook(p)).toBe("");
  p.commit("Three");
  expect(hook(p).trim()).toBe(`CONTEXT.md is stale: 1 new node since ${at}`);
  p.commit("Four");
  expect(hook(p).trim()).toBe(`CONTEXT.md is stale: 2 new nodes since ${at}`);
});

test("chores, uncommitted edits, code commits and other branches never make a bake stale", () => {
  const { p } = baked();
  p.ok(["branch", "elsewhere"]);
  p.commit("On another branch");
  p.ok(["checkout", "main"]);
  p.commit("tidy", "--chore");
  p.doc("notes.md", "unsaved\n");
  p.write("code.ts", "x\n");
  p.codeCommit();
  expect(hook(p)).toBe("");
});

test("after checkout the notice follows that branch's own bake, and a merge makes it stale", () => {
  const { p, at } = baked();
  p.ok(["branch", "side"]);
  p.commit("Side statement");
  // The side branch's bake (inherited) is now stale; main's is not.
  expect(hook(p)).toContain("1 new node");
  p.ok(["checkout", "main"]);
  expect(hook(p)).toBe("");
  p.ok(["merge", "side"]);
  p.ok(["commit", "-m", "Take side in", "--keep-rest"]);
  expect(hook(p).trim()).toBe(`CONTEXT.md is stale: 2 new nodes since ${at}`);
});

test("as an agent hook it answers only gaggle commands, in the harness's format", () => {
  const { p, at } = baked();
  p.commit("Three");
  const other = JSON.stringify({ tool_name: "Bash", tool_input: { command: "ls -la" } });
  expect(hook(p, other)).toBe("");
  const call = JSON.stringify({ tool_name: "Bash", tool_input: { command: 'gaggle commit -m "Three"' } });
  const out = JSON.parse(hook(p, call));
  expect(out.hookSpecificOutput.hookEventName).toBe("PostToolUse");
  expect(out.hookSpecificOutput.additionalContext).toBe(`CONTEXT.md is stale: 1 new node since ${at}`);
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
  const { p } = baked();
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
  expect(out).toContain("Context: 1 statement, no bake");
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
