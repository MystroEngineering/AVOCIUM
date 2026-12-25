import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, FolderOpen, Plus, X } from 'lucide-react';
import { addDays } from './office.js';
import { formatDate } from './i18n.js';

const at = day => new Date(day + 'T12:00:00Z');
const fmt = options => day => new Intl.DateTimeFormat('ar-MA', { ...options, timeZone: 'UTC' }).format(at(day));
const monthTitle = fmt({ month: 'long', year: 'numeric' });
const dayTitle = fmt({ day: 'numeric', month: 'long', year: 'numeric' });
const dayMonth = fmt({ day: 'numeric', month: 'long' });
const weekday = fmt({ weekday: 'long' });
const weekdays = [['الإثنين', 'ن'], ['الثلاثاء', 'ث'], ['الأربعاء', 'ر'], ['الخميس', 'خ'], ['الجمعة', 'ج'], ['السبت', 'س'], ['الأحد', 'ح']];
const byTime = (a, b) => `${a.date}${a.time || '99'}`.localeCompare(`${b.date}${b.time || '99'}`);
const mondayOf = day => addDays(day, -((at(day).getUTCDay() + 6) % 7));
export const defaultViews = [['month', 'شهر'], ['week', 'أسبوع'], ['agenda', 'أجندة']];

/**
 * Calendrier du cabinet, sur le modèle de CaseDesk : mois (semaine du lundi au dimanche), semaine ou agenda,
 * filtres par catégorie, panneau du jour choisi et fiche de l'événement.
 * events : [{ id, type, date, time, title, sub, where, note, caseId, actions: [{ label, run }] }]
 * types : [[id, libellé]] dans l'ordre des pastilles ; chaque type a sa couleur (.ev-<id>).
 */
