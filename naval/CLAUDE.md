# Règles de travail : Mer de fer

Jeu de bateaux de Vincent, dans le navigateur (TypeScript, three.js, Vite), pour PC et iPhone. Ce fichier contient des règles, pas une tâche. Une consigne plus récente de Vincent l'emporte toujours : corriger alors ce fichier.

## Avec Vincent
- Répondre en français simple et court : il joue, il ne code pas.
- Ne dire « c'est fait » ou « c'est en ligne » que si c'est vérifié. Dire aussi ce qui n'a pas été essayé (vrai iPhone, sons, difficulté ressentie).
- Un retour sans précision concerne le mode pirate. Ne pas toucher au mode moderne tant qu'il n'en parle pas.
- Avancer sans demander à chaque étape. Demander avant : un outil payant, ou un changement d'une règle de ce fichier.
- Économiser les tokens : lire la section utile de `NEXT_STEP.md`, pas tout le dépôt ; pas d'essais répétés sans raison.
- Modèles : Haiku pour la recherche internet, Sonnet pour comprendre et analyser, Opus 5.6 pour coder. Autres travaux : au choix.

## Les deux modes pirates restent séparés
- **Guerre totale** : un menu où il choisit son combat. Flottes entières dès le début, sans renfort. Tout ajout s'y mélange, sans créer un mode de plus.
- **Aventure** : uniquement son bateau, aucun choix de navire ni de combat, même s'il coule. Il part avec un bateau minable et l'améliore petit à petit. Une trame amène les missions, faciles au début. Carte avec les îles, port à développer.
- Le jeu avec un ami et le butin de la branche `naval/butin` ne rejoignent pas le jeu sans son oui.

## Règles du jeu
- L'intelligence des autres bateaux est « l'aspect le plus développé du jeu au delà de tout ». Les alliés le traitent en chef.
- Une mission trop dure pour son bateau reste gagnable par la ruse, jamais bloquée par un calcul de dégâts. Les ennemis aussi peuvent ruser et le surprendre.
- Son bateau se reconnaît d'un coup d'œil : l'or, c'est lui. Il est le plus gros de sa flotte ou de sa bande.
- Pirates en noir et rouge, marine du roi en blanc et bleu. La marine reste l'ennemi ultime.
- Le joueur peut toujours tirer, même sans bon angle. Les dégâts sont localisés : mât touché, mât cassé ; coque percée sous l'eau, voie d'eau.
- Réparer ne ramène jamais les morts.
- Plutôt arcade que réaliste, et compréhensible sans explication. Ni mutinerie, ni gestion compliquée de l'équipage.
- Navires ayant existé ; seule exception, le Léviathan.
- Il aime et on garde : le vent, la recharge canon par canon, la part d'équipage tuée, les points jaunes et rouges, les statistiques.
- Sur PC, une touche fait une seule action, et on peut toujours reprendre son personnage.

## Graphismes
- Style coloré et peint, dans l'esprit de Sea of Thieves : référence pour l'image, pas pour les règles.
- PC : viser un rendu « AAA ». iPhone : la fluidité d'abord. Les effets lourds vont dans `src/pirate/riche.ts` et les fichiers chargés sur PC seulement.
- Budget d'un ajout sur iPhone : 1 ms de carte graphique, 15 ordres de dessin, 40 000 triangles.
- Rien ne doit cacher la vue quand il vise.
- Modèles, textures et sons : gratuits, de licence vérifiée et notée.
- Regarder une capture avant et après chaque changement d'image.

## Code
- Commencer par la section utile de `NEXT_STEP.md`, et la mettre à jour à la fin.
- Un sujet par branche, partie de la branche commune `claude/eloquent-cerf-ojvhh2`. Le fil « Assembler le jeu et sa page » est seul à réunir les branches et à mettre la page à jour. Celui de l'appli la publie ensuite.
- Ne rien envoyer sur `main` et ne pas fusionner la PR 1 : cela publierait une version d'Aim Analyzer.
- L'intelligence des navires se modifie dans un seul fil, « Rendre les autres bateaux vraiment intelligents ».
- Avant de livrer, depuis `naval/` : `npm test` et `npm run build`. Relancer seulement les essais qui ont échoué.
- Ne pas casser une sauvegarde existante.
- Dépôt public : ni clé, ni information privée.
