# Prochaine étape : finir le pilotage des aéronefs
Demandes du joueur : image nette, paysage, guerre totale avec des flottes entières, piloter des aéronefs, changer de bateau si le sien coule.

**Fait** : image nette, paysage, guerre totale, changement de navire.

**Commencé, pas encore jouable** : le pilotage. Aucun bouton ni aucune touche n'y mène.
- Prêt et testé : `src/sim/flight.ts` (vol, armes, leurres, assistance, appontage).
- Écrit, relié à `src/game/game.ts` : `src/game/pilot.ts`, `src/game/flycam.ts`.
- Écrit, relié à rien : `src/ui/fly.ts` (écran de vol).
- Reste : bouton et liste « Piloter », bilan de vol (`hud.ts`, `style.css`), clavier, souris et tactile (`main.ts`), réglages, aide et départ en vol (`menus.ts`, `Config.wing`), effets des événements `flare`, `rafale`, `pilote-touche`, `frole`, modèles et cockpits détaillés, sons.

**Ensuite**
- Page jouable à mettre à jour, avec `dist/sons` : elle date d'avant tous ces ajouts.
- Vérifier l'écran sur d'autres tailles de téléphone.
- Mesure de fluidité intégrée, textures CC0, personnages et cabines plus détaillés.
- `TEST_REPORT.md`, `PROJECT_STATUS.md` et `TODO.md` datent d'avant ces travaux.

**Essais** : 92 passent sur cet état ; les 2 de campagne sur le commit précédent. La version de production démarre et un vol lancé par le code a tourné dans le navigateur, sans erreur.
Jamais vérifié : fluidité sur une vraie carte graphique ou un vrai téléphone, écoute des sons.

Reprise : `cd naval && npm install && npm run dev`. Pilote de test : `node tools/play.mjs dossier étapes.mjs`.