export default function CalendarBoard({ events, types, today, onOpenCase, onAdd, addLabel = 'إضافة', dayAction, initialDay, initialView = 'month', views = defaultViews, aside }) {
  const [selected, setSelected] = useState(initialDay || today);
  const [month, setMonth] = useState((initialDay || today).slice(0, 7));
  const [view, setView] = useState(initialView);
  const [hidden, setHidden] = useState(() => new Set());
  const [open, setOpen] = useState(null);
  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (event.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [open]);

  const shown = events.filter(row => row.date && !hidden.has(row.type)).sort(byTime);
  const ofDay = date => shown.filter(row => row.date === date);
  const first = month + '-01';
  const start = mondayOf(first);
  const weeks = Array.from({ length: 6 }, (_, week) => Array.from({ length: 7 }, (_, index) => addDays(start, week * 7 + index)));
  if (weeks[5][0].slice(0, 7) !== month) weeks.pop();
  const weekStart = mondayOf(selected);
  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
  const pick = date => { setSelected(date); if (date.slice(0, 7) !== month) setMonth(date.slice(0, 7)); };
  const move = step => {
    if (view === 'week' || view === 'day') return pick(addDays(selected, (view === 'week' ? 7 : 1) * step));
    const date = at(first); date.setUTCMonth(date.getUTCMonth() + step);
    const next = date.toISOString().slice(0, 7);
    setMonth(next);
    setSelected(today.slice(0, 7) === next ? today : next + '-01');
  };
  const goToday = () => { setMonth(today.slice(0, 7)); setSelected(today); };
  const toggle = id => setHidden(previous => { const next = new Set(previous); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const typeName = id => types.find(([key]) => key === id)?.[1] || '';
  const inRange = view === 'day' ? row => row.date === selected : view === 'week' ? row => row.date >= weekDays[0] && row.date <= weekDays[6] : row => row.date?.slice(0, 7) === month;
  const agendaDays = [...new Set(shown.filter(row => row.date.slice(0, 7) === month).map(row => row.date))];
  const dayEvents = ofDay(selected);
  const title = view === 'day' ? `${weekday(selected)} ${dayTitle(selected)}` : view === 'week' ? `${dayMonth(weekDays[0])} – ${dayTitle(weekDays[6])}` : monthTitle(first);
  const unit = view === 'day' ? 'اليوم' : view === 'week' ? 'الأسبوع' : 'الشهر';

  const Chip = ({ row, wide }) => <button type="button" className={`ev ev-${row.type}${wide ? ' ev-row' : ''}`} onClick={event => { event.stopPropagation(); setOpen(row); }} title={[row.time, row.title].filter(Boolean).join(' · ')}>
    {row.time && <bdi className="mono" dir="ltr">{row.time}</bdi>} {row.title}
  </button>;
  const cell = (date, index, max, outside) => {
    const list = ofDay(date);
    const cls = ['cal-cell', outside && 'is-out', index >= 5 && 'is-wkend', date === today && 'is-today', date === selected && 'is-sel'].filter(Boolean).join(' ');
    return <div key={date} className={cls} role="gridcell" aria-selected={date === selected} onClick={() => pick(date)}>
      <button type="button" className="cal-day-btn" aria-label={`${weekday(date)} ${dayTitle(date)}${list.length ? ` — ${list.length}` : ''}`} onClick={event => { event.stopPropagation(); pick(date); }}>{Number(date.slice(8))}</button>
      <div className="cal-evs">
        {list.slice(0, max).map(row => <Chip key={row.id} row={row} wide={max > 3}/>)}
        {list.length > max && <button type="button" className="ev-more" onClick={event => { event.stopPropagation(); pick(date); }}>+{list.length - max} أخرى</button>}
      </div>
      {list.length > 0 && <div className="cal-dots" aria-hidden="true">{[...new Set(list.map(row => row.type))].slice(0, 4).map(type => <i key={type} className={`ev-${type}`}/>)}</div>}
    </div>;
  };
  const actions = open ? open.actions || (open.action ? [open.action] : []) : [];

  return <div className="cal-layout">
    <section className="cal-main" aria-label="التقويم">
      <div className="cal-bar">
        <div className="cal-nav">
          <button className="icon-button" type="button" aria-label={`${unit} السابق`} onClick={() => move(-1)}><ChevronRight size={17}/></button>
          <button className="icon-button" type="button" aria-label={`${unit} التالي`} onClick={() => move(1)}><ChevronLeft size={17}/></button>
          <h2 className="cal-title" aria-live="polite">{title}</h2>
        </div>
        <div className="cal-nav">
          <button className="outline small" type="button" onClick={goToday}>اليوم</button>
          {views.length > 1 && <div className="segmented" role="group" aria-label="طريقة العرض">
            {views.map(([id, name]) => <button key={id} type="button" aria-pressed={view === id} onClick={() => setView(id)}>{name}</button>)}
          </div>}
        </div>
      </div>
      {types.length > 1 && <div className="cal-chips" role="group" aria-label="إظهار">
        {types.map(([id, name]) => <button key={id} type="button" className={`ev-chip ev-${id}`} aria-pressed={!hidden.has(id)} onClick={() => toggle(id)}>
          <i aria-hidden="true"/>{name}<small>{events.filter(row => row.type === id && inRange(row)).length}</small></button>)}
      </div>}

      {view === 'day' ? <div className="cal-agenda cal-dayview">
        {dayEvents.length ? dayEvents.map(row => <Chip key={row.id} row={row} wide/>) : <p className="dash-empty">لا شيء مبرمج في هذا اليوم.</p>}
      </div>
      : view === 'agenda' ? <div className="cal-agenda">
        {agendaDays.length ? agendaDays.map(date => <div key={date} className="ag-day">
          <h3><span className={date === today ? 'ag-today' : ''}>{weekday(date)}</span> {dayTitle(date)}</h3>
          {ofDay(date).map(row => <Chip key={row.id} row={row} wide/>)}
        </div>) : <p className="dash-empty">لا شيء في هذا الشهر.</p>}
      </div>
      : <div className={`cal-grid${view === 'week' ? ' is-week' : ''}`} role="grid" aria-label={title}>
        <div className="cal-row cal-head" role="row">{weekdays.map(([name, short], index) => <div key={name} role="columnheader">
          <span className="wd-long">{name}</span><span className="wd-short" aria-hidden="true">{short}</span>
          {view === 'week' && <bdi className="wd-date" dir="ltr">{formatDate(weekDays[index]).slice(0, 5)}</bdi>}</div>)}</div>
        {view === 'week'
          ? <div className="cal-row" role="row">{weekDays.map((date, index) => cell(date, index, 12, false))}</div>
          : weeks.map(week => <div key={week[0]} className="cal-row" role="row">{week.map((date, index) => cell(date, index, 3, date.slice(0, 7) !== month))}</div>)}
      </div>}
    </section>

    <aside className="cal-day" aria-label="اليوم المختار">
      <div className="cal-day-head">
        <div><span className="eyebrow">{selected === today ? 'اليوم · ' : ''}{weekday(selected)}</span><h2>{dayTitle(selected)}</h2></div>
        {onAdd && <button className="icon-button" type="button" aria-label={addLabel} title={addLabel} onClick={() => onAdd(selected)}><Plus size={18}/></button>}
      </div>
      {dayEvents.length ? <ul className="day-list">{dayEvents.map(row => <li key={row.id}>
        <button type="button" className={`day-ev ev-${row.type}`} onClick={() => setOpen(row)}>
          <span className="day-time mono" dir="ltr">{row.time || '—'}</span>
          <span><b dir="auto">{row.title}</b>{(row.sub || row.where) && <small dir="auto">{row.sub || row.where}</small>}<small className="day-kind">{typeName(row.type)}</small></span>
        </button></li>)}</ul>
        : <p className="dash-empty">لا شيء مبرمج في هذا اليوم.</p>}
      {aside}
      {dayAction && <button className="outline cal-day-action" type="button" onClick={() => dayAction.run(selected)}>{dayAction.icon}{dayAction.label}</button>}
    </aside>

    {open && <div className="modal-backdrop" dir="rtl" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(null); }}>
      <div className="modal cal-event" role="dialog" aria-modal="true" aria-labelledby="cal-event-title">
        <div className="modal-head"><div><span className={`eyebrow ev-kind ev-${open.type}`}><i aria-hidden="true"/>{typeName(open.type)}</span><h2 id="cal-event-title" dir="auto">{open.title}</h2></div>
          <button className="icon-button" type="button" aria-label="إغلاق" onClick={() => setOpen(null)}><X size={18}/></button></div>
        <dl className="kv">
          <div><dt>الموعد</dt><dd>{weekday(open.date)} {formatDate(open.date)}{open.time && <> · <bdi dir="ltr">{open.time}</bdi></>}</dd></div>
          {open.where && <div><dt>المكان</dt><dd dir="auto">{open.where}</dd></div>}
          {open.who && <div><dt>المكلف</dt><dd dir="auto">{open.who}</dd></div>}
          {open.sub && <div><dt>التفاصيل</dt><dd dir="auto">{open.sub}</dd></div>}
          {open.note && <div><dt>ملاحظات</dt><dd dir="auto">{open.note}</dd></div>}
        </dl>
        <div className="modal-actions">
          {open.caseId && onOpenCase && <button className="outline cal-open-case" type="button" onClick={() => { setOpen(null); onOpenCase(open.caseId); }}><FolderOpen size={16}/> فتح الملف</button>}
          {actions.map(action => <button key={action.label} className="outline" type="button" onClick={() => { setOpen(null); action.run(); }}>{action.label}</button>)}
          <button className="primary" type="button" onClick={() => setOpen(null)}>تم</button>
        </div>
      </div>
    </div>}
  </div>;
}
