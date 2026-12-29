#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

copia=$(mktemp -d "${TMPDIR:-/tmp}/teacher-charles-piloto.XXXXXXXX")
trap 'rm -rf -- "$copia"' EXIT

entradas=(public worker scripts/build.sh scripts/empacotar.mjs .openai/hosting.json)
if [[ -d drizzle ]]; then
  entradas+=(drizzle)
fi
tar --exclude='.env*' --exclude='.dev.vars*' --exclude='.git' --exclude='node_modules' \
  -cf - "${entradas[@]}" | tar -xf - -C "$copia"

cp test/piloto/verificar.html test/piloto/verificar.js "$copia/public/"
bash "$copia/scripts/build.sh"
mkdir -p dist
cp -R "$copia/dist/." dist/
