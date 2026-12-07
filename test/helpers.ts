// Test helper for the CLI seam: a real temporary git project and a way to run
// gaggle in it the way an agent would.
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

const MAIN = resolve(import.meta.dir, "../src/main.ts");

export type RunResult = {
  code: number;
  stdout: string;
  stderr: string;
  // Parsed stdout when the command ran with --json.
  json: any;
};

export type RunOptions = {
  text?: boolean; // plain-text output instead of --json
  stdin?: string;
  env?: Record<string, string>;
  cwd?: string;
};

export function tempDir(prefix = "gaggle-test-"): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function sh(cwd: string, cmd: string[], stdin?: string): string {
  const r = Bun.spawnSync(cmd, {
    cwd,
    stdin: stdin === undefined ? "ignore" : Buffer.from(stdin),
    env: { ...process.env, ...GIT_ENV },
  });
  if (r.exitCode !== 0) {
    throw new Error(`${cmd.join(" ")} failed in ${cwd}: ${r.stderr.toString()}`);
  }
  return r.stdout.toString();
}

// An empty home folder, so the user's own git config stays out of tests.
const TEST_HOME = mkdtempSync(join(tmpdir(), "gaggle-home-"));

export const GIT_ENV = {
  HOME: TEST_HOME,
  GIT_AUTHOR_NAME: "Test Person",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test Person",
  GIT_COMMITTER_EMAIL: "test@example.com",
  GIT_CONFIG_NOSYSTEM: "1",
};

export function runGaggle(cwd: string, args: string[], opts: RunOptions = {}): RunResult {
  const fullArgs = opts.text ? args : [...args, "--json"];
  const r = Bun.spawnSync(["bun", MAIN, ...fullArgs], {
    cwd,
    stdin: opts.stdin === undefined ? "ignore" : Buffer.from(opts.stdin),
    env: {
      ...process.env,
      ...GIT_ENV,
      HOME: TEST_HOME, // keep the user's git config out of tests
      GAGGLE_DATE: "2026-12-05T10:00:00Z",
      GAGGLE_AUTHOR: "test agent",
      GAGGLE_TTY: "0",
      GAGGLE_NO_UPDATE_CHECK: "1",
      ...opts.env,
    },
  });
  const stdout = r.stdout.toString();
  let json: any = undefined;
  if (!opts.text) {
    try {
      json = JSON.parse(stdout);
    } catch {
      json = undefined;
    }
  }
  return { code: r.exitCode ?? -1, stdout, stderr: r.stderr.toString(), json };
}

export class Project {
  constructor(public dir: string) {}

  run(args: string[], opts: RunOptions = {}): RunResult {
    return runGaggle(opts.cwd ?? this.dir, args, opts);
  }

  // Runs gaggle and fails the test if the command was refused.
  ok(args: string[], opts: RunOptions = {}): any {
    const r = this.run(args, opts);
    if (r.code !== 0) {
      throw new Error(`gaggle ${args.join(" ")} exited ${r.code}\n${r.stdout}\n${r.stderr}`);
    }
    return opts.text ? r.stdout : r.json;
  }

  // Makes a node and returns its short ID.
  commit(statement: string, ...extra: string[]): string {
    return this.ok(["commit", "-m", statement, ...extra]).node.id;
  }

  git(...args: string[]): string {
    return sh(this.dir, ["git", ...args]);
  }

  write(path: string, content: string): void {
    const p = join(this.dir, path);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, content);
  }

  read(path: string): string {
    return readFileSync(join(this.dir, path), "utf8");
  }

  exists(path: string): boolean {
    return existsSync(join(this.dir, path));
  }

  remove(path: string): void {
    rmSync(join(this.dir, path), { force: true, recursive: true });
  }

  // Working documents live in .gaggle/files/.
  doc(name: string, content?: string): string {
    if (content !== undefined) this.write(join(".gaggle/files", name), content);
    return this.read(join(".gaggle/files", name));
  }

  codeCommit(message = "code change"): string {
    this.git("add", "-A");
    this.git("commit", "-q", "-m", message);
    return this.git("rev-parse", "HEAD").trim();
  }
}

// A temporary git repository with one code commit.
export function gitProject(): Project {
  const dir = tempDir();
  sh(dir, ["git", "init", "-q", "-b", "main"]);
  const p = new Project(dir);
  p.write("README.md", "hello\n");
  p.codeCommit("initial");
  return p;
}

// A git project with an initialised graph.
export function gaggleProject(): Project {
  const p = gitProject();
  p.ok(["init"]);
  return p;
}
