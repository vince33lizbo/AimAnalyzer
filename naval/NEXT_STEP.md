# Prochaine étape
Demandes du joueur : image nette, paysage, guerre totale avec des flottes entières, piloter des aéronefs, changer de bateau si le sien coule.

**Fait** : image nette, paysage, guerre totale, changement de navire, pilotage des aéronefs.

**Pilotage** (branche `naval/pilotage`)
- On y entre par le bouton « Piloter », la touche J, le panneau aviation, ou dès le départ en guerre totale (`Config.wing`).
- `src/main.ts` : clavier, souris, doigts. `src/ui/fly.ts` : écran de vol, liste des appareils (`Hangar`), bilan. `src/game/pilot.ts` : début et fin de vol, commandes. `src/game/flyfx.ts` : effets. `src/render/cockpit.ts` : cockpits du chasseur et de l'hélicoptère, posés par `WorldView.pose`.
- Au toucher, les boutons de vol agissent dès l'appui : un deuxième doigt ne produit pas de « clic » pendant que le premier tient le manche.
- Depuis le cockpit, l'extérieur de l'appareil reste affiché : sa peau doit garder un matériau à simple face.
- Assistance : manche lâché derrière le porte-avions, l'appareil tient l'axe et la pente ; la vitesse reste au joueur.
- Pilotage « arcade » par défaut (`settings.fly`, l'ancien modèle reste sous « Réaliste ») : `Flight.arc()` tourne directement le repère de l'appareil. Figures : boutons Looping et Tonneau ; au clavier R, puis A et E (`Flight.stunt`).
- Tirs : une traînée ne part jamais de derrière la bouche (`Tr.age` dans `fx.ts`) et suit la vitesse du tireur. Avions, hélicoptère et navires. Le canon de l'hélicoptère est sur une tourelle stabilisée (`lay()`).
- Écran allégé par défaut (`settings.hud` : `simple` ou `complet`). Le haut et le centre restent libres pour les alertes de missile. Au toucher, on change d'arme en appuyant sur l'arme affichée.

**Mode pirate** (branche `naval/pirate`, tout dans `src/pirate/`)
- `sim.ts` : monde à part (`PWorld`, pas fixe de 1/60 s) ; `World` ne sert que de décor, sans navire. `specs.ts` : cotre, brick, frégate, galion. `game.ts` : combats, caméra, visée. `wood.ts` et `model.ts` : bois, voiles, mâts coupés à la hauteur touchée. `view.ts` : fumées, éclats, sillages.
- Destruction : un boulet suit sa course à travers le bateau et n'abîme que ce qu'il touche. Mât brisé à la hauteur du coup ; trou qui n'embarque de l'eau que s'il passe sous la surface ; 6 tranches × 2 bords qui se remplissent, d'où la gîte ; canon, gouvernail, soute aux poudres. Cette destruction ne concerne pas les navires modernes : à demander à Vincent avant de l'étendre.
- Difficulté : `SKILL`, `LAG`, `GUARD` (`game.ts`) ; voies d'eau : `LEAK` (`sim.ts`). Tests : `tests/pirate.test.ts`.
- Pas encore fait : abordage, sauvegarde, commandes pirate modifiables dans les réglages.

**Ensuite**
- Demandes de Vincent du 2026-12-25, à répartir entre les branches : jeu plus arcade que réaliste, provenance des missiles lisible, vrai système antimissile, tir de loin plaisant (l'ennemi reste petit à l'image), bombe nucléaire. Fait : flottes plus proches, loopings, hélicoptère, tirs qui partent de l'arme, écran allégé.
- Page jouable : à jour le 2026-12-25 avec `dist/sons` et `dist/textures` (guerre totale, paysage, changement de navire, pilotage des aéronefs, graphismes, équilibrage, premier gain de fluidité, pilotage arcade, écran allégé, flottes rapprochées, deuxième gain de fluidité).
- Vérifier l'écran sur d'autres tailles de téléphone (iPhone 13 émulé, tenu en portrait : bon).
- Fluidité, prioritaire : saccades signalées sur iPhone 16 Pro. Relever « Mesurer la fluidité » (Réglages) sur ce téléphone.

- Tout matériau standard qui n'apparaît qu'en cours de combat doit avoir un exemplaire dans `WorldView.samples()`, sinon sa première apparition fige l'image.

**Travaux en parallèle**, un sujet par branche : `naval/pilotage`, `naval/graphismes`, `naval/fluidite`, `naval/equilibrage`, `naval/missiles`, `naval/nucleaire`, `naval/pirate`. Elles sont réunies dans `claude/eloquent-cerf-ojvhh2`, puis la page est mise à jour. Ne rien envoyer sur `main` : chaque envoi y publie une version d'Aim Analyzer.

**Essais** : `npm test`. Pilotage essayé dans Chromium, au doigt (paysage et téléphone tenu droit), à la souris et au clavier.
Jamais vérifié : fluidité sur une vraie carte graphique ou un vrai téléphone, écoute des sons.

Reprise : `cd naval && npm install && npm run dev`. Pilote de test : `node tools/play.mjs dossier étapes.mjs`.
