#!/usr/bin/env bash
# Checks build output.
#
#   verify.sh <output-dir>               every package's dist matches its SHA256SUMS
#   verify.sh <output-dir> <other-dir>   additionally, both runs have identical SHA256SUMS
set -euo pipefail

[ $# -ge 1 ] || { echo "usage: verify.sh <output-dir> [<other-output-dir>]" >&2; exit 2; }
A="$1"
B="${2:-}"
status=0

for sums in "$A"/*/SHA256SUMS; do
  pkg_dir="$(dirname "$sums")"
  pkg="$(basename "$pkg_dir")"
  if (cd "$pkg_dir/dist" && sha256sum -c --quiet ../SHA256SUMS); then
    printf '%-14s dist matches SHA256SUMS (%s files)\n' "$pkg" "$(wc -l < "$sums")"
  else
    printf '%-14s dist does NOT match SHA256SUMS\n' "$pkg"
    status=1
  fi
  if [ -n "$B" ]; then
    if [ -f "$B/$pkg/SHA256SUMS" ] && cmp -s "$sums" "$B/$pkg/SHA256SUMS"; then
      printf '%-14s identical in both runs\n' "$pkg"
    else
      printf '%-14s DIFFERS between runs\n' "$pkg"
      status=1
    fi
  fi
done
exit "$status"
