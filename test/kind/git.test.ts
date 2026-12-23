import { join } from "node:path";
import { GitKind } from "../../src/kind/git";
import { gitProject, Project, sh, tempDir } from "../helpers";
import { projectKindContract, type KindFixture } from "./contract";

function fixture(p: Project, remote?: { name: string; path: string }): KindFixture {
  const paths = new Map<string, string>(remote ? [[remote.name, remote.path]] : []);
  return {
    dir: p.dir,
    kind: () => GitKind.detect(p.dir)!,
    write: (path, content) => p.write(path, content),
    record: () => void p.codeCommit(),
    visibleChanges: () => p.git("status", "--porcelain").split("\n").filter(Boolean),
    addRemote: () => {
      const path = join(tempDir(), "remote.git");
      sh(p.dir, ["git", "init", "-q", "--bare", path]);
      const name = paths.size === 0 ? "origin" : `remote${paths.size + 1}`;
      p.git("remote", "add", name, path);
      paths.set(name, path);
      remote ??= { name, path };
      return name;
    },
    remoteHolds: (name, content) => {
      p.write(".git/probe", content);
      const blob = p.git("hash-object", ".git/probe").trim();
      return Bun.spawnSync(["git", "--git-dir", paths.get(name)!, "cat-file", "-e", blob]).exitCode === 0;
    },
    cloneFromRemote: () => {
      if (!remote) throw new Error("addRemote first");
      const dir = join(tempDir(), "clone");
      sh(p.dir, ["git", "clone", "-q", remote.path, dir]);
      return fixture(new Project(dir), remote);
    },
  };
}

projectKindContract("git", () => fixture(gitProject()));
