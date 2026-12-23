import { expect, test } from "bun:test";
import { gaggleProject, sh, type Project } from "../helpers";

const statements = (out: any) => out.nodes.map((n: any) => n.statement);

// Four naked nodes, then a digest of sync that takes the two about syncing.
function withSync(): { p: Project; ids: Record<string, string> } {
  const p = gaggleProject();
  const ids: Record<string, string> = {};
  ids.root = p.commit("Root idea");
  ids.s1 = p.commit("Push writes one git branch", "--body", "Why one branch.");
  ids.s2 = p.commit("Pull never moves a local pointer");
  ids.other = p.commit("Nodes never change");
  ids.d = p.commit("Syncing goes through one git branch", "--digest-of", "sync", "--take", ids.s1, "--take", ids.s2, "--body", "The full account. [s1 s2]");
  return { p, ids };
}

test("a path whose nodes name no corpus prints its context as before", () => {
  const p = gaggleProject();
  p.commit("Root idea", "--body", "Why.");
  p.commit("Second idea");
  const ctx = p.ok(["context"]);
  expect(statements(ctx)).toEqual(["Root idea", "Second idea"]);
  expect(ctx.nodes[0].corpora).toBeUndefined();
  expect(ctx.nodes[0].digestOf).toBeUndefined();
  const status = p.ok(["status"]);
  expect(status.corpora).toEqual({ digests: 0, stale: [], naked: 2, sinceTidy: null });
  expect(status.statements).toBe(2);
  expect(p.ok(["context", "--brief"], { text: true })).toMatch(/^[0-9a-f]{4,} Root idea\n[0-9a-f]{4,} Second idea\n$/);
});

test("a digest that takes nodes folds them to its one line", () => {
  const { p, ids } = withSync();
  const ctx = p.ok(["context"]);
  expect(statements(ctx)).toEqual(["Root idea", "Nodes never change", "Syncing goes through one git branch"]);
  const d = ctx.nodes[2];
  expect(d.digestOf).toBe("sync");
  expect(d.body).toBeUndefined();
  expect(d.digest).toEqual({ nodes: 2, stale: false, joined: [], superseded: [] });
  expect(p.ok(["context", "--brief"], { text: true })).toContain(`${ids.d} [digest of sync, 2 nodes] Syncing goes through one git branch`);
  const status = p.ok(["status"]);
  expect(status.statements).toBe(3);
  expect(status.corpora).toEqual({ digests: 1, stale: [], naked: 2, sinceTidy: null });
  expect(p.ok(["status"], { text: true })).toContain("Corpora: 1 digest; 2 naked nodes");
});

test("show gives a digest's body and the nodes it takes; log, grep and refs still see folded nodes", () => {
  const { p, ids } = withSync();
  const shown = p.ok(["show", ids.d!]).nodes[0];
  expect(shown.body).toBe("The full account. [s1 s2]");
  expect(shown.takes).toEqual([ids.s1, ids.s2]);
  expect(shown.digest.stale).toBe(false);
  const text = p.ok(["show", ids.d!], { text: true });
  expect(text).toContain("digest of sync, 2 nodes");
  expect(text).toContain(`takes ${ids.s1} ${ids.s2}`);
  expect(p.ok(["show", ids.s1!]).nodes[0].corpora).toEqual(["sync"]);
  expect(statements(p.ok(["log"]))).toContain("Push writes one git branch");
  expect(statements(p.ok(["grep", "Pull never"]))).toEqual(["Pull never moves a local pointer"]);
});

