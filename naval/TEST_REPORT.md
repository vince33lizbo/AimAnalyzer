# Rapport de tests

## Réussi
- 121 tests automatiques sur 121 (2026-12-25) : vol et appontage, guerre totale, audio, océan, navires, physique, artillerie (groupement centré, cibles mobiles), batailles, abordage, 8 missions, survie, cartes, sauvegarde et reprise.
- Version de production pilotée dans Chromium : clics et touches réels (campagne, départ, barre, souris, pause, reprise), tous les écrans, toutes les caméras, tempête de nuit, porte-avions, sous-marin, cuirassé, perte du navire, bilan, réglages. Aucune erreur sur les derniers passages.
- Guerre totale dans la version de production : menu, départ, 26 sons chargés, navire coulé puis passage automatique sur un autre. Aucune erreur.
- Pilotage après réunion, au rendu logiciel : liste « Piloter », décollage du chasseur et de l'hélicoptère, vues extérieure et cockpit, retour à la passerelle. Aucune erreur.
- Après réunion des graphismes : 12 textures chargées, menu, porte-avions dans l'archipel, cockpits du chasseur et de l'hélicoptère dégagés. Aucune erreur (qualité Basse, rendu logiciel).
- Après réunion de l'équilibrage : 4 guerres totales simulées en Officier, 2 gagnées et 2 perdues, toutes terminées (21 à 32 min) ; partie lancée à l'écran sans erreur. Mesures complètes dans EQUILIBRAGE.md.
- Après le premier gain de fluidité : flotte, avion et cockpit au format iPhone, et partie sur ordinateur en qualité Haute, image correcte et sans erreur. Gain non mesuré sur un vrai téléphone.
- Après réunion du pilotage arcade, au format iPhone : décollage, looping complet manche tiré, hélicoptère et son canon, écran allégé. Aucune erreur.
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
