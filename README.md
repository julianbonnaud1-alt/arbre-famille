# Arbre de famille

Le code d'un site d'arbre généalogique familial, ouvert avec un code.

Ce dépôt ne contient **aucune donnée de la famille** : les noms, les dates, les actes et les photos sont dans Firebase et ne se lisent qu'avec le code.

- `index.html`, `arbre.js` : la page de l'arbre
- `gestion.html`, `gestion.js` : envoyer l'arbre, voir et annuler les modifications
- `regles.txt` : les règles de sécurité, à coller dans Firebase (Firestore, onglet Règles)
- `config.js` : l'adresse du projet Firebase (pas un secret)
- `lib/` : Firebase, version 13, copie du paquet npm officiel
