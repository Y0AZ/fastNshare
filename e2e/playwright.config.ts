// Configuration Playwright : démarre toute la stack (Docker Compose, serveur, client) puis joue le parcours E2E.
import { defineConfig, devices } from "@playwright/test";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");

// Ports dédiés aux tests (et non 4000 / 5173) : la stack E2E peut tourner pendant que le développement local
// occupe les ports habituels, sans que les tests réutilisent par erreur un serveur de dev.
const SERVER_PORT = 4100;
const CLIENT_PORT = 5273;
const CLIENT_URL = `http://localhost:${CLIENT_PORT}`;

export default defineConfig({
  testDir: "./tests",
  // Les scénarios partagent une seule stack mais aucun état : ils peuvent tourner en parallèle.
  fullyParallel: true,
  // Un test.only oublié ne doit jamais passer en CI en sautant silencieusement les autres tests.
  forbidOnly: !!process.env.CI,
  // Une nouvelle tentative en CI seulement : en local, un test instable doit se voir tout de suite.
  retries: process.env.CI ? 1 : 0,
  // `list` pour le terminal, `html` pour le rapport consultable (npm run report) ; jamais ouvert automatiquement.
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: CLIENT_URL,
    // Trace (DOM, réseau, console à chaque étape) gardée seulement quand un test échoue puis est rejoué.
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  // Un seul navigateur : le MVP n'a pas de code spécifique à un navigateur, et un seul parcours suffit à
  // vérifier que les morceaux (client, API, Mongo, S3) fonctionnent ensemble.
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],

  // Playwright lance ces processus, attend que leur URL réponde, puis les arrête à la fin des tests.
  // Pas de réutilisation d'un serveur déjà lancé : chaque exécution repart d'un serveur neuf (compteur du
  // rate limit, en mémoire, remis à zéro).
  webServer: [
    {
      // Compose d'abord (`--wait` rend la main quand Mongo et S3 sont « healthy », sans rien faire s'ils
      // tournent déjà), puis le serveur, qui refuse de démarrer sans eux. Dans la même commande : Playwright
      // démarre les webServer en parallèle, rien ne garantirait sinon que Compose est prêt avant le serveur.
      command: "docker compose -f ../docker-compose.yml up -d --wait && npx tsx src/server.ts",
      cwd: path.join(root, "server"),
      url: `http://localhost:${SERVER_PORT}/health`,
      reuseExistingServer: false,
      // En CI, le premier lancement télécharge les images Docker.
      timeout: 180_000,
      // Variables complètes, sans dépendre de server/.env (absent en CI) : dotenv ne remplace jamais une
      // variable déjà définie, ces valeurs priment donc sur le .env local. Base et bucket propres aux tests
      // (fastshare-e2e) : les données de développement ne sont ni lues ni polluées. Identifiants = ceux, publics,
      // du docker-compose.yml.
      env: {
        PORT: String(SERVER_PORT),
        MONGODB_URI:
          "mongodb://fastshare:fastshare-dev-password@localhost:27018/fastshare-e2e?authSource=admin",
        S3_ENDPOINT: "http://localhost:8333",
        S3_REGION: "us-east-1",
        S3_BUCKET: "fastshare-e2e",
        S3_ACCESS_KEY_ID: "fastshare-dev-access-key",
        S3_SECRET_ACCESS_KEY: "fastshare-dev-secret-key",
        S3_FORCE_PATH_STYLE: "true",
        TRUST_PROXY: "0",
        CORS_ORIGIN: CLIENT_URL,
        // Vide = route de maintenance non montée : les tests n'en ont pas besoin.
        MAINTENANCE_TOKEN: "",
      },
    },
    {
      // Serveur de développement Vite : démarre en quelques secondes, sans build. --strictPort : échouer
      // plutôt que de prendre un autre port, que baseURL ne viserait pas.
      command: `npx vite --port ${CLIENT_PORT} --strictPort`,
      cwd: path.join(root, "client"),
      url: CLIENT_URL,
      reuseExistingServer: false,
      timeout: 60_000,
      // Une variable déjà présente dans l'environnement prime sur client/.env pour Vite.
      env: { VITE_API_URL: `http://localhost:${SERVER_PORT}` },
    },
  ],
});
