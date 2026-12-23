import { useCallback, useEffect, useState } from 'react';
import { Download, PenLine, Upload } from 'lucide-react';
import { api, download } from './api.js';
import { Frame } from './Login.jsx';
import { degrees } from './CaseView.jsx';
import { labels } from './Dossiers.jsx';
import { dateToday } from './office.js';
import { money } from './locale.js';
import { formatDate, t } from './i18n.js';

export default function Portal() {
  const [data, setData] = useState(null);
  const [need, setNeed] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [target, setTarget] = useState('');
  const [signing, setSigning] = useState(null);
  const load = useCallback(() => api('client/data').then(value => { setData(value); setNeed(false); }, problem => { if (problem.status === 401) setNeed(true); else setError(problem.message); }), []);
  const token = window.location.hash.slice(1);
  // Un lien fraîchement ouvert demande toujours son code : une ancienne session peut être celle d'un autre client.
  useEffect(() => { if (token) setNeed(true); else load(); }, [load, token]);
  async function run(work, done) {
    setBusy(true); setError('');
    try { await work(); await done?.(); } catch (problem) { setError(problem.message); } finally { setBusy(false); }
  }
  const login = event => { event.preventDefault(); run(() => api('client/login', { method: 'POST', body: { token, code } }), async () => { window.history.replaceState(null, '', '/portail'); await load(); }); };
  if (need) return <Frame><form className="panel gate-card" onSubmit={login}><h1>{t('فضاء الموكل', 'Espace client')}</h1><p>{token ? t('أدخل الرمز الذي أرسله لكم المكتب.', 'Saisissez le code à 6 chiffres transmis par votre avocat.') : t('افتح الرابط الذي أرسله لكم المكتب.', 'Ouvrez le lien transmis par votre avocat.')}</p>
    {token && <><label className="field">{t('الرمز', 'Code')}<input required dir="ltr" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code} onChange={event => setCode(event.target.value)}/></label><button className="primary" disabled={busy}>{t('دخول', 'Entrer')}</button></>}{error && <p className="form-error" role="alert">{error}</p>}</form></Frame>;
  if (!data) return <Frame>{error && <p className="form-error" role="alert">{error}</p>}</Frame>;
  const today = dateToday();
  const upcoming = data.audiences.filter(row => row.date >= today && row.statut === 'Programmée').sort((a, b) => a.date.localeCompare(b.date));
  return <Frame><div className="portal"><div className="page-heading"><div><h1 dir="auto">{data.client}</h1><p dir="auto">{data.firm}</p></div><button className="outline" onClick={() => run(() => api('logout?portal=1', { method: 'POST', body: {} }), () => { setData(null); setNeed(true); })}>{t('خروج', 'Se déconnecter')}</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <section className="panel docket"><h2>{t('الملفات', 'Vos dossiers')}</h2>{data.dossiers.map(row => <article className="due-row" key={row.id}><b dir="auto">{row.objet}</b><small dir="auto">{[row.reference, t(row.tribunal || ''), degrees[row.degre]].filter(Boolean).join(' · ')}</small><span className="row-side">{labels[row.statut] || row.statut}</span></article>)}</section>
    <section className="panel docket"><h2>{t('الجلسات المقبلة', 'Prochaines audiences')}</h2>{upcoming.map(row => <article className="due-row" key={row.id}><b dir="auto">{row.objet || t('جلسة')}</b><small dir="auto">{[t(row.tribunal || ''), row.salle && t('القاعة') + ' ' + row.salle].filter(Boolean).join(' · ')}</small><strong className="row-side"><bdi>{formatDate(row.date)} {row.heure}</bdi></strong></article>)}{!upcoming.length && <p className="empty">{t('لا جلسات مبرمجة.', 'Aucune audience programmée.')}</p>}</section>
    <section className="panel docket"><h2>{t('الفواتير')}</h2>{data.factures.map(row => <article className="due-row" key={row.id}><b><bdi>{row.numero || row.id}</bdi></b><small>{formatDate(row.date)}{row.invoiceStatus === 'ملغاة' && ' · ' + t('ملغاة')}</small><span className="row-side"><strong>{money(row.montant)}</strong><small>{t('المبلغ المتبقي')} {money(row.invoiceStatus === 'ملغاة' ? 0 : row.montant - (row.paye || 0))}</small></span></article>)}{!data.factures.length && <p className="empty">{t('لا فواتير.', 'Aucune facture.')}</p>}</section>
    <section className="panel docket"><h2>{t('الوثائق')}</h2>{data.documents.map(row => <article className="due-row" key={row.id}><b dir="auto">{row.nom}</b><small>{formatDate(row.date)}{row.signature && ' · ' + t('موقعة من ', 'Signé par ') + row.signature.nom}</small><span className="row-side">{row.fileName && <button className="outline" onClick={() => run(() => download('client/files/' + row.id, row.fileName))}><Download size={15}/> {t('تنزيل', 'Télécharger')}</button>}{row.aSigner && !row.signature && row.fileName && <button className="primary" onClick={() => setSigning({ row, name: data.client, consent: false })}><PenLine size={15}/> {t('توقيع', 'Signer')}</button>}</span></article>)}
      {data.dossiers.length > 0 && <div className="step-form"><select aria-label={t('الملف')} value={target || data.dossiers[0].id} onChange={event => setTarget(event.target.value)}>{data.dossiers.map(row => <option key={row.id} value={row.id}>{row.objet}</option>)}</select>
        <label className="primary"><Upload size={16}/> {busy ? t('جارٍ الإرسال…', 'Envoi…') : t('إيداع وثيقة', 'Déposer une pièce')}<input className="visually-hidden" type="file" disabled={busy} onChange={event => { const file = event.target.files[0]; event.target.value = ''; if (!file) return; if (file.size > 20 * 1024 * 1024) { setError(t('الحد الأقصى للمرفق 20 ميغابايت.')); return; }
          run(() => api(`client/files?dossier=${encodeURIComponent(target || data.dossiers[0].id)}&name=${encodeURIComponent(file.name)}`, { method: 'PUT', file }), load); }}/></label></div>}</section>
    {signing && <div className="modal-backdrop"><form className="modal case-form" role="dialog" aria-modal="true" aria-label={t('توقيع', 'Signer')} onSubmit={event => { event.preventDefault(); run(() => api('client/sign/' + signing.row.id, { method: 'POST', body: signing }), async () => { setSigning(null); await load(); }); }}><div className="gate-card"><h2 dir="auto">{signing.row.nom}</h2><label className="field">{t('الاسم الكامل للموقّع', 'Nom complet du signataire')}<input required value={signing.name} onChange={event => setSigning({ ...signing, name: event.target.value })}/></label>
      <label className="check"><input type="checkbox" required checked={signing.consent} onChange={event => setSigning({ ...signing, consent: event.target.checked })}/><span>{t('قرأت الوثيقة وأوافق على توقيعها إلكترونياً.', 'J’ai lu le document et j’accepte de le signer électroniquement.')}</span></label>{error && <p className="form-error">{error}</p>}<div className="office-actions"><button className="primary" disabled={busy}>{t('توقيع', 'Signer')}</button><button type="button" className="outline" onClick={() => setSigning(null)}>{t('إلغاء')}</button></div></div></form></div>}
  </div></Frame>;
}
