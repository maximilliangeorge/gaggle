// A corpus is renamed by a digest of a new name that supersedes the digest of
// the old one, and the growth number in `status` is counted from a tidy marker.
import { expect, test } from "bun:test";
import { gaggleProject, sh, type Project } from "../helpers";

const statements = (out: any) => out.nodes.map((n: any) => n.statement);
const names = (p: Project) => p.ok(["corpus"]).corpora.map((c: any) => c.name);

// Two nodes taken by a digest of bake, one that named bake at its commit, and a naked one.
function withBake(): { p: Project; ids: Record<string, string> } {
  const p = gaggleProject();
  const ids: Record<string, string> = {};
  ids.b1 = p.commit("A bake is prose for people");
  ids.b2 = p.commit("A bake names the node it was written at");
  ids.named = p.commit("A bake is never edited by hand", "--corpus", "bake");
  ids.other = p.commit("Nodes never change");
  ids.d = p.commit("A bake is a copy for readers", "--digest-of", "bake", "--take", ids.b1, "--take", ids.b2);
  return { p, ids };
}

const rename = (p: Project, old: string, name = "report", ...more: string[]) =>
  p.ok(["commit", "-m", `A ${name} is a copy for readers`, "--digest-of", name, "--supersedes", old, ...more]);

test("a digest of a new name that supersedes a digest renames the corpus", () => {
  const { p, ids } = withBake();
  const r = rename(p, ids.d!);
  expect(r.warnings).toEqual(["bake is now report, 3 nodes"]);
  expect(statements(p.ok(["context"]))).toEqual(["Nodes never change", "A report is a copy for readers"]);
  expect(names(p)).toEqual(["report"]);
  const list = p.ok(["corpus", "report"]);
  expect(statements(list)).toEqual(["A bake is prose for people", "A bake names the node it was written at", "A bake is never edited by hand"]);
  expect(list.digests[0].digest).toEqual({ nodes: 3, stale: false, joined: [], superseded: [] });
  // JSON gives the new name wherever a node's corpus is named.
  expect(p.ok(["show", ids.named!]).nodes[0].corpora).toEqual(["report"]);
  expect(p.ok(["show", ids.d!]).nodes[0].digestOf).toBe("report");
  const logged = p.ok(["log"]).nodes;
  expect(logged.find((n: any) => n.id === ids.named).corpora).toEqual(["report"]);
  expect(logged.find((n: any) => n.id === ids.d).digestOf).toBe("report");
  expect(p.ok(["grep", "never edited"]).nodes[0].corpora).toEqual(["report"]);
  expect(statements(p.ok(["log"]))).toHaveLength(6);
});

test("the old name still reaches the renamed corpus", () => {
  const { p, ids } = withBake();
  const d2 = rename(p, ids.d!).node.id;
  const late = p.commit("A bake can be made for one corpus", "--corpus", "bake");
  const ctx = p.ok(["context"]);
  expect(ctx.nodes.find((n: any) => n.id === d2).digest).toEqual({ nodes: 4, stale: true, joined: [late], superseded: [] });
  expect(names(p)).toEqual(["report"]);
  const old = p.ok(["corpus", "bake"]);
  expect(old.name).toBe("report");
  expect(old.renamedFrom).toBe("bake");
  expect(old.nodes).toHaveLength(4);
  expect(p.ok(["corpus", "bake"], { text: true })).toStartWith("bake is now report\n");
  expect(p.ok(["corpus", "report"]).renamedFrom).toBeUndefined();
  expect(statements(p.ok(["context", "--unfold", "bake"]))).toContain("A bake is prose for people");
});

test("a rename holds after a later rewrite, and a chain of renames leads to the last name", () => {
  const { p, ids } = withBake();
  const d2 = rename(p, ids.d!).node.id;
  const d3 = p.ok(["commit", "-m", "A report, said better", "--digest-of", "report", "--supersedes", d2]);
  expect(d3.warnings).toEqual([]);
  expect(names(p)).toEqual(["report"]);
  expect(rename(p, d3.node.id, "summary").warnings).toEqual(["report is now summary, 3 nodes"]);
  expect(names(p)).toEqual(["summary"]);
  expect(p.ok(["corpus", "bake"]).name).toBe("summary");
  expect(p.ok(["corpus", "report"]).name).toBe("summary");
  expect(statements(p.ok(["context"]))).toEqual(["Nodes never change", "A summary is a copy for readers"]);
});

test("a corpus can be renamed back", () => {
  const { p, ids } = withBake();
  const d2 = rename(p, ids.d!).node.id;
  expect(rename(p, d2, "bake").warnings).toEqual(["report is now bake, 3 nodes"]);
  expect(names(p)).toEqual(["bake"]);
  expect(p.ok(["corpus", "report"]).name).toBe("bake");
});

