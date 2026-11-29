// Parcours E2E dans un vrai navigateur, contre le vrai serveur, MongoDB et S3 : envoi, code, réception du ZIP.
import { expect, test } from "@playwright/test";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { readZip } from "../helpers/zip.js";

// Alphabet des codes (section 5.4 du plan) : 8 caractères, sans 0, O, 1, I ni L.
const CODE_PATTERN = /^[2-9A-HJKMNP-Z]{8}$/;

test("envoyer 3 fichiers puis les recevoir avec le code", async ({ page, context }) => {
  // Lire le presse-papiers depuis le test exige ces permissions (l'écriture par l'app aussi, en headless).
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);

  // Fichiers générés à chaque exécution : rien à maintenir dans le dépôt, et un contenu aléatoire garantit
  // que le ZIP reçu vient bien de CET envoi. Un binaire vérifie que rien n'est altéré (encodage, compression),
  // un nom accentué que les noms UTF-8 survivent à tout le trajet.
  const files = [
    {
      name: "notes.txt",
      mimeType: "text/plain",
      buffer: Buffer.from(`Bonjour ${randomBytes(8).toString("hex")}\n`),
    },
    { name: "données.csv", mimeType: "text/csv", buffer: Buffer.from("id;valeur\n1;é\n2;ü\n") },
    { name: "image.bin", mimeType: "application/octet-stream", buffer: randomBytes(256 * 1024) },
  ];

  await page.goto("/");

  // --- Envoi : par le vrai sélecteur de fichiers, comme un utilisateur (et non en remplissant le champ caché).
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choisir des fichiers" }).click();
  await (await chooser).setFiles(files);

  await expect(page.getByRole("list", { name: "Fichiers sélectionnés" }).getByRole("listitem")).toHaveCount(
    3,
  );
  // exact : l'onglet s'appelle aussi « Envoyer », mais c'est un rôle « tab », pas « button ».
  await page.getByRole("button", { name: "Envoyer", exact: true }).click();

  // Auto-attente : l'assertion réessaie jusqu'à ce que le code apparaisse (fin de l'envoi), sans pause fixe.
  const codeElement = page.getByLabel("Code du transfert");
  await expect(codeElement).toHaveText(CODE_PATTERN);
  const code = (await codeElement.textContent())!.trim();

  // Le bouton « Copier » doit mettre exactement le code dans le presse-papiers.
  await page.getByRole("button", { name: "Copier le code" }).click();
  await expect(page.getByRole("button", { name: "Copié" })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);

  // --- Réception : on colle le code dans l'autre onglet, comme le destinataire.
  await page.getByRole("tab", { name: "Recevoir" }).click();
  await page.getByLabel(/Saisissez le code/).fill(code);

  // L'événement « download » est attendu AVANT le clic, sinon il pourrait survenir avant qu'on l'écoute.
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Télécharger" }).click();
  const download = await downloadEvent;

  expect(download.suggestedFilename()).toBe(`fastshare-${code}.zip`);
  await expect(page.getByText("Téléchargement terminé")).toBeVisible();

  // Contenu identique, octet pour octet, et ni plus ni moins de fichiers.
  const entries = readZip(await readFile(await download.path()));
  expect([...entries.keys()].sort()).toEqual(files.map((file) => file.name).sort());
  for (const file of files) {
    expect(entries.get(file.name)?.equals(file.buffer), `contenu de ${file.name}`).toBe(true);
  }
});

test("un code inconnu affiche un message d'erreur", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Recevoir" }).click();

  // Code au bon format mais jamais attribué : c'est le serveur (404), et non la validation du champ, qui le refuse.
  // Une chance sur 31^8 (~10^12) qu'il existe réellement dans la base dédiée aux tests.
  await page.getByLabel(/Saisissez le code/).fill("ZZZZZZZZ");
  await page.getByRole("button", { name: "Télécharger" }).click();

  await expect(page.getByRole("alert")).toHaveText("Code inconnu : vérifiez le code saisi.");
  // Le formulaire reste utilisable pour corriger le code.
  await expect(page.getByRole("button", { name: "Télécharger" })).toBeEnabled();
});