test("--unfold opens one corpus and leaves the others folded", () => {
  const { p, ids } = withSync();
  const m = p.commit("Merges are manual");
  p.commit("Merging is by hand", "--digest-of", "merge", "--take", m);
  expect(statements(p.ok(["context"]))).toEqual([
    "Root idea",
    "Nodes never change",
    "Syncing goes through one git branch",
    "Merging is by hand",
  ]);
  const open = p.ok(["context", "--unfold", "sync"]);
  expect(statements(open)).toEqual([
    "Root idea",
    "Push writes one git branch",
    "Pull never moves a local pointer",
    "Nodes never change",
    "Syncing goes through one git branch",
    "Merging is by hand",
  ]);
  expect(open.nodes[1].corpora).toEqual(["sync"]);
  expect(open.nodes[1].body).toBe("Why one branch.");
  expect(p.ok(["context", "--unfold", "sync", "--brief"], { text: true })).toContain(`${ids.s1} [sync] Push writes one git branch`);
  const r = p.run(["context", "--unfold", "nope"]);
  expect(r.code).toBe(1);
  expect(r.json.error.reason).toContain("no corpus named nope");
});

test("a node in two corpora stays shown until both are digested", () => {
  const p = gaggleProject();
  p.commit("Root idea");
  const both = p.commit("The graph is pushed as plain files", "--corpus", "sync", "--corpus", "storage");
  p.commit("Syncing in one line", "--digest-of", "sync");
  expect(statements(p.ok(["context"]))).toContain("The graph is pushed as plain files");
  expect(p.ok(["context"]).nodes[1].corpora).toEqual(["sync", "storage"]);
  p.commit("Storage in one line", "--digest-of", "storage");
  expect(statements(p.ok(["context"]))).toEqual(["Root idea", "Syncing in one line", "Storage in one line"]);
  expect(statements(p.ok(["corpus", "storage"]))).toEqual(["The graph is pushed as plain files"]);
  expect(both).toBeDefined();
});

test("a node added to a corpus makes its digest stale and is shown; a chore does not", () => {
  const { p, ids } = withSync();
  p.commit("tidy the sync notes", "--chore", "--corpus", "sync");
  expect(p.ok(["status"]).corpora.stale).toEqual([]);
  const added = p.commit("Push refuses when the remote is ahead", "--corpus", "sync");
  const ctx = p.ok(["context"]);
  expect(statements(ctx)).toEqual([
    "Root idea",
    "Nodes never change",
    "Syncing goes through one git branch",
    "Push refuses when the remote is ahead",
  ]);
  expect(ctx.nodes[2].digest).toEqual({ nodes: 3, stale: true, joined: [added], superseded: [] });
  expect(p.ok(["context", "--brief"], { text: true })).toContain("[digest of sync, 3 nodes, stale: 1 joined]");
  expect(p.ok(["status"], { text: true })).toContain("Corpora: 1 digest, 1 stale (sync); 2 naked nodes");
  expect(p.ok(["show", ids.d!], { text: true })).toContain("stale: 1 joined");
});

test("superseding a node of a corpus makes its digest stale, also from outside the corpus", () => {
  const { p, ids } = withSync();
  p.commit("Pull may move a pointer after all", "--supersedes", ids.s2!);
  const d = p.ok(["context"]).nodes.find((n: any) => n.digestOf === "sync");
  expect(d.digest).toEqual({ nodes: 1, stale: true, joined: [], superseded: [ids.s2] });
});

test("a new digest supersedes the old one, names only what it adds and is not stale", () => {
  const { p, ids } = withSync();
  const added = p.commit("Push refuses when the remote is ahead");
  const refused = p.run(["commit", "-m", "Syncing, again", "--digest-of", "sync", "--take", added]);
  expect(refused.code).toBe(1);
  expect(refused.json.error.reason).toContain("sync would have two digests in the top");
  expect(refused.json.error.hint).toBe(`add --supersedes ${ids.d}`);
  const d2 = p.commit("Syncing, again", "--digest-of", "sync", "--take", added, "--supersedes", ids.d!);
  const ctx = p.ok(["context"]);
  expect(statements(ctx)).toEqual(["Root idea", "Nodes never change", "Syncing, again"]);
  expect(ctx.nodes[2].digest).toEqual({ nodes: 3, stale: false, joined: [], superseded: [] });
  expect(statements(p.ok(["corpus", "sync"]))).toEqual([
    "Push writes one git branch",
    "Pull never moves a local pointer",
    "Push refuses when the remote is ahead",
  ]);
  expect(d2).toBeDefined();
});

