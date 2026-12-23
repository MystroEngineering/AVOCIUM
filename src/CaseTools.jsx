import { useState } from 'react';
import { ClipboardPaste, ListPlus, Upload } from 'lucide-react';
import { analyserTexteMahakim, normaliserReference } from './mahakim.js';
import { procedures } from './procedures.js';
import { addDays, dateToday, taskStates } from './office.js';
import { formatDate, t } from './i18n.js';

/** Colle le résultat copié depuis mahakim.ma, montre ce qui est nouveau, puis importe après confirmation. */
export function MahakimImport({ dossier, audiences, onImport }) {
  const [text, setText] = useState(null);
  const [wrong, setWrong] = useState(false);
  if (text === null) return <button className="outline" onClick={() => setText('')}><ClipboardPaste size={15}/> {t('لصق نتيجة محاكم', 'Coller un résultat mahakim')}</button>;
  const found = text.trim() ? analyserTexteMahakim(text) : null;
  const today = dateToday();
  const known = new Set((dossier.etapes || []).map(row => row.date + '|' + row.texte));
  const steps = (found?.elements || []).filter(row => row.type !== 'AUDIENCE' && !known.has(row.date + '|' + row.libelle));
  const hearings = (found?.elements || []).filter(row => row.type === 'AUDIENCE' && row.date >= today && !audiences.some(item => item.date === row.date && item.statut !== 'Annulée'));
  const different = found?.reference && dossier.reference && found.reference !== normaliserReference(dossier.reference);
  function confirm() {
    onImport(steps.map(row => ({ id: crypto.randomUUID(), date: row.date, texte: row.libelle, source: 'mahakim' })),
      hearings.map(row => ({ id: 'AUD-' + crypto.randomUUID(), dossier: dossier.id, date: row.date, heure: row.heure || '', objet: 'جلسة', hearingType: 'جلسة', tribunal: dossier.tribunal || '', responsable: dossier.responsable || '', statut: 'Programmée' })));
    setText(null); setWrong(false);
  }
  return <div className="paste-box"><label className="field">{t('ألصق نص النتيجة كاملا', 'Collez ici tout le texte du résultat')}<textarea dir="auto" rows="6" autoFocus value={text} onChange={event => { setText(event.target.value); setWrong(false); }} placeholder={t('على محاكم: Ctrl+A ثم Ctrl+C، وهنا: Ctrl+V', 'Sur mahakim.ma : Ctrl+A puis Ctrl+C. Ici : Ctrl+V')}/></label>
    <small>{t('يحلَّل النص داخل متصفحك ولا يُحفظ.', 'Le texte est lu dans votre navigateur et n’est pas conservé.')}</small>
    {different && <label className="conflict check"><input type="checkbox" checked={wrong} onChange={event => setWrong(event.target.checked)}/><span>{t(`الرقم في النص (${found.reference}) يخالف رقم الملف. أؤكد الاستيراد رغم ذلك.`, `Le numéro du texte (${found.reference}) n’est pas celui du dossier. Importer quand même.`)}</span></label>}
    {found?.avertissements.map(row => <p className="conflict" key={row} dir="auto">{row}</p>)}
    {found && <ul className="paste-found">{hearings.map(row => <li key={row.cle}><b>{t('جلسة')}</b> {formatDate(row.date)} {row.heure}</li>)}{steps.map(row => <li key={row.cle}><time>{formatDate(row.date)}</time> <span dir="auto">{row.libelle}</span></li>)}{!steps.length && !hearings.length && <li>{t('لا جديد في هذا النص.', 'Rien de nouveau dans ce texte.')}</li>}</ul>}
    <div className="office-actions"><button className="primary" disabled={!(steps.length + hearings.length) || (different && !wrong)} onClick={confirm}>{t('استيراد', 'Importer')} ({steps.length + hearings.length})</button><button className="outline" onClick={() => setText(null)}>{t('إلغاء')}</button></div></div>;
}

