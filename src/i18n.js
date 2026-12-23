import { fr } from './fr.js';
import { courtFrench } from './courts.js';

const key = 'avocium-lang';
const saved = () => { try { return localStorage.getItem(key); } catch { return null; } };
export const lang = saved() === 'fr' ? 'fr' : 'ar';
export const dir = lang === 'fr' ? 'ltr' : 'rtl';
export const locale = lang === 'fr' ? 'fr-FR' : 'ar-MA';
/** t('نص') cherche la traduction dans fr.js ; t('نص', 'texte') la donne sur place. */
export const t = (ar, french) => lang === 'fr' ? french ?? fr[ar] ?? courtFrench.get(ar) ?? ar : ar;
export function setLanguage(next) {
  try { localStorage.setItem(key, next); } catch { return; }
  window.location.reload();
}
export const formatDate = date => date ? date.split('-').reverse().join('/') : '—';
