# Rapport de tests

## Réussi
- 56 tests automatiques sur 56 : océan, navires, physique, artillerie (groupement centré, cibles mobiles), batailles, abordage, 8 missions, survie, cartes, sauvegarde et reprise.
- Version de production pilotée dans Chromium : clics et touches réels (campagne, départ, barre, souris, pause, reprise), tous les écrans, toutes les caméras, tempête de nuit, porte-avions, sous-marin, cuirassé, perte du navire, bilan, réglages. Aucune erreur sur les derniers passages.
- Formats téléphone (iPhone 13 portrait et paysage) émulés.
- Qualités Basse, Haute et Ultra affichées ; Moyenne activée depuis les réglages.

## Missions jouées par pilotage automatique, difficulté Officier
- Gagnées au moins une fois avec l'équilibrage récent : m1, m2, m3, m5, m6, m7, m8. Les résultats varient d'un tirage à l'autre ; m5 et m8 restent parfois inachevées après 50 minutes simulées.
- **m4 (sous-marin) jamais gagnée** par le pilote automatique, même adoucie ; l'escorte entière a été coulée dans 2 essais sur 4. À valider par un joueur.
- m3 est perdue si l'on fonce, gagnée 3 fois sur 3 avec escorte lente et hélicoptère.

## Défaut important trouvé et corrigé
La visée radar avait un biais systématique (hauteur de la pièce et de la cible ignorées, intégration imprécise) : environ 1 % de coups au but pour les petits calibres, joueur compris. Corrigé, puis dispersion et dégâts réglés de nouveau.

## Non testé
- Vraie carte graphique : tout a été vu avec un rendu logiciel, donc fluidité réelle inconnue.
- Firefox, Safari et téléphones physiques.
- Écoute du son par un humain ; longues sessions.
