// Per-worktree state: the head, the branch it is on, the working documents,
// and an in-progress merge.
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { DocList, Graph } from "./graph";
import { listFiles, sha256, writeAtomic } from "./store";

export type DocChange = { path: string; change: "added" | "modified" | "deleted" };

export type MergeState = {
  ours: string;
  theirs: string;
  theirsName: string;
  base?: string;
  // Statements that must be kept or superseded before the merge node is made.
  toSettle: string[];
};

// Tells a person browsing the worktree folder where the graph is.
const README = `# gaggle

This folder belongs to gaggle, which keeps this project's context history: a graph of the reasoning behind it.

The nodes are not stored here. They are in the repository's shared git folder
(\`.git/gaggle/\`), which every worktree sees. To read them, run in the project:

    gaggle log          one line per node, newest first
    gaggle context      every statement on the path, with its body
    gaggle show <node>  one node in full

What is here:

- \`HEAD\` and \`BRANCH\`: the node and the branch this worktree works from.
- \`files/\`: working documents, such as the design or a report. It is empty until
  one is written.

git does not see this folder. gaggle writes this file and replaces any edits to it.
`;

export class Worktree {
  constructor(
    public dir: string,
    private graph: Graph,
  ) {}

  get filesDir() {
    return join(this.dir, "files");
  }
  get mergeDir() {
    return join(this.dir, "merge");
  }
  private get headFile() {
    return join(this.dir, "HEAD");
  }
  private get branchFile() {
    return join(this.dir, "BRANCH");
  }
  private get mergeFile() {
    return join(this.mergeDir, "state.json");
  }

  exists(): boolean {
    return existsSync(this.headFile);
  }

  // Writes the README when it is missing or out of date.
  ensureReadme(): void {
    const file = join(this.dir, "README.md");
    if (existsSync(file) && readFileSync(file, "utf8") === README) return;
    writeAtomic(file, README);
  }

  // Sets up a worktree that has never used gaggle: on `main` (or the first
  // branch), with that branch's documents.
  create(): void {
    mkdirSync(this.filesDir, { recursive: true });
    this.ensureReadme();
    const names = this.graph.store.branchNames();
    const branch = names.includes("main") ? "main" : names[0];
    const tip = branch ? this.graph.store.getBranch(branch) || undefined : undefined;
    this.setHead(tip, branch);
    this.swap(this.graph.docList(tip ? this.graph.node(tip) : undefined));
  }

  head(): string | undefined {
    if (!existsSync(this.headFile)) return undefined;
    return readFileSync(this.headFile, "utf8").trim() || undefined;
  }

  // The branch this worktree is on, or undefined when the head is detached.
  branch(): string | undefined {
    if (!existsSync(this.branchFile)) return undefined;
    return readFileSync(this.branchFile, "utf8").trim() || undefined;
  }

  setHead(id: string | undefined, branch: string | undefined): void {
    writeAtomic(this.headFile, (id ?? "") + "\n");
    writeAtomic(this.branchFile, (branch ?? "") + "\n");
  }

  docPaths(): string[] {
    return listFiles(this.filesDir).filter((f) => !f.includes(".tmp-"));
  }

  // Working documents that are reports: the first line is a
  // `<!-- report at <node> -->` marker (`baked at` before 2026-12-20).
  reports(): { path: string; node: string }[] {
    const out: { path: string; node: string }[] = [];
    for (const path of this.docPaths()) {
      const first = readFileSync(join(this.filesDir, path), "utf8").split("\n", 1)[0]!;
      const m = /^<!-- (?:report|baked) at ([0-9a-fA-F]+) -->\s*$/.exec(first);
      if (m) out.push({ path, node: m[1]! });
    }
    return out;
  }

  // Working documents that differ from the given saved list.
  changes(saved: DocList): DocChange[] {
    const out: DocChange[] = [];
    const current = new Set(this.docPaths());
    for (const path of current) {
      const id = saved.get(path);
      if (id === undefined) out.push({ path, change: "added" });
      else if (sha256(readFileSync(join(this.filesDir, path))) !== id) out.push({ path, change: "modified" });
    }
    for (const path of saved.keys()) if (!current.has(path)) out.push({ path, change: "deleted" });
    return out.sort((a, b) => (a.path < b.path ? -1 : 1));
  }

  // Saves every working document into the store and returns the list.
  save(): DocList {
    const docs: DocList = new Map();
    for (const path of this.docPaths()) {
      docs.set(path, this.graph.store.putObject(readFileSync(join(this.filesDir, path))));
    }
    return docs;
  }

  // Makes the working documents match a saved list.
  swap(target: DocList): void {
    mkdirSync(this.filesDir, { recursive: true });
    for (const path of this.docPaths()) {
      if (!target.has(path)) rmSync(join(this.filesDir, path));
    }
    for (const [path, id] of target) {
      const p = join(this.filesDir, path);
      if (existsSync(p) && sha256(readFileSync(p)) === id) continue;
      writeAtomic(p, this.graph.store.getObject(id));
    }
    removeEmptyDirs(this.filesDir);
  }

  // Merges -------------------------------------------------------------------

  mergeState(): MergeState | undefined {
    if (!existsSync(this.mergeFile)) return undefined;
    return JSON.parse(readFileSync(this.mergeFile, "utf8"));
  }

  // Puts the other side's and the pre-split documents beside the working
  // documents, read-only, and records what must be settled.
  startMerge(state: MergeState, theirs: DocList, base: DocList): { theirsDir: string; baseDir: string } {
    const theirsDir = join(this.mergeDir, "theirs");
    const baseDir = join(this.mergeDir, "base");
    rmSync(this.mergeDir, { recursive: true, force: true });
    this.writeReadOnly(theirsDir, theirs);
    this.writeReadOnly(baseDir, base);
    writeAtomic(this.mergeFile, JSON.stringify(state, null, 2) + "\n");
    return { theirsDir, baseDir };
  }

  endMerge(): void {
    if (existsSync(this.mergeDir)) makeWritable(this.mergeDir);
    rmSync(this.mergeDir, { recursive: true, force: true });
  }

  private writeReadOnly(dir: string, docs: DocList): void {
    mkdirSync(dir, { recursive: true });
    for (const [path, id] of docs) {
      const p = join(dir, path);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, this.graph.store.getObject(id));
      chmodSync(p, 0o444);
    }
  }
}

function makeWritable(dir: string): void {
  for (const f of listFiles(dir)) chmodSync(join(dir, f), 0o644);
}

function removeEmptyDirs(dir: string): void {
  const walk = (d: string): boolean => {
    let empty = true;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) {
        if (walk(join(d, e.name))) rmdirSync(join(d, e.name));
        else empty = false;
      } else empty = false;
    }
    return empty;
  };
  walk(dir);
}
