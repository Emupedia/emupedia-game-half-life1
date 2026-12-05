#!/usr/bin/env bash
# Compares a build's xash3d-fwgs/dist with the dist of the published npm package, file by file.
#
#   compare-npm.sh <output-dir> [<npm-version>]     (default version: 1.2.1)
#
# Downloads the tarball into a new temporary directory and does not write anywhere else.
set -euo pipefail

[ $# -ge 1 ] || { echo "usage: compare-npm.sh <output-dir> [<npm-version>]" >&2; exit 2; }
OUT="$1"
VERSION="${2:-1.2.1}"

REF="$(mktemp -d)"
npm pack "xash3d-fwgs@$VERSION" --pack-destination "$REF" >/dev/null
mkdir "$REF/unpacked"
tar -xzf "$REF/xash3d-fwgs-$VERSION.tgz" -C "$REF/unpacked"
(cd "$REF/unpacked/package/dist" && find . -type f | LC_ALL=C sort | xargs sha256sum) > "$REF/npm.sha256"

awk '{print $2 "\t" $1}' "$REF/npm.sha256" | LC_ALL=C sort > "$REF/npm.tsv"
awk '{print $2 "\t" $1}' "$OUT/xash3d-fwgs/SHA256SUMS" | LC_ALL=C sort > "$REF/build.tsv"
join -t "$(printf '\t')" -a1 -a2 -e MISSING -o 0,1.2,2.2 "$REF/npm.tsv" "$REF/build.tsv" > "$REF/joined.tsv"

same=0
different=()
only_npm=()
only_build=()
while IFS="$(printf '\t')" read -r path npm_hash build_hash; do
  if [ "$npm_hash" = MISSING ]; then only_build+=("$path")
  elif [ "$build_hash" = MISSING ]; then only_npm+=("$path")
  elif [ "$npm_hash" = "$build_hash" ]; then same=$((same + 1))
  else different+=("$path")
  fi
done < "$REF/joined.tsv"

printf 'npm xash3d-fwgs@%s dist vs %s\n' "$VERSION" "$OUT/xash3d-fwgs/dist"
printf '  identical:          %d\n' "$same"
printf '  different content:  %d\n' "${#different[@]}"
for p in ${different[@]+"${different[@]}"}; do printf '    %s\n' "$p"; done
printf '  only in npm:        %d\n' "${#only_npm[@]}"
for p in ${only_npm[@]+"${only_npm[@]}"}; do printf '    %s\n' "$p"; done
printf '  only in build:      %d\n' "${#only_build[@]}"
for p in ${only_build[@]+"${only_build[@]}"}; do printf '    %s\n' "$p"; done
printf 'comparison files: %s\n' "$REF"
