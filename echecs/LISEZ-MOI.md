# Échiquier — échecs en ligne

Site d'échecs inspiré de lichess, hébergé sur GitHub Pages, avec une base Supabase pour les comptes.

## Fonctionnalités

- **Partie rapide** : 9 cadences (bullet, blitz, rapide) avec appariement automatique.
- **Créer une partie** ou **défier un ami** : cadence, couleur, partie classée ou amicale, lien et code d'invitation.
- **Parties ouvertes** : liste en direct des offres en attente.
- **Contre l'ordinateur** : 4 niveaux. Le moteur tourne dans le navigateur, sans connexion.
- **Sur le même écran** : deux joueurs sur un seul appareil.
- **Pendules** avec incrément. Le temps est calculé par le serveur, donc identique chez les deux joueurs. La partie est annulée si le premier coup n'est pas joué dans les 30 secondes.
- **Avantage matériel** : pièces prises et score (+3, etc.).
- **Revoir les coups** : liste cliquable, boutons ⏮ ◀ ▶ ⏭, flèches du clavier, retournement du plateau.
- Pré-coups, flèches de couleur (clic droit), sons, proposition de nulle, abandon, revanche, export PGN.
- **Comptes** : pseudo, e-mail et mot de passe, photo de profil, bio, mot de passe oublié.
- **Classement Elo** : départ à 1500, facteur K 40 pendant les 30 premières parties puis 20.
- **Profil** : statistiques, courbe Elo, historique des parties (y compris contre l'ordinateur).
- **Préférences** : 4 styles de pièces (Classique, Minimal, Pixel, Lettres), 5 palettes de pièces plus des couleurs libres, 11 plateaux plus des couleurs libres et des cases hachurées, couleur d'accent, options de jeu. Elles sont enregistrées sur l'appareil et synchronisées avec le compte.
- **Application installable (PWA)** : icône sur l'écran d'accueil, lancement en plein écran sans barre du navigateur, fonctionnement hors connexion pour les parties contre l'ordinateur et sur le même écran. Un bouton plein écran est aussi disponible dans la barre du haut.
- Taille des cases fixe : 64 px sur ordinateur, 46 px sur mobile.

Sans configuration Supabase, le site fonctionne déjà pour les parties contre l'ordinateur et sur le même écran.

## Mise en route de Supabase (environ 10 minutes)

1. Créez un compte gratuit sur <https://supabase.com>, puis **New project** (région : Europe, par exemple Paris ou Francfort).
2. **SQL Editor** → **New query**. Collez tout le contenu de `supabase/schema.sql`, puis cliquez sur **Run**. Le message « Success » doit s'afficher.
3. **Project Settings** → **API** : copiez **Project URL** et la clé **anon public**. Collez-les dans `js/config.js` :
   ```js
   export const SUPABASE_URL = "https://xxxxxxxx.supabase.co";
   export const SUPABASE_ANON_KEY = "eyJhbGciOi...";
   ```
   Ces deux valeurs sont publiques par conception. La sécurité repose sur les règles du fichier SQL. Ne mettez jamais la clé `service_role` dans le site.
4. **Authentication** → **URL Configuration** :
   - *Site URL* : `https://queauem-eqeq.github.io/portfolio/echecs/`
   - *Redirect URLs* : ajoutez la même adresse.
5. Facultatif, **Authentication** → **Sign In / Providers** → **Email** : désactivez *Confirm email* pour que l'inscription soit immédiate, sans e-mail de confirmation. Le service d'e-mail gratuit de Supabase est limité à quelques envois par heure.
6. Publiez `js/config.js` sur GitHub. Le mode en ligne est alors actif.

## Fichiers

| Fichier | Rôle |
|---|---|
| `index.html` | Page unique, dépendances chargées depuis jsDelivr |
| `css/app.css` | Design (noir et crème, titres Anton, étiquettes JetBrains Mono) |
| `js/app.js` | Routeur des pages |
| `js/game-ui.js` | Plateau, pendules, matériel, liste et navigation des coups |
| `js/views/*.js` | Pages : accueil, partie en ligne, ordinateur, profil, classement, réglages, connexion |
| `js/engine-worker.js` | Moteur de l'ordinateur (alpha-bêta et recherche de calme) |
| `js/pieces.js`, `js/pieces-cburnett.js` | Jeux de pièces recolorables |
| `js/prefs.js` | Préférences, plateaux et palettes |
| `js/supa.js` | Connexion Supabase, comptes, photos |
| `supabase/schema.sql` | Tables, sécurité, fonctions de jeu, calcul Elo |

## Sécurité

- Les tables sont en lecture publique, comme sur lichess : les parties et les profils sont visibles par tous.
- Toute écriture passe par des fonctions SQL qui vérifient que c'est bien votre tour, votre partie et le bon numéro de coup. Elles calculent aussi le temps et l'Elo côté serveur.
- Un joueur ne peut modifier que son pseudo, sa photo, sa bio et ses préférences. Il ne peut pas toucher à son classement.
- Limite connue : la légalité des coups est vérifiée par le navigateur, pas par le serveur. C'est suffisant entre joueurs de bonne foi.

## Licences

Le plateau vient de [chessground](https://github.com/lichess-org/chessground) (GPL-3.0) et les pièces « Classique » de cburnett (GPLv2+). Les règles sont gérées par [chess.js](https://github.com/jhlywa/chess.js) (BSD-2). Les jeux Minimal, Pixel et Lettres ont été dessinés pour ce projet.
