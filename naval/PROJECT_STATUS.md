# État du projet

Version jouable de bout en bout. Les 18 phases ont été parcourues ; ce tableau dit ce qui existe et ce qui reste en deçà de l'ambition.

| Phase | Fait | Limites connues |
|---|---|---|
| 1 Architecture | Simulation séparée du rendu, TypeScript, Three.js/WebGL2 | Pas d'Unreal : impossible à installer et à vérifier dans cet environnement |
| 2 Environnement | Océan FFT, ciel, nuages, météo, jour/nuit, sous-marin | Textures CC0 Poly Haven en 512 px |
| 3 et 8 Flotte | 12 types de navires | Modèles procéduraux, détail inférieur à des modèles d'artiste |
| 4 Navigation | Inertie, flottabilité, houle, échouage, abordage | |
| 5 et 6 Combat, avaries | Canons, missiles, SAM, CIWS, torpilles, mines, aviation pilotable par le joueur, feux, voies d'eau, rupture | |
| 7 IA | Escadres, salves coordonnées, repli, évitement | L'IA alliée est meilleure avec des ordres |
| 9 Sous-marins | Immersion, couche, sonars, leurres, batterie, périscope | |
| 10 Équipages | Marins animés, postes intérieurs | Personnages et cabines détaillés, restent procéduraux |
| 11 et 12 Monde, contenu | 6 cartes, 8 missions, guerre totale (12, 22 ou 32 navires par camp, renforts), changement de navire, mode pirate (voiliers), arme nucléaire, progression. Retirés des menus, code gardé : escarmouche, bataille, survie, commandement, simulation, petits combats pirates | |
| 13 Rendu avancé | Volumétrie, ombres, occlusion, 4 qualités | |
| 14 Audio | Synthèse spatialisée et 26 enregistrements CC0 | Non écouté par un humain |
| 15 Interface | Menus, HUD, carte, réglages, tactile, toujours en paysage | |
| 16 Optimisation | LOD, culling, définition adaptative | Mesure intégrée aux réglages ; jamais relevée sur une vraie carte graphique |
| 17 et 18 Tests, livraison | Voir TEST_REPORT.md | |
