# Échecs en ligne – 1 contre 1

Jeu d'échecs à deux joueurs, à distance, sans serveur à gérer.
Un seul fichier (`index.html`), hébergeable gratuitement sur GitHub Pages.

## Fonctionnement

- Un joueur clique sur « Créer une partie » et envoie le lien (ou le code) à l'autre.
- Les deux navigateurs se connectent directement (WebRTC via PeerJS).
- Règles complètes grâce à chess.js : roque, prise en passant, promotion, échec et mat, pat, nulle.
- Mode « contre l'ordinateur » (3 niveaux, moteur intégré, sans connexion) ; la couleur se choisit ou se tire au hasard.
- Couleurs tirées au hasard, plateau retourné pour les Noirs, abandon, proposition de nulle, revanche.

## Publier sur GitHub Pages

1. Créer un dépôt GitHub (par ex. `echecs`).
2. Y déposer `index.html` (et ce README).
3. Dépôt → **Settings** → **Pages** → Source : *Deploy from a branch* → branche `main`, dossier `/ (root)` → **Save**.
4. Après une minute, le jeu est disponible sur `https://<compte>.github.io/echecs/`.

## Limites

- Si l'un des joueurs ferme ou recharge la page, la partie est perdue (pas de sauvegarde).
- Pas de pendule ni de chat dans cette version.
- Dans de rares cas (certains réseaux d'entreprise ou 4G stricts), la connexion directe peut échouer :
  il faudrait alors ajouter un serveur TURN.
- Dépendances chargées depuis des CDN : PeerJS (unpkg) et chess.js (jsDelivr).
