# Maquette de feuille d'anesthésie A3

Page web qui transforme un export CSV ORBIS en feuille d'anesthésie au format A3 paysage, prête à imprimer ou à enregistrer en PDF.

HTML, CSS et JavaScript simples : aucune dépendance, aucune étape de compilation. Le CSV est lu dans le navigateur et n'est envoyé à aucun serveur.

> **Maquette de démonstration**, non destinée à un usage clinique. Les données d'exemple sont anonymisées ou fictives.

## Démarrage

```bash
git clone https://github.com/xOops4/maquette-fa.git
cd maquette-fa
python3 -m http.server
```

Ouvrir ensuite <http://localhost:8000> : l'exemple `data/data-fa-3h.csv` se charge automatiquement.

On peut aussi ouvrir `index.html` directement, sans serveur. Dans ce cas, l'exemple ne se charge pas : il faut choisir un fichier CSV.

## Charger un CSV

- Bouton **Charger un CSV**.
- Glisser-déposer du fichier dans la page.
- Paramètre d'URL, avec le serveur local : `http://localhost:8000/?csv=data/test/long-6h.csv`

## Barre d'outils

| Commande | Effet |
| --- | --- |
| Surligner les champs non renseignés | Met en évidence les informations absentes du CSV |
| Couverture des données | Liste chaque ligne du CSV et l'endroit où elle est affichée, ou « non affichée » |
| Zoom | Ajuste l'affichage à l'écran |
| Imprimer / PDF | Ouvre l'impression ; choisir A3 paysage |

## Format du CSV

Fichier UTF-8, séparateur `;`, première ligne d'en-têtes. Chaque ligne correspond à un paramètre :

- 4 colonnes fixes : `Rubrique`, `Ligne ORBIS`, `Type`, `Date` (JJ/MM/AAAA) ;
- puis des groupes de 4 colonnes répétés : `Heure` (HH:MM), `Valeur`, `Unite`, `Statut`.

```csv
Rubrique;Ligne ORBIS;Type;Date;Heure 1;Valeur 1;Unite 1;Statut 1;Heure 2;Valeur 2;Unite 2;Statut 2
Constantes;FC;Mesure;01/01/2025;09:30;72;Puls/min;;09:35;75;Puls/min;
```

## Adapter les libellés

Si une ligne apparaît « non affichée » dans la couverture des données, ajouter son libellé dans `js/config.js`. Ce fichier associe les libellés ORBIS aux zones de la feuille et contient aussi les seuils et la durée couverte par chaque feuille de surveillance (4 h).

## Fichiers

| Chemin | Rôle |
| --- | --- |
| `js/config.js` | Correspondance des libellés, seuils et réglages |
| `js/model.js` | Lecture du CSV et construction des données |
| `js/render.js` | Génération des pages |
| `js/app.js` | Chargement des fichiers et barre d'outils |
| `data/data-fa-3h.csv` | Exemple chargé par défaut |
| `data/test/` | Cas de test : intervention longue, nombreux médicaments, valeurs hors plage |

## Confidentialité

Ne jamais ajouter d'export réel à ce dépôt public. Pour consulter un export réel, le charger localement depuis un dossier extérieur au dépôt.
