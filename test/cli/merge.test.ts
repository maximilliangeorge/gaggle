import { expect, test } from "bun:test";
import { statSync } from "node:fs";
import { join } from "node:path";
import { gaggleProject } from "../helpers";

// main and side split after `base`; each adds statements and edits plan.md.
function diverged() {
  const p = gaggleProject();
  p.doc("plan.md", "base plan\n");
  const base = p.commit("Shared start");
  p.ok(["branch", "side"]);
  p.doc("plan.md", "side plan\n");
  p.doc("side-only.md", "side notes\n");
  const s1 = p.commit("Side: go wide");
  const s2 = p.commit("Side: tidy", "--chore");
  const s3 = p.commit("Side: go wider", "--supersedes", s1);
  p.ok(["checkout", "main"]);
  p.doc("plan.md", "main plan\n");
  const m1 = p.commit("Main: go deep");
  const m2 = p.commit("Main: and fast");
  return { p, base, s1, s2, s3, m1, m2 };
}

test("merge keeps our documents, puts theirs and the pre-split versions beside them read-only, and lists both sides", () => {
  const { p, base, s3, m1, m2 } = diverged();
  const out = p.ok(["merge", "side"]);
  expect(out.base).toBe(base);
  expect(out.oursStatements.map((n: any) => n.id)).toEqual([m1, m2]);
  // Chores and statements side already superseded are not listed.
  expect(out.theirsStatements.map((n: any) => n.id)).toEqual([s3]);
  expect(p.doc("plan.md")).toBe("main plan\n");
  expect(p.exists(".gaggle/files/side-only.md")).toBe(false);
  expect(p.read(`${out.theirsDir}/plan.md`)).toBe("side plan\n");
  expect(p.read(`${out.theirsDir}/side-only.md`)).toBe("side notes\n");
  expect(p.read(`${out.baseDir}/plan.md`)).toBe("base plan\n");
  expect(statSync(join(p.dir, out.theirsDir, "plan.md")).mode & 0o222).toBe(0);
  expect(out.documents).toEqual([
    { path: "plan.md", state: "changed on both" },
    { path: "side-only.md", state: "only on theirs" },
  ]);
  expect(p.ok(["status"]).merge.toSettle).toEqual([m1, m2, s3]);
});

test("the merge commit is refused until every listed statement is kept or superseded", () => {
  const { p, s3, m1, m2 } = diverged();
  p.ok(["merge", "side"]);
  p.doc("plan.md", "combined plan\n");
  const r = p.run(["commit", "-m", "Combine", "--keep", m1]);
  expect(r.code).toBe(1);
  expect(r.json.error.reason).toContain(m2);
  expect(r.json.error.reason).toContain(s3);
  expect(r.json.error.reason).not.toContain(m1);

  const out = p.ok(["commit", "-m", "Go deep and wide", "--keep", m1, "--keep", s3, "--supersedes", m2]);
  expect(out.merged).toBe("side");
  expect(out.node.parents).toHaveLength(2);
  expect(out.node.supersedes).toEqual([m2]);
  expect(p.exists(".gaggle/merge")).toBe(false);
  const show = p.ok(["show", out.node.id], { text: true });
  expect(show).not.toContain("keep");
  // Settled statements do not come back in a later merge.
  p.ok(["checkout", "side"]);
  const later = p.commit("Side: one more");
  p.ok(["checkout", "main"]);
  const again = p.ok(["merge", "side"]);
  expect(again.theirsStatements.map((n: any) => n.id)).toEqual([later]);
  // The merge node is the new shared point.
  expect(again.oursStatements).toEqual([]);
  // The merged context holds both sides, minus what was superseded.
  p.ok(["merge", "--abort"]);
  expect(p.ok(["context", "--brief"]).nodes.map((n: any) => n.statement)).toEqual([
    "Shared start",
    "Main: go deep",
    "Side: go wider",
    "Go deep and wide",
  ]);
});

test("--keep-rest keeps every statement not superseded", () => {
  const { p, m1 } = diverged();
  p.ok(["merge", "side"]);
  const out = p.ok(["commit", "-m", "Merge side", "--supersedes", m1, "--keep-rest"]);
  expect(out.node.supersedes).toEqual([m1]);
  expect(p.ok(["branch"]).branches.find((b: any) => b.name === "main").tip).toBe(out.node.id);
});

test("merge is refused with uncommitted changes, and --abort restores everything", () => {
  const { p } = diverged();
  p.doc("plan.md", "unsaved\n");
  expect(p.run(["merge", "side"]).code).toBe(1);
  p.doc("plan.md", "main plan\n");
  p.ok(["merge", "side"]);
  p.doc("plan.md", "half-way combined\n");
  p.doc("new.md", "copied in\n");
  expect(p.run(["checkout", "side"]).code).toBe(1);
  p.ok(["merge", "--abort"]);
  expect(p.doc("plan.md")).toBe("main plan\n");
  expect(p.exists(".gaggle/files/new.md")).toBe(false);
  expect(p.exists(".gaggle/merge")).toBe(false);
  expect(p.ok(["status"]).merge).toBe(null);
  expect(p.ok(["status"]).documents).toEqual([]);
});

test("merging a branch that is already on the path does nothing", () => {
  const p = gaggleProject();
  p.commit("a");
  p.ok(["branch", "old"]);
  p.ok(["checkout", "main"]);
  p.commit("b");
  expect(p.ok(["merge", "old"]).type).toBe("merge-noop");
});

test("a branch that only moved on the other side is merged by moving on to it, unless --no-ff asks for the manual pass", () => {
  const side = () => {
    const p = gaggleProject();
    p.doc("plan.md", "base plan\n");
    const base = p.commit("Shared start");
    p.ok(["branch", "side"]);
    p.doc("plan.md", "side plan\n");
    const s1 = p.commit("Side: go wide");
    const s2 = p.commit("Side: tidy", "--chore");
    p.ok(["checkout", "main"]);
    return { p, base, s1, s2 };
  };
  const { p, s1, s2 } = side();
  const out = p.ok(["merge", "side"]);
  expect(out.type).toBe("merge-ff");
  expect(out.head.id).toBe(s2);
  expect(out.statements.map((n: any) => n.id)).toEqual([s1]);
  expect(out.documents).toEqual(["plan.md"]);
  expect(p.doc("plan.md")).toBe("side plan\n");
  const st = p.ok(["status"]);
  expect(st.branch).toBe("main");
  expect(st.head.id).toBe(s2);
  expect(st.merge).toBe(null);
  expect(p.ok(["branch"]).branches.map((b: any) => b.tip)).toEqual([s2, s2]);
  // Merging again changes nothing.
  expect(p.ok(["merge", "side"]).type).toBe("merge-noop");

  const q = side();
  const manual = q.p.ok(["merge", "side", "--no-ff"]);
  expect(manual.type).toBe("merge");
  expect(manual.oursStatements).toEqual([]);
  expect(manual.theirsStatements.map((n: any) => n.id)).toEqual([q.s1]);
  expect(q.p.doc("plan.md")).toBe("base plan\n");
});