// sync sits under infra, and the top has a digest too.
function threeLevels(): { p: Project; ids: Record<string, string> } {
  const { p, ids } = withSync();
  ids.i1 = p.commit("The store is plain files");
  ids.infra = p.commit("Infrastructure is files and one git branch", "--digest-of", "infra", "--take", ids.d!, "--take", ids.i1);
  ids.top = p.commit("A graph of reasoning kept in plain files", "--digest");
  return { p, ids };
}

test("a change at the bottom is reported at every level, and --confirm stops it one level up", () => {
  const { p, ids } = threeLevels();
  expect(statements(p.ok(["context"]))).toEqual([
    "Root idea",
    "Nodes never change",
    "Infrastructure is files and one git branch",
    "A graph of reasoning kept in plain files",
  ]);
  expect(p.ok(["status"]).corpora.stale).toEqual([]);
  const list = p.ok(["corpus"]);
  expect(list.corpora.map((c: any) => [c.name, c.nodes, c.under])).toEqual([
    ["infra", 2, ["the top"]],
    ["sync", 2, ["infra"]],
  ]);
  expect(list.top.digests[0].id).toBe(ids.top);

  const added = p.commit("Push refuses when the remote is ahead", "--corpus", "sync");
  expect(p.ok(["status"]).corpora.stale.sort()).toEqual(["infra", "sync", "the top"]);
  // The stale digests show with what joined: infra's digest, then sync's, then the node.
  expect(statements(p.ok(["context"]))).toContain("Push refuses when the remote is ahead");

  const d2 = p.commit("Syncing, with a refusal", "--digest-of", "sync", "--corpus", "infra", "--supersedes", ids.d!);
  expect(p.ok(["status"]).corpora.stale.sort()).toEqual(["infra", "the top"]);
  const confirm = p.ok(["commit", "-m", "infra still holds", "--confirm", ids.infra!]);
  expect(confirm.node.chore).toBe(true);
  expect(confirm.node.confirms).toBe(ids.infra);
  expect(p.ok(["status"]).corpora.stale).toEqual([]);
  expect(statements(p.ok(["context"]))).toEqual([
    "Root idea",
    "Nodes never change",
    "Infrastructure is files and one git branch",
    "A graph of reasoning kept in plain files",
  ]);
  expect(added && d2).toBeTruthy();
});

// Six nodes digested as big, then three of them as small, inside big.
function partitioned(): { p: Project; f: string[]; ids: Record<string, string> } {
  const p = gaggleProject();
  const f = [1, 2, 3, 4, 5, 6].map((i) => p.commit(`Fact ${i}`));
  const take = (...i: number[]) => i.flatMap((n) => ["--take", f[n - 1]!]);
  const ids: Record<string, string> = {};
  ids.old = p.commit("Big in one line", "--digest-of", "big", ...take(1, 2, 3, 4, 5, 6));
  ids.small = p.commit("Small in one line", "--digest-of", "small", "--corpus", "big", ...take(1, 2, 3));
  ids.big = p.commit("Big, partitioned", "--digest-of", "big", "--supersedes", ids.old);
  return { p, f, ids };
}

test("a digest inside a digest folds its nodes there too", () => {
  const { p, f, ids } = partitioned();
  expect(statements(p.ok(["context"]))).toEqual(["Big, partitioned"]);
  expect(p.ok(["status"]).corpora.stale).toEqual([]);
  // Opening big gives small's one line in place of the nodes small covers.
  expect(statements(p.ok(["corpus", "big"]))).toEqual(["Fact 4", "Fact 5", "Fact 6", "Small in one line"]);
  expect(p.ok(["corpus", "big"], { text: true })).toContain(`${ids.small} [digest of small, 3 nodes] Small in one line`);
  expect(statements(p.ok(["context", "--unfold", "big"]))).toEqual(["Fact 4", "Fact 5", "Fact 6", "Small in one line", "Big, partitioned"]);
  expect(statements(p.ok(["corpus", "small"]))).toEqual(["Fact 1", "Fact 2", "Fact 3"]);
  expect(statements(p.ok(["context", "--unfold", "big", "--unfold", "small"]))).toHaveLength(8);
  expect(p.ok(["show", f[0]!]).nodes[0].corpora).toEqual(["small"]);
  expect(p.ok(["corpus"]).corpora.map((c: any) => [c.name, c.nodes, c.under])).toEqual([
    ["big", 4, ["the top"]],
    ["small", 3, ["big"]],
  ]);
});

