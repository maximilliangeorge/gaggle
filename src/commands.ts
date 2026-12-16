// The commands. Each returns plain data; render.ts turns it into text or JSON.
import { App } from "./app";
import { Refusal, refuse } from "./errors";
import { Graph, isUrl, type DocList, type Node, type Ref } from "./graph";
import type { GraphFiles } from "./kind/types";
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
};

// The version of a file a reference holds: the pinned commit, and the content
// that was read when the file had uncommitted changes.
const version = (r: Ref) => `${r.pin} ${r.content ?? ""}`;

// References settled by a later node on these nodes' path: one that references
// the same file at another version. Keys are `<node id> <target>`.
function settledRefs(nodes: Node[]): Set<string> {
  const settled = new Set<string>();
  const latest = new Map<string, string>(); // target → version of the latest reference so far
  for (let i = nodes.length - 1; i >= 0; i--) {
    const n = nodes[i]!;
    for (const r of n.refs) {
      if (r.pin === undefined) continue;
      const later = latest.get(r.target);
      if (later !== undefined && later !== version(r)) settled.add(`${n.id} ${r.target}`);
    }
    for (const r of n.refs) if (r.pin !== undefined && !latest.has(r.target)) latest.set(r.target, version(r));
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
};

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
      const question = `${remote} has a gaggle graph: ${nodes} nodes, ${branches} branches. Pull it?`;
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
          hint: ask ? undefined : `started from ${remote}'s graph; run gaggle init --empty in a fresh clone to start a new graph instead`,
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
  app.kind.pushGraph(remote);
  return { type: "push" as const, remote, nodes: app.store.nodeIds().length, branches: app.store.branchNames().length };
}