test("one digest that supersedes the digests of two corpora joins them", () => {
  const { p, ids } = withBake();
  const m = p.commit("A merge is manual");
  const dm = p.commit("Merging is by hand", "--digest-of", "merge", "--take", m);
  const r = p.ok(["commit", "-m", "Both", "--digest-of", "merge", "--supersedes", dm, "--supersedes", ids.d!]);
  expect(r.warnings).toEqual(["bake is now merge, 3 nodes"]);
  expect(names(p)).toEqual(["merge"]);
  expect(p.ok(["corpus", "merge"]).nodes).toHaveLength(4);
  expect(statements(p.ok(["context"]))).toEqual(["Nodes never change", "Both"]);
});

test("a renamed corpus keeps its place, and a corpus under it stays under it", () => {
  const p = gaggleProject();
  const s = p.commit("Push writes one git branch");
  const ds = p.commit("Syncing goes through git", "--digest-of", "sync", "--take", s);
  const di = p.commit("Infra is files and git", "--digest-of", "infra", "--take", ds);
  p.commit("The whole project", "--digest-of", "all", "--take", di);
  // The middle one is renamed: it still lives in all, and sync still lives in it.
  const r = rename(p, di, "ground");
  expect(r.warnings).toEqual(["infra is now ground, 1 node"]);
  expect(p.ok(["corpus"]).corpora.map((c: any) => [c.name, c.under])).toEqual([
    ["all", ["the top"]],
    ["ground", ["all"]],
    ["sync", ["ground"]],
  ]);
  // Placed on purpose, it moves, and says so.
  const moved = rename(p, r.node.id, "base", "--corpus", "elsewhere");
  expect(moved.warnings).toEqual(["ground is now base, 1 node", `${r.node.id} lived in all; this digest is in elsewhere`]);
});

test("a rename onto a corpus that has a digest is refused until that digest is superseded too", () => {
  const { p, ids } = withBake();
  const r1 = p.commit("A report is prose");
  const dr = p.commit("Reports", "--digest-of", "report", "--take", r1);
  const refused = p.run(["commit", "-m", "Reports and bakes", "--digest-of", "report", "--supersedes", ids.d!]);
  expect(refused.code).toBe(1);
  expect(refused.json.error.reason).toContain("report would have two digests in the top");
  expect(refused.json.error.hint).toBe(`add --supersedes ${dr}`);
  p.ok(["commit", "-m", "Reports and bakes", "--digest-of", "report", "--supersedes", ids.d!, "--supersedes", dr]);
  expect(names(p)).toEqual(["report"]);
});

test("a new digest under the old name is refused with a hint that keeps the new name", () => {
  const { p, ids } = withBake();
  const d2 = rename(p, ids.d!).node.id;
  const refused = p.run(["commit", "-m", "Bakes again", "--digest-of", "bake"]);
  expect(refused.code).toBe(1);
  expect(refused.json.error.hint).toBe(`bake is now report: use --digest-of report --supersedes ${d2}`);
});

test("a merge of a rename with a new digest of the old name is refused until one is superseded", () => {
  const { p, ids } = withBake();
  p.ok(["branch", "side"]);
  p.ok(["checkout", "main"]);
  const ours = rename(p, ids.d!).node.id;
  p.ok(["checkout", "side"]);
  const theirs = p.commit("Bakes, as side sees them", "--digest-of", "bake", "--supersedes", ids.d!);
  p.ok(["checkout", "main"]);
  p.ok(["merge", "side"]);
  const refused = p.run(["commit", "-m", "Merge side", "--keep-rest"]);
  expect(refused.json.error.reason).toContain("report would have two digests in the top");
  p.ok(["commit", "-m", "Merge side", "--keep-rest", "--supersedes", theirs]);
  expect(names(p)).toEqual(["report"]);
  expect(statements(p.ok(["context"]))).toContain("A report is a copy for readers");
  expect(ours).toBeTruthy();
});

test("two branches that rename one corpus differently end in one corpus", () => {
  const { p, ids } = withBake();
  p.ok(["branch", "side"]);
  p.ok(["checkout", "main"]);
  const ours = rename(p, ids.d!).node.id;
  p.ok(["checkout", "side"]);
  const theirs = rename(p, ids.d!, "summary").node.id;
  p.ok(["checkout", "main"]);
  p.ok(["merge", "side"]);
  expect(p.run(["commit", "-m", "Merge side", "--keep-rest"]).json.error.reason).toContain("would have two digests in the top");
  p.ok(["commit", "-m", "Both", "--keep-rest", "--digest-of", "report", "--supersedes", ours, "--supersedes", theirs]);
  expect(names(p)).toEqual(["report"]);
  expect(p.ok(["corpus", "summary"]).nodes).toHaveLength(3);
  expect(statements(p.ok(["context"]))).toEqual(["Nodes never change", "Both"]);
});

