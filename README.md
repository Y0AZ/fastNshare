# Fast&Share

[![CI](https://github.com/Y0AZ/fastNshare/actions/workflows/ci.yml/badge.svg)](https://github.com/Y0AZ/fastNshare/actions/workflows/ci.yml)

**Transfert de fichiers par code, sans compte.** Déposez vos fichiers, transmettez le code de 8 caractères obtenu : le destinataire récupère un ZIP. Chaque transfert expire après 7 jours et ne se télécharge qu'une fois.

**Démo : [fastshare-one.vercel.app](https://fastshare-one.vercel.app)**. Le serveur est hébergé gratuitement : après une période d'inactivité, son réveil prend jusqu'à une minute.

| Envoi | Envoi en cours |
| --- | --- |
| ![Onglet Envoyer : fichiers sélectionnés](docs/screenshots/envoi.png) | ![Bulle de progression pendant l'envoi](docs/screenshots/envoi-en-cours.png) |
| **Code à transmettre** | **Réception** |
| ![Code du transfert et bouton Copier](docs/screenshots/code.png) | ![Onglet Recevoir : saisie du code](docs/screenshots/reception.png) |

## Fonctionnalités

- Envoi par bouton ou glisser-déposer : jusqu'à 20 fichiers, 200 Mo par fichier, 500 Mo au total.
- Progression en direct dans une bulle de particules WebGL.
- Code sans caractères ambigus (ni 0, O, 1, I, L), copiable d'un clic.
- Réception en ZIP, avec des messages clairs : code inconnu, transfert expiré ou déjà téléchargé, trop de tentatives.
- Expiration réelle : les fichiers expirés sont supprimés du stockage toutes les heures.
- Interface accessible au clavier et aux lecteurs d'écran, adaptée au mobile.

## Architecture

![Architecture : le navigateur charge le client depuis Vercel et échange les fichiers avec l'API Express sur Render, qui stocke les métadonnées dans MongoDB Atlas et les fichiers dans Cloudflare R2 ; GitHub Actions lance la CI et le nettoyage horaire](docs/architecture.drawio.svg)

<sub>Schéma modifiable : ouvrir `docs/architecture.drawio.svg` dans draw.io.</sub>

- **Envoi en flux vers S3**, sans disque ni mémoire tampon : un serveur modeste accepte 500 Mo par envoi. Un envoi interrompu ne laisse aucun fichier orphelin.
- **Un seul téléchargement, même en simultané** : il est réservé par une opération atomique MongoDB avant l'envoi du ZIP, et rendu si l'envoi échoue.
- **ZIP généré à la volée**, de taille connue d'avance : le navigateur affiche un vrai pourcentage.
- **API S3 standard uniquement** : SeaweedFS en local, Cloudflare R2 en production. Changer de fournisseur ne demande que de changer des variables d'environnement.
- **Nettoyage déclenché de l'extérieur** par GitHub Actions : un cron interne s'endormirait avec le serveur gratuit.
- **Protections :**
  - code tiré par `crypto.randomInt` parmi 852 milliards de combinaisons ;
  - 20 tentatives de téléchargement par 15 minutes et par IP ;
  - CORS limité à l'origine du client ;
  - nettoyage protégé par un jeton comparé en temps constant.

**Stack :** React 19, Vite, TypeScript, Tailwind CSS, shadcn/ui · Node.js 24, Express 5, Mongoose, AWS SDK v3 · Jest, Testcontainers, Vitest, Testing Library, Playwright, GitHub Actions.

**Hébergement :** Vercel (client) · Render, Frankfurt (API) · MongoDB Atlas, Paris · Cloudflare R2, Europe de l'Ouest.

## Lancer en local

Prérequis : Node.js 24 (`nvm use`) et Docker.

```bash
git clone https://github.com/Y0AZ/fastNshare.git && cd fastNshare
docker compose up -d

cd server && cp .env.example .env && npm ci && npm run dev
```

Dans un second terminal, depuis la racine du dépôt :

```bash
cd client && cp .env.example .env && npm ci && npm run dev
```

Ouvrir http://localhost:5173. Les valeurs de `.env.example`, commentées, correspondent aux conteneurs de `docker-compose.yml`.

## Tests

`npm run check` vérifie les types, le lint et le format, puis lance les tests unitaires. `test:integration` teste l'API contre un vrai MongoDB et un vrai S3 (Docker requis). Le test E2E joue le parcours complet dans Chromium : il démarre lui-même Docker Compose, le serveur et le client, sur des ports et une base dédiés.

```bash
cd server && npm run check && npm run test:integration
cd ../client && npm run check
cd ../e2e && npm ci && npx playwright install chromium && npm run typecheck && npx playwright test
```

L'E2E suppose les dépendances de `server/` et `client/` déjà installées (`npm ci`). La CI exécute tout cela à chaque PR, et l'E2E sur `main` et sur les PR qui la visent.

## Limites connues et suite

- **Mémoire du navigateur :** le ZIP est chargé entièrement en mémoire avant d'être enregistré, jusqu'à 500 Mo. Un mobile peut ne pas suivre.
- **Rate limit en mémoire :** il ne vaut que pour une seule instance du serveur.
- **Envois non limités par IP :** une application publique, sans compte, peut être détournée pour stocker des fichiers. C'est à ajouter avant une ouverture plus large.
- **Hébergement gratuit :**
  - le serveur s'endort après 15 minutes sans trafic, et un bandeau prévient l'utilisateur pendant son réveil ;
  - MongoDB Atlas gratuit n'a pas de sauvegarde ;
  - GitHub désactive le nettoyage planifié après 60 jours sans activité sur le dépôt.
- **Pistes :** téléchargement direct par le navigateur, sans passer par la mémoire, avec pré-validation du code ; purge immédiate des transferts déjà téléchargés.

## Crédits

Bulle de particules et indicateur de chargement : [React Bits](https://reactbits.dev) (© David Haz, licence MIT + Commons Clause, voir `client/src/components/react-bits/LICENSE.md`). Composants [shadcn/ui](https://ui.shadcn.com), icônes [Lucide](https://lucide.dev).
