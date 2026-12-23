import { expect, test } from "bun:test";
import { join } from "node:path";
import { gaggleProject, Project, sh, tempDir } from "../helpers";

function withRemote() {
  const p = gaggleProject();
  const bare = join(tempDir(), "origin.git");
  sh(p.dir, ["git", "init", "-q", "--bare", bare]);
  p.git("remote", "add", "origin", bare);
  p.git("push", "-q", "origin", "main");
  return { p, bare };
}

function clone(bare: string): Project {
  const dir = join(tempDir(), "clone");
  sh(tempDir(), ["git", "clone", "-q", bare, dir]);
  return new Project(dir);
}

test("push writes the graph onto a gaggle branch without checking it out, and never touches code branches", () => {
  const { p, bare } = withRemote();
  p.doc("plan.md", "plan\n");
  p.commit("Shared idea");
  const codeHead = p.git("rev-parse", "HEAD").trim();
  expect(p.ok(["status"]).unpushed).toBe(1);
  p.ok(["push"]);
  expect(p.ok(["status"]).unpushed).toBe(0);
  expect(p.git("symbolic-ref", "--short", "HEAD").trim()).toBe("main");
  expect(p.git("rev-parse", "HEAD").trim()).toBe(codeHead);
  expect(p.git("status", "--porcelain")).toBe("");
  const files = sh(p.dir, ["git", "--git-dir", bare, "ls-tree", "-r", "--name-only", "gaggle"]).split("\n");
  expect(files).toContain("branches/main");
  expect(files.some((f) => f.startsWith("nodes/"))).toBe(true);
  expect(files.some((f) => f.startsWith("objects/"))).toBe(true);
  // Code history never contains nodes.
  expect(p.git("log", "--format=%s", "main")).not.toContain("context history");
});

test("init after a clone pulls the remote graph when an agent runs it, and says so", () => {
  const { p, bare } = withRemote();
  p.doc("plan.md", "plan\n");
  const id = p.commit("Shared idea");
  p.ok(["push"]);
  const c = clone(bare);
  const out = c.ok(["init"]);
  expect(out.pulled).toMatchObject({ remote: "origin", nodes: 1, branches: 1, asked: false });
  expect(c.ok(["status"]).head.id).toBe(id);
  expect(c.doc("plan.md")).toBe("plan\n");
  expect(c.ok(["init"], { text: true })).toContain("already");
});

test("init after a clone asks at a terminal, and --empty starts fresh", () => {
  const { p, bare } = withRemote();
  p.commit("Shared idea");
  p.ok(["push"]);

  const yes = clone(bare);
  const r = yes.run(["init"], { env: { GAGGLE_TTY: "1" }, stdin: "\n", text: true });
  expect(r.code).toBe(0);
  expect(r.stderr).toContain("origin has a context history: 1 nodes, 1 branches. Pull it? [Y/n]");
  expect(yes.ok(["log"]).nodes).toHaveLength(1);

  const no = clone(bare);
  no.run(["init"], { env: { GAGGLE_TTY: "1" }, stdin: "n\n", text: true });
  expect(no.ok(["log"]).nodes).toHaveLength(0);

  const empty = clone(bare);
  expect(empty.ok(["init", "--empty"]).pulled).toBeUndefined();
  expect(empty.ok(["log"]).nodes).toHaveLength(0);
});

test("pull adds nodes from another machine and moves branches that only moved there", () => {
  const { p, bare } = withRemote();
  p.commit("One");
  p.ok(["push"]);
  const c = clone(bare);
  c.ok(["init"]);
  const two = c.commit("Two, from the clone");
  c.ok(["branch", "clone-idea"]);
  c.commit("Clone idea");
  c.ok(["push"]);

  const out = p.ok(["pull"]);
  expect(out.newNodes).toBe(2);
  expect(out.fastForwarded).toEqual(["main"]);
  expect(out.created).toEqual(["clone-idea"]);
  expect(out.headMoved).toBe(true);
  expect(p.ok(["status"]).head.id).toBe(two);
});

