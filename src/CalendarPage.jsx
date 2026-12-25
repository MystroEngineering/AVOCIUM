import { useState } from 'react';
import { CalendarClock, ListOrdered, Plus, X } from 'lucide-react';
import CalendarBoard from './CalendarBoard.jsx';
import { calendarTypes, officeEvents } from './calendarEvents.js';
import { appointmentActions, appointmentsOf, UpcomingAppointments } from './Appointments.jsx';

export const quickKinds = [['meeting', 'موعد'], ['hearing', 'جلسة'], ['task', 'مهمة'], ['writing', 'مذكرة']];
const views = [['month', 'شهر'], ['week', 'أسبوع'], ['day', 'يوم'], ['agenda', 'أجندة']];

/**
 * Page « التقويم والمواعيد » (fusion de l'ancien calendrier et de la page des rendez-vous) : tout l'agenda du cabinet,
 * les prochains rendez-vous à côté, le rappel WhatsApp au mandant et l'ajout rapide d'un événement ou d'un rendez-vous.
 */
export default function CalendarPage({ data, today, firm, onOpenCase, onEdit, onWritten, onCreate, onCauseList, onAddAppointment, onEditAppointment, onDeleteAppointment }) {
  const [adding, setAdding] = useState(null);
  const actionsOf = appointmentActions(data, today, firm, { onEdit: onEditAppointment, onDelete: onDeleteAppointment });
  const appointments = new Map(appointmentsOf(data).map(row => [`con-${row.id}`, row]));
  // Les rendez-vous gardent leurs actions propres (rappel WhatsApp, modification, suppression).
  const events = officeEvents(data, today, { onWritten, onEdit }).map(row => appointments.has(row.id)
    ? { ...row, sub: row.sub || (appointments.get(row.id).duree ? `المدة: ${appointments.get(row.id).duree} دقيقة` : ''), actions: actionsOf(appointments.get(row.id)) }
    : row);
  return <div className="content calendar-page">
    <div className="page-heading">
      <div><h1>التقويم والمواعيد</h1><p>الجلسات والآجال والمذكرات والمهام والمواعيد في مكان واحد.</p></div>
      <div className="dossiers-actions">
        <button className="outline" onClick={() => onCauseList(today)}><ListOrdered size={16}/> جدول الجلسات</button>
        <button className="outline" onClick={() => onAddAppointment({ date: today })}><CalendarClock size={16}/> موعد جديد</button>
        <button className="primary" onClick={() => setAdding({ date: today })}><Plus size={18}/> إضافة حدث</button>
      </div>
    </div>
    <CalendarBoard events={events} types={calendarTypes} today={today} views={views} onOpenCase={onOpenCase}
      onAdd={date => setAdding({ date })} addLabel="إضافة حدث في هذا اليوم"
      dayAction={{ label: 'جدول الجلسات لهذا اليوم', icon: <ListOrdered size={16}/>, run: onCauseList }}
      aside={<UpcomingAppointments data={data} today={today} onEdit={onEditAppointment}/>}/>
    {adding && <QuickEvent initial={adding} data={data} onClose={() => setAdding(null)} onSave={values => { onCreate(values); setAdding(null); }}/>}
  </div>;
}

/** « إضافة إلى التقويم » : titre, type, date, heure, dossier et lieu ; la جلسة s'ouvre ensuite dans son formulaire complet. */
function QuickEvent({ initial, data, onClose, onSave }) {
  const [form, setForm] = useState({ title: '', kind: 'meeting', date: initial.date, time: '10:00', dossier: '', where: '', who: '', ...initial });
  const [tried, setTried] = useState(false);
  const set = key => event => setForm({ ...form, [key]: event.target.value });
  const missing = { title: !form.title.trim(), date: !form.date, dossier: form.kind === 'hearing' && !form.dossier };
  const submit = event => {
    event.preventDefault();
    setTried(true);
    if (Object.values(missing).some(Boolean)) return;
    onSave({ ...form, title: form.title.trim() });
  };
  const error = key => tried && missing[key];
  return <div className="modal-backdrop" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <form className="modal quick-event" role="dialog" aria-modal="true" aria-labelledby="quick-event-title" onSubmit={submit} noValidate>
      <div className="modal-head"><h2 id="quick-event-title">إضافة إلى التقويم</h2><button className="icon-button" type="button" aria-label="إغلاق" onClick={onClose}><X size={18}/></button></div>
      <div className="form-grid">
        <label className="wide"><span>العنوان</span><input autoFocus required maxLength={100} value={form.title} onChange={set('title')} placeholder="لقاء مع الموكل" aria-invalid={error('title')}/>
          {error('title') && <small className="field-error">أدخل عنوانا.</small>}</label>
        <label><span>النوع</span><select value={form.kind} onChange={set('kind')}>{quickKinds.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label>
        <label><span>المكلف</span><input value={form.who} onChange={set('who')} placeholder="اختياري"/></label>
        <label><span>التاريخ</span><input type="date" required value={form.date} onChange={set('date')} aria-invalid={error('date')}/>
          {error('date') && <small className="field-error">اختر تاريخا.</small>}</label>
        <label><span>{form.kind === 'writing' ? 'الساعة (غير مستعملة للمذكرة)' : 'الساعة'}</span><input type="time" value={form.time} onChange={set('time')} disabled={form.kind === 'writing'}/></label>
        <label className="wide"><span>الملف {form.kind === 'hearing' ? '' : '(اختياري)'}</span>
          <select value={form.dossier} onChange={set('dossier')} aria-invalid={error('dossier')}><option value="">بدون ملف</option>
            {data.dossiers.map(row => <option key={row.id} value={row.id}>{[row.reference || row.code || row.id, row.client, row.objet].filter(Boolean).join(' — ')}</option>)}</select>
          {error('dossier') && <small className="field-error">الجلسة مرتبطة بملف: اختر الملف.</small>}</label>
        <label className="wide"><span>{form.kind === 'hearing' ? 'المحكمة (اختياري)' : 'المكان (اختياري)'}</span><input maxLength={80} value={form.where} onChange={set('where')} placeholder={form.kind === 'hearing' ? 'محكمة الملف إن تُرك فارغا' : 'قاعة الاجتماعات'}/></label>
      </div>
      {form.kind === 'hearing' && <p className="form-note">سيُفتح بعد ذلك نموذج الجلسة الكامل لإتمام البيانات.</p>}
      <div className="modal-actions"><button className="outline" type="button" onClick={onClose}>إلغاء</button><button className="primary" type="submit">إضافة</button></div>
    </form>
  </div>;
}
