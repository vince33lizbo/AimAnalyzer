#!/bin/bash
# Fabrique l'appli et l'envoie sur la branche gh-pages du dépôt MerDeFer (https://vince33lizbo.github.io/MerDeFer/).
# Usage : tools/publier-appli.sh ["message"]   Les applis installées se mettent à jour seules à l'ouverture suivante.
set -euo pipefail
cd "$(dirname "$0")/.."
DEPOT="${DEPOT:-https://github.com/vince33lizbo/MerDeFer}"
npm run appli
T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
git init -q "$T"; git -C "$T" remote add origin "$DEPOT"
if git -C "$T" fetch -q --depth 1 origin gh-pages; then git -C "$T" checkout -q -b gh-pages FETCH_HEAD; else
  [ -z "$(git ls-remote --heads "$DEPOT" gh-pages)" ] || { echo "gh-pages existe mais n'a pas pu être lue" >&2; exit 1; }
  git -C "$T" checkout -q --orphan gh-pages; fi
# ami/ : essai du jeu à deux, publié à part par la branche naval/ami ; ne pas l'effacer.
find "$T" -mindepth 1 -maxdepth 1 ! -name .git ! -name ami -exec rm -rf {} +
cp -a dist-appli/. "$T/"
git -C "$T" add -A
if git -C "$T" diff --cached --quiet; then echo "Rien de nouveau à publier"; exit 0; fi
git -C "$T" commit -q -m "${1:-Mise à jour du jeu} ($(git rev-parse --short HEAD))"
git -C "$T" push origin gh-pages