test("a branch that moved on both sides keeps the local pointer and reports the other", () => {
  const { p, bare } = withRemote();
  p.commit("One");
  p.ok(["push"]);
  const c = clone(bare);
  c.ok(["init"]);
  const theirs = c.commit("Clone's way");
  c.ok(["push"]);
  const ours = p.commit("Local way");

  // Pushing first is refused: the remote has a node this graph lacks.
  const refused = p.run(["push"]);
  expect(refused.code).toBe(1);
  expect(refused.json.error.hint).toBe("gaggle pull origin");

  const out = p.ok(["pull"]);
  expect(out.diverged).toEqual([{ name: "main", local: ours, remote: theirs }]);
  expect(p.ok(["branch"]).branches[0].tip).toBe(ours);
  expect(p.ok(["show", theirs]).nodes[0].statement).toBe("Clone's way");
  // Now the push goes through, and the other side can pull it back.
  p.ok(["push"]);
  const back = c.ok(["pull"]);
  expect(back.diverged).toEqual([{ name: "main", local: theirs, remote: ours }]);
});

test("a branch deleted here is not brought back by a pull", () => {
  const { p } = withRemote();
  p.commit("One");
  p.ok(["branch", "gone"]);
  p.commit("On gone");
  p.ok(["checkout", "main"]);
  p.ok(["push"]);
  p.ok(["branch", "-d", "gone"]);
  const out = p.ok(["pull"]);
  expect(out.notRecreated).toEqual(["gone"]);
  expect(p.ok(["branch"]).branches.map((b: any) => b.name)).toEqual(["main"]);
});

test("push leaves copies of project files behind, says which ones git does not hold, and a clone finds the others in git", () => {
  const { p, bare } = withRemote();
  p.write("src/a.ts", "one\n");
  p.write("answers.txt", "the answer\n");
  p.doc("plan.md", "plan\n");
  p.commit("a.ts does one thing", "--ref", "src/a.ts", "--ref", ".gaggle/files/plan.md");
  p.commit("The answers are written", "--ref", "answers.txt");
  // A commit that is refused leaves its copy in the store; it is not sent either.
  p.write("other.txt", "refused\n");
  expect(p.run(["commit", "-m", "x", "--ref", "other.txt", "--ref", "no-such-file"]).code).toBe(1);
  p.git("add", "src/a.ts");
  p.git("commit", "-q", "-m", "a.ts");
  p.git("push", "-q", "origin", "main");

  expect(p.ok(["push"]).keptHere).toEqual(["answers.txt"]);
  const text = p.ok(["push"], { text: true });
  expect(text).toContain("Not sent: what was read of 1 file that git does not hold in that version (answers.txt)");
  const history = sh(p.dir, ["git", "--git-dir", bare, "log", "-p", "--format=", "gaggle"]);
  expect(history).toContain("+plan");
  for (const s of ["+the answer", "+refused", "+one"]) expect(history).not.toContain(s);

  // In a clone nothing has drifted, and a later change is still counted from what was read.
  const c = clone(bare);
  c.ok(["init"]);
  expect(c.ok(["drift"]).drifted).toEqual([]);
  c.write("src/a.ts", "one\ntwo\n");
  c.write("answers.txt", "another answer\n");
  c.codeCommit();
  const d = c.ok(["drift"]).drifted;
  expect(d.map((e: any) => [e.target, e.added, e.removed, e.content !== undefined])).toEqual([
    ["src/a.ts", 1, 0, true],
    // Never recorded as it was read: the change is counted from the pinned commit.
    ["answers.txt", 1, 0, false],
  ]);
  // Here, where the copy is, it is counted from what was read.
  p.write("answers.txt", "another answer\n");
  p.codeCommit();
  expect(p.ok(["drift"]).drifted.find((e: any) => e.target === "answers.txt")).toMatchObject({ added: 1, removed: 1 });
});

test("a copy an older gaggle sent to one remote does not reach another through history", () => {
  const { p, bare } = withRemote();
  p.write("answers.txt", "the answer\n");
  p.commit("The answers are written", "--ref", "answers.txt");
  p.ok(["push"]);
  // What an older gaggle left as its last push: a gaggle branch holding the copy.
  const blob = p.git("hash-object", "-w", "answers.txt").trim();
  const tree = sh(p.dir, ["sh", "-c", `printf '100644 blob ${blob}\\tanswers.txt\\n' | git mktree`]).trim();
  p.git("update-ref", "refs/heads/gaggle", p.git("commit-tree", tree, "-p", "gaggle", "-m", "old").trim());
  p.commit("Something new");
  p.ok(["push"]);
  expect(sh(p.dir, ["git", "--git-dir", bare, "log", "-p", "--format=", "gaggle"])).not.toContain("the answer");
});
