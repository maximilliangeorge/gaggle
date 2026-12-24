import { expect, test } from "bun:test";
import { resolve } from "node:path";
import { GIT_ENV, gaggleProject, type Project } from "../helpers";

// main: r1 → m1 → m2(chore) → m3 (supersedes m1); idea branches from r1: i1 → i2
function twoDirections(): { p: Project; ids: Record<string, string> } {
  const p = gaggleProject();
  const ids: Record<string, string> = {};
  ids.r1 = p.commit("Root idea", "--body", "Why we start here.", "--label", "base");
  ids.m1 = p.commit("Main says yes", "--body", "Long reasoning for yes.");
  ids.m2 = p.commit("fix wording", "--chore");
  ids.m3 = p.commit("Main says yes, with a limit", "--supersedes", ids.m1, "--body", "The limit matters.", "--author", "claude with Max");
  p.ok(["branch", "idea", ids.r1]);
  p.ok(["checkout", "idea"]);
  ids.i1 = p.commit("Idea says no", "--body", "Contrary reasoning about limits.");
  ids.i2 = p.commit("Idea refines no", "--label", "risky");
  p.ok(["checkout", "main"]);
  return { p, ids };
}

const statements = (out: any) => out.nodes.map((n: any) => n.statement);

test("context gives the head's path in order, minus superseded nodes and chores, with bodies", () => {
  const { p } = twoDirections();
  const ctx = p.ok(["context"]);
  expect(statements(ctx)).toEqual(["Root idea", "Main says yes, with a limit"]);
  expect(ctx.nodes.map((n: any) => n.body)).toEqual(["Why we start here.", "The limit matters."]);
  const text = p.ok(["context"], { text: true });
  expect(text).toContain("Root idea");
  expect(text).toContain("  Why we start here.");
  expect(text).not.toContain("Idea says no");
});

test("context --brief gives statements only; --expand gives bodies from a node on", () => {
  const { p, ids } = twoDirections();
  const brief = p.ok(["context", "--brief"]);
  expect(brief.nodes.every((n: any) => n.body === undefined)).toBe(true);
  const exp = p.ok(["context", "--expand", ids.m3!]);
  expect(exp.nodes.map((n: any) => n.body ?? null)).toEqual([null, "The limit matters."]);
});

test("context looks at another branch only when asked, and can borrow named nodes", () => {
  const { p, ids } = twoDirections();
  expect(statements(p.ok(["context", "idea"]))).toEqual(["Root idea", "Idea says no", "Idea refines no"]);
  const all = statements(p.ok(["context", "--all"]));
  expect(all).toContain("Idea says no");
  expect(all).toContain("Main says yes, with a limit");
  expect(all).not.toContain("Main says yes");
  const withOne = p.ok(["context", "--with", ids.i1!]);
  expect(statements(withOne)).toEqual(["Root idea", "Main says yes, with a limit"]);
  expect(withOne.with.map((n: any) => n.statement)).toEqual(["Idea says no"]);
});

test("log lists the path newest first and filters by label, author, date and --since", () => {
  const { p, ids } = twoDirections();
  const log = p.ok(["log"]);
  expect(statements(log)).toEqual(["Main says yes, with a limit", "fix wording", "Main says yes", "Root idea"]);
  expect(log.nodes[1].chore).toBe(true);
  expect(log.nodes[2].supersededBy).toBe(ids.m3);
  expect(statements(p.ok(["log", "--label", "base"]))).toEqual(["Root idea"]);
  expect(statements(p.ok(["log", "--author", "max"]))).toEqual(["Main says yes, with a limit"]);
  expect(statements(p.ok(["log", "--since", ids.m1!]))).toEqual(["Main says yes, with a limit", "fix wording"]);
  expect(statements(p.ok(["log", "--since", ids.m1!, "--no-chores"]))).toEqual(["Main says yes, with a limit"]);
  expect(statements(p.ok(["log", "--after", "2027-01-01"]))).toEqual([]);
  expect(statements(p.ok(["log", "--before", "2027-01-01"]))).toHaveLength(4);
  expect(statements(p.ok(["log", "idea", "--label", "risky"]))).toEqual(["Idea refines no"]);
  const text = p.ok(["log"], { text: true }).trim().split("\n");
  expect(text).toHaveLength(4);
  expect(text[1]).toContain("chore");
});

