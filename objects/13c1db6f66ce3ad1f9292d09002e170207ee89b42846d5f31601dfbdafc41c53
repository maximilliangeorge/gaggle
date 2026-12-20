#!/bin/sh
# Notice of a report that is out of date, shipped with the report skill.
#
# A report is a prose summary of the context, written for people. This finds
# every working document whose first line is a `<!-- report at <node> -->`
# marker (`baked at` before 2026-12-20) and prints one line per report that is
# behind:
#
#   The report CONTEXT.md is 2 statements behind (written at p7)
#
# A report is behind once a non-chore node is on the path after the node it
# was written at (`gaggle log --since <node> --no-chores`). Other branches,
# uncommitted edits and code changes never put it behind. The hook only says
# so; the agent offers the person an update.
#
# Run it by hand, or as an agent harness hook after Bash tool calls. When a
# tool call arrives on standard input (as JSON), it stays quiet unless the call
# ran a gaggle command that can move the path, and answers in the harness's
# PostToolUse format. Set GAGGLE to use a gaggle other than the one on PATH.
#
# In a worktree that uses gaggle but has no gaggle binary, it says so (after
# any gaggle command, in hook mode) instead of checking. Elsewhere it is quiet.

GAGGLE=${GAGGLE:-gaggle}
INSTALL='curl -fsSL https://raw.githubusercontent.com/maximilliangeorge/gaggle/main/install.sh | sh'
hook_mode=0
moves_path=1

if [ ! -t 0 ]; then
  input=$(cat)
  if [ -n "$input" ]; then
    hook_mode=1
    printf '%s' "$input" | grep -Eq '(^|[^[:alnum:]_./-])gaggle +[a-z]' || exit 0
    printf '%s' "$input" | grep -Eq 'gaggle +(commit|checkout|merge|cherry-pick|pull)' || moves_path=0
  fi
fi

say() {
  if [ "$hook_mode" -eq 1 ]; then
    escaped=$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g' | awk 'NR > 1 { printf "\\n" } { printf "%s", $0 }')
    printf '{"hookSpecificOutput":{"hookEventName":"PostToolUse","additionalContext":"%s"}}\n' "$escaped"
  else
    printf '%s\n' "$1"
  fi
}

# The worktree's .gaggle/files, found from the current folder upwards.
dir=$(pwd)
while [ "$dir" != "/" ] && [ ! -d "$dir/.gaggle/files" ]; do
  dir=$(dirname "$dir")
done
files="$dir/.gaggle/files"
[ -d "$files" ] || exit 0

if ! command -v "$GAGGLE" >/dev/null 2>&1; then
  say "gaggle is not on PATH, so the reports in this worktree were not checked.
Install it with: $INSTALL"
  exit 0
fi
[ "$moves_path" -eq 1 ] || exit 0

notices=$(
  find "$files" -type f | LC_ALL=C sort | while IFS= read -r f; do
    node=$(head -n 1 "$f" | sed -n -e 's/^<!-- report at \([0-9a-fA-F][0-9a-fA-F]*\) -->[[:space:]]*$/\1/p' -e 's/^<!-- baked at \([0-9a-fA-F][0-9a-fA-F]*\) -->[[:space:]]*$/\1/p')
    [ -n "$node" ] || continue
    name=${f#"$files"/}
    if ! out=$(cd "$dir" && "$GAGGLE" log --since "$node" --no-chores 2>/dev/null); then
      echo "The report $name names node $node, which gaggle cannot find; write it again"
      continue
    fi
    n=$(printf '%s' "$out" | grep -c .)
    if [ "$n" -eq 1 ]; then
      echo "The report $name is 1 statement behind (written at $node)"
    elif [ "$n" -gt 1 ]; then
      echo "The report $name is $n statements behind (written at $node)"
    fi
  done
)

[ -n "$notices" ] || exit 0
say "$notices"