export function ProcedurePicker({ dossier, onAdd }) {
  const [id, setId] = useState('');
  return <form className="step-form" onSubmit={event => {
    event.preventDefault();
    const steps = procedures.find(row => row[0] === id)?.[2] || [], today = dateToday();
    onAdd(steps.map(([ar, fr, days]) => ({ id: 'TSK-' + crypto.randomUUID(), objet: t(ar, fr), dossier: dossier.id, date: addDays(today, days), statut: taskStates[0], notes: '' })));
    setId('');
  }}><select required aria-label={t('مسطرة نموذجية', 'Procédure type')} value={id} onChange={event => setId(event.target.value)}><option value="">{t('اختر مسطرة نموذجية…', 'Choisir une procédure type…')}</option>{procedures.map(([key, name, steps]) => <option key={key} value={key}>{name} ({steps.length})</option>)}</select>
    <button className="outline"><ListPlus size={15}/> {t('إنشاء المهام', 'Créer les tâches')}</button></form>;
}

export function parseCsv(text) {
  const clean = text.replace(/^\uFEFF/, ''), first = clean.split(/\r?\n/, 1)[0];
  const separator = [';', '\t', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0];
  const rows = [[]];
  let cell = '', quoted = false;
  for (let at = 0; at < clean.length; at++) {
    const char = clean[at];
    if (quoted) { if (char === '"' && clean[at + 1] === '"') { cell += '"'; at++; } else if (char === '"') quoted = false; else cell += char; }
    else if (char === '"' && !cell) quoted = true;
    else if (char === separator) { rows.at(-1).push(cell); cell = ''; }
    else if (char === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]); }
    else if (char !== '\r') cell += char;
  }
  rows.at(-1).push(cell);
  return rows.map(row => row.map(value => value.trim())).filter(row => row.some(Boolean));
}
const headers = { objet: ['objet', 'الموضوع', 'موضوع الملف', 'intitulé'], client: ['client', 'الموكل'], telephone: ['téléphone', 'telephone', 'الهاتف'], reference: ['référence', 'reference', 'numéro', 'n° au tribunal', 'رقم الملف', 'مرجع المحكمة'], tribunal: ['juridiction', 'tribunal', 'المحكمة'], adverse: ['partie adverse', 'adverse', 'الطرف الخصم', 'الخصم'], responsable: ['avocat responsable', 'المحامي المسؤول'], description: ['description', 'وصف الملف'] };
export function readCases(text, data) {
  const [head = [], ...rows] = parseCsv(text);
  const position = Object.fromEntries(Object.entries(headers).map(([key, names]) => [key, head.findIndex(name => names.includes(name.toLowerCase()))]));
  if (position.objet < 0 || position.client < 0) return { problem: true, cases: [], skipped: 0 };
  const seen = new Set(data.dossiers.map(row => normaliserReference(row.reference)).filter(Boolean));
  let skipped = 0;
  const cases = [];
  for (const row of rows.slice(0, 2000)) {
    const value = Object.fromEntries(Object.entries(position).map(([key, at]) => [key, at < 0 ? '' : row[at] || '']));
    const reference = normaliserReference(value.reference);
    if (!value.objet || !value.client || (reference && seen.has(reference))) { skipped++; continue; }
    if (reference) seen.add(reference);
    cases.push(value);
  }
  return { cases, skipped: skipped + Math.max(0, rows.length - 2000) };
}
export function CaseImport({ data, onImport }) {
  const [found, setFound] = useState(null);
  return <div className="import-box"><h2>{t('استيراد الملفات', 'Importer des dossiers')}</h2><p>{t('ملف CSV بعمودين إلزاميين: الموضوع والموكل. أعمدة اختيارية: رقم الملف، المحكمة، الخصم، الهاتف.', 'Fichier CSV avec deux colonnes obligatoires : Objet et Client. Facultatives : Référence, Juridiction, Partie adverse, Téléphone.')}</p>
    <label className="outline"><Upload size={15}/> {t('اختيار ملف CSV', 'Choisir un fichier CSV')}<input className="visually-hidden" type="file" accept=".csv,text/csv" onChange={async event => { const file = event.target.files[0]; event.target.value = ''; if (file) setFound(readCases(await file.text(), data)); }}/></label>
    {found && (found.problem ? <p className="conflict">{t('لم يتم العثور على عمودي الموضوع والموكل.', 'Les colonnes Objet et Client sont introuvables.')}</p> : <p role="status">{t(`${found.cases.length} ملف للاستيراد، ${found.skipped} متجاهل (مكرر أو ناقص).`, `${found.cases.length} dossier(s) à importer, ${found.skipped} ignoré(s) (doublon ou ligne incomplète).`)} <button className="primary" disabled={!found.cases.length} onClick={() => { onImport(found.cases); setFound(null); }}>{t('استيراد', 'Importer')}</button></p>)}</div>;
}