test("show prints nodes in full, from any branch", () => {
  const { p, ids } = twoDirections();
  const out = p.ok(["show", ids.m1!, ids.i1!]);
  expect(out.nodes.map((n: any) => [n.statement, n.body, n.supersededBy ?? null])).toEqual([
    ["Main says yes", "Long reasoning for yes.", ids.m3],
    ["Idea says no", "Contrary reasoning about limits.", null],
  ]);
  const text = p.ok(["show", ids.m3!], { text: true });
  expect(text).toContain(`supersedes ${ids.m1}`);
  expect(text).toContain("The limit matters.");
});

test("grep takes -i and \\| as agents type them for the usual grep", () => {
  const p = gaggleProject();
  p.commit("Pull never moves a local pointer");
  p.commit("Refunds go to the card", "--body", "Cash is not kept.\nNothing else.");
  p.commit("Names are at most 40 characters");
  // Case never mattered, so -i changes nothing.
  expect(p.ok(["grep", "-i", "PULL"]).nodes).toEqual(p.ok(["grep", "pull"]).nodes);
  const either = p.ok(["grep", "-i", "pointer\\|cash"]);
  expect(statements(either).sort()).toEqual(["Pull never moves a local pointer", "Refunds go to the card"]);
  expect(either.nodes.flatMap((n: any) => n.matchingLines)).toEqual(["Cash is not kept."]);
  // An empty side would match every node.
  expect(statements(p.ok(["grep", "cash\\|"]))).toEqual(["Refunds go to the card"]);
  expect(p.run(["grep", "\\|"]).code).not.toBe(0);
  // Everything else is still plain text.
  p.commit("Usage is <a|b>, not a.b");
  expect(statements(p.ok(["grep", "a|b"]))).toEqual(["Usage is <a|b>, not a.b"]);
  expect(statements(p.ok(["grep", "a.b"]))).toEqual(["Usage is <a|b>, not a.b"]);
});

test("grep finds statements and bodies on the path, or everywhere with --all", () => {
  const { p } = twoDirections();
  expect(statements(p.ok(["grep", "limit"]))).toEqual(["Main says yes, with a limit"]);
  expect(statements(p.ok(["grep", "LIMIT", "--all"])).sort()).toEqual(["Idea says no", "Main says yes, with a limit"]);
  expect(p.ok(["grep", "contrary", "idea"]).nodes[0].matchingLines).toEqual(["Contrary reasoning about limits."]);
});

test("diff lists statements on one side but not the other", () => {
  const { p } = twoDirections();
  const d = p.ok(["diff", "main", "idea"]);
  expect(d.a.name).toBe("main");
  expect(statements(d.a)).toEqual(["Main says yes, with a limit"]);
  expect(statements(d.b)).toEqual(["Idea says no", "Idea refines no"]);
});

test("refs lists nodes that reference a file", () => {
  const p = gaggleProject();
  p.write("spec.txt", "s\n");
  p.codeCommit();
  p.commit("no ref");
  const a = p.commit("uses spec", "--ref", "spec.txt");
  const out = p.ok(["refs", "spec.txt"]);
  expect(out.nodes.map((n: any) => n.id)).toEqual([a]);
  expect(out.nodes[0].refs[0].target).toBe("spec.txt");
});

test("cherry-pick copies a node from another branch and says when document edits were left behind", () => {
  const p = gaggleProject();
  p.commit("root");
  p.ok(["branch", "other"]);
  p.doc("o.md", "from other\n");
  const src = p.commit("Good idea from other", "--body", "Details.", "--ref", "README.md", "--label", "theirs");
  p.ok(["checkout", "main"]);
  const out = p.ok(["cherry-pick", src]);
  expect(out.from).toBe(src);
  expect(out.documentsNotCopied).toEqual(["o.md"]);
  expect(out.warnings[0]).toContain("not copied");
  expect(p.exists(".gaggle/files/o.md")).toBe(false);
  const copy = p.ok(["show", out.node.id]).nodes[0];
  expect([copy.statement, copy.body, copy.from, copy.refs[0].target]).toEqual(["Good idea from other", "Details.", src, "README.md"]);
  expect(copy.labels).toEqual(["theirs"]);
  expect(statements(p.ok(["context", "--brief"]))).toEqual(["root", "Good idea from other"]);
});