test("a change in one part of a partitioned digest leaves the other parts alone", () => {
  const { p, f, ids } = partitioned();
  const other = p.commit("Other in one line", "--digest-of", "other", "--corpus", "big", "--take", f[3]!, "--take", f[4]!);
  p.ok(["commit", "-m", "big still holds", "--confirm", ids.big!]);
  p.commit("Fact 1, revised", "--supersedes", f[0]!, "--corpus", "small");
  expect(p.ok(["status"]).corpora.stale.sort()).toEqual(["big", "small"]);
  expect(statements(p.ok(["context"]))).toContain("Fact 1, revised");
  p.commit("Small, revised", "--digest-of", "small", "--corpus", "big", "--supersedes", ids.small!);
  expect(p.ok(["status"]).corpora.stale).toEqual(["big"]);
  p.ok(["commit", "-m", "big still holds", "--confirm", ids.big!]);
  expect(p.ok(["status"]).corpora.stale).toEqual([]);
  expect(statements(p.ok(["context"]))).toEqual(["Big, partitioned"]);
  expect(other).toBeDefined();
});

test("a part can be partitioned again, also when the outer digest took its nodes", () => {
  const { p, f, ids } = partitioned();
  p.commit("Tiny in one line", "--digest-of", "tiny", "--corpus", "small", "--take", f[0]!);
  expect(statements(p.ok(["corpus", "small"]))).toEqual(["Fact 2", "Fact 3", "Tiny in one line"]);
  expect(statements(p.ok(["corpus", "big"]))).toEqual(["Fact 4", "Fact 5", "Fact 6", "Small in one line"]);
  expect(ids.small).toBeDefined();
});

test("superseding the inner digest with a chore puts its nodes back in the outer one", () => {
  const { p, ids } = partitioned();
  p.commit("small is read as part of big again", "--chore", "--supersedes", ids.small!);
  expect(statements(p.ok(["context"]))).toEqual(["Big, partitioned"]);
  expect(p.ok(["status"]).corpora.stale).toEqual(["big"]);
  p.commit("Big, whole again", "--digest-of", "big", "--supersedes", ids.big!);
  expect(p.ok(["corpus"]).corpora.map((c: any) => [c.name, c.nodes])).toEqual([["big", 6]]);
  expect(statements(p.ok(["corpus", "big"]))).toEqual(["Fact 1", "Fact 2", "Fact 3", "Fact 4", "Fact 5", "Fact 6"]);
  expect(p.ok(["status"]).corpora.stale).toEqual([]);
});

test("a digest that moves place draws a notice, never a refusal", () => {
  const { p, ids } = threeLevels();
  const r = p.ok(["commit", "-m", "Syncing, moved", "--digest-of", "sync", "--supersedes", ids.d!]);
  expect(r.warnings).toEqual([`${ids.d} lived in infra; this digest is in the top`]);
});

