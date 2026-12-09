/**
 * Contrôle du type réel (signature binaire) et de l'extension (SEC-03, OWASP File Upload).
 * Liste blanche : PDF, PNG, JPEG, DOC, DOCX, XLSX, ODT, TXT. L'extension doit correspondre au contenu.
 */
const SIGNATURES: { ext: string[]; mime: string; test: (b: Buffer) => boolean }[] = [
  { ext: ['pdf'], mime: 'application/pdf', test: b => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  { ext: ['png'], mime: 'image/png', test: b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { ext: ['jpg', 'jpeg'], mime: 'image/jpeg', test: b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { ext: ['doc'], mime: 'application/msword', test: b => b.subarray(0, 8).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) },
  { ext: ['docx'], mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', test: zip },
  { ext: ['xlsx'], mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', test: zip },
  { ext: ['odt'], mime: 'application/vnd.oasis.opendocument.text', test: zip },
  { ext: ['txt'], mime: 'text/plain; charset=utf-8', test: isUtf8Text },
];

function zip(buffer: Buffer) {
  return buffer.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
}

function isUtf8Text(buffer: Buffer) {
  if (buffer.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return true;
  } catch { return false; }
}

export function checkFile(name: string, content: Buffer): { ok: true; mime: string } | { ok: false; raison: string } {
  const ext = /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase();
  if (!ext) return { ok: false, raison: 'Extension manquante.' };
  const rule = SIGNATURES.find(item => item.ext.includes(ext));
  if (!rule) return { ok: false, raison: `Extension .${ext} non admise.` };
  if (!content.length) return { ok: false, raison: 'Fichier vide.' };
  if (!rule.test(content)) return { ok: false, raison: 'Le contenu ne correspond pas à l’extension.' };
  return { ok: true, mime: rule.mime };
}

/** Nom affiché assaini : pas de chemin, pas de caractères de contrôle. */
export const cleanName = (name: string) => name.replace(/^.*[\\/]/, '').replace(/[\u0000-\u001f\u007f"]/g, '').slice(0, 200) || 'piece';
