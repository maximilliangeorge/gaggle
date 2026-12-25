// The only place output formats live: every command's data as plain text.
import type * as C from "./commands";
import type * as U from "./update";

type Result =
  | Awaited<ReturnType<typeof C.init>>
  | ReturnType<typeof C.push>
  | ReturnType<typeof C.pull>
  | ReturnType<typeof C.status>
  | ReturnType<typeof C.commit>
  | ReturnType<typeof C.cherryPick>
  | ReturnType<typeof C.branchList>
  | ReturnType<typeof C.branchCreate>
  | ReturnType<typeof C.branchDelete>
  | ReturnType<typeof C.branchRename>
  | ReturnType<typeof C.checkout>
  | ReturnType<typeof C.merge>
  | ReturnType<typeof C.context>
  | ReturnType<typeof C.log>
  | ReturnType<typeof C.show>
  | ReturnType<typeof C.corpus>
  | ReturnType<typeof C.grep>
  | ReturnType<typeof C.diff>
  | ReturnType<typeof C.docDiff>
  | ReturnType<typeof C.refs>
  | ReturnType<typeof C.drift>
  | ReturnType<typeof U.update>
  | { type: "version"; version: string };

export type { Result };

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

const short = (pin: string) => (pin === "none" ? "none" : pin.slice(0, 7));

const counts = (a: number | null, r: number | null) => (a === null || r === null ? "" : `  (+${a} −${r})`);

export function refLine(r: C.RefView): string {
  if (r.url || r.pin === undefined) return `ref ${r.target}`;
  let s = `ref ${r.target} ${short(r.pin)}`;
  if (r.dirty) s += " dirty";
  if (r.drift) s += ` [drifted → ${short(r.drift.to)}]`;
  return s;
}

// What a digest stands for and how it stands, as in "digest of sync, 22 nodes, stale: 2 joined".
function digestMark(n: C.NodeView): string {
  let s = n.digestOf === null ? "digest of the top" : `digest of ${n.digestOf}`;
  const d = n.digest;
  if (!d) return s;
  s += `, ${plural(d.nodes, "node")}`;
  if (!d.stale) return s;
  const why = [
    ...(d.joined.length ? [`${d.joined.length} joined`] : []),
    ...(d.superseded.length ? [`${d.superseded.length} superseded`] : []),
  ];
  return `${s}, stale: ${why.length ? why.join(", ") : "a digest under it is stale"}`;
}

// A line of the context: a digest carries what it stands for, a node shown
// from a corpus carries the corpus.
function contextLine(n: C.NodeView): string {
  const tag = n.digestOf !== undefined ? `[${digestMark(n)}] ` : n.corpora?.length ? `[${n.corpora.join(", ")}] ` : "";
  return `${n.id} ${tag}${n.statement}${marks(n, false)}`;
}

function marks(n: C.NodeView, corpora = true): string {
  const m: string[] = [];
  if (n.chore) m.push("chore");
  if (corpora && n.digestOf !== undefined) m.push(n.digestOf === null ? "digest of the top" : `digest of ${n.digestOf}`);
  if (corpora && n.corpora?.length) m.push(`in ${n.corpora.join(", ")}`);
  if (n.supersededBy) m.push(`superseded by ${n.supersededBy}`);
  if (n.labels.length) m.push(...n.labels.map((l) => `label: ${l}`));
  return m.length ? `  (${m.join(", ")})` : "";
}

const indent = (text: string, by = "  ") =>
  text
    .split("\n")
    .map((l) => (l ? by + l : l))
    .join("\n");

function nodeBlock(n: C.NodeView): string {
  const lines = [contextLine(n)];
  if (n.body) lines.push(indent(n.body));
  for (const r of n.refs ?? []) lines.push(`  ${refLine(r)}`);
  return lines.join("\n");
}

