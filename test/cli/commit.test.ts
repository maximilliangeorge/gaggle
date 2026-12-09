import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gaggleProject } from "../helpers";

test("commit makes a node on the head, moves the branch on and prints the ID", () => {
  const p = gaggleProject();
  const a = p.commit("First");
  const out = p.ok(["commit", "-m", "Second"]);
  expect(out.node.parents).toEqual([a]);
  expect(out.branch).toBe("main");
  expect(p.ok(["branch"]).branches[0].tip).toBe(out.node.id);
  const text = p.ok(["commit", "-m", "Third"], { text: true });
  expect(text).toMatch(/^\[main [0-9a-f]{4,}\] Third/);
});

test("a statement alone is a node; documents need no staging", () => {
  const p = gaggleProject();
  const a = p.ok(["commit", "-m", "Decision only"]);
  expect(a.documents).toEqual([]);
  p.doc("plan.md", "v1\n");
  p.doc("sub/notes.md", "n\n");
  const b = p.ok(["commit", "-m", "Write the plan"]);
  expect(b.documents).toEqual([
    { path: "plan.md", change: "added" },
    { path: "sub/notes.md", change: "added" },
  ]);
  expect(p.ok(["status"]).documents).toEqual([]);
  expect(p.ok(["show", b.node.id]).nodes[0].documents).toEqual(["plan.md", "sub/notes.md"]);
});

test("a commit needs a one-line statement", () => {
  const p = gaggleProject();
  expect(p.run(["commit"]).json.ok).toBe(false);
  const r = p.run(["commit", "-m", "two\nlines"]);
  expect(r.code).toBe(1);
  expect(r.json.error.hint).toContain("--body");
});

test("body, labels and author are kept on the node", () => {
  const p = gaggleProject();
  const id = p.commit("With body", "--body", "Because of this.\n\nAnd that.", "--label", "idea", "--author", "claude with Max");
  const n = p.ok(["show", id]).nodes[0];
  expect(n.body).toBe("Because of this.\n\nAnd that.");
  expect(n.labels).toEqual(["idea"]);
  expect(n.author).toBe("claude with Max");
  expect(n.date).toBe("2026-12-05T10:00:00Z");
});

test("author falls back from --author to GAGGLE_AUTHOR to git's user.name", () => {
  const p = gaggleProject();
  expect(p.ok(["show", p.commit("env")]).nodes[0].author).toBe("test agent");
  p.git("config", "user.name", "Git Person");
  const id = p.ok(["commit", "-m", "git"], { env: { GAGGLE_AUTHOR: "" } }).node.id;
  expect(p.ok(["show", id]).nodes[0].author).toBe("Git Person");
});

test("references to files are pinned to the code commit; dirty files are marked with a warning", () => {
  const p = gaggleProject();
  p.write("src/a.ts", "one\n");
  const commit = p.codeCommit();
  const clean = p.ok(["commit", "-m", "Rests on a.ts", "--ref", "src/a.ts", "--ref", "https://example.com/x"]);
  expect(clean.node.refs).toEqual([{ target: "src/a.ts", pin: commit }, { target: "https://example.com/x", url: true }]);
  expect(clean.warnings).toEqual([]);

  p.write("src/a.ts", "one\ntwo\n");
  const dirty = p.ok(["commit", "-m", "Read a dirty file", "--ref", "src/a.ts"]);
  expect(dirty.node.refs[0]).toMatchObject({ target: "src/a.ts", pin: commit, dirty: true });
  expect(dirty.warnings[0]).toContain("uncommitted");
  const text = p.run(["commit", "-m", "again", "--ref", "src/a.ts"], { text: true });
  expect(text.stderr).toContain("warning:");
});

