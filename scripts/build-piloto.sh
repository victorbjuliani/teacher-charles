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
mkdir "$copia/public/piloto"
mkdir "$copia/public/piloto/amostras"
cp test/piloto/ensaio.js "$copia/public/piloto/"
cp test/piloto/amostras/{aceito,confirmo,hotel,bilingue,treze,trinta,quinta}.mp3 "$copia/public/piloto/amostras/"
node test/piloto/montar-ensaio.mjs "$copia/public"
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

publicacao=$(mktemp -d .piloto-dist.XXXXXXXX)
novo="$publicacao/novo"
anterior="$publicacao/anterior"
trap 'rm -rf -- "$copia"; if [[ ! -e "$anterior" ]]; then rm -rf -- "$publicacao"; fi' EXIT

mkdir "$novo"
if [[ -e dist ]]; then
  cp -RPp dist/. "$novo/"
fi
rm -rf -- "$novo/.openai/drizzle"
cp -R "$copia/dist/." "$novo/"

renomear() {
  node -e 'require("node:fs").renameSync(process.argv[1], process.argv[2])' "$@"
}

if [[ -e dist ]]; then
  renomear dist "$anterior"
fi
if ! renomear "$novo" dist; then
  if [[ -e "$anterior" ]]; then
    renomear "$anterior" dist
  fi
  exit 1
fi
rm -rf -- "$anterior"
