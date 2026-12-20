import { expect, test } from "bun:test";
import { mkdirSync, readdirSync, readFileSync, realpathSync } from "node:fs";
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

test("references to files are pinned to the code commit; a dirty file is marked and a copy of what was read is kept", () => {
  const p = gaggleProject();
  p.write("src/a.ts", "one\n");
  const commit = p.codeCommit();
  const clean = p.ok(["commit", "-m", "Rests on a.ts", "--ref", "src/a.ts", "--ref", "https://example.com/x"]);
  expect(clean.node.refs).toEqual([{ target: "src/a.ts", pin: commit }, { target: "https://example.com/x", url: true }]);
  expect(clean.warnings).toEqual([]);

  p.write("src/a.ts", "one\ntwo\n");
  const dirty = p.ok(["commit", "-m", "Read a dirty file", "--ref", "src/a.ts"]);
  expect(dirty.node.refs[0]).toMatchObject({ target: "src/a.ts", pin: commit, dirty: true });
  // Nothing is left for the agent to do, so no warning is printed.
  expect(dirty.warnings).toEqual([]);
  expect(dirty.node.refs[0].content).toMatch(/^[0-9a-f]{64}$/);
  expect(p.ok(["show", dirty.node.id]).nodes[0].refs[0].content).toBe(dirty.node.refs[0].content);
  expect(clean.node.refs[0].content).toBeUndefined();
  // A folder cannot be copied, so the warning stays for it.
  const text = p.run(["commit", "-m", "again", "--ref", "src"], { text: true });
  expect(text.stderr).toContain("warning: src has uncommitted changes");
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
  let out = p.ok(["commit", "-m", "The prototype exists", "--ref", "proto/a.html"]);
  expect(out.node.refs[0]).toMatchObject({ target: "proto/a.html", dirty: true });
  // A file is copied, so its drift can be checked; a folder cannot be.
  expect(out.node.refs[0].content).toBeDefined();
  expect(out.warnings).toEqual([]);
  out = p.ok(["commit", "-m", "The prototype folder exists", "--ref", "proto"]);
  expect(out.node.refs[0].content).toBeUndefined();
  expect(out.warnings[0]).toContain("not tracked by git");
  expect(out.warnings[0]).not.toContain("pinned to");
  expect(out.warnings[0]).not.toContain("uncommitted changes");
});

test("a long statement draws a notice and is still recorded", () => {
  const p = gaggleProject();
  expect(p.ok(["commit", "-m", "x".repeat(160)]).warnings).toEqual([]);
  const long = p.ok(["commit", "-m", "x".repeat(161)]);
  expect(long.warnings[0]).toContain("161 characters");
  expect(long.warnings[0]).toContain("several facts");
  expect(p.ok(["log"]).nodes).toHaveLength(2);
});

test("a commit lists the open statements, newest first, unless it supersedes one or is a chore", () => {
  const p = gaggleProject();
  expect(p.ok(["commit", "-m", "Nothing open yet"]).open).toBe(null);
  const ids: string[] = [];
  for (let i = 0; i < 6; i++) ids.push(p.commit(`Proposal ${i}`, "--label", "open"));
  const out = p.ok(["commit", "-m", "The first run passed"]);
  expect(out.open.statements).toBe(6);
  expect(out.open.nodes.map((n: any) => n.statement)).toEqual([5, 4, 3, 2, 1].map((i) => `Proposal ${i}`));
  // Nothing was superseded for the agent.
  expect(p.ok(["status"]).open).toBe(6);
  // A new open statement is not listed among the ones it might settle.
  const fresh = p.ok(["commit", "-m", "Proposal 6", "--label", "open"]);
  expect(fresh.open.nodes.map((n: any) => n.id)).not.toContain(fresh.node.id);
  expect(fresh.open.statements).toBe(6);

  const text = p.ok(["commit", "-m", "Another result"], { text: true });
  expect(text).toContain("Open: 7 statements not agreed yet, newest first:");
  expect(text).toContain("  and 2 more (gaggle context --label open --brief)");
  expect(text).toContain("--supersedes <node>");
  // A chore says nothing, and neither does a node that settles an open statement.
  expect(p.ok(["commit", "--chore", "-m", "tidy"]).open).toBe(null);
  expect(p.ok(["commit", "-m", "Proposal 0 is agreed", "--supersedes", ids[0]!]).open).toBe(null);
});

