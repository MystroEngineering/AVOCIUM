import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, CalendarDays, Download, FileText, LogOut, Scale, Upload } from 'lucide-react';
import { api } from './api.js';
import { formatDay, formatMoment } from './caseModel.js';
import { statutsAudience } from './judiciaireLabels.js';
import './dossier-detail.css';
import './judiciaire.css';

const etatsPiece = { QUARANTAINE: 'قيد الفحص الأمني', DISPONIBLE: 'متاحة', REJETE: 'مرفوضة', RETIRE: 'مسحوبة' };
const statutsDossier = { OUVERT: 'مفتوح', EN_COURS: 'جارٍ', SUSPENDU: 'موقوف', CLOS: 'مغلق', ARCHIVE: 'مؤرشف' };

/**
 * Portail du client (rôle CLIENT, COM-02) : seulement ce que le cabinet lui a publié — état du dossier,
 * audiences, versions de pièces — et ses propres dépôts, mis en quarantaine avant analyse.
 */
export default function Portail({ session, notify, onLogout }) {
  const [dossiers, setDossiers] = useState(null);
  const [ouvert, setOuvert] = useState(null);
  const [detail, setDetail] = useState(null);
  const [depot, setDepot] = useState({ titre: '', fichier: null });
  const [busy, setBusy] = useState(false);

  const charger = useCallback(() => api.get('/portail/dossiers').then(setDossiers).catch(failure => { notify(failure.message); setDossiers([]); }), [notify]);
  const ouvrir = useCallback(async id => {
    setOuvert(id);
    setDetail(null);
    try { setDetail(await api.get(`/portail/dossiers/${id}`)); }
    catch (failure) { notify(failure.message); setOuvert(null); await charger(); }
  }, [notify, charger]);
  useEffect(() => { charger(); }, [charger]);

  async function telecharger(piece) {
    try {
      const blob = await api.blob(`/documents/versions/${piece.versionId}/contenu`);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = piece.nom || piece.titre;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) { notify(failure.message); if (failure.status === 403 || failure.status === 404) await ouvrir(ouvert); }
  }

  async function deposer(event) {
    event.preventDefault();
    if (!depot.fichier || busy) return;
    setBusy(true);
    try {
      await api.upload(`/portail/dossiers/${ouvert}/documents`, { titre: depot.titre.trim() || depot.fichier.name }, depot.fichier);
      notify('تم إرسال الوثيقة إلى المكتب. ستكون مرئية للمكتب بعد الفحص الأمني.');
      setDepot({ titre: '', fichier: null });
      event.target.reset();
      await ouvrir(ouvert);
    } catch (failure) { notify(failure.message); }
    finally { setBusy(false); }
  }

  return <div className="portal" dir="rtl" lang="ar">
    <header className="portal-head">
      <div className="brand"><div className="brand-icon"><Scale size={24}/></div><div><strong>AVOCIUM</strong><small>فضاء الموكل</small></div></div>
      <div className="jd-row-actions"><span dir="auto">{session.utilisateur?.nom}</span><button className="outline" onClick={onLogout}><LogOut size={16}/> خروج</button></div>
    </header>

    {!ouvert && <section className="dd-card">
      <header><FileText size={17}/><h2>ملفاتي</h2></header>
      {dossiers === null ? <p className="dd-empty">جارٍ التحميل…</p> : dossiers.length ? <div className="portal-cases">{dossiers.map(row => <button key={row.id} onClick={() => ouvrir(row.id)}>
        <b dir="auto">{row.objet}</b><small dir="ltr">{row.reference}</small>
        {row.statut && <span>الحالة: {statutsDossier[row.statut.statut] || row.statut.statut}</span>}
        <span><CalendarDays size={13}/> {row.prochaineAudience ? `الجلسة المقبلة: ${formatDay(row.prochaineAudience.date)}${row.prochaineAudience.heure ? ` ${row.prochaineAudience.heure}` : ''}` : 'لا توجد جلسة منشورة'}</span>
      </button>)}</div> : <p className="dd-empty">لم ينشر المكتب أي ملف لك بعد.</p>}
    </section>}

    {ouvert && <>
      <button className="dd-link" onClick={() => { setOuvert(null); charger(); }}><ArrowRight size={14}/> كل ملفاتي</button>
      {!detail ? <p className="dd-empty">جارٍ التحميل…</p> : <>
        <section className="dd-card">
          <header><FileText size={17}/><h2 dir="auto">{detail.dossier.objet}</h2><small dir="ltr">{detail.dossier.reference}</small></header>
          {detail.statuts.length ? <ul className="jd-list">{detail.statuts.map((row, index) => <li key={index}>
            <b>{statutsDossier[row.statut] || row.statut}</b>{row.message && <p dir="auto">{row.message}</p>}<small className="jd-muted">{formatMoment(row.publieLe)}</small>
          </li>)}</ul> : <p className="dd-empty">لا توجد مستجدات منشورة.</p>}
        </section>
        <section className="dd-card">
          <header><CalendarDays size={17}/><h2>الجلسات</h2></header>
          {detail.audiences.length ? <ul className="jd-list jd-compact">{detail.audiences.map(row => <li key={row.id}>
            <bdi className="jd-date">{formatDay(row.date)}{row.heure && ` ${row.heure}`}</bdi><span className="dd-badge">{statutsAudience[row.statut] || row.statut}</span>
            <span dir="auto">{row.tribunal}{row.salle && ` · القاعة ${row.salle}`}</span>
          </li>)}</ul> : <p className="dd-empty">لا توجد جلسات منشورة.</p>}
        </section>
        <section className="dd-card">
          <header><Download size={17}/><h2>الوثائق المشاركة معي</h2></header>
          {detail.pieces.length ? <ul className="jd-list jd-compact">{detail.pieces.map(row => <li key={row.versionId}>
            <span dir="auto">{row.titre}</span><small className="jd-muted">النسخة {row.numero} · {etatsPiece[row.statut] || row.statut}</small>
            {row.telechargeable && <button className="outline" onClick={() => telecharger(row)}><Download size={14}/> تنزيل</button>}
          </li>)}</ul> : <p className="dd-empty">لا توجد وثائق مشاركة.</p>}
        </section>
        <section className="dd-card">
          <header><Upload size={17}/><h2>إرسال وثيقة إلى المكتب</h2></header>
          <form className="jd-form" onSubmit={deposer}>
            <div className="form-grid">
              <label><span>عنوان الوثيقة</span><input dir="auto" value={depot.titre} onChange={event => setDepot(previous => ({ ...previous, titre: event.target.value }))}/></label>
              <label><span>الملف (PDF أو صورة أو مستند مكتبي)</span><input type="file" required onChange={event => setDepot(previous => ({ ...previous, fichier: event.target.files[0] || null }))}/></label>
            </div>
            <div className="jd-form-actions"><button className="primary" disabled={busy || !depot.fichier}><Upload size={15}/> {busy ? 'جارٍ الإرسال…' : 'إرسال'}</button></div>
          </form>
          {detail.depots.length > 0 && <ul className="jd-list jd-compact">{detail.depots.map(row => <li key={row.versionId}>
            <span dir="auto">{row.titre}</span><small className="jd-muted">{etatsPiece[row.statut] || row.statut} · {formatMoment(row.deposeLe)}</small>
          </li>)}</ul>}
        </section>
      </>}
    </>}
  </div>;
}
