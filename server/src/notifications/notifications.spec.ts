import { signerRappel, verifierSignature } from './fournisseurs';
import { dateLocale, formaterDate, heureLocaleVersUtc, prochainCreneau } from './fuseau';
import { rendre, variablesInconnues } from './rendu';

describe('fuseau Africa/Casablanca', () => {
  it('09:00 à Casablanca en heure normale (UTC+1) donne 08:00 UTC', () => {
    expect(heureLocaleVersUtc('2026-12-10', '09:00').toISOString()).toBe('2026-12-10T08:00:00.000Z');
  });
  it('pendant le mois de Ramadan (UTC+0), 09:00 locale reste 09:00 UTC', () => {
    expect(heureLocaleVersUtc('2027-02-20', '09:00').toISOString()).toBe('2027-02-20T09:00:00.000Z');
  });
  it('la date locale d’un instant tardif en UTC peut être le lendemain', () => {
    expect(dateLocale(new Date('2026-12-10T23:30:00Z'))).toBe('2026-12-11');
  });
  it('date lisible en arabe (chiffres latins) et en français', () => {
    expect(formaterDate('2026-12-14', 'ar')).toContain('2026');
    expect(formaterDate('2026-12-14', 'fr')).toMatch(/lundi 14 décembre 2026/);
  });
  it('refuse une heure invalide', () => {
    expect(() => heureLocaleVersUtc('2026-12-10', '24:00')).toThrow();
  });
  it('vérification Mahakim : créneau suivant du jour, puis 09:00 le lendemain après 18:00 (heure de Casablanca)', () => {
    const creneaux = ['09:00', '12:00', '15:00', '18:00'];
    expect(prochainCreneau(new Date('2026-12-10T10:30:00Z'), creneaux).toISOString()).toBe('2026-12-10T11:00:00.000Z');
    expect(prochainCreneau(new Date('2026-12-10T11:00:00Z'), creneaux).toISOString()).toBe('2026-12-10T14:00:00.000Z');
    expect(prochainCreneau(new Date('2026-12-10T19:00:00Z'), creneaux).toISOString()).toBe('2026-12-11T08:00:00.000Z');
  });
});

describe('modèles de messages', () => {
  it('signale les variables hors liste blanche', () => {
    expect(variablesInconnues('Audience le {{audience.date}} pour {{dossier.reference}}')).toEqual([]);
    expect(variablesInconnues('{{dossier.notesInternes}} {{ audience.heure }}')).toEqual(['dossier.notesInternes']);
  });
  it('remplace les variables et retire les caractères de contrôle', () => {
    expect(rendre('Le {{audience.date}} à {{audience.heure}}{{audience.salle}}', { 'audience.date': '14/12', 'audience.heure': '09:30\u0007' })).toBe('Le 14/12 à 09:30');
  });
});

describe('signature des rappels fournisseur', () => {
  const secret = 'secret-de-test-rappels-fournisseur-0123456789';
  const corps = Buffer.from('{"evenementId":"e1","statut":"DELIVREE"}');
  it('accepte une signature valide et récente', () => {
    expect(verifierSignature(corps, signerRappel(corps, secret), secret)).toBe(true);
  });
  it('refuse un corps modifié, un mauvais secret, un horodatage ancien ou un en-tête absent', () => {
    const entete = signerRappel(corps, secret);
    expect(verifierSignature(Buffer.from(corps.toString().replace('DELIVREE', 'LUE')), entete, secret)).toBe(false);
    expect(verifierSignature(corps, signerRappel(corps, 'autre-secret-de-test-0123456789-abcdef'), secret)).toBe(false);
    expect(verifierSignature(corps, signerRappel(corps, secret, Math.floor(Date.now() / 1000) - 600), secret)).toBe(false);
    expect(verifierSignature(corps, undefined, secret)).toBe(false);
    expect(verifierSignature(corps, 't=abc,v1=zz', secret)).toBe(false);
  });
});
