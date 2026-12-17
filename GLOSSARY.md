# Graph of reasoning

A graph of reasoning that lets a person and their agents store, backtrack through and explore different directions of thought without earlier or parallel directions leaking into the current one.

## Language

**Gaggle graph**:
The whole set of nodes and branches a project keeps. Say "the gaggle graph" when speaking to a person; "the graph" alone is fine inside these docs, where nothing else could be meant.
_Avoid_: The graph (to a person), knowledge base

**Node**:
One unit in the graph: a one-line statement, an optional longer body and a list of references.
_Avoid_: Commit, entry, record

**Statement**:
The one-line text every node carries. It is required, and each node has exactly one.
_Avoid_: Message, claim, title

**Chore**:
A node marked as tidy-up only, such as "fix typo". It is left out of merge lists and out of the context.
_Avoid_: Hygiene commit, minor edit

**Path**:
A node's ancestry, from the root down to that node.
_Avoid_: History, lineage, trail

**Branch**:
A named pointer to a node.
_Avoid_: Thesis, direction, track

**Head**:
The node the current session works from.
_Avoid_: Current node, cursor

**Reference**:
A pointer from a node to a file as it was when the node was made, or to an external resource.
_Avoid_: Attachment, link

**Store**:
The plain files that hold one project's graph.
_Avoid_: Repository, database

**Working document**:
A file inside the worktree's `.gaggle/files/` that is edited in place and has its own content on each branch.
_Avoid_: Doc, note, attachment

**Bake**:
A prose summary of the context, kept as a working document and written by an agent through the bake skill. Each paragraph cites the nodes it rests on.
_Avoid_: Snapshot, cache

**Corpus**:
A named part of the reasoning that nodes belong to. A node can be in several corpora, and a corpus exists only because nodes name it. The plural is corpora.

**Naked**:
A node that is in no corpus. It belongs to the top and is shown in full.

**Digest**:
The node that stands for a corpus: a statement of what the corpus's reasoning comes to, written so that other reasoning can rest on it without reading the corpus. A digest lives in another corpus, which puts its own corpus under that one. Say a corpus is summarised in its digest, as in "sync is summarised in the digest node a1b2".
_Avoid_: Summary (as a name for the node)

**Stale**:
The state of a digest or a bake that no longer covers what it stands for, because the nodes under it have changed since it was written.
_Avoid_: Drifted (for a digest or a bake)

**Drift**:
The state of a reference whose target has changed since the node was made.
_Avoid_: Stale link, rot

**Context**:
What an agent works from in a session, put together with gaggle's commands. The starting point is the nodes on the head's path, in order, minus superseded nodes and chores, plus any nodes named explicitly from other branches.
_Avoid_: Prompt

**Supersede**:
To mark an earlier node as replaced by a new one. It is set when the new node is made, and the replaced node then drops out of the context.
_Avoid_: Override, retract, delete

**Restate**:
To supersede a statement with one or more new statements that say the same thing in the form gaggle now asks for. It is how a graph follows a change to the conventions, since nodes are never rewritten.
_Avoid_: Migrate (for nodes), rewrite, clean up

**Merge**:
Joining two branches by hand. The merger writes the combined documents and settles the statements from both sides, then commits a node with two parents.
_Avoid_: Combine, reconcile
