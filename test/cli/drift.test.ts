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
    {
      node,
      statement: "a.ts does three things",
      target: "src/a.ts",
      from: pinned,
      to: now,
      added: 2,
      removed: 1,
      diff: `git diff ${pinned.slice(0, 7)} ${now.slice(0, 7)} -- src/a.ts`,
    },
  ]);
  const text = p.ok(["drift"], { text: true });
  expect(text.trim().split("\n")).toEqual([
    "src/a.ts",
    `  ${node}  "a.ts does three things"  ${pinned.slice(0, 7)} → ${now.slice(0, 7)}  (+2 −1)`,
    `  git diff ${pinned.slice(0, 7)} ${now.slice(0, 7)} -- src/a.ts`,
  ]);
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

test("a later statement that rests on the same file settles nothing; only a chore does", () => {
  const { p, node } = projectWithRef();
  p.write("src/a.ts", "changed\n");
  p.codeCommit();
  // A new statement about the file pins its own reference. Nobody read the
  // earlier statement against the change, so it stays drifted.
  const own = p.commit("a.ts also logs", "--ref", "src/a.ts");
  expect(p.ok(["drift"]).drifted.map((d: any) => d.node)).toEqual([node]);
  expect(p.ok(["show", node]).nodes[0].refs[0].drift).toBeDefined();
  expect(p.ok(["status"]).drifted).toBe(1);
  // The confirmation of a drift review settles it.
  p.commit(`src/a.ts still matches ${node} and ${own}`, "--chore", "--ref", "src/a.ts");
  expect(p.ok(["drift"]).drifted).toEqual([]);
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
  expect(s.statements).toBe(1);
  expect(s.everPushed).toBe(false);
  expect(s.unpushed).toBe(1);
  const text = p.ok(["status"], { text: true });
  expect(text).toContain("On branch main at");
  expect(text).toContain("added    notes.md");
});

test("drift is listed by file, with the nodes that rest on it and one command per change", () => {
  const p = gaggleProject();
  p.write("src/a.ts", "one\ntwo\nthree\n");
  p.write("src/b.ts", "b\n");
  const pinned = p.codeCommit("add a.ts and b.ts");
  const node = p.commit("a.ts does three things", "--ref", "src/a.ts");
  const other = p.commit("a.ts and b.ts belong together", "--ref", "src/a.ts", "--ref", "src/b.ts");
  p.write("src/a.ts", "changed\n");
  p.write("src/b.ts", "changed\n");
  const now = p.codeCommit();
  const out = p.ok(["drift"]);
  expect(out.drifted).toHaveLength(3);
  expect(out.files).toBe(2);
  const s = p.ok(["status"]);
  expect([s.drifted, s.driftedFiles]).toEqual([3, 2]);
  expect(p.ok(["status"], { text: true })).toContain("Drift: 3 drifted references in 2 files (gaggle drift)");
  const h = (c: string) => c.slice(0, 7);
  expect(p.ok(["drift"], { text: true }).trim().split("\n")).toEqual([
    "src/a.ts",
    `  ${node}  "a.ts does three things"  ${h(pinned)} → ${h(now)}  (+1 −3)`,
    `  ${other}  "a.ts and b.ts belong together"  ${h(pinned)} → ${h(now)}  (+1 −3)`,
    `  git diff ${h(pinned)} ${h(now)} -- src/a.ts`,
    "",
    "src/b.ts",
    `  ${other}  "a.ts and b.ts belong together"  ${h(pinned)} → ${h(now)}  (+1 −1)`,
    `  git diff ${h(pinned)} ${h(now)} -- src/b.ts`,
  ]);
});

test("a file read before it was committed drifts only when it is committed with other content", () => {
  const p = gaggleProject();
  p.write("src/a.ts", "one\n");
  p.codeCommit();
  // Read with an uncommitted edit, and a file git does not track yet.
  p.write("src/a.ts", "one\ntwo\n");
  p.write("proto/new.html", "draft\n");
  const node = p.commit("a.ts does two things", "--ref", "src/a.ts", "--ref", "proto/new.html");
  expect(p.ok(["drift"]).drifted).toEqual([]);
  // Another file is committed; these two still wait: uncommitted edits are not drift.
  p.write("unrelated.txt", "x\n");
  p.git("add", "unrelated.txt");
  p.git("commit", "-q", "-m", "unrelated");
  expect(p.ok(["drift"]).drifted).toEqual([]);
  // Both are committed exactly as they were read: still no drift.
  p.codeCommit("the work the node describes");
  expect(p.ok(["drift"]).drifted).toEqual([]);
  expect(p.ok(["status"]).drifted).toBe(0);
  // A later change is drift, counted from what was read.
  p.write("src/a.ts", "one\ntwo\nthree\n");
  p.remove("proto/new.html");
  const now = p.codeCommit();
  const d = p.ok(["drift"]).drifted;
  expect(d.map((e: any) => [e.target, e.added, e.removed, e.to])).toEqual([
    ["src/a.ts", 1, 0, now],
    ["proto/new.html", 0, 1, now],
  ]);
  expect(d[0].content).toMatch(/^[0-9a-f]{64}$/);
  // The command shows the change from what was read.
  expect(p.git(...d[0].diff.split(" ").slice(1))).toContain("+three");
  const text = p.ok(["drift"], { text: true });
  expect(text).toContain(`${node}  "a.ts does two things"  as read → ${now.slice(0, 7)}  (+1 −0)`);
  // Settled like any drift, by a node that references the file as it is now.
  p.commit("a.ts does three things", "--supersedes", node, "--ref", "src/a.ts");
  expect(p.ok(["drift"]).drifted).toEqual([]);
});

