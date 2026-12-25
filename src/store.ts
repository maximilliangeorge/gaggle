// Content-addressed, add-only storage of nodes and document versions, plus
// branch pointers as one-line files. Moving a pointer is a compare-and-swap.
import { createHash } from "node:crypto";
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";

export function sha256(data: string | Uint8Array): string {
  return createHash("sha256").update(data).digest("hex");
}

export function writeAtomic(path: string, data: string | Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.tmp-${process.pid}-${Math.random().toString(36).slice(2)}`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

// Every file under dir, as paths relative to dir with forward slashes, sorted.
export function listFiles(dir: string): string[] {
  const out: string[] = [];
  const walk = (d: string) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(relative(dir, p).split("\\").join("/"));
    }
  };
  walk(dir);
  return out.sort();
}

export class Store {
  constructor(public dir: string) {}

  get nodesDir() {
    return join(this.dir, "nodes");
  }
  get objectsDir() {
    return join(this.dir, "objects");
  }
  get branchesDir() {
    return join(this.dir, "branches");
  }

  exists(): boolean {
    return existsSync(this.nodesDir) && existsSync(this.branchesDir);
  }

  create(): void {
    mkdirSync(this.nodesDir, { recursive: true });
    mkdirSync(this.objectsDir, { recursive: true });
    mkdirSync(this.branchesDir, { recursive: true });
  }

  // Nodes ------------------------------------------------------------------

  putNode(text: string): string {
    const id = sha256(text);
    const p = join(this.nodesDir, id);
    if (!existsSync(p)) writeAtomic(p, text);
    return id;
  }

  getNodeText(id: string): string {
    return readFileSync(join(this.nodesDir, id), "utf8");
  }

  hasNode(id: string): boolean {
    return existsSync(join(this.nodesDir, id));
  }

  nodeIds(): string[] {
    if (!existsSync(this.nodesDir)) return [];
    return readdirSync(this.nodesDir).filter((n) => /^[0-9a-f]{64}$/.test(n));
  }

  // Objects (document versions and document lists) ---------------------------

  putObject(data: string | Uint8Array): string {
    const id = sha256(data);
    const p = join(this.objectsDir, id);
    if (!existsSync(p)) writeAtomic(p, data);
    return id;
  }

  getObject(id: string): Buffer {
    return readFileSync(join(this.objectsDir, id));
  }

  hasObject(id: string): boolean {
    return existsSync(join(this.objectsDir, id));
  }

  objectIds(): string[] {
    if (!existsSync(this.objectsDir)) return [];
    return readdirSync(this.objectsDir).filter((n) => /^[0-9a-f]{64}$/.test(n));
  }

  // Takes in a graph's files (as laid out in the store: nodes/<id>,
  // objects/<id>, branches/<name>). Nodes and objects whose content does not
  // match their name are skipped. Branch pointers are returned, not applied.
  importFiles(files: Map<string, Uint8Array>): { newNodes: string[]; branches: Map<string, string> } {
    const newNodes: string[] = [];
    const branches = new Map<string, string>();
    for (const [path, data] of files) {
      const slash = path.indexOf("/");
      const dir = path.slice(0, slash);
      const name = path.slice(slash + 1);
      if (dir === "objects" && sha256(data) === name) this.putObject(data);
      else if (dir === "nodes" && sha256(data) === name && !this.hasNode(name)) {
        this.putNode(Buffer.from(data).toString("utf8"));
        newNodes.push(name);
      } else if (dir === "branches") branches.set(name, Buffer.from(data).toString("utf8").trim());
    }
    return { newNodes, branches };
  }

  // Branches -----------------------------------------------------------------

  branchNames(): string[] {
    return listFiles(this.branchesDir).filter((n) => !n.endsWith(".lock") && !n.includes(".tmp-"));
  }

  hasBranch(name: string): boolean {
    return existsSync(this.branchPath(name));
  }

  // The node a branch points at, or "" for a branch with no nodes yet. A folder
  // of branches (feat, beside feat/a) and the empty name are no branch.
  getBranch(name: string): string | undefined {
    const p = this.branchPath(name);
    if (!statSync(p, { throwIfNoEntry: false })?.isFile()) return undefined;
    return readFileSync(p, "utf8").trim();
  }

  // Sets a branch only if it still holds `expected` (undefined: must not exist).
  // Returns false when another caller moved it first.
  casBranch(name: string, expected: string | undefined, next: string): boolean {
    const p = this.branchPath(name);
    mkdirSync(dirname(p), { recursive: true });
    const lock = `${p}.lock`;
    let fd: number | undefined;
    for (let i = 0; i < 200; i++) {
      try {
        fd = openSync(lock, "wx");
        break;
      } catch (e: any) {
        if (e.code !== "EEXIST") throw e;
        // A lock older than ten seconds is left over from a crash.
        try {
          if (Date.now() - statSync(lock).mtimeMs > 10_000) unlinkSync(lock);
        } catch {}
        Bun.sleepSync(5);
      }
    }
    if (fd === undefined) throw new Error(`could not lock branch ${name}`);
    try {
      const current = this.getBranch(name);
      if (current !== expected) return false;
      writeAtomic(p, next + "\n");
      return true;
    } finally {
      closeSync(fd);
      unlinkSync(lock);
    }
  }

  deleteBranch(name: string): void {
    rmSync(this.branchPath(name), { force: true });
  }

  private branchPath(name: string): string {
    return join(this.branchesDir, name);
  }
}
