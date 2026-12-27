# Rapport de tests

## Réussi
- 364 tests automatiques sur 364 (2026-12-25) : vol et appontage, guerre totale, audio, océan, navires, physique, artillerie (groupement centré, cibles mobiles), batailles, abordage, 8 missions, survie, cartes, sauvegarde et reprise.
- Version de production pilotée dans Chromium : clics et touches réels (campagne, départ, barre, souris, pause, reprise), tous les écrans, toutes les caméras, tempête de nuit, porte-avions, sous-marin, cuirassé, perte du navire, bilan, réglages. Aucune erreur sur les derniers passages.
- Guerre totale dans la version de production : menu, départ, 26 sons chargés, navire coulé puis passage automatique sur un autre. Aucune erreur.
- Pilotage après réunion, au rendu logiciel : liste « Piloter », décollage du chasseur et de l'hélicoptère, vues extérieure et cockpit, retour à la passerelle. Aucune erreur.
- Après réunion des graphismes : 12 textures chargées, menu, porte-avions dans l'archipel, cockpits du chasseur et de l'hélicoptère dégagés. Aucune erreur (qualité Basse, rendu logiciel).
- Après réunion de l'équilibrage : 4 guerres totales simulées en Officier, 2 gagnées et 2 perdues, toutes terminées (21 à 32 min) ; partie lancée à l'écran sans erreur. Mesures complètes dans EQUILIBRAGE.md.
- Après le premier gain de fluidité : flotte, avion et cockpit au format iPhone, et partie sur ordinateur en qualité Haute, image correcte et sans erreur. Gain non mesuré sur un vrai téléphone.
- Après réunion du pilotage arcade, au format iPhone : décollage, looping complet manche tiré, hélicoptère et son canon, écran allégé. Aucune erreur.
- Après réunion du deuxième gain de fluidité et des flottes rapprochées : 4 guerres simulées terminées (12 à 19 min, 2 gagnées, 2 perdues). Au format iPhone, flottes, avion et hélicoptère affichés sans erreur ; ennemi le plus proche à 4,4 km après 30 s, encore petit à l'image depuis la caméra de départ.
- Après réunion des missiles et du mode pirate, au format iPhone : alerte, contre-missile tiré, lunette ; menu et combat pirate, pause, sortie puis escarmouche. Aucune erreur (l'avertissement KHR_parallel_shader_compile vient du rendu logiciel). 4 guerres simulées : toutes finies.
- Après réunion de l'arme nucléaire : désignation, frappe et nuage au format iPhone ; boutons Contre-missile et Feu sans recouvrement en iPhone paysage, 1100x800 et 1600x900. Aucune erreur.
- Tir d'un missile antinavire au doigt (choix de l'arme, puis Feu) au format iPhone : le missile part, une cible est désignée d'office.
- Guerre totale pirate au doigt, au format iPhone : ordres, changement de navire, pause, sortie. Après le troisième gain de fluidité : flotte, avion et nuage nucléaire affichés sans erreur.
- Bateaux pirates plus résistants : 153 essais sur 153, guerre pirate lancée au format iPhone sans erreur.
- Nuée de petits bateaux pirates : 153 essais sur 153, bataille affichée au format iPhone sans erreur. En Moyenne, au départ : 288 → 632 ordres de dessin et 0,61 → 0,91 million de triangles par image ; simulation 0,09 → 0,20 ms par pas. À alléger.
- Grande bataille pirate réunie (ordinateur, voiles à motifs, mêlée allégée, vue dégagée, collisions, harpons, abordage) : 166 essais sur 166. Au format iPhone, Moyenne, au départ, 48 navires : 632 → 212 ordres de dessin et 0,91 → 0,77 million de triangles ; visée de côté sans voile devant.
- Même bataille sur ordinateur : souris capturée, et repli quand la page l'interdit ; harpon lancé puis coupé, quitter et reprendre la barre, saut à bord, pont vidé, reddition. La fin de la prise (changement de camp) n'est couverte que par les essais automatiques. Aucune erreur.
- Style peint et marins fauchés réunis : 171 essais sur 171. Format iPhone, Moyenne, départ de la guerre totale : environ 220 ordres de dessin et 0,77 million de triangles. En 70 s de bataille simulée, 128 marins touchés par des tirs ; ils tombent à leur poste, vus au format iPhone. Vue à la roue et abordage sur ordinateur, flotte, avion et nuage du mode moderne : aucune erreur.
- Mesure de fluidité pirate réunie : 171 essais sur 171. Mesure lancée au doigt depuis le menu pirate et depuis la pause (format iPhone), puis sur ordinateur : résultat affiché, partie en pause retrouvée intacte. Aucune erreur. Les chiffres obtenus ici, sans carte graphique, ne valent rien.
- Accueil simplifié réuni : 173 essais sur 173. Chaque écran de l'accueil ouvert puis refermé, guerre totale pirate lancée en deux gestes, au format iPhone et sur ordinateur. Aucune erreur.
- Carcasses, repli, galiotes à bombes, tirs sur l'équipage et couleurs des deux camps réunis : 180 essais sur 180. Au format iPhone (Queen Anne's Revenge) et sur ordinateur (La Cruelle) : départ, mitraille, puis 60 s de mêlée ; aucun bouton ne se recouvre, aucune erreur. iPhone, Moyenne, au départ : environ 224 ordres de dessin et 0,77 million de triangles ; simulation 0,65 ms par pas (rendu logiciel).
- Vent, tempête, chavirage et flottes de géants réunis : 191 essais sur 191. Au format iPhone et sur ordinateur : tempête après 4 min de combat simulé (vagues de 6 m, mâture du joueur effacée, mâts pleins à pied), départ « Que des géants », 3 min de mêlée. Aucune erreur. iPhone, Moyenne, au départ : environ 225 ordres de dessin et 0,77 million de triangles. Fluidité de la tempête non mesurée sur un vrai téléphone.
- Marins modelés et animés réunis : 191 essais sur 191. Marins au poste au format iPhone ; à pied et à l'abordage sur ordinateur. Aucune erreur. La page doit contenir `textures/marins.bin`.
- Réunion du 2026-12-26 (vue du ciel bb2d95a, grosses vagues d187233, retours de combat 3e129e4, image enrichie PC 8dbb6ef) : au format iPhone, 48 navires, 141 à 152 ordres de dessin et 0,50 à 0,65 million de triangles ; au format ordinateur, 64 navires, image enrichie chargée, vue du ciel aller et retour, abordage, tempête après 240 s avec des vagues de 8 à 9 m. Aucune erreur. Non vérifié : vrai iPhone, vraie carte graphique, sons.
- Mode moderne arcade (5a92534, 2026-12-26), formats iPhone et ordinateur, carte Borée : départ, chasseur, contre-missile affiché en vol, bombardier appelé et bombe larguée. Aucune erreur. Non vérifié : vrai iPhone, sons.
- Le Léviathan (441a686, 2026-12-26), formats iPhone et ordinateur : choisi dans le menu, 100 canons portent et tirent par bord, flottes de 24 et 32 navires. Aucune erreur. Non vérifié : vrai iPhone.
- Bilan de bataille pirate (a2e7be5, 2026-12-26), formats iPhone et ordinateur : cinq onglets ouverts en fin de bataille (fin provoquée), rien ne déborde. Aucune erreur. Non vérifié : vrai iPhone, bataille menée jusqu'au bout à la main.
- Trombes marines (tempête), équilibre des objectifs et capitaines intelligents réunis : six objectifs joués jusqu'au bilan sans joueur, formats iPhone et ordinateur, sans erreur. Fluidité réelle sur iPhone non mesurée.
- Spectacle PC deuxième vague, embuscades et noms des amiraux réunis : trombe en tempête avec l'image riche, vue du ciel et retour, deux objectifs sur iPhone simulé, sans erreur. Fluidité non mesurée sur vrais appareils.
- Équipage qui suit le joueur : deux batailles de suite sur deux navires différents, mêmes marins à bord, anciens en trop à terre, sauvegarde relue, sans erreur.
- Guerre totale en menu de cinq combats, navire doré, naufrage annoncé, base du roi, repêchage, Kraken revu, menu du bas : vus à l'image. Après la réunion du menu du bas, seuls 59 essais ciblés ont été relancés.
- Touches PC, abordage, trésor de l'île, port et améliorations, Kraken plus dur, alliés protecteurs : chantier, chasse au Kraken jusqu'au bilan, marche sur le pont et naufrage vus au navigateur. Le débarquement à pied n'a pas été joué ici.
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

