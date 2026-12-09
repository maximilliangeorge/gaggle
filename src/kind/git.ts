// The git project kind. The graph lives in the repository's shared git folder
// (.git/gaggle/), and travels on a dedicated `gaggle` branch that is written
// with git's low-level commands and never checked out.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { Refusal } from "../errors";
import { listFiles } from "../store";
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

export class GitKind implements ProjectKind {
  readonly storeDir: string;
  readonly worktreeDir: string;
  private commonDir: string;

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

  pin(path: string): Pin {
    const commit = this.headCommit() ?? "none";
    const status = git(this.root, ["status", "--porcelain", "--", path]).out.trim();
    const untracked = status.startsWith("??") || commit === "none";
    return { pin: commit, dirty: status !== "" || commit === "none", ...(untracked ? { untracked } : {}) };
  }

  drift(path: string, pin: string): DriftInfo | null {
    const head = this.headCommit();
    if (!head || head === pin) return null;
    const from = pin === "none" ? this.emptyTree() : pin;
    if (git(this.root, ["cat-file", "-e", `${from}^{tree}`]).code !== 0) {
      // The pinned commit is not in this clone: the file cannot be compared.
      return { to: head, added: null, removed: null };
    }
    const out = git(this.root, ["diff", "--numstat", from, head, "--", path]).out.trim();
    if (out === "") return null;
    let added: number | null = 0;
    let removed: number | null = 0;
    for (const line of out.split("\n")) {
      const [a, r] = line.split("\t");
      if (a === "-" || r === "-") {
        added = removed = null;
        break;
      }
      added! += Number(a);
      removed! += Number(r);
    }
    return { to: head, added, removed };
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
    if (r.code !== 0) throw new Refusal(`could not fetch the graph from ${remote}: ${r.err.trim()}`, `git fetch ${remote} (to see the full error)`);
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
    if (entries.length === 0) return files;
    // One cat-file process for every blob.
    const r = git(this.root, ["cat-file", "--batch"], entries.map((e) => e.sha).join("\n") + "\n");
    let pos = 0;
    const buf = r.raw;
    for (const e of entries) {
      const nl = buf.indexOf(10, pos);
      const header = buf.subarray(pos, nl).toString();
      const size = Number(header.split(" ")[2]);
      const start = nl + 1;
      files.set(e.path, new Uint8Array(buf.subarray(start, start + size)));
      pos = start + size + 1;
    }
    return files;
  }

  pushGraph(remote: string): void {
    const remoteHasGraph = this.fetch(remote);
    const tracking = this.trackingRef(remote);
    if (remoteHasGraph) {
      // Refuse rather than drop nodes the remote has and this graph lacks.
      const remoteNodes = this.treeNames(tracking, "nodes");
      const missing = [...remoteNodes].filter((id) => !existsSync(join(this.storeDir, "nodes", id)));
      if (missing.length > 0) {
        throw new Refusal(
          `${remote} has ${missing.length} node${missing.length === 1 ? "" : "s"} this graph does not`,
          `gaggle pull ${remote}`,
        );
      }
    }

    const tree = this.writeTree();
    const parents: string[] = [];
    const local = this.refExists(GRAPH_REF) ? gitOk(this.root, ["rev-parse", GRAPH_REF]).trim() : null;
    if (local) parents.push(local);
    if (remoteHasGraph) {
      const theirs = gitOk(this.root, ["rev-parse", tracking]).trim();
      const contained = local && git(this.root, ["merge-base", "--is-ancestor", theirs, local]).code === 0;
      if (!contained) parents.push(theirs);
    }
    const localTree = local ? gitOk(this.root, ["rev-parse", `${local}^{tree}`]).trim() : null;
    let commit = local;
    if (!local || localTree !== tree || parents.length > 1) {
      const args = ["commit-tree", tree, ...parents.flatMap((p) => ["-p", p]), "-m", "gaggle graph"];
      commit = gitOk(this.root, args).trim();
      gitOk(this.root, ["update-ref", GRAPH_REF, commit]);
    }
    const r = git(this.root, ["push", "-q", remote, `${GRAPH_REF}:${GRAPH_REF}`]);
    if (r.code !== 0) {
      throw new Refusal(`${remote} rejected the push: ${r.err.trim()}`, `gaggle pull ${remote}`);
    }
    gitOk(this.root, ["update-ref", tracking, commit!]);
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
  private writeTree(): string {
    const files = listFiles(this.storeDir).filter((f) => !f.endsWith(".lock") && !f.includes(".tmp-"));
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
