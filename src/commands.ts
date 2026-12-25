// The commands. Each returns plain data; render.ts turns it into text or JSON.
import { App } from "./app";
import { Refusal, refuse } from "./errors";
import { Graph, TOP, isUrl, type Corpora, type DigestInfo, type DocList, type Node, type Ref } from "./graph";
import type { GraphFiles } from "./kind/types";
import { hunks, lineDiff } from "./linediff";
import type { DocChange } from "./worktree";

// Views: what commands hand to the renderer --------------------------------

export type RefView = {
  target: string;
  url?: boolean;
  pin?: string;
  dirty?: boolean;
  // The saved copy of what was read, for a file that had uncommitted changes.
  content?: string;
  drift?: { to: string; added: number | null; removed: number | null; diff?: string };
};

export type NodeView = {
  id: string;
  fullId: string;
  statement: string;
  body?: string;
  parents: string[];
  supersedes: string[];
  supersededBy?: string;
  chore: boolean;
  from?: string;
  labels: string[];
  author: string;
  date: string;
  code?: { branch: string | null; commit: string };
  // Absent where a command does not load references.
  refs?: RefView[];
  documents?: string[];
  // The four below are present only when set.
  corpora?: string[];
  // On a digest: the corpus it stands for, null for the digest of the top.
  digestOf?: string | null;
  takes?: string[];
  confirms?: string;
  // On a current digest, where the command worked it out.
  digest?: DigestView;
};

export type DigestView = {
  nodes: number;
  stale: boolean;
  joined: string[];
  superseded: string[];
};

const place = (c: string) => (c === TOP ? "the top" : c);

function digestView(g: Graph, d: DigestInfo): DigestView {
  return {
    nodes: d.nodes,
    stale: d.stale,
    joined: d.joined.map((n) => g.short(n.id)),
    superseded: d.superseded.map((n) => g.short(n.id)),
  };
}

// The version of a file a reference holds: the pinned commit, and the content
// that was read when the file had uncommitted changes.
// For a working document the code commit says nothing, so only the content counts.
const version = (app: App, r: Ref) => (app.docPath(r.target) !== undefined ? `doc ${r.content ?? ""}` : `${r.pin} ${r.content ?? ""}`);

// References settled by a later node on these nodes' path: a chore that
// references the same file at another version, which is how a drift review
// confirms the statements resting on a file. A later statement that rests on
// the file for its own reasons settles nothing: nobody read the earlier
// statements against the change. Keys are `<node id> <target>`.
function settledRefs(app: App, nodes: Node[]): Set<string> {
  const settled = new Set<string>();
  const latest = new Map<string, string>(); // target → version of the latest reference so far
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]!;
    for (const r of n.refs) {
      if (r.pin === undefined) continue;
      const later = latest.get(r.target);
      if (later !== undefined && later !== version(app, r)) settled.add(`${n.id} ${r.target}`);
    }
    if (!n.chore) continue;
    for (const r of n.refs) if (r.pin !== undefined && !latest.has(r.target)) latest.set(r.target, version(app, r));
  }
  return settled;
}

function refView(app: App, n: Node, r: Ref, settled: Set<string>): RefView {
  if (r.pin === undefined) return { target: r.target, url: true };
  const v: RefView = { target: r.target, pin: r.pin };
  if (r.dirty) v.dirty = true;
  if (r.content) v.content = r.content;
  if (!settled.has(`${n.id} ${r.target}`)) {
    const d = app.drift(r);
    if (d) v.drift = d;
  }
  return v;
}

type ViewOpts = {
  body?: boolean;
  refs?: boolean;
  supersededBy?: Map<string, string>;
  documents?: boolean;
  // References that a later node has settled; they print without drift.
  settled?: Set<string>;
  // Corpora on the path the command looks at.
  corp?: Corpora;
};

// The corpora renamed on the head's path, for views that do not work out the
// corpora themselves: a node keeps the name it was committed with.
const renameCache = new WeakMap<App, { head: string | undefined; map: Map<string, string> }>();
function renames(app: App): Map<string, string> {
  const head = app.wt.head();
  let c = renameCache.get(app);
  if (!c || c.head !== head) renameCache.set(app, (c = { head, map: app.graph.renames(app.graph.path(head)) }));
  return c.map;
}

function view(app: App, n: Node, o: ViewOpts = {}): NodeView {
  const g = app.graph;
  const v: NodeView = {
    id: g.short(n.id),
    fullId: n.id,
    statement: n.statement,
    parents: n.parents.map((p) => g.short(p)),
    supersedes: n.supersedes.map((s) => g.short(s)),
    chore: n.chore,
    labels: n.labels,
    author: n.author,
    date: n.date,
  };
  if (o.body !== false && n.body) v.body = n.body;
  const by = o.supersededBy?.get(n.id);
  if (by) v.supersededBy = g.short(by);
  if (n.from) v.from = g.short(n.from);
  if (n.code) v.code = n.code;
  if (o.refs !== false) v.refs = n.refs.map((r) => refView(app, n, r, o.settled ?? new Set()));
  if (o.documents) v.documents = [...g.docList(n).keys()];
  const now = (c: string) => (o.corp?.renamed ?? renames(app)).get(c) ?? c;
  const corpora = o.corp?.of.get(n.id) ?? [...new Set(n.corpora.map(now))];
  if (corpora.length) v.corpora = corpora;
  if (n.digest !== undefined) {
    v.digestOf = n.digest === TOP ? null : now(n.digest);
    if (n.takes.length) v.takes = n.takes.map((t) => g.short(t));
    const d = o.corp?.digests.find((x) => x.node.id === n.id);
    if (d) v.digest = digestView(g, d);
  }
  if (n.confirms) v.confirms = g.short(n.confirms);
  return v;
}

// Setting up and syncing ---------------------------------------------------

export type Ask = (question: string) => Promise<boolean>;

export type ImportSummary = {
  remote: string;
  newNodes: number;
  created: string[];
  fastForwarded: string[];
  keptLocal: string[];
  diverged: { name: string; local: string; remote: string }[];
  notRecreated: string[];
};

function importGraph(app: App, remote: string, files: GraphFiles): ImportSummary {
  const { store } = app;
  const known = new Set(store.nodeIds());
  const { newNodes, branches } = store.importFiles(files);
  const summary: ImportSummary = {
    remote,
    newNodes: newNodes.length,
    created: [],
    fastForwarded: [],
    keptLocal: [],
    diverged: [],
    notRecreated: [],
  };
  // A fresh graph, so the new nodes are seen.
  const graph = new Graph(store);
  for (const [name, tip] of branches) {
    if (tip !== "" && !store.hasNode(tip)) continue;
    const local = store.getBranch(name);
    if (local === undefined) {
      // A branch whose tip this graph already had was most likely deleted here.
      if (tip !== "" && known.has(tip)) summary.notRecreated.push(name);
      else if (store.casBranch(name, undefined, tip)) summary.created.push(name);
    } else if (local === tip || tip === "") {
      continue;
    } else if (local === "" || graph.ancestors(tip).has(local)) {
      if (store.casBranch(name, local, tip)) summary.fastForwarded.push(name);
    } else if (graph.ancestors(local).has(tip)) {
      summary.keptLocal.push(name);
    } else {
      summary.diverged.push({ name, local: graph.short(local), remote: graph.short(tip) });
    }
  }
  return summary;
}