## Fluidité en vol (2026-12-25)
Mesuré sans carte graphique, écran d'iPhone 16 Pro à l'horizontale, chasseur au-dessus d'une bataille de 64 navires (`TEL=1 Q=moyen node tools/perf.mjs /tmp/p vol`).
- Appels de dessin par image : 85 → 41. Calcul de la mer : 54 passes → 10 en altitude, 30 au ras de l'eau, vagues identiques (écart inférieur à 0,2 %).
- Matériaux préparés pendant la partie au lieu du chargement : 9 à la première image et 2 en plein combat → 1 et 0.
- Lumière du ciel : refaite d'un bloc toutes les 48 images, maintenant répartie sur trois images.
- Jamais mesuré sur un vrai téléphone.

## Première mesure sur un vrai iPhone 16 Pro (2026-12-25, Vincent)
Basse 57 images/s (carte 20,4 ms), Moyenne 36 (32,1 ms), Haute 18 (61,1 ms) : la carte graphique est la limite, en proportion du nombre de pixels. Réponse, à confirmer par une nouvelle mesure :
- Mer : 395 000 → 105 000 triangles dans la scène du banc (facettes de moins d'un pixel au loin), écume et petites rides lues seulement là où elles se voient, brume calculée une fois au lieu de deux.
- Coques, îles, arbres, équipages : bruit lu dans une texture au lieu d'être recalculé (`GLSL_NOISE_T`). Même style, mais les taches ne tombent plus aux mêmes endroits.
- Banc : détail du temps de la carte par élément en Moyenne. `MEASURE_V` périme les anciennes mesures.

## Fluidité du mode pirate en grand nombre (2026-12-25)

- Mêlée de 48 navires (24 par camp), format iPhone 16 Pro en Moyenne, sans carte graphique, même script avant et après (`node tools/perf-pirate.mjs`, `ZOOM=1` pour la longue-vue) : à l'œil nu, 1 182 ordres de dessin par image avant, 266 après, et 1,07 million de triangles avant, 0,67 après ; à la longue-vue, 609 ordres avant, 190 après, et 0,63 million de triangles avant, 0,46 après.
- `src/pirate/crowd.ts` : les voiliers éloignés d'un même modèle partagent deux ordres de dessin. Mâts brisés, voiles perdues, trous, feu et pavillon amené restent visibles. Le reflet utilise toujours cette version. `PView.reach` règle la distance et le nombre de maquettes complètes (téléphone : 125 m et 5 ; ordinateur : 240 m et 16).
- Images comparées à 110 m et en mêlée : mêmes couleurs, mêmes silhouettes. Les trous lointains sont peints et non percés.
- 153 essais réussis, construction correcte. Rien n'a été mesuré sur un vrai téléphone.

## Mesure de fluidité dans le mode pirate (2026-12-25)

- « Mesurer la fluidité » est au menu pirate, dans la pause d'un combat pirate et dans les réglages (deux boutons : mode pirate, mode moderne). La scène pirate est la grande guerre totale, 24 navires par camp, après 40 s de combat (`src/pirate/bout.ts`). Le texte copié nomme le mode, la bataille et le nombre de navires, et donne le temps de la carte graphique sans le style peint.
- Essayé dans un navigateur sans carte graphique, formats iPhone et PC : la bataille en pause est retrouvée à la même seconde avec les mêmes navires, puis reprend. Le style peint est coupé en revenant au mode moderne. Les images par seconde relevées ainsi ne valent rien pour un vrai appareil.
- Bordée de 18 canons du joueur, format iPhone : la fumée recouvrait jusqu'à 8,2 fois l'écran, 2,9 fois maintenant (moins de bouffées par canon, bouffées collées à l'œil effacées). Sur téléphone seulement.
- Mâts tombés à l'eau : plus de reflet, et dessinés moins loin. Mêlée de 48 navires avec le style peint, format iPhone en Moyenne : 396 ordres de dessin avant, 176 après ; 0,83 million de triangles avant, 0,77 après.
- Vue du ciel et histoires : 206 essais automatiques passés (dont 15 nouveaux) ; 50 histoires jouées sans écran, toutes finies en moins de 9 min ; menu, gestes à la souris, touches, retour à la barre et bilan essayés dans un navigateur sans carte graphique, formats iPhone et PC. Pincement à deux doigts simulé : zoom et pivot répondent.

## Moyenne allégée sur téléphone (2026-12-26)

- Point de départ, mesure de Vincent sur iPhone 16 Pro, guerre totale pirate de 52 navires : Moyenne 54 images/s, 46 dans les moments lents, carte 21,3 ms ; Basse 60, carte 10,8 ms. Le gain sur ce téléphone n'est pas encore mesuré.
- Même scène, sans carte graphique, format iPhone : 879 000 triangles et 253 ordres de dessin à chaque image avant ; en moyenne 704 000 et 198 après (une image sur deux à 822 000, l'autre à 586 000). Dessin de la vue seule, rendu logiciel, minimum de 8 passages : 934 → 842 ms.
- Reflet et ombres calculés chacun une image sur deux (`PHONE.turns`, mode pirate seulement) : écart moyen de 0,2 niveau sur 255 avec le calcul complet, pas de scintillement entre images successives. Un saut de caméra refait tout.
- Voiles et navires lointains en éclairage mat, brume calculée aux sommets, lampes éteintes ignorées, profondeur recopiée seulement si l'ombrage de contact la lit. Écart moyen avec l'image d'avant : 1,7 niveau sur 255. La définition est inchangée ; seules les voiles noires perdent un léger lustre.
- « Moyenne » choisie à la main sur téléphone tournait à un palier plus lourd que celui de la mesure (ombrage de contact en plus). Les deux sont maintenant identiques.
- Conseil de qualité jugé sur la cadence (52 images/s, 42 dans les moments lents) et non plus sur le temps de la carte. `MEASURE_V` = 3 : l'ancienne mesure ne force plus la Basse en Automatique.
- Tempête lancée au format iPhone : aucune erreur. 191 essais réussis, construction correcte.
- 2026-12-26, image enrichie sur ordinateur : 194 tests réussis ; navigateur sans carte graphique : bataille, retour au menu, nouvelle bataille, changement de qualité en plein combat, mode moderne ensuite ; iPhone 15 Pro simulé : `riche` non demandé, 48 navires. Non essayé : vraie carte graphique, son.
- 2026-12-26, ordinateur de Vincent (RTX 4060 Ti), version en ligne modifiée sur place : bataille de 112 s avec 64 navires, puis 96 navires, sans erreur ; mesures dans NEXT_STEP.md. Image calculée hors affichage : cadence réelle à l'écran et son non vérifiés.
- Objectifs de la guerre totale pirate et coffres : 244 essais réussis (dont 14 nouveaux). Convoi, sauvetage, amiral et passe essayés dans un navigateur sans carte graphique, formats iPhone et PC, du début au bilan ; butin et blocus joués sans écran seulement.

## Spectacle sur ordinateur, deuxième vague (2026-12-26, 22:40 Paris)
Mesuré sur l'ordinateur de Vincent (RTX 4060 Ti, 1920 × 1080, Ultra, calcul en 2400 de large), version en ligne 753aaf5, images avancées à la main. Temps médian / 95 % en millisecondes, au plus chargé :
- Guerre totale, 64 navires, 7 100 particules : processeur 10,7 / 12,9, carte 11 / 13,5.
- Que des géants et le fort, 9 600 particules : 10,7 / 13,5 et 10,6 / 13,7.
- Géants, tempête de nuit : 8,6 / 10,4 et 9,1 / 10. Kraken : 8,4 / 10,9 et 7,9 / 10,8.
Le budget de 60 images par seconde est de 16,7 ms. Une seule image longue (143 ms) dans les premières secondes de la première bataille. Pas mesuré : le ressenti fenêtre visible, les sons.
- Le trésor de l'île : 10 essais nouveaux (tests/razzia.test.ts). Joué par un pilote automatique dans un navigateur sans carte graphique, formats PC et iPhone, du débarquement au retour à bord ; retour au mouillage joué sans écran seulement. Non essayé : vrai PC, vrai iPhone, sons.
