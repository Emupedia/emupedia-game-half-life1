#!/usr/bin/env bash
# Reproducible WASM build of the webxash3d-fwgs 1.2.2 packages: xash3d-fwgs, hlsdk-portable, cs16-client.
#
#   build-wasm.sh <gathered-source-dir> <work-dir> <output-dir>
#
# <work-dir> is wiped and refilled from the gathered source tree, which is never written to.
# Each package is compiled in the pinned emsdk container with the steps from its upstream Dockerfile
# (the Dockerfiles in dockerfiles/ differ only as described in README.md). The xash3d-fwgs TypeScript
# step runs with the pinned Node and pnpm. Results go to <output-dir>/<package>/dist, with a
# SHA256SUMS file per package.
#
# Two inputs are changed only in the work copy, and both are documented in README.md:
#   - cs16-client: patches/cs16-client-appversion-source-date-epoch.patch (build date from SOURCE_DATE_EPOCH);
#   - cs16-client: vendor/yapb-graph/<commit> is copied in, so the build does not download YaPB graphs.
#
# NO_CACHE=1 rebuilds the containers from scratch (use it when checking reproducibility).
# PACKAGES="xash3d-fwgs" builds a subset.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source=versions.env
. "$HERE/versions.env"

[ $# -eq 3 ] || { echo "usage: build-wasm.sh <gathered-source-dir> <work-dir> <output-dir>" >&2; exit 2; }
SRC="$1"
WORK="$2"
OUT="$3"
PACKAGES="${PACKAGES:-xash3d-fwgs hlsdk-portable cs16-client}"
CACHE_FLAG=""
[ "${NO_CACHE:-0}" = 1 ] && CACHE_FLAG="--no-cache"

export TZ=UTC LC_ALL=C

step() { printf '\n== %s\n' "$*"; }
die() { printf 'error: %s\n' "$*" >&2; exit 1; }
# Docker for Windows needs Windows paths when it is called from Git Bash.
winpath() { if command -v cygpath >/dev/null 2>&1; then cygpath -m "$1"; else printf '%s' "$1"; fi; }

for tool in docker node npx git sha256sum tar find od; do
  command -v "$tool" >/dev/null 2>&1 || die "missing tool: $tool"
done
[ "$(node -v)" = "v$NODE_VERSION" ] || die "need Node v$NODE_VERSION, found $(node -v)"
docker info >/dev/null 2>&1 || die "the Docker daemon is not running"

BUILD_DATE="$(date -u -d "@$SOURCE_DATE_EPOCH" '+%b %e %Y')"
BUILD_TIME="$(date -u -d "@$SOURCE_DATE_EPOCH" '+%H:%M:%S')"

step "copy the gathered sources to $WORK"
rm -rf "$WORK"
mkdir -p "$WORK"
(cd "$SRC" && tar -cf - .) | (cd "$WORK" && tar -xf -)
find "$WORK" -exec touch -h -d "@$SOURCE_DATE_EPOCH" {} +
# Same as the upstream CI step "Make build scripts executable".
find "$WORK" \( -name '*.sh' -o -name '*waf' \) -type f -exec chmod +x {} +

step "install dependencies (pnpm $PNPM_VERSION, frozen lockfile)"
# Only the three packages are installed: the examples/ workspace pins cs16-client@0.1.1 and
# hlsdk-portable from npm, and both were unpublished on 2026-09-08.
(cd "$WORK" && npx -y "pnpm@$PNPM_VERSION" install --frozen-lockfile \
  --filter xash3d-fwgs --filter hlsdk-portable --filter cs16-client)

build_package() {
  local pkg="$1"
  local pdir="$WORK/packages/$pkg"
  local image="webxash3d-repro-$pkg"
  local build_args=""

  step "compile $pkg in $EMSDK_IMAGE:$EMSDK_TAG"
  rm -rf "$pdir/dist"
  if [ "$pkg" = xash3d-fwgs ]; then rm -f "$pdir/lib/generated/xash.js"; fi

  if [ "$pkg" = cs16-client ]; then
    build_args="--build-arg SOURCE_DATE_EPOCH=$SOURCE_DATE_EPOCH"
    step "patch the cs16-client source copy (appversion.sh stamps SOURCE_DATE_EPOCH)"
    (cd "$pdir/cs16-client" \
      && git apply -p1 "$(winpath "$HERE/patches/cs16-client-appversion-source-date-epoch.patch")")
    step "stage the vendored YaPB graphs (yapb/graph@${YAPB_GRAPH_COMMIT:0:8})"
    local vendor="$HERE/vendor/yapb-graph/${YAPB_GRAPH_COMMIT:0:8}"
    (cd "$vendor" && sha256sum -c --quiet SHA256SUMS) || die "vendored YaPB graphs fail their checksums"
    rm -rf "$pdir/yapb-graph"
    cp -r "$vendor/graph" "$pdir/yapb-graph"
    # cp does not keep the source times: set the staged files and the patched file to SOURCE_DATE_EPOCH too.
    find "$pdir/yapb-graph" "$pdir/cs16-client/3rdparty/ReGameDLL_CS/regamedll/version/appversion.sh" \
      -exec touch -h -d "@$SOURCE_DATE_EPOCH" {} +
  fi

  printf '#undef __DATE__\n#undef __TIME__\n#define __DATE__ "%s"\n#define __TIME__ "%s"\n' \
    "$BUILD_DATE" "$BUILD_TIME" > "$pdir/build-date.h"

  docker build $CACHE_FLAG $build_args --progress=plain \
    -f "$(winpath "$HERE/dockerfiles/$pkg.Dockerfile")" -t "$image" "$(winpath "$pdir")"
  docker rm -f "$image-run" >/dev/null 2>&1 || true
  docker run --name "$image-run" "$image" >/dev/null
  docker cp "$image-run:/out" "$pdir/dist"
  docker rm "$image-run" >/dev/null

  if [ "$pkg" = xash3d-fwgs ]; then
    step "TypeScript step for xash3d-fwgs (build:ts)"
    (cd "$pdir" && node --loader ts-node/esm scripts/patch-emscripten-js.mts \
      && ./node_modules/.bin/tsc -p tsconfig.build.json)
  fi

  mkdir -p "$OUT/$pkg"
  rm -rf "$OUT/$pkg/dist"
  cp -r "$pdir/dist" "$OUT/$pkg/dist"
  (cd "$OUT/$pkg/dist" && find . -type f | LC_ALL=C sort | xargs sha256sum) > "$OUT/$pkg/SHA256SUMS"
  printf '%s: %s files\n' "$pkg" "$(wc -l < "$OUT/$pkg/SHA256SUMS")"
}

mkdir -p "$OUT"
for pkg in $PACKAGES; do
  build_package "$pkg"
done

{
  echo "webxash3d-fwgs 1.2.2 reproducible WASM build"
  echo "SOURCE_DATE_EPOCH=$SOURCE_DATE_EPOCH ($(date -u -d "@$SOURCE_DATE_EPOCH" '+%Y-%m-%d %H:%M:%S UTC'))"
  case " $PACKAGES " in *" xash3d-fwgs "*)
    echo "emsdk image (xash3d-fwgs): $EMSDK_IMAGE:$EMSDK_TAG@$EMSDK_DIGEST"
    echo "emcc (xash3d-fwgs): $(docker run --rm --entrypoint emcc "$EMSDK_IMAGE@$EMSDK_DIGEST" --version | head -1)";;
  esac
  case " $PACKAGES " in *" hlsdk-portable "*|*" cs16-client "*)
    echo "emsdk image (hlsdk-portable, cs16-client): $EMSDK_IMAGE:$EMSDK_TAG_LEGACY@$EMSDK_DIGEST_LEGACY"
    echo "emcc (hlsdk-portable, cs16-client): $(docker run --rm --entrypoint emcc "$EMSDK_IMAGE@$EMSDK_DIGEST_LEGACY" --version | head -1)";;
  esac
  echo "node: $(node -v)"
  echo "pnpm: $PNPM_VERSION"
  case " $PACKAGES " in *" cs16-client "*)
    echo "yapb graphs: yapb/graph@$YAPB_GRAPH_COMMIT (vendored)"
    echo "patch: patches/cs16-client-appversion-source-date-epoch.patch";;
  esac
  echo "packages: $PACKAGES"
} > "$OUT/BUILD-INFO.txt"
step "done: $OUT"