export async function init(cwd: string, env: Record<string, string | undefined>, o: { empty?: boolean }, ask: Ask | null) {
  const app = App.detect(cwd, env);
  const { kind, store, wt } = app;
  if (store.exists()) {
    kind.hideWorktreeDir();
    const worktreeCreated = !wt.exists();
    if (worktreeCreated) wt.create();
    return { type: "init" as const, already: true, worktreeCreated, branch: wt.branch() ?? null, store: store.dir };
  }

  const remote = kind.defaultRemote();
  if (remote && !o.empty) {
    const files = kind.fetchGraph(remote);
    if (files) {
      const nodes = [...files.keys()].filter((f) => f.startsWith("nodes/")).length;
      const branches = [...files.keys()].filter((f) => f.startsWith("branches/")).length;
      const question = `${remote} has a context history: ${nodes} nodes, ${branches} branches. Pull it?`;
      const pull = ask ? await ask(question) : true;
      if (pull) {
        store.create();
        const summary = importGraph(app, remote, files);
        if (!store.hasBranch("main") && store.branchNames().length === 0) store.casBranch("main", undefined, "");
        kind.hideWorktreeDir();
        wt.create();
        return {
          type: "init" as const,
          pulled: { remote, nodes, branches, asked: ask !== null },
          summary,
          branch: wt.branch() ?? null,
          store: store.dir,
          hint: ask ? undefined : `started from ${remote}'s context history; run gaggle init --empty in a fresh clone to start a new one instead`,
        };
      }
    }
  }

  store.create();
  store.casBranch("main", undefined, "");
  kind.hideWorktreeDir();
  wt.create();
  return { type: "init" as const, branch: "main", store: store.dir };
}

export function push(app: App, remoteArg: string | undefined) {
  const remote = remoteArg ?? app.kind.defaultRemote();
  if (!remote) refuse("this project has no remote", "git remote add origin <url>");
  const { documents, copies } = objectsByUse(app);
  // Only what the documents need is sent. Anything else in the store is a copy
  // of a project file, which may be private or was never meant to be recorded.
  const stay = app.kind.pushGraph(remote, new Set(app.store.objectIds().filter((id) => !documents.has(id))));
  // The files whose change another clone cannot show: git has no such version.
  const unrecorded = new Set([...copies].filter(([id, path]) => stay.has(id) && !app.kind.recorded(path, id)).map(([, path]) => path));
  return {
    type: "push" as const,
    remote,
    nodes: app.store.nodeIds().length,
    branches: app.store.branchNames().length,
    keptHere: [...unrecorded].sort(),
  };
}

// The stored objects the working documents are made of, and the copies of
// project files (object → path) kept for references to uncommitted changes.
function objectsByUse(app: App) {
  const documents = new Set<string>();
  const copies = new Map<string, string>();
  for (const id of app.store.nodeIds()) {
    const n = app.graph.node(id);
    if (n.documents) {
      documents.add(n.documents);
      for (const version of app.graph.docList(n).values()) documents.add(version);
    }
    for (const r of n.refs) {
      if (!r.content) continue;
      if (app.docPath(r.target) !== undefined) documents.add(r.content);
      else copies.set(r.content, r.target);
    }
  }
  return { documents, copies };
}

export function pull(app: App, remoteArg: string | undefined) {
  const remote = remoteArg ?? app.kind.defaultRemote();
  if (!remote) refuse("this project has no remote", "git remote add origin <url>");
  const files = app.kind.fetchGraph(remote);
  if (!files) refuse(`${remote} has no context history`, `gaggle push ${remote}`);
  const summary = importGraph(app, remote, files);
  // A worktree on a branch that was fast-forwarded follows it if it has no edits.
  const branch = app.wt.branch();
  let headMoved = false;
  if (branch && summary.fastForwarded.includes(branch) && !app.wt.mergeState()) {
    const changes = app.wt.changes(app.headDocs());
    if (changes.length === 0) {
      const tip = app.store.getBranch(branch)!;
      app.wt.setHead(tip, branch);
      app.wt.swap(app.graph.docList(app.graph.node(tip)));
      headMoved = true;
    }
  }
  return { type: "pull" as const, ...summary, headMoved };
}

// Labels as the skills use them. The CLI only counts `open` statements.
const OPEN = "open";

// Working documents that are reports, with the statements added to the path
// since each was written (null when its node cannot be found).
function reports(app: App, path: Node[]) {
  return app.wt.reports().map((b) => {
    let at: string | undefined;
    try {
      at = app.graph.resolveNode(b.node);
    } catch {}
    if (!at) return { path: b.path, at: b.node, since: null };
    const covered = app.graph.ancestors(at);
    return { path: b.path, at: b.node, since: path.filter((n) => !n.chore && !covered.has(n.id)).length };
  });
}

export function status(app: App) {
  const head = app.headNode();
  const path = app.graph.path(head?.id);
  const sup = app.graph.supersededBy(path);
  const ctx = app.graph.context(path);
  const corp = app.graph.corpora(path);
  const naked = ctx.filter((n) => !corp.of.has(n.id) && n.digest === undefined);
  const drifted = driftEntries(app, path);
  const code = app.kind.code();
  // Code commits made since the head node: work that the path may not record.
  const since = head?.code && code && head.code.commit !== code.commit ? app.kind.commitsSince(head.code.commit) : null;
  const merge = app.wt.mergeState();
  const pushed = app.kind.pushedNodeIds();
  const all = app.store.nodeIds();
  const branch = app.wt.branch();
  const tip = branch ? app.store.getBranch(branch) || undefined : undefined;
  return {
    type: "status" as const,
    // The folder whose graph this is, so an agent working across two
    // repositories can see which graph it is reading.
    project: app.kind.root,
    branch: branch ?? null,
    // Set when the branch has moved on under this worktree (another worktree or a pull).
    branchTip: tip && tip !== head?.id ? app.graph.short(tip) : null,
    head: head ? view(app, head, { body: false, refs: false, supersededBy: sup }) : null,
    documents: app.wt.changes(app.headDocs()),
    code,
    // Set when this worktree sits across two pairs: the code branch has a
    // graph branch of its own name, the graph branch has a code branch of its
    // own name, and the two names differ. Pairing is a convention, so a
    // branch of either kind with no namesake says nothing.
    pairedBranch:
      branch && code?.branch && code.branch !== branch && app.store.getBranch(code.branch) && app.kind.hasBranch(branch) ? code.branch : null,
    codeSince: since ? { commit: head!.code!.commit, commits: since } : null,
    drifted: drifted.length,
    driftedFiles: new Set(drifted.map((d) => d.target)).size,
    // What `context` shows; open statements are counted on the whole path.
    statements: ctx.filter((n) => !corp.hidden.has(n.id)).length,
    corpora:
      ctx.length || corp.names.length
        ? {
            digests: corp.digests.length,
            stale: corp.digests.filter((d) => d.stale).map((d) => place(d.of)),
            naked: naked.length,
            // Naked nodes made since the last tidy pass; null before the first.
            sinceTidy: app.graph.sinceTidy(path, naked),
          }
        : null,
    open: ctx.filter((n) => n.labels.includes(OPEN)).length,
    reports: reports(app, path),
    unpushed: pushed ? all.filter((id) => !pushed.has(id)).length : all.length,
    everPushed: pushed !== null,
    merge: merge
      ? { theirs: merge.theirsName, toSettle: merge.toSettle.map((id) => app.graph.short(id)) }
      : null,
    warnings: [] as string[],
  };
}

