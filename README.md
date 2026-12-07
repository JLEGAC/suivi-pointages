# Suivi des pointages

PWA installable et utilisable hors ligne. Les badgeages, leurs origines et les références de calcul Kelio restent dans le stockage local du navigateur. Les références Kelio servent uniquement aux journaux de comparaison : elles ne remplacent jamais les calculs PWA et ne sont pas affichées dans le tableau.

## Import Kelio

Utilise un seul favori : le bookmarklet `bookmarklet-url.txt`.

- Depuis une page autre que Kelio, il ouvre l’accueil Kelio dans un nouvel onglet et laisse la page actuelle intacte. Dans ce nouvel onglet, ouvre la vue **Présence**, choisis la semaine puis clique à nouveau sur le même favori.
- Depuis Kelio sans la grille de présence affichée, il indique qu’il faut ouvrir cette vue puis relancer le favori.
- Depuis la grille de présence, il importe les badgeages et les références Kelio disponibles. Le résultat apparaît dans la bannière de statut de la PWA, sans boîte de dialogue à valider :

- les badgeages et leur pictogramme d’origine (terminal, intranet, déclaration, modification manuelle, etc.) ;
- lorsqu’ils sont présents dans la vue, les cumuls Théorique, Effectif, Total et Crédit/Débit journalier et total.

Le bookmarklet conserve une référence vers la fenêtre PWA qu’il ouvre. Kelio et GitHub Pages ont des stockages séparés ; le transfert entre les deux se fait par `window.postMessage`, limité à l’origine Kelio autorisée dans `app.js`. Aucun serveur ne reçoit les données. `bookmarklet-source.js` est la version lisible du favori.

Pour l’installer, crée un favori et colle le contenu complet de `bookmarklet-url.txt` dans son champ **URL** (pas dans la barre d’adresse). Vérifie que le champ enregistré commence bien par `javascript:`. Chrome peut retirer ce préfixe lorsqu’on colle le code dans la barre d’adresse ; crée ou modifie donc le favori dans le gestionnaire de favoris et retape `javascript:` au début si nécessaire. La PWA enregistre les badgeages pour ses propres calculs et les données Kelio dans un magasin IndexedDB séparé. Les journées Kelio sans badgeage peuvent conserver une référence de comparaison, mais elles ne deviennent pas des journées pointées dans le calcul PWA.

## Calcul PWA

- Une pause courte de 6 min 30 s est déduite par demi-journée terminée, avec arrondi à la minute pour chaque demi-journée.
- La pause déjeuner minimale est de 30 minutes. Si le retour est plus tôt, le calcul prend comme retour la sortie déjeuner + 30 minutes. La même règle s’applique à toutes les journées.
- Le Total PWA applique la règle de flexibilité retenue : effectif + retard éventuel après 9 h. Cette règle est appliquée uniformément.
- Un intervalle en cours est compté jusqu’à l’heure actuelle, sans déduire la pause courte ; l’affichage se met à jour chaque minute.
- Pour une semaine avec pointage, les jours ouvrés manquants suivent le planning standard : 7 h 48 du lundi au jeudi et 6 h 48 le vendredi. Les semaines sans pointage ne sont pas inventées.
- Les samedis et dimanches sont ignorés.

Le calendrier Kelio est à droite du tableau sur grand écran et passe sous celui-ci sur petit écran. Le thème clair/sombre est mémorisé localement.

## Comparaisons et sauvegarde

Le bouton **Exporter le journal de comparaison** télécharge un JSON local avec les badgeages, les origines, les calculs PWA, les références Kelio correspondantes et leurs écarts, ainsi que les événements techniques récents. Les colonnes de comparaison restent absentes de l’écran principal. Le cumul PWA suit la période sélectionnée ; le cumul total Kelio est conservé tel qu’affiché et peut avoir une période de départ différente. Le journal contient des dates et des heures de présence : vérifie son contenu avant de le partager.

**Sauvegarder les données** exporte les pointages et les références Kelio. La restauration accepte aussi les anciennes sauvegardes qui ne contiennent que les pointages. Les données restent dans IndexedDB du navigateur ; pense à télécharger une sauvegarde périodiquement.

## Mises à jour

La PWA vérifie les mises à jour au démarrage et lorsqu’elle revient au premier plan. Le bouton **Vérifier les mises à jour** lance un contrôle manuel. Il n’y a pas de vérification périodique horaire. Lorsqu’une version est prête, la bannière permet de l’appliquer ou de la reporter.

## Publication GitHub Pages

Publier le contenu de ce dossier depuis la branche `main`, dossier `/ (root)`, dans les réglages Pages du dépôt. Le service worker et le manifeste utilisent des chemins relatifs pour fonctionner sous l’URL de projet GitHub Pages.