test("commit refuses a loop of corpora, a take from another path, and options that do not go together", () => {
  const { p, ids } = threeLevels();
  const loop = p.run(["commit", "-m", "Infra, inside sync", "--digest-of", "infra", "--corpus", "sync", "--supersedes", ids.infra!]);
  expect(loop.code).toBe(1);
  expect(loop.json.error.reason).toContain("under itself");
  const self = p.run(["commit", "-m", "Storage, inside storage", "--digest-of", "storage", "--corpus", "storage"]);
  expect(self.json.error.reason).toContain("under itself");
  const top = p.run(["commit", "-m", "The top, inside sync", "--digest", "--corpus", "sync", "--supersedes", ids.top!]);
  expect(top.json.error.reason).toContain("under itself");

  expect(p.run(["commit", "-m", "x", "--take", ids.s1!]).json.error.reason).toContain("only the digest of a corpus takes nodes");
  expect(p.run(["commit", "-m", "x", "--digest", "--digest-of", "sync"]).code).toBe(1);
  expect(p.run(["commit", "-m", "x", "--digest-of", "new", "--chore"]).code).toBe(1);
  expect(p.run(["commit", "-m", "x", "--corpus", "two words"]).json.error.reason).toContain("not a valid corpus name");
  expect(p.run(["commit", "-m", "x", "--confirm", ids.s1!]).json.error.reason).toContain("not a current digest");

  p.ok(["branch", "side", ids.root!]);
  p.ok(["checkout", "side"]);
  const away = p.run(["commit", "-m", "Side digest", "--digest-of", "sync", "--take", ids.s1!]);
  expect(away.code).toBe(1);
  expect(away.json.error.reason).toContain("is not on this path");
});

test("a merge with a digest of the same corpus on both sides is refused until one is superseded", () => {
  const p = gaggleProject();
  const root = p.commit("Root idea");
  const s1 = p.commit("Push writes one git branch");
  p.ok(["branch", "side"]);
  p.ok(["checkout", "main"]);
  const ours = p.commit("Syncing, as main sees it", "--digest-of", "sync", "--take", s1);
  p.ok(["checkout", "side"]);
  const s2 = p.commit("Pull never moves a local pointer");
  const theirs = p.commit("Syncing, as side sees it", "--digest-of", "sync", "--take", s1, "--take", s2);
  p.ok(["checkout", "main"]);
  p.ok(["merge", "side"]);
  const refused = p.run(["commit", "-m", "Merge side", "--keep-rest"]);
  expect(refused.code).toBe(1);
  expect(refused.json.error.reason).toContain("sync would have two digests in the top");
  p.ok(["commit", "-m", "Merge side", "--keep-rest", "--supersedes", theirs]);
  const ctx = p.ok(["context"]);
  // The digest left is stale: side's node joined sync after it was written.
  expect(statements(ctx)).toEqual(["Root idea", "Syncing, as main sees it", "Pull never moves a local pointer", "Merge side"]);
  expect(ctx.nodes[1].digest).toEqual({ nodes: 2, stale: true, joined: [s2], superseded: [] });
  expect(root && ours).toBeTruthy();
});

test("the merge node can itself be the new digest of both sides", () => {
  const p = gaggleProject();
  const s1 = p.commit("Push writes one git branch");
  p.ok(["branch", "side"]);
  p.ok(["checkout", "main"]);
  const ours = p.commit("Syncing, as main sees it", "--digest-of", "sync", "--take", s1);
  p.ok(["checkout", "side"]);
  const theirs = p.commit("Syncing, as side sees it", "--digest-of", "sync", "--take", s1);
  p.ok(["checkout", "main"]);
  p.ok(["merge", "side"]);
  p.ok(["commit", "-m", "Syncing, as both see it", "--digest-of", "sync", "--supersedes", ours, "--supersedes", theirs]);
  expect(statements(p.ok(["context"]))).toEqual(["Syncing, as both see it"]);
  expect(p.ok(["status"]).corpora.stale).toEqual([]);
});

test("cherry-pick copies a digest as a plain statement and says so", () => {
  const { p, ids } = withSync();
  p.ok(["branch", "side", ids.root!]);
  p.ok(["checkout", "side"]);
  const r = p.ok(["cherry-pick", ids.d!]);
  expect(r.node.digestOf).toBeUndefined();
  expect(r.node.body).toBe("The full account. [s1 s2]");
  expect(r.warnings[0]).toContain("copied as a plain statement");
  expect(p.ok(["status"]).corpora.digests).toBe(0);
});

test("superseding a digest with a plain node unfolds its corpus for good", () => {
  const { p, ids } = withSync();
  p.commit("sync is read in full again", "--chore", "--supersedes", ids.d!);
  expect(statements(p.ok(["context"]))).toEqual([
    "Root idea",
    "Push writes one git branch",
    "Pull never moves a local pointer",
    "Nodes never change",
  ]);
});

