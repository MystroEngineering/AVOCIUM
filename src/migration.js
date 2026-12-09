// Export de reprise (SOC-04) : chaque navigateur source produit un fichier complet et vérifiable,
// à charger côté serveur via « analyse à blanc » puis import (format lu par server/src/imports/analyse.ts).
const SOURCE_KEY = 'avocium-source-id';

/** Identifiant stable de ce navigateur : deux exports du même poste se reconnaissent (import idempotent). */
export function sourceId() {
  let id = localStorage.getItem(SOURCE_KEY);
  if (!id) {
    id = `poste-${crypto.randomUUID()}`;
    localStorage.setItem(SOURCE_KEY, id);
  }
  return id;
}

function readAll() {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('avocium-files', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('attachments');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const rows = [];
      const cursor = db.transaction('attachments').objectStore('attachments').openCursor();
      cursor.onerror = () => { db.close(); reject(cursor.error); };
      cursor.onsuccess = () => {
        const current = cursor.result;
        if (!current) { db.close(); resolve(rows); return; }
        rows.push([String(current.key), current.value]);
        current.continue();
      };
    };
  });
}

const hex = buffer => [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');
function base64(bytes) {
  let binary = '';
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  return btoa(binary);
}

/** Construit l'export : données locales + pièces jointes IndexedDB avec taille et empreinte SHA-256. */
export async function buildExport(data) {
  const pieces = [];
  for (const [id, blob] of await readAll()) {
    if (!(blob instanceof Blob)) continue;
    const bytes = new Uint8Array(await blob.arrayBuffer());
    pieces.push({ id, nom: blob.name || id, taille: bytes.length, sha256: hex(await crypto.subtle.digest('SHA-256', bytes)), contenuBase64: base64(bytes) });
  }
  return {
    format: 'avocium-export-local',
    version: 1,
    sourceId: sourceId(),
    poste: navigator.userAgent.slice(0, 200),
    exporteLe: new Date().toISOString(),
    donnees: data,
    pieces,
  };
}

/** Télécharge l'export ; renvoie les compteurs à afficher au poste source. */
export async function downloadExport(data) {
  const payload = await buildExport(data);
  const blob = new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `avocium-export-${payload.sourceId.slice(-8)}-${payload.exporteLe.slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  const missing = (data.documents ?? []).filter(row => row.fileName && !payload.pieces.some(piece => piece.id === row.id)).length;
  return { dossiers: (data.dossiers ?? []).length, pieces: payload.pieces.length, missing };
}
