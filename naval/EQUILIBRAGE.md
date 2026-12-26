# Équilibrage : règles et mesures

Banc d'essai : `node tools/bilan.mjs guerre|campagne …` (options en tête du fichier). Il joue des parties entières sans écran, avec tous les navires menés par l'ordinateur.

## Guerre totale
- **Fin** (`war.ts`, `verdict`) : une flotte sans réserve rompt quand sa valeur tombe trop bas face à l'autre. Le seuil monte avec la durée avec un délai plus long pour le joueur. Un navire sans munitions compte pour moitié.
- **Ravitaillement** (`ai.ts`, `refit`) : dans les deux camps, un navire à sec va se réarmer près du ravitailleur et revient. Si le ravitailleur est coulé, il se retire.
- **Côtes** (`route.ts`) : les navires de surface contournent les îles. Les sous-marins gardent leur évitement simple.
- **Difficulté** (`war.ts`, `EVEN`) : écarts resserrés, car ceux du duel, multipliés par vingt navires, décidaient seuls.

## Allure arcade (demande de Vincent, 2026-12-25)
Réglages actifs dans tous les modes sauf « simulation », où `World.pace` reste à 1.
- `PACE` = 1,6 (`session.ts`) : navires et torpilles 1,6 fois plus rapides, virages et accélérations plus vifs.
- Guerre totale (2026-12-26) : flottes à 5,4 km l'une de l'autre (8,6 avant, 18 à l'origine), premières lignes à portée de vue dès le départ. Mesure sur 4 batailles, flotte, niveau Officier : 11,5 min en moyenne (15,8 avant), 3 victoires sur 4 (2 sur 4 avant), pertes 18,0 / 21,8. Peu de tirages : tendance seulement.
- Distances de combat plafonnées dans `ai.ts` (`w.pace > 1`) : on se bat à vue.
- `playerGuard` : le navire du joueur n'encaisse que 30 % (Matelot) à 60 % (Amiral) des dégâts.
- Renforts à 200 s et 400 s au plus tard ; usure du verdict à partir de 12 min pour l'ennemi, 15 min pour le joueur.

Mesures en flottes entières, haute mer, tirages 1 à 6 : un même tirage rejoue la même partie.

| Difficulté | Victoires | Durée |
|---|---|---|
| Matelot | 6 sur 6 | 5 à 12 min |
| Officier | 6 sur 6 | 10 à 14 min |
| Commandant | 5 sur 6 | 11 à 21 min |
| Amiral | 3 sur 6 | 13 à 18 min |

Ces chiffres datent d'avant la réunion avec la fluidité. Contrôle après : Officier 2 sur 4, Commandant 3 sur 4, 12 à 19 min, toutes finies.
Cinq cartes côtières en Officier : 9 victoires sur 10. Aucune bataille inachevée.
Premier ennemi à moins de 4 km : 40 à 60 s, au lieu de 340 à 360 s (jamais dans un essai sur quatre).

## Campagne
- m2 : batterie et patrouilleurs moins armés selon la difficulté ; corvette alliée à partir de Commandant.
- m5 : relève alliée 4 min après la seconde attaque ; la mission s'achève quand les assaillants sont coulés ou à sec.
- m6, m7 : un allié plus fort à partir de Commandant.
- m7 : un porte-avions dont les avions sont en vol n'est plus compté comme désarmé ; il faut le couler.
- m8 : les alliés rompent la ligne au contact ; l'Admiral Rehn est blindé (`guard`) pour un vrai duel ; une escorte de moins en Commandant.

## Limites connues
- Le navire de départ du joueur (destroyer d'avant-garde), mené par l'ordinateur, coule souvent entre 2 et 5 min. Le jeu passe alors à un autre bâtiment.
- Le pilote automatique perd souvent la mission 8 en Commandant et en Amiral, et la mission 1 en Amiral ; la mission 3 est serrée dès Officier. Les missions 6 et 7 restent parfois inachevées, faute de munitions.
- Rien ici ne mesure le plaisir, la lisibilité, ni ce qu'un humain apporte.