export function pull(app: App, remoteArg: string | undefined) {
  const remote = remoteArg ?? app.kind.defaultRemote();
  if (!remote) refuse("this project has no remote", "git remote add origin <url>");
  const files = app.kind.fetchGraph(remote);
  if (!files) refuse(`${remote} has no gaggle graph`, `gaggle push ${remote}`);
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

// Working documents that are bakes, with the statements added to the path
// since each was baked (null when its node cannot be found).
function bakes(app: App, path: Node[]) {
  return app.wt.bakes().map((b) => {
    let at: string | undefined;
    try {
      at = app.graph.resolveNode(b.node);
    } catch {}
    if (!at) return { path: b.path, at: b.node, since: null };
    const baked = app.graph.ancestors(at);
    return { path: b.path, at: b.node, since: path.filter((n) => !n.chore && !baked.has(n.id)).length };
  });
}

export function status(app: App) {
  const head = app.headNode();
  const path = app.graph.path(head?.id);
  const sup = app.graph.supersededBy(path);
  const ctx = app.graph.context(path);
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
    branch: branch ?? null,
    // Set when the branch has moved on under this worktree (another worktree or a pull).
    branchTip: tip && tip !== head?.id ? app.graph.short(tip) : null,
    head: head ? view(app, head, { body: false, refs: false, supersededBy: sup }) : null,
    documents: app.wt.changes(app.headDocs()),
    code,
    codeSince: since ? { commit: head!.code!.commit, commits: since } : null,
    drifted: drifted.length,
    driftedFiles: new Set(drifted.map((d) => d.target)).size,
    statements: ctx.length,
    open: ctx.filter((n) => n.labels.includes(OPEN)).length,
    bakes: bakes(app, path),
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
    if (!app.fileExists(path)) refuse(`no such file: ${input}`, "check the path, relative to the current folder");
    const pin = app.kind.pin(path);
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
};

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
  const refs = resolveRefs(app, o.ref ?? [], warnings);
  const r = makeNode(
    app,
    {
      statement,
      body: o.body,
      refs,
      supersedes,
      chore: !!o.chore,
      labels: (o.label ?? []).map((l) => oneLine("--label", l)),
      author: o.author,
    },
    app.wt.save(),
    extraParents,
  );
  if (merge) app.wt.endMerge();
  return {
    type: "commit" as const,
    node: view(app, r.node, { body: true }),
    branch: r.branch,
    onBranch: r.onBranch,
    merged: merge ? merge.theirsName : undefined,
    documents: r.changes,
    alsoResting: o.chore ? [] : alsoResting(app, r.node),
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
      `${app.graph.short(src.id)} also edited documents (${edited.join(", ")}); those edits were not copied`,
    );
  }
  const r = makeNode(
    app,
    { statement: src.statement, body: src.body, refs: src.refs, supersedes: [], chore: false, labels: [], from: src.id },
    "head",
  );
  return {
    type: "cherry-pick" as const,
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
  if (!app.store.hasBranch(name)) refuse(`no branch named ${name}`, "gaggle branch");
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

export function merge(app: App, target: string | undefined, o: { abort?: boolean }) {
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
  o: ScopeOpts & LabelOpts & { brief?: boolean; expand?: string; with?: string[] },
) {
  const { nodes, label } = app.scope(target, o.all);
  const ctx = byLabel(app.graph.context(nodes), o);
  let expandFrom = 0;
  if (o.expand) {
    const id = app.graph.resolve(o.expand).id;
    const i = nodes.findIndex((n) => n.id === id);
    if (i === -1) refuse(`${o.expand} is not on the path of ${label}`, "gaggle log");
    const kept = new Set(nodes.slice(i).map((n) => n.id));
    expandFrom = ctx.findIndex((n) => kept.has(n.id));
    if (expandFrom === -1) expandFrom = ctx.length;
  }
  const full = (i: number) => !o.brief && i >= expandFrom;
  const settled = settledRefs(nodes);
  const views = ctx.map((n, i) => view(app, n, { body: full(i), refs: full(i), settled }));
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
  const settled = settledRefs(app.graph.path(app.wt.head()));
  return {
    type: "show" as const,
    nodes: targets.map((t) => view(app, app.graph.node(app.graph.resolve(t).id), { supersededBy: sup, documents: true, settled })),
  };
}

export function grep(app: App, text: string | undefined, target: string | undefined, o: ScopeOpts) {
  if (!text) refuse("give the text to search for", "gaggle grep <text>");
  const { nodes, label } = app.scope(target, o.all);
  const sup = app.graph.supersededBy(nodes);
  const needle = text.toLowerCase();
  const hits = nodes.filter((n) => n.statement.toLowerCase().includes(needle) || n.body.toLowerCase().includes(needle));
  return {
    type: "grep" as const,
    scope: label,
    text,
    nodes: hits.map((n) => {
      const v = view(app, n, { refs: false, supersededBy: sup });
      return { ...v, matchingLines: n.body.split("\n").filter((l) => l.toLowerCase().includes(needle)) };
    }),
  };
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
  const settled = settledRefs(nodes);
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
  dirty?: boolean;
  // Set when the change is counted from the content that was read, not from the pinned commit.
  content?: string;
};

// Drifted references on these nodes. Superseded nodes are skipped, and a
// reference is settled once a later node references the same file at
// another version.
function driftEntries(app: App, nodes: Node[]): DriftEntry[] {
  const sup = app.graph.supersededBy(nodes);
  const settled = settledRefs(nodes);
  const out: DriftEntry[] = [];
  nodes.forEach((n) => {
    if (sup.has(n.id)) return;
    for (const r of n.refs) {
      if (r.pin === undefined || settled.has(`${n.id} ${r.target}`)) continue;
      const d = app.drift(r);
      if (!d) continue;
      out.push({
        node: app.graph.short(n.id),
        statement: n.statement,
        target: r.target,
        from: r.pin,
        ...d,
        ...(r.dirty ? { dirty: true } : {}),
        ...(r.content ? { content: r.content } : {}),
      });
    }
  });
  return out;
}

export function drift(app: App, target: string | undefined, o: ScopeOpts) {
  const { nodes, label } = app.scope(target, o.all);
  const drifted = driftEntries(app, nodes);
  return { type: "drift" as const, scope: label, files: new Set(drifted.map((d) => d.target)).size, drifted };
}
