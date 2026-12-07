#!/bin/sh
# new-plugin.sh — scaffold a new plugin from the template.
#
# Usage: scripts/new-plugin.sh <plugin-id>
#
# Copies templates/plugin-template/ to plugins/<plugin-id>/, renames the
# example files, substitutes the id, and runs the catalog validator.
# The id must match ^[a-z0-9-]+$ (the PluginManifestSchema rule) and must
# not start with "core-" (core plugins stay in the monorepo).
set -eu

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(dirname "$SCRIPT_DIR")
TEMPLATE_DIR="$REPO_ROOT/templates/plugin-template"

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <plugin-id>" >&2
  exit 1
fi

ID="$1"

case "$ID" in
  *[!a-z0-9-]* | '' | -* | *-)
    echo "error: plugin id must match ^[a-z0-9-]+$ (lowercase letters, digits, hyphens; no leading/trailing hyphen)" >&2
    exit 1
    ;;
esac

case "$ID" in
  core-*)
    echo "error: plugin id must not start with 'core-' — core plugins stay in the monorepo" >&2
    exit 1
    ;;
esac

DEST="$REPO_ROOT/plugins/$ID"
if [ -e "$DEST" ]; then
  echo "error: plugins/$ID already exists" >&2
  exit 1
fi

if [ ! -d "$TEMPLATE_DIR" ]; then
  echo "error: template directory not found: $TEMPLATE_DIR" >&2
  exit 1
fi

mkdir -p "$REPO_ROOT/plugins"
cp -r "$TEMPLATE_DIR" "$DEST"

# Rename the example-named files to the plugin id (only when the name
# actually contains the placeholder id).
for f in "$DEST/compile/example-plugin.test.ts" "$DEST/daemon/example-plugin.go" "$DEST/tests/manifest.test.ts"; do
  if [ -f "$f" ]; then
    dir=$(dirname "$f")
    base=$(basename "$f")
    newbase=$(printf '%s' "$base" | sed "s/example-plugin/$ID/")
    if [ "$newbase" != "$base" ]; then
      mv "$f" "$dir/$newbase"
    fi
  fi
done

# Substitute the id in file contents (plugin.json id, hook pluginId,
# README title, test descriptions). The template uses "example-plugin"
# as its placeholder id everywhere it appears.
grep -rl 'example-plugin' "$DEST" | while IFS= read -r file; do
  tmp=$(mktemp)
  sed "s/example-plugin/$ID/g" "$file" > "$tmp"
  mv "$tmp" "$file"
done

# The new plugin's version starts at 0.1.0 (the template default); the
# author bumps it with the plugin's own changes from here on.
echo "created plugins/$ID from the template"

# Validate the whole catalog (this also regenerates catalog.json with
# the new plugin included). Fails here if the scaffold is invalid.
node "$REPO_ROOT/scripts/validate-catalog.mjs"
echo "plugins/$ID is valid and catalog.json is up to date"
