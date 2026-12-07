#!/bin/sh
# Installs or updates gaggle: the command-line tool and its Claude Code plugin.
#
#   curl -fsSL https://raw.githubusercontent.com/maximilliangeorge/gaggle/main/install.sh | sh
#
# Keeps a source clone in ~/.local/share/gaggle/src (GAGGLE_SRC), builds it
# with Bun, puts the binary in ~/.local/bin (GAGGLE_BIN_DIR) and installs or
# refreshes the plugin from the clone. Running it again updates everything;
# `gaggle update` does the same.
set -eu

REPO=${GAGGLE_REPO:-https://github.com/maximilliangeorge/gaggle.git}
DATA=${XDG_DATA_HOME:-$HOME/.local/share}/gaggle
SRC=${GAGGLE_SRC:-$DATA/src}
BIN_DIR=${GAGGLE_BIN_DIR:-$HOME/.local/bin}

say() { printf 'gaggle install: %s\n' "$*"; }
die() { printf 'gaggle install: %s\n' "$*" >&2; exit 1; }

command -v git >/dev/null 2>&1 || die "git is required"
command -v bun >/dev/null 2>&1 || die "Bun is required: https://bun.sh"

if [ -d "$SRC/.git" ]; then
  say "updating the source in $SRC"
  git -C "$SRC" pull --ff-only -q || die "could not fast-forward $SRC; it may have local changes (git -C $SRC status)"
else
  say "cloning the source into $SRC"
  mkdir -p "$(dirname "$SRC")"
  git clone -q "$REPO" "$SRC" || die "could not clone $REPO"
fi

cd "$SRC"
commit=$(git rev-parse HEAD)
say "building $(printf '%s' "$commit" | cut -c1-7)"
bun install --frozen-lockfile --silent || die "bun install failed"
bun build src/main.ts --compile --define "GAGGLE_BUILD_COMMIT=\"$commit\"" --outfile dist/gaggle >/dev/null || die "the build failed"

mkdir -p "$BIN_DIR"
cp dist/gaggle "$BIN_DIR/gaggle.tmp"
mv "$BIN_DIR/gaggle.tmp" "$BIN_DIR/gaggle"
say "installed $BIN_DIR/gaggle"
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *) say "warning: $BIN_DIR is not on your PATH; add export PATH=\"$BIN_DIR:\$PATH\" to your shell profile" ;;
esac

if command -v claude >/dev/null 2>&1; then
  if claude plugin marketplace list 2>/dev/null | grep -q gaggle; then
    claude plugin marketplace update gaggle >/dev/null || die "could not refresh the plugin source"
    claude plugin update gaggle@gaggle >/dev/null || die "could not update the plugin"
    say "refreshed the Claude Code plugin; restart Claude Code sessions to load it"
  else
    claude plugin marketplace add "$SRC" >/dev/null || die "could not add the plugin source"
    claude plugin install gaggle@gaggle >/dev/null || die "could not install the plugin"
    say "installed the Claude Code plugin; restart Claude Code sessions to load it"
  fi
else
  say "Claude Code (claude) not found; to add the plugin later, run:"
  say "  claude plugin marketplace add $SRC"
  say "  claude plugin install gaggle@gaggle"
fi
