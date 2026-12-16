// Everything about nodes and branches that does not depend on the kind of
// project: the node file format, IDs, paths, context, queries and merge lists.
// It reads and writes through the Store and never touches git.
import { refuse } from "./errors";
import { Store } from "./store";

export type Ref = {
  target: string; // project path relative to the root, or a URL
  pin?: string; // absent for URLs
  dirty?: boolean;
  // For a file read with uncommitted changes: the saved copy of what was read
  // (an object ID), since the pinned commit does not hold it.
  content?: string;
};

export type CodeHeader = { branch: string | null; commit: string };

export type NodeData = {
  parents: string[];
  supersedes: string[];
  chore: boolean;
  from?: string;
  documents?: string; // ID of the document list object; absent when there are none
  code?: CodeHeader;
  refs: Ref[];
  labels: string[];
  author: string;
  date: string;
  statement: string;
  body: string;
};

export type Node = NodeData & { id: string };

export const MIN_PREFIX = 4;

export function isUrl(target: string): boolean {
  return /^[a-z][a-z0-9+.-]*:\/\//i.test(target);
}

// Node file: header lines, a blank line, the statement, then the body.
export function serializeNode(n: NodeData): string {
  const h: string[] = [];
  for (const p of n.parents) h.push(`parent ${p}`);
  for (const s of n.supersedes) h.push(`supersedes ${s}`);
  if (n.chore) h.push("chore");
  if (n.from) h.push(`from ${n.from}`);
  if (n.documents) h.push(`documents ${n.documents}`);
  if (n.code) h.push(`code ${n.code.branch ?? "-"} ${n.code.commit}`);
  for (const r of n.refs) {
    if (r.pin === undefined) h.push(`ref ${r.target}`);
    else h.push(`ref ${r.target} ${r.pin}${r.dirty ? " dirty" : ""}`);
  }
  // A line of its own, so a gaggle from before it existed still reads the ref.
  for (const r of n.refs) if (r.content) h.push(`content ${r.content} ${r.target}`);
  for (const l of n.labels) h.push(`label ${l}`);
  h.push(`author ${n.author}`);
  h.push(`date ${n.date}`);
  let text = `${h.join("\n")}\n\n${n.statement}\n`;
  if (n.body.trim() !== "") text += `\n${n.body.replace(/\n+$/, "")}\n`;
  return text;
}

export function parseNode(id: string, text: string): Node {
  const blank = text.indexOf("\n\n");
  const header = text.slice(0, blank).split("\n");
  const rest = text.slice(blank + 2);
  const nl = rest.indexOf("\n");
  const statement = nl === -1 ? rest : rest.slice(0, nl);
  const body = nl === -1 ? "" : rest.slice(nl + 1).replace(/^\n/, "").replace(/\n$/, "");
  const n: Node = {
    id,
    parents: [],
    supersedes: [],
    chore: false,
    refs: [],
    labels: [],
    author: "",
    date: "",
    statement,
    body,
  };
  for (const line of header) {
    const sp = line.indexOf(" ");
    const key = sp === -1 ? line : line.slice(0, sp);
    const val = sp === -1 ? "" : line.slice(sp + 1);
    switch (key) {
      case "parent":
        n.parents.push(val);
        break;
      case "supersedes":
        n.supersedes.push(val);
        break;
      case "chore":
        n.chore = true;
        break;
      case "from":
        n.from = val;
        break;
      case "documents":
        n.documents = val;
        break;
      case "code": {
        const i = val.lastIndexOf(" ");
        const branch = val.slice(0, i);
        n.code = { branch: branch === "-" ? null : branch, commit: val.slice(i + 1) };
        break;
      }
      case "ref": {
        if (isUrl(val)) {
          n.refs.push({ target: val });
          break;
        }
        // `ref <path> <pin> [dirty]`, read from the right so paths may hold spaces.
        const parts = val.split(" ");
        const dirty = parts.length >= 3 && parts[parts.length - 1] === "dirty";
        if (dirty) parts.pop();
        const pin = parts.pop()!;
        n.refs.push({ target: parts.join(" "), pin, ...(dirty ? { dirty } : {}) });
        break;
      }
      case "content": {
        // `content <object> <path>`: what was read for the ref to that path.
        const i = val.indexOf(" ");
        const target = val.slice(i + 1);
        const ref = n.refs.find((r) => r.target === target && r.pin !== undefined);
        if (ref) ref.content = val.slice(0, i);
        break;
      }
      case "label":
        n.labels.push(val);
        break;
      case "author":
        n.author = val;
        break;
      case "date":
        n.date = val;
        break;
    }
  }
  return n;
}

