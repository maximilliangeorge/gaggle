// Ties one invocation together: the project kind, the store, the graph and
// this worktree's state.
import { existsSync, realpathSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { refuse } from "./errors";
import { Graph, type Node } from "./graph";
import { detectKind, type ProjectKind } from "./kind";
import type { DriftInfo } from "./kind/types";
import { Store } from "./store";
import { Worktree } from "./worktree";

export type Env = Record<string, string | undefined>;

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
    if (!app.store.exists()) refuse("this project has no gaggle graph yet", "gaggle init");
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

  drift(target: string, pin: string): DriftInfo | null {
    const key = `${pin} ${target}`;
    if (!this.driftMemo.has(key)) this.driftMemo.set(key, this.kind.drift(target, pin));
    return this.driftMemo.get(key)!;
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
