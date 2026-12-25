/**
 * Suivi d'un dossier sur le portail public mahakim.ma (ministère de la Justice).
 *
 * L'avocat fait lui-même la recherche sur le vrai site : AVOCIUM n'appelle pas l'API interne du portail
 * (/middleware/api/SuiviDossiers/…). Cette API n'est ni documentée ni ouverte : ses paramètres et réponses sont
 * chiffrés et elle est protégée contre les robots. La reproduire ou contourner cette protection serait fragile et
 * juridiquement risqué (données personnelles, loi 09-08). Une intégration automatique suppose un accès officiel.
 *
 * Ce module prépare donc la recherche : il découpe le numéro du dossier (numéro / code / année), compose le numéro
 * complet attendu par le portail (année + code + numéro, sans séparateur : 2025 + 1201 + 123 → 20251201123) et ouvre la
 * page de suivi dans une fenêtre à côté de l'application.
 */

export const MAHAKIM_SUIVI_URL = 'https://www.mahakim.ma/suivi/dossier-suivi';
export const MAHAKIM_CONTACT_URL = 'https://www.mahakim.ma/contact';

const latin = texte => String(texte ?? '')
  .replace(/[٠-٩]/g, chiffre => String(chiffre.charCodeAt(0) - 0x0660))
  .replace(/[۰-۹]/g, chiffre => String(chiffre.charCodeAt(0) - 0x06F0));

const annee = valeur => /^\d{4}$/.test(valeur) && Number(valeur) >= 1990 && Number(valeur) <= 2100;

/**
 * Parties d'un numéro de dossier marocain, écrit « numéro/code/année » ou « année/code/numéro »
 * (séparateurs libres, chiffres arabes acceptés), ou déjà sous la forme complète du portail.
 * Retourne null si le numéro n'est pas reconnaissable : on ne devine pas.
 */
export function partiesDossier(reference) {
  const parties = latin(reference).match(/\d+/g);
  if (!parties) return null;
  if (parties.length === 1) {
    const [complet] = parties;
    if (complet.length < 9 || complet.length > 15 || !annee(complet.slice(0, 4))) return null;
    return { annee: complet.slice(0, 4), code: complet.slice(4, 8), numero: String(Number(complet.slice(8))), complet: `${complet.slice(0, 8)}${Number(complet.slice(8))}` };
  }
  if (parties.length !== 3) return null;
  const [premier, code, dernier] = parties;
  if (!/^\d{3,4}$/.test(code)) return null;
  // Ordre « année/code/numéro » si seule la première partie est une année ; sinon « numéro/code/année ».
  const debutAnnee = annee(premier) && !annee(dernier);
  if (!debutAnnee && !annee(dernier)) return null;
  const an = debutAnnee ? premier : dernier;
  const numero = String(Number(debutAnnee ? dernier : premier));
  if (numero === '0' || numero.length > 7) return null;
  return { annee: an, code, numero, complet: `${an}${code}${numero}` };
}

/**
 * Ouvre la page de suivi du portail dans une fenêtre nommée, placée à gauche de l'écran (le menu de l'application est
 * à droite), pour copier le résultat et le coller ensuite dans AVOCIUM. La même fenêtre est réutilisée d'un dossier à
 * l'autre. Le portail ne reçoit rien d'AVOCIUM : ni référent, ni accès à la fenêtre d'origine.
 */
export function ouvrirSuiviMahakim() {
  const largeur = Math.max(480, Math.round((window.screen?.availWidth || 1280) / 2));
  const hauteur = window.screen?.availHeight || 800;
  window.open(MAHAKIM_SUIVI_URL, 'avocium-mahakim', `popup,noopener,noreferrer,left=0,top=0,width=${largeur},height=${hauteur}`);
}
