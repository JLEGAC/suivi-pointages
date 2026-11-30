# Suivi des pointages

PWA installable et utilisable hors ligne pour conserver des pointages dans IndexedDB et analyser les horaires sur une période. Le dépôt est prévu pour accueillir plusieurs outils autour du suivi des horaires.

## Fonctionnement

- Un favori d'importation lit la semaine affichée dans le portail de pointage et transmet les journées à la PWA.
- La PWA conserve une ligne par date dans son IndexedDB et actualise une date déjà reçue.
- Le calcul utilise le premier badgeage des jours enregistrés dans la période choisie.
- Les samedis, dimanches et journées sans horaire sont ignorés.
- Les données ne quittent pas le navigateur. Une sauvegarde JSON peut être téléchargée puis restaurée.
- Lorsqu'une nouvelle version est disponible, un bandeau propose de l'installer sans effacer les données.

## Publication GitHub Pages

Publier le contenu de ce dossier depuis la branche `main`, dossier `/ (root)`, dans les réglages Pages du dépôt. Le service worker et le manifeste utilisent des chemins relatifs pour fonctionner sous l'URL de projet GitHub Pages.

Le favori prêt à copier se trouve dans `bookmarklet-url.txt`. Dans Chrome, crée un favori, saisis `javascript:` au début de son champ URL si Chrome l'a supprimé, puis colle le reste du contenu du fichier. `bookmarklet-source.js` contient la version lisible du code. Le service worker vérifie les mises à jour au démarrage, au retour sur l'application et une fois par heure ; le bandeau permet de les appliquer ou de les reporter.

## Stockage et communication

IndexedDB est isolée par origine. Le favori transmet les pointages à la PWA via `window.postMessage`; la PWA n'accepte que les messages provenant de l'origine autorisée dans `app.js`.
