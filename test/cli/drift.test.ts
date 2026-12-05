import { expect, test } from "bun:test";
import { gaggleProject } from "../helpers";

function projectWithRef() {
  const p = gaggleProject();
  p.write("src/a.ts", "one\ntwo\nthree\n");
  const pinned = p.codeCommit("add a.ts");
  const node = p.commit("a.ts does three things", "--ref", "src/a.ts");
  return { p, pinned, node };
}

test("a code change alone changes nothing in the graph, but drift shows it", () => {
  const { p, pinned, node } = projectWithRef();
  expect(p.ok(["drift"]).drifted).toEqual([]);
  const graphBefore = p.ok(["log", "--all"]);
  p.write("src/a.ts", "one\n2\nthree\nfour\n");
  // Uncommitted code edits are not drift.
  expect(p.ok(["drift"]).drifted).toEqual([]);
  const now = p.codeCommit("change a.ts");
  expect(p.ok(["log", "--all"])).toEqual(graphBefore);
  const d = p.ok(["drift"]).drifted;
  expect(d).toEqual([
    { node, statement: "a.ts does three things", target: "src/a.ts", from: pinned, to: now, added: 2, removed: 1 },
  ]);
  const text = p.ok(["drift"], { text: true });
  expect(text.trim()).toBe(`${node}  "a.ts does three things"  src/a.ts  ${pinned.slice(0, 7)} → ${now.slice(0, 7)}  (+2 −1)`);
});

test("commands that print references mark drifted ones", () => {
  const { p, node } = projectWithRef();
  p.write("src/a.ts", "changed\n");
  const now = p.codeCommit();
  expect(p.ok(["show", node]).nodes[0].refs[0].drift.to).toBe(now);
  expect(p.ok(["context"]).nodes[0].refs[0].drift.to).toBe(now);
  expect(p.ok(["refs", "src/a.ts"]).nodes[0].refs[0].drift.to).toBe(now);
  expect(p.ok(["show", node], { text: true })).toContain(`[drifted → ${now.slice(0, 7)}]`);
  expect(p.ok(["status"]).drifted).toBe(1);
});

test("a later node referencing the file at its new version settles the drift", () => {
  const { p, node } = projectWithRef();
  p.write("src/a.ts", "changed\n");
  p.codeCommit();
  expect(p.ok(["drift"]).drifted).toHaveLength(1);
  p.commit("a.ts still does what we said", "--chore", "--ref", "src/a.ts");
  expect(p.ok(["drift"]).drifted).toEqual([]);
  // Every command that prints the old reference agrees it is settled.
  expect(p.ok(["context"]).nodes[0].refs[0].drift).toBeUndefined();
  expect(p.ok(["show", node]).nodes[0].refs[0].drift).toBeUndefined();
  expect(p.ok(["refs", "src/a.ts"]).nodes.map((n: any) => n.refs[0].drift)).toEqual([undefined, undefined]);
  // A superseding node settles it too, and drops the old one.
  p.write("src/a.ts", "changed again\n");
  p.codeCommit();
  const later = p.ok(["drift"]).drifted;
  expect(later).toHaveLength(1);
  expect(later[0].node).not.toBe(node);
});

test("status gives branch, head, documents, code, drift and push state in one call", () => {
  const p = gaggleProject();
  const id = p.commit("Here we are");
  p.doc("notes.md", "draft\n");
  const s = p.ok(["status"]);
  expect(s.branch).toBe("main");
  expect(s.head.id).toBe(id);
  expect(s.head.statement).toBe("Here we are");
  expect(s.documents).toEqual([{ path: "notes.md", change: "added" }]);
  expect(s.code).toEqual({ branch: "main", commit: p.git("rev-parse", "HEAD").trim() });
  expect(s.drifted).toBe(0);
  expect(s.everPushed).toBe(false);
  expect(s.unpushed).toBe(1);
  const text = p.ok(["status"], { text: true });
  expect(text).toContain("On branch main at");
  expect(text).toContain("added    notes.md");
});