test("a second worktree sees the rename, and another branch does not", () => {
  const { p, ids } = withBake();
  p.ok(["branch", "side"]);
  p.ok(["checkout", "main"]);
  rename(p, ids.d!);
  const other = `${p.dir}-wt`;
  sh(p.dir, ["git", "worktree", "add", "-q", other, "-b", "wt"]);
  p.ok(["init"], { cwd: other });
  p.ok(["checkout", "main"], { cwd: other });
  expect(p.ok(["corpus"], { cwd: other }).corpora.map((c: any) => c.name)).toEqual(["report"]);
  p.ok(["checkout", "side"]);
  expect(names(p)).toEqual(["bake"]);
});

const growth = (p: Project) => p.ok(["status"]).corpora;
const line = (p: Project) => p.ok(["status"], { text: true }).split("\n").find((l: string) => l.startsWith("Corpora:"));

test("status says how many naked nodes were added since the last tidy pass", () => {
  const p = gaggleProject();
  expect(growth(p)).toBeNull();
  const a = p.commit("One");
  p.commit("Two");
  expect(growth(p)).toEqual({ digests: 0, stale: [], naked: 2, sinceTidy: null });
  expect(line(p)).toBe("Corpora: 0 digests; 2 naked nodes, not tidied yet");

  // A digest is not a pass.
  p.commit("The first", "--digest-of", "first", "--take", a);
  expect(line(p)).toBe("Corpora: 1 digest; 1 naked node, not tidied yet");

  p.commit("Tidied: 1 node folded, 1 left at the top", "--chore", "--label", "tidy");
  expect(growth(p)).toEqual({ digests: 1, stale: [], naked: 1, sinceTidy: 0 });
  expect(line(p)).toBe("Corpora: 1 digest; 1 naked node");

  // Statements count; chores, superseded nodes and nodes in a corpus do not.
  const three = p.commit("Three");
  p.commit("Three, restated", "--supersedes", three);
  p.commit("A typo", "--chore");
  p.commit("In first", "--corpus", "first");
  expect(growth(p).sinceTidy).toBe(1);
  p.commit("Four");
  expect(line(p)).toBe("Corpora: 1 digest, 1 stale (first); 3 naked nodes, 2 since the last tidy pass");

  // Neither a new digest nor a statement with the label resets it.
  p.commit("First, again", "--digest-of", "first", "--supersedes", p.ok(["corpus", "first"]).digests[0].id);
  p.commit("Tidying is offered at the end", "--label", "tidy");
  expect(growth(p).sinceTidy).toBe(3);
  p.commit("Tidied: nothing folded", "--chore", "--label", "tidy");
  expect(growth(p).sinceTidy).toBe(0);
});

test("cherry-picking the mark of a tidy pass does not end a pass here", () => {
  const p = gaggleProject();
  p.commit("Root idea");
  p.ok(["branch", "side"]);
  const pass = p.commit("Tidied: nothing folded", "--chore", "--label", "tidy");
  const about = p.commit("Tidying is offered at the end", "--label", "tidy");
  p.ok(["checkout", "main"]);
  // The mark says what was done on the other branch, so its label stays there.
  const out = p.ok(["cherry-pick", pass]);
  expect(out.node.labels).toEqual([]);
  expect(out.warnings).toEqual([`${pass} is a chore; it was copied as a statement, without its label tidy`]);
  expect(growth(p).sinceTidy).toBeNull();
  expect(p.ok(["log", "--label", "tidy"]).nodes).toEqual([]);
  // On a statement the label is a word like any other.
  expect(p.ok(["cherry-pick", about]).node.labels).toEqual(["tidy"]);
  expect(growth(p).sinceTidy).toBeNull();
});

test("naked nodes that a merge brings in count as new", () => {
  const p = gaggleProject();
  p.commit("Root idea");
  p.ok(["branch", "side"]);
  p.commit("From side");
  p.ok(["checkout", "main"]);
  p.commit("Tidied: nothing folded", "--chore", "--label", "tidy");
  p.ok(["merge", "side"]);
  p.ok(["commit", "-m", "Merge side", "--keep-rest"]);
  expect(growth(p)).toEqual({ digests: 0, stale: [], naked: 3, sinceTidy: 2 });
});
