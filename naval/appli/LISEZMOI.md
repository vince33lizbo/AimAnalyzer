# Appli installable
Le jeu en vrai plein écran sur iPhone (icône sur l'écran d'accueil) et sur Windows, hors ligne, avec mises à jour automatiques.

- `npm run appli` : fabrique `dist-appli/` à partir de `dist/`. Le jeu et la page Claude ne changent pas : tout s'ajoute après coup (`tools/appli.mjs`).
- `tools/publier-appli.sh "message"` : fabrique puis envoie sur `gh-pages` du dépôt MerDeFer. À lancer après chaque mise à jour de la page Claude.
- `sw.js` : hors ligne. Une version n'est gardée que si chaque fichier a la bonne empreinte ; seuls les fichiers changés sont retéléchargés.
- `appli.js` : aide d'installation dans Safari, plein écran au premier clic sur ordinateur, mise à jour toute seule à l'ouverture, ou par un bouton au menu principal, jamais pendant une partie.
- Limites d'iOS : `display: fullscreen` y devient `standalone`, l'orientation du manifeste est ignorée (le jeu se tourne lui-même) et la barre d'accueil en bas de l'écran reste visible.
- Téléphone verrouillé en portrait : une appli web ne peut pas forcer le paysage sur iPhone. `appli.js` tente `screen.orientation.lock`, puis explique au menu comment couper le verrouillage. Une fois l'écran vraiment tourné, `view.ts` cesse de pivoter l'image.
- Les sauvegardes sont propres à chaque adresse : la progression faite sur la page Claude ne suit pas dans l'appli.
- Jamais vérifié : vrai iPhone, vraie fenêtre installée sous Windows (essais faits dans Chromium).
