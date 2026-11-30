# Mes pointages Kelio

PWA installable et utilisable hors ligne pour conserver les badgeages dans IndexedDB et calculer l'heure moyenne du premier badgeage sur une période.

## Fonctionnement

- Le bookmarklet lit la semaine Kelio actuellement affichée et transmet les journées avec badgeage à la PWA.
- La PWA conserve une ligne par date dans son IndexedDB et actualise une date déjà reçue.
- Le calcul utilise le premier badgeage des jours enregistrés dans la période choisie.
- Les samedis, dimanches et journées sans horaire sont ignorés.
- Les données ne quittent pas le navigateur. Une sauvegarde JSON peut être téléchargée puis restaurée.

## Publication GitHub Pages

Publier le contenu de ce dossier depuis la branche `main`, dossier `/ (root)`, dans les réglages Pages du dépôt. Le service worker et le manifeste utilisent des chemins relatifs pour fonctionner sous l'URL de projet GitHub Pages.

Après publication, remplacer `PWA_URL` dans `bookmarklet-source.js` par l'URL exacte du site, puis convertir ce script en URL de favori commençant par `javascript:`.

## Stockage et communication

IndexedDB est isolée par origine. Le bookmarklet s'exécute sur l'origine Kelio et ne peut pas écrire directement dans l'IndexedDB de GitHub Pages. Il ouvre la PWA et lui transmet la semaine via `window.postMessage`; la PWA vérifie l'origine Kelio avant d'enregistrer les lignes.
