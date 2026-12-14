# Aim Analyzer

Analyse ta visée dans Aim Lab : flicks, tracking, tremblements, micro-corrections, fatigue.
Tout reste sur ton PC.

## Installer

1. Va dans **Releases** (colonne de droite de cette page GitHub).
2. Télécharge **AimAnalyzer.exe**.
3. Double-clique dessus. Si Windows affiche « Windows a protégé votre ordinateur » :
   **Informations complémentaires** → **Exécuter quand même** (l'appli n'est pas signée, c'est normal).

## Réglages Aim Lab (une seule fois)

- Couleur des cibles : **rouge**, sans jamais la changer.
- Viseur : une autre couleur que le rouge.
- Affichage : **fenêtré sans bordure**, 1920×1080, 240 images/s ou plus.
- Sensibilité 1.4, FOV 70 (ne plus y toucher).

## Utilisation

1. Lance Aim Analyzer, puis Aim Lab : l'enregistrement démarre tout seul.
2. **J** au début d'un scénario, **J** à la fin (l'ancien raccourci **F9** marche aussi ; seulement quand Aim Lab est au premier plan). Un son confirme chaque appui, et un indicateur en haut à gauche d'Aim Lab passe du bleu (prêt) à l'orange (attente du début) puis au vert (enregistrement réel, dès ton premier tir).
3. Une petite fenêtre s'ouvre : choisis le scénario et recopie score / précision / temps de réaction.
4. Ferme Aim Lab : le rapport s'ouvre dans ton navigateur.
5. **Ma progression** : ton évolution semaine par semaine et ce qui fait monter ton score.

Le premier Gridshot sert aussi à mesurer automatiquement l'échelle, le retard d'affichage et ton vrai FOV.

## Ce qui est enregistré

- Les mouvements et clics de la souris (unités brutes du capteur, 1000 Hz).
- Les 4 touches de déplacement (position ZQSD/WASD) et le raccourci (J ou F9). Aucune autre touche.
- La position des cibles rouges à l'écran (pas d'images enregistrées, seulement des coordonnées).
- Seulement quand Aim Lab est au premier plan.

Données : `%LOCALAPPDATA%\AimAnalyzer`.
