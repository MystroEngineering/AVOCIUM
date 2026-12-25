import { Copy, ExternalLink } from 'lucide-react';
import { ouvrirSuiviMahakim, partiesDossier } from './mahakim.js';
import './mahakim.css';

const copier = async (valeur, message, notify) => {
  try { await navigator.clipboard.writeText(valeur); notify?.(message); }
  catch { notify?.('تعذر النسخ التلقائي؛ انسخ الرقم يدويا.'); }
};

/** Ouvre le suivi sur mahakim.ma après avoir copié le numéro complet du dossier. */
export async function suivreSurMahakim(reference, notify) {
  const parties = partiesDossier(reference);
  ouvrirSuiviMahakim();
  if (!parties) return notify?.('فُتحت صفحة التتبع. رقم الملف غير مكتمل: أدخل الرقم والرمز والسنة يدويا.');
  await copier(parties.complet, `فُتحت صفحة التتبع ونُسخ الرقم الكامل ${parties.complet} (الرقم ${parties.numero} · الرمز ${parties.code} · السنة ${parties.annee}).`, notify);
}

/**
 * Aide au suivi d'un dossier sur mahakim.ma : les trois parties du numéro, le numéro complet, chacun à copier,
 * et l'ouverture de la page de suivi du portail. Aucune donnée n'est envoyée au portail par l'application.
 */
export default function MahakimSuivi({ reference, tribunal, notify, children }) {
  const parties = partiesDossier(reference);
  const champ = (texte, valeur) => <button type="button" className="mk-part" onClick={() => copier(valeur, `نُسخ ${texte}: ${valeur}`, notify)} title={`نسخ ${texte}`}>
    <span>{texte}</span><bdi dir="ltr">{valeur}</bdi><Copy size={13} aria-hidden="true"/>
  </button>;
  return <div className="mk">
    {parties ? <div className="mk-parts" role="group" aria-label="أجزاء رقم الملف">
      {champ('الرقم', parties.numero)}{champ('الرمز', parties.code)}{champ('السنة', parties.annee)}
      {champ('الرقم الكامل', parties.complet)}
    </div> : <p className="mk-warning">{reference ? <>رقم الملف <bdi dir="ltr">{reference}</bdi> غير مكتمل. الصيغة المنتظرة: الرقم/الرمز/السنة.</> : 'أدخل رقم الملف بالمحكمة لتتبعه على محاكم.'}</p>}
    <p className="mk-muted">{tribunal ? <>المحكمة: {tribunal}. </> : null}يتم البحث على البوابة الرسمية mahakim.ma نفسها، ولا يرسل التطبيق إليها أي معطى.</p>
    <div className="mk-actions">
      <button type="button" className="outline" onClick={() => suivreSurMahakim(reference, notify)}><ExternalLink size={15}/> تتبع على mahakim.ma</button>
      {children}
    </div>
  </div>;
}
