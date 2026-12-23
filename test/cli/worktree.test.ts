import { expect, test } from "bun:test";
import { join } from "node:path";
import { gaggleProject, Project, tempDir } from "../helpers";

function twoWorktrees() {
  const p = gaggleProject();
  p.doc("plan.md", "start\n");
  const root = p.commit("Start");
  const dir = join(tempDir(), "second");
  p.git("worktree", "add", "-q", "-b", "code-2", dir);
  return { p, q: new Project(dir), root };
}

test("each worktree has its own head and documents over one shared graph", () => {
  const { p, q, root } = twoWorktrees();
  // The second worktree joins on first use, on main, with main's documents.
  expect(q.ok(["status"]).head.id).toBe(root);
  expect(q.doc("plan.md")).toBe("start\n");
  expect(q.git("status", "--porcelain")).toBe("");

  q.ok(["branch", "other"]);
  q.doc("plan.md", "other plan\n");
  const o = q.commit("Other direction");
  expect(p.doc("plan.md")).toBe("start\n");
  expect(p.ok(["status"]).branch).toBe("main");
  // The node is visible from the first worktree straight away.
  expect(p.ok(["show", o]).nodes[0].statement).toBe("Other direction");
  expect(p.ok(["branch"]).branches.map((b: any) => b.name)).toEqual(["main", "other"]);
});

test("the second agent committing on the same branch keeps its node off the branch, with a message", () => {
  const { p, q, root } = twoWorktrees();
  q.ok(["status"]); // join on main at root
  const first = p.commit("First agent");
  // Status warns that the branch moved on under this worktree.
  expect(q.ok(["status"]).branchTip).toBe(first);
  expect(q.ok(["status"], { text: true })).toContain(`main has moved on to ${first}`);
  const out = q.ok(["commit", "-m", "Second agent"]);
  expect(out.onBranch).toBe(false);
  expect(out.branch).toBe(null);
  expect(out.node.parents).toEqual([root]);
  expect(out.warnings[0]).toContain("sits off the branch");
  expect(p.ok(["branch"]).branches[0].tip).toBe(first);
  // The second agent can carry on: a new branch, then a merge.
  q.ok(["branch", "second"]);
  expect(q.ok(["merge", "main"]).theirsStatements.map((n: any) => n.id)).toEqual([first]);
  const r = q.run(["commit", "-m", "Both"], { text: true });
  expect(r.code).toBe(1);
  expect(q.ok(["commit", "-m", "Both", "--keep-rest"]).branch).toBe("second");
});

test("init in a second worktree sets it up instead of making a second graph", () => {
  const { q } = twoWorktrees();
  const out = q.ok(["init"]);
  expect(out.already).toBe(true);
  expect(out.worktreeCreated).toBe(true);
  expect(q.doc("plan.md")).toBe("start\n");
});

test("a document committed by a chore counts as no statement, swaps on checkout and reaches a second worktree", () => {
  const p = gaggleProject();
  p.doc("conventions.md", "one fact per statement\n");
  p.commit("Add gaggle's default conventions", "--chore");
  // Setup leaves a graph like this one, and a retrofit may still start from it.
  expect(p.ok(["log", "--all", "--no-chores"]).nodes).toEqual([]);
  expect(p.ok(["log", "--all"]).nodes).toHaveLength(1);

  p.ok(["branch", "trial"]);
  p.doc("conventions.md", "several facts\n");
  p.commit("A statement may hold several facts", "--label", "conventions");
  p.ok(["checkout", "main"]);
  expect(p.doc("conventions.md")).toBe("one fact per statement\n");

  const dir = join(tempDir(), "second");
  p.git("worktree", "add", "-q", "-b", "code-2", dir);
  const q = new Project(dir);
  q.ok(["status"]);
  expect(q.doc("conventions.md")).toBe("one fact per statement\n");
  q.ok(["checkout", "trial"]);
  expect(q.doc("conventions.md")).toBe("several facts\n");
  expect(p.doc("conventions.md")).toBe("one fact per statement\n");
});