test("what was read travels with the graph, and a node made by an older gaggle still drifts the old way", () => {
  const p = gaggleProject();
  p.write("src/a.ts", "one\n");
  const node = p.commit("a.ts exists", "--ref", "src/a.ts");
  const full = p.ok(["show", node]).nodes[0];
  const stored = p.git("rev-parse", "--git-common-dir").trim();
  const file = p.read(`${stored}/gaggle/nodes/${full.fullId}`);
  expect(file).toContain(`\ncontent ${full.refs[0].content} src/a.ts\n`);
  // The ref line keeps its old form, which an older gaggle reads.
  expect(file).toMatch(/\nref src\/a\.ts [0-9a-f]{40} dirty\n/);
  expect(p.read(`${stored}/gaggle/objects/${full.refs[0].content}`)).toBe("one\n");
});

test("status says how many code commits were made since the head node", () => {
  const p = gaggleProject();
  const at = p.git("rev-parse", "HEAD").trim();
  p.commit("Here we are");
  expect(p.ok(["status"]).codeSince).toBe(null);
  expect(p.ok(["status"], { text: true })).not.toContain("since the head node");
  p.write("a.txt", "a\n");
  p.codeCommit();
  p.write("b.txt", "b\n");
  p.codeCommit();
  expect(p.ok(["status"]).codeSince).toEqual({ commit: at, commits: 2 });
  expect(p.ok(["status"], { text: true })).toContain(`; 2 commits since the head node was made (git log ${at.slice(0, 7)}..HEAD)`);
  p.commit("Recorded what those commits did", "--label", "backfill");
  expect(p.ok(["status"]).codeSince).toBe(null);
});

test("status counts the statements, the open ones, and names a report only where one exists", () => {
  const p = gaggleProject();
  const one = p.commit("One");
  p.commit("One, revised", "--supersedes", one);
  p.commit("tidy", "--chore");
  const q = p.commit("A question nobody settled", "--label", "open");
  let s = p.ok(["status"]);
  expect([s.statements, s.open, s.reports]).toEqual([2, 1, []]);
  let text = p.ok(["status"], { text: true });
  expect(text).toContain("Context: 2 statements\n");
  expect(text).not.toContain("Report:");
  expect(text).toContain("Open: 1 statement not agreed yet (gaggle context --label open --brief)");
  // Settling the question takes it out of the count.
  const at = p.commit("The question is settled", "--supersedes", q);
  expect(p.ok(["status"]).open).toBe(0);
  expect(p.ok(["status"], { text: true })).not.toContain("Open:");

  p.doc("CONTEXT.md", `<!-- report at ${at} -->\nWhat we agree on. [${at}]\n`);
  p.commit("Write the report", "--chore");
  expect(p.ok(["status"]).reports).toEqual([{ path: "CONTEXT.md", at, since: 0 }]);
  expect(p.ok(["status"], { text: true })).toContain(`Report: CONTEXT.md is up to date (written at ${at})\n`);
  p.commit("Three");
  expect(p.ok(["status"], { text: true })).toContain(`Report: CONTEXT.md is 1 statement behind (written at ${at})`);
});

test("a deleted file shows as deleted, and a node that references it once more settles its drift", () => {
  const { p, node } = projectWithRef();
  const other = p.commit("a.ts starts with one", "--ref", "src/a.ts");
  p.remove("src/a.ts");
  // The deletion is not committed yet: no drift, and no reference to the missing file.
  expect(p.ok(["drift"]).drifted).toEqual([]);
  const early = p.run(["commit", "-m", "a.ts is gone", "--ref", "src/a.ts"]);
  expect(early.code).toBe(1);
  expect(early.json.error.reason).toContain("not committed");
  p.codeCommit("delete a.ts");
  const d = p.ok(["drift"]).drifted;
  expect(d.map((x: any) => [x.node, x.deleted])).toEqual([
    [node, true],
    [other, true],
  ]);
  expect(p.ok(["drift"], { text: true }).split("\n")[0]).toBe("src/a.ts (deleted)");
  // A file no node on the path references is still refused.
  const never = p.run(["commit", "-m", "x", "--ref", "src/never.ts"]);
  expect(never.code).toBe(1);
  expect(never.json.error.reason).toBe("no such file: src/never.ts");
  // One node settles every reference to the deleted file.
  p.commit("a.ts was deleted; what it did still holds", "--chore", "--ref", "src/a.ts");
  expect(p.ok(["drift"]).drifted).toEqual([]);
  expect(p.ok(["status"]).drifted).toBe(0);
  // The file coming back is drift again, for the node that said it was gone.
  p.write("src/a.ts", "back\n");
  p.codeCommit("bring a.ts back");
  const again = p.ok(["drift"]).drifted;
  expect(again.length).toBe(1);
  expect(again[0].deleted).toBeUndefined();
});
