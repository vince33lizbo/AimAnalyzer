# Reprendre l'or et les améliorations ailleurs
Pour le monde ouvert (projet à part, choix de Vincent du 2026-12-26). Dans la guerre totale, rien n'est ajouté : elle reste sans or.

**À copier**
- `src/pirate/butin.ts` et `butin.css` : bourse, valeur des navires, partage des dégâts, prix, effets, chantier.
- `tests/butin.test.ts` ; bancs `tools/butin.mjs`, `tools/butin.ts`, `tools/butin-duels.mjs`.

**Ce dont `butin.ts` a besoin**
- D'un navire (`PShip`) : `side`, `spec`, `crew`, `strain` (fatigue de la coque), `rig` (voilure restante), `guns[].cal`, `guard`, `struck`, `lost`, `sunkBy`.
- D'une fiche (`PSpec`) : `L`, `tier`, `guns`, `reload`, `crew`, `pump`, `teams`.
- D'un profil à enregistrer (`Profile.butin`) et de `h` et `btn` (`src/ui/dom.ts`) pour l'écran.

**Branchements** (voir `git grep -n butin -- src`)
- `fit(navire)` quand le joueur prend la barre, `step(navires, navire du joueur)` à chaque image, `close(victoire)` à la fin, `recap()` et `shipyard()` pour les écrans.

**À changer pour le monde ouvert** (demandes de Vincent, puis pistes de Claude)
- Vincent : bandes de pirates à attaquer, bateau amélioré chez des constructeurs, charpentiers de différents niveaux, dont un légendaire.
- Pistes : le niveau atteignable dépend du charpentier (comparer `up[id]` à son plafond dans `buy`) ; dégâts gardés d'une bataille à l'autre ; pièce unique du charpentier légendaire. Rien de cela n'est codé.
- Les prix (`COST`) sont réglés pour environ 1 000 or par bataille de 12 minutes : à refaire.
