// Version, the update notice in `status`, and `gaggle update`.
import { expect, test } from "bun:test";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gaggleProject, gitProject, runGaggle, sh, tempDir, type Project } from "../helpers";

const OLD = "1".repeat(40);

// A stand-in for the gaggle repository: a bare origin with one commit.
function origin(): { url: string; work: Project; head: () => string } {
  const url = join(tempDir(), "origin.git");
  sh(tempDir(), ["git", "init", "-q", "--bare", "-b", "main", url]);
  const work = gitProject();
  work.git("remote", "add", "origin", url);
  work.git("push", "-q", "origin", "main");
  return { url, work, head: () => work.git("rev-parse", "HEAD").trim() };
}

function updateEnv(extra: Record<string, string> = {}) {
  return { GAGGLE_NO_UPDATE_CHECK: "", XDG_DATA_HOME: tempDir(), ...extra };
}

test("--version prints the stamped commit, or dev when run from source", () => {
  const dir = tempDir();
  expect(runGaggle(dir, ["--version"], { text: true }).stdout.trim()).toBe("gaggle dev");
  const r = runGaggle(dir, ["--version"], { env: { GAGGLE_TEST_VERSION: OLD } });
  expect(r.json.version).toBe(OLD);
});

test("status says once a day, without waiting, when a newer gaggle is on main", async () => {
  const o = origin();
  const built = o.head();
  // The source clone the build came from, before main moved on.
  const src = join(tempDir(), "src");
  sh(tempDir(), ["git", "clone", "-q", o.url, src]);
  o.work.write("new.txt", "x\n");
  o.work.codeCommit("newer");
  o.work.git("push", "-q", "origin", "main");
  const p = gaggleProject();
  const env = updateEnv({ GAGGLE_REPO: o.url, GAGGLE_SRC: src, GAGGLE_TEST_VERSION: built });
  const cache = join(env.XDG_DATA_HOME, "gaggle", "update-check");
  // The first status starts the check in the background and shows nothing.
  expect(p.ok(["status"], { env }).warnings).toEqual([]);
  for (let i = 0; i < 100 && !(existsSync(cache) && readFileSync(cache, "utf8").trim()); i++) await Bun.sleep(50);
  expect(readFileSync(cache, "utf8").trim()).toBe(o.head());
  const notice = `gaggle ${built.slice(0, 7)} is out of date (latest ${o.head().slice(0, 7)}); run \`gaggle update\``;
  expect(p.ok(["status"], { env }).warnings).toEqual([notice]);
  expect(p.ok(["status"], { env, text: true })).toBeDefined();
  // Once the clone has fetched main, it still knows the build is older.
  sh(src, ["git", "fetch", "-q", "origin"]);
  expect(p.ok(["status"], { env }).warnings).toEqual([notice]);
  // The same commit as main: nothing to say.
  expect(p.ok(["status"], { env: { ...env, GAGGLE_TEST_VERSION: o.head() } }).warnings).toEqual([]);
});

test("status does not call a build out of date when it is ahead of main or main cannot tell", () => {
  const o = origin();
  const src = join(tempDir(), "src");
  sh(tempDir(), ["git", "clone", "-q", o.url, src]);
  // A build from a commit main does not have yet.
  sh(src, ["git", "-c", "user.name=t", "-c", "user.email=t@example.invalid", "commit", "-q", "--allow-empty", "-m", "unpushed"]);
  const ahead = sh(src, ["git", "rev-parse", "HEAD"]).trim();
  const p = gaggleProject();
  const base = updateEnv({ GAGGLE_REPO: o.url });
  const cache = join(base.XDG_DATA_HOME, "gaggle", "update-check");
  sh(tempDir(), ["mkdir", "-p", join(base.XDG_DATA_HOME, "gaggle")]);
  writeFileSync(cache, o.head() + "\n");
  expect(p.ok(["status"], { env: { ...base, GAGGLE_SRC: src, GAGGLE_TEST_VERSION: ahead } }).warnings).toEqual([]);
  // A build whose commit no source clone holds, or with no clone at all.
  expect(p.ok(["status"], { env: { ...base, GAGGLE_SRC: src, GAGGLE_TEST_VERSION: OLD } }).warnings).toEqual([]);
  expect(p.ok(["status"], { env: { ...base, GAGGLE_SRC: join(tempDir(), "none"), GAGGLE_TEST_VERSION: OLD } }).warnings).toEqual([]);
});

test("an offline check keeps the old result and does not retry within the day", async () => {
  const p = gaggleProject();
  const env = updateEnv({ GAGGLE_REPO: join(tempDir(), "missing.git"), GAGGLE_TEST_VERSION: OLD });
  const cache = join(env.XDG_DATA_HOME, "gaggle", "update-check");
  expect(p.ok(["status"], { env }).warnings).toEqual([]);
  await Bun.sleep(300);
  expect(existsSync(cache)).toBe(true);
  expect(readFileSync(cache, "utf8").trim()).toBe("");
  expect(p.ok(["status"], { env }).warnings).toEqual([]);
});

test("no check at all with GAGGLE_NO_UPDATE_CHECK=1 or a dev build", async () => {
  const o = origin();
  const p = gaggleProject();
  for (const env of [
    updateEnv({ GAGGLE_REPO: o.url, GAGGLE_TEST_VERSION: OLD, GAGGLE_NO_UPDATE_CHECK: "1" }),
    updateEnv({ GAGGLE_REPO: o.url }),
  ]) {
    p.ok(["status"], { env });
    await Bun.sleep(200);
    expect(existsSync(join(env.XDG_DATA_HOME, "gaggle"))).toBe(false);
  }
});

