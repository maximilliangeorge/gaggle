// The git project kind. The graph lives in the repository's shared git folder
// (.git/gaggle/), and travels on a dedicated `gaggle` branch that is written
// with git's low-level commands and never checked out.
import { createHash } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { Refusal } from "../errors";
import { listFiles, sha256 } from "../store";
import type { CodeState, DriftInfo, GraphFiles, Pin, ProjectKind } from "./types";

const GRAPH_REF = "refs/heads/gaggle";

type GitResult = { code: number; out: string; err: string; raw: Buffer };

function git(cwd: string, args: string[], stdin?: string | Uint8Array): GitResult {
  const r = Bun.spawnSync(["git", ...args], {
    cwd,
    stdin: stdin === undefined ? "ignore" : Buffer.from(stdin),
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  const raw = Buffer.from(r.stdout);
  return { code: r.exitCode ?? -1, out: raw.toString(), err: r.stderr.toString(), raw };
}

function gitOk(cwd: string, args: string[], stdin?: string | Uint8Array): string {
  const r = git(cwd, args, stdin);
  if (r.code !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.err.trim()}`);
  return r.out;
}

// Added and removed line counts from `git diff --numstat` (null for a binary file).
function numstat(out: string): { added: number | null; removed: number | null } {
  let added = 0;
  let removed = 0;
  for (const line of out.split("\n").filter(Boolean)) {
    const [a, r] = line.split("\t");
    if (a === "-" || r === "-") return { added: null, removed: null };
    added += Number(a);
    removed += Number(r);
  }
  return { added, removed };
}

// The ID git gives this content as a blob, worked out without calling git.
function blobId(data: Uint8Array, idLength: number): string {
  const h = createHash(idLength === 64 ? "sha256" : "sha1");
  h.update(`blob ${data.length}\0`);
  h.update(data);
  return h.digest("hex");
}

const quote = (path: string) => (/^[\w./-]+$/.test(path) ? path : `'${path.replace(/'/g, "'\\''")}'`);

export class GitKind implements ProjectKind {
  readonly storeDir: string;
  readonly worktreeDir: string;
  private commonDir: string;
  private versions = new Map<string, Map<string, Uint8Array>>();

  constructor(readonly root: string) {
    const common = gitOk(root, ["rev-parse", "--git-common-dir"]).trim();
    this.commonDir = isAbsolute(common) ? common : resolve(root, common);
    this.storeDir = join(this.commonDir, "gaggle");
    this.worktreeDir = join(root, ".gaggle");
  }

  // The git worktree containing cwd, or null outside git.
  static detect(cwd: string): GitKind | null {
    const r = git(cwd, ["rev-parse", "--show-toplevel"]);
    if (r.code !== 0) return null;
    return new GitKind(r.out.trim());
  }

  hideWorktreeDir(): void {
    // info/exclude lives in the shared git folder, so it covers every worktree.
    const exclude = join(this.commonDir, "info", "exclude");
    const current = existsSync(exclude) ? readFileSync(exclude, "utf8") : "";
    if (current.split("\n").some((l) => l.trim() === ".gaggle/" || l.trim() === "/.gaggle/")) return;
    mkdirSync(dirname(exclude), { recursive: true });
    const sep = current === "" || current.endsWith("\n") ? "" : "\n";
    appendFileSync(exclude, `${sep}.gaggle/\n`);
  }

  private headCommit(): string | null {
    const r = git(this.root, ["rev-parse", "--verify", "-q", "HEAD"]);
    return r.code === 0 ? r.out.trim() : null;
  }

  code(): CodeState | null {
    const commit = this.headCommit();
    if (!commit) return null;
    const b = git(this.root, ["symbolic-ref", "-q", "--short", "HEAD"]);
    return { branch: b.code === 0 ? b.out.trim() : null, commit };
  }

  hasBranch(name: string): boolean {
    return git(this.root, ["show-ref", "--verify", "--quiet", `refs/heads/${name}`]).code === 0;
  }

  pin(path: string): Pin {
    const commit = this.headCommit() ?? "none";
    const status = git(this.root, ["status", "--porcelain", "--", path]).out.trim();
    const untracked = status.startsWith("??") || commit === "none";
    return { pin: commit, dirty: status !== "" || commit === "none", ...(untracked ? { untracked } : {}) };
  }

  drift(path: string, pin: string, read?: Uint8Array): DriftInfo | null {
    const head = this.headCommit();
    if (!head || head === pin) return null;
    if (read) return this.driftFromRead(path, pin, head, read);
    const from = pin === "none" ? this.emptyTree() : pin;
    if (git(this.root, ["cat-file", "-e", `${from}^{tree}`]).code !== 0) {
      // The pinned commit is not in this clone: the file cannot be compared.
      return { to: head, added: null, removed: null };
    }
    const out = git(this.root, ["diff", "--numstat", from, head, "--", path]).out.trim();
    if (out === "") return null;
    const diff = `git diff ${from.slice(0, 7)} ${head.slice(0, 7)} -- ${quote(path)}`;
    return { to: head, ...numstat(out), diff };
  }

  // The file as a commit holds it (a blob ID), or null when it does not.
  private blobAt(commit: string, path: string): string | null {
    const r = git(this.root, ["rev-parse", "-q", "--verify", `${commit}:${path}`]);
    return r.code === 0 ? r.out.trim() : null;
  }

  // Drift for a file that was read with uncommitted changes. It has drifted
  // when a commit since the pin touched the file and left it other than as read.
  private driftFromRead(path: string, pin: string, head: string, read: Uint8Array): DriftInfo | null {
    const now = this.blobAt(head, path);
    // The usual case costs one git call: the file was committed as it was read.
    if (now === blobId(read, head.length)) return null;
    // No commit since the pin touched the file: it is still waiting to be committed.
    if (pin === "none" ? now === null : git(this.root, ["rev-list", "-1", `${pin}..${head}`, "--", path]).out.trim() === "") {
      if (pin === "none" || git(this.root, ["cat-file", "-e", `${pin}^{commit}`]).code === 0) return null;
    }
    // Hashed by git as well, so that its filters (line endings) apply.
    const was = gitOk(this.root, ["hash-object", "-w", "--path", path, "--stdin"], read).trim();
    if (was === now) return null;
    const to = now ?? gitOk(this.root, ["hash-object", "-w", "--stdin"], "").trim();
    const out = git(this.root, ["diff", "--numstat", was, to]).out.trim();
    const diff = now
      ? `git diff ${was.slice(0, 10)} ${head.slice(0, 7)}:${quote(path)}`
      : `git show ${was.slice(0, 10)}  (the file is gone)`;
    return { to: head, ...numstat(out), diff };
  }

  recorded(path: string, id: string): Uint8Array | null {
    // Every version is read once: many references rest on the same few files.
    if (!this.versions.has(path)) {
      const log = git(this.root, ["log", "--format=", "--raw", "--no-abbrev", "--no-renames", "-m", "--branches", "--remotes", ...(this.headCommit() ? ["HEAD"] : []), "--", path]);
      // `:<mode> <mode> <blob before> <blob after> <status>\t<path>`; 000… stands for no file.
      const blobs = log.out.split("\n").filter((l) => l.startsWith(":")).flatMap((l) => l.split(" ").slice(2, 4));
      const found = new Map<string, Uint8Array>();
      for (const data of this.blobs([...new Set(blobs)].filter((b) => !/^0+$/.test(b)))) found.set(sha256(data), data);
      this.versions.set(path, found);
    }
    return this.versions.get(path)!.get(id) ?? null;
  }

  // The content of these blobs, in order, read by one process. A blob this clone lacks is empty.
  private blobs(ids: string[]): Uint8Array[] {
    if (ids.length === 0) return [];
    const buf = git(this.root, ["cat-file", "--batch"], ids.join("\n") + "\n").raw;
    let pos = 0;
    return ids.map(() => {
      const nl = buf.indexOf(10, pos);
      const size = Number(buf.subarray(pos, nl).toString().split(" ")[2]);
      if (Number.isNaN(size)) {
        pos = nl + 1;
        return new Uint8Array();
      }
      const data = new Uint8Array(buf.subarray(nl + 1, nl + 1 + size));
      pos = nl + 1 + size + 1;
      return data;
    });
  }

  commitsSince(commit: string): number | null {
    const r = git(this.root, ["rev-list", "--count", `${commit}..HEAD`]);
    return r.code === 0 ? Number(r.out.trim()) : null;
  }

  private emptyTree(): string {
    return gitOk(this.root, ["hash-object", "-t", "tree", "--stdin"], "").trim();
  }

  defaultAuthor(): string | null {
    const r = git(this.root, ["config", "user.name"]);
    return r.code === 0 && r.out.trim() ? r.out.trim() : null;
  }

  defaultRemote(): string | null {
    const remotes = git(this.root, ["remote"]).out.split("\n").filter(Boolean);
    if (remotes.includes("origin")) return "origin";
    return remotes[0] ?? null;
  }

  private trackingRef(remote: string) {
    return `refs/remotes/${remote}/gaggle`;
  }

  private refExists(ref: string): boolean {
    return git(this.root, ["rev-parse", "--verify", "-q", ref]).code === 0;
  }

  // Fetches the remote's gaggle branch into a remote-tracking ref.
  // Returns false when the remote has no graph.
  private fetch(remote: string): boolean {
    const ls = git(this.root, ["ls-remote", remote, GRAPH_REF]);
    if (ls.code !== 0) throw new Refusal(`could not reach remote ${remote}: ${ls.err.trim()}`, "git remote -v (check the remote and your access)");
    if (ls.out.trim() === "") return false;
    const r = git(this.root, ["fetch", "-q", "--no-tags", remote, `+${GRAPH_REF}:${this.trackingRef(remote)}`]);
    if (r.code !== 0) throw new Refusal(`could not fetch the context history from ${remote}: ${r.err.trim()}`, `git fetch ${remote} (to see the full error)`);
    return true;
  }

  fetchGraph(remote: string): GraphFiles | null {
    if (!this.fetch(remote)) return null;
    const ref = this.trackingRef(remote);
    const entries = gitOk(this.root, ["ls-tree", "-r", "-z", ref])
      .split("\0")
      .filter(Boolean)
      .map((e) => {
        const [meta, path] = e.split("\t") as [string, string];
        return { sha: meta.split(" ")[2]!, path };
      });
    const files: GraphFiles = new Map();
    this.blobs(entries.map((e) => e.sha)).forEach((data, i) => files.set(entries[i]!.path, data));
    return files;
  }

  pushGraph(remote: string, withhold: Set<string> = new Set()): Set<string> {
    const remoteHasGraph = this.fetch(remote);
    const tracking = this.trackingRef(remote);
    if (remoteHasGraph) {
      // Refuse rather than drop nodes the remote has and this graph lacks.
      const remoteNodes = this.treeNames(tracking, "nodes");
      const missing = [...remoteNodes].filter((id) => !existsSync(join(this.storeDir, "nodes", id)));
      if (missing.length > 0) {
        throw new Refusal(
          `${remote} has ${missing.length} node${missing.length === 1 ? "" : "s"} this context history does not`,
          `gaggle pull ${remote}`,
        );
      }
    }

    const there = remoteHasGraph ? this.treeNames(tracking, "objects") : new Set<string>();
    const stay = new Set([...withhold].filter((id) => !there.has(id) && existsSync(join(this.storeDir, "objects", id))));
    const tree = this.writeTree(stay);
    // Built on what this remote has, never on the last push: that one may have
    // gone to another remote, and its history would be sent along.
    const theirs = remoteHasGraph ? gitOk(this.root, ["rev-parse", tracking]).trim() : null;
    const theirTree = theirs ? gitOk(this.root, ["rev-parse", `${theirs}^{tree}`]).trim() : null;
    // The session-start hook knows a context history by this commit message.
    const commit =
      theirs && theirTree === tree
        ? theirs
        : gitOk(this.root, ["commit-tree", tree, ...(theirs ? ["-p", theirs] : []), "-m", "context history"]).trim();
    gitOk(this.root, ["update-ref", GRAPH_REF, commit]);
    const r = git(this.root, ["push", "-q", remote, `${GRAPH_REF}:${GRAPH_REF}`]);
    if (r.code !== 0) {
      throw new Refusal(`${remote} rejected the push: ${r.err.trim()}`, `gaggle pull ${remote}`);
    }
    gitOk(this.root, ["update-ref", tracking, commit]);
    return stay;
  }

  pushedNodeIds(): Set<string> | null {
    // Nodes on the local gaggle branch (the last push) or on any remote's
    // gaggle branch as last fetched.
    const refs = [GRAPH_REF];
    const r = git(this.root, ["for-each-ref", "--format=%(refname)", "refs/remotes/*/gaggle"]);
    refs.push(...r.out.split("\n").filter(Boolean));
    const present = refs.filter((ref) => this.refExists(ref));
    if (present.length === 0) return null;
    const ids = new Set<string>();
    for (const ref of present) for (const id of this.treeNames(ref, "nodes")) ids.add(id);
    return ids;
  }

  private treeNames(ref: string, dir: string): Set<string> {
    const r = git(this.root, ["ls-tree", "--name-only", `${ref}:${dir}`]);
    if (r.code !== 0) return new Set();
    return new Set(r.out.split("\n").filter(Boolean));
  }

  // Writes the store's files as a git tree, without touching any index or worktree.
  private writeTree(without: Set<string>): string {
    const files = listFiles(this.storeDir).filter(
      (f) => !f.endsWith(".lock") && !f.includes(".tmp-") && !(f.startsWith("objects/") && without.has(f.slice("objects/".length))),
    );
    const hashes = files.length
      ? gitOk(this.root, ["hash-object", "-w", "--no-filters", "--stdin-paths"], files.map((f) => join(this.storeDir, f)).join("\n") + "\n")
          .trim()
          .split("\n")
      : [];
    type Dir = { files: Map<string, string>; dirs: Map<string, Dir> };
    const rootDir: Dir = { files: new Map(), dirs: new Map() };
    files.forEach((f, i) => {
      const parts = f.split("/");
      let d = rootDir;
      for (const part of parts.slice(0, -1)) {
        if (!d.dirs.has(part)) d.dirs.set(part, { files: new Map(), dirs: new Map() });
        d = d.dirs.get(part)!;
      }
      d.files.set(parts[parts.length - 1]!, hashes[i]!);
    });
    const mk = (d: Dir): string => {
      const lines: string[] = [];
      for (const [name, sha] of d.files) lines.push(`100644 blob ${sha}\t${name}`);
      for (const [name, sub] of d.dirs) lines.push(`040000 tree ${mk(sub)}\t${name}`);
      return gitOk(this.root, ["mktree"], lines.join("\n") + (lines.length ? "\n" : "")).trim();
    };
    return mk(rootDir);
  }
}
