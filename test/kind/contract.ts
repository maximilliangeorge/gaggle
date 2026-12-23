// The project-kind contract. Written against the ProjectKind interface, not a
// particular kind: a kind passes only when this whole suite passes.
import { describe, expect, test } from "bun:test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Refusal } from "../../src/errors";
import type { ProjectKind } from "../../src/kind/types";
import { sha256, Store } from "../../src/store";

export interface KindFixture {
  // A fresh project of this kind with one recorded file, README.md.
  dir: string;
  kind(): ProjectKind;
  write(path: string, content: string): void;
  // Makes the project's current files its recorded version (git: a commit).
  record(): void;
  // Paths the project itself reports as changed (git: git status).
  visibleChanges(): string[];
  // Adds an empty remote, one more each time, and returns its name.
  addRemote(): string;
  // Whether this content was ever sent to the remote, in what it holds now or in its past.
  remoteHolds(remote: string, content: string): boolean;
  // A second copy of the project that shares this project's remote.
  cloneFromRemote(): KindFixture;
}

export function projectKindContract(name: string, make: () => KindFixture) {
  describe(`project kind contract: ${name}`, () => {
    test("sets up and locates the store, shared and stable across instances", () => {
      const f = make();
      const a = f.kind();
      const store = new Store(a.storeDir);
      store.create();
      expect(f.kind().storeDir).toBe(a.storeDir);
      expect(new Store(f.kind().storeDir).exists()).toBe(true);
      expect(a.worktreeDir.endsWith(".gaggle")).toBe(true);
    });

    test("hides the worktree's .gaggle/ from the project", () => {
      const f = make();
      const k = f.kind();
      k.hideWorktreeDir();
      k.hideWorktreeDir(); // twice is harmless
      mkdirSync(join(k.worktreeDir, "files"), { recursive: true });
      writeFileSync(join(k.worktreeDir, "files", "doc.md"), "x\n");
      writeFileSync(join(k.worktreeDir, "HEAD"), "\n");
      expect(f.visibleChanges()).toEqual([]);
    });

    test("reports the code version, which changes when files are recorded", () => {
      const f = make();
      const before = f.kind().code();
      f.write("a.txt", "a\n");
      f.record();
      const after = f.kind().code();
      if (before === null) {
        expect(after).toBe(null);
        return;
      }
      expect(after).not.toBe(null);
      expect(after!.commit).not.toBe(before.commit);
    });

    test("pins a clean file; an unrecorded edit is marked dirty or pinned elsewhere", () => {
      const f = make();
      f.write("a.txt", "one\n");
      f.record();
      const k = f.kind();
      const clean = k.pin("a.txt");
      expect(clean.dirty).toBe(false);
      f.write("a.txt", "one\ntwo\n");
      const edited = f.kind().pin("a.txt");
      expect(edited.dirty || edited.pin !== clean.pin).toBe(true);
    });

    test("detects drift with the new version and line counts", () => {
      const f = make();
      f.write("a.txt", "one\ntwo\nthree\n");
      f.record();
      const { pin } = f.kind().pin("a.txt");
      expect(f.kind().drift("a.txt", pin)).toBe(null);
      f.write("other.txt", "unrelated\n");
      f.record();
      expect(f.kind().drift("a.txt", pin)).toBe(null);
      f.write("a.txt", "one\n2\nthree\nfour\n");
      f.record();
      const d = f.kind().drift("a.txt", pin);
      expect(d).not.toBe(null);
      expect(d!.added).toBe(2);
      expect(d!.removed).toBe(1);
      expect(d!.to).not.toBe(pin);
      expect(f.kind().pin("a.txt").pin).toBe(d!.to);
    });

    test("a file read before it was recorded drifts only when recorded with other content", () => {
      const f = make();
      f.write("a.txt", "one\n");
      f.record();
      f.write("a.txt", "one\ntwo\n");
      const { pin } = f.kind().pin("a.txt");
      const read = Buffer.from("one\ntwo\n");
      expect(f.kind().drift("a.txt", pin, read)).toBe(null);
      f.write("other.txt", "unrelated\n");
      f.record(); // records a.txt too, as it was read
      expect(f.kind().drift("a.txt", pin, read)).toBe(null);
      f.write("a.txt", "one\ntwo\nthree\n");
      f.record();
      const d = f.kind().drift("a.txt", pin, read);
      expect(d).not.toBe(null);
      expect([d!.added, d!.removed]).toEqual([1, 0]);
    });

    test("says whether a code branch exists", () => {
      const f = make();
      const code = f.kind().code();
      if (code?.branch) expect(f.kind().hasBranch(code.branch)).toBe(true);
      expect(f.kind().hasBranch("no-such-branch")).toBe(false);
    });

    test("counts the versions recorded since an earlier one", () => {
      const f = make();
      const start = f.kind().code();
      if (start === null) return;
      expect(f.kind().commitsSince(start.commit)).toBe(0);
      f.write("a.txt", "a\n");
      f.record();
      f.write("a.txt", "b\n");
      f.record();
      expect(f.kind().commitsSince(start.commit)).toBe(2);
      expect(f.kind().commitsSince("0".repeat(40))).toBe(null);
    });

    test("push and pull round trip, including a remote that already has a graph", () => {
      const f = make();
      const k = f.kind();
      expect(k.defaultRemote()).toBe(null);
      const remote = f.addRemote();
      expect(k.defaultRemote()).toBe(remote);
      expect(k.fetchGraph(remote)).toBe(null);
      expect(k.pushedNodeIds()).toBe(null);

      const store = new Store(k.storeDir);
      store.create();
      const id = store.putNode("author a\ndate d\n\nA statement\n");
      const obj = store.putObject("document text\n");
      store.casBranch("main", undefined, id);
      store.casBranch("topic/one", undefined, "");
      k.pushGraph(remote);
      expect([...k.pushedNodeIds()!]).toEqual([id]);

      const g = f.cloneFromRemote();
      const k2 = g.kind();
      const files = k2.fetchGraph(remote)!;
      expect(files).not.toBe(null);
      const text = (p: string) => Buffer.from(files.get(p)!).toString("utf8");
      expect(text(`nodes/${id}`)).toBe("author a\ndate d\n\nA statement\n");
      expect(text(`objects/${obj}`)).toBe("document text\n");
      expect(text("branches/main").trim()).toBe(id);
      expect(files.has("branches/topic/one")).toBe(true);

      // A second push from a graph that lacks the remote's nodes is refused.
      const store2 = new Store(k2.storeDir);
      store2.create();
      store2.putNode("author b\ndate d\n\nOther\n");
      expect(() => k2.pushGraph(remote)).toThrow(Refusal);
      // Once it has them, the push goes through and both sides see both nodes.
      for (const [path, data] of files) {
        if (path.startsWith("nodes/")) store2.putNode(Buffer.from(data).toString("utf8"));
      }
      k2.pushGraph(remote);
      const back = k.fetchGraph(remote)!;
      expect([...back.keys()].filter((p) => p.startsWith("nodes/"))).toHaveLength(2);
    });

    test("a push leaves withheld objects behind, also from an earlier push to another remote", () => {
      const f = make();
      const k = f.kind();
      const first = f.addRemote();
      const store = new Store(k.storeDir);
      store.create();
      store.putNode("author a\ndate d\n\nA statement\n");
      const kept = store.putObject("document text\n");
      const secret = store.putObject("secret\n");
      expect([...k.pushGraph(first, new Set([secret]))]).toEqual([secret]);
      expect([...k.fetchGraph(first)!.keys()].filter((p) => p.startsWith("objects/"))).toEqual([`objects/${kept}`]);
      // Sent once, it stays there: leaving it out now would only take it from new clones.
      expect([...k.pushGraph(first)]).toEqual([]);
      expect([...k.pushGraph(first, new Set([secret]))]).toEqual([]);
      expect(k.fetchGraph(first)!.has(`objects/${secret}`)).toBe(true);
      // Another remote gets neither the object nor the history that holds it.
      const second = f.addRemote();
      expect([...k.pushGraph(second, new Set([secret]))]).toEqual([secret]);
      expect(f.remoteHolds(second, "secret\n")).toBe(false);
      expect(f.remoteHolds(second, "document text\n")).toBe(true);
    });

    test("finds a recorded version of a file by its hash, and no unrecorded one", () => {
      const f = make();
      f.write("a.txt", "one\n");
      f.record();
      f.write("a.txt", "two\n");
      f.record();
      f.write("a.txt", "never recorded\n");
      const k = f.kind();
      expect(Buffer.from(k.recorded("a.txt", sha256("one\n"))!).toString()).toBe("one\n");
      expect(Buffer.from(k.recorded("a.txt", sha256("two\n"))!).toString()).toBe("two\n");
      expect(k.recorded("a.txt", sha256("never recorded\n"))).toBe(null);
      expect(k.recorded("other.txt", sha256("one\n"))).toBe(null);
    });
  });
}
