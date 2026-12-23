// Ties one invocation together: the project kind, the store, the graph and
// this worktree's state.
import { existsSync, readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { refuse } from "./errors";
import { type DocList, Graph, type Node, type Ref } from "./graph";
import { lineCounts } from "./linediff";
import { detectKind, type ProjectKind } from "./kind";
import type { DriftInfo } from "./kind/types";
import { Store } from "./store";
import { Worktree } from "./worktree";

export type Env = Record<string, string | undefined>;

// A file read with uncommitted changes is copied into the store up to this size.
const MAX_READ_COPY = 1024 * 1024;

export class App {
  readonly store: Store;
  readonly graph: Graph;
  readonly wt: Worktree;
  private driftMemo = new Map<string, DriftInfo | null>();

  constructor(
    readonly kind: ProjectKind,
    readonly cwd: string,
    readonly env: Env,
  ) {
    this.store = new Store(kind.storeDir);
    this.graph = new Graph(this.store);
    this.wt = new Worktree(kind.worktreeDir, this.graph);
  }

  static detect(cwd: string, env: Env): App {
    const kind = detectKind(cwd);
    if (!kind) refuse("this folder is not inside a git repository; plain folders are not supported yet", "git init");
    return new App(kind, cwd, env);
  }

  // Opens a project that has a graph, setting up this worktree on first use.
  static open(cwd: string, env: Env): App {
    const app = App.detect(cwd, env);
    if (!app.store.exists()) refuse("this project has no context history yet", "gaggle init");
    if (!app.wt.exists()) {
      app.kind.hideWorktreeDir();
      app.wt.create();
    } else app.wt.ensureReadme();
    return app;
  }

  headNode(): Node | undefined {
    const h = this.wt.head();
    return h ? this.graph.node(h) : undefined;
  }

  headDocs() {
    return this.graph.docList(this.headNode());
  }

  // Refuses when working documents have uncommitted changes.
  requireClean(action: string): void {
    const changes = this.wt.changes(this.headDocs());
    if (changes.length > 0) {
      refuse(
        `cannot ${action}: working documents have uncommitted changes (${changes.map((c) => c.path).join(", ")})`,
        `gaggle commit -m "<statement>"`,
      );
    }
  }

  requireNoMerge(action: string): void {
    const m = this.wt.mergeState();
    if (m) refuse(`cannot ${action} while merging ${m.theirsName}`, `gaggle commit -m "<statement>" or gaggle merge --abort`);
  }

  // The nodes a context command looks at: the head's path by default, the
  // path of a named branch or node, or the whole graph with --all.
  scope(target: string | undefined, all: boolean | undefined): { nodes: Node[]; label: string } {
    if (all) return { nodes: this.graph.all(), label: "all branches" };
    if (target) {
      const r = this.graph.resolve(target);
      return { nodes: this.graph.path(r.id), label: r.branch ?? this.graph.short(r.id) };
    }
    const branch = this.wt.branch();
    const head = this.wt.head();
    return { nodes: this.graph.path(head), label: branch ?? (head ? this.graph.short(head) : "empty") };
  }

  // A project path as given on the command line, relative to the project root.
  projectPath(input: string): string {
    const real = (p: string) => {
      try {
        return realpathSync(p);
      } catch {
        return p;
      }
    };
    const root = real(this.kind.root);
    const abs = isAbsolute(input) ? input : resolve(real(this.cwd), input);
    const rel = relative(root, real(abs));
    if (rel.startsWith("..") || isAbsolute(rel)) refuse(`${input} is outside the project`, "reference a file inside the project, or a URL");
    return rel.split(sep).join("/");
  }

  fileExists(projectPath: string): boolean {
    return existsSync(resolve(this.kind.root, projectPath));
  }

  // The path of a working document inside files/, when a project path names
  // one (or the folder itself, as ""); undefined for any other project file.
  docPath(projectPath: string): string | undefined {
    const files = relative(this.kind.root, this.wt.filesDir).split(sep).join("/");
    if (projectPath === files) return "";
    return projectPath.startsWith(`${files}/`) ? projectPath.slice(files.length + 1) : undefined;
  }

  // How a referenced file has changed since. A working document is compared
  // with its saved version in `docs` (the head's by default): git does not
  // hold it, and unsaved edits are not drift.
  drift(ref: Ref, docs?: DocList): DriftInfo | null {
    if (ref.pin === undefined) return null;
    const doc = this.docPath(ref.target);
    if (doc !== undefined) {
      // Without a copy of what was read there is nothing to compare with.
      if (!ref.content) return null;
      const now = (docs ?? this.headDocs()).get(doc);
      if (now === ref.content) return null;
      const key = `doc ${ref.content} ${now ?? ""}`;
      if (!this.driftMemo.has(key)) {
        const text = (id: string | undefined) => (id === undefined ? "" : this.store.hasObject(id) ? this.store.getObject(id).toString("utf8") : null);
        const was = text(ref.content);
        const is = text(now);
        const counts = was === null || is === null ? { added: null, removed: null } : lineCounts(was, is);
        this.driftMemo.set(key, { to: now ?? "none", ...counts });
      }
      return this.driftMemo.get(key)!;
    }
    const key = `${ref.pin} ${ref.content ?? ""} ${ref.target}`;
    if (!this.driftMemo.has(key)) {
      this.driftMemo.set(key, this.kind.drift(ref.target, ref.pin, this.readCopy(ref)));
    }
    return this.driftMemo.get(key)!;
  }

  // What was read for a reference to a file with uncommitted changes. A push
  // leaves the copy behind, so in another clone it is looked up among the
  // versions the project recorded since, and kept once it is found.
  private readCopy(ref: Ref): Uint8Array | undefined {
    if (!ref.content) return undefined;
    if (!this.store.hasObject(ref.content)) {
      const found = this.kind.recorded(ref.target, ref.content);
      if (!found) return undefined;
      this.store.putObject(found);
    }
    return this.store.getObject(ref.content);
  }

  // A project file's content, or null for a folder or a file too large to keep a copy of.
  readFile(projectPath: string): Buffer | null {
    const abs = resolve(this.kind.root, projectPath);
    const st = statSync(abs);
    if (!st.isFile() || st.size > MAX_READ_COPY) return null;
    return readFileSync(abs);
  }

  author(flag: string | undefined): string {
    const a = flag || this.env.GAGGLE_AUTHOR || this.kind.defaultAuthor();
    if (!a) refuse("no author set", "pass --author, or set GAGGLE_AUTHOR or git's user.name");
    return a.replace(/\n/g, " ").trim();
  }

  date(): string {
    return this.env.GAGGLE_DATE ?? new Date().toISOString().replace(/\.\d{3}Z$/, "Z");
  }
}
