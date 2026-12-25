# Prochaine étape
Demandes du joueur : image nette, paysage, guerre totale avec des flottes entières, piloter des aéronefs, changer de bateau si le sien coule.

**Fait** : image nette, paysage, guerre totale, changement de navire, pilotage des aéronefs.

**Pilotage** (branche `naval/pilotage`)
- On y entre par le bouton « Piloter », la touche J, le panneau aviation, ou dès le départ en guerre totale (`Config.wing`).
- `src/main.ts` : clavier, souris, doigts. `src/ui/fly.ts` : écran de vol, liste des appareils (`Hangar`), bilan. `src/game/pilot.ts` : début et fin de vol, commandes. `src/game/flyfx.ts` : effets. `src/render/cockpit.ts` : cockpits du chasseur et de l'hélicoptère, posés par `WorldView.pose`.
- Au toucher, les boutons de vol agissent dès l'appui : un deuxième doigt ne produit pas de « clic » pendant que le premier tient le manche.
- Depuis le cockpit, l'extérieur de l'appareil reste affiché : sa peau doit garder un matériau à simple face.
- Assistance : manche lâché derrière le porte-avions, l'appareil tient l'axe et la pente ; la vitesse reste au joueur.

**Ensuite**
- Page jouable à mettre à jour, avec `dist/sons` : elle date d'avant tous ces ajouts.
- Vérifier l'écran sur d'autres tailles de téléphone.
- Mesure de fluidité intégrée, textures CC0, personnages et cabines plus détaillés.
- `TEST_REPORT.md`, `PROJECT_STATUS.md` et `TODO.md` datent d'avant ces travaux.

**Essais** : `npm test`. Pilotage essayé dans Chromium, au doigt (paysage et téléphone tenu droit), à la souris et au clavier.
Jamais vérifié : fluidité sur une vraie carte graphique ou un vrai téléphone, écoute des sons.

Reprise : `cd naval && npm install && npm run dev`. Pilote de test : `node tools/play.mjs dossier étapes.mjs`.