// Making nodes ---------------------------------------------------------------

type NewNode = {
  statement: string;
  body?: string;
  refs: Ref[];
  supersedes: string[];
  chore: boolean;
  labels: string[];
  author?: string;
  from?: string;
  corpora?: string[];
  digest?: string;
  takes?: string[];
  confirms?: string;
};

function checkStatement(s: string | undefined): string {
  if (s === undefined || s.trim() === "") refuse("a node needs a statement", `gaggle commit -m "<statement>"`);
  if (s.includes("\n")) refuse("the statement must be one line; put the rest in --body", `gaggle commit -m "<statement>" --body "<more>"`);
  return s.trim();
}

function oneLine(flag: string, value: string): string {
  if (value.includes("\n")) refuse(`${flag} must be one line`, "put longer text in --body");
  return value.trim();
}

// Makes a node on top of the head and moves the branch on. When another
// worktree moved the branch first, the node is kept and sits off the branch.
function makeNode(app: App, n: NewNode, documents: DocList | "head", parents2: string[] = []) {
  const { graph, store, wt } = app;
  const head = wt.head();
  let branch = wt.branch();
  if (branch && !store.hasBranch(branch)) branch = undefined;
  if (!branch) {
    const tips = store.branchNames().filter((b) => (store.getBranch(b) || undefined) === head);
    if (tips.length === 1) branch = tips[0];
    else {
      refuse(
        head ? `the head (${graph.short(head)}) is not the tip of a branch` : "the head is not on a branch",
        "gaggle branch <name>",
      );
    }
  }
  const before = app.headDocs();
  const docs = documents === "head" ? before : documents;
  const changes: DocChange[] = documents === "head" ? [] : app.wt.changes(before);
  const node = graph.add({
    parents: [...(head ? [head] : []), ...parents2],
    supersedes: n.supersedes,
    chore: n.chore,
    from: n.from,
    documents: graph.putDocList(docs),
    code: app.kind.code() ?? undefined,
    refs: n.refs,
    labels: n.labels,
    author: app.author(n.author),
    date: app.date(),
    statement: n.statement,
    body: n.body ?? "",
    corpora: n.corpora ?? [],
    digest: n.digest,
    takes: n.takes ?? [],
    confirms: n.confirms,
  });
  const warnings: string[] = [];
  const moved = store.casBranch(branch!, head ?? "", node.id);
  if (moved) wt.setHead(node.id, branch);
  else {
    wt.setHead(node.id, undefined);
    const tip = store.getBranch(branch!);
    warnings.push(
      `${branch} moved to ${tip ? graph.short(tip) : "another node"} while you worked; your node ${graph.short(node.id)} is saved but sits off the branch. ` +
        `Run gaggle branch <name> to keep going from it, then gaggle merge ${branch} to bring the two together.`,
    );
  }
  return { node, branch: moved ? branch! : null, onBranch: moved, changes, warnings };
}

function resolveRefs(app: App, inputs: string[], warnings: string[]): Ref[] {
  return inputs.map((input) => {
    if (isUrl(input)) return { target: input };
    const path = app.projectPath(input);
    const pin = app.kind.pin(path);
    const doc = app.docPath(path);
    if (doc !== undefined && app.fileExists(path)) {
      // A working document: git does not hold it, so the reference keeps the
      // version this node saves, and drift is checked against that.
      const read = app.readFile(path);
      if (!read) refuse(`${path} is a folder of working documents, or a document too large to pin`, "reference one document, as in --ref .gaggle/files/design.md");
      return { target: path, pin: pin.pin, content: app.store.putObject(read) };
    }
    if (!app.fileExists(path)) {
      // A file that nodes rest on and that is gone: one more reference, pinned
      // to a version of the project without it, settles the earlier ones.
      const known = app.wt.head() !== undefined && app.graph.path(app.wt.head()!).some((n) => n.refs.some((r) => r.target === path));
      if (!known) refuse(`no such file: ${input}`, "check the path, relative to the current folder");
      if (doc !== undefined) return { target: path, pin: pin.pin };
      if (pin.dirty) refuse(`${path} is deleted, but the deletion is not committed in the project yet`, "commit the deletion, then run this again");
      return { target: path, pin: pin.pin };
    }
    if (!pin.dirty) return { target: path, pin: pin.pin };
    // No code commit holds what was read, so a copy is kept and drift is
    // checked against that. A folder or a very large file has no copy.
    const read = app.readFile(path);
    if (read) return { target: path, pin: pin.pin, dirty: true, content: app.store.putObject(read) };
    if (pin.untracked) {
      warnings.push(
        `${path} is not tracked by git: the reference is marked dirty and no code commit holds it, so drift cannot be checked until it is committed`,
      );
    } else {
      warnings.push(`${path} has uncommitted changes: the reference is pinned to ${pin.pin.slice(0, 7)} and marked dirty`);
    }
    return { target: path, pin: pin.pin, dirty: true };
  });
}

export type CommitOpts = {
  message?: string;
  body?: string;
  ref?: string[];
  supersedes?: string[];
  chore?: boolean;
  label?: string[];
  author?: string;
  keep?: string[];
  "keep-rest"?: boolean;
  corpus?: string[];
  "digest-of"?: string;
  digest?: boolean;
  take?: string[];
  confirm?: string;
  unfold?: boolean;
  reopen?: string;
};

function corpusName(name: string): string {
  if (!/^[A-Za-z0-9_-]+$/.test(name)) refuse(`${JSON.stringify(name)} is not a valid corpus name`, "use one word of letters, digits, - and _");
  return name;
}

