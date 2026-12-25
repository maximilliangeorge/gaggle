#!/bin/sh
# Session start notice, shipped with the gaggle skill.
#
# In a project that keeps a context history, prints `gaggle status` so that every
# session sees the graph before it starts work: the head, code commits made
# since the head node, drift, whether a report is behind, and open
# statements. Then it names the conventions the project follows (its own file, or
# gaggle's defaults where it has none) and the person's own instructions, which
# win over them, and says the two rules that a session needs even when it opens
# nothing else. In a clone that has not pulled the project's context history
# yet, it names `gaggle init` instead. A
# harness that runs it as a session-start hook adds what it prints to the
# agent's context. Everywhere else it is silent.
#
# Set GAGGLE to use a gaggle other than the one on PATH.

GAGGLE=${GAGGLE:-gaggle}
INSTALL='curl -fsSL https://raw.githubusercontent.com/maximilliangeorge/gaggle/main/install.sh | sh'

# The graph lives in the repository's shared git folder, so a new worktree
# that has no .gaggle/ yet is found too.
common=$(git rev-parse --git-common-dir 2>/dev/null) || exit 0
if [ ! -d "$common/gaggle/nodes" ]; then
  # A clone in which `gaggle init` has not been run. A remote whose context
  # history git fetched has a remote-tracking `gaggle` branch. The commits
  # `gaggle push` makes on it are known by their message, so that a code branch
  # of that name says nothing. The message is there in a partial clone too,
  # where looking for files could make git fetch them.
  found=$(git for-each-ref --format='%(refname) %(contents:subject)' 'refs/remotes/*/gaggle' 2>/dev/null |
    sed -n -e 's|^refs/remotes/\(.*\)/gaggle context history$|\1|p' -e 's|^refs/remotes/\(.*\)/gaggle gaggle graph$|\1|p')
  [ -n "$found" ] || exit 0
  # `gaggle init` asks one remote: origin, or the first one where there is no origin.
  asked=$(git remote | grep -x origin || git remote | head -n 1)
  if printf '%s\n' "$found" | grep -Fqx -e "$asked"; then
    remote=$asked
    run='`gaggle init`'
  else
    remote=$(printf '%s\n' "$found" | head -n 1)
    run="\`gaggle init\` and then \`gaggle pull $remote\`"
  fi
  echo "This project records its reasoning in a context history, which this clone has not pulled from $remote yet. Before you start, run $run, then open the gaggle skill."
  command -v "$GAGGLE" >/dev/null 2>&1 || echo "gaggle is not on PATH. Install it first with: $INSTALL"
  exit 0
fi

echo "This project records its reasoning in a context history. Use the gaggle skill before relying on it or adding to it."
if ! command -v "$GAGGLE" >/dev/null 2>&1; then
  echo "gaggle is not on PATH, so the context history cannot be read. Install it with: $INSTALL"
  exit 0
fi
echo
echo '$ gaggle status'
"$GAGGLE" status 2>&1
# Looked for after `gaggle status`, which puts the working documents in place in
# a new worktree.
top=$(git rev-parse --show-toplevel 2>/dev/null)
conventions="$top/.gaggle/files/conventions.md"
which="this project's conventions"
if [ ! -f "$conventions" ]; then
  # Left to the skill to say, many sessions looked for the project's file, found
  # none and never read the defaults.
  conventions="$(cd "$(dirname "$0")/.." && pwd)/conventions.md"
  which="the conventions this project follows, which are gaggle's defaults"
fi
if [ -f "$conventions" ]; then
  # A command that shows only their lines on this. Told to read the files again,
  # sessions did, and still followed the skill where the two differ.
  own=
  for file in CLAUDE.md .claude/CLAUDE.md CLAUDE.local.md AGENTS.md; do
    [ -f "$top/$file" ] && own="$own \"$top/$file\""
  done
  [ -f "$HOME/.claude/CLAUDE.md" ] && own="$own \"$HOME/.claude/CLAUDE.md\""
  echo
  echo "Before you start, whatever the task, open the gaggle skill and read $which: $conventions. The skill says how to record, and how to replace what is no longer true. The conventions say what to record, also of what the person only mentions, and how statements are worded and read."
  if [ -n "$own" ]; then
    echo "Then look up the person's own rules for the context history, also when you have read these files already: grep -n -i \"gaggle\\|context history\"$own"
    echo "Each rule it finds wins over the skill and the conventions, for example one to ask before recording."
  fi
  # Without this line, sessions read the conventions and then only searched the
  # statements, and missed what they had no word for.
  echo "Then read every statement: gaggle context --brief, not cut short or filtered. A search finds only what you already thought of, and what the person said earlier may bear on your task under another word."
  # These stand in the skill as well. Many sessions never open it, whatever the
  # lines above say. Without the first four, a rule that the person changed was
  # recorded beside the old one as a conflict, and later sessions, finding that
  # the rules contradict each other, followed neither.
  echo
  echo "Rules for every task:"
  echo "- The person's newest word holds. When they say how something is, or is to be from now on, and a statement about the same thing says otherwise, record what they say and supersede the old statement in the same commit (--supersedes <node>), also when they do not mention the old one. Do not record the two as a conflict, and do not ask which one holds. What they tell you that their team decided counts as their word."
  # Without this line, sessions also replaced what the new statement only adds to.
  echo "- Supersede only what can no longer be true or be followed beside the new statement. Two demands on the same thing that can both be met both stand: record the new one and supersede nothing. When a statement says two things and one of them is replaced, restate the other in the new statement."
  echo "- When a figure changes, what was worked out from it changes too. Look for it (gaggle grep), work it out again, and supersede it in the same commit, also when the person does not mention it. So record a figure somebody worked out, such as a total, a quantity or a date, together with what it was worked out from."
  echo "- Nothing else replaces a statement. A file, a tool, somebody else's remark or a problem you find leaves it standing: record that with --label open, and name the statement in the body. An open statement suspends nothing: until the person settles it, do as the agreed statement says, and tell them the doubt. And when the work they ask for would undo a decision they do not mention, ask before you do that part."
  echo "- An exception for a time ends when its reason does. Then what held before holds again: supersede the exception."
  echo "- Before you finish, record what the person decided or told you anywhere in this conversation, also when their last message is only a thank-you: decisions, plans and orders with their figures, and a new figure that a recorded rule depends on. Word a rule by the work it is about (\"Reports open with a summary\"), not by who was told, so that every later session follows it."
  echo "- Follow every statement that covers what you make or answer, also when the task does not mention it. The list runs from old to new: where two cannot both hold, the later one does. What a statement replaced is still found with gaggle grep <word>."
  echo "- When your task changes something that a recorded decision covers, and the decision was never carried out there: if what is missing is small and easy to undo, carry it out in that part, say so, and ask whether to keep it. Otherwise finish the task and ask first. Never change something the person set after that decision: ask first."
fi
exit 0