function fullNode(n: C.NodeView): string {
  const lines = [`node ${n.fullId}`];
  for (const p of n.parents) lines.push(`parent ${p}`);
  for (const s of n.supersedes) lines.push(`supersedes ${s}`);
  if (n.supersededBy) lines.push(`superseded by ${n.supersededBy}`);
  if (n.chore) lines.push("chore");
  if (n.from) lines.push(`from ${n.from}`);
  for (const c of n.corpora ?? []) lines.push(`corpus ${c}`);
  if (n.digestOf !== undefined) lines.push(digestMark(n));
  if (n.takes?.length) lines.push(`takes ${n.takes.join(" ")}`);
  if (n.confirms) lines.push(`confirms ${n.confirms}`);
  if (n.code) lines.push(`code ${n.code.branch ?? "(no branch)"} ${short(n.code.commit)}`);
  for (const r of n.refs ?? []) lines.push(refLine(r));
  for (const l of n.labels) lines.push(`label ${l}`);
  if (n.documents?.length) lines.push(`documents ${n.documents.join(", ")}`);
  lines.push(`author ${n.author}`, `date ${n.date}`, "", indent(n.statement, "    "));
  if (n.body) lines.push("", indent(n.body, "    "));
  return lines.join("\n");
}

function docChanges(changes: { path: string; change: string }[]): string[] {
  return changes.map((c) => `  ${c.change.padEnd(8)} ${c.path}`);
}

