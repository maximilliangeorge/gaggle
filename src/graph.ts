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
  // The corpora the node names as the ones it lives in.
  corpora: string[];
  // Set on a digest: the corpus it stands for, TOP for the digest of the top.
  digest?: string;
  // On a digest: the nodes it places in its corpus.
  takes: string[];
  // On a chore: the digest it confirms as still covering its corpus.
  confirms?: string;
};

// The corpus every node in no corpus belongs to. It has no name.
export const TOP = "";

// The label on the chore that ends a tidy pass.
export const TIDY = "tidy";

// A current digest and how it stands against its corpus on a set of nodes.
export type DigestInfo = {
  node: Node;
  of: string;
  // The corpora the digest lives in; [TOP] when it names none and none takes it.
  places: string[];
  // Statements in its corpus.
  nodes: number;
  // Nodes that joined its corpus, and nodes of it that were superseded, since
  // the digest was written or last confirmed.
  joined: Node[];
  superseded: Node[];
  // True also while a digest living in its corpus is stale.
  stale: boolean;
};

export type Corpora = {
  names: string[];
  // Old name → the name the corpus has now.
  renamed: Map<string, string>;
  // Node ID → the corpora it is in. Absent for a naked node.
  of: Map<string, string[]>;
  // Corpus → its statements, in path order.
  members: Map<string, Node[]>;
  digests: DigestInfo[];
  // Nodes the context leaves out, because digests stand for them.
  hidden: Set<string>;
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
  // Lines of their own, which a gaggle from before corpora skips.
  for (const c of n.corpora) h.push(`corpus ${c}`);
  if (n.digest !== undefined) h.push(n.digest === TOP ? "digest" : `digest ${n.digest}`);
  for (const t of n.takes) h.push(`takes ${t}`);
  if (n.confirms) h.push(`confirms ${n.confirms}`);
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
    corpora: [],
    takes: [],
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
      case "corpus":
        n.corpora.push(val);
        break;
      case "digest":
        n.digest = val;
        break;
      case "takes":
        n.takes.push(val);
        break;
      case "confirms":
        n.confirms = val;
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
    if (!name.trim()) refuse("the name of a node or branch is empty", "give a node ID or a branch name, or leave out the option it was meant for");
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

  // Which corpora were renamed on these nodes: old name → current name. A
  // digest that supersedes the digest of a corpus with another name renames
  // that corpus, for every node on the path and also once the digest is itself
  // superseded. The nodes must come ancestors first, so a chain ends at the
  // last name. An old name leads to the current one, except where a digest
  // renames the corpus back to it.
  renames(nodes: Node[]): Map<string, string> {
    const digestOf = new Map<string, string>();
    for (const n of nodes) if (n.digest !== undefined && n.digest !== TOP) digestOf.set(n.id, n.digest);
    const now = new Map<string, string>();
    for (const n of nodes) {
      const name = digestOf.get(n.id);
      if (name === undefined) continue;
      for (const s of n.supersedes) {
        const old = digestOf.get(s);
        // The same name is a rewrite, also when another branch renamed the corpus.
        if (old === undefined || old === name) continue;
        const from = now.get(old) ?? old;
        let to = name;
        if (now.get(name) === from) now.delete(name);
        else to = now.get(name) ?? name;
        if (from === to) continue;
        for (const [k, v] of now) if (v === from) now.set(k, to);
        now.set(from, to);
      }
    }
    return now;
  }

  // Statements in no corpus that were made after the last tidy pass, which
  // leaves a chore with the label `tidy`; null before the first pass.
  sinceTidy(nodes: Node[], naked: Node[]): number | null {
    const last = nodes.findLast((n) => n.chore && n.labels.includes(TIDY));
    if (!last) return null;
    const seen = this.ancestors(last.id);
    return naked.filter((n) => !seen.has(n.id)).length;
  }

  // Corpora and digests on these nodes, worked out from the nodes alone. The
  // nodes must come ancestors first. A corpus named in `unfold` hides nothing.
  corpora(nodes: Node[], unfold: string[] = []): Corpora {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const sup = this.supersededBy(nodes);
    const live = (n: Node) => !n.chore && !sup.has(n.id);
    const renamed = this.renames(nodes);
    const now = (c: string) => renamed.get(c) ?? c;
    unfold = unfold.map(now);
    // Corpus → node → the node at whose commit it joined: itself when it names
    // the corpus, the digest when a digest takes it.
    const joins = new Map<string, Map<string, string>>();
    const join = (c: string, id: string, at: string) => {
      let m = joins.get(c);
      if (!m) joins.set(c, (m = new Map()));
      if (!m.has(id)) m.set(id, at);
    };
    for (const n of nodes) {
      for (const c of n.corpora) join(now(c), n.id, n.id);
      if (n.digest !== undefined && n.digest !== TOP) {
        const c = now(n.digest);
        if (!joins.has(c)) joins.set(c, new Map());
        for (const t of n.takes) if (byId.has(t)) join(c, t, n.id);
      }
    }
    const of = new Map<string, string[]>();
    for (const [c, m] of joins) for (const id of m.keys()) of.set(id, [...(of.get(id) ?? []), c]);
    // A node in a corpus and in one that sits under it is in the lower one only,
    // so a digest inside a digest folds its nodes there as it does at the top.
    const places = new Map<string, Set<string>>();
    // Where a corpus that no digest stands for any more had its digest.
    const lived = new Map<string, Set<string>>();
    for (const d of nodes) {
      if (d.digest === undefined || d.digest === TOP || d.chore) continue;
      const m = live(d) ? places : lived;
      const c = now(d.digest);
      m.set(c, new Set([...(m.get(c) ?? []), ...(of.get(d.id) ?? [])]));
    }
    for (const c of places.keys()) lived.delete(c);
    const above = new Map<string, Set<string>>();
    for (const c of places.keys()) {
      const seen = new Set<string>();
      const stack = [...places.get(c)!];
      while (stack.length) {
        const at = stack.pop()!;
        if (seen.has(at)) continue;
        seen.add(at);
        stack.push(...(places.get(at) ?? []));
      }
      above.set(c, seen);
    }
    // In a loop each corpus is above the other; commit refuses it, and needs both to see it.
    const under = (low: string, high: string) => !!above.get(low)?.has(high) && !above.get(high)?.has(low);
    for (const [id, cs] of of) {
      // Undoing a digest inside a digest gives its nodes back to the outer one.
      const kept = cs.filter((c) => !cs.some((x) => under(x, c) || (x !== c && lived.get(c)?.has(x))));
      if (kept.length === cs.length || kept.length === 0) continue;
      for (const c of cs) if (!kept.includes(c)) joins.get(c)!.delete(id);
      of.set(id, kept);
    }
    const top = new Map<string, string>();
    for (const n of nodes) if (!of.has(n.id)) top.set(n.id, n.id);
    joins.set(TOP, top);

    const ancestors = (tip: string): Set<string> => {
      const seen = new Set<string>([tip]);
      const stack = [tip];
      while (stack.length) {
        for (const p of byId.get(stack.pop()!)?.parents ?? []) {
          if (!seen.has(p)) {
            seen.add(p);
            stack.push(p);
          }
        }
      }
      return seen;
    };
    // What a digest covers: its own path, and the path of each chore confirming it.
    const covers = new Map<string, Set<string>>();
    const current = nodes.filter((n) => n.digest !== undefined && live(n));
    for (const d of current) covers.set(d.id, ancestors(d.id));
    for (const n of nodes) {
      const c = n.confirms ? covers.get(n.confirms) : undefined;
      if (c) for (const id of ancestors(n.id)) c.add(id);
    }

    const members = new Map<string, Node[]>();
    for (const [c, m] of joins) members.set(c, nodes.filter((n) => m.has(n.id) && live(n)));
    const digests: DigestInfo[] = current.map((d) => {
      const cover = covers.get(d.id)!;
      const name = now(d.digest!);
      const m = joins.get(name)!;
      const joined: Node[] = [];
      const superseded: Node[] = [];
      for (const n of nodes) {
        const at = m.get(n.id);
        if (at === undefined || n.chore || n.id === d.id) continue;
        if (!cover.has(at)) {
          if (!sup.has(n.id)) joined.push(n);
        } else if (sup.has(n.id) && !cover.has(sup.get(n.id)!)) superseded.push(n);
      }
      return {
        node: d,
        of: name,
        places: of.get(d.id) ?? [TOP],
        nodes: members.get(name)!.filter((n) => n.id !== d.id).length,
        joined,
        superseded,
        stale: joined.length > 0 || superseded.length > 0,
      };
    });
    // A digest is stale while a digest living in its corpus is stale.
    const direct = new Map(digests.map((d) => [d, d.stale]));
    const deep = (d: DigestInfo, seen: Set<DigestInfo>): boolean => {
      if (direct.get(d)) return true;
      if (seen.has(d)) return false;
      seen.add(d);
      return digests.some((x) => x !== d && x.places.includes(d.of) && deep(x, seen));
    };
    for (const d of digests) d.stale = deep(d, new Set());

    const hidden = new Set<string>();
    for (const [id, cs] of of) {
      const covered = cs.every((c) => {
        if (unfold.includes(c)) return false;
        const ds = digests.filter((d) => d.of === c);
        return ds.length > 0 && ds.every((d) => covers.get(d.node.id)!.has(joins.get(c)!.get(id)!));
      });
      if (covered) hidden.add(id);
    }
    return { names: [...joins.keys()].filter((c) => c !== TOP).sort(), renamed, of, members, digests, hidden };
  }

  // Two current digests of one corpus living in the same place.
  digestClashes(c: Corpora): { of: string; place: string; nodes: Node[] }[] {
    const seen = new Map<string, { of: string; place: string; nodes: Node[] }>();
    for (const d of c.digests) {
      for (const place of d.places) {
        const key = `${d.of} ${place}`;
        const e = seen.get(key) ?? { of: d.of, place, nodes: [] };
        e.nodes.push(d.node);
        seen.set(key, e);
      }
    }
    return [...seen.values()].filter((e) => e.nodes.length > 1);
  }

  // A corpus that sits under itself, directly or through other corpora.
  corpusLoop(c: Corpora): string | undefined {
    const under = new Map<string, Set<string>>();
    for (const d of c.digests) {
      for (const place of d.places) {
        if (place === TOP) continue;
        // The top is above everything, so its digest can live nowhere else.
        if (d.of === TOP) return place;
        under.set(d.of, (under.get(d.of) ?? new Set()).add(place));
      }
    }
    for (const start of under.keys()) {
      const seen = new Set<string>();
      const stack = [...under.get(start)!];
      while (stack.length) {
        const at = stack.pop()!;
        if (at === start) return start;
        if (seen.has(at)) continue;
        seen.add(at);
        stack.push(...(under.get(at) ?? []));
      }
    }
    return undefined;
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
