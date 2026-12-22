import { expect, test } from "bun:test";
import { gaggleProject } from "../helpers";

test("branch lists every branch with its latest statement", () => {
  const p = gaggleProject();
  p.commit("Root");
  const b = p.commit("On main");
  p.ok(["branch", "idea"]);
  const list = p.ok(["branch"]).branches;
  expect(list).toEqual([
    { name: "idea", current: true, tip: b, statement: "On main" },
    { name: "main", current: false, tip: b, statement: "On main" },
  ]);
});

test("backtracking: branch from an earlier node and check out back and forth with documents swapping", () => {
  const p = gaggleProject();
  p.doc("plan.md", "version 1\n");
  const root = p.commit("Plan v1");
  p.doc("plan.md", "version 2 on main\n");
  p.doc("extra.md", "only on main\n");
  p.commit("Plan v2");

  const made = p.ok(["branch", "alt", root]);
  expect(made.switched).toBe(false);
  const co = p.ok(["checkout", "alt"]);
  expect(co.branch).toBe("alt");
  expect(co.documents).toEqual(["extra.md", "plan.md"]);
  expect(p.doc("plan.md")).toBe("version 1\n");
  expect(p.exists(".gaggle/files/extra.md")).toBe(false);

  p.doc("plan.md", "version 2 on alt\n");
  p.commit("Plan v2, the other way");
  p.ok(["checkout", "main"]);
  expect(p.doc("plan.md")).toBe("version 2 on main\n");
  expect(p.doc("extra.md")).toBe("only on main\n");
  p.ok(["checkout", "alt"]);
  expect(p.doc("plan.md")).toBe("version 2 on alt\n");
  expect(p.ok(["context", "--brief"]).nodes.map((n: any) => n.statement)).toEqual(["Plan v1", "Plan v2, the other way"]);
});

test("checkout is refused while working documents have uncommitted changes", () => {
  const p = gaggleProject();
  p.doc("a.md", "1\n");
  p.commit("one");
  p.ok(["branch", "other"]);
  p.doc("a.md", "2\n");
  const r = p.run(["checkout", "main"]);
  expect(r.code).toBe(1);
  expect(r.json.error.reason).toContain("a.md");
  expect(p.doc("a.md")).toBe("2\n");
});

test("moving the head never touches the code branch or project files", () => {
  const p = gaggleProject();
  const a = p.commit("one");
  p.commit("two");
  p.write("src/x.ts", "uncommitted code\n");
  const before = p.git("status", "--porcelain");
  p.ok(["checkout", a]);
  expect(p.git("symbolic-ref", "--short", "HEAD").trim()).toBe("main");
  expect(p.git("status", "--porcelain")).toBe(before);
  expect(p.read("src/x.ts")).toBe("uncommitted code\n");
});

test("deleting and renaming a branch keeps every node reachable by ID", () => {
  const p = gaggleProject();
  p.commit("root");
  p.ok(["branch", "tmp"]);
  const t = p.commit("on tmp");
  p.ok(["checkout", "main"]);
  expect(p.run(["branch", "-d", "main"]).code).toBe(1);
  p.ok(["branch", "-d", "tmp"]);
  expect(p.ok(["branch"]).branches.map((b: any) => b.name)).toEqual(["main"]);
  expect(p.ok(["show", t]).nodes[0].statement).toBe("on tmp");
  p.ok(["checkout", t]);
  expect(p.ok(["status"]).branch).toBe(null);
  p.ok(["checkout", "main"]);
  p.ok(["branch", "-m", "main", "trunk"]);
  expect(p.ok(["status"]).branch).toBe("trunk");
  expect(p.ok(["commit", "-m", "still works"]).branch).toBe("trunk");
});

test("branch names are checked and never overwritten", () => {
  const p = gaggleProject();
  p.commit("x");
  expect(p.run(["branch", "bad name"]).code).toBe(1);
  expect(p.run(["branch", "main"]).code).toBe(1);
  expect(p.ok(["branch", "topic/sub"]).name).toBe("topic/sub");
});

test("status says when the code branch and the gaggle branch belong to two different pairs", () => {
  const p = gaggleProject();
  p.commit("Root");
  const paired = () => p.ok(["status"]).pairedBranch;
  expect(paired()).toBe(null);
  // A code branch with no gaggle branch of its name says nothing.
  p.git("checkout", "-q", "-b", "try-x");
  expect(paired()).toBe(null);
  // The pair is made: still nothing.
  p.ok(["branch", "try-x"]);
  expect(paired()).toBe(null);
  // Back on main in git only: the worktree sits across two pairs.
  p.git("checkout", "-q", "main");
  expect(paired()).toBe("main");
  expect(p.ok(["status"], { text: true })).toContain("gaggle checkout main if the work belongs there");
  p.ok(["checkout", "main"]);
  expect(paired()).toBe(null);
  // The other way round.
  p.git("checkout", "-q", "try-x");
  expect(paired()).toBe("try-x");
  // A gaggle branch with no code branch of its name says nothing.
  p.ok(["branch", "idea-only"]);
  expect(paired()).toBe(null);
});
