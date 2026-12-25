# Équilibrage : règles et mesures

Banc d'essai : `node tools/bilan.mjs guerre|campagne …` (options en tête du fichier). Il joue des parties entières sans écran, avec tous les navires menés par l'ordinateur.

## Guerre totale
- **Fin** (`war.ts`, `verdict`) : une flotte sans réserve rompt quand sa valeur tombe trop bas face à l'autre. Le seuil monte avec la durée (à partir de 20 min pour l'ennemi, 25 min pour le joueur). Un navire sans munitions compte pour moitié.
- **Ravitaillement** (`ai.ts`, `refit`) : dans les deux camps, un navire à sec va se réarmer près du ravitailleur et revient. Si le ravitailleur est coulé, il se retire.
- **Côtes** (`route.ts`) : les navires de surface contournent les îles. Les sous-marins gardent leur évitement simple.
- **Difficulté** (`war.ts`, `EVEN`) : écarts resserrés, car ceux du duel, multipliés par vingt navires, décidaient seuls.

Mesures en flottes entières, haute mer, tirages 1 à 8 : un même tirage rejoue la même partie.

| Difficulté | Victoires | Durée |
|---|---|---|
| Matelot | 8 sur 8 | 14 à 23 min |
| Officier | 6 sur 8 | 21 à 32 min |
| Commandant | 3 sur 8 | 23 à 36 min |
| Amiral | 3 sur 8 | 25 à 36 min |

Huit parties par ligne ne séparent pas Commandant d'Amiral. Cinq cartes côtières en Officier : 12 victoires sur 15.
Aucune de ces batailles n'est restée inachevée ; avant, 4 sur 24 l'étaient après 50 min.

## Campagne
- m2 : batterie et patrouilleurs moins armés selon la difficulté ; corvette alliée à partir de Commandant.
- m5 : relève alliée 6 min après la seconde attaque ; la mission s'achève quand les assaillants sont coulés ou à sec.
- m6, m7 : un allié plus fort à partir de Commandant.
- m7 : un porte-avions dont les avions sont en vol n'est plus compté comme désarmé ; il faut le couler.
- m8 : les alliés rompent la ligne au contact ; l'Admiral Rehn part un peu abîmé ; une escorte de moins en Commandant.

## Limites connues
- En Commandant, le pilote automatique gagne rarement m2, m6 (croiseur) et m7, et m6 et m7 restent parfois inachevées, faute de munitions.
- En Officier, la guerre totale se gagne même si le navire du joueur ne fait rien (7 essais sur 8).
- Rien ici ne mesure le plaisir, la lisibilité, ni ce qu'un humain apporte.