test("a reference is given relative to the current folder", () => {
  const p = gaggleProject();
  p.write("src/a.ts", "x\n");
  p.codeCommit();
  const out = p.ok(["commit", "-m", "from inside src", "--ref", "a.ts"], { cwd: join(p.dir, "src") });
  expect(out.node.refs[0].target).toBe("src/a.ts");
  expect(p.run(["commit", "-m", "missing", "--ref", "nope.ts"]).code).toBe(1);
});

test("each node records the code branch and commit", () => {
  const p = gaggleProject();
  const commit = p.git("rev-parse", "HEAD").trim();
  const id = p.commit("Here");
  expect(p.ok(["show", id]).nodes[0].code).toEqual({ branch: "main", commit });
});

test("superseding is explicit and drops the replaced node from the context", () => {
  const p = gaggleProject();
  const a = p.commit("Use approach A");
  p.commit("Something else");
  // The wording alone never supersedes anything.
  p.commit("Actually, not approach A");
  expect(p.ok(["context", "--brief"]).nodes.map((n: any) => n.id)).toContain(a);
  p.commit("Use approach B", "--supersedes", a);
  const ctx = p.ok(["context", "--brief"]).nodes.map((n: any) => n.statement);
  expect(ctx).toEqual(["Something else", "Actually, not approach A", "Use approach B"]);
});

test("chores stay out of the context but their document edits apply", () => {
  const p = gaggleProject();
  p.doc("plan.md", "teh plan\n");
  p.commit("Write the plan");
  p.doc("plan.md", "the plan\n");
  const chore = p.ok(["commit", "--chore", "-m", "fix typo"]);
  expect(chore.node.chore).toBe(true);
  expect(p.ok(["context"]).nodes.map((n: any) => n.statement)).toEqual(["Write the plan"]);
  expect(p.ok(["show", chore.node.id]).nodes[0].documents).toEqual(["plan.md"]);
  // A node without the flag counts as a statement.
  p.commit("tidy up");
  expect(p.ok(["context", "--brief"]).nodes).toHaveLength(2);
});

test("commit is refused when the head is not the tip of a branch", () => {
  const p = gaggleProject();
  const a = p.commit("one");
  p.commit("two");
  p.ok(["checkout", a]);
  const r = p.run(["commit", "-m", "three"]);
  expect(r.code).toBe(1);
  expect(r.json.error.hint).toBe("gaggle branch <name>");
  p.ok(["branch", "other"]);
  expect(p.ok(["commit", "-m", "three"]).branch).toBe("other");
});

test("nodes never change and IDs are content hashes printed as short unique prefixes", () => {
  const p = gaggleProject();
  const id = p.commit("Stable");
  const dir = join(p.dir, ".git/gaggle/nodes");
  const [file] = readdirSync(dir);
  expect(file!.startsWith(id)).toBe(true);
  expect(id.length).toBeGreaterThanOrEqual(4);
  const text = readFileSync(join(dir, file!), "utf8");
  expect(text).toContain("author test agent\ndate 2026-12-05T10:00:00Z\n\nStable\n");
  const hasher = new Bun.CryptoHasher("sha256");
  hasher.update(text);
  expect(hasher.digest("hex")).toBe(file!);
  // The same prefix works in commands, and the full ID too.
  expect(p.ok(["show", id]).nodes[0].fullId).toBe(file);
  expect(p.ok(["show", file!]).nodes[0].id).toBe(id);
  expect(p.run(["show", id.slice(0, 3)]).json.error.reason).toContain("at least 4");
});

test("a reference to a file git does not track says so, and names no commit as holding it", () => {
  const p = gaggleProject();
  p.write("proto/a.html", "one\n");
  const out = p.ok(["commit", "-m", "The prototype exists", "--ref", "proto/a.html"]);
  expect(out.node.refs[0]).toMatchObject({ target: "proto/a.html", dirty: true });
  expect(out.warnings[0]).toContain("not tracked by git");
  expect(out.warnings[0]).not.toContain("pinned to");
  expect(out.warnings[0]).not.toContain("uncommitted changes");
});
