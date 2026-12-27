# Journal de développement
- Moteur : océan FFT commun au rendu et à la physique, ciel, post-traitement.
- Navires, physique, avaries, armes, aviation, sous-marins, IA d'escadre.
- Campagne, modes, progression, sauvegarde, audio procédural. Correctif : missiles qui plongeaient au verrouillage.
- Caméras, interface, carte, menus, tactile, fumigènes.
- Équilibrage : première salve retardée, salves de torpilles limitées, frappes à terre par les alliés, position d'un sous-marin trahie par son tir, abordages alliés non mortels et mieux évités.
- Robustesse : une panne audio n'arrête plus le jeu.
- Balistique : biais de visée supprimé, dispersion et portée d'engagement de l'IA recalées ; un ennemi sans munitions rompt le combat.
- Guerre totale, paysage, image nette, changement de navire, 26 sons enregistrés ; page jouable mise à jour.
- Branche `naval/pilotage` réunie : pilotage jouable au clavier, à la souris et au doigt, cockpits, sons de vol.
- Graphismes réunis : textures CC0 Poly Haven, personnages, cabines, avions et arbres détaillés.
- Équilibrage réuni : fin de guerre nette, ravitaillement, contournement des îles, difficultés étagées.
- Fluidité, première réunion : réglage propre au téléphone, navires lointains et forêts allégés, veille radar étalée, mesure dans les réglages.
- Pilotage arcade réuni : looping, tonneau, hélicoptère refait, tirs partant de la bouche, écran allégé.
- Réunis : deuxième gain de fluidité (vol), flottes rapprochées et navires plus vifs.
- Réunis : missiles lisibles, contre-missile déclenché par le joueur, silhouettes et lunette ; mode pirate avec destruction localisée.
- Arme nucléaire : jauge de combat, choix de la cible, champignon, souffle, raz de marée, caméra de frappe et ralenti.
- Arme nucléaire réunie ; bouton Contre-missile écarté du bouton Feu sur ordinateur et tablette.
- Missiles du joueur : tir possible dès 600 m, soutes qui se regarnissent, raison d'un refus affichée sur Feu.
- Réunis : guerre totale pirate, troisième gain de fluidité (mer moins découpée, bruit lu dans une texture). Corrigé : la liste « Changer de navire » choisissait seule au doigt.
- Bateaux pirates environ trois fois plus résistants, naufrage progressif.
- Guerre totale pirate : grands navires et nuée de petits bateaux mêlés, autres combats rangés sous « Petits combats ».
- Réunis dans la guerre totale pirate : commandes sur ordinateur, voiles à motifs, mêlée allégée, vue dégagée pour viser, collisions, harpons, pirates à pied et abordage (ordinateur). Bouton Harpon déplacé au-dessus des canons sur ordinateur. Appli installable ajoutée (`appli/`).
- Réunis : style peint du mode pirate, marins fauchés par les boulets et la mitraille. Vue à la roue adaptée aux marins répartis en plusieurs mailles (`PModel.part`).
- Réunis : mesure de la fluidité depuis le mode pirate (menu, pause, réglages), fumée des bordées allégée sur téléphone, mâts à l'eau allégés.
- Accueil simplifié : guerre totale pirate, guerre totale moderne et campagne. Les autres modes sont cachés, leur code reste.
- Réunis : carcasses qui bloquent boulets et route, réparation lente avec repli, bordée qui pulvérise une chaloupe, galiotes à bombes, mitraille et compteur d'hommes fauchés, couleurs distinctes des deux camps.
- Réunis : vent, tempêtes, petits bateaux qui chavirent sous les gros, flottes « Que des géants », compteur d'hommes corrigé (tir allié en rouge).
- Réunis : marins et combattants modelés et animés (Quaternius, CC0).
- Vue du ciel et histoires inventées : regarder la bataille d'en haut, en partie ou en spectateur, et cinq genres d'histoires racontées par l'ordinateur.
- Réunie : Moyenne allégée sur téléphone (reflet et ombres une image sur deux, éclairage mat au loin). 191 essais sur 191.
- Image enrichie de la bataille pirate sur ordinateur : lumière, ombres, vie en mer et sur les îles, recharge canon par canon, son ample.

- 2026-12-26 : réunion de naval/spectateur bb2d95a, naval/meteo d187233, naval/pirate 3e129e4 et naval/pc 8dbb6ef. Tir maintenu sur PC : feu roulant dès qu'une pièce porte, sinon bordée hors de l'axe quand tout est chargé. Nouveau fichier `dist/assets/riche-*.js` à publier à chaque version, en retirant l'ancien.

- 2026-12-26 : réunion de naval/moderne 5a92534 (retours de Vincent sur le mode moderne) et naval/pirate 2eb9c79 (texte des blessés).

- 2026-12-26 : réunion de naval/moderne 236dd2d (appareils du joueur à 100 % au décollage, 8 s de répit).

