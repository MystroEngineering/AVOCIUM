import { useState } from 'react';
import { CalendarDays, Check, FilePen, List, PenLine, Pencil, Plus, Undo2 } from 'lucide-react';
import CalendarBoard from './CalendarBoard.jsx';
import { calendarTypes, officeEvents } from './calendarEvents.js';
import { formatDate } from './i18n.js';
import { isUrgent, relativeDay, writingGroups, writingItems } from './writing.js';

/**
 * « أجندة الكتابة » : les écrits à préparer (délai, réponse, mémoire…) d'après le résultat de la dernière audience
 * de chaque dossier, plus les mémoires saisis ; l'échéance est la prochaine audience. Vue liste ou calendrier.
 */
export default function Writing({ data, today, onOpenCase, onWritten, onDraft, onEditMemo, onAddMemo }) {
  const [tab, setTab] = useState('todo');
  const [view, setView] = useState(() => { try { return localStorage.getItem('avocium-writing-view') || 'list'; } catch { return 'list'; } });
  const choose = value => { setView(value); try { localStorage.setItem('avocium-writing-view', value); } catch {} };
  const items = writingItems(data, today);
  const groups = writingGroups(items, today);
  const rows = groups[tab];
  const caseOf = id => data.dossiers.find(row => row.id === id);

  return <div className="content writing-page">
    <div className="page-heading">
      <div><h1>أجندة الكتابة</h1><p>الملفات التي تتطلب مذكرة أو جوابا حسب نتيجة آخر جلسة، والمذكرات المسجلة. الأجل هو الجلسة المقبلة.</p></div>
      <div className="dossiers-actions">
        <div className="segmented" role="group" aria-label="طريقة العرض">
          <button type="button" aria-pressed={view === 'list'} onClick={() => choose('list')}><List size={15}/> قائمة</button>
          <button type="button" aria-pressed={view === 'calendar'} onClick={() => choose('calendar')}><CalendarDays size={15}/> تقويم</button>
        </div>
        <button className="primary" onClick={() => onAddMemo({})}><Plus size={18}/> مذكرة جديدة</button>
      </div>
    </div>

    {view === 'calendar' ? <CalendarBoard events={officeEvents(data, today, { onWritten })} types={calendarTypes} today={today}
      onOpenCase={onOpenCase} onAdd={date => onAddMemo({ echeance: date })} addLabel="مذكرة جديدة في هذا اليوم"/>
    : <>
      <nav className="dd-tabs" role="tablist" aria-label="حالة الكتابة">
        {[['todo', 'للكتابة'], ['late', 'جلسة فاتت'], ['done', 'تمت الكتابة']].map(([id, name]) => <button key={id} role="tab" aria-selected={tab === id}
          data-late={id === 'late' && groups.late.length > 0} onClick={() => setTab(id)}>{name}<span>{groups[id].length}</span></button>)}
      </nav>
      <section className="writing-list">
        {rows.length === 0 ? <p className="dash-empty"><PenLine size={18}/> {tab === 'done' ? 'لا توجد مذكرات مسجلة كمكتوبة.'
          : 'لا شيء للكتابة حاليا. تظهر الملفات هنا فور تسجيل نتيجة جلسة تتضمن مهلة أو جوابا أو مذكرة، أو عند إضافة مذكرة بأجل.'}</p>
        : rows.map(row => { const dossier = caseOf(row.dossier); const urgent = isUrgent(row, today); return <article key={row.key} className="writing-item" data-urgent={urgent}>
          <div className="writing-main">
            <div className="writing-when">{row.writtenAt ? <><Check size={15}/> تمت الكتابة{row.deadline ? ` · الأجل ${formatDate(row.deadline)}` : ''}</>
              : row.deadline ? <>{row.source === 'memo' ? 'الأجل' : 'تودع قبل جلسة'} {formatDate(row.deadline)}{row.time && <> · <bdi dir="ltr">{row.time}</bdi></>} · {relativeDay(today, row.deadline)}</>
              : 'الجلسة المقبلة غير مدرجة'}</div>
            <p dir="auto">{row.text}</p>
            <div className="writing-meta">
              {row.dossier && <button className="link" onClick={() => onOpenCase(row.dossier)}><bdi dir="ltr">{dossier?.reference || dossier?.code || row.dossier}</bdi>{dossier?.client ? ` · ${dossier.client}` : ''}</button>}
              {row.court && <span dir="auto">{row.court}</span>}
              <span className="writing-source" data-source={row.source}>{row.source === 'memo' ? row.label : `قرار جلسة ${formatDate(row.decided)}${row.label ? ` · ${row.label}` : ''}`}</span>
            </div>
          </div>
          <div className="writing-actions">
            {row.source === 'hearing' && !row.writtenAt && <button className="outline" onClick={() => onDraft(row)} title="إنشاء مذكرة في «المذكرات» مرتبطة بهذا القرار"><FilePen size={15}/> تحرير مذكرة</button>}
            {row.source === 'memo' && <button className="icon-button" aria-label="تعديل المذكرة" onClick={() => onEditMemo(row.memo)}><Pencil size={15}/></button>}
            {row.writtenAt
              ? <button className="outline" onClick={() => onWritten(row, false)}><Undo2 size={15}/> إرجاع إلى «للكتابة»</button>
              : <button className="primary" onClick={() => onWritten(row, true)}><Check size={15}/> تمت الكتابة</button>}
          </div>
        </article>; })}
      </section>
      {tab !== 'done' && rows.some(row => row.source === 'hearing') && <p className="writing-hint">اقرؤوا القرار: قد تكون المهلة ممنوحة للطرف الآخر.</p>}
    </>}
  </div>;
}
