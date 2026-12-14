#!/usr/bin/env bash
# Builds the AYON frontend with the customizations of this folder into ./frontend/dist.
# See README.md next to this script.
#
#   bash custom/ayon-frontend/build.sh              apply the customizations and build
#   bash custom/ayon-frontend/build.sh --no-build   apply only
#   bash custom/ayon-frontend/build.sh --force      overwrite changes made in ./frontend to
#                                                   the files this folder owns
set -euo pipefail

# The frontend commit the server image was built from: `frontend_commit` in /backend/RELEASE
# of the image. This one is ynput/ayon:1.16.8-20261006. Change it together with
# AYON_STACK_SERVER_TAG, then refresh the patch (README.md).
FRONTEND_COMMIT=8df6e0406be76f14c470384420cb8a620e0b67bf
FRONTEND_REPO="${AYON_FRONTEND_REPO:-https://github.com/ynput/ayon-frontend}"

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
FRONTEND="$ROOT/frontend"
OVERLAY="$HERE/overlay"

FORCE=0
BUILD=1
for arg in "$@"; do
  case "$arg" in
    --force) FORCE=1 ;;
    --no-build) BUILD=0 ;;
    *) echo "Unknown option: $arg" >&2; exit 2 ;;
  esac
done

die() { echo "Error: $*" >&2; exit 1; }

command -v git >/dev/null || die "git is not installed"

# 1. The upstream sources, at the commit of the server image
if [ ! -e "$FRONTEND" ]; then
  echo "Cloning $FRONTEND_REPO into frontend/"
  git clone --filter=blob:none --no-checkout "$FRONTEND_REPO" "$FRONTEND"
  git -C "$FRONTEND" -c advice.detachedHead=false checkout --detach "$FRONTEND_COMMIT"
fi
[ -d "$FRONTEND/.git" ] || die "frontend/ exists but is not a git checkout of ayon-frontend"
cd "$FRONTEND"

git cat-file -e "$FRONTEND_COMMIT^{commit}" 2>/dev/null || git fetch origin
if [ "$(git rev-parse HEAD)" != "$FRONTEND_COMMIT" ]; then
  # git stops here by itself when a changed file differs between the two commits
  echo "Checking out $FRONTEND_COMMIT"
  git -c advice.detachedHead=false checkout --detach "$FRONTEND_COMMIT"
fi

# 2. The patches: changes to upstream files
shopt -s nullglob
for patch in "$HERE"/*.patch; do
  name="$(basename "$patch")"
  if git apply --reverse --check "$patch" 2>/dev/null; then
    echo "$name: already applied"
  elif git apply --check "$patch" 2>/dev/null; then
    git apply "$patch"
    echo "$name: applied"
  elif [ "$FORCE" = 1 ]; then
    git apply --numstat "$patch" | cut -f3 | while IFS= read -r file; do
      git checkout "$FRONTEND_COMMIT" -- "$file"
    done
    git apply "$patch"
    echo "$name: applied over the changes in frontend/"
  else
    die "$name does not apply: frontend/ has other changes to the same files.
Copy them back first (README.md), or run again with --force to drop them."
  fi
done

# 3. The overlay: files that upstream doesn't have
changed=()
while IFS= read -r -d '' file; do
  rel="${file#"$OVERLAY"/}"
  if [ -e "$FRONTEND/$rel" ] && ! cmp -s "$file" "$FRONTEND/$rel"; then
    changed+=("$rel")
  fi
done < <(find "$OVERLAY" -type f -print0)

if [ "${#changed[@]}" -gt 0 ] && [ "$FORCE" != 1 ]; then
  printf '  frontend/%s\n' "${changed[@]}" >&2
  die "the files above differ from custom/ayon-frontend/overlay.
Copy them back first (README.md), or run again with --force to overwrite them."
fi
cp -R "$OVERLAY/." "$FRONTEND/"
echo "overlay: copied"

# 4. The build
if [ "$BUILD" = 1 ]; then
  command -v yarn >/dev/null || die "yarn is not installed (the frontend needs Node.js and yarn 1)"
  yarn install --frozen-lockfile
  yarn build
  echo
  echo "Built frontend/dist. Restart the server to serve it (custom/ayon-frontend/README.md)."
fi
