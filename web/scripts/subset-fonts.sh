#!/usr/bin/env bash
set -euo pipefail

dm_sans_src=$1
bricolage_src=$2
out=$(dirname "$0")/../public/fonts
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

unicodes="U+0000-017F,U+0218-021B,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0300-036F,U+2000-206F,U+20AC,U+2122,U+2190-2193,U+2212,U+2215,U+221E,U+2264-2265,U+FEFF,U+FFFD"

fonttools varLib.instancer "$dm_sans_src" opsz=14 -o "$tmp/dm-sans.ttf" -q
fonttools varLib.instancer "$bricolage_src" opsz=14 wdth=100 -o "$tmp/bricolage.ttf" -q
pyftsubset "$tmp/dm-sans.ttf" --unicodes="$unicodes" --layout-features+='tnum,lnum,pnum' --flavor=woff2 \
  --output-file="$out/dm-sans/DMSans-latin-wght.woff2"
pyftsubset "$tmp/bricolage.ttf" --unicodes="$unicodes" --layout-features+='tnum,lnum,pnum' --flavor=woff2 \
  --output-file="$out/bricolage-grotesque/BricolageGrotesque-latin-wght.woff2"
