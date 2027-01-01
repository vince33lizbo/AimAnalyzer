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

**Mode moderne arcade** (branche `naval/moderne`, retours de Vincent du 2026-12-26)
- Bombe nucléaire : plus de charge ni de stock. Le bouton « Bombe » (ou le hangar) appelle un bombardier qui arrive en vol derrière la flotte (`Pilot.bomber`, `World.addAir`) ; une bombe par bombardier, on peut en rappeler un 25 s après l'explosion. Aucun navire n'en porte : l'ordinateur ne peut pas en avoir. Absent de la campagne et de la simulation (`NONE`, `src/game/nuke.ts`). Réglages : `NUKE` (`src/sim/nuke.ts`), amis touchés à 35 % (`mercy`).
- Contre-missile en vol : même bouton et mêmes couleurs qu'à bord, zones plus courtes (`FLY`, `FLY_CAP`, `FLY_RELOAD` dans `defense.ts`). L'appareil du joueur (cellule comptée sur 100) encaisse deux missiles, le bombardier trois ; les canons l'usent seulement (`Aircraft.damage`). Il se remet doucement après 5 s sans coup, et ne craint rien pendant 8 s au départ (`Flight.grace`).
- Munitions infinies pour le navire et l'appareil du joueur hors simulation (`World.endless`, `Flight`). Seules les cadences limitent.
- Canon d'avion : les obus filent vers la cible choisie (`Shell.seek`, `SWING` et `BLIND` dans `flight.ts`).
- Combat aérien : quatre chasseurs déjà en l'air par porte-avions, patrouilles plus fournies, hangars regarnis, rafales au canon (`ai.ts`, `air.ts`, `war.ts`).
- Borée (`offshore`) en guerre totale : plateforme géante au centre (`RIG` dans `session.ts`, `giant()` dans `terrainmesh.ts`), attaquée par la flottille ennemie, objectif facultatif. Autres bâtiments agrandis (`BIG`).
- À confirmer par Vincent sur son iPhone : force du bombardier, contre-missile en vol, distances.

