import { expect, test } from "bun:test";
import { join } from "node:path";
import { gaggleProject, Project, tempDir } from "../helpers";

const DOC = ".gaggle/files/plan.md";

function projectWithDocRef() {
  const p = gaggleProject();
  p.doc("plan.md", "one\ntwo\nthree\n");
  const node = p.commit("The plan has three steps", "--ref", DOC);
  return { p, node };
}

test("a reference to a working document pins the version saved with the node", () => {
  const { p, node } = projectWithDocRef();
  const ref = p.ok(["show", node]).nodes[0].refs[0];
  expect(ref.target).toBe(DOC);
  expect(ref.content).toMatch(/^[0-9a-f]{64}$/);
  expect(ref.dirty).toBeUndefined();
  expect(p.ok(["drift"]).drifted).toEqual([]);
  // An unsaved edit is not drift, and neither is a code commit.
  p.doc("plan.md", "one\n2\nthree\nfour\n");
  p.write("src/a.ts", "code\n");
  p.codeCommit();
  expect(p.ok(["drift"]).drifted).toEqual([]);
  // Any node saves the document, and the reference has then drifted.
  p.commit("Something else");
  const d = p.ok(["drift"]).drifted;
  expect(d).toHaveLength(1);
  expect(d[0]).toMatchObject({ node, target: DOC, added: 2, removed: 1, content: ref.content });
  expect(d[0].to).toMatch(/^[0-9a-f]{64}$/);
  expect(d[0].to).not.toBe(ref.content);
  expect(p.ok(["status"]).drifted).toBe(1);
  expect(p.ok(["show", node]).nodes[0].refs[0].drift).toBeDefined();
  const text = p.ok(["drift"], { text: true });
  expect(text).toContain(`as read → ${d[0].to.slice(0, 7)}  (+2 −1)`);
  expect(text).toContain(`gaggle diff --doc plan.md ${node}`);
});

test("a chore that references the document again settles the drift", () => {
  const { p, node } = projectWithDocRef();
  p.doc("plan.md", "one\ntwo\nthree\nfour\n");
  p.commit("A fourth step");
  expect(p.ok(["drift"]).drifted.map((d: any) => d.node)).toEqual([node]);
  // A code commit between the two references does not count as another version.
  p.commit(`plan.md still matches ${node}`, "--chore", "--ref", DOC);
  expect(p.ok(["drift"]).drifted).toEqual([]);
  // Referencing an unchanged document again settles nothing and drifts nothing.
  p.write("src/a.ts", "code\n");
  p.codeCommit();
  expect(p.ok(["drift"]).drifted).toEqual([]);
});

test("each gaggle branch compares with its own version of the document", () => {
  const { p, node } = projectWithDocRef();
  p.ok(["branch", "other"]);
  p.doc("plan.md", "another plan\n");
  p.commit("Another plan");
  expect(p.ok(["drift"]).drifted.map((d: any) => d.node)).toEqual([node]);
  expect(p.ok(["drift", "main"]).drifted).toEqual([]);
  p.ok(["checkout", "main"]);
  expect(p.ok(["drift"]).drifted).toEqual([]);
  expect(p.ok(["drift", "other"]).drifted.map((d: any) => d.node)).toEqual([node]);
});

test("a second worktree sees the same drift, and a code branch switch changes nothing", () => {
  const { p, node } = projectWithDocRef();
  p.doc("plan.md", "one\n");
  p.commit("Shorter");
  const dir = join(tempDir(), "second");
  p.git("worktree", "add", "-q", "-b", "code-2", dir);
  const q = new Project(dir);
  expect(q.ok(["drift"]).drifted.map((d: any) => d.node)).toEqual([node]);
  p.git("checkout", "-q", "-b", "code-3");
  expect(p.ok(["drift"]).drifted.map((d: any) => d.node)).toEqual([node]);
});

test("a deleted working document is drift, settled by referencing it once more", () => {
  const { p, node } = projectWithDocRef();
  p.remove(DOC);
  p.commit("The plan is dropped");
  const d = p.ok(["drift"]).drifted;
  expect(d).toHaveLength(1);
  expect(d[0]).toMatchObject({ node, deleted: true, removed: 3 });
  p.commit(`plan.md is gone; ${node} is history`, "--chore", "--ref", DOC);
  expect(p.ok(["drift"]).drifted).toEqual([]);
});

test("diff --doc shows how a working document changed since a node", () => {
  const { p, node } = projectWithDocRef();
  p.doc("plan.md", "one\n2\nthree\nfour\n");
  p.commit("Changed");
  const out = p.ok(["diff", "--doc", "plan.md", node], { text: true });
  expect(out).toContain("-two");
  expect(out).toContain("+2");
  expect(out).toContain("+four");
  expect(out).toContain(" one");
});

test("a folder of working documents cannot be referenced", () => {
  const p = gaggleProject();
  p.doc("adr/0001.md", "a\n");
  const r = p.run(["commit", "-m", "Records", "--ref", ".gaggle/files/adr"]);
  expect(r.code).toBe(1);
  expect(r.json.error.reason).toContain("is a folder of working documents");
});