test("an undecided statement is still undecided after a cherry-pick", () => {
  const p = gaggleProject();
  p.commit("root");
  p.ok(["branch", "other"]);
  const src = p.commit("Drift is listed by file", "--label", "open", "--label", "drift");
  p.ok(["checkout", "main"]);
  const copy = p.ok(["cherry-pick", src]).node;
  expect(copy.labels).toEqual(["open", "drift"]);
  expect(p.ok(["status"]).open).toBe(1);
  expect(p.ok(["context", "--label", "open"]).nodes.map((n: any) => n.id)).toEqual([copy.id]);
});

test("a cherry-picked statement about a convention is found by its label, with a warning that the file was left behind", () => {
  const p = gaggleProject();
  p.doc("conventions.md", "One fact per statement.\n");
  p.commit("Add gaggle's default conventions", "--chore");
  p.ok(["branch", "other"]);
  p.doc("conventions.md", "Several facts per statement.\n");
  const src = p.commit("A statement may hold several facts", "--label", "conventions");
  p.ok(["checkout", "main"]);
  const out = p.ok(["cherry-pick", src]);
  expect(p.ok(["log", "--label", "conventions"]).nodes.map((n: any) => n.id)).toEqual([out.node.id]);
  expect(out.documentsNotCopied).toEqual(["conventions.md"]);
  expect(out.warnings[0]).toContain("make them by hand");
  expect(p.doc("conventions.md")).toBe("One fact per statement.\n");
});

test("output longer than a pipe's buffer reaches a slow reader whole", () => {
  const p = gaggleProject();
  // Several nodes make the length, since Linux takes at most 128 KiB in one argument.
  const bodies = ["a", "b", "c", "d"].map((c) => c.repeat(60_000));
  const ids = bodies.map((body, i) => p.commit(`Long node ${i + 1}`, "--body", body));
  const main = resolve(import.meta.dir, "../../src/main.ts");
  const r = Bun.spawnSync(["sh", "-c", `bun "${main}" show ${ids.join(" ")} --json | (sleep 1; cat)`], {
    cwd: p.dir,
    env: { ...process.env, ...GIT_ENV, GAGGLE_NO_UPDATE_CHECK: "1" },
  });
  // A pipe holds 64 KiB by default on Linux and macOS.
  expect(r.stdout.length).toBeGreaterThan(3 * 64 * 1024);
  expect(JSON.parse(r.stdout.toString()).nodes.map((n: any) => n.body)).toEqual(bodies);
});

test("context and log can be narrowed to labels, or leave labels out", () => {
  const p = gaggleProject();
  const a = p.commit("The architecture", "--label", "design");
  const b = p.commit("A value in a config file", "--label", "detail");
  const c = p.commit("An open question", "--label", "open", "--label", "design");
  const d = p.commit("No label at all");
  const ids = (args: string[]) => p.ok(args).nodes.map((n: any) => n.id);
  expect(ids(["context", "--label", "design"])).toEqual([a, c]);
  expect(ids(["context", "--label", "detail", "--label", "open"])).toEqual([b, c]);
  expect(ids(["context", "--without-label", "detail"])).toEqual([a, c, d]);
  expect(ids(["context", "--label", "design", "--without-label", "open"])).toEqual([a]);
  expect(ids(["log", "--without-label", "detail", "--without-label", "open"])).toEqual([d, a]);
  expect(p.ok(["context", "--brief", "--without-label", "detail"], { text: true })).not.toContain("config file");
});

test("commands that do not load references leave them out instead of showing none", () => {
  const p = gaggleProject();
  p.commit("Rests on the readme", "--ref", "README.md");
  expect("refs" in p.ok(["log"]).nodes[0]).toBe(false);
  expect("refs" in p.ok(["context", "--brief"]).nodes[0]).toBe(false);
  expect("refs" in p.ok(["status"]).head).toBe(false);
  expect(p.ok(["context"]).nodes[0].refs).toHaveLength(1);
  expect(p.ok(["show"]).nodes[0].refs).toHaveLength(1);
});
