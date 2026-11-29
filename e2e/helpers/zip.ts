// Lecture minimale d'un ZIP pour vérifier le contenu téléchargé, sans ajouter de dépendance (zlib suffit).
import { inflateRawSync } from "node:zlib";

// Signatures fixées par la spécification ZIP (APPNOTE.TXT de PKWARE).
const END_OF_CENTRAL_DIRECTORY = 0x06054b50;
const CENTRAL_DIRECTORY_ENTRY = 0x02014b50;
const LOCAL_FILE_HEADER = 0x04034b50;

// Renvoie chaque entrée de l'archive (nom → contenu décompressé). On lit le RÉPERTOIRE CENTRAL, à la fin du
// fichier, et non les en-têtes locaux : un ZIP produit en flux (archiver) n'y connaît pas encore les tailles,
// qu'il écrit après les données ; seul le répertoire central les contient de façon fiable.
// Suffisant pour de petits fichiers de test : pas de ZIP64 (> 4 Go), ni de chiffrement, ni d'archive multi-volume.
export function readZip(zip: Buffer): Map<string, Buffer> {
  // L'enregistrement de fin fait 22 octets, suivis d'un commentaire facultatif : on le cherche depuis la fin.
  let end = zip.length - 22;
  while (end >= 0 && zip.readUInt32LE(end) !== END_OF_CENTRAL_DIRECTORY) end--;
  if (end < 0) throw new Error("ZIP invalide : enregistrement de fin introuvable");

  const entryCount = zip.readUInt16LE(end + 10);
  let offset = zip.readUInt32LE(end + 16);
  const entries = new Map<string, Buffer>();

  for (let i = 0; i < entryCount; i++) {
    if (zip.readUInt32LE(offset) !== CENTRAL_DIRECTORY_ENTRY)
      throw new Error("ZIP invalide : répertoire central");
    const method = zip.readUInt16LE(offset + 10);
    const compressedSize = zip.readUInt32LE(offset + 20);
    const nameLength = zip.readUInt16LE(offset + 28);
    const extraLength = zip.readUInt16LE(offset + 30);
    const commentLength = zip.readUInt16LE(offset + 32);
    const localHeader = zip.readUInt32LE(offset + 42);
    // Noms en UTF-8 : archiver positionne l'indicateur correspondant, nécessaire pour les noms accentués.
    const name = zip.toString("utf8", offset + 46, offset + 46 + nameLength);

    // Les données suivent l'en-tête local, dont la partie variable peut différer de celle du répertoire central.
    if (zip.readUInt32LE(localHeader) !== LOCAL_FILE_HEADER)
      throw new Error(`ZIP invalide : en-tête de ${name}`);
    const dataStart =
      localHeader + 30 + zip.readUInt16LE(localHeader + 26) + zip.readUInt16LE(localHeader + 28);
    const data = zip.subarray(dataStart, dataStart + compressedSize);

    // 0 = stocké tel quel, 8 = Deflate : les deux seules méthodes utilisées en pratique.
    if (method === 0) entries.set(name, Buffer.from(data));
    else if (method === 8) entries.set(name, inflateRawSync(data));
    else throw new Error(`ZIP : méthode de compression ${method} non prise en charge (${name})`);

    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}