- 2026-12-26 : réunion de naval/pirate 441a686 (Le Léviathan) et de 13cbe5f (publication de l'appli : garde le dossier ami/).

- 2026-12-26 : réunion de naval/pc ba8a03d (qualité automatique calée sur la RTX 4060 Ti de Vincent, sillages et reflet allégés). Ancien fichier riche-KDId8K7t.js gardé une version sur la page, à retirer à la prochaine.

- 2026-12-26 : réunion de naval/pc 04da957 (mesure de la carte graphique allongée, Ultra choisie sur la machine de Vincent).

- 2026-12-26 : réunion du bilan et des statistiques du mode pirate (a2e7be5).
- Objectifs de la guerre totale pirate : six scénarios, but, temps limité, repère doré, bilan au nom de l'objectif.

- 2026-12-26 : réunion des équipages gardés (naval/ile 443041d), des brûlots, de la forteresse, de l'amiral rival et du ralenti (9c1fbcd), des objectifs et des coffres (naval/objectifs 4e1d8e4). Ordre au départ : amiral rival, équipages, objectif. La bulle de l'amiral attend la fin du scénario et passe sous la ligne d'objectif. Six objectifs joués par l'ordinateur jusqu'au bilan, sans erreur.

- 2026-12-26 : réunion de l'île des deux camps, de l'or et des travaux (naval/ile 7855781).

- 2026-12-26 : réunion de la chasse au Kraken (043475e). Pendant la chasse : ni amiral rival, ni forteresse ; équipages gardés et brûlots du joueur conservés.

- 2026-12-26 : réunion des trombes marines (d4f899f), de l'équilibre des objectifs (8f79357) et des capitaines intelligents, étape 1 (3ae3927). 303 tests.

## 2026-12-26 (soir) : spectacle sur ordinateur, deuxième vague
`fracas.ts` : fumée par canon portée par le vent, explosions en chaîne, fort en pierre, eau du Kraken, flou. Chargé avec le fichier riche, donc jamais sur téléphone. Mesures dans `TEST_REPORT.md` : aucun réglage à baisser.
- 2026-12-26 : réunion du spectacle PC (3f5a551), des noms des amiraux et de l'équilibre refait (c30beea), des embuscades (b88d17c). 305 tests.

- 2026-12-27 : réunion de l'équipage qui suit le joueur d'un bateau à l'autre (130b329). 307 tests.

- 2026-12-27, PC : la barre du bas (roue, voiles, canons, brûlot) ne disparaît plus selon l’angle (`pc.css`, `reveal` dans `pc.ts`), demande de Vincent. Seuls les cadres du haut restent discrets. Vu sous quatre angles en 1920 × 1080, sans carte graphique ; à pied et suite complète des essais non refaits.

- 2026-12-27 : la guerre totale devient un menu de combats (menu.ts). Réunis : 19ece2a, a8035be, 5ac1ca3, 3275301, naval/pc bbe9c74.

- 2026-12-27, touches du mode pirate (`touches.ts`) : une touche, une action. N ouvrait la liste des navires en plus du brûlot ; 7 seul la commande, jamais dans l’aventure. Liste ouverte : seules barre et voiles répondent. Entrée ne presse plus le dernier bouton touché. Une touche relâchée en pause ne reste plus collée. Une touche changée dans les réglages gagne, l’action chassée prend une lettre libre, et l’aide affiche la vraie. Clavier reconnu dès la première lettre déplacée. Nouvelles touches : les ajouter à `FIXED`, lire avec `canon`, afficher avec `label`. Chaque touche essayée dans un navigateur, pas sur l’ordinateur de Vincent.
- 2026-12-27 : objectif « Le trésor de l'île » (razzia.ts, descente.ts, campview.ts) à la place des navires chargés d'or : débarquement à pied sur PC, depuis le navire sur téléphone.

- 2026-12-27 : réunion de 26120bb, 4fb22d4, b982eac, c64c416, 6eb3e70, 407c683 et 7db60e2. 357 tests. `stays` (foot.ts) rend faux à terre, sur l'île au trésor.

- 2026-12-27 : réunion de f688d60 (naufrage à terre) et 6ed6236 (chavirage, `KEEL`). 359 tests.

- 2026-12-27 : réunion de 72e2409 et bba6a0e (missions qui restent ouvertes). Chavirage : seule la correction `KEEL` est gardée dans sim.ts, `hold` par beau temps retiré. 363 tests.

- 2026-12-27 : réunion de e3184ce (rentrer à la base termine la mission accomplie). 364 tests.

- 2026-12-27 : réunion de d9608f3 (mer continue sur PC, `fondu.ts`). 364 tests.

- 2026-12-27 : réunion de 2fcf565 (canots de sauvetage qu'on peut couler, capitaines qui défendent leur or). 366 tests.
