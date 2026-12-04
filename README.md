# Suivi des pointages

PWA installable et utilisable hors ligne pour conserver des pointages dans IndexedDB et analyser les horaires sur une période. Le dépôt est prévu pour accueillir plusieurs outils autour du suivi des horaires.

## Fonctionnement

- Un favori d'importation lit la semaine affichée dans le portail de pointage et transmet les journées à la PWA.
- La PWA conserve une ligne par date dans son IndexedDB et actualise une date déjà reçue.
- Les moyennes d'arrivée et de départ et la pause déjeuner moyenne sont calculées à partir des badgeages réels ; le départ utilise les journées avec au moins quatre badgeages.
- Le temps travaillé additionne les intervalles entrée/sortie et déduit 6 min 30 s par demi-journée terminée, avec arrondi à la minute de chaque intervalle. Un intervalle en cours est compté sans déduction. Si la pause déjeuner est inférieure à 30 min, le temps de l’après-midi est calculé à partir de la sortie du matin + 30 min.
- Pour la journée en cours, un badgeage sans sortie est compté jusqu’à l’heure actuelle ; l’affichage se met à jour chaque minute.
- Le tableau détaillé reprend les badgeages, le théorique et l’effectif par jour, le total journalier et le crédit/débit du jour et de la période. Le bouton « Calcul » affiche le détail des intervalles, de la pause déjeuner et des déductions. Le calendrier Kelio est placé à droite du tableau sur grand écran ; les champs de dates restent disponibles pour une période personnalisée.
- Le Total applique la même formule à chaque journée avec une arrivée connue : `Effectif + max(0, arrivée - 09:00)`. Cette hypothèse reproduit notamment les écarts observés les 12/10 (27 min) et 05/02 (3 min). Elle ne reproduit pas toutes les valeurs Kelio ; aucune exception par date n'est ajoutée.
- Le thème clair/sombre est sélectionnable dans l’en-tête et le choix est conservé dans le navigateur.
- Les mises à jour sont vérifiées au lancement, au retour dans l’application ou via le bouton « MAJ » ; aucune vérification horaire n'est lancée. Lorsqu'une nouvelle version est prête, un bandeau propose de l'installer sans effacer les données.
- Le bouton « Exporter le journal » télécharge les diagnostics du navigateur, du service worker, du cache et les erreurs récentes. Le journal reste local et n'inclut pas les heures pointées.
- Dans une semaine comportant au moins un pointage, les jours ouvrés sans badgeage gardent un effectif de 0:00, mais leur total est estimé au standard : 7 h 48 du lundi au jeudi et 6 h 48 le vendredi. Les semaines sans aucun pointage ne sont pas inventées.
- Les samedis, dimanches et journées sans horaire sont ignorés.
- Les données ne quittent pas le navigateur. Une sauvegarde JSON peut être téléchargée puis restaurée.

## Publication GitHub Pages

Publier le contenu de ce dossier depuis la branche `main`, dossier `/ (root)`, dans les réglages Pages du dépôt. Le service worker et le manifeste utilisent des chemins relatifs pour fonctionner sous l'URL de projet GitHub Pages.

Si le tableau n’est pas présent, le favori ouvre l’écran Résultats de Kelio dans un nouvel onglet. Le favori prêt à copier se trouve dans `bookmarklet-url.txt`. Dans Chrome, crée un favori, saisis `javascript:` au début de son champ URL si Chrome l'a supprimé, puis colle le reste du contenu du fichier. `bookmarklet-source.js` contient la version lisible du code. Après l’import, le favori affiche sous le calendrier le nombre de journées ajoutées, mises à jour et déjà à jour. Il conserve la référence vers la fenêtre PWA qu’il a ouverte tant que l’onglet Kelio reste ouvert ; il ne peut pas retrouver une fenêtre PWA ouverte séparément. Les mises à jour sont vérifiées au démarrage, au retour dans l’application et avec le bouton « MAJ » ; aucune vérification horaire n’est lancée. Le bandeau permet d’appliquer ou de reporter une mise à jour prête.

## Stockage et communication

IndexedDB est isolée par origine. Le favori transmet les pointages à la PWA via `window.postMessage`; la PWA n'accepte que les messages provenant de l'origine autorisée dans `app.js`. Les diagnostics exportés ne sont transmis à aucun serveur.
