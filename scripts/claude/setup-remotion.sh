#!/bin/bash
# Prepares Remotion (videos written in React) for a promo video the owner asked for. Run it when needed:
#   bash scripts/claude/setup-remotion.sh [video folder]
#
# Remotion's skills carry no licence and this repository is public, so their files are never committed: they are fetched
# from the reviewed commit into .claude/skills/remotion-*, which .gitignore leaves out. The video project lives outside
# the repository. Rules of use: CLAUDE.md, "Remotion".
set -euo pipefail

VERSION=4.0.551
COMMIT=2d814248b8204fd4ee081ec67a8d334f020a3b88
SKILLS=(remotion-create remotion-markup remotion-render)

ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
VIDEO=$(realpath -m "${1:-$(dirname "$ROOT")/naturecare-videos}")
case "$VIDEO/" in
  "$ROOT"/*) echo "The video folder must be outside the repository: $VIDEO" >&2; exit 1 ;;
esac

SOURCE=$(mktemp -d)
trap 'rm -rf "$SOURCE"' EXIT
git -C "$SOURCE" init -q
git -C "$SOURCE" fetch -q --depth 1 https://github.com/remotion-dev/skills "$COMMIT"
git -C "$SOURCE" checkout -q "$COMMIT"
for skill in "${SKILLS[@]}"; do
  rm -rf "$ROOT/.claude/skills/$skill"
  cp -R "$SOURCE/skills/$skill" "$ROOT/.claude/skills/$skill"
done

# An existing video project keeps its own files and versions.
if [ ! -f "$VIDEO/package.json" ]; then
  mkdir -p "$VIDEO/src" "$VIDEO/public"
  cp "$ROOT"/apps/customer/assets/fonts/*.ttf "$VIDEO/public/"
  cat > "$VIDEO/package.json" <<JSON
{
  "name": "naturecare-videos",
  "private": true,
  "dependencies": {
    "@remotion/cli": "$VERSION",
    "react": "19.3.0",
    "react-dom": "19.3.0",
    "remotion": "$VERSION"
  }
}
JSON
fi
(cd "$VIDEO" && npm install --ignore-scripts --no-audit --no-fund)

echo "Remotion is ready. Video project: $VIDEO. Skills: ${SKILLS[*]}"
