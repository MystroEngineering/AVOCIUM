import { checkFile, cleanName } from './file-check';

describe('contrôle des pièces (SEC-03)', () => {
  it('accepte un type admis dont le contenu correspond', () => {
    expect(checkFile('acte.pdf', Buffer.from('%PDF-1.7\n'))).toEqual({ ok: true, mime: 'application/pdf' });
    expect(checkFile('note.txt', Buffer.from('مذكرة جوابية', 'utf8'))).toMatchObject({ ok: true });
  });
  it('refuse extension inconnue, contenu discordant, fichier vide ou binaire déguisé', () => {
    expect(checkFile('outil.exe', Buffer.from('MZ'))).toMatchObject({ ok: false });
    expect(checkFile('faux.pdf', Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toMatchObject({ ok: false });
    expect(checkFile('vide.pdf', Buffer.alloc(0))).toMatchObject({ ok: false });
    expect(checkFile('binaire.txt', Buffer.from([0x41, 0x00, 0x42]))).toMatchObject({ ok: false });
    expect(checkFile('sans-extension', Buffer.from('%PDF-'))).toMatchObject({ ok: false });
  });
  it('assainit le nom affiché', () => {
    expect(cleanName('..\\..\\windows\\evil".pdf')).toBe('evil.pdf');
    expect(cleanName('/etc/passwd')).toBe('passwd');
  });
});
