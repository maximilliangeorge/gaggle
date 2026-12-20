#!/bin/sh
# Session start notice, shipped with the gaggle skill.
#
# In a project that keeps a context history, prints `gaggle status` so that every
# session sees the graph before it starts work: the head, code commits made
# since the head node, drift, whether a bake covers the context, and open
# statements. A harness that runs it as a session-start hook adds what it
# prints to the agent's context. Everywhere else it is silent.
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
exit 0
