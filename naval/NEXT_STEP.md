# Prochaine étape
Demandes du joueur : image nette, paysage, guerre totale avec des flottes entières, piloter des aéronefs, changer de bateau si le sien coule.

**Fait** : image nette, paysage, guerre totale, changement de navire, pilotage des aéronefs.

**Pilotage** (branche `naval/pilotage`)
- On y entre par le bouton « Piloter », la touche J, le panneau aviation, ou dès le départ en guerre totale (`Config.wing`).
- `src/main.ts` : clavier, souris, doigts. `src/ui/fly.ts` : écran de vol, liste des appareils (`Hangar`), bilan. `src/game/pilot.ts` : début et fin de vol, commandes. `src/game/flyfx.ts` : effets. `src/render/cockpit.ts` : cockpits du chasseur et de l'hélicoptère, posés par `WorldView.pose`.
- Au toucher, les boutons de vol agissent dès l'appui : un deuxième doigt ne produit pas de « clic » pendant que le premier tient le manche.
- Depuis le cockpit, l'extérieur de l'appareil reste affiché : sa peau doit garder un matériau à simple face.
- Assistance : manche lâché derrière le porte-avions, l'appareil tient l'axe et la pente ; la vitesse reste au joueur.

**Missiles et tirs lointains** (branche `naval/missiles`)
- `src/game/defense.ts` : menaces qui visent le joueur, contre-missiles (`World.counter`, touche W en AZERTY), leurres, bilan. Zones de tir : `REACH`, `GREEN`, `LATE` (secondes avant l'impact).
- `src/game/shots.ts` : suivi du missile et choix du point d'impact, lunette verrouillée (`GameCam.lock`), comptes rendus. `src/ui/combat.ts` : alerte, flèches, silhouettes, boutons, et missiles en approche pendant le vol (`CombatHud.air`).
- `World.hands` : vrai quand le joueur tient son navire. Ses SAM automatiques et les leurres de l'escorte lui laissent alors les missiles qui le visent (`ESCORT`) ; canons rapprochés et leurres de dernière seconde restent automatiques. Les bancs sans écran n'y passent pas (`hands` faux).
- Mesure (guerre totale, haute mer, destroyer, 4 min, graines 4 et 9) : sans rien faire il reste 78 % et 12 % de coque ; en se défendant, 86 % et 95 %.

**Ensuite**
- Page jouable : à jour le 2026-12-25 avec `dist/sons` et `dist/textures` (guerre totale, paysage, changement de navire, pilotage des aéronefs, graphismes).
- Vérifier l'écran sur d'autres tailles de téléphone (iPhone 13 émulé, tenu en portrait : bon).
- Mesure de fluidité intégrée.

**Travaux en parallèle**, un sujet par branche : `naval/pilotage`, `naval/graphismes`, `naval/fluidite`, `naval/equilibrage`. Elles sont réunies dans `claude/eloquent-cerf-ojvhh2`, puis la page est mise à jour. Ne rien envoyer sur `main` : chaque envoi y publie une version d'Aim Analyzer.

**Essais** : `npm test`. Pilotage essayé dans Chromium, au doigt (paysage et téléphone tenu droit), à la souris et au clavier.
Jamais vérifié : fluidité sur une vraie carte graphique ou un vrai téléphone, écoute des sons.

Reprise : `cd naval && npm install && npm run dev`. Pilote de test : `node tools/play.mjs dossier étapes.mjs`.
