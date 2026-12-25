import { CalendarClock } from 'lucide-react';
import { APPOINTMENT, consultName } from './consultations.js';
import { formatDate } from './i18n.js';
import { whatsappNumber } from './whatsapp.js';

const when = row => new Intl.DateTimeFormat('ar-MA', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(row.date + 'T12:00:00Z'));

/** Rendez-vous du cabinet : استشارات de type « موعد », datées et non annulées. */
export const appointmentsOf = data => (data.consultations || []).filter(row => row.ctype === APPOINTMENT && row.date && row.statut !== 'annulee');

/**
 * Actions propres aux rendez-vous dans le calendrier fusionné « التقويم والمواعيد » : rappel WhatsApp au mandant
 * (rendez-vous à venir, numéro connu), modification et suppression.
 */
export function appointmentActions(data, today, firm, { onEdit, onDelete }) {
  const clientOf = row => data.clients.find(item => item.nom === row.client);
  const phoneOf = row => whatsappNumber(row.who === 'prospect' ? row.prospectPhone : clientOf(row)?.telephone);
  const reminder = row => {
    const phone = phoneOf(row);
    if (!phone || row.date < today) return null;
    const text = `السلام عليكم ${consultName(row)}، نذكركم بموعدكم يوم ${formatDate(row.date)} على الساعة ${row.heure || ''}. ${firm}`;
    return { label: 'تذكير واتساب', run: () => window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener') };
  };
  return row => [reminder(row), onEdit && { label: 'تعديل', run: () => onEdit(row) }, onDelete && { label: 'حذف', run: () => onDelete(row) }].filter(Boolean);
}

/** Liste des prochains rendez-vous, affichée à côté du calendrier. */
export function UpcomingAppointments({ data, today, onEdit }) {
  const upcoming = appointmentsOf(data).filter(row => row.date >= today).sort((a, b) => `${a.date}${a.heure || ''}`.localeCompare(`${b.date}${b.heure || ''}`)).slice(0, 8);
  return <section className="appt-upcoming"><h3><CalendarClock size={16}/> المواعيد المقبلة</h3>
    {upcoming.length ? upcoming.map(row => <button key={row.id} type="button" onClick={() => onEdit(row)}>
      <small>{when(row)}{row.heure && <> · <bdi dir="ltr">{row.heure}</bdi></>}</small>
      <b dir="auto">{row.objet || 'موعد'}</b><span dir="auto">{consultName(row)}</span>
    </button>) : <p className="dash-empty">لا مواعيد مقبلة.</p>}
  </section>;
}