// The corpus and digest lines of a new node, checked against the nodes it
// will sit on: `parents` are the head and, in a merge, the other side.
function corpusLines(app: App, o: CommitOpts, supersedes: string[], parents: string[], warnings: string[]) {
  const g = app.graph;
  let corpora = [...new Set((o.corpus ?? []).map(corpusName))];
  if (o.digest && o["digest-of"]) refuse("--digest is the digest of the top; --digest-of names a corpus", "use one of the two");
  const digest = o.digest ? TOP : o["digest-of"] !== undefined ? corpusName(o["digest-of"]) : undefined;
  if (digest !== undefined && o.chore) refuse("a digest is a statement, not a chore", "leave out --chore");
  if (o.take?.length && (digest === undefined || digest === TOP)) {
    refuse("only the digest of a corpus takes nodes", `gaggle commit --digest-of <corpus> --take <node> -m "<statement>"`);
  }
  if (o.confirm !== undefined && (digest !== undefined || corpora.length)) {
    refuse("--confirm makes a chore of its own", `gaggle commit --confirm ${o.confirm} -m "<statement>"`);
  }
  if (digest === undefined && !corpora.length && o.confirm === undefined) return {};

  const ours = g.path(parents[0]);
  const seen = new Set(ours.map((n) => n.id));
  const nodes = [...ours];
  for (const p of parents.slice(1)) for (const n of g.path(p)) if (!seen.has(n.id)) (seen.add(n.id), nodes.push(n));
  const before = g.corpora(ours);

  const takes = [...new Set((o.take ?? []).map((t) => g.resolve(t).id))];
  for (const t of takes) if (!seen.has(t)) refuse(`${g.short(t)} is not on this path, so a digest here cannot take it`, "gaggle log");
  let confirms: string | undefined;
  if (o.confirm !== undefined) {
    confirms = g.resolve(o.confirm).id;
    if (!before.digests.some((d) => d.node.id === confirms)) {
      refuse(`${g.short(confirms)} is not a current digest on this path`, "gaggle corpus");
    }
  }

  // A digest of a corpus with another name renames it, so the corpus stays
  // where it lived unless the digest is placed somewhere on purpose.
  const plain = { id: "(new)", parents, supersedes, chore: false, corpora, digest, takes } as unknown as Node;
  const named = digest && (g.renames([...nodes, plain]).get(digest) ?? digest);
  const from = before.digests.filter((d) => named && d.of !== TOP && d.of !== named && supersedes.includes(d.node.id));
  if (from.length && !corpora.length) {
    const places = new Set(from.map((d) => d.places.filter((c) => c !== TOP && c !== named).join("\n")));
    if (places.size === 1) corpora = [...places][0]!.split("\n").filter(Boolean);
  }

  const fake = { id: "(new)", parents, supersedes, chore: !!o.chore || !!confirms, corpora, digest, takes, confirms } as Node;
  const after = g.corpora([...nodes, fake]);
  const name = (n: Node) => (n === fake ? "this one" : g.short(n.id));
  const loop = g.corpusLoop(after);
  if (loop !== undefined && g.corpusLoop(before) === undefined) {
    refuse(
      `this would put ${place(loop)} under itself: each digest would make the other stale forever`,
      "place the digest in a corpus that does not sit under its own",
    );
  }
  const known = new Set(g.digestClashes(before).map((c) => `${c.of} ${c.place}`));
  for (const c of g.digestClashes(after)) {
    if (known.has(`${c.of} ${c.place}`)) continue;
    const old = c.nodes.filter((n) => n !== fake);
    const add = `--supersedes ${g.short(old[0]!.id)}`;
    throw new Refusal(
      `${place(c.of)} would have two digests in ${place(c.place)}: ${c.nodes.map(name).join(" and ")}`,
      digest !== undefined && digest !== c.of ? `${digest} is now ${c.of}: use --digest-of ${c.of} ${add}` : `add ${add}`,
    );
  }
  if (digest !== undefined) {
    for (const d of from) warnings.push(`${d.of} is now ${named}, ${d.nodes === 1 ? "1 node" : `${d.nodes} nodes`}`);
    const mine = (after.of.get(fake.id) ?? [TOP]).map(place).sort().join(", ");
    for (const s of supersedes) {
      const old = before.digests.find((d) => d.node.id === s && (d.of === named || from.includes(d)));
      const theirs = old?.places.map(place).sort().join(", ");
      if (old && theirs !== mine) warnings.push(`${g.short(s)} lived in ${theirs}; this digest is in ${mine}`);
    }
  }
  return { corpora, digest, takes, confirms };
}

// A statement longer than this draws a notice: it probably holds several facts.
const LONG_STATEMENT = 160;
// A commit lists the statements resting on the same file up to this many;
// past it the list would be noise, and only the count is given.
const ALSO_RESTING = 5;

// The statements in the context that reference a file the new node references
// too. Listed after a commit so that a revision which forgot --supersedes is
// seen; nothing is inferred from it.
function alsoResting(app: App, node: Node) {
  const ctx = app.graph.context(app.graph.path(node.id)).filter((n) => n.id !== node.id);
  return [...new Set(node.refs.map((r) => r.target))]
    .map((target) => {
      const nodes = ctx.filter((n) => n.refs.some((r) => r.target === target));
      return {
        target,
        statements: nodes.length,
        nodes: nodes.length > ALSO_RESTING ? [] : nodes.map((n) => view(app, n, { body: false, refs: false })),
      };
    })
    .filter((f) => f.statements > 0);
}

// Up to this many statements that read alike are listed after a commit.
const ALIKE_LISTED = 5;
const COMMON = new Set("a an and are as at be but by for from has have in into is it its no not of on or so than that the their them then they this to was when which who will with always never person user".split(" "));

