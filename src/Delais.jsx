import { useCallback, useEffect, useState } from 'react';
import { Bell, Gavel, RefreshCw, RotateCcw, Send, X } from 'lucide-react';
import { api } from './api.js';
import { formatDay, formatMoment } from './caseModel.js';
import { Divergences, Echeance } from './Judiciaire.jsx';
import { canaux, statutsNotification } from './judiciaireLabels.js';
import './dossier-detail.css';
import './judiciaire.css';

const modeles = { rappel_audience: 'تذكير بجلسة', echeance_a_verifier: 'أجل يحتاج إلى تحقق', echeance_a_valider: 'أجل ينتظر المصادقة', nouveaute_mahakim: 'تحديث من محاكم' };
const filtres = [['tous', 'الكل'], ['A_VERIFIER', 'للتحقق'], ['CALCULEE', 'للمصادقة'], ['depasses', 'متجاوزة'], ['VALIDEE', 'مصادق عليها']];

/**
 * Page de travail « الآجال والتنبيهات » (mode serveur) : délais à vérifier ou à valider, écarts de la source externe,
 * envois en échec ou en attente d'envoi manuel, et messages internes adressés à l'utilisateur.
 */
export default function Delais({ data, notify, onOpenCase }) {
  const [state, setState] = useState({ loading: true });
  const [filtre, setFiltre] = useState('tous');

  const reload = useCallback(async () => {
    const [echeances, divergences, echecs, manuels, miennes] = await Promise.allSettled([
      api.get('/echeances'), api.get('/divergences'), api.get('/notifications?statut=ECHEC&taille=50&tri=createdAt&sens=desc'),
      api.get('/notifications?statut=A_VALIDER&taille=50&tri=createdAt&sens=desc'), api.get('/notifications/miennes'),
    ]);
    const value = (settled, fallback) => (settled.status === 'fulfilled' ? settled.value : fallback);
    setState({
      loading: false, echeances: value(echeances, []), divergences: value(divergences, []),
      echecs: value(echecs, { donnees: [] }).donnees, manuels: value(manuels, { donnees: [] }).donnees, miennes: value(miennes, []),
      refus: [echeances, divergences, echecs].some(item => item.status === 'rejected'),
    });
  }, []);
  useEffect(() => { reload(); }, [reload]);

  const dossierDe = id => data.dossiers.find(row => row.id === id);
  const libelle = id => { const row = dossierDe(id); return row ? `${row.code || ''} — ${row.objet || ''}` : 'ملف'; };
  async function act(call, success) {
    try { await call(); notify(success); await reload(); }
    catch (failure) { notify(failure.message); }
  }

  if (state.loading) return <div className="content"><p className="dd-empty">جارٍ التحميل…</p></div>;
  const echeances = state.echeances.filter(row => filtre === 'tous' || (filtre === 'depasses' ? row.depassee : row.statut === filtre));
  const notificationRow = (row, actions) => <li key={row.id}>
    <div className="jd-fact-head">
      <span className="dd-badge" data-tone={row.statut}>{statutsNotification[row.statut] || row.statut}</span>
      <b>{modeles[row.modele] || row.modele}</b>
      <span className="jd-muted">{canaux[row.canal] || row.canal} · {row.destinataireType === 'PARTIE' ? 'موكل' : 'عضو المكتب'}</span>
      {row.dossierId && <button className="dd-link" onClick={() => onOpenCase(row.dossierId)}>{libelle(row.dossierId)}</button>}
    </div>
    <small className="jd-muted">مبرمج في {formatMoment(row.planifieeLe)}{row.tentatives ? ` · ${row.tentatives} محاولة` : ''}{row.derniereErreur ? ` · آخر خطأ: ${row.derniereErreur}` : ''}</small>
    <div className="jd-row-actions">{actions}</div>
  </li>;

  return <div className="content jd-page">
    <div className="page-heading"><div><h1>الآجال والتنبيهات</h1><p>آجال الطعن المحسوبة أو التي تحتاج إلى تحقق، فروق المتابعة الآلية، والإشعارات التي فشل إرسالها أو تنتظر الإرسال اليدوي.</p></div>
      <button className="outline" onClick={reload}><RefreshCw size={16}/> تحديث</button></div>
    {state.refus && <p className="jd-warning" role="note">بعض الأقسام غير متاحة بصلاحيات هذا الحساب.</p>}

    <section className="dd-card">
      <header><Gavel size={17}/><h2>آجال الطعن</h2><span className="jd-muted">{state.echeances.length} أجل مفتوح</span></header>
      <div className="jd-filters" role="group" aria-label="تصفية الآجال">{filtres.map(([key, name]) => <button key={key} className="outline" aria-pressed={filtre === key} onClick={() => setFiltre(key)}>
        {name} ({key === 'tous' ? state.echeances.length : state.echeances.filter(row => key === 'depasses' ? row.depassee : row.statut === key).length})</button>)}</div>
      {echeances.length ? <ul className="jd-deadlines">{echeances.map(row => <Echeance key={row.id} row={row} notify={notify} onDone={reload}
        dossierLabel={libelle(row.dossierId)} onOpenCase={() => onOpenCase(row.dossierId)}/>)}</ul> : <p className="dd-empty">لا توجد آجال في هذا التصنيف.</p>}
    </section>

    <section className="dd-card">
      <header><RefreshCw size={17}/><h2>فروق المتابعة الآلية</h2><span className="jd-muted">{state.divergences.length}</span></header>
      <Divergences rows={state.divergences} notify={notify} onDone={reload} labelFor={row => libelle(row.dossierId)}/>
    </section>

    <section className="dd-card">
      <header><Send size={17}/><h2>إشعارات تحتاج إلى تدخل</h2></header>
      {state.echecs.length + state.manuels.length ? <ul className="jd-list">
        {state.echecs.map(row => notificationRow(row, <>
          <button className="primary" onClick={() => act(() => api.post(`/notifications/${row.id}/relance`, {}), 'أعيدت برمجة الإرسال.')}><RotateCcw size={14}/> إعادة الإرسال</button>
          <button className="outline" onClick={() => act(() => api.post(`/notifications/${row.id}/annulation`, {}), 'أُلغي الإشعار.')}><X size={14}/> إلغاء</button>
        </>))}
        {state.manuels.map(row => notificationRow(row, <>
          <button className="primary" onClick={() => act(() => api.post(`/notifications/${row.id}/envoi`, {}), 'أُرسل الإشعار إلى قائمة الإرسال.')}><Send size={14}/> إرسال الآن</button>
          <button className="outline" onClick={() => act(() => api.post(`/notifications/${row.id}/annulation`, {}), 'أُلغي الإشعار.')}><X size={14}/> إلغاء</button>
        </>))}
      </ul> : <p className="dd-empty">لا توجد إشعارات فاشلة أو تنتظر الإرسال.</p>}
    </section>

    <section className="dd-card">
      <header><Bell size={17}/><h2>رسائلي الداخلية</h2></header>
      {state.miennes.length ? <ul className="jd-list jd-compact">{state.miennes.slice(0, 30).map(row => <li key={row.id}>
        <b>{modeles[row.modele] || row.modele}</b>
        {row.payload?.date && <bdi>{formatDay(row.payload.date)}{row.payload.heure ? ` ${row.payload.heure}` : ''}</bdi>}
        {row.payload?.echeance && <bdi>آخر أجل: {formatDay(row.payload.echeance)}</bdi>}
        {row.dossierId && <button className="dd-link" onClick={() => onOpenCase(row.dossierId)}>{libelle(row.dossierId)}</button>}
        <small className="jd-muted">{formatMoment(row.envoyeeLe || row.planifieeLe)}</small>
      </li>)}</ul> : <p className="dd-empty">لا توجد رسائل.</p>}
    </section>
  </div>;
}
