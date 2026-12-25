# Prochaine étape : finir le pilotage des aéronefs
Demandes du joueur : image nette, paysage, guerre totale avec des flottes entières, piloter des aéronefs, changer de bateau si le sien coule.

**Fait** : image nette, paysage, guerre totale, changement de navire.

**Commencé, pas encore jouable** : le pilotage. Aucun bouton ni aucune touche n'y mène.
- Prêt et testé : `src/sim/flight.ts` (vol, armes, leurres, assistance, appontage).
- Écrit, relié à `src/game/game.ts` : `src/game/pilot.ts`, `src/game/flycam.ts`.
- Écrit, relié à rien : `src/ui/fly.ts` (écran de vol).
- Reste : bouton et liste « Piloter », bilan de vol (`hud.ts`, `style.css`), clavier, souris et tactile (`main.ts`), réglages, aide et départ en vol (`menus.ts`, `Config.wing`), effets des événements `flare`, `rafale`, `pilote-touche`, `frole`, modèles et cockpits détaillés, sons.

**Ensuite**
- Page jouable : à jour le 2026-12-25 avec `dist/sons` (guerre totale, paysage, changement de navire), sans le pilotage.
- Vérifier l'écran sur d'autres tailles de téléphone (iPhone 13 émulé, tenu en portrait : bon).
- Mesure de fluidité intégrée, textures CC0, personnages et cabines plus détaillés.

**Travaux en parallèle**, un sujet par branche : `naval/pilotage`, `naval/graphismes`, `naval/fluidite`, `naval/equilibrage`. Elles sont réunies dans `claude/eloquent-cerf-ojvhh2`, puis la page est mise à jour. Ne rien envoyer sur `main` : chaque envoi y publie une version d'Aim Analyzer.

**Essais** : les 94 passent sur cet état, campagne comprise. La version de production démarre et un vol lancé par le code a tourné dans le navigateur, sans erreur.
Jamais vérifié : fluidité sur une vraie carte graphique ou un vrai téléphone, écoute des sons.

Reprise : `cd naval && npm install && npm run dev`. Pilote de test : `node tools/play.mjs dossier étapes.mjs`.
