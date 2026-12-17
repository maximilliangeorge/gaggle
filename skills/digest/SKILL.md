---
name: digest
description: Write or rewrite a digest, the node that stands for a corpus (a named part of a gaggle graph's reasoning), so the context shows that part as one line. Use when `gaggle status` reports a stale digest, when the context has grown past about 40 statements and a group of them belongs together, or when asked to digest, fold, group or tidy a gaggle graph.
---

# digest

A **corpus** is a named part of the reasoning that nodes belong to. A **digest** is the node that stands for a corpus: one line saying what the corpus comes to, and a body with the full account. Once a digest stands for a corpus, `gaggle context` shows that one line in place of the corpus's nodes. A node in no corpus is **naked**: it belongs to the top and is shown in full.

The CLI writes no digest and judges none. It records which nodes a digest takes and reports when a digest is **stale**: a node joined its corpus, or a node of its corpus was superseded, after the digest was written.

## Reading at three depths

- `gaggle context`: a corpus as its digest's one line, as in `a1b2 [digest of sync, 22 nodes] <statement>`.
- `gaggle show <digest>`: the digest's body.
- `gaggle corpus <name>` for the statements of one corpus, or `gaggle context --unfold <name>` for the whole context with that corpus in full.

Open a corpus when the task reaches into it, or when the digest points at something it leaves out that the task needs. `gaggle corpus` lists every corpus with its digest and what it sits under.

## When a digest is worth writing

Nodes are committed naked. Do not name a corpus while working, and do not digest a short path: every digest is one more node to keep right.

Write the first digest when `gaggle status` shows more than about 40 statements in the context and a group of at least about 8 of them belongs together: they are about one part of the thing, and a task elsewhere would not need them one by one. Tell the person which groups you see and digest the ones they agree to.

Leave at the top what every session needs in full: the purpose, the scope, the rules for working, and anything labelled `open`. A node that belongs to two groups goes into both: name it in each digest.

## Writing a digest

1. Read the nodes in full: `gaggle show <node>…` for each one the digest will take.
2. Write the **statement**: one line saying what the corpus comes to, which stands alone as a premise. Not "Notes on syncing", but "The graph travels on one git branch, and pulling never discards a local direction".
3. Write the **body**, in paragraphs that each end with the short IDs of the nodes they rest on, as in `[p2 p4]`. Every node the digest takes is cited by at least one paragraph.
   - **Point at what is left out, without giving it.** "Branches that were deleted or moved on both sides have rules of their own. [p5 p9]" tells a reader when to open the corpus.
   - **Keep the reason for each rejected direction.** "Why not X" is asked often, and without the reason it costs an unfold.
   - **Name what is open.** An open statement inside a folded corpus is still counted by `status`, but nobody reads it unless the digest says it is there.
4. Commit it, naming each node it takes:

```
gaggle commit --digest-of sync --take p2 --take p4 --take p5 -m "<statement>" --body "<account>"
```

The digest lives at the top unless you place it: `--corpus <name>` puts it in another corpus, and that is what puts sync under that one. Set the author to `claude (digest)`.

Done when `gaggle context --brief` shows the digest's line and none of the nodes it took.

## Rewriting stale digests

`gaggle status` names the stale ones ("Corpora: 3 digests, 1 stale (sync); 12 naked nodes"). Until a stale digest is rewritten the context shows it with the nodes that joined since, so nothing is read wrongly; rewrite at the start of a session or when asked, not after every node.

Work from the lowest stale digest upward. `gaggle corpus` shows what sits under what. For each:

1. `gaggle show <digest>` lists what changed under `stale:`; its JSON names the nodes in `joined` and `superseded`. Read those nodes.
2. Look also for naked nodes that belong in this corpus, and take them in the new digest.
3. Rewrite only the paragraphs that cite a changed node, add paragraphs for what joined, and leave every other paragraph exactly as it was. Restate the one line only if what the corpus comes to has changed.
4. Commit the new digest in the same place as the old one, superseding it, and naming only the nodes it adds:

```
gaggle commit --digest-of sync --corpus <where the old one lived> --supersedes <old digest> --take <new node> -m "<statement>" --body "<account>"
```

A notice that the old digest "lived in" another place means the corpus moved: supersede again in the right place unless the move was meant.

5. Go one level up. The digest there is now stale, since the one below it was replaced. Read it against the new one. **If its wording still holds, confirm it and stop:**

```
gaggle commit --confirm <digest> -m "<digest> still covers <corpus>"
```

If it does not hold, rewrite it the same way and go up again.

Done when `gaggle status` reports no stale digest.

## When the top fills with digests

The same step works a level up: write a digest of a new corpus that takes the digests belonging together, as in `--digest-of infrastructure --take <digest of sync> --take <digest of storage>`. `gaggle commit --digest` writes the digest of the top itself, which names no corpus and takes no nodes: one line for the whole path.

## Refusals

- **"would have two digests in …":** a corpus has one current digest in each place. Add `--supersedes <the other one>`.
- **"under itself":** the digest would sit in a corpus that already sits under its own. Place it elsewhere.
- **In a merge**, two digests of one corpus from the two sides: supersede one of each pair on the merge commit, then rewrite the one that is left, which is stale.

To unfold a corpus for good, supersede its digest with a chore: `gaggle commit --chore -m "sync is read in full again" --supersedes <digest>`.
