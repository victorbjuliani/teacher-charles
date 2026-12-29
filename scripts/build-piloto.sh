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
migracoes=dist/.openai/drizzle
for destino in dist dist/.openai "$migracoes" dist/.openai/hosting.json dist/server dist/server/index.js; do
  if [[ -L "$destino" ]]; then
    printf 'O destino %s é um link simbólico. Use um diretório de build próprio.\n' "$destino" >&2
    exit 1
  fi
done
if [[ -e "$migracoes" && ! -d "$migracoes" ]]; then
  printf 'O destino %s já existe e precisa ser um diretório de migrações.\n' "$migracoes" >&2
  exit 1
fi

mkdir -p dist
anteriores="$copia/migracoes-anteriores"
if [[ -d "$migracoes" ]]; then
  mv -- "$migracoes" "$anteriores"
fi
if ! cp -R "$copia/dist/." dist/; then
  # Preserve a cópia anterior caso a restauração também falhe.
  trap - EXIT
  rm -rf -- "$migracoes"
  if [[ -d "$anteriores" ]]; then
    mv -- "$anteriores" "$migracoes"
  fi
  rm -rf -- "$copia"
  exit 1
fi
