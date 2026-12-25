# Architecture
- `src/sim` : simulation sans affichage (océan, terrain, navires, monde, aviation, IA), testable sous Node.
- `src/render` : Three.js / WebGL2 (océan, ciel, navires, effets, équipages, intérieurs, post-traitement).
- `src/game` : session, campagne, caméras, profil, boucle principale.
- `src/ui`, `src/audio` : interface et son procédural.
- `tests` : Vitest. `tools/play.mjs` : pilotage du vrai jeu dans Chromium.

Repère : x est, y haut, z sud, unités SI. Le même spectre de houle alimente la physique et l'image. L'ennemi n'est connu du joueur et de l'IA que par les pistes des capteurs.

Pourquoi pas Unreal Engine : téléchargement et compte inaccessibles ici, pas de carte graphique. Unreal a un plafond visuel plus élevé, mais rien n'aurait pu être exécuté ni vérifié.
