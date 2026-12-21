// A line diff of two texts, for working documents (git is not asked, since
// the documents are gaggle's own).
export type DiffLine = { op: " " | "+" | "-"; text: string };

const lines = (s: string) => {
  const l = s.split("\n");
  if (l[l.length - 1] === "") l.pop();
  return l;
};

export function lineDiff(was: string, now: string): DiffLine[] {
  const a = lines(was);
  const b = lines(now);
  // Longest common subsequence, by table; documents are a few hundred lines.
  const w = b.length + 1;
  const t = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      t[i * w + j] = a[i] === b[j] ? t[(i + 1) * w + j + 1]! + 1 : Math.max(t[(i + 1) * w + j]!, t[i * w + j + 1]!);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      out.push({ op: " ", text: a[i]! });
      i++;
      j++;
    } else if (i < a.length && (j === b.length || t[(i + 1) * w + j]! >= t[i * w + j + 1]!)) out.push({ op: "-", text: a[i++]! });
    else out.push({ op: "+", text: b[j++]! });
  }
  return out;
}

export function lineCounts(was: string, now: string): { added: number; removed: number } {
  const d = lineDiff(was, now);
  return { added: d.filter((l) => l.op === "+").length, removed: d.filter((l) => l.op === "-").length };
}

// Keeps the changed lines and `context` unchanged lines around them; a gap is
// marked by a line with op " " and text "…".
export function hunks(d: DiffLine[], context = 3): DiffLine[] {
  const keep = new Array<boolean>(d.length).fill(false);
  d.forEach((l, i) => {
    if (l.op === " ") return;
    for (let k = Math.max(0, i - context); k <= Math.min(d.length - 1, i + context); k++) keep[k] = true;
  });
  const out: DiffLine[] = [];
  let gap = false;
  d.forEach((l, i) => {
    if (keep[i]) {
      if (gap && out.length) out.push({ op: " ", text: "…" });
      gap = false;
      out.push(l);
    } else gap = true;
  });
  return out;
}