test("a commit lists the live statements resting on the same file, and infers nothing", () => {
  const p = gaggleProject();
  p.write("config.json", "{}\n");
  p.write("other.txt", "x\n");
  p.codeCommit();
  const first = p.commit("The grid has 12 columns", "--ref", "config.json");
  const gone = p.commit("The gutter is 8", "--ref", "config.json");
  p.commit("The gutter is 16", "--ref", "config.json", "--supersedes", gone);
  p.commit("Unrelated", "--ref", "other.txt");
  p.commit("config.json was reformatted", "--chore", "--ref", "config.json");
  const out = p.ok(["commit", "-m", "The grid goes back to 8 columns", "--ref", "config.json"]);
  expect(out.alsoResting).toHaveLength(1);
  expect(out.alsoResting[0].target).toBe("config.json");
  expect(out.alsoResting[0].nodes.map((n: any) => n.statement)).toEqual(["The grid has 12 columns", "The gutter is 16"]);
  // Both statements are still in the context: nothing was superseded for the agent.
  expect(p.ok(["context"]).nodes.map((n: any) => n.id)).toContain(first);
  // A chore that supersedes the old node is the way to settle it afterwards.
  p.ok(["commit", "--chore", "-m", `${first} is replaced by ${out.node.id}`, "--supersedes", first]);
  expect(p.ok(["context"]).nodes.map((n: any) => n.id)).not.toContain(first);

  const text = p.ok(["commit", "-m", "The grid has a baseline", "--ref", "config.json"], { text: true });
  expect(text).toContain("Also resting on config.json:");
  expect(text).toContain("The grid goes back to 8 columns");
  expect(text).toContain("--supersedes <node>");
  // A file many statements rest on gets the count only: a list would be noise.
  for (let i = 0; i < 3; i++) p.commit(`Fact ${i}`, "--ref", "config.json");
  const many = p.ok(["commit", "-m", "One more", "--ref", "config.json"]);
  expect([many.alsoResting[0].statements, many.alsoResting[0].nodes]).toEqual([6, []]);
  const manyText = p.ok(["commit", "-m", "And another", "--ref", "config.json"], { text: true });
  expect(manyText).toContain("Also resting on config.json: 7 statements (gaggle refs config.json)");
  expect(manyText).not.toContain("--supersedes");
  // A chore, and a node with no reference in common, list nothing.
  expect(p.ok(["commit", "--chore", "-m", "tidy", "--ref", "config.json"]).alsoResting).toEqual([]);
  expect(p.ok(["commit", "-m", "No references"]).alsoResting).toEqual([]);
});

test("status and commit name the project whose graph they use, from a subfolder too", () => {
  const p = gaggleProject();
  const other = gaggleProject();
  const root = realpathSync(p.dir);
  mkdirSync(join(p.dir, "sub"));
  const sub = { cwd: join(p.dir, "sub") };
  expect(p.ok(["status"], sub).project).toBe(root);
  expect(p.ok(["status"], { ...sub, text: true }).split("\n")[0]).toBe(`Project: ${root}`);
  const out = p.ok(["commit", "-m", "Here"], { ...sub, text: true });
  expect(out.trimEnd().split("\n").at(-1)).toBe(`Project: ${root}`);
  // Another repository has its own graph, and says so.
  expect(other.ok(["status"]).project).toBe(realpathSync(other.dir));
  expect(other.ok(["context", "--brief"]).nodes).toEqual([]);
});
