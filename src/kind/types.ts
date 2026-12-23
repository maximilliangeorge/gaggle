// The project-kind seam: every difference between a git project and a plain
// folder sits behind this interface. The rest of gaggle never asks which kind
// of project it is in.

export type CodeState = { branch: string | null; commit: string };

// A reference pinned to one version of a project file. `untracked` is set
// when the project has never recorded the file, so the pin does not hold it.
export type Pin = { pin: string; dirty: boolean; untracked?: boolean };

// How a pinned file has changed since: its new version and line counts
// (null when they cannot be counted, as for a binary file), and a command
// that shows the change.
export type DriftInfo = { to: string; added: number | null; removed: number | null; diff?: string };

// The graph's files as found on a remote, keyed by path inside the store
// (nodes/<id>, objects/<id>, branches/<name>).
export type GraphFiles = Map<string, Uint8Array>;

export interface ProjectKind {
  // The root of the current worktree (or folder).
  readonly root: string;
  // Where the graph lives: shared by every worktree of the project.
  readonly storeDir: string;
  // This worktree's own folder: head and working documents.
  readonly worktreeDir: string;

  // Keeps the worktree's .gaggle/ out of the project's own tracking.
  hideWorktreeDir(): void;

  // The current code branch and commit, if the project has one.
  code(): CodeState | null;

  // Whether the project has a code branch of this name.
  hasBranch(name: string): boolean;

  // Pins a project file (path relative to root) to its current version.
  pin(path: string): Pin;

  // How a pinned file has changed since, or null if it has not. `read` is
  // the file's content as it was read, given when the pin was dirty: the file
  // has then drifted only if it was recorded since with other content.
  drift(path: string, pin: string, read?: Uint8Array): DriftInfo | null;

  // The content of the version of a file with this SHA-256, if the project has
  // ever recorded one, on any of its branches.
  recorded(path: string, sha256: string): Uint8Array | null;

  // How many versions the project has recorded since `commit` (git: commits
  // on the current branch that `commit` does not hold), or null if unknown.
  commitsSince(commit: string): number | null;

  // The author to use when none is given (git: user.name).
  defaultAuthor(): string | null;

  // The remote used when none is named, if any.
  defaultRemote(): string | null;

  // Fetches the graph from a remote; null when the remote has no graph.
  fetchGraph(remote: string): GraphFiles | null;

  // Writes the local graph to the remote, and nothing it held before. Throws a
  // Refusal when the remote has moved on and must be pulled first. Objects in
  // `withhold` are not sent, unless the remote has them already; returns the
  // ones that stayed behind.
  pushGraph(remote: string, withhold?: Set<string>): Set<string>;

  // IDs of the nodes included in the last push, or null if never pushed.
  pushedNodeIds(): Set<string> | null;
}
