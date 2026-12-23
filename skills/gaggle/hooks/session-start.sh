#!/bin/sh
# Session start notice, shipped with the gaggle skill.
#
# In a project that keeps a context history, prints `gaggle status` so that every
# session sees the graph before it starts work: the head, code commits made
# since the head node, drift, whether a report is behind, and open
# statements. Then it names the conventions the project follows (its own file, or
# gaggle's defaults where it has none) and the person's own instructions, which
# win over them. A
# harness that runs it as a session-start hook adds what it prints to the
# agent's context. Everywhere else it is silent.
#
# Set GAGGLE to use a gaggle other than the one on PATH.

GAGGLE=${GAGGLE:-gaggle}
INSTALL='curl -fsSL https://raw.githubusercontent.com/maximilliangeorge/gaggle/main/install.sh | sh'

# The graph lives in the repository's shared git folder, so a new worktree
# that has no .gaggle/ yet is found too.
common=$(git rev-parse --git-common-dir 2>/dev/null) || exit 0
[ -d "$common/gaggle/nodes" ] || exit 0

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
fi
exit 0