// A source clone whose install.sh only records that it ran.
function sourceClone() {
  const o = origin();
  o.work.write("install.sh", 'git rev-parse HEAD > "$GAGGLE_SRC/../installed"\necho installing\n');
  o.work.codeCommit("add installer");
  o.work.git("push", "-q", "origin", "main");
  const src = join(tempDir(), "src");
  sh(tempDir(), ["git", "clone", "-q", o.url, src]);
  const installed = () => readFileSync(join(src, "..", "installed"), "utf8").trim();
  return { o, src, installed, env: updateEnv({ GAGGLE_SRC: src, GAGGLE_TEST_VERSION: OLD }) };
}

test("update pulls the source clone and runs its installer", () => {
  const { o, src, installed, env } = sourceClone();
  o.work.write("new.txt", "x\n");
  o.work.codeCommit("one");
  o.work.write("new.txt", "y\n");
  o.work.codeCommit("two");
  o.work.git("push", "-q", "origin", "main");
  const r = runGaggle(tempDir(), ["update"], { env });
  expect(r.code).toBe(0);
  expect(r.json).toMatchObject({ from: OLD, to: o.head(), commits: 2, upToDate: false });
  expect(installed()).toBe(o.head());
  // The installer's own output goes to stderr, keeping stdout for the result.
  expect(r.stderr).toContain("installing");
  const text = runGaggle(tempDir(), ["update"], { env: { ...env, GAGGLE_TEST_VERSION: o.head() }, text: true });
  expect(text.stdout.trim()).toBe(`gaggle is up to date (${o.head().slice(0, 7)}).`);
});

test("update reruns the installer when the binary is older than the clone", () => {
  const { o, installed, env } = sourceClone();
  const r = runGaggle(tempDir(), ["update"], { env, text: true });
  expect(r.code).toBe(0);
  expect(r.stdout).toContain(`Updated gaggle ${OLD.slice(0, 7)} → ${o.head().slice(0, 7)}`);
  expect(r.stdout).toContain("restart Claude Code sessions");
  expect(installed()).toBe(o.head());
});

test("update says when the default conventions changed, and that projects keep their own", () => {
  const { o, env } = sourceClone();
  const before = o.head();
  o.work.write("skills/gaggle/conventions.md", "a new rule\n");
  o.work.codeCommit("change a default");
  o.work.git("push", "-q", "origin", "main");
  const r = runGaggle(tempDir(), ["update"], { env: { ...env, GAGGLE_TEST_VERSION: before } });
  expect(r.json).toMatchObject({ commits: 1, conventionsChanged: true });
  const said = runGaggle(tempDir(), ["update"], { env: { ...env, GAGGLE_TEST_VERSION: before }, text: true });
  expect(said.stdout).toContain("default conventions changed");
  expect(said.stdout).toContain("keeps it as it is");
  expect(said.stdout).not.toContain("restate");
  // An update that leaves the conventions alone says nothing about them.
  const after = o.head();
  o.work.write("skills/restate/SKILL.md", "other steps\n");
  o.work.codeCommit("something else");
  o.work.git("push", "-q", "origin", "main");
  const text = runGaggle(tempDir(), ["update"], { env: { ...env, GAGGLE_TEST_VERSION: after }, text: true });
  expect(text.stdout).toContain("Updated gaggle");
  expect(text.stdout).not.toContain("conventions");
});

test("update refuses with a hint when there is no clone or the clone has local changes", () => {
  const none = runGaggle(tempDir(), ["update"], { env: updateEnv({ GAGGLE_SRC: join(tempDir(), "nothing") }) });
  expect(none.code).toBe(1);
  expect(none.json.error.reason).toContain("no gaggle source clone");
  expect(none.json.error.hint).toContain("install.sh | sh");

  const { o, src, env } = sourceClone();
  writeFileSync(join(src, "install.sh"), "echo edited\n");
  o.work.write("install.sh", "echo upstream\n");
  o.work.codeCommit("change installer");
  o.work.git("push", "-q", "origin", "main");
  const r = runGaggle(tempDir(), ["update"], { env });
  expect(r.code).toBe(1);
  expect(r.json.error.hint).toBe(`git -C ${src} status`);
  expect(readFileSync(join(src, "install.sh"), "utf8")).toBe("echo edited\n");
});

test("after an update, status does not call the new build out of date from an older check", () => {
  const { o, env } = sourceClone();
  const p = gaggleProject();
  // A check from before main moved left the earlier commit as the latest.
  const cache = join(env.XDG_DATA_HOME, "gaggle", "update-check");
  sh(tempDir(), ["mkdir", "-p", join(env.XDG_DATA_HOME, "gaggle")]);
  writeFileSync(cache, o.head() + "\n");
  o.work.write("new.txt", "x\n");
  o.work.codeCommit("one");
  o.work.git("push", "-q", "origin", "main");
  expect(runGaggle(tempDir(), ["update"], { env }).code).toBe(0);
  expect(readFileSync(cache, "utf8").trim()).toBe(o.head());
  expect(p.ok(["status"], { env: { ...env, GAGGLE_TEST_VERSION: o.head() } }).warnings).toEqual([]);
});
