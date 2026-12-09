import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gitProject, gaggleProject, runGaggle, tempDir } from "../helpers";

test("init makes an empty graph with a main branch in the shared git folder", () => {
  const p = gitProject();
  const out = p.ok(["init"]);
  expect(out.branch).toBe("main");
  expect(existsSync(join(p.dir, ".git/gaggle/nodes"))).toBe(true);
  expect(existsSync(join(p.dir, ".git/gaggle/branches/main"))).toBe(true);
  expect(p.ok(["branch"]).branches.map((b: any) => b.name)).toEqual(["main"]);
});

test("init hides .gaggle/ from git", () => {
  const p = gaggleProject();
  p.doc("notes.md", "a note\n");
  expect(readFileSync(join(p.dir, ".git/info/exclude"), "utf8")).toContain(".gaggle/");
  expect(p.git("status", "--porcelain")).toBe("");
});

test("init outside a git repository stops and says to run git init", () => {
  const dir = tempDir();
  const r = runGaggle(dir, ["init"]);
  expect(r.code).not.toBe(0);
  expect(r.json.ok).toBe(false);
  expect(r.json.error.hint).toContain("git init");
});

test("running init twice is harmless", () => {
  const p = gaggleProject();
  const out = p.ok(["init"]);
  expect(out.already).toBe(true);
});

test("the first commit on an empty graph becomes the root node", () => {
  const p = gaggleProject();
  const out = p.ok(["commit", "-m", "Start here"]);
  expect(out.node.parents).toEqual([]);
  const log = p.ok(["log"]);
  expect(log.nodes.map((n: any) => n.statement)).toEqual(["Start here"]);
});

test("text output is plain and refusals exit non-zero with a reason and a hint", () => {
  const p = gitProject();
  const text = p.ok(["init"], { text: true });
  expect(text).toContain("main");
  const r = p.run(["checkout", "nonexistent"], { text: true });
  expect(r.code).not.toBe(0);
  expect(r.stderr).toMatch(/nonexistent/);
});

test("the worktree folder holds a README that says where the nodes are", () => {
  const p = gaggleProject();
  const readme = p.read(".gaggle/README.md");
  expect(readme).toContain(".git/gaggle/");
  expect(readme).toContain("gaggle log");
  expect(p.git("status", "--porcelain")).toBe("");
});

test("a worktree set up before the README existed gets it on the next command", () => {
  const p = gaggleProject();
  p.remove(".gaggle/README.md");
  p.ok(["status"]);
  expect(p.exists(".gaggle/README.md")).toBe(true);
});
