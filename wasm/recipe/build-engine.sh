#!/usr/bin/env bash
# Rebuilds the engine of the webxash3d-fwgs 1.2.2 build (xash.wasm, raw.js and the libraries beside them) with the sound smoothing
# restored, functions to read a key's binding and a cvar, a cheaper blur for the menu's fonts, the old button pictures drawn right, text for the menu's buttons with the underline and the big heading of the pictures, a switch for its animated
# title, an arrow that its menu draws while the page holds the mouse, a main menu without the Previews button and a Configuration screen without Update, no line under a lit button, the sliders of its Video options and Audio screens that follow the cvars, the boxes of Video options usable with the web renderer, no darkening with VBO, VBO's later fixes and VBO on by default: every patch of patches/ (engine-cvar-export.patch, engine-key-binding-export.patch, engine-sound-smoothing.patch, mainui-audio-live.patch, mainui-banner-travel.patch,
# mainui-button-art.patch, mainui-font-blur.patch, mainui-font-cell-bottom.patch, mainui-menu-text.patch, mainui-no-previews.patch, mainui-no-update.patch, mainui-software-cursor.patch, mainui-title-switch.patch, mainui-underline-heading.patch, ref-webgl-vbo-overbright.patch, ref-webgl-vbo-upstream-fixes.patch, ref-webgl-vbo-default.patch, mainui-video-options-webgl.patch, engine-glconfig-write.patch, engine-console-quiet.patch, mainui-video-options-live.patch) is applied to a copy of the engine source before it is compiled. It is the
# xash3d-fwgs step of build-wasm.sh and nothing else: the same pinned container, Dockerfile and build date, from the same source
# without a .git, so that, unpatched, it gives the files of the published 1.2.2 package again (see README.md).
#
#   build-engine.sh <engine-source> <work-dir> [--unpatched]
#
# <engine-source> is the engine of the 1.2.2 tree (packages/xash3d-fwgs/xash3d-fwgs in webxash3d-fwgs) and is never written to.
# The result is <work-dir>/patched/dist, with a SHA256SUMS beside the files; --unpatched builds <work-dir>/unpatched/dist from the
# source as it is, to check the toolchain. wasm/pack-web.mjs reads <work-dir>/patched/dist.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=versions.env
. "$HERE/versions.env"

[ $# -ge 2 ] || { echo "usage: build-engine.sh <engine-source> <work-dir> [--unpatched]" >&2; exit 2; }
SRC="$1"
WORK="$2"
NAME=patched
[ "${3:-}" = "--unpatched" ] && NAME=unpatched

export TZ=UTC LC_ALL=C
die() { printf 'error: %s\n' "$*" >&2; exit 1; }
# Docker for Windows needs Windows paths when it is called from Git Bash.
winpath() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }

for tool in docker git sha256sum tar find touch date; do
  command -v "$tool" >/dev/null 2>&1 || die "missing tool: $tool"
done
docker info >/dev/null 2>&1 || die "the Docker daemon is not running"
[ -d "$SRC/engine/client" ] || die "$SRC is not an engine source tree"

CTX="$WORK/$NAME"
IMAGE="webxash3d-engine-$NAME"
rm -rf "$CTX"
mkdir -p "$CTX"

printf '\n== copy the engine source to %s\n' "$CTX/xash3d-fwgs"
cp -r "$SRC" "$CTX/xash3d-fwgs"
# the recipe's source tree has no .git: the engine then records no commit, as in the published build
find "$CTX" -name .git -prune -exec rm -rf {} +

if [ "$NAME" = patched ]; then
  # every patch of the folder, in the order of their names (of those that touch the same files, ref-webgl-vbo-upstream-fixes.patch goes on top of ref-webgl-vbo-overbright.patch)
  for patch in "$HERE"/patches/*.patch; do
    printf '\n== apply patches/%s\n' "$(basename "$patch")"
    (cd "$CTX/xash3d-fwgs" && git apply -p1 "$(winpath "$patch")")
  done
fi

find "$CTX" -exec touch -h -d "@$SOURCE_DATE_EPOCH" {} +
printf '#undef __DATE__\n#undef __TIME__\n#define __DATE__ "%s"\n#define __TIME__ "%s"\n' \
  "$(date -u -d "@$SOURCE_DATE_EPOCH" '+%b %e %Y')" "$(date -u -d "@$SOURCE_DATE_EPOCH" '+%H:%M:%S')" > "$CTX/build-date.h"
# the source tree has no .git, so the engine would have no date of its own and call itself "build -1": it is given the date of the commit that the source is (versions.env).  Not in an unpatched
# build, which has to give the published files again
if [ "$NAME" = patched ]; then
  printf '#ifdef XASH_BUILD_COMMIT_DATE\n#undef XASH_BUILD_COMMIT_DATE\n#define XASH_BUILD_COMMIT_DATE "%s"\n#endif\n' "$ENGINE_COMMIT_DATE" >> "$CTX/build-date.h"
fi

printf '\n== compile in %s:%s\n' "$EMSDK_IMAGE" "$EMSDK_TAG"
docker build --progress=plain -f "$(winpath "$HERE/dockerfiles/xash3d-fwgs.Dockerfile")" -t "$IMAGE" "$(winpath "$CTX")" > "$WORK/$NAME.log" 2>&1 \
  || { tail -30 "$WORK/$NAME.log" >&2; die "the build failed, see $WORK/$NAME.log"; }
docker rm -f "$IMAGE-run" >/dev/null 2>&1 || true
docker run --name "$IMAGE-run" "$IMAGE" >/dev/null
rm -rf "$CTX/dist"
docker cp "$IMAGE-run:/out" "$CTX/dist"
docker rm "$IMAGE-run" >/dev/null

(cd "$CTX/dist" && find . -type f ! -name SHA256SUMS | LC_ALL=C sort | xargs sha256sum) > "$CTX/SHA256SUMS"
mv "$CTX/SHA256SUMS" "$CTX/dist/SHA256SUMS"
printf '\n== done: %s (%s files)\n' "$CTX/dist" "$(grep -c . "$CTX/dist/SHA256SUMS")"
