import { AlertTriangle, BarChart3, CalendarDays, ClipboardList, Clock, FileText, FolderOpen, Gavel, Handshake, Landmark, Plus, Receipt, Users } from 'lucide-react';
import { WhatsAppButton } from './Agenda.jsx';
import { addDays, billable, isOpenTask, isOverdue } from './office.js';
import { statusGroup, statusLabel } from './settings.js';
import { formatDate } from './i18n.js';
import { money } from './locale.js';
import { APPOINTMENT, consultName, isLateConsult, isOpenConsult, isScheduled } from './consultations.js';

const done = row => !isOpenTask(row);
const balance = row => Number(row.montant || 0) - Number(row.paye || 0);
const longDate = day => new Intl.DateTimeFormat('ar-MA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'));

function Panel({ title, icon: Icon, tone, action, children }) {
  return <section className="dash-panel" data-tone={tone}>
    <header>{Icon && <Icon size={16}/>}<h2>{title}</h2>{action}</header>
    {children}
  </section>;
}
const Empty = ({ text = 'لا شيء' }) => <p className="dash-empty">{text}</p>;

/**
 * Tableau de bord du cabinet : indicateurs par rubrique, programme du jour, audiences du jour et à venir,
 * délais à surveiller, tâches ouvertes, factures à relancer et activité récente.
 */
