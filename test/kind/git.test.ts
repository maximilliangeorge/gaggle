import { join } from "node:path";
import { GitKind } from "../../src/kind/git";
import { gitProject, Project, sh, tempDir } from "../helpers";
import { projectKindContract, type KindFixture } from "./contract";

function fixture(p: Project, remote?: { name: string; path: string }): KindFixture {
  return {
    dir: p.dir,
    kind: () => GitKind.detect(p.dir)!,
    write: (path, content) => p.write(path, content),
    record: () => void p.codeCommit(),
    visibleChanges: () => p.git("status", "--porcelain").split("\n").filter(Boolean),
    addRemote: () => {
      const path = join(tempDir(), "remote.git");
      sh(p.dir, ["git", "init", "-q", "--bare", path]);
      p.git("remote", "add", "origin", path);
      remote = { name: "origin", path };
      return "origin";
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