test("corpus lists each corpus in text, and a second worktree sees the same folds", () => {
  const { p, ids } = withSync();
  p.commit("Merges are manual", "--corpus", "merge");
  const text = p.ok(["corpus"], { text: true });
  expect(text).toContain("merge  1 node  no digest");
  expect(text).toContain(`sync  2 nodes  digest ${ids.d}  under the top`);
  expect(text).toContain("(the top)  2 naked nodes  no digest");
  expect(p.run(["corpus", "nope"]).code).toBe(1);

  const other = `${p.dir}-wt`;
  sh(p.dir, ["git", "worktree", "add", "-q", other, "-b", "wt"]);
  p.ok(["init"], { cwd: other });
  p.ok(["checkout", "main"], { cwd: other });
  expect(statements(p.ok(["context"], { cwd: other }))).toEqual(statements(p.ok(["context"])));
});

test("a plain statement that supersedes a digest is refused while nodes under it would come back", () => {
  let { p, ids } = withSync();
  const refused = p.run(["commit", "-m", "Push writes two git branches", "--supersedes", ids.d!]);
  expect(refused.code).toBe(1);
  expect(refused.json.error.reason).toContain(`${ids.d} is the digest of sync`);
  expect(refused.json.error.reason).toContain("2 nodes");
  expect(refused.json.error.hint).toContain("gaggle corpus sync");
  expect(refused.json.error.hint).toContain("--unfold");
  // Nothing was recorded, and the digest still stands.
  expect(statements(p.ok(["context"]))).not.toContain("Push writes two git branches");
  expect(statements(p.ok(["context"]))).toContain("Syncing goes through one git branch");
  // Superseding the node under the digest is the way.
  expect(p.ok(["commit", "-m", "Push writes two git branches", "--supersedes", ids.s1!]).warnings).toEqual([]);

  // A new digest and a chore supersede a digest for reasons of their own.
  ({ p, ids } = withSync());
  const d2 = p.ok(["commit", "-m", "Syncing, again", "--digest-of", "sync", "--supersedes", ids.d!]);
  expect(d2.warnings).toEqual([]);
  // The digest that was replaced is no longer current, so superseding it again hides nothing.
  p.ok(["commit", "-m", "An unrelated statement", "--supersedes", ids.d!]);
  expect(p.ok(["commit", "--chore", "-m", "sync is read in full again", "--supersedes", d2.node.id]).warnings).toEqual([]);
});

test("a statement that supersedes a digest and every node under it drops the corpus", () => {
  const { p, ids } = withSync();
  const partly = p.run(["commit", "-m", "Syncing is removed", "--supersedes", ids.d!, "--supersedes", ids.s1!]);
  expect(partly.json.error.reason).toContain("1 node under it");
  p.ok(["commit", "-m", "Syncing is removed", "--supersedes", ids.d!, "--supersedes", ids.s1!, "--supersedes", ids.s2!]);
  expect(statements(p.ok(["context"]))).toEqual(["Root idea", "Nodes never change", "Syncing is removed"]);
});

test("--unfold lets a plain statement supersede a digest and brings its nodes back", () => {
  const { p, ids } = withSync();
  const out = p.ok(["commit", "-m", "A different decision", "--supersedes", ids.d!, "--unfold"]);
  expect(out.node.supersedes).toEqual([ids.d]);
  expect(statements(p.ok(["context"]))).toEqual([
    "Root idea",
    "Push writes one git branch",
    "Pull never moves a local pointer",
    "Nodes never change",
    "A different decision",
  ]);
  // The flag means nothing anywhere else.
  for (const args of [[], ["--supersedes", ids.other!], ["--chore"]]) {
    const r = p.run(["commit", "-m", "Some statement", "--unfold", ...args]);
    expect(r.code).toBe(1);
    expect(r.json.error.hint).toBe("leave out --unfold");
  }
});