export function renderText(r: Result): string {
  switch (r.type) {
    case "init": {
      if ("already" in r && r.already) {
        return r.worktreeCreated
          ? `This project already has a context history; this worktree is set up on ${r.branch ?? "a detached head"}.`
          : `This project already has a context history (${r.store}).`;
      }
      if ("pulled" in r && r.pulled) {
        const lines = [`Pulled ${r.pulled.remote}'s context history: ${r.pulled.nodes} nodes, ${r.pulled.branches} branches. On branch ${r.branch}.`];
        if (r.hint) lines.push(r.hint.replace(/^./, (c) => c.toUpperCase()) + ".");
        return lines.join("\n");
      }
      return `Made an empty context history in ${r.store} with branch ${r.branch}. The first commit becomes the root.`;
    }
    case "push": {
      const lines = [`Pushed the context history (${r.nodes} nodes, ${r.branches} branches) to ${r.remote}'s gaggle branch.`];
      if (r.keptHere.length) {
        const n = r.keptHere.length;
        const names = r.keptHere.slice(0, 5).join(", ") + (n > 5 ? ` and ${n - 5} more` : "");
        lines.push(
          `Not sent: what was read of ${n} file${n === 1 ? "" : "s"} that git does not hold in that version (${names}). The copies stay on this machine; the nodes and the file names are sent.`,
        );
      }
      return lines.join("\n");
    }
    case "pull": {
      const lines = [`Pulled from ${r.remote}: ${r.newNodes} new node${r.newNodes === 1 ? "" : "s"}.`];
      if (r.created.length) lines.push(`New branches: ${r.created.join(", ")}`);
      if (r.fastForwarded.length) lines.push(`Moved on: ${r.fastForwarded.join(", ")}`);
      for (const d of r.diverged) {
        lines.push(`${d.name} moved on both sides: kept local ${d.local}; ${r.remote} has ${d.remote} (gaggle merge ${d.remote} to bring it in)`);
      }
      if (r.notRecreated.length) lines.push(`Not recreated (deleted here): ${r.notRecreated.join(", ")}`);
      if (r.headMoved) lines.push("The head followed its branch; working documents were updated.");
      return lines.join("\n");
    }
    case "version":
      return `gaggle ${r.version}`;
    case "update":
      if (r.upToDate) return `gaggle is up to date (${short(r.to)}).`;
      return [
        `Updated gaggle ${short(r.from)} → ${short(r.to)}${r.commits === undefined ? "" : ` (${r.commits} commit${r.commits === 1 ? "" : "s"})`}.`,
        "Plugin refreshed; restart Claude Code sessions to load the new skills.",
        ...(r.conventionsChanged
          ? ["gaggle's default conventions changed. A project with its own conventions.md keeps it as it is; ask your agent there what is new in the defaults."]
          : []),
      ].join("\n");
    case "status": {
      const lines: string[] = [`Project: ${r.project}`];
      const at = r.head ? `at ${r.head.id}: ${r.head.statement}` : "with no nodes yet";
      lines.push(r.branch ? `On branch ${r.branch} ${at}` : `Head detached ${at}`);
      if (r.branchTip) {
        lines.push(`${r.branch} has moved on to ${r.branchTip} since this worktree's head; gaggle checkout ${r.branch} to follow it (commit document edits first)`);
      }
      if (r.merge) lines.push(`Merging ${r.merge.theirs}: ${r.merge.toSettle.length} statements to keep or supersede (${r.merge.toSettle.join(" ")})`);
      if (r.documents.length) lines.push("Changed working documents:", ...docChanges(r.documents));
      else lines.push("Working documents: no changes");
      let code = r.code ? `Code: ${r.code.branch ?? "(no branch)"} ${short(r.code.commit)}` : "Code: no commits yet";
      if (r.codeSince) {
        code += `; ${plural(r.codeSince.commits, "commit")} since the head node was made (git log ${short(r.codeSince.commit)}..HEAD)`;
      }
      lines.push(code);
      if (r.pairedBranch) {
        lines.push(
          `The code is on ${r.pairedBranch}, which has a gaggle branch of the same name, but this worktree is on the gaggle branch ${r.branch}; gaggle checkout ${r.pairedBranch} if the work belongs there`,
        );
      }
      lines.push(
        r.drifted
          ? `Drift: ${plural(r.drifted, "drifted reference")} in ${plural(r.driftedFiles, "file")} (gaggle drift)`
          : "Drift: 0 drifted references",
      );
      lines.push(`Context: ${plural(r.statements, "statement")}`);
      // A report is a copy for readers; it is named only where one exists.
      for (const b of r.reports) {
        lines.push(
          b.since === null
            ? `Report: ${b.path} names node ${b.at}, which is not in this context history`
            : `Report: ${b.path} is ${b.since ? `${plural(b.since, "statement")} behind` : "up to date"} (written at ${b.at})`,
        );
      }
      if (r.corpora) {
        const c = r.corpora;
        const growth = c.sinceTidy === null ? ", not tidied yet" : c.sinceTidy ? `, ${c.sinceTidy} since the last tidy pass` : "";
        const stale = c.stale.length ? `, ${c.stale.length} stale (${c.stale.join(", ")})` : "";
        lines.push(`Corpora: ${plural(c.digests, "digest")}${stale}; ${plural(c.naked, "naked node")}${growth}`);
      }
      if (r.open) lines.push(`Open: ${plural(r.open, "statement")} not agreed yet (gaggle context --label open --brief)`);
      lines.push(
        r.everPushed
          ? `Push: ${r.unpushed} node${r.unpushed === 1 ? "" : "s"} not pushed`
          : `Push: never pushed (${r.unpushed} node${r.unpushed === 1 ? "" : "s"})`,
      );
      return lines.join("\n");
    }
    case "commit":
    case "cherry-pick": {
      const where = r.branch ?? "off-branch";
      const lines = [`[${where} ${r.node.id}] ${r.node.statement}`];
      if (r.type === "commit") {
        if (r.merged) lines.push(`Merged ${r.merged}.`);
        lines.push(...docChanges(r.documents));
        for (const f of r.alsoResting) {
          if (f.nodes.length) lines.push(`Also resting on ${f.target}:`, ...f.nodes.map((n) => `  ${n.id} ${n.statement}`));
          else lines.push(`Also resting on ${f.target}: ${f.statements} statements (gaggle refs ${f.target})`);
        }
        if (r.alike.length) lines.push("About the same thing, by their words. Most can hold beside the new one, and then stay:", ...r.alike.map((n) => `  ${n.id} ${n.statement}`));
        if (r.alike.length || r.alsoResting.some((f) => f.nodes.length)) {
          lines.push(
            `If one of these can no longer hold beside ${r.node.id}, supersede it: gaggle commit --chore -m "<node> is replaced by ${r.node.id}" --supersedes <node>`,
          );
        }
        if (r.open) {
          const more = r.open.statements - r.open.nodes.length;
          lines.push(
            `Open: ${r.open.statements} statement${r.open.statements === 1 ? "" : "s"} not agreed yet${r.open.statements > 1 ? ", newest first" : ""}:`,
            ...r.open.nodes.map((n) => `  ${n.id} ${n.statement}`),
            ...(more > 0 ? [`  and ${more} more (gaggle context --label open --brief)`] : []),
            `If ${r.node.id} settles one of these, supersede it: gaggle commit --chore -m "<node> is settled by ${r.node.id}" --supersedes <node>`,
          );
        }
      } else lines.push(`  from ${r.from}`);
      lines.push(`Project: ${r.project}`);
      return lines.join("\n");
    }
    case "branch-list":
      return r.branches
        .map((b) => `${b.current ? "*" : " "} ${b.name}  ${b.tip ? `${b.tip} ${b.statement}` : "(no nodes)"}`)
        .join("\n");
    case "branch-create":
      return `Made branch ${r.name} at ${r.at ?? "the start"}${r.switched ? "; this worktree is now on it" : ` (gaggle checkout ${r.name} to work on it)`}.`;
    case "branch-delete":
      return `Deleted branch ${r.name}${r.tip ? ` (was ${r.tip}; its nodes stay reachable by ID)` : ""}.`;
    case "branch-rename":
      return `Renamed branch ${r.from} to ${r.to}.`;
    case "checkout": {
      const at = r.head ? `${r.head.id}: ${r.head.statement}` : "the start (no nodes yet)";
      const lines = [r.branch ? `On branch ${r.branch} at ${at}` : `Head at ${at}, not on a branch. To make nodes from here, run gaggle branch <name>.`];
      if (r.documents.length) lines.push(`Working documents swapped: ${r.documents.join(", ")}`);
      return lines.join("\n");
    }
    case "merge-abort":
      return `Aborted the merge of ${r.theirs}; working documents are back as they were.`;
    case "merge-noop":
      return `${r.theirs} is already part of this path; nothing to merge.`;
    case "merge-ff":
      return [
        `${r.ours} had nothing of its own since ${r.theirs} split off, so it moved on to ${r.head.id} with no merge node (gaggle merge --no-ff for the manual pass).`,
        `${plural(r.statements.length, "statement")} taken:`,
        ...r.statements.map((n) => `  ${n.id} ${n.statement}`),
        ...r.documents.map((d) => `  swapped ${d}`),
      ].join("\n");
    case "merge": {
      const lines = [`Merging ${r.theirs} into ${r.ours}${r.base ? ` (they split after ${r.base})` : " (no shared node)"}.`, ""];
      lines.push("Statements to keep or supersede:");
      lines.push(`  on ${r.ours}:`, ...(r.oursStatements.length ? r.oursStatements.map((n) => `    ${n.id} ${n.statement}`) : ["    (none)"]));
      lines.push(`  on ${r.theirs}:`, ...(r.theirsStatements.length ? r.theirsStatements.map((n) => `    ${n.id} ${n.statement}`) : ["    (none)"]));
      lines.push("", `Working documents are ${r.ours}'s. Read-only copies beside them:`);
      lines.push(`  ${r.theirsDir}/  ${r.theirs}'s versions`, `  ${r.baseDir}/  versions from before the split`);
      for (const d of r.documents) lines.push(`  ${d.path}: ${d.state}`);
      lines.push("", `Finish with gaggle commit -m "<statement>" --keep <node> / --supersedes <node> (or --keep-rest), or back out with gaggle merge --abort.`);
      return lines.join("\n");
    }
    case "context": {
      const blocks = r.nodes.map((n) => (r.brief ? contextLine(n) : nodeBlock(n)));
      const sep = r.brief ? "\n" : "\n\n";
      let out = blocks.length ? blocks.join(sep) : `(no statements on ${r.scope})`;
      if (r.with.length) {
        out += `\n\nNamed from elsewhere:\n` + r.with.map((n) => (r.brief ? `${n.id} ${n.statement}` : nodeBlock(n))).join(sep);
      }
      return out;
    }
    case "log":
      return r.nodes.map((n) => `${n.id} ${n.statement}${marks(n)}`).join("\n");
    case "show":
      return r.nodes.map(fullNode).join("\n\n");
    case "corpus-list": {
      const digests = (ds: { id: string; stale: boolean }[]) =>
        ds.length ? `digest ${ds.map((d) => `${d.id}${d.stale ? " (stale)" : ""}`).join(", ")}` : "no digest";
      const lines = r.corpora.map(
        (c) => `${c.name}  ${plural(c.nodes, "node")}  ${digests(c.digests)}${c.under.length ? `  under ${c.under.join(", ")}` : ""}`,
      );
      lines.push(`(the top)  ${plural(r.top.naked, "naked node")}  ${digests(r.top.digests)}`);
      return lines.join("\n");
    }
    case "corpus":
      return [
        ...(r.renamedFrom ? [`${r.renamedFrom} is now ${r.name}`] : []),
        ...r.digests.map(contextLine),
        ...r.nodes.map((n) => (n.digestOf !== undefined ? contextLine(n) : `${n.id} ${n.statement}${marks(n, false)}`)),
      ].join("\n");
    case "grep":
      return r.nodes
        .map((n) => [`${n.id} ${n.statement}${marks(n)}`, ...n.matchingLines.map((l) => `    ${l.trim()}`)].join("\n"))
        .join("\n");
    case "diff": {
      const side = (s: { name: string; nodes: C.NodeView[] }, other: string) =>
        [`On ${s.name}, not on ${other}:`, ...(s.nodes.length ? s.nodes.map((n) => `  ${n.id} ${n.statement}`) : ["  (none)"])].join("\n");
      return `${side(r.a, r.b.name)}\n\n${side(r.b, r.a.name)}`;
    }
    case "docdiff":
      return [`--- ${r.doc} at ${r.a}`, `+++ ${r.doc} at ${r.b}${r.gone ? " (deleted)" : ""}`, ...(r.lines.length ? r.lines.map((l) => `${l.op}${l.text}`) : ["(no change)"])].join("\n");
    case "refs":
      return r.nodes.map((n) => `${n.id} ${n.statement}${marks(n)}\n${(n.refs ?? []).map((x) => `  ${refLine(x)}`).join("\n")}`).join("\n");
    case "drift": {
      // One block per file: the nodes resting on it, then the commands that show the change.
      const files = new Map<string, C.DriftEntry[]>();
      for (const d of r.drifted) files.set(d.target, [...(files.get(d.target) ?? []), d]);
      return [...files.entries()]
        .map(([target, entries]) => {
          const lines = [entries.every((d) => d.deleted) ? `${target} (deleted)` : target];
          const diffs = new Map<string, string[]>();
          for (const d of entries) {
            const from = d.content ? "as read" : short(d.from);
            lines.push(`  ${d.node}  "${d.statement}"  ${from} → ${short(d.to)}${counts(d.added, d.removed)}`);
            if (d.diff) diffs.set(d.diff, [...(diffs.get(d.diff) ?? []), d.node]);
          }
          for (const [cmd, nodes] of diffs) lines.push(`  ${cmd}${diffs.size > 1 ? `  (${nodes.join(" ")})` : ""}`);
          return lines.join("\n");
        })
        .join("\n\n");
    }
  }
}
