#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
dist_dir="$repo_dir/dist"
archive_name="live-sports-scores-extension.zip"
source_dir="$repo_dir/sports-scores-extension"
files=(manifest.json popup.html popup.js standings-data.js standings-ui.js styles.css icon16.png icon32.png icon48.png icon128.png)
icon=''

if (( $# )); then
  if [[ $# -ne 2 || "$1" != '--icon' || -z "$2" ]]; then
    printf 'Usage: %s [--icon path/to/128px.png]\n' "${0##*/}" >&2
    exit 2
  fi
  icon="$2"
  [[ "$icon" = /* ]] || icon="$PWD/$icon"
  if ! command -v identify >/dev/null || ! command -v convert >/dev/null; then
    printf 'ImageMagick (identify and convert) is required for --icon.\n' >&2
    exit 1
  fi
  if [[ ! -f "$icon" || "$(identify -ping -format '%m %wx%h' "$icon" 2>/dev/null)" != 'PNG 128x128' ]]; then
    printf 'Expected a 128x128 PNG at %s\n' "$icon" >&2
    exit 2
  fi
fi

mkdir -p -- "$dist_dir"
staging_dir="$(mktemp -d "$dist_dir/.package.XXXXXX")"
trap 'rm -rf -- "$staging_dir"' EXIT

cd -- "$source_dir"
cp -- "${files[@]}" "$staging_dir/"

if [[ -n "$icon" ]]; then
  cp -- "$icon" "$staging_dir/icon128.png"
  for size in 16 32 48; do
    convert "$icon" -filter Lanczos -resize "${size}x${size}" "PNG32:$staging_dir/icon$size.png"
  done
fi

cd -- "$staging_dir"
zip -q -X -MM "$archive_name" "${files[@]}"
mv -f -- "$staging_dir/$archive_name" "$dist_dir/$archive_name"
printf 'Built %s\n' "$dist_dir/$archive_name"