// The words a statement is about. Names in code, numbers and quoted values are
// left out: when a rule changes, they are the part that differs.
function subject(statement: string): Set<string> {
  const words = statement.toLowerCase().replace(/(['"`]).*?\1/g, " ").split(/[\s,.;:()/?!]+/);
  return new Set(words.filter((w) => /^\p{L}[\p{L}-]+$/u.test(w) && !COMMON.has(w)).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w)));
}

// The statements in the context that share most of their words with the new
// one, likest first. A change to a rule is often recorded beside the old one,
// which then stands on; nothing is inferred from this list.
function alike(app: App, node: Node, listed: Set<string>) {
  const ctx = app.graph.context(app.graph.path(node.id)).filter((n) => n.id !== node.id && n.digest === undefined);
  const words = new Map([node, ...ctx].map((n) => [n.id, subject(n.statement)]));
  const seen = new Map<string, number>();
  for (const w of words.values()) for (const x of w) seen.set(x, (seen.get(x) ?? 0) + 1);
  // A word that many statements hold says little about what this one is about.
  const weight = (w: Iterable<string>) => [...w].reduce((sum, x) => sum + 1 / Math.sqrt(seen.get(x)!), 0);
  const mine = words.get(node.id)!;
  return ctx
    .filter((n) => !listed.has(n.id))
    .map((n) => {
      const theirs = words.get(n.id)!;
      const both = [...mine].filter((x) => theirs.has(x));
      return { n, score: both.length < 2 ? 0 : weight(both) / Math.max(weight(mine), weight(theirs)) };
    })
    .filter((x) => x.score >= 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, ALIKE_LISTED)
    .map((x) => view(app, x.n, { body: false, refs: false }));
}

// A commit lists the open statements up to this many, newest first.
const OPEN_LISTED = 5;

// The open statements in the context, listed after a commit that superseded
// none of them, so that a result recorded without closing its proposal is
// seen; nothing is inferred from it.
function openAfter(app: App, node: Node) {
  const isOpen = (n: Node) => n.labels.includes(OPEN);
  if (node.chore || node.supersedes.some((id) => isOpen(app.graph.node(id)))) return null;
  const open = app.graph
    .context(app.graph.path(node.id))
    .filter((n) => n.id !== node.id && isOpen(n))
    .reverse();
  if (!open.length) return null;
  return { statements: open.length, nodes: open.slice(0, OPEN_LISTED).map((n) => view(app, n, { body: false, refs: false })) };
}

// An open statement takes the place of an agreed one only when the person said
// that the decision is open again. Agents that found a problem with a rule
// superseded the rule itself, which dropped it from the context. Returns the
// person's words, for the body. A chore, and a node that something on the path
// has superseded already, are not in the context, so nothing is lost with them.
function reopened(app: App, o: CommitOpts, supersedes: string[], paths: string[]): string | undefined {
  const g = app.graph;
  const gone = new Set(paths.flatMap((id) => g.path(id)).flatMap((n) => n.supersedes));
  const agreed = (o.label ?? []).includes(OPEN)
    ? supersedes.map((id) => g.node(id)).filter((n) => !n.labels.includes(OPEN) && !n.chore && !gone.has(n.id))
    : [];
  if (o.reopen === undefined) {
    if (!agreed.length) return undefined;
    const ids = agreed.map((n) => g.short(n.id));
    throw new Refusal(
      `an open statement does not replace an agreed one: ${agreed.map((n) => `${g.short(n.id)} "${n.statement}"`).join("; ")}`,
      `leave out --supersedes ${ids.join(" and ")} and name ${ids.length === 1 ? "it" : "them"} in --body, since a problem or a question about a decision leaves it standing; only when the person said in this session that the decision is open again, add --reopen "<their words>"`,
    );
  }
  const words = o.reopen.trim();
  if (!words) refuse("--reopen needs the words with which the person reopened the decision", `--reopen "<their words>"`);
  if (!agreed.length) refuse("--reopen goes with --label open and --supersedes on an agreed statement", "leave out --reopen");
  if (/\(unattended\)/i.test(app.author(o.author))) {
    refuse("only a person reopens a decision, and the author says that none is present", `leave out --reopen and --supersedes, and name ${agreed.map((n) => g.short(n.id)).join(" and ")} in --body`);
  }
  return words;
}

export function commit(app: App, o: CommitOpts) {
  const statement = checkStatement(o.message);
  const warnings: string[] = [];
  if (statement.length > LONG_STATEMENT && !o.chore) {
    warnings.push(
      `the statement is ${statement.length} characters long and may hold several facts; one fact per statement lets each be superseded on its own`,
    );
  }
  const supersedes = [...new Set((o.supersedes ?? []).map((s) => app.graph.resolve(s).id))];
  const merge = app.wt.mergeState();
  const extraParents: string[] = [];
  // A plain statement that supersedes a current digest unfolds its corpus. It
  // is refused when that brings back nodes the statement does not also
  // supersede, since the usual cause is a change written onto the digest's
  // line while the node that changed still stands under it. `--unfold` says
  // the nodes are meant to come back, as when a conclusion is overturned and
  // its premises hold. A chore, a new digest and a merge node supersede a
  // digest for reasons of their own.
  const plain = !merge && !o.chore && !o.digest && o["digest-of"] === undefined && o.confirm === undefined;
  if (o.unfold && !plain) refuse("--unfold goes with a plain statement that supersedes a digest", "leave out --unfold");
  if (plain && supersedes.length) {
    const g = app.graph;
    const path = g.path(app.wt.head()!);
    const before = g.corpora(path);
    const gone = before.digests.filter((d) => d.of !== TOP && supersedes.includes(d.node.id));
    if (o.unfold && !gone.length) refuse("--unfold goes with a plain statement that supersedes a digest", "leave out --unfold");
    if (gone.length && !o.unfold) {
      const fake = { id: "(new)", parents: [path.at(-1)!.id], supersedes, chore: false, corpora: [], takes: [] } as unknown as Node;
      const after = g.corpora([...path, fake]);
      const live = new Set([...before.members.values()].flat().map((n) => n.id));
      const back = [...before.hidden].filter((id) => live.has(id) && !after.hidden.has(id) && !supersedes.includes(id));
      if (back.length) {
        const d = gone[0]!;
        refuse(
          `${g.short(d.node.id)} is the digest of ${d.of}: superseding it with a plain statement would bring back ${back.length === 1 ? "1 node" : `${back.length} nodes`} under it`,
          `gaggle corpus ${d.of}, then supersede the node that changed; if none of them changed, add --unfold`,
        );
      }
    }
  } else if (o.unfold) {
    refuse("--unfold goes with a plain statement that supersedes a digest", "leave out --unfold");
  }
  if (merge) {
    if (app.wt.head() !== merge.ours) refuse("the head moved during the merge", "gaggle merge --abort");
    const kept = new Set((o.keep ?? []).map((k) => app.graph.resolve(k).id));
    const open = merge.toSettle.filter((id) => !kept.has(id) && !supersedes.includes(id));
    if (open.length > 0 && !o["keep-rest"]) {
      const list = open.map((id) => `${app.graph.short(id)} "${app.graph.node(id).statement}"`).join("; ");
      throw new Refusal(
        `the merge node must keep or supersede every listed statement; still open: ${list}`,
        `add --keep <node> or --supersedes <node> for each, or --keep-rest to keep all the others`,
      );
    }
    extraParents.push(merge.theirs);
  } else if (o.keep?.length || o["keep-rest"]) {
    refuse("--keep and --keep-rest only apply while merging", "gaggle merge <branch>");
  }
  const lines = corpusLines(app, o, supersedes, [...(app.wt.head() ? [app.wt.head()!] : []), ...extraParents], warnings);
  if (merge && !lines.digest && !lines.corpora?.length) {
    // A merge may bring two digests of one corpus into one place.
    const g = app.graph;
    const fake = { id: "(new)", parents: [merge.ours, merge.theirs], supersedes, chore: false, corpora: [], takes: [] } as unknown as Node;
    const seen = new Set<string>();
    const nodes = [...g.path(merge.ours), ...g.path(merge.theirs)].filter((n) => !seen.has(n.id) && seen.add(n.id));
    const clash = g.digestClashes(g.corpora([...nodes, fake]))[0];
    if (clash) {
      throw new Refusal(
        `${place(clash.of)} would have two digests in ${place(clash.place)}: ${clash.nodes.map((n) => g.short(n.id)).join(" and ")}`,
        `add --supersedes ${g.short(clash.nodes[1]!.id)}; the digest that is left is then stale and is rewritten next`,
      );
    }
  }
  const words = reopened(app, o, supersedes, [...(app.wt.head() ? [app.wt.head()!] : []), ...extraParents]);
  const refs = resolveRefs(app, o.ref ?? [], warnings);
  const r = makeNode(
    app,
    {
      statement,
      body: words === undefined ? o.body : [o.body?.trimEnd(), `Reopened by the person: "${words}"`].filter(Boolean).join("\n\n"),
      refs,
      supersedes,
      chore: !!o.chore || lines.confirms !== undefined,
      labels: (o.label ?? []).map((l) => oneLine("--label", l)),
      author: o.author,
      ...lines,
    },
    app.wt.save(),
    extraParents,
  );
  if (merge) app.wt.endMerge();
  const resting = r.node.chore ? [] : alsoResting(app, r.node);
  return {
    type: "commit" as const,
    project: app.kind.root,
    node: view(app, r.node, { body: true }),
    branch: r.branch,
    onBranch: r.onBranch,
    merged: merge ? merge.theirsName : undefined,
    documents: r.changes,
    alsoResting: resting,
    alike: !r.node.chore && r.node.digest === undefined ? alike(app, r.node, new Set(resting.flatMap((f) => f.nodes.map((n) => app.graph.resolve(n.id).id)))) : [],
    open: openAfter(app, r.node),
    warnings: [...warnings, ...r.warnings],
  };
}

export function cherryPick(app: App, target: string) {
  app.requireNoMerge("cherry-pick");
  const src = app.graph.node(app.graph.resolve(target).id);
  const warnings: string[] = [];
  const parent = src.parents[0] ? app.graph.node(src.parents[0]) : undefined;
  const before = app.graph.docList(parent);
  const after = app.graph.docList(src);
  const edited = [...new Set([...before.keys(), ...after.keys()])].filter((p) => before.get(p) !== after.get(p)).sort();
  if (edited.length) {
    warnings.push(
      `${app.graph.short(src.id)} also edited documents (${edited.join(", ")}); those edits were not copied, so make them by hand if the statement needs them`,
    );
  }
  if (src.corpora.length || src.digest !== undefined) {
    warnings.push(
      src.digest !== undefined
        ? `${app.graph.short(src.id)} is a digest; it was copied as a plain statement, with no corpus`
        : `${app.graph.short(src.id)} is in ${src.corpora.join(", ")}; the corpus was not copied`,
    );
  }
  // The copy of a chore is a statement. A label on a chore marks work done on
  // the branch it was made on, such as the end of a tidy or a restate pass, so
  // it would be untrue here.
  const labels = src.chore ? [] : src.labels;
  if (src.chore && src.labels.length) {
    warnings.push(
      `${app.graph.short(src.id)} is a chore; it was copied as a statement, without its label${src.labels.length === 1 ? "" : "s"} ${src.labels.join(", ")}`,
    );
  }
  const r = makeNode(
    app,
    { statement: src.statement, body: src.body, refs: src.refs, supersedes: [], chore: false, labels, from: src.id },
    "head",
  );
  return {
    type: "cherry-pick" as const,
    project: app.kind.root,
    node: view(app, r.node),
    from: app.graph.short(src.id),
    branch: r.branch,
    onBranch: r.onBranch,
    documentsNotCopied: edited,
    warnings: [...warnings, ...r.warnings],
  };
}

// Branches and moving ----------------------------------------------------------

function checkBranchName(name: string): void {
  if (
    !name ||
    /[\s~^:?*[\\]/.test(name) ||
    name.startsWith("-") ||
    name.startsWith("/") ||
    name.endsWith("/") ||
    name.includes("..") ||
    name.includes("//") ||
    name.endsWith(".lock") ||
    name.includes(".tmp-")
  ) {
    refuse(`${JSON.stringify(name)} is not a valid branch name`, "use letters, digits, - _ . and / (no spaces)");
  }
}

export function branchList(app: App) {
  const current = app.wt.branch();
  return {
    type: "branch-list" as const,
    branches: app.store.branchNames().map((name) => {
      const tip = app.store.getBranch(name) || undefined;
      return {
        name,
        current: name === current,
        tip: tip ? app.graph.short(tip) : null,
        statement: tip ? app.graph.node(tip).statement : null,
      };
    }),
  };
}

export function branchCreate(app: App, name: string, at: string | undefined) {
  checkBranchName(name);
  if (app.store.hasBranch(name)) refuse(`branch ${name} already exists`, `gaggle checkout ${name}`);
  const head = app.wt.head();
  const id = at ? app.graph.resolve(at).id : head;
  if (!app.store.casBranch(name, undefined, id ?? "")) refuse(`branch ${name} already exists`, `gaggle checkout ${name}`);
  // A branch made at the head takes the head along, so the next commit lands on it.
  const switched = id === head && !app.wt.mergeState();
  if (switched) app.wt.setHead(head, name);
  return { type: "branch-create" as const, name, at: id ? app.graph.short(id) : null, switched };
}

export function branchDelete(app: App, name: string) {
  if (app.store.getBranch(name) === undefined) refuse(`no branch named ${name}`, "gaggle branch");
  if (app.wt.branch() === name) refuse(`cannot delete ${name}: this worktree is on it`, "gaggle checkout <other branch>");
  const tip = app.store.getBranch(name) || undefined;
  app.store.deleteBranch(name);
  return { type: "branch-delete" as const, name, tip: tip ? app.graph.short(tip) : null };
}

export function branchRename(app: App, from: string, to: string) {
  checkBranchName(to);
  const tip = app.store.getBranch(from);
  if (tip === undefined) refuse(`no branch named ${from}`, "gaggle branch");
  if (app.store.hasBranch(to) || !app.store.casBranch(to, undefined, tip)) {
    refuse(`branch ${to} already exists`, "pick another name, or gaggle branch -d " + to);
  }
  app.store.deleteBranch(from);
  if (app.wt.branch() === from) app.wt.setHead(app.wt.head(), to);
  return { type: "branch-rename" as const, from, to };
}

export function checkout(app: App, target: string) {
  app.requireNoMerge("check out");
  app.requireClean("check out");
  const tip = app.store.getBranch(target);
  let id: string | undefined;
  let branch: string | undefined;
  if (tip !== undefined) {
    id = tip || undefined;
    branch = target;
  } else {
    id = app.graph.resolveNode(target);
  }
  const before = app.headDocs();
  const node = id ? app.graph.node(id) : undefined;
  const after = app.graph.docList(node);
  app.wt.setHead(id, branch);
  app.wt.swap(after);
  const swapped = [...new Set([...before.keys(), ...after.keys()])].filter((p) => before.get(p) !== after.get(p)).sort();
  return {
    type: "checkout" as const,
    branch: branch ?? null,
    head: node ? view(app, node, { body: false, refs: false }) : null,
    documents: swapped,
  };
}

export function merge(app: App, target: string | undefined, o: { abort?: boolean; "no-ff"?: boolean }) {
  const { graph, wt } = app;
  if (o.abort) {
    const state = wt.mergeState();
    if (!state) refuse("no merge in progress", "gaggle status");
    wt.endMerge();
    wt.swap(app.headDocs());
    return { type: "merge-abort" as const, theirs: state.theirsName };
  }
  if (!target) refuse("name the branch to merge", "gaggle merge <branch>");
  app.requireNoMerge("start another merge");
  app.requireClean("merge");
  const head = wt.head();
  if (!head) refuse("there is nothing to merge into yet", `gaggle commit -m "<statement>"`);
  if (!wt.branch()) refuse("the head is not on a branch, so a merge could not move one", "gaggle branch <name>");
  const other = graph.resolve(target);
  const theirsName = other.branch ?? graph.short(other.id);
  if (graph.ancestors(head).has(other.id)) {
    return { type: "merge-noop" as const, theirs: theirsName };
  }
  if (!o["no-ff"] && graph.ancestors(other.id).has(head)) {
    // Only the other side moved: there is nothing on this side to weigh its
    // statements against, so the branch moves on to it and no node is made.
    const branch = wt.branch()!;
    const before = app.headDocs();
    const after = graph.docList(graph.node(other.id));
    if (!app.store.casBranch(branch, head, other.id)) {
      refuse(`${branch} has moved on since this worktree's head`, `gaggle checkout ${branch}`);
    }
    wt.setHead(other.id, branch);
    wt.swap(after);
    return {
      type: "merge-ff" as const,
      ours: branch,
      theirs: theirsName,
      head: view(app, graph.node(other.id)!, { body: false, refs: false }),
      statements: graph.mergeList(other.id, head).map((n) => view(app, n, { body: false, refs: false })),
      documents: [...new Set([...before.keys(), ...after.keys()])].filter((d) => before.get(d) !== after.get(d)).sort(),
    };
  }
  const base = graph.mergeBase(head, other.id);
  const ours = graph.mergeList(head, other.id);
  const theirs = graph.mergeList(other.id, head);
  const oursDocs = app.headDocs();
  const theirsDocs = graph.docList(graph.node(other.id));
  const baseDocs = base ? graph.docList(graph.node(base)) : new Map<string, string>();
  const dirs = wt.startMerge(
    { ours: head, theirs: other.id, theirsName, base, toSettle: [...ours, ...theirs].map((n) => n.id) },
    theirsDocs,
    baseDocs,
  );
  const paths = [...new Set([...oursDocs.keys(), ...theirsDocs.keys(), ...baseDocs.keys()])].sort();
  const documents = paths.map((path) => {
    const o = oursDocs.get(path);
    const t = theirsDocs.get(path);
    const b = baseDocs.get(path);
    let state: string;
    if (o && !t) state = b ? "deleted on theirs" : "only on ours";
    else if (t && !o) state = b ? "deleted on ours" : "only on theirs";
    else if (!o && !t) state = "deleted on both";
    else if (o === t) state = "same";
    else if (o === b) state = "changed on theirs";
    else if (t === b) state = "changed on ours";
    else state = "changed on both";
    return { path, state };
  });
  const rel = (p: string) => app.projectPath(p);
  const sup = (tip: string) => graph.supersededBy(graph.path(tip));
  return {
    type: "merge" as const,
    ours: wt.branch() ?? graph.short(head),
    theirs: theirsName,
    base: base ? graph.short(base) : null,
    oursStatements: ours.map((n) => view(app, n, { refs: false, supersededBy: sup(head) })),
    theirsStatements: theirs.map((n) => view(app, n, { refs: false, supersededBy: sup(other.id) })),
    documents,
    theirsDir: rel(dirs.theirsDir),
    baseDir: rel(dirs.baseDir),
  };
}

// Building context ---------------------------------------------------------------

export type ScopeOpts = { all?: boolean };

export type LabelOpts = { label?: string[]; "without-label"?: string[] };

// Keeps nodes carrying any --label, and drops those carrying any --without-label.
function byLabel(nodes: Node[], o: LabelOpts): Node[] {
  let list = nodes;
  if (o.label?.length) list = list.filter((n) => o.label!.some((l) => n.labels.includes(l)));
  if (o["without-label"]?.length) list = list.filter((n) => !o["without-label"]!.some((l) => n.labels.includes(l)));
  return list;
}

export function context(
  app: App,
  target: string | undefined,
  o: ScopeOpts & LabelOpts & { brief?: boolean; expand?: string; with?: string[]; unfold?: string[] },
) {
  const { nodes, label } = app.scope(target, o.all);
  const known = app.graph.corpora(nodes);
  for (const u of o.unfold ?? []) if (!known.names.includes(known.renamed.get(u) ?? u)) refuse(`no corpus named ${u} on ${label}`, "gaggle corpus");
  const corp = app.graph.corpora(nodes, o.unfold);
  // A corpus shows as its digest's one line; the body is one `show` away.
  const ctx = byLabel(app.graph.context(nodes), o).filter((n) => !corp.hidden.has(n.id));
  let expandFrom = 0;
  if (o.expand) {
    const id = app.graph.resolve(o.expand).id;
    const i = nodes.findIndex((n) => n.id === id);
    if (i === -1) refuse(`${o.expand} is not on the path of ${label}`, "gaggle log");
    const kept = new Set(nodes.slice(i).map((n) => n.id));
    expandFrom = ctx.findIndex((n) => kept.has(n.id));
    if (expandFrom === -1) expandFrom = ctx.length;
  }
  const full = (i: number) => !o.brief && i >= expandFrom && ctx[i]!.digest === undefined;
  const settled = settledRefs(app, nodes);
  const views = ctx.map((n, i) => view(app, n, { body: full(i), refs: full(i), settled, corp }));
  const seen = new Set(ctx.map((n) => n.id));
  const extra = (o.with ?? [])
    .map((w) => app.graph.node(app.graph.resolve(w).id))
    .filter((n) => !seen.has(n.id))
    .map((n) => view(app, n, { body: !o.brief, refs: !o.brief }));
  return { type: "context" as const, scope: label, brief: !!o.brief, nodes: views, with: extra };
}

export type LogOpts = ScopeOpts &
  LabelOpts & {
  author?: string;
  since?: string;
  after?: string;
  before?: string;
  "no-chores"?: boolean;
};

export function log(app: App, target: string | undefined, o: LogOpts) {
  const { nodes, label } = app.scope(target, o.all);
  const sup = app.graph.supersededBy(nodes);
  let list = nodes;
  if (o.since) list = list.filter((n) => !app.graph.ancestors(app.graph.resolve(o.since!).id).has(n.id));
  list = byLabel(list, o);
  if (o.author) list = list.filter((n) => n.author.toLowerCase().includes(o.author!.toLowerCase()));
  if (o.after) list = list.filter((n) => n.date >= o.after!);
  if (o.before) list = list.filter((n) => n.date < o.before!);
  if (o["no-chores"]) list = list.filter((n) => !n.chore);
  return {
    type: "log" as const,
    scope: label,
    nodes: [...list].reverse().map((n) => view(app, n, { body: false, refs: false, supersededBy: sup })),
  };
}

export function show(app: App, targets: string[]) {
  if (targets.length === 0) {
    const h = app.wt.head();
    if (!h) refuse("there are no nodes yet", `gaggle commit -m "<statement>"`);
    targets = [h];
  }
  const sup = app.graph.supersededBy(app.graph.all());
  const path = app.graph.path(app.wt.head());
  const settled = settledRefs(app, path);
  const corp = app.graph.corpora(path);
  return {
    type: "show" as const,
    nodes: targets.map((t) => view(app, app.graph.node(app.graph.resolve(t).id), { supersededBy: sup, documents: true, settled, corp })),
  };
}

// Every corpus on the head's path, or the statements of one.
export function corpus(app: App, name: string | undefined) {
  const g = app.graph;
  const { nodes, label } = app.scope(undefined, false);
  const corp = g.corpora(nodes);
  const digestsOf = (c: string) =>
    corp.digests
      .filter((d) => d.of === c)
      .map((d) => ({ id: g.short(d.node.id), statement: d.node.statement, stale: d.stale, in: d.places.map(place) }));
  if (name === undefined) {
    return {
      type: "corpus-list" as const,
      scope: label,
      // A corpus whose digest was undone and whose nodes went elsewhere is gone.
      corpora: corp.names.filter((c) => corp.members.get(c)!.length || digestsOf(c).length).map((c) => ({
        name: c,
        nodes: corp.members.get(c)!.length,
        digests: digestsOf(c),
        under: [...new Set(corp.digests.filter((d) => d.of === c).flatMap((d) => d.places))].map(place),
      })),
      top: { naked: corp.members.get(TOP)!.filter((n) => n.digest === undefined).length, digests: digestsOf(TOP) },
    };
  }
  const asked = name;
  name = corp.renamed.get(name) ?? name;
  if (!corp.names.includes(name)) refuse(`no corpus named ${name} on ${label}`, "gaggle corpus");
  return {
    type: "corpus" as const,
    name,
    renamedFrom: asked === name ? undefined : asked,
    digests: corp.digests.filter((d) => d.of === name).map((d) => view(app, d.node, { body: false, refs: false, corp })),
    nodes: corp.members.get(name)!.map((n) => view(app, n, { body: false, refs: false, corp })),
  };
}

export function grep(app: App, text: string | undefined, target: string | undefined, o: ScopeOpts) {
  if (!text) refuse("give the text to search for", "gaggle grep <text>");
  const { nodes, label } = app.scope(target, o.all);
  const sup = app.graph.supersededBy(nodes);
  // `a\|b` is either one, as in grep; anything else is plain text.
  const needles = text.toLowerCase().split("\\|").filter(Boolean);
  if (!needles.length) refuse("give the text to search for", "gaggle grep <text>");
  const matches = (s: string) => needles.some((x) => s.toLowerCase().includes(x));
  const hits = nodes.filter((n) => matches(n.statement) || matches(n.body));
  return {
    type: "grep" as const,
    scope: label,
    text,
    nodes: hits.map((n) => {
      const v = view(app, n, { refs: false, supersededBy: sup });
      return { ...v, matchingLines: n.body.split("\n").filter(matches) };
    }),
  };
}

// How a working document changed between the version saved at one node and
// the version saved at another (the head by default).
export function docDiff(app: App, doc: string, a: string | undefined, b: string | undefined) {
  if (!a) refuse("name the node to compare from", "gaggle diff --doc <document> <node> [node]");
  const at = (name: string) => {
    const r = app.graph.resolve(name);
    return { name: r.branch ?? app.graph.short(r.id), docs: app.graph.docList(app.graph.node(r.id)) };
  };
  const from = at(a);
  const to = b ? at(b) : { name: app.wt.branch() ?? "the head", docs: app.headDocs() };
  const text = (docs: DocList) => (docs.has(doc) ? app.store.getObject(docs.get(doc)!).toString("utf8") : null);
  const was = text(from.docs);
  const now = text(to.docs);
  if (was === null && now === null) refuse(`no working document ${doc} at ${from.name} or ${to.name}`, "name it by its path inside .gaggle/files/, as in design.md");
  return { type: "docdiff" as const, doc, a: from.name, b: to.name, gone: now === null, lines: hunks(lineDiff(was ?? "", now ?? "")) };
}

export function diff(app: App, a: string | undefined, b: string | undefined) {
  if (!a) refuse("name two branches or nodes", "gaggle diff <a> <b>");
  const ra = app.graph.resolve(a);
  const rb = b ? app.graph.resolve(b) : { id: app.wt.head() ?? refuse("there are no nodes yet", `gaggle commit -m "<statement>"`), branch: app.wt.branch() };
  const nameA = ra.branch ?? app.graph.short(ra.id);
  const nameB = rb.branch ?? app.graph.short(rb.id);
  return {
    type: "diff" as const,
    a: { name: nameA, nodes: app.graph.onlyOn(ra.id, rb.id).map((n) => view(app, n, { body: false, refs: false })) },
    b: { name: nameB, nodes: app.graph.onlyOn(rb.id, ra.id).map((n) => view(app, n, { body: false, refs: false })) },
  };
}

export function refs(app: App, file: string | undefined, target: string | undefined, o: ScopeOpts) {
  if (!file) refuse("name a file or URL", "gaggle refs <file>");
  const wanted = isUrl(file) ? file : app.projectPath(file);
  const { nodes, label } = app.scope(target, o.all);
  const sup = app.graph.supersededBy(nodes);
  const hits = nodes.filter((n) => n.refs.some((r) => r.target === wanted));
  const settled = settledRefs(app, nodes);
  return {
    type: "refs" as const,
    scope: label,
    target: wanted,
    nodes: hits.map((n) => {
      const v = view(app, n, { body: false, supersededBy: sup, settled });
      v.refs = v.refs!.filter((r) => r.target === wanted);
      return v;
    }),
  };
}

export type DriftEntry = {
  node: string;
  statement: string;
  target: string;
  from: string;
  to: string;
  added: number | null;
  removed: number | null;
  // A command that shows the change.
  diff?: string;
  // Set when the file is gone from the project.
  deleted?: boolean;
  dirty?: boolean;
  // Set when the change is counted from the content that was read, not from the pinned commit.
  content?: string;
};

// Drifted references on these nodes. Superseded nodes are skipped, and a
// reference is settled once a later chore references the same file at
// another version.
function driftEntries(app: App, nodes: Node[], docs?: DocList): DriftEntry[] {
  const sup = app.graph.supersededBy(nodes);
  const settled = settledRefs(app, nodes);
  const out: DriftEntry[] = [];
  // One command shows a document's change for every node that read the same version.
  const docDiffs = new Map<string, string>();
  nodes.forEach((n) => {
    if (sup.has(n.id)) return;
    for (const r of n.refs) {
      if (r.pin === undefined || settled.has(`${n.id} ${r.target}`)) continue;
      const d = app.drift(r, docs);
      if (!d) continue;
      const doc = app.docPath(r.target);
      const docKey = `${r.target} ${r.content}`;
      if (doc !== undefined && !docDiffs.has(docKey)) docDiffs.set(docKey, `gaggle diff --doc ${doc} ${app.graph.short(n.id)}`);
      out.push({
        node: app.graph.short(n.id),
        statement: n.statement,
        target: r.target,
        from: r.pin,
        ...d,
        ...(doc !== undefined ? { diff: docDiffs.get(docKey)! } : {}),
        ...((doc !== undefined ? d.to === "none" : d.added === 0 && !app.fileExists(r.target)) ? { deleted: true } : {}),
        ...(r.dirty ? { dirty: true } : {}),
        // Without the copy, the change is counted from the pinned commit.
        ...(r.content && (doc !== undefined || app.store.hasObject(r.content)) ? { content: r.content } : {}),
      });
    }
  });
  return out;
}

export function drift(app: App, target: string | undefined, o: ScopeOpts) {
  const { nodes, label } = app.scope(target, o.all);
  // A named branch or node is compared with its own saved documents.
  const docs = target && !o.all ? app.graph.docList(app.graph.node(app.graph.resolve(target).id)) : undefined;
  const drifted = driftEntries(app, nodes, docs);
  return { type: "drift" as const, scope: label, files: new Set(drifted.map((d) => d.target)).size, drifted };
}
