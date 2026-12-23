// The build's version, the once-a-day update notice, and `gaggle update`.
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { refuse } from "./errors";

// Set by `bun build --define` in install.sh; absent when run from source.
declare const GAGGLE_BUILD_COMMIT: string | undefined;

export const INSTALL_LINE = "curl -fsSL https://raw.githubusercontent.com/maximilliangeorge/gaggle/main/install.sh | sh";
const DEFAULT_REPO = "https://github.com/maximilliangeorge/gaggle.git";
const DAY_MS = 24 * 60 * 60 * 1000;

type Env = NodeJS.ProcessEnv;

// The commit this binary was built from, or "dev". GAGGLE_TEST_VERSION
// stands in for the stamp in tests.
export function version(env: Env): string {
  if (env.GAGGLE_TEST_VERSION) return env.GAGGLE_TEST_VERSION;
  return typeof GAGGLE_BUILD_COMMIT === "string" && GAGGLE_BUILD_COMMIT ? GAGGLE_BUILD_COMMIT : "dev";
}

function dataDir(env: Env): string {
  return join(env.XDG_DATA_HOME || join(env.HOME || homedir(), ".local", "share"), "gaggle");
}

export function sourceDir(env: Env): string {
  return env.GAGGLE_SRC || join(dataDir(env), "src");
}

const short = (commit: string) => commit.slice(0, 7);

// A line for `status` when main has moved past this build, from the last
// check. Starts a new check in the background when that one is a day old;
// its result shows on the next run. Never waits on the network.
export function updateNotice(env: Env): string | undefined {
  const current = version(env);
  if (env.GAGGLE_NO_UPDATE_CHECK === "1" || current === "dev") return undefined;
  const cache = join(dataDir(env), "update-check");
  let latest = "";
  let age = Infinity;
  if (existsSync(cache)) {
    latest = readFileSync(cache, "utf8").trim();
    age = Date.now() - statSync(cache).mtimeMs;
  }
  if (age > DAY_MS) startCheck(cache, latest, env.GAGGLE_REPO || DEFAULT_REPO);
  if (latest && latest !== current && isBehind(sourceDir(env), current, latest)) {
    return `gaggle ${short(current)} is out of date (latest ${short(latest)}); run \`gaggle update\``;
  }
  return undefined;
}

// Whether main at `latest` is ahead of the build at `current`, as far as the
// source clone can tell. The clone must hold the build's commit: without it the
// build was not made from main by install.sh (a build from an unpushed commit,
// say), and `gaggle update` could not help. A clone that has not fetched
// `latest` yet is behind it; one that has can say whether the build is older.
function isBehind(src: string, current: string, latest: string): boolean {
  if (!existsSync(join(src, ".git"))) return false;
  if (!git(src, ["cat-file", "-e", `${current}^{commit}`]).ok) return false;
  if (!git(src, ["cat-file", "-e", `${latest}^{commit}`]).ok) return true;
  return git(src, ["merge-base", "--is-ancestor", current, latest]).ok;
}

function startCheck(cache: string, latest: string, repo: string): void {
  try {
    mkdirSync(join(cache, ".."), { recursive: true });
    // Rewriting the old result marks the check as done for the day, so an
    // offline machine does not retry on every run.
    writeFileSync(cache, latest ? latest + "\n" : "");
    const script = `(c=$(git ls-remote "$1" refs/heads/main 2>/dev/null | cut -f1); [ -n "$c" ] && printf '%s\\n' "$c" > "$2.tmp" && mv "$2.tmp" "$2") </dev/null >/dev/null 2>&1 &`;
    Bun.spawnSync(["sh", "-c", script, "sh", repo, cache], { stdio: ["ignore", "ignore", "ignore"] });
  } catch {
    // A failed check only means no notice.
  }
}

function noteLatest(env: Env, commit: string): void {
  try {
    mkdirSync(dataDir(env), { recursive: true });
    writeFileSync(join(dataDir(env), "update-check"), commit + "\n");
  } catch {
    // Only the notice depends on it.
  }
}

function git(src: string, args: string[]): { ok: boolean; out: string } {
  const r = Bun.spawnSync(["git", "-C", src, ...args], { stdio: ["ignore", "pipe", "pipe"] });
  return { ok: r.exitCode === 0, out: r.stdout.toString().trim() };
}

// The defaults a project without a conventions file of its own follows, and setup copies.
const DEFAULT_CONVENTIONS = "skills/gaggle/conventions.md";

// Pulls the source clone and reruns its installer, which rebuilds the binary
// and refreshes the plugin.
export function update(env: Env) {
  const src = sourceDir(env);
  if (!existsSync(join(src, ".git"))) refuse(`no gaggle source clone at ${src}`, INSTALL_LINE);
  const before = git(src, ["rev-parse", "HEAD"]).out;
  if (!git(src, ["pull", "--ff-only", "-q"]).ok) {
    refuse(`could not fast-forward the source clone at ${src}; it may have local changes`, `git -C ${src} status`);
  }
  const after = git(src, ["rev-parse", "HEAD"]).out;
  const from = version(env);
  // The clone is now at main, so the last check's result is out of date: a
  // build newer than it would be told it is behind.
  noteLatest(env, after);
  if (from === after) return { type: "update" as const, from, to: after, commits: 0, upToDate: true, conventionsChanged: false };
  const r = Bun.spawnSync(["sh", join(src, "install.sh")], {
    cwd: src,
    env: { ...env, GAGGLE_SRC: src },
    // The installer talks to the person; stdout stays free for the result.
    stdio: ["ignore", 2, 2] as any,
  });
  if (r.exitCode !== 0) refuse("the installer failed; its output is above", `sh ${join(src, "install.sh")}`);
  // Count from the build's commit when the clone knows it, else from where the clone was.
  const counted = git(src, ["cat-file", "-e", `${from}^{commit}`]).ok ? from : before;
  const count = git(src, ["rev-list", "--count", `${counted}..${after}`]);
  // Said so that the person can look at what is new; a project's own file is
  // never touched.
  const conventions = !git(src, ["diff", "--quiet", counted, after, "--", DEFAULT_CONVENTIONS]).ok;
  return {
    type: "update" as const,
    from,
    to: after,
    commits: count.ok ? Number(count.out) : undefined,
    upToDate: false,
    conventionsChanged: conventions,
  };
}