**Missiles et tirs lointains** (branche `naval/missiles`)
- Tir de missiles du joueur (Vincent : « je peux plus tirer de missile depuis les bateaux »). Causes : soutes des navires alliés vides en 2 min, donc rien à tirer après un changement de navire, et ennemis plus près que la portée minimale (2,5 à 4 km). En arcade, navire tenu par le joueur seulement : `CLOSE` 600 m ; soutes sans fin depuis `naval/moderne`. `Game.why()` donne la raison affichée sur le bouton Feu. Choix de l'arme dès l'appui (Safari n'envoie pas de clic si un autre doigt est posé). Une cible coulée ou perdue est remplacée au tir. Tests : `tests/launch.test.ts`.
- `src/game/defense.ts` : menaces qui visent le joueur, contre-missiles (`World.counter`, touche W en AZERTY), leurres, bilan. Zones de tir : `REACH`, `GREEN`, `LATE` (secondes avant l'impact).
- `src/game/shots.ts` : suivi du missile et choix du point d'impact, lunette verrouillée (`GameCam.lock`), comptes rendus. `src/ui/combat.ts` : alerte, flèches, silhouettes, boutons, et missiles en approche pendant le vol (`CombatHud.air`).
- `World.hands` : vrai quand le joueur tient son navire. Ses SAM automatiques et les leurres de l'escorte lui laissent alors les missiles qui le visent (`ESCORT`) ; canons rapprochés et leurres de dernière seconde restent automatiques. Les bancs sans écran n'y passent pas (`hands` faux).
- `FleetAI.duel` (`src/sim/ai.ts`) : depuis le rapprochement des flottes, les salves ne visaient plus que les gros navires et le joueur n'avait rien à abattre. En arcade, 2 ou 3 missiles subsoniques partent donc vers lui toutes les 30 à 44 s, hors stock de l'ennemi, seulement s'il tient son navire (`World.hands`), donc jamais dans `tools/bilan.mjs`.
- Mesure après réunion (guerre totale, haute mer, destroyer, 4 min au plus, graines 2, 4 et 9) : 8 missiles encaissés sans rien faire, 2 en se défendant (joueur automatique imparfait). La survie, elle, dépend surtout des canons et varie beaucoup d'une partie à l'autre : dans 2 parties sur 3 le destroyer automatique, qui ne manœuvre pas, coule même en se défendant.

**Mode pirate** (branche `naval/pirate`, tout dans `src/pirate/`)
- `sim.ts` : monde à part (`PWorld`, pas fixe de 1/60 s) ; `World` ne sert que de décor, sans navire. `specs.ts` : cotre, brick, frégate, galion. `game.ts` : combats, caméra, visée. `wood.ts` et `model.ts` : bois, voiles, mâts coupés à la hauteur touchée. `view.ts` : fumées, éclats, sillages.
- Destruction : un boulet suit sa course à travers le bateau et n'abîme que ce qu'il touche. Mât brisé à la hauteur du coup ; trou qui n'embarque de l'eau que s'il passe sous la surface ; 6 tranches × 2 bords qui se remplissent, d'où la gîte ; canon, gouvernail, soute aux poudres. Cette destruction ne concerne pas les navires modernes : à demander à Vincent avant de l'étendre.
- Guerre totale pirate : `war.ts` (`Armada`). Une seule grande bataille où tout se mélange (demande de Vincent : pas de mode à part) : grands navires historiques et petits bateaux (`SMALL`), `LINE` par camp sur téléphone, `LINE_PC` sur ordinateur ou `PConfig.line`, réserves à une fois et demie ; ordres (attaque, suivre, cible), relève à la perte du navire. Difficulté de ce mode : `g0` en bas du fichier. Les deux flottes sont entières dès le début, sans réserve ni renfort (demande de Vincent). Sur téléphone, rester à 24 par camp : budget de fluidité.
- Vrais navires : `fleet.ts`. Noms, tailles et nombre de canons repris de Wikipédia et de Johnson (1724) ; calibres des pirates, mâtures et tailles du Ranger, du Royal Fortune, du Fancy, du William, du Revenge et des sloops de Rhett sont estimés. Maquettes et pavillons dessinés par le code, aucun modèle récupéré. Les quatre bateaux génériques de `specs.ts` ne servent plus qu'aux tests.
- Voiles : `sails.ts`, un dessin par navire célèbre, un par camp pour les autres (toile sombre ou rouge : pirates ; toile claire : rois).
- Chocs : `PWorld.crash` (étrave dans le flanc, frottement, mât brisé, le plus léger souffre le plus). Les boulets touchent aussi les amis ; l'ordinateur retient son tir si un ami est dans l'axe et prévoit les abordages à dix secondes.
- Carcasses : `PShip.wreck` (hors de combat, encore à la surface) arrête les boulets, même brisée en deux (`solid`, `apart`), pèse trois fois plus au choc. `PWorld.blocked` suit la vraie courbe de trois boulets : le viseur affiche « Angle bloqué par une épave », l'ordinateur attend ou change de cible.
- Navire du joueur, doré partout (`ME`) : `gild` dans wood.ts change son rouge en or (bois et toile, sans texture de plus), `PView.mine` garde ces couleurs à ses navires perdus, `Pennants` le marque d'un grand fanion doré, `Halo` (camp.ts) pose un anneau sur l'eau, effacé pendant la visée (`hush`), rouge au naufrage. Un seul ordre de dessin de plus.
- Naufrage du joueur : `PHud.wreck` (annonce, cause tirée du bilan), classe `naufrage` qui vide l'écran, caméra qui recule (`down`), liste à droite après 3,6 s (`Armada.step`), puis vol de l'œil jusqu'au nouveau navire (`slip`).
- Navire proposé au départ : `LEVIATHAN`, le plus gros (menu.ts).
- Chavirer reste rare (`KEEL`, sim.ts) : au-delà de 17° de gîte la coque se redresse tant que la cale est à moins d'un tiers pleine, le rappel s'éteint à 46 % d'eau. Virage serré : gîte de 15 à 22°, 14 % de vitesse en moins. Restent capables de retourner un bateau : vague de flanc en tempête (`SURGE`), gros navire ennemi dans le flanc (`TIP`), Kraken, cale pleine. Un allié de l'ordinateur ne renverse plus les siens, le joueur oui. Avant : 6 % d'eau et un virage suffisaient, deux pertes sur trois étaient des chavirages.
- Aucune réparation ne ramène les morts : `dock` et `PShip.heal` (entre deux vagues, après le Kraken) ne rendent que les blessés, 40 % des pertes (`WOUND`).
- Réparer : au combat on colmate (`PATCH` secondes par trou et par équipe, rechargement à 30 %) ; à l'abri (`SAFE` = 225 m sans ennemi à découvert, 8 s sans coup reçu, une île peut cacher) c'est le radoub (`PShip.dock`) : charpente, blessés, canons, voiles, gréement de fortune (`jury`). Un mât abattu ne repousse pas, la fatigue ne descend pas sous 40 % du pire. Moins d'équipage, plus lent. Un mât abattu est remplacé en environ 40 s à l’abri. Les morts ne reviennent pas : seule la part `WOUND` des pertes est blessée et soignée toute seule.
- Repli : `AI.away` sous 62 % d'état, au plus un navire sur cinq par camp et deux fois par navire. Les amis visent en priorité ses poursuivants. Carte : cercle vert à l'abri, rouge pointillé sinon, flèche verte pour se dégager, navire en creux = il se replie. Il tire en reculant, reste à moins de 600 m du centre et revient ; sans mâts ni barre, il ne se replie pas.
- Taille contre taille : `PShip.batter` cumule les boulets reçus coup sur coup (calibre / 18, oubli en 4 s) ; au-delà de `SMASH` × (L / 12)⁴ le bateau est disloqué. Une grosse bordée pulvérise une chaloupe, un grand navire n'y arrive jamais. En échange, les petits passent derrière les grands, l'ordinateur les vise moins bien et l'enfilade par la poupe fait plus mal.
- Galiotes à bombes (La Cruelle, HMS Granado) : `PSpec.mortars`, réglages `MORTAR`, tir en cloche `lob`, explosion `boom` avec éclats, y compris sur les amis. Pas de tir à moins de 75 m.
- Que des géants : `PConfig.giants`, listes `GIANTS` et `GIANTS_ROYAL` (fleet.ts), `LINE_G` et `KING` (war.ts). Même code et mêmes règles que la guerre mêlée ; choix « Flottes » en haut du menu. Mesure : `G=1 node tools/perf-pirate.mjs`.
- Le Léviathan (`LEVIATHAN`, fleet.ts) : seul navire imaginaire, demandé par Vincent, 100 canons par bord, réservé au joueur dans les deux flottes. Le roi reçoit alors des géants en plus (`levi`, war.ts). Pièces simplifiées au-delà de 120 (`gunLo`), fumée et éclats plafonnés sur téléphone (view.ts).
- Tir libre : le joueur tire toujours ; une pièce hors de l’axe tire au bord de son secteur (`PWorld.rake`). L’ordinateur (`AI.salvo`) tire des deux bords sur tout ennemi bien placé, jamais à travers un ami.
- Coups critiques (`PWorld.crits`) : troisième boulet au même endroit = coque transpercée des deux côtés ; gouvernail brisé = 8 % de virage jusqu’à réparation. Mâts : `MAST` boulets de 18 pour un bas mât.
- Harpons : `PWorld.snug` = 30 m sur téléphone (tenu à distance), 5 m sur ordinateur (abordage). `AXE`, `SAW`, `FREE` (rope.ts) : temps pour couper.
- Barre au pouce : l’iPhone peut oublier un `pointerup` ; `PHud.release` rend la barre quand aucun doigt ne touche l’écran. Cause déduite du code, jamais reproduite sur un vrai téléphone.
- Chavirage : dans `crash`, `TIP` (élan × angle × racine du rapport de masse) ; `capsize` retourne le bateau, qui flotte coque en l’air puis coule comme une carcasse. L’ordinateur : les gros visent les petits devant eux, les petits s’écartent plus tôt.
- Harpons : `rope.ts` (portée, treuil, rupture en haut du fichier) ; `w.hook`, `w.linked`, `w.cut`. Touches G et X, bouton « Harpon » au doigt. Les ennemis proches lancent aussi.
- Solidité : `LEAK`, `HURT`, `BURST`, `POWDER`, `SINK` en haut de `sim.ts`, et la fatigue de la charpente (`worn`), qui garantit la fin d'un duel. Repères : duel 2 à 4 min, guerre totale 10 à 17 min.
- Au-delà de 280 m, coque et mâts passent à une version légère (`build(…, true)`).
- Difficulté : `SKILL`, `LAG`, `GUARD` (`game.ts`) ; voies d'eau : `LEAK` (`sim.ts`). Tests : `tests/pirate.test.ts`.
- Pas encore fait : sauvegarde, commandes pirate modifiables dans les réglages.

**Mode pirate sur ordinateur** (branche `naval/pc`)
- Même mode, même menu : `isDesk()` (`src/pirate/pc.ts`, pointeur principal précis) active d'office commandes et affichage PC. Rien ne change au doigt.
- `Desk` (`pc.ts`, `pc.css`) : ses écouteurs sont posés avant ceux de `Pirate`, donc `new Desk(g)` doit rester avant `new Pirate(…)` dans `main.ts`. Souris capturée ; si le navigateur refuse après un clic, le regard suit la souris et tourne aux bords de l'écran.
- Touches lues par position (`e.code`), affichées par `keyName`. M est à une autre place en AZERTY : voir `mapKey`. G et X sont réservées au harpon, B au jeu à pied.
- `Pirate.lens` : angle, recul, ombres et vue à la barre, remis à zéro par `Desk.plain()`. Vue à la barre (C) : les voiles proches y sont tramées.
- Écran allégé (`settings.hud` = `simple`) : `Desk.reveal` décide quand chaque élément apparaît. Taille des flottes : `PConfig.line`.
- Jeu à pied : `Desk` lit `pirate.foot` (`on`, `shoot()`, `tips`).
- Jamais vérifié : vraie carte graphique, vraie souris, capture dans la page en ligne.

**Pirates à pied et navires de commandement** (branche `naval/abordage`, PC seulement)
- `Pirate.foot` est nul sur téléphone : rien n'y est créé ni calculé. `crew.ts` : équipages, combats, grappins, reddition, prise (réglages dans `FOOT`). `foot.ts` : commandes, caméra, actions proposées, écran. `men.ts` : dessin ; l'aspect tient dans `parts()` et `dress()`. `flag.ts` : navires de commandement (réglages dans `COMMAND`).
- B quitte ou reprend la barre ; un second (`AI`) la tient entre-temps. L'action proposée (E) lance les grappins jusqu'à 24 m, fait sauter à bord jusqu'à 9 m, ou reprend la barre.
- Un homme visible vaut une part de l'équipage : battu, il la retire par `kill(…, true)`. Un navire se rend quand son pont est vide, ou capitaine battu et moins de 45 % des défenseurs. Pris, il passe côté pirate après 4,5 s ; sa maquette est refaite.
- Bord à bord, `Crews.hold` égalise vitesses et caps. Les cordes de `rope.ts` y mènent : `Foot.links` amarre quand le treuil a ramené le navire. X coupe les cordes et largue (`Foot.loose`), sauf si des hommes sont chez l'autre. Navire qui change de camp : `PView.turned`.
- Marins fauchés (téléphone compris) : `posts.ts` tient les postes, partagés par `PWorld.mow` et le dessin ; réglages dans `MOW`. Boulet ou mitraille sur un homme du pont : il tombe, son poste reste vide 35 s (`tumble` donne la pose de chute), l'équipage perd un quart de ce que cet homme représente. Navires avec équipage à pied : `Crews.mow` par `w.deck`. Le chef est épargné à la barre, pas à pied. Mesuré contre 540f735 : pertes par coup à peu près égales.
- Mitraille : désigner le navire suffit, la visée se cale au ras du pont ; 9 balles par pièce, bordée étalée sur toute la cible (`PWorld.sweep`). Une bordée de 20 pièces couche 9 à 12 hommes et retire environ un quart de l'équipage. Retour au joueur : `w.reaped`, compteur sous la croix (`PHud.reap`), barre d'équipage, cri (`cry`, jamais écouté). Le navire visé garde sa maquette complète deux fois plus loin (`PView.focus`), sinon ses marins n'étaient pas dessinés au-delà de 125 m sur téléphone.
- Flotte : meilleure cadence et visée tant que son navire de commandement tient ; désordre de 45 s s'il est perdu, 25 s si son chef est battu. Pas d'ordres pendant ce temps, ni depuis un autre navire.
- L'ordinateur n'aborde que le navire du joueur ; entre eux, les navires de l'ordinateur ne s'abordent pas. Tests : `tests/abordage.test.ts`. Jamais vérifié : sons à l'écoute, fluidité sur une vraie carte graphique, difficulté ressentie.
- Retour au navire : jamais sans raison ni message. `Foot.stays` (relevé sur place s'il reste des nôtres), `wrecks` (navire qui coule ou saute sous le joueur, ou le sien perdu), `retreat` (B : saut ou chaloupe). `Foot.busy` : le joueur se bat chez l'ennemi, `War.step` n'ouvre pas le choix d'un navire.
- Reprendre son personnage : R va du chef à un matelot, puis toujours du matelot au chef. B à la barre remet à pied, ou dit dans combien de secondes le chef se relève. `Foot.shift` quand on change de navire vu du ciel.
- Aventure (`c.chapter`) : `Crews.alone`, un navire vidé reste rendu, son or va dans `quest.found` (événement `vide`, `gold` remis à 0). Pas de prise de commandement ; son navire perdu termine la sortie même à l'abordage.
- `PHud` est construit au chargement, avant toute partie : ne pas y lire `g.c` ni `g.war` hors d'une fonction.

**Vent et tempête du mode pirate** (branche `naval/meteo`)
- Règles sans affichage : `src/pirate/weather.ts`. `drive` (vitesse selon l'allure, table `POLAR`, jamais sous 55 %), `tack` (louvoyer : ordinateur et repli), `gage` (avantage du vent), `Weather` (sautes de vent annoncées, cycle des tempêtes). Réglages : `POLAR`, `GAGE`, `GALE`, `PACE`.
- Guerre totale : une tempête vient toujours, d'abord entre 140 et 220 s, puis revient. Temps « Tempête » : on commence dedans. Petits combats : le vent tourne, mais le temps choisi reste.
- Élan (demande de Vincent, 2026-12-27) : la vitesse visée et l'accélération n'ont pas changé, seul le ralentissement (`PShip.brake`, réglages `COAST`, `coast` dans `weather.ts`). Un navire lancé perd sa vitesse en trop en 32 s (12 m de long) à 70 s (60 m). Voiles ouvertes face au vent, un grand navire freine nettement plus ; voiles serrées, le vent ne compte plus. Barre toute, mât qui traîne et eau à bord freinent aussi.
- Arrêt voulu : `PShip.halt()`, à rappeler tant qu'on veut s'arrêter, rend l’ancien freinage (décharger, vider une prise, débarquer). Tout nouvel objectif qui demande de s'arrêter doit l'appeler. Un navire de l'ordinateur qui réduit ses voiles freine aussi à l'ancienne, pour que ses manœuvres gardent leur sens.
- Mesuré sur 10 batailles de 300 s sans joueur, avant et après : 51 chocs contre 51, allure moyenne 0,54 contre 0,52, pertes comparables.
- Avantage du vent : jusqu'à 18 % de dispersion et 8 % de rechargement en moins, pour les deux camps. Tempête : dispersion + 55 %, l'ordinateur ouvre le feu 32 % plus près.
- Image : `src/pirate/storm.ts`, réglages dans `PEAK`. La mer passe du calme à la tempête par mélange de deux spectres prêts au chargement (`OceanSim.blend`, `OceanFFT.blend`) : même mer pour l'image et la physique, rien à reconstruire en jeu.
- `Engine.drift` : chemin du vent cumulé. Sans lui, un vent qui tourne ferait bondir nuages, risées et pluie (vent × temps). Nul ailleurs : le mode moderne garde son calcul.
- Téléphone : 40 % des gouttes, 14 traits de vent au lieu de 30, peu d'embruns, vent de l'image limité à 11,8 m/s pour éviter le motif d'écume coûteux de la mer.
- Vagues grossies le 2026-12-26 à la demande de Vincent (`PEAK` 9 m / 165 m, hauteur mesurée 10,1 m contre 6,5) et œil monté de 8 m (`LIFT`) : coque ennemie cachée environ 1 à 3 % du temps à 60 et 100 m, 12 à 16 % entre 150 et 300 m. Avec 12 m / 165 m, jusqu'à 41 %. Des vagues plus longues que 180 m paraissent plates.
- Relief des grandes vagues : dans la mer peinte (`oceanmesh.ts`, `uSeaH`), le dégradé s'étire du creux à la crête au-delà de 4 m de vagues. Aucun effet en mer calme ni dans le mode moderne, aucune lecture de texture en plus.
- Bateau retourné par une vague : `PShip.surge`, réglages `SURGE` et `steady`. Le risque (`heel`) monte quand la pente de flanc dépasse ce que tient la taille du bateau ; proue ou poupe face aux vagues, il ne monte jamais. Le joueur est prévenu avec le côté où virer, l'ordinateur vire seul. Essai sans écran, 32 navires, 120 s de tempête : 0 à 3 petits bateaux retournés sur trois essais ; aucun navire de plus de 35 m ne se retourne, sauf plein d'eau.
- Dans la tempête, `PShip.step` retient le roulis d'un bateau peu inondé : sans cela, les chaloupes chaviraient seules.
- Lisibilité par grosse mer (demande de Vincent) : au-delà de 4,9 m de vagues (`heavySea`, retour sous 4,3 m, donc jamais de clignotement), toute la mâture du joueur s'efface (`PModel.bare`, fondu `uSee`), même sans viser. L'image seule change ; le croquis d'avaries montre toujours les mâts. L'œil monte de 8 m (`LIFT`), ne roule plus avec le bateau, et les repères des trois ennemis les plus proches descendent juste au-dessus de leurs mâts.
- Pourquoi `PEAK.swell` 5,6 m et `len` 170 m : part du temps où une vague cache la coque visée à 200 m. Houle 7,4 m / 140 m et ancienne caméra : 38 %. 6 m / 180 m : 20 %, et 4 à 7 % avec l'œil monté de 4 à 6 m et stable. Les mâts ennemis ne sont jamais cachés.
- Cadran : `PHud.wind`. Tests : `tests/meteo.test.ts`. Jamais vérifié : fluidité de la tempête sur un vrai téléphone, sons à l'écoute, difficulté ressentie.

**Modes affichés**
- Vincent ne veut à l'écran que la guerre totale pirate (premier choix), la guerre totale moderne et la campagne. Les autres modes sont retirés des menus, pas du code : `SHOWN` (`src/game/session.ts`) et `SMALL_FIGHTS` (`src/pirate/menu.ts`) les font revenir. Une sauvegarde d'un mode retiré est gardée mais n'est pas proposée (`Game.saved`).

**Ensuite**
- Demandes de Vincent du 2026-12-25, toutes réunies : bombe nucléaire, provenance des missiles, contre-missile, tir de loin (silhouettes, lunette, caméra du missile), mode pirate, flottes plus proches, loopings, hélicoptère, tirs qui partent de l'arme, écran allégé.
- Page jouable : à jour le 2026-12-25 avec `dist/sons` et `dist/textures` (guerre totale, paysage, changement de navire, pilotage des aéronefs, graphismes, équilibrage, premier gain de fluidité, pilotage arcade, écran allégé, flottes rapprochées, deuxième gain de fluidité, missiles lisibles et contre-missile, mode pirate, arme nucléaire).
- Vérifier l'écran sur d'autres tailles de téléphone (iPhone 13 émulé, tenu en portrait : bon).
- Fluidité, prioritaire : saccades signalées sur iPhone 16 Pro. Relever « Mesurer la fluidité » (Réglages) sur ce téléphone.
- Budget de fluidité sur iPhone en Moyenne (60 images/s = 16,6 ms, dont peu de marge) : un ajout du mode pirate vise au plus 1 ms de carte, 15 ordres de dessin et 40 000 triangles en plus. Sur téléphone, éviter : nouvelle passe plein écran, `discard` sur de grandes surfaces, bruit calculé en boucle à chaque pixel, lampe supplémentaire, grandes fumées superposées. Vérifier avec `node tools/perf-pirate.mjs`.

- Tout matériau standard qui n'apparaît qu'en cours de combat doit avoir un exemplaire dans `WorldView.samples()`, sinon sa première apparition fige l'image.

**Travaux en parallèle**, un sujet par branche : `naval/pilotage`, `naval/graphismes`, `naval/fluidite`, `naval/equilibrage`, `naval/missiles`, `naval/nucleaire`, `naval/pirate`, `naval/pc`, `naval/abordage`. Elles sont réunies dans `claude/eloquent-cerf-ojvhh2`, puis la page est mise à jour. Ne rien envoyer sur `main` : chaque envoi y publie une version d'Aim Analyzer.

**Essais** : `npm test`. Pilotage essayé dans Chromium, au doigt (paysage et téléphone tenu droit), à la souris et au clavier.
Jamais vérifié : fluidité sur une vraie carte graphique ou un vrai téléphone, écoute des sons.

Reprise : `cd naval && npm install && npm run dev`. Pilote de test : `node tools/play.mjs dossier étapes.mjs`.

## Style peint du mode pirate (2026-12-25)
- Une bascule : `paint(true)` à la mise en place, `paint(false)` dans `stop()` (`src/pirate/style.ts`). Elle règle `U.uStyle` et `U.uWater`. Le mode moderne reste à `uStyle = 0` ; image comparée au pixel près avant et après une partie pirate.
- Où régler : mer (`oceanmesh.ts`, bloc « Style peint »), nuages et ciel (`sky.ts`, `uStyle`), couleurs finales et nuit (`post.ts`, passe `comp`), îles (`terrainmesh.ts`), palmiers et buissons (`render/palms.ts`), bois et toile (`PAINT_WOOD`, `PAINT_CLOTH` dans `wood.ts`, repris par `crowd.ts`), marins du téléphone, figures de proue, lanternes, volutes (`pirate/looks.ts`), pirates à pied (`parts()` dans `men.ts`).
- Téléphone : marins à gros traits et sans ombre, arbres lointains réduits. Format iPhone, Moyenne, départ de la guerre totale : 772 000 triangles et 230 ordres de dessin (767 000 et 221 sans le style). Coût des shaders égal en rendu logiciel. Jamais mesuré sur un vrai iPhone.
- Corrigé au passage : cadres de sabords des pièces de pont qui traversaient le pont ; blancs rendus comme du métal ; bords du fond marin visibles par temps de brume (style pirate seulement).

## Deux camps reconnaissables (2026-12-25)
- Règle : pirates sombres (noir, rouge, os), marine du roi claire (blanc, bleu, or). Un navire pris par l'autre camp en prend les couleurs. Plus de couleur propre à un navire : seul le dessin des voiles varie (`sails.ts`).
- Coque, pavois, lisse, espars et lanternes : `LIV` dans `model.ts`. Bas de voile en lambeaux chez les pirates : `TATTER` dans `wood.ts`. Pavillon de poupe qui reste sans mâts : `ENSIGN`. Le dessin groupé (`crowd.ts`) suit les mêmes règles.
- Repères : `camp.ts` (couleurs de l'affichage et des cartes, fanion au-dessus des alliés en un seul ordre de dessin). Rouge = nous, bleu = eux, partout ; doublé dans `pirate.css` (`--ami`, `--roi`).
- Contrôlé en image, format iPhone : jour, nuit, tempête, tous mâts tombés, vision deutéranope simulée.

## Hommes du mode pirate (2026-12-25)
- Modèles : « Pirate Kit » de Quaternius (CC0), allégés et réunis par `tools/marins.py` dans `public/textures/marins.bin` (440 Ko). Lecture, tenues, shader et dessin groupé : `src/pirate/troupe.ts`. Sans ce fichier, les ponts sont vides mais le jeu tourne.
- `look` choisit corps, chapeau et tenue d'après le camp et le grade ; couleurs dans `wardrobe`. Chef : capitaine roux à jambe de bois et perroquet. Marine du roi : bleu et blanc, tricorne.
- Gestes : ceux du kit (repos, marche, course, sabre, chute, coup reçu, saut) et des poses composées dans `compose` (pistolet, mousquet, garde, reddition, joie, manœuvre). `MenView.pose` (men.ts) choisit d'après l'état de l'homme, `PModel.crew` (model.ts) pour les marins au poste.
- Deux finesses : environ 2 600 et 500 triangles par homme ; bascule à 9 m sur téléphone, 24 à 26 m sur PC. Mêlée de 48 navires au format iPhone : 232 ordres et 724 000 triangles, contre 242 et 711 000 avant.

## Vue du ciel et histoires inventées du mode pirate (2026-12-26)

- Deux entrées. Au menu de la guerre totale pirate, « Votre place » : « Je commande », ou « Je regarde du ciel » avec une liste (au hasard, cinq genres d'histoires, grande bataille). Pendant un combat : bouton « Vue du ciel », touche O, ou menu de pause ; le second tient alors la barre, « Reprendre la barre » la rend. Pas de nouveau mode à l'accueil.
- `pirate/tales.ts`, sans affichage : `invent(graine)` choisit genre, vedettes, lieu, heure, temps et coups de théâtre ; `Tale` place les navires, donne des ordres (`AI.order` : `to`, `pace`, `wait`, `focus`) et décide de la fin ; `Chronicle` raconte et sert aussi en partie normale. Rien n'est joué d'avance, la bataille est simulée. `PShip.out` : navire sorti de l'histoire (hors d'atteinte), plus une cible.
- `pirate/sky.ts` : caméra (glisser, pincer ou molette, pivoter, suivre), vitesses `SPEEDS`, noms, fiche, phrases, bilan. Caméra automatique : plan d'ensemble puis là où ça chauffe.
- Pas d'histoire de nuit : vu de haut, on n'y distinguait plus les navires.
- Réglages d'équilibre : `guard` du navire vedette dans `Tale` (0,42 pour le dernier carré, 0,17 pour le sauvetage : sauvé 8 fois sur 10 avec 0,14), `LIMIT` = 9 min au plus.
- Coût vu de haut, 48 navires, format iPhone : 73 à 177 ordres de dessin et 0,29 à 0,41 million de triangles, contre 150 et 0,51 à la barre. Sur PC de près : jusqu'à 552 et 1,07 million, comme à la barre dans la mêlée.
- Reste : avis de Vincent, essai sur un vrai iPhone et un vrai PC, sons d'en haut jamais écoutés.

## Image enrichie sur ordinateur (2026-12-26)

- `src/pirate/riche.ts` (qualité et paliers), `cine.ts` (rayons, reflets d'objectif), `vie.ts` (mouettes, dauphins, gabiers, épaves flottantes, camps sur les îles). Chargés par `import()` seulement hors tactile : fichier `dist/assets/riche-*.js` à publier avec les autres. S'il manque, la bataille se joue sans.
- `BUILD` : réglages fixés à la création du moteur. `STEPS` : cinq paliers ; `TOP` : palier le plus haut de chaque qualité. En cas de ralentissement, `Game.adapt` retire d'abord ces paliers, puis suit `LADDER`.
- Qualité « Automatique » : `probe()` mesure la carte au premier combat, en insistant jusqu'à 0,7 s (au repos, la carte met 0,3 s à se réveiller et rend d'ici là un résultat jusqu'à dix fois trop bas). Seuils `POWER` calés le 2026-12-26 sur l'ordinateur de Vincent (RTX 4060 Ti, 12 fils, écran 1920 × 1080). Mesures : Ultra palier 4, 64 navires, processeur 8 à 9 ms par image (12,5 avant l'allègement des sillages et du reflet), carte 9 à 13 ms ; 96 navires en Haute, 10 ms.
- 32 navires en ligne par camp par défaut sur ordinateur (`LINE_PC`), jusqu'à 48 au menu ; 24 sur téléphone, inchangé.
- Barrettes sous la visée : une par canon du bord regardé (`Desk.guns`), dorée quand il est prêt, rouge s'il est détruit. Bouton de tir maintenu : chaque canon part dès qu'il est prêt.
- Son ample (`audio.ample`) : sons proches placés autour de la tête, écho des canons. Jamais écouté.
- `fx.parts.glare` : force des éclairs, baissée la nuit sur ordinateur seulement.

## Statistiques et bilan du mode pirate (2026-12-26)

- `src/pirate/stats.ts` (`PWorld.tally`), sans affichage : chaque tir, coup au but et dégât est noté pour le navire, son camp, et le joueur (`tally.me`, fixé à chaque image ; nul vu du ciel, car le second commande). Tests : `tests/stats.test.ts`.
- Règles : un coup de canon compte au plus une touche, mitraille comprise. Un navire perdu revient à qui l'a le plus abîmé, ami ou ennemi ; explosion, chavirage et pont pris reviennent à l'auteur direct. « Aide » : au moins 15 % des dégâts (`HELP`). `sunkBy` (récit, annonces) garde sa règle : le dernier ennemi.
- Nouveau dégât dans la simulation : passer par `hole`, `kill` ou `emit` suffit s'il arrive entre `tally.begin` et `tally.end` ; sinon poser `tally.by`.
- `src/pirate/bilan.ts` et `bilan.css` : onglets Mes exploits, Honte, Les deux camps, Palmarès, Carrière. Ouvert en fin de bataille, depuis la pause et depuis le bilan de la vue du ciel. Verdicts du tableau de la honte : `verdict`.
- Carrière et records : gardés sur l'appareil (`merdefer.pirate.carriere`), ajoutés seulement quand une bataille va au bout.
- Reste : avis de Vincent, essai sur un vrai iPhone.

## Saga : équipages et navires gardés d'une bataille à l'autre (2026-12-26)

- `src/pirate/saga.ts`, sans affichage : une seule sauvegarde (`merdefer.pirate.saga`, `saga()` et `keepSaga()`) pour les deux camps : équipages (`Unit`), coffres, journal de bord (`log`), prises. Le champ `rival` est réservé à l'amiral rival. Guerre totale commandée par le joueur seulement, pas la vue du ciel seule.
- Un navire est reconnu par son nom dans son camp. `Muster` lie les navires aux équipages au départ ; `rules()` appelle `settle` une seule fois dès que `result` est posé, d'où que vienne la fin. Quitter en cours de bataille ne compte pas.
- Réglages : `SAGA`. Survivants : marins debout et blessés ; navire coulé, 70 % repêchés ; explosé ou en pièces, 25 %. Un navire perdu est remplacé par un neuf, sans solidité gagnée. Effets au sommet (5 batailles) : rechargement -20 %, dispersion -25 %, pertes -15 %, réparations +30 %, coque +18 %.
- Affichage : `equipage.ts` (onglet « Équipage » du bilan, encadré avant de partir) ; en combat, le grade remplace le mot « Équipage » sous les deux navires.
- Mesuré sans joueur, 3 suites de 3 à 4 batailles de 6 min : 45 à 82 % des marins rentrent, l'avantage change de camp, aucun emballement constaté.

## Îles des deux camps, or et travaux (2026-12-26)

- Bouton « Notre île » au menu de la guerre totale et au bilan. `escale.ts` : visite (caméra, noms, fiches) ; `village.ts` : maquette, un seul maillage (38 000 triangles avec tous les ouvrages) ; `havre.ts` : plan des lieux tiré de la saga, sans affichage, posé sur un point d'ancrage pour pouvoir servir un jour de champ de bataille ; `travaux.ts` : ouvrages et prix.
- Lieux : port (navires de la saga à quai et au mouillage), maisons (une par marin aguerri, 16 au plus), salle des coffres, faits d'armes (figure de proue par grand navire vaincu, dernières batailles), cimetière, travaux.
- Or (`Camp.gold`) : 100 pièces par coffre rapporté (`COFFER`), 500 par tentacule de Kraken vendu (`PRICE`, réserve dans `tresor.ts`). Coffres : victoire 2, grand navire perdu par l'autre camp 1, objectif rempli 2 ou 3 (`bounty`).
- L'or bâtit 7 ouvrages, de 400 à 3 000 pièces (`WORKS`). Décidé par Vincent : agrandir l'île et le port. Aucun effet au combat, et rien pour les navires sans son accord. Le roi bâtit tout seul (`reign`).
- L'équipage du joueur le suit d'un bateau à l'autre (demandé par Vincent, `embark` dans `saga.ts`) : les anciens embarquent d'abord, ceux qui n'ont pas de place attendent à terre (`Camp.shore`) et remplacent les recrues suivantes ; l'équipage qui était à bord passe sur l'ancien navire. La solidité reste au navire. Pas de fiche par marin (Vincent) : un niveau par équipage et huit noms au plus.
- Trésor du roi (`royaume.ts`, réglages `CROWN`) : avant, il ne gagnait rien quand le joueur gagnait (mesuré : 0 dans 7 batailles gagnées sur 8) et rien ne le disait. Il touche maintenant, à chaque bataille : impôts 150 (+20 par ouvrage bâti), 40 par coffre de convoi passé, 60 par coffre repris, 10 par navire pirate perdu, en plus des coffres. Montré au bilan, à l'onglet « Équipage » et sur son île, avec un échafaudage sur l'ouvrage à venir. Sur 12 batailles d'essai (8 gagnées, 4 perdues, ordinateur à la place du joueur) : environ 5 500 pièces pour le roi, 4 300 pour nous, sans compter les tentacules ; 310 contre 510 en moyenne quand nous gagnons, hors convois.
- Niveaux d'équipage : `perks` donne les gains en pour cent, montrés avant de partir et au bilan, avec le barème des grades.
- Sans équipage gardé : chasseurs rivaux (`side > 1`), brûlots (`fuse`), marchands et porteurs d'or des objectifs.
- Reste : avis de Vincent, fluidité sur un vrai iPhone, attaques d'îles (demandées pour plus tard).

## Brûlots (2026-12-26)
- `src/pirate/brulots.ts` : un lougre sans équipage (`PShip.fuse`) lancé du bord regardé, vers le navire désigné, sinon droit devant. Il explose au premier navire touché, ami compris, incendie tout à moins de `FIRE.r` mètres et saute sur place si on le met en pièces. Il ne compte dans aucune flotte (`Armada.up`, `Tally.out`, `Tally.point`).
- Bouton « Brûlot », touche N. Quatre par camp ; le roi lance les siens (`KING`, par difficulté), les pirates aussi quand on regarde.
- Statistiques : `Rec.fires`, `Rec.burnt`, et `oops.burnt` au tableau de la honte. Un incendie de brûlot est maîtrisé après `FIRE.burn` secondes. Tests : `tests/brulots.test.ts`.

## Forteresse (2026-12-26)
- `src/pirate/fort.ts` (règles) et `fortview.ts` (image, un seul maillage d'environ 2 400 triangles, refait à chaque brèche). Place et camp en paramètres : `new Fort(w, x, z, side, diff)` et `rock(x, z)` à donner au `Terrain`. En guerre totale : `site` dans `bout.ts`, sur un flanc, choix « Lieu » du menu (`PConfig.fort`).
- Le fort n'est pas un navire : `PWorld.forts`, et un `PShip` factice (`Fort.crew`) sert de tireur et de fiche de statistiques. Le joueur le vise comme un point du monde (`Fort.pick`, `target()` dans `game.ts`).
- Un pan de mur cède, puis les coups passent au donjon ; `FORT.open` brèches ou donjon à zéro : tout tombe, et la poudre donne deux brûlots. Sous ses canons on n'est pas à l'abri.
- Mesure sans joueur (graines 4 à 7) : le roi gagne avec ou sans fort et brûlots ; le fort coule 0 à 5 navires. Les alliés l'usent à peine : l'abattre revient au joueur. Tests : `tests/fort.test.ts`.

## Objectifs de la guerre totale pirate (2026-12-26)

- Demande de Vincent : chaque guerre totale est liée à un objectif, avec un scénario. Tout est dans `pirate/quest.ts` : `draw` tire l'objectif (jamais deux fois de suite le même, ou choisi au menu, ligne « Objectif »), `Quest` place ce qu'il faut autour des deux flottes entières, donne des consignes à une partie des navires, et décide de la fin.
- Six objectifs : piller le convoi, le trésor de l'île (identifiant `butin`), couler l'amiral, sauver un des nôtres, briser le blocus, tenir la passe. Pas de trahison : Vincent a écarté la mutinerie.
- Temps limité de 4 min 30 à 5 min 30, 8 min 30 pour le trésor (`QUESTS[..].limit`) pour qu'il reste des survivants dans les deux camps. Au bout du temps, l'objectif tranche. `quest.reward` : 0 si perdu, de 0,6 à 1 si gagné, lu par l'équipage et l'île (`saga.ts`).
- Écran : scénario au début, ligne d'avancée et temps restant sous le compte des flottes, repère doré sur le navire de l'objectif et cercle doré sur la carte.
- Coffres (demande de Vincent, 2026-12-26) : `PShip.gold` = coffres à bord, 0 par défaut. `lure` (sim.ts) rapproche d'autant le navire aux yeux de l'ennemi, avec un plafond à 6 coffres, et ses alliés s'en prennent à ceux qui le visent. Mesuré : un grand navire est visé par 5 % des ennemis sans coffre, 11 % avec 2, 20 % avec 6, 35 % au plus à un instant donné. Le joueur est prévenu quand au moins trois ennemis visent ses coffres. Les navires de convoi en portent de 1 à 5.
- « Couler l'amiral » vise l'amiral rival (`rival.ts`) quand il est là. Équilibre remesuré avec les capitaines intelligents, étape 1 (9e07631), ordinateur à la place du joueur, difficulté moyenne, 24 navires par camp, 6 batailles par objectif (l'ancien butin n'existe plus) : amiral 4 gagnées, blocus 5, convoi 5, sauvetage 5, passe 3. Géants non remesurés. À refaire après les étapes suivantes de l'intelligence : `need`, `guard` et `limit` dans `quest.ts`.

## Le trésor de l'île (2026-12-27)

- Demande de Vincent : plus de navires pleins d'or au départ. On va sur une île, on s'y bat, on prend les coffres, on s'enfuit avec, sans être sûr de s'en sortir. L'ancien objectif était trop facile pour un humain.
- `razzia.ts` : règles seules, sans écran ni guerre totale. `cove(x, z, graine)` pose l'île et son camp (à passer à `Terrain`, voir `place`), `Razzia` tient soldats, batterie, coffres, chargement, coffres à la mer, mouillages. `send` : les hommes débarquent sans le joueur (iPhone, ou touche L). `errand` : route d'un navire mené par l'ordinateur. Réglages dans `RAID` (trois valeurs = trois difficultés). Réutilisable tel quel par le mode aventure : `quest.ts` n'ajoute que le temps limité, les textes et les consignes aux deux flottes.
- `descente.ts` : à pied sur PC. Le camp est un « navire » immobile hors de `w.ships` dont la fiche porte un `sol` (specs.ts) ; `crew.ts` y marche et s'y bat sans autre changement. `task` donne leur conduite aux hommes (suivre le chef, porter, accourir à la cloche), `onFall` tient le compte. Un garde vaut 2,4 soldats (`LAND`).
- `campview.ts` : camp, coffres, ponton, chaloupe, bouées du mouillage. Trois ordres de dessin fixes plus les coffres.
- Déroulé : cinq coffres, il en faut 3 (2 en facile). Chaque coffre à bord ralentit de 10 % et attire l'ennemi. Tirer sur le camp fauche des soldats. La cloche envoie des navires barrer la route du mouillage. Coulé, on perd ses coffres à la mer : allié ou navire du roi peut les repêcher.
- Le lieu à rejoindre (`spot`) a son repère doré commun à tous les modes (`cap.ts`). Un navire qui repêche des naufragés (`w.rescue`) n'est pris ni pour le barrage ni pour un coffre à la mer.
- Navire coulé pendant que le chef est à terre : `busy` (foot.ts) est faux, le débarquement finit, les coffres retournent sur l'île et l'écran propose un autre navire. Sans cela, le joueur restait bloqué sur la plage.
- Mesuré, ordinateur à la place du joueur, difficulté moyenne, sans relève : 2 réussites sur 6, puis 1 sur 3 après le dernier choix d'îles. Remesuré le 2026-12-27 au soir avec le repêchage et la branche commune 8cbb3e6 : 1 sur 3, donc inchangé. Aucun humain ne l'a encore joué. À la réunion avec naval/abordage (483c4db) : `stays` de foot.ts doit rendre faux quand le chef est à terre, sinon le débarquement ne finit pas. Si c'est trop dur : `guard`, `aim`, et le nombre de navires du barrage (`lead`, quest.ts).

## Amiral rival (2026-12-26)
- `src/pirate/rival.ts` : quatre caractères (`WHO`), répliques par situation, mémoire sur l'appareil (clé `merdefer.pirate.rival`, `Memory`). Il prend la place d'un navire du roi, vise toujours le joueur, revient sur plus gros après chaque défaite (`SHIPS`) et part à la retraite après `LIFE` défaites, un autre le remplace. Absent quand on regarde du ciel dès le départ et de la mesure de fluidité.
- `rivalui.ts` : portrait dessiné (trois humeurs) et bulle sous le compte des flottes. Cercle jaune sur la petite carte. Score ajouté au titre du bilan. Tests : `tests/rival.test.ts`.

## Ralenti de légende (2026-12-26)
- `src/pirate/legend.ts` : `Finish` (règle, sans image) et `Legend` (temps, caméra, bandes noires). Bordée du joueur sur un géant (`LEGEND.L`) ou sur l'amiral rival, déjà sous `LEGEND.weak` d'état : assez de coups au but, et la soute saute. Au plus `LEGEND.max` par bataille, `LEGEND.rest` secondes entre deux. Environ 5 s à l'écran.
- Un toucher, un clic ou une touche passe la scène sans changer l'issue. Rien ne s'affiche si l'appareil demande moins d'animations. Tests : `tests/legend.test.ts`.

## Spectacle sur ordinateur (2026-12-26, soir)

- `src/pirate/fracas.ts`, dans le fichier `riche` (jamais chargé sur téléphone). Demande de Vincent : la fumée d'une bordée est proportionnelle au nombre de canons et part avec le vent (`powder`), sur ordinateur seulement. Elle ne gêne pas encore la vue des navires de l'ordinateur : ce serait au fil de leur intelligence.
- Explosions en chaîne, onde de choc, champignon, débris en feu, mer en feu (`blast`, `burn`) ; brûlots en torche ; poussière, garnison, torches et pierres de taille du fort (`crumble`, `garrison`, `torches`, `masonry`) ; gerbes à l'étrave (`bow`).
- `cine.ts` : onde de choc, air chaud au-dessus des feux, flou d'arrière-plan du ralenti de légende et de la longue-vue. `glowSea` (riche.ts) : sillages lumineux la nuit.
- `Riche.frame` est appelé aussi par la vue du ciel. `uLamp` reste à 0 dans le mode pirate : la nuit se lit avec `dusk(sky.sun.y)`.
## La chasse au Kraken (combat spécial du mode pirate)
- Choisie à la main (`c.hunt`, écran « Guerre totale pirate », ligne « Bataille ») ; le Kraken n'existe dans aucune autre bataille, demande de Vincent.
- `src/pirate/chasse.ts` : trois camps, pirates (0), roi (1) et Harponneurs (2, vert et os), en triangle autour de la bête. Leur chef, la Mère Cachalot (`CACHALOT`, répliques `SAYS`, navire « La Vieille Rancune »), dit pourquoi elle est là ; bête morte, ils s'en vont sans tirer (`leave`, `s.out`).
- Bête morte : nos navires retrouvent de quoi avancer (`rally`, `JURY`), l'amiral du roi arrive dans notre dos, et il suffit de rentrer à notre île (`home`, demande de Vincent du 2026-12-27 : ne plus devoir couler l'amiral). Le couler donne un tentacule de plus ; après `DUEL` secondes, il renonce et c'est gagné aussi.
- Notre vraie île (`havre.ts`, `village.ts`) est posée au nord par `bout.ts` (`HOME`, `base`) ; `landfall(base)` donne le point d'arrivée. Coût : 13 400 triangles, 5 ordres de dessin.
- Réutilisable par toute mission (`Mission` dans `quest.ts`) : `home` {x, z, r, name} affiche le repère vert et l'ancre sur la carte, la mission juge l'arrivée ; `voice` (`Speaker` de `rival.ts`) affiche portrait et bulle. `Hunt` sans `port` : couler l'amiral ou tenir.
- Réglages : `TIME`, `DUEL`, `TEAM`, `OURS` (coups encaissés par nos alliés), solidité de l'amiral dans `admiral()`.
- Viser un ennemi s'écrit `side > 0`, pas `side === 1` ; `side === 1` reste réservé au roi.
- Récompense : 1 tentacule pour la victoire, 1 pour le coup de grâce, 1 pour cinq tentacules tranchés, 1 si l'amiral est coulé. Réserve dans `src/pirate/tresor.ts` (`stash`, `stow`, `spend`).
- `src/pirate/kraken.ts` : règles et réglages de la bête (`MOODS`, trois niveaux, un par difficulté) ; `krakenview.ts` : image, sons.
- Ruse (2026-12-27, Vincent la trouvait « hyper simple » : en tournant à 185 m on ne risquait rien). Canonnée de loin au-delà de `grudge`, elle plonge et surgit là où le tireur sera dans `warn` secondes (`breach`, `burst`) : changer de cap ou d'allure l'esquive. Tentacules libres devant la tête (`shield`), encre qui gêne la vue et la recharge (`ink`, `blind`), folle sous `rage` de vie. `again` : temps entre deux chasses ; `mercy` : délai laissé au joueur saisi.
- Mesuré avec un joueur imité (tourne à 150 ou 185 m, tire sur la tête, évite les bouillons), en 720 s : Matelot gagné 7 fois sur 8, moyenne 1 sur 8 avec trois autres essais arrêtés à moins de 11 % de vie, d'où `TIME` porté à 840 s ; difficile 0 sur 2. Avant : 7 sur 8 toutes difficultés réunies.
- Mesuré sans joueur (2026-12-27) : facile gagnée 2 fois sur 2, moyenne 1 sur 4, difficile 0 sur 2. Bête tuée d'office à 200 s : on rentre 7 fois sur 8, en 48 à 182 s.
- Jamais vérifié : fluidité sur un vrai iPhone, sons à l'écoute, difficulté ressentie par un joueur.

## Trombes marines (tempête du mode pirate)
- `src/pirate/trombe.ts`, réglages dans `SPOUT` : seulement quand la tempête dépasse 0,8, trois à la fois au plus. Elles attirent les navires, les font tourner, arrachent des mâts pendant 6,5 s puis les rejettent. Un navire de l'ordinateur sur deux s'écarte (`flee`). Dégâts au compte d'« une trombe marine » dans les statistiques, section « Dans les trombes » au bilan.
- `src/pirate/trombeview.ts` : un seul ordre de dessin pour toutes, environ 1 500 triangles chacune sur téléphone ; aucun programme ajouté en cours de partie. Son : `audio.whirl`.
- Mesuré sur 130 s de tempête, 40 navires sans joueur, quatre tirages : 6 trombes, 5 à 9 navires pris, 6 à 14 mâts arrachés.
- Jamais vérifié : fluidité sur un vrai iPhone (surtout quand la trombe remplit l'écran), sons à l'écoute.

## Capitaines de l'ordinateur (2026-12-26)

- Demande de Vincent : l'intelligence des autres navires est l'aspect le plus développé du jeu. Trois fichiers dans `src/pirate/` : `capitaine.ts` (classe `AI`, toujours exportée aussi par `sim.ts`), `etat-major.ts` (`PWorld.staff`, ce qu'un camp décide ensemble), `caracteres.ts` (six caractères ; ceux des capitaines connus sont fixés, les autres tirés de l'identité du navire).
- Manœuvre (`think`) : une à deux fois par seconde, le capitaine imagine douze caps à 4, 9 et 15 s, compare ce qu'il donnerait et recevrait (canons chargés de chaque bord, distance, enfilade, vent, place dans la tenaille, îles, forts), et garde le meilleur. Poids : `WEIGH`.
- Choix de la proie (`choose`) : proche, abîmée, chargée d'or, ou qui menace un ami ; deux ou trois navires par proie. Contre le joueur, `w.press` (`PRESS`, war.ts) limite à 2, 3 ou 4,5 ennemis à la fois selon la difficulté, sans être un plafond strict.
- Jugement `wit` (`WIT`, war.ts) : 0,4, 0,8 ou 1 selon la difficulté ; alliés 0,8. Ruse et lecture des habitudes demandent un jugement élevé (feinte à partir de 0,7, habitudes au-dessus de 0,6) : absentes en facile.
- Ruse : un capitaine rusé et poursuivi feint de fuir vers les siens, puis se retourne avec eux. Une fois par bataille et par navire.
- Habitudes : après cinq bordées, si plus de 72 % partent du même bord, l'ennemi arrive par l'autre, et le joueur en est prévenu.
- À l'écran : caractère et intention du capitaine sous le schéma de l'ennemi (intention seule sur téléphone), et dans la fiche de la vue du ciel. Avertissements au plus toutes les 13 s environ (`QUIET`).
- Mesuré à flottes égales, 12 contre 12, même précision : les nouveaux capitaines gagnent 11 batailles sur 16 contre les anciens et tirent environ 20 % plus souvent. Le rechargement des navires de l'ordinateur a donc été rallongé de 20 % (`g0.lag`) pour garder des survivants.
- Coût : environ 40 µs par décision contre 27 avant, sur la machine d'essai. Fluidité à vérifier sur l'iPhone de Vincent.
- Embuscades (`embuscade.ts`, réglages `TRAP`) : au début de la guerre totale, dans chaque camp, trois ou quatre navires au plus peuvent s'éclipser derrière l'îlot du flanc (ajouté dans `bout.ts`, en face du fort ; absent du convoi, du butin et de la chasse au Kraken), attendre voiles serrées, puis surgir. À l'affût, ils disparaissent de la carte et des repères d'en face. Une tentative par camp ; elle échoue si le groupe est pris en route. Essais, 12 batailles : le groupe allié arrive à se cacher dans plus de la moitié des cas, celui du roi un peu moins souvent. En facile, le roi n'en tend pas (jugement sous 0,7).
- Repêchage des équipages (demande de Vincent, PC seulement : `PWorld.rescue` est nul sur téléphone). `sauvetage.ts` (réglages `HELP`) : un navire qui sombre met ses hommes à l'eau (`Raft`) ; chaque camp envoie jusqu'à trois navires de l'ordinateur, proches, légers et en état, là où l'ennemi n'est pas trop présent. Le joueur n'a rien à faire et n'est jamais envoyé. Un sauveteur qui coule remet ses rescapés à l'eau. Après 90 s, les noyades commencent. `Muster.back` (saga.ts) compte alors les vrais rescapés ; sur téléphone, la part fixe `SAGA.rescue` reste. Mesuré sur huit batailles : (avant que les canots soient coulables) environ 68 % des hommes à l'eau rentrent, comme la part fixe. Dessin : `sauvetage-vue.ts`, un seul ordre de dessin de plus (les canots), les hommes passent par le `Troupe` de `PView`.
- Les canots sont de vrais bateaux (demande de Vincent) : `Boat` dans sauvetage.ts, un à trois par sauveteur, aller, chargement, retour. `Rescue.stop`, appelé par `PWorld.fly`, teste chaque boulet : touché, le canot disparaît, la moitié de ses hommes est perdue, l'autre retourne à l'eau. Boulet qui passe près ou ennemi à moins de 130 m : il force l'allure et zigzague ; à moins de 60 m, il rentre et n'est relancé qu'au calme. Deux canots perdus et plus aucun dehors : ce sauveteur renonce. Le gros canot des naufragés est coulable aussi. La croix du joueur les désigne (`Rescue.pick`) ; un capitaine sans autre cible tire sur ceux d'en face, sauf les plus prudents (`sinkBoat`, capitaine.ts). Mesuré sur neuf batailles : environ 53 % des hommes rentrent, trois canots coulés par camp. Trop dur : `lost`, `fear`, ou la portée de `sinkBoat`.
- Les capitaines défendent aussi l'or et les amis contre le joueur : `Court.threat` (garde.ts) dit qui il menace (le navire sur lequel il tire, sinon le navire à l'or le plus proche). Gain mesuré incertain, à confirmer en jouant.
- La garde du chef (`garde.ts`, `PWorld.staff.court`, réglages `COURT`), dans les deux modes dès que le joueur tient la barre et qu'il a des alliés : un à trois navires restent près de lui ; en danger (agrippé, entouré, très abîmé), jusqu'à quatre alliés jurent d'abattre ses assaillants (`oath`) ; la proie sur laquelle il tire attire ses amis (`point`) ; ils évitent de passer devant ses canons ; s'il sombre, cinq au plus foncent sur le coupable. Mesuré sur 24 batailles avec et 24 sans, mêmes graines : 9 gagnées contre 10, joueur coulé 6 fois dans les deux cas. C'est un comportement, pas un avantage.
- `PWorld.hub` : centre dont les capitaines ne s'éloignent pas trop, (0, 0) par défaut.
- Le faible contre le fort (`DAVID` dans capitaine.ts, jugement 0,7 au moins, donc pas en facile) : face à un navire 1,7 fois plus fort ou davantage, il reste de 170 à 290 m et le harcèle (`harcèle`) : de loin un petit est dur à toucher, un géant ne se rate pas. Mesuré, deux petits contre L'Hermione et trois contre le Soleil Royal, 176 batailles de chaque côté : 94 gagnées contre 74 sans. Grandes batailles, 18 de chaque : 7 gagnées par le joueur contre 9, écart dans le bruit.
- Essayées puis retirées, 40 batailles ou plus chacune, aucune ne gagne davantage : faire le mort, recharger à couvert, coller à la poupe ou viser le gouvernail, agripper un géant, se changer en brûlot. Premier brouillon dans l'historique, d445bdb.
- Défendre l'or contre le joueur (`Court.threat`, `COURT.shield`) : les capitaines savaient protéger un des leurs d'un navire de l'ordinateur, pas du joueur. Ils retiennent maintenant celui qu'il canonne, sinon le navire chargé d'or qu'il approche à moins de 320 m. Mesuré sur 28 convois avec un joueur simulé qui chasse l'or : 6 marchands pris contre 12 sans, mais l'écart vient surtout de la première moitié des essais ; à confirmer en jouant.
- Pas encore fait : se rassembler contre le Kraken, lier `Spouts.flee` et les niveaux d'équipage au jugement.

## Aventure pirate (mode à part)

**Mer continue sur ordinateur, premier pas (2026-12-27).** Au retour, l'escale s'installe dans la partie en cours (`Escale.dock`, `Pirate.dock` et `idle`) : même mer, même ciel, même heure ; les navires sont refaits à neuf à quai (`berth`), et une coque agrandie sort du chantier sans rechargement. Au départ, la partie est encore reconstruite, mais la dernière image reste à l'écran et se fond dans la nouvelle (`fondu.ts`, `cross` dans main.ts). Sur téléphone, rien ne change. Suite possible : garder la même mer au départ aussi, en gardant une seule carte pour tous les chapitres.

**Fins de mission, butin, retour libre (2026-12-27, retours de Vincent).** Entrer dans une zone ne suffit plus : `Sortie.unload` demande d'être sur place, presque arrêté (moins de 4 m/s), sans ennemi en état de nuire (`Sortie.threat`) à moins de `PORT` (300 m) du port ou 230 m d'une livraison. Au port, la terre ne cache pas ; ailleurs, au-delà de 120 m, un ennemi derrière une île ne compte pas. Toute nouvelle mission de livraison doit passer par `unload`, jamais par `there` s'il peut y avoir des ennemis.
Mission réussie avec `loose` (toujours en jeu, absent des essais) : `Sortie.won`, la mer reste ouverte. On finit en rentrant au port, sans avoir besoin de s'arrêter ni de ramasser quoi que ce soit (règle de Vincent : les caisses sont un bonus, jamais une étape ni une condition), ou par « Rentrer au port avec le butin » dans la pause (refusé si un ennemi est à moins de 350 m). La réussite est écrite tout de suite ; couler ensuite ne perd que le butin à bord.
`epaves.ts` : règles du butin (réglages `EPAVES`). Navire du roi coulé : caisses à repêcher en passant. Capturé : à vider en restant à côté cinq secondes, une fois et demie la valeur. `payday` ne paie plus que ce qui a été ramassé. `flottaison.ts` : l'image, un seul ordre de dessin.
« La Caisse du roi », rencontre en route : prise, le roi perd 150 pièces ; arrivée à Fort-Royal, il en gagne 120.
- `chapitres.ts` : l'histoire, un chapitre par entrée (lieu, navire, bande, répliques, étapes, variantes). `sortie.ts` : règles communes (étapes, port, voyage, prises au harpon `GRAB`, rencontres). `monde.ts` : la carte, décalée pour que l'action soit à l'origine, où les capitaines se tiennent. `aventure.ts` : progression. `recit.ts`, `carte.ts`, `cap.ts` : taverne, carte, repères.
- Une étape se juge sur son résultat (`done`), jamais sur les dégâts. Un échec adoucit le chapitre (`EASE`), rentrer au port ne coûte rien.
- Sauvegardes : `merdefer.pirate.aventure` et `merdefer.pirate.aventure.saga`. L'ancienne `merdefer.pirate.saga` n'est plus lue ni effacée.
- Reste : avis de Vincent sur la difficulté, essai sur un vrai iPhone et sur son PC.

### Aventure : le bateau du joueur (`chantier.ts`, `bateau.ts`)
- Un seul bateau, gardé dans `voyage().boat` : nom, coque (rang dans `HULLS`), niveau de six améliorations (`PARTS`). `Chapter.hull` est la coque conseillée : elle se débloque à ce chapitre et se paie. Coque en retard : `behind()` adoucit les ennemis comme un échec.
- `tuned()` donne la fiche améliorée, `fit()` règle le navire à la mise à l'eau. Voiles : `look` (sails.ts), de la toile rapiécée à la rouge.
- Or : `payday()` ajoute les prises aux coffres, même en cas de défaite. Les ouvrages de l'île ont un prix (`fee`) et un effet (`use`) pour le joueur ; `cost` reste le prix du roi.
- Équilibre vu au banc (ordinateur aux commandes, peu d'essais) : Kraken et amiral demandent deux ou trois niveaux d'améliorations.
- Reste : avis de Vincent sur les prix et la difficulté, essai sur un vrai iPhone.
