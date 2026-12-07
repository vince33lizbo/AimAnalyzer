# Entretien quotidien d'Aim Analyzer

Guide pour la tâche planifiée qui améliore le logiciel chaque jour.

## Contexte
- Utilisateur : Vincent, francophone, n'a jamais codé : il veut seulement utiliser l'appli.
- PC : Windows 11, souris Logitech G Pro X Superlight (800 DPI, 1000 Hz), écran 240 Hz en 1920×1080,
  Aim Lab (sensibilité 1.4, FOV 70), cibles rouges, fenêtré sans bordure. Raccourci de scénario : J.
- L'appli se met à jour seule : tout push sur `main` fabrique une release `v1.0.<n>` (GitHub Actions),
  installée automatiquement chez Vincent à la fin de sa session suivante.
- Données de Vincent (sur son PC) : `%LOCALAPPDATA%\AimAnalyzer` → `journal.txt`, `settings.json`,
  `sessions/<date>/` (mouse.bin, frames.bin, keys.bin, runs.json, meta.json, summary.json, live/).

## Chaque jour
1. Lire `journal.txt` et les sessions récentes (summary.json, capture_status.json, runs.json, et au besoin
   les .bin avec `aim_analyzer.storage.load_session`). Chercher : erreurs, fréquence souris mesurée
   (doit être ≈1000 Hz), images/s de capture, échelle non mesurée, scénarios sans raccourci, cibles mal
   détectées (éléments rouges fixes, trop de cibles), diagnostics incohérents.
2. Ne changer le code que si c'est utile (bug, mesure fausse, amélioration nette de précision ou de
   confort). Pas de changement « pour changer ». Pas de mise à jour si rien n'est nécessaire.
3. Avant tout push : `python tests/test_detection.py` et `python tests/test_analysis.py` doivent passer.
   Ajouter un test quand un bug est corrigé.
4. Écrire `NOTES_VERSION.md` en français simple (ce que Vincent remarquera, pas de jargon), et ajouter
   la section en haut de `NOUVEAUTES.md`.
5. Commit + push sur `main`, puis vérifier que le workflow « Fabriquer AimAnalyzer.exe » réussit
   (auto-test du .exe compris). S'il échoue : corriger tout de suite, ne jamais laisser une release cassée.

## Règles
- ANTI-BAN (prioritaire) : quand un jeu protégé par un anti-triche tourne (liste `PROTECTED_GAMES` dans
  config.py), l'appli doit rester en pause complète : aucune lecture Raw Input, aucune capture d'écran,
  aucune fenêtre par-dessus le jeu, aucune mise à jour/relance. Ne jamais affaiblir cette protection ;
  on peut seulement ajouter des jeux à la liste.
- La tâche planifiée ne fait que LIRE des fichiers sur le PC de Vincent : jamais de contrôle de l'ordinateur,
  jamais lancer/fermer/installer un programme.
- Ne jamais enregistrer d'autres touches que les 4 touches de déplacement et le raccourci.
- Ne jamais rien envoyer sur internet depuis l'appli (seule exception : vérifier les mises à jour sur GitHub).
- Ne pas modifier les réglages Windows ou G HUB de Vincent sans lui demander.
- Rester compatible avec les données et réglages existants.