// A document list maps working-document paths to saved versions.
export type DocList = Map<string, string>;

export function serializeDocList(docs: DocList): string {
  return [...docs.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, id]) => `${id} ${path}\n`)
    .join("");
}

export function parseDocList(text: string): DocList {
  const m: DocList = new Map();
  for (const line of text.split("\n")) {
    if (!line) continue;
    const sp = line.indexOf(" ");
    m.set(line.slice(sp + 1), line.slice(0, sp));
  }
  return m;
}

export class Graph {
  private cache = new Map<string, Node>();
  private sortedIds: string[] | null = null;

  constructor(public store: Store) {}

  node(id: string): Node {
    let n = this.cache.get(id);
    if (!n) {
      n = parseNode(id, this.store.getNodeText(id));
      this.cache.set(id, n);
    }
    return n;
  }

  add(data: NodeData): Node {
    const id = this.store.putNode(serializeNode(data));
    this.sortedIds = null;
    return this.node(id);
  }

  allIds(): string[] {
    if (!this.sortedIds) this.sortedIds = this.store.nodeIds().sort();
    return this.sortedIds;
  }

  // The shortest unique prefix, never fewer than MIN_PREFIX characters.
  short(id: string): string {
    const ids = this.allIds();
    let lo = 0;
    let hi = ids.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (ids[mid]! < id) lo = mid + 1;
      else hi = mid;
    }
    const common = (a?: string) => {
      if (!a || a === id) return 0;
      let i = 0;
      while (i < a.length && a[i] === id[i]) i++;
      return i;
    };
    const len = Math.max(common(ids[lo - 1]), common(ids[lo + 1]), common(ids[lo] === id ? undefined : ids[lo]));
    return id.slice(0, Math.max(MIN_PREFIX, len + 1));
  }

  // Resolves a node prefix (or full ID) to a node ID.
  resolveNode(prefix: string): string {
    const p = prefix.toLowerCase();
    if (!/^[0-9a-f]+$/.test(p)) refuse(`no node or branch named ${prefix}`, "gaggle branch");
    if (p.length < MIN_PREFIX) refuse(`node IDs need at least ${MIN_PREFIX} characters: ${prefix}`, "gaggle log --all (to see the IDs)");
    const matches = this.allIds().filter((id) => id.startsWith(p));
    if (matches.length === 0) refuse(`no node or branch named ${prefix}`, "gaggle log --all");
    if (matches.length > 1) {
      refuse(`${prefix} is ambiguous: ${matches.map((m) => this.short(m)).join(", ")}`, "use more characters of the ID");
    }
    return matches[0]!;
  }

  // Resolves a branch name or a node prefix. Branch names win.
  resolve(name: string): { id: string; branch?: string } {
    const tip = this.store.getBranch(name);
    if (tip !== undefined) {
      if (tip === "") refuse(`branch ${name} has no nodes yet`, `gaggle commit -m "<statement>"`);
      return { id: tip, branch: name };
    }
    return { id: this.resolveNode(name) };
  }

  // A node's path: its ancestry from the root down to it, oldest first.
  // Merge parents are walked first parent first.
  path(tip: string | undefined): Node[] {
    if (!tip) return [];
    const out: Node[] = [];
    const seen = new Set<string>();
    // Iterative post-order walk so long paths do not overflow the stack.
    const stack: { id: string; i: number }[] = [{ id: tip, i: 0 }];
    seen.add(tip);
    while (stack.length) {
      const top = stack[stack.length - 1]!;
      const n = this.node(top.id);
      if (top.i < n.parents.length) {
        const p = n.parents[top.i++]!;
        if (!seen.has(p) && this.store.hasNode(p)) {
          seen.add(p);
          stack.push({ id: p, i: 0 });
        }
      } else {
        out.push(n);
        stack.pop();
      }
    }
    return out;
  }

  ancestors(tip: string | undefined): Set<string> {
    return new Set(this.path(tip).map((n) => n.id));
  }

  // Every node in the graph, ancestors before descendants.
  all(): Node[] {
    const out: Node[] = [];
    const seen = new Set<string>();
    const ids = [...this.allIds()].sort((a, b) => {
      const na = this.node(a);
      const nb = this.node(b);
      return na.date < nb.date ? -1 : na.date > nb.date ? 1 : a < b ? -1 : 1;
    });
    for (const id of ids) {
      if (seen.has(id)) continue;
      for (const n of this.path(id)) {
        if (!seen.has(n.id)) {
          seen.add(n.id);
          out.push(n);
        }
      }
    }
    return out;
  }

  // Which of these nodes are superseded by another of them: replaced → replacer.
  supersededBy(nodes: Node[]): Map<string, string> {
    const m = new Map<string, string>();
    for (const n of nodes) for (const s of n.supersedes) m.set(s, n.id);
    return m;
  }

  // The context: the statements on these nodes minus superseded nodes and chores.
  context(nodes: Node[]): Node[] {
    const sup = this.supersededBy(nodes);
    return nodes.filter((n) => !n.chore && !sup.has(n.id));
  }

  // Statements on `a`'s path that are not on `b`'s, minus chores and what that
  // side already superseded. This is both `diff` and a merge list.
  onlyOn(a: string | undefined, b: string | undefined): Node[] {
    const other = this.ancestors(b);
    const side = this.path(a).filter((n) => !other.has(n.id));
    const sup = this.supersededBy(this.path(a));
    return side.filter((n) => !n.chore && !sup.has(n.id));
  }

  // What a merge of `b` into `a` lists for side `a`: like onlyOn, but a merge
  // node on `a`'s path that already took in part of `b` is a new shared point,
  // so the statements it settled (and the merge node itself) do not come back.
  mergeList(a: string, b: string): Node[] {
    const other = this.ancestors(b);
    const settled = new Set<string>();
    for (const n of this.path(a)) {
      if (n.parents.length > 1 && !other.has(n.id) && n.parents.some((p) => other.has(p))) {
        for (const id of this.ancestors(n.id)) settled.add(id);
      }
    }
    return this.onlyOn(a, b).filter((n) => !settled.has(n.id));
  }

  // The last node both paths share (the merge base), if any.
  mergeBase(a: string, b: string): string | undefined {
    const ours = this.ancestors(a);
    const common = this.path(b).filter((n) => ours.has(n.id));
    if (common.length === 0) return undefined;
    // A common ancestor that no other common ancestor descends from.
    const commonIds = new Set(common.map((n) => n.id));
    const notBest = new Set<string>();
    for (const n of common) for (const anc of this.ancestors(n.id)) if (anc !== n.id) notBest.add(anc);
    const best = common.filter((n) => !notBest.has(n.id) && commonIds.has(n.id));
    return best[best.length - 1]!.id;
  }

  docList(node: Node | undefined): DocList {
    if (!node?.documents) return new Map();
    return parseDocList(this.store.getObject(node.documents).toString("utf8"));
  }

  putDocList(docs: DocList): string | undefined {
    if (docs.size === 0) return undefined;
    return this.store.putObject(serializeDocList(docs));
  }
}