export default function Dashboard({ data, today, userName, firm, navigate, onOpenCase, onNewCase, onAddHearing, onAddTask, onAddMeeting, onToggleTask }) {
  const settings = data.settings;
  const caseOf = id => data.dossiers.find(row => row.id === id);
  const caseRef = row => row?.reference || row?.code || row?.id || '';
  const closed = row => ['closed', 'archived'].includes(statusGroup(settings, row.statut));
  const consultations = data.consultations || [];
  const tasks = data.tasks || [];
  const invoices = (data.factures || []).filter(billable);
  const horizon = addDays(today, 14);
  const hearings = data.audiences.filter(row => row.statut !== 'Annulée' && row.date >= today && row.date <= horizon)
    .sort((a, b) => `${a.date}${a.heure}`.localeCompare(`${b.date}${b.heure}`));
  const todayHearings = hearings.filter(row => row.date === today);
  const nextHearings = hearings.filter(row => row.date !== today).slice(0, 8);
  const meetingsToday = consultations.filter(row => row.date === today && isScheduled(row)).sort((a, b) => (a.heure || '').localeCompare(b.heure || ''));
  const openTasks = tasks.filter(row => !done(row)).sort((a, b) => (a.date || '9').localeCompare(b.date || '9'));
  const deadlines = (data.delais || []).filter(row => row.statut === 'A faire' && row.echeance).sort((a, b) => a.echeance.localeCompare(b.echeance));
  const late = invoices.filter(row => isOverdue(row, today));
  const dueToday = invoices.filter(row => row.echeance === today && balance(row) > 0);
  const month = today.slice(0, 7);
  const collected = invoices.filter(row => (row.date || '').startsWith(month)).reduce((total, row) => total + Number(row.paye || 0), 0);
  const activities = [...(data.activities || [])].sort((a, b) => (b.at || '').localeCompare(a.at || '')).slice(0, 8);
  const statuses = Object.entries(data.dossiers.filter(row => !closed(row)).reduce((counts, row) => ({ ...counts, [row.statut]: (counts[row.statut] || 0) + 1 }), {}));

  const kpis = [
    ['الملفات', FolderOpen, 'dossiers', 'primary', data.dossiers.length, [['المفتوحة', data.dossiers.filter(row => !closed(row)).length], ['مغلقة', data.dossiers.filter(closed).length]]],
    ['الاستشارات', Handshake, 'consultations', 'gold', consultations.length, [['متأخر', consultations.filter(row => isLateConsult(row, today)).length, true], ['المنجزة', consultations.filter(row => ['livree', 'archivee'].includes(row.statut)).length], ['المفتوحة', consultations.filter(isOpenConsult).length]]],
    ['المهام والإجراءات', ClipboardList, 'tasks', 'info', tasks.length, [['متأخر', openTasks.filter(row => row.date && row.date < today).length, true], ['المنجزة', tasks.filter(done).length], ['المفتوحة', openTasks.length]]],
    ['الفوترة', Receipt, 'factures', 'success', invoices.length, [['تم الأداء', invoices.filter(row => balance(row) <= 0).length], ['لم تؤد بعد', invoices.filter(row => balance(row) > 0).length]]],
  ];
  const agenda = [
    [todayHearings.length, 'جلسات اليوم', 'agenda'],
    [openTasks.filter(row => row.date && row.date <= today).length, 'المهام', 'tasks'],
    [meetingsToday.filter(row => row.ctype === APPOINTMENT).length, 'المواعيد', 'consultations'],
    [meetingsToday.filter(row => row.ctype !== APPOINTMENT).length, 'الاستشارات', 'consultations'],
    [late.length, 'فواتير متأخرة', 'factures'],
  ];
  const shortcuts = [['clients', Users, 'الموكلون'], ['dossiers', FolderOpen, 'الملفات'], ['audiences', CalendarDays, 'الجلسات'], ['consultations', Handshake, 'الاستشارات'],
    ['tasks', ClipboardList, 'المهام'], ['factures', Receipt, 'الفوترة'], ['documents', FileText, 'الوثائق'], ['courts', Landmark, 'المحاكم'], ['analytics', BarChart3, 'التحليلات']];

  const HearingRow = ({ row, showDate }) => {
    const dossier = caseOf(row.dossier);
    return <div className="dash-hearing">
      <div className="dash-time">{showDate && <small><bdi dir="ltr">{formatDate(row.date).slice(0, 5)}</bdi></small>}<b dir="ltr">{row.heure || '—'}</b></div>
      <button className="dash-hearing-main" onClick={() => row.dossier && onOpenCase(row.dossier)}>
        <b dir="auto">{[dossier?.client, dossier?.objet].filter(Boolean).join(' — ') || row.objet}</b>
        <small>{[row.tribunal, row.salle && `القاعة ${row.salle}`].filter(Boolean).join(' · ')}{caseRef(dossier) && <> · <bdi dir="ltr">{caseRef(dossier)}</bdi></>}</small>
        {row.objet && dossier && <small className="dash-faint">{row.objet}</small>}
      </button>
      <WhatsAppButton hearing={row} data={data} firm={firm}/>
    </div>;
  };

  return <div className="content dash">
    <div className="page-heading dash-heading">
      <div><h1>مرحبا{userName ? `، ${userName}` : ''}</h1><p>{longDate(today)}</p></div>
      <div className="dash-heading-actions">
        <button className="outline" onClick={onAddHearing}><Plus size={16}/> إضافة جلسة</button>
        <button className="primary" onClick={onNewCase}><Plus size={18}/> ملف جديد</button>
      </div>
    </div>

    <div className="dash-kpis">{kpis.map(([title, Icon, target, tone, total, parts]) => <button key={target} className="dash-kpi" data-tone={tone} onClick={() => navigate(target)}>
      <span className="dash-kpi-title">{title}<Icon size={16}/></span>
      <strong>{total}</strong>
      <span className="dash-kpi-parts">{parts.map(([label, value, alert]) => <span key={label} data-alert={Boolean(alert && value)}>{label} : {value}</span>)}</span>
    </button>)}</div>

    <h2 className="dash-section-title">جدول اليوم</h2>
    <div className="dash-today">{agenda.map(([value, label, target]) => <button key={label} onClick={() => navigate(target)} data-empty={!value}><strong>{value}</strong><span>{label}</span></button>)}</div>

    <div className="dash-shortcuts"><h2 className="dash-section-title">الوصول السريع</h2>
      <div>{shortcuts.map(([target, Icon, label]) => <button key={target} onClick={() => navigate(target)}><span><Icon size={19}/></span>{label}</button>)}</div>
    </div>

    <div className="dash-grid">
      <div className="dash-column">
        {deadlines.length > 0 && <Panel title="آجال قانونية للمراقبة" icon={AlertTriangle} tone="danger" action={<button className="dash-link" onClick={() => navigate('delais')}>عرض الكل ←</button>}>
          {deadlines.slice(0, 6).map(row => {
            const days = Math.round((new Date(row.echeance) - new Date(today)) / 86400000);
            return <button key={row.id} className="dash-line" onClick={() => onOpenCase(row.dossier)}>
              <span dir="auto">{caseOf(row.dossier)?.objet || row.dossier}<small> · {row.article || ''}</small></span>
              <span className="dash-due" data-late={days < 0} data-soon={days >= 0 && days <= 5}><bdi dir="ltr">{formatDate(row.echeance)}</bdi> · {days < 0 ? `متأخر ${-days} يوم` : days === 0 ? 'اليوم' : `باقي ${days} يوم`}</span>
            </button>;
          })}
        </Panel>}
        <Panel title="جلسات اليوم" action={<button className="dash-link" onClick={() => navigate('agenda')}>جدول الجلسات ←</button>}>
          {todayHearings.length ? todayHearings.map(row => <HearingRow key={row.id} row={row}/>) : <Empty text="لا جلسات اليوم."/>}
        </Panel>
        <Panel title="الجلسات المقبلة" action={<span className="dash-faint">14 يوما</span>}>
          {nextHearings.length ? nextHearings.map(row => <HearingRow key={row.id} row={row} showDate/>) : <Empty text="لا جلسات مبرمجة في الأيام المقبلة."/>}
        </Panel>
      </div>
      <div className="dash-column">
        <Panel title="مواعيد اليوم" action={<button className="icon-button" aria-label="موعد جديد" title="موعد جديد" onClick={onAddMeeting}><Plus size={15}/></button>}>
          {meetingsToday.length ? meetingsToday.map(row => <div key={row.id} className="dash-meeting"><Clock size={15}/>
            <div><b dir="auto">{consultName(row)}{row.objet ? ` — ${row.objet}` : ''}</b><small><bdi dir="ltr">{row.heure || ''}</bdi> · {row.ctype || 'استشارة'}</small></div></div>) : <Empty/>}
        </Panel>
        <Panel title="المهام" action={<button className="icon-button" aria-label="مهمة جديدة" title="مهمة جديدة" onClick={onAddTask}><Plus size={15}/></button>}>
          {openTasks.length ? openTasks.slice(0, 8).map(row => <label key={row.id} className="dash-task">
            <input type="checkbox" checked={false} onChange={() => onToggleTask(row)} aria-label={`إنجاز: ${row.objet}`}/>
            <span><span dir="auto">{row.objet}</span>
              <small>{row.date && <bdi dir="ltr" data-late={row.date < today}>{formatDate(row.date)}</bdi>}{row.dossier && <> · <button type="button" className="link" onClick={() => onOpenCase(row.dossier)}>{caseRef(caseOf(row.dossier)) || row.dossier}</button></>}</small></span>
          </label>) : <Empty text="لا مهام مفتوحة."/>}
        </Panel>
        {(dueToday.length > 0 || late.length > 0) && <Panel title="الفواتير" action={<button className="dash-link" onClick={() => navigate('factures', 'overdue')}>عرض الكل ←</button>}>
          {[...dueToday.map(row => [row, false]), ...late.slice(0, 5).map(row => [row, true])].map(([row, overdue]) => <div key={row.id} className="dash-invoice">
            <span><bdi dir="ltr">{row.numero || row.id}</bdi> <small dir="auto">{row.client}</small></span>
            <span data-late={overdue}>{overdue ? 'متأخر' : 'مستحق اليوم'} · {money(balance(row))}</span>
          </div>)}
        </Panel>}
        <Panel title="النشاط الأخير">
          {activities.length ? activities.map(row => <div key={row.id} className="dash-activity"><span dir="auto">{row.text}</span>
            <small><bdi dir="ltr">{formatDate((row.at || '').slice(0, 10))}</bdi>{row.dossier && <> · <button className="link" onClick={() => onOpenCase(row.dossier)}>{caseRef(caseOf(row.dossier)) || row.dossier}</button></>}</small></div>) : <Empty/>}
        </Panel>
        <Panel title="المسدد من فواتير هذا الشهر">
          <strong className="dash-revenue">{money(collected)}</strong>
          {statuses.length > 0 && <div className="dash-chips">{statuses.map(([status, count]) => <span key={status} className="client-chip">{statusLabel(settings, status)} · {count}</span>)}</div>}
        </Panel>
      </div>
    </div>
  </div>;
}
