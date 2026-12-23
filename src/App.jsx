import Templates from './Templates.jsx';
import Agenda, { reminders, ruleName, WhatsAppButton } from './Agenda.jsx';
import CaseView, { ConflictNotice, degrees } from './CaseView.jsx';
import { MessagesPage } from './Messages.jsx';
import NotePrint from './NotePrint.jsx';
import Assistant from './Assistant.jsx';
import { Billing, TwoFactor } from './Account.jsx';
import { CaseImport } from './CaseTools.jsx';
import { Help } from './Landing.jsx';
import { PortalAdmin, roleNames, Team } from './Admin.jsx';
import ClientView, { ClientCards, plural } from './ClientView.jsx';
import { Notifications, Password, QuickActions, QuickSearch, ThemeButton } from './Topbar.jsx';
import { courtGroups } from './courts.js';
import { computeDeadline, RULES } from './deadlines.js';
import { findConflicts } from './conflicts.js';
import { level, moduleOf } from './permissions.js';
import { dir, formatDate, lang, locale, setLanguage, t } from './i18n.js';
import { templateSeeds } from './templates.js';
import { Board, Calendar, Finance, InvoiceLines, PaymentLines } from './OfficeViews.jsx';
import { addDays, amount, courtSeeds, courtTypes, documentTypes, hearingTypes, invoiceStates, invoiceTotals, isOverdue, memoTypes, newLine, taskStates } from './office.js';
import Dossiers, { labels as caseLabels } from './Dossiers.jsx';
import { Fragment, useEffect, useState } from 'react';
import Analytics from './Analytics.jsx';
import { downloadCsv, money } from './locale.js';
import { Scale, LayoutDashboard, FolderOpen, Users, CalendarDays, Files, Receipt, Settings, Search, Plus, Eye, Send, Landmark, ClipboardList, FileText, Menu, X, CalendarCheck, Hourglass, Handshake, CalendarClock, Contact, PenLine, CreditCard, LifeBuoy, MessagesSquare, KeyRound, Sparkles, UserCog, LogOut, Trash2, Pencil, Save, Download } from 'lucide-react';

export const initial={
  settings: [{ id: 'cabinet', nom: 'مكتب المحاماة' }], delais: [], consultations: [], rdv: [], pros: [],
  courts: courtSeeds, memos: [], tasks: [], expenses: [], templates: templateSeeds,
  clients:[{id:'CLI-001',nom:'شركة الأطلس',type:'Personne morale',telephone:'0522 45 67 89',email:'contact@atlas.example',ville:'الدار البيضاء',dateCreation:'2026-09-01'},{id:'CLI-002',nom:'أحمد المنصوري',type:'Personne physique',telephone:'0612 34 56 78',email:'ahmed@example.com',ville:'مكناس',dateCreation:'2026-08-01'},{id:'CLI-003',nom:'فاطمة بنعلي',type:'Personne physique',telephone:'0661 22 33 44',email:'fatima@example.com',ville:'الرباط',dateCreation:'2026-10-01'},{id:'CLI-004',nom:'شركة الأمل',type:'Personne morale',telephone:'0537 88 55 22',email:'admin@alamal.example',ville:'فاس',dateCreation:'2026-05-20'}],
  dossiers:[{id:'DOS-2026-001',objet:'نزاع تجاري – تحصيل مستحقات',client:'شركة الأطلس',type:'Commercial',tribunal:'المحكمة التجارية بالدار البيضاء',responsable:'الأستاذ كريم العلوي',statut:'En cours',ouverture:'2026-09-12',prochaine:'2026-11-24',reference:'2026/8201/1542'},{id:'DOS-2026-002',objet:'نزاع عقاري',client:'أحمد المنصوري',type:'Civil',tribunal:'المحكمة الابتدائية بمكناس',responsable:'الأستاذة سلمى الإدريسي',statut:'Audience prévue',ouverture:'2026-08-06',prochaine:'2026-11-26',reference:'2026/1101/329'},{id:'DOS-2026-003',objet:'طلاق ونفقة',client:'فاطمة بنعلي',type:'Famille',tribunal:'محكمة الأسرة بالرباط',responsable:'الأستاذ كريم العلوي',statut:'En cours',ouverture:'2026-10-01',prochaine:'2026-12-02',reference:'2026/1502/581'},{id:'DOS-2026-004',objet:'إنهاء عقد العمل',client:'شركة الأمل',type:'Social',tribunal:'المحكمة الابتدائية بفاس',responsable:'الأستاذة سلمى الإدريسي',statut:'Clôturé',ouverture:'2026-05-20',prochaine:'',reference:'2026/1301/218'}],
  audiences:[{id:'AUD-001',date:'2026-11-24',heure:'09:30',dossier:'DOS-2026-001',objet:'جلسة إعداد القضية',tribunal:'المحكمة التجارية بالدار البيضاء',statut:'Programmée'},{id:'AUD-002',date:'2026-11-26',heure:'11:00',dossier:'DOS-2026-002',objet:'جلسة المرافعة',tribunal:'المحكمة الابتدائية بمكناس',statut:'Programmée'},{id:'AUD-003',date:'2026-12-02',heure:'10:00',dossier:'DOS-2026-003',objet:'جلسة الصلح',tribunal:'محكمة الأسرة بالرباط',statut:'Programmée'}],
  documents:[{id:'DOC-001',nom:'دعوى أداء.pdf',dossier:'DOS-2026-001',categorie:'Acte juridique',date:'2026-10-10'},{id:'DOC-002',nom:'عقد بيع.pdf',dossier:'DOS-2026-002',categorie:'Pièce justificative',date:'2026-09-18'},{id:'DOC-003',nom:'مذكرة الدفاع.pdf',dossier:'DOS-2026-003',categorie:'Conclusions',date:'2026-11-06'}],
  factures:[{id:'FAC-2026-001',client:'شركة الأطلس',dossier:'DOS-2026-001',montant:8500,paye:5000,date:'2026-10-15',echeance:'2026-11-01'},{id:'FAC-2026-002',client:'أحمد المنصوري',dossier:'DOS-2026-002',montant:6000,paye:6000,date:'2026-10-22'},{id:'FAC-2026-003',client:'فاطمة بنعلي',dossier:'DOS-2026-003',montant:4500,paye:1000,date:'2026-11-05',echeance:'2026-12-05'}]
};
const nav = [['dashboard', LayoutDashboard], ['agenda', CalendarCheck], ['clients', Users, t('مساحة العمل', 'Espace de travail')], ['dossiers', FolderOpen], ['consultations', Handshake], ['audiences', CalendarDays], ['delais', Hourglass], ['memos', PenLine], ['tasks', ClipboardList], ['rdv', CalendarClock], ['factures', Receipt], ['expenses', Receipt], ['documents', Files], ['templates', FileText], ['pros', Contact], ['courts', Landmark], ['messages', MessagesSquare, t('المكتب', 'Cabinet')], ['portal', KeyRound], ['assistant', Sparkles], ['team', UserCog], ['billing', CreditCard], ['settings', Settings], ['help', LifeBuoy]];
const fields={dossiers:[['objet','Intitulé du dossier'],['description','Description','textarea'],['client','Client','client'],['type','Type de dossier','select',['Civil','Pénal','Commercial','Social','Famille','Administratif','Autre']],['tribunal','Juridiction'],['responsable','Avocat responsable'],['reference','Référence tribunal'],['statut','Statut','select',['En cours','Audience prévue','En attente','Clôturé','Archivé']],['ouverture','Date d’ouverture','date'],['prochaine','Prochaine audience','date']],clients:[['nom','Nom / raison sociale'],['type','Type','select',['Personne physique','Personne morale']],['telephone','Téléphone'],['email','Adresse e-mail','email'],['ville','Ville']],audiences:[['dossier','Dossier','dossier'],['date','Date','date'],['heure','Heure','time'],['objet','Objet de l’audience'],['tribunal','Juridiction'],['statut','Statut','select',['Programmée','Reportée','Tenue','Annulée']]],documents:[['nom','Nom du document'],['dossier','Dossier','dossier'],['categorie','Catégorie','select',['Acte juridique','Pièce justificative','Conclusions','Correspondance','Autre']],['date','Date','date']],factures:[['client','Client','client'],['dossier','Dossier','dossier'],['montant','Montant (MAD)','number'],['paye','Montant réglé (MAD)','number'],['date','Date de facturation','date'],['echeance','Date d’échéance','date']]};
const columns={dossiers:[['id','Référence'],['objet','Objet'],['client','Client'],['type','Nature'],['statut','Statut'],['prochaine','Prochaine audience']],clients:[['id','Référence'],['nom','Client'],['type','Type'],['telephone','Téléphone'],['ville','Ville']],audiences:[['date','Date'],['heure','Heure'],['dossier','Dossier'],['objet','Objet'],['statut','Statut']],documents:[['nom','Document'],['dossier','Dossier'],['categorie','Catégorie'],['date','Date']],factures:[['id','Facture'],['client','Client'],['montant','Montant'],['paye','Réglé'],['reste','Solde']]};
const expenseCategories = ['رسوم التسجيل', 'أتعاب الخبير', 'الطابع القضائي', 'مصاريف التنقل', 'أخرى'];
Object.assign(fields, {
  expenses: [['dossier', '', 'dossier'], ['categorie', '', 'select', expenseCategories], ['description', '', 'textarea'], ['montant', '', 'number'], ['supplier'], ['date', '', 'date']],
  courts: [['nom'], ['type', '', 'select', courtTypes], ['ville'], ['adresse'], ['telephone', '', 'tel'], ['email', '', 'email']],
  memos: [['dossier', '', 'dossier'], ['nom'], ['type', '', 'select', memoTypes], ['date', '', 'date'], ['echeance', '', 'date'], ['statut', '', 'select', taskStates], ['notes', '', 'textarea']],
  tasks: [['objet'], ['dossier', '', 'dossier'], ['date', '', 'date'], ['statut', '', 'select', taskStates], ['notes', '', 'textarea']],
});
fields.clients.push(['cin'], ['ice'], ['adresse'], ['notes', '', 'textarea']);
fields.dossiers = [['objet'], ['client', '', 'client'], ['adverse'], ['avocatAdverse'], ['type', '', 'select', ['Civil', 'Pénal', 'Commercial', 'Social', 'Famille', 'Administratif', 'Autre']], ['degre', '', 'select', Object.keys(degrees)], ['tribunal', '', 'court'], ['reference'], ['responsable'], ['statut', '', 'select', ['En cours', 'Audience prévue', 'En attente', 'Clôturé', 'Archivé']], ['ouverture', '', 'date'], ['prochaine', '', 'date'], ['description', '', 'textarea']];
fields.delais = [['dossier', '', 'dossier'], ['voie', '', 'select', RULES.map(rule => rule.id)], ['jugement', '', 'date'], ['notification', '', 'date'], ['etranger', '', 'checkbox'], ['jours', '', 'number'], ['statut', '', 'select', ['A faire', 'Exercé', 'Sans objet']], ['notes', '', 'textarea']];
fields.rdv = [['objet'], ['client', '', 'client'], ['date', '', 'date'], ['heure', '', 'time'], ['lieu'], ['responsable'], ['statut', '', 'select', ['Programmée', 'Tenue', 'Annulée']], ['notes', '', 'textarea']];
const professions = ['huissier', 'expert', 'notaire', 'adoul', 'traducteur', 'avocat', 'autre'];
fields.pros = [['nom'], ['metier', '', 'select', professions], ['telephone', '', 'tel'], ['email', '', 'email'], ['ville'], ['adresse'], ['notes', '', 'textarea']];
fields.consultations = [['client', '', 'client'], ['date', '', 'date'], ['heure', '', 'time'], ['objet'], ['montant', '', 'number'], ['statut', '', 'select', ['Programmée', 'Tenue', 'Annulée']], ['notes', '', 'textarea']];
fields.audiences = [['dossier', '', 'dossier'], ['tribunal', '', 'court'], ['date', '', 'date'], ['heure', '', 'time'], ['salle'], ['responsable'], ['hearingType', '', 'select', hearingTypes], ['statut', '', 'select', ['Programmée', 'Reportée', 'Tenue', 'Annulée']], ['objet'], ['resultat'], ['notes', '', 'textarea']];
fields.documents = [['dossier', '', 'dossier'], ['nom'], ['categorie', '', 'select', documentTypes], ['date', '', 'date'], ['degre', '', 'select', Object.keys(degrees)], ['tags'], ['prive', '', 'checkbox'], ['partage', '', 'checkbox'], ['aSigner', '', 'checkbox']];
fields.factures = [['numero'], ['invoiceStatus', '', 'select', invoiceStates], ['dossier', '', 'dossier'], ['client', '', 'client'], ['date', '', 'date'], ['echeance', '', 'date'], ['tva', '', 'number'], ['notes', '', 'textarea']];
for (const [key, keys] of Object.entries({
  expenses: ['categorie', 'dossier', 'client', 'montant', 'date'],
  courts: ['nom', 'type', 'ville', 'adresse', 'telephone', 'email'],
  memos: ['nom', 'type', 'dossier', 'echeance', 'statut'],
  delais: ['dossier', 'voie', 'notification', 'echeance', 'limite', 'article', 'statut'],
  rdv: ['date', 'heure', 'objet', 'client', 'lieu', 'responsable', 'statut'],
  pros: ['nom', 'metier', 'telephone', 'ville', 'email'],
  consultations: ['date', 'heure', 'client', 'objet', 'montant', 'statut'],
  tasks: ['objet', 'dossier', 'date', 'statut'],
  documents: ['nom', 'fileName', 'categorie', 'degre', 'prive', 'partage', 'signature', 'dossier', 'date'],
  audiences: ['date', 'heure', 'dossier', 'tribunal', 'hearingType', 'objet', 'statut'],
  factures: ['numero', 'client', 'montant', 'paye', 'reste', 'echeance', 'invoiceStatus'],
})) columns[key] = keys.map(field => [field]);
const titles = { agenda: t('جدول اليوم', 'Rôle du jour'), delais: t('الآجال القانونية', 'Délais légaux'), consultations: t('الاستشارات', 'Consultations'), rdv: t('المواعيد', 'Rendez-vous'), pros: t('المهنيون القضائيون', 'Professionnels judiciaires'), messages: t('الرسائل', 'Messagerie'), portal: t('فضاء الموكل', 'Espace client'), assistant: t('المساعد القانوني', 'Assistant juridique'), team: t('الفريق والصلاحيات', 'Équipe et droits'), dashboard: t('لوحة التحليلات'), dossiers: t('الملفات القضائية'), clients: t('الموكلون'), audiences: t('الجلسات'), documents: t('الوثائق'), factures: t('الأتعاب والفواتير'), settings: t('الإعدادات'), courts: t('سجل المحاكم'), memos: t('أجندة الكتابة', 'Agenda de rédaction'), tasks: t('الإجراءات والمهام', 'Procédures et tâches'), billing: t('الاشتراك', 'Abonnement'), help: t('المساعدة', 'Aide'), expenses: t('مصاريف الملفات'), templates: t('قوالب المستندات') };
const fieldLabels = {
  metier: t('المهنة', 'Profession'), lieu: t('المكان', 'Lieu'),
  adverse: t('الطرف الخصم (افصل الأسماء بفاصلة)', 'Partie adverse (noms séparés par une virgule)'), avocatAdverse: t('محامي الخصم', 'Avocat adverse'), degre: t('الدرجة', 'Degré'), ice: 'ICE', voie: t('نوع الأجل', 'Recours'),
  jugement: t('تاريخ الحكم', 'Date de la décision'), notification: t('تاريخ التبليغ', 'Date de notification'), etranger: t('لا موطن له بالمغرب', 'Partie sans domicile au Maroc'), jours: t('عدد الأيام (يدوي، اختياري)', 'Nombre de jours (manuel, facultatif)'),
  limite: t('آخر يوم (أيام كاملة)', 'Dernier jour (jours francs)'), article: t('المرجع القانوني', 'Texte'), partage: t('مشاركة مع الموكل', 'Partager avec le client'), aSigner: t('طلب توقيع الموكل', 'Demander la signature du client'), signature: t('التوقيع', 'Signature'),
  cin: t('رقم الهوية'), supplier: t('المورد'), adresse: t('العنوان'), notes: t('ملاحظات'), salle: t('القاعة'), hearingType: t('نوع الجلسة'), resultat: t('النتيجة'), tags: t('وسوم'), prive: t('علامة السرية'), fileName: t('اسم المرفق'), numero: t('رقم الفاتورة'), invoiceStatus: t('حالة الفاتورة'), tva: t('نسبة الضريبة (%)'), id: t('المرجع'), objet: t('الموضوع'), description: t('وصف الملف'), client: t('الموكل'), type: t('النوع'),
  tribunal: t('المحكمة'), responsable: t('المحامي المسؤول'), reference: t('مرجع المحكمة'), statut: t('الحالة'),
  ouverture: t('تاريخ فتح الملف'), prochaine: t('الجلسة المقبلة'), nom: t('الاسم'), telephone: t('الهاتف'),
  email: t('البريد الإلكتروني'), ville: t('المدينة'), dossier: t('الملف'), date: t('التاريخ'), heure: t('الساعة'),
  categorie: t('الفئة'), montant: t('المبلغ (د.م.)'), paye: t('المبلغ المسدد (د.م.)'), reste: t('المبلغ المتبقي'), echeance: t('تاريخ الاستحقاق'),
};
const optionLabels = {
  huissier: t('مفوض قضائي', 'Huissier de justice'), expert: t('خبير قضائي', 'Expert judiciaire'), notaire: t('موثق', 'Notaire'), adoul: t('عدل', 'Adoul'), traducteur: t('ترجمان محلف', 'Traducteur assermenté'), avocat: t('محام زميل', 'Confrère avocat'), autre: t('أخرى'),
  ...degrees, 'A faire': t('مفتوح', 'À exercer'), 'Exercé': t('تمت ممارسته', 'Exercé'), 'Sans objet': t('دون موضوع', 'Sans objet'), Consultation: t('استشارة', 'Consultation'), 'Rendez-vous': t('موعد', 'Rendez-vous'),
  ...Object.fromEntries(RULES.map(rule => [rule.id, t(rule.ar, rule.fr)])),
  ...caseLabels, 'Personne physique': t('شخص ذاتي'), 'Personne morale': t('شخص اعتباري'),
  'Programmée': t('مبرمجة'), 'Reportée': t('مؤجلة'), Tenue: t('منعقدة'), 'Annulée': t('ملغاة'),
  'Acte juridique': t('محرر قانوني'), 'Pièce justificative': t('وثيقة إثبات'), Conclusions: t('مذكرة'), Correspondance: t('مراسلة'),
};
const translate = value => optionLabels[value] || (typeof value === 'string' ? t(value) : value);
const dateToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Casablanca' }).format(new Date());
const remaining = row => Number(row.montant || 0) - Number(row.paye || 0);
const dateKeys = ['limite', 'jugement', 'notification', 'date', 'prochaine', 'echeance', 'ouverture'];
const optional = new Set(['ice', 'adresse', 'notes', 'adverse', 'avocatAdverse', 'degre', 'cin', 'description', 'ouverture', 'prochaine', 'reference', 'responsable', 'telephone', 'email', 'ville', 'heure', 'tribunal', 'categorie', 'paye', 'echeance']);
const addLabels = { delais: t('أجل جديد', 'Nouveau délai'), consultations: t('استشارة جديدة', 'Nouvelle consultation'), rdv: t('موعد جديد', 'Nouveau rendez-vous'), pros: t('مهني جديد', 'Nouveau professionnel'), clients: t('موكل جديد'), audiences: t('جلسة جديدة'), documents: t('وثيقة جديدة'), factures: t('فاتورة جديدة'), courts: t('محكمة جديدة'), memos: t('مذكرة جديدة'), tasks: t('مهمة جديدة'), expenses: t('مصروف جديد') };
const starts = { delais: 'DEL', consultations: 'CON', rdv: 'RDV', pros: 'PRO', dossiers: 'DOS', clients: 'CLI', audiences: 'AUD', documents: 'DOC', factures: 'FAC', courts: 'TRI', memos: 'MEM', tasks: 'TSK', expenses: 'EXP' };

function display(row, key) {
  const value = row[key];
  if (key === 'partage') return value ? t('نعم', 'Oui') : '—';
  if (key === 'signature') return value ? value.nom : row.aSigner ? t('في الانتظار', 'En attente') : '—';
  if (key === 'prive') return value ? t('سري') : '—';
  if (key === 'numero') return value || row.id;
  if (key === 'invoiceStatus') return t(value || 'صادرة');
  if (key === 'reste') return money(remaining(row));
  if (key === 'montant' || key === 'paye') return money(value);
  if (dateKeys.includes(key)) return value ? value.split('-').reverse().join('/') : '—';
  return (['statut', 'type', 'categorie', 'tribunal', 'hearingType', 'degre', 'voie', 'metier'].includes(key) ? translate(value) : value) || '—';
}

const deadlineProblems = {
  incomplete: t('أدخل تاريخ الحكم وتاريخ التبليغ.', 'Indiquez la date de la décision et celle de la notification.'),
  order: t('تاريخ التبليغ يسبق تاريخ الحكم.', 'La notification est antérieure à la décision.'),
  manual: t('هذا الأجل غير محسوب تلقائياً: أدخل عدد الأيام.', 'Ce délai n’est pas calculé automatiquement : saisissez le nombre de jours.'),
};
function nextNumber(rows, year) {
  const last = rows.reduce((max, row) => Math.max(max, Number(String(row.numero || row.id).match(new RegExp(`^(?:NH|FAC)-${year}-(\\d{1,6})$`))?.[1] || 0)), 0);
  return `NH-${year}-${String(last + 1).padStart(3, '0')}`;
}
function nextCase(rows, year) {
  const last = rows.reduce((max, row) => Math.max(max, Number(row.id.match(new RegExp(`^DOS-${year}-(\\d{1,6})$`))?.[1] || 0)), 0);
  return `DOS-${year}-${String(last + 1).padStart(3, '0')}`;
}
// La prochaine audience du dossier suit les audiences programmées.
function syncHearings(data, dossier) {
  if (!dossier) return data;
  const next = data.audiences.filter(row => row.dossier === dossier && row.statut === 'Programmée' && row.date >= dateToday()).map(row => row.date).sort()[0];
  return next ? { ...data, dossiers: data.dossiers.map(row => row.id === dossier && row.prochaine !== next ? { ...row, prochaine: next } : row) } : data;
}
const firmFields = [['nom', t('اسم المكتب', 'Nom du cabinet')], ['barreau', t('هيئة المحامين', 'Barreau')], ['adresse', t('العنوان')], ['telephone', t('الهاتف')], ['email', t('البريد الإلكتروني')], ['ice', 'ICE'], ['identifiantFiscal', t('التعريف الضريبي', 'Identifiant fiscal')], ['patente', t('الرسم المهني', 'Taxe professionnelle')], ['rib', 'RIB'], ['tva', t('نسبة الضريبة (%)')]];
function FirmForm({ firm, canWrite, onSave }) {
  const [form, setForm] = useState(firm);
  return <form onSubmit={event => { event.preventDefault(); onSave(form); }}><fieldset className="plain" disabled={!canWrite}><div className="form-grid">{firmFields.map(([key, label]) => <label key={key}><span>{label}</span>
    <input dir="auto" required={key === 'nom'} {...(key === 'tva' ? { type: 'number', min: 0, max: 100, step: '0.01' } : {})} value={form[key] ?? ''} onChange={event => setForm({ ...form, [key]: event.target.value })}/></label>)}</div>
    {canWrite && <button className="primary"><Save size={16}/> {t('حفظ')}</button>}</fieldset></form>;
}

export default function App({ source, session, storage, onLogout }) {
  const { data, setData, pending, lastMessage, online = [] } = source;
  const user = session?.user;
  const can = (kind, wanted) => !user || level(user, moduleOf[kind] || kind) >= wanted;
  const firm = data.settings.find(row => row.id === 'cabinet') || { nom: session?.firm.name || 'AVOCIUM' };
  const [caseId, setCaseId] = useState(null);
  const [clientId, setClientId] = useState(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const seenKey = 'avocium-lu-' + (user?.id || '');
  const [seenMessage, setSeenMessage] = useState(() => { try { return Number(localStorage.getItem(seenKey) || 0); } catch { return 0; } });
  const [page, setPage] = useState(() => {
    const path = window.location.pathname.slice(1);
    return Object.hasOwn(titles, path) ? path : 'agenda';
  });
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [mobile, setMobile] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [view, setView] = useState(() => ({ tasks: 'month', memos: 'cards', clients: 'cards', pros: 'cards', factures: 'grouped' })[page] || 'table');
  const [category, setCategory] = useState('');
  const [caseFilter, setCaseFilter] = useState('');
  const [kindFilter, setKindFilter] = useState('all');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    if (page !== 'messages' || !lastMessage) return;
    setSeenMessage(lastMessage);
    try { localStorage.setItem(seenKey, lastMessage); } catch { /* confort uniquement */ }
  }, [page, lastMessage, seenKey]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3800);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    if (!modal && !preview) return;
    const close = event => { if (event.key === 'Escape' && !busy) { setModal(null); setPreview(null); } };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [modal, preview, busy]);

  function navigate(next, selectedFilter = '') {
    setPage(next);
    setCaseId(null);
    setClientId(null);
    setView(next === 'tasks' ? 'month' : ['memos', 'clients', 'pros'].includes(next) ? 'cards' : next === 'factures' && !selectedFilter ? 'grouped' : 'table');
    setCategory('');
    setCaseFilter('');
    setKindFilter('all');
    setQuery('');
    setFilter(selectedFilter);
    setMobile(false);
  }

  function start(section, row, preset) {
    if (!can(section, 2)) { setToast(t('لا تملك الصلاحية لهذا الإجراء.', 'Vos droits ne permettent pas cette action.')); return; }
    const today = dateToday();
    setModal(section);
    setFile(null);
    const defaults = { date: today, dateCreation: today, ouverture: today, paye: 0 };
    if (section === 'dossiers') defaults.statut = 'En cours';
    if (section === 'audiences') Object.assign(defaults, { statut: 'Programmée', heure: '09:00', hearingType: hearingTypes[0] });
    if (section === 'documents') defaults.categorie = documentTypes[0];
    if (section === 'courts') defaults.type = courtTypes[0];
    if (section === 'memos') Object.assign(defaults, { type: memoTypes[0], statut: taskStates[0] });
    if (section === 'delais') Object.assign(defaults, { voie: 'appel', statut: 'A faire' });
    if (section === 'consultations') Object.assign(defaults, { type: 'Consultation', statut: 'Programmée', heure: '10:00' });
    if (section === 'rdv') Object.assign(defaults, { statut: 'Programmée', heure: '10:00' });
    if (section === 'pros') defaults.metier = professions[0];
    if (section === 'expenses') defaults.categorie = expenseCategories[0];
    if (section === 'tasks') defaults.statut = taskStates[0];
    if (section === 'factures') Object.assign(defaults, { numero: nextNumber(data.factures, today.slice(0, 4)), invoiceStatus: invoiceStates[0], echeance: addDays(today, 30), tva: Number(firm.tva || 0), paiements: [], lines: [newLine()] });
    if (!row) { setForm({ ...defaults, ...preset }); return; }
    const { hearing, _kind, ...clean } = row;
    if (section === 'factures') Object.assign(clean, { numero: row.numero || row.id, invoiceStatus: row.invoiceStatus || 'صادرة',
      paiements: row.paiements || (Number(row.paye) ? [{ id: crypto.randomUUID(), date: row.date, montant: Number(row.paye), mode: 'أخرى' }] : []) });
    setForm(clean);
  }

  function required(key) {
    if (modal === 'delais') return ['dossier', 'voie', 'notification', 'statut'].includes(key);
    if (modal === 'consultations') return ['client', 'date', 'statut'].includes(key);
    if (modal === 'rdv') return ['objet', 'date', 'statut'].includes(key);
    if (modal === 'pros') return ['nom', 'metier'].includes(key);
    if (modal === 'expenses') return ['dossier', 'categorie', 'montant', 'date'].includes(key);
    if (modal === 'audiences') return ['dossier', 'tribunal', 'date', 'heure', 'hearingType', 'statut'].includes(key);
    if (modal === 'documents') return ['dossier', 'nom', 'categorie', 'date'].includes(key);
    if (modal === 'dossiers') return ['objet', 'client', 'type', 'statut'].includes(key);
    if (modal === 'courts') return ['nom', 'type', 'ville'].includes(key);
    if (modal === 'memos') return ['dossier', 'nom'].includes(key);
    if (modal === 'tasks') return ['objet', 'date', 'statut'].includes(key);
    if (modal === 'factures') return ['numero', 'invoiceStatus', 'dossier', 'client', 'date'].includes(key);
    return !optional.has(key);
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    if (fields[modal].some(([key]) => required(key) && !String(form[key] ?? '').trim())) {
      setToast(t('يرجى ملء الحقول المطلوبة.'));
      return;
    }
    if (modal === 'documents' && !form.id && !file) {
      setToast(t('يرجى اختيار ملف لإرفاقه.'));
      return;
    }
    const record = { ...form, id: form.id || (modal === 'dossiers' ? nextCase(data.dossiers, dateToday().slice(0, 4)) : `${starts[modal]}-${crypto.randomUUID()}`) };
    if (modal === 'expenses') {
      const dossier = data.dossiers.find(row => row.id === record.dossier);
      record.montant = Number(record.montant);
      if (!dossier || !Number.isFinite(record.montant) || record.montant <= 0) {
        setToast(t('اختر ملفاً وأدخل مبلغاً أكبر من الصفر.'));
        return;
      }
      delete record.client;
    }
    if (modal === 'clients') {
      record.nom = record.nom.trim();
      if (data.clients.some(row => row.id !== record.id && row.nom.trim() === record.nom)) { setToast(t('يوجد موكل بنفس الاسم. أضف ما يميزه.', 'Un client porte déjà ce nom. Ajoutez un élément distinctif.')); return; }
    }
    if (modal === 'delais') {
      const result = computeDeadline(form, data.dossiers.find(row => row.id === form.dossier)?.type);
      if (result.problem) { setToast(deadlineProblems[result.problem]); return; }
      Object.assign(record, { article: result.article, echeance: result.prudent, limite: result.limit });
    }
    if (modal === 'factures') {
      record.paiements = (form.paiements || []).map(line => ({ ...line, montant: Number(line.montant) }));
      record.paye = amount(record.paiements.reduce((total, line) => total + line.montant, 0));
      record.montant = form.lines ? invoiceTotals(form.lines, form.tva).total : Number(form.montant);
      if (!Number.isFinite(record.montant) || record.montant <= 0 || record.paye > record.montant || record.paiements.some(line => !(line.montant > 0) || !line.date) || (form.echeance && form.echeance < form.date)) {
        setToast(t('تحقق من المبلغ وتواريخ الفاتورة.'));
        return;
      }
      if (data.factures.some(row => row.id !== record.id && (row.numero || row.id) === form.numero.trim())) {
        setToast(t('رقم الفاتورة مستخدم بالفعل.'));
        return;
      }
      record.numero = form.numero.trim();
    }
    if (file) {
      setBusy(true);
      try {
        await storage.put(modal, record.id, file);
        record.fileName = file.name;
      } catch (problem) {
        setToast(session ? problem.message : t('تعذر حفظ المرفق في المتصفح.'));
        return;
      } finally { setBusy(false); }
    }
    const renamed = !session && modal === 'clients' && form.id && data.clients.find(row => row.id === form.id)?.nom;
    setData(previous => syncHearings({ ...previous, ...(renamed && renamed !== record.nom ? Object.fromEntries(['dossiers', 'factures', 'consultations', 'rdv'].map(kind => [kind, previous[kind].map(row => row.client === renamed ? { ...row, client: record.nom } : row)])) : {}), [modal]: form.id ? previous[modal].map(row => row.id === form.id ? record : row) : [record, ...previous[modal]] }, modal === 'audiences' ? record.dossier : null));
    setModal(null);
    setToast(t('تم الحفظ.'));
  }

  function importCases(cases) {
    setData(previous => {
      const clients = new Map(previous.clients.map(row => [row.nom.trim(), row]));
      const dossiers = [...previous.dossiers];
      for (const row of cases) {
        const nom = row.client.trim();
        if (!clients.has(nom)) clients.set(nom, { id: 'CLI-' + crypto.randomUUID(), nom, type: 'Personne physique', telephone: row.telephone, dateCreation: today });
        dossiers.unshift({ id: nextCase(dossiers, today.slice(0, 4)), objet: row.objet, client: nom, type: 'Autre', statut: 'En cours', ouverture: today, reference: row.reference, tribunal: row.tribunal, adverse: row.adverse, responsable: row.responsable, description: row.description });
      }
      return { ...previous, clients: [...clients.values()], dossiers };
    });
    setToast(t('تم الاستيراد.', 'Importé.'));
  }

  async function fetchAttachment(row, kind = page) {
    try {
      if (!await storage.get(kind, row.id, row.fileName)) setToast(t('المرفق غير متاح في هذا المتصفح.'));
    } catch { setToast(t('تعذر تنزيل المرفق.')); }
  }

  async function remove(section, row) {
    if (section === 'dossiers' && ['audiences', 'documents', 'factures', 'memos', 'tasks', 'expenses', 'delais'].some(key => data[key].some(item => item.dossier === row.id))) {
      setToast(t('هذا الملف مرتبط بسجلات أخرى. يمكنك أرشفته.'));
      return;
    }
    if (section === 'clients' && ['dossiers', 'factures', 'consultations', 'rdv'].some(key => data[key].some(item => item.client === row.nom))) { setToast(t('هذا الموكل مرتبط بملفات أو فواتير.', 'Ce client est lié à des dossiers, factures ou rendez-vous.')); return; }
    if (section === 'factures' && (row.invoiceStatus || 'صادرة') !== 'مسودة') { setToast(t('لا يمكن حذف فاتورة صادرة. غيّر حالتها إلى ملغاة.', 'Une facture émise ne se supprime pas. Passez-la à « Annulée ».')); return; }
    if (section === 'documents' && row.signature) { setToast(t('الوثيقة موقعة ولا يمكن حذفها.', 'Ce document est signé : il ne peut pas être supprimé.')); return; }
    if (!window.confirm(t('هل تريد حذف هذا السجل نهائياً؟'))) return;
    if (row.fileName) {
      try { await storage.remove(section, row.id); } catch { setToast(t('تعذر حذف المرفق.')); return; }
    }
    setData(previous => ({ ...previous, [section]: previous[section].filter(item => item.id !== row.id) }));
    setModal(null);
    if (section === 'dossiers') setCaseId(null);
    if (section === 'clients') setClientId(null);
    setToast(t('تم الحذف.'));
  }

  function exportRows(section, rows = data[section]) {
    const keys = columns[section].map(([key]) => key);
    downloadCsv('avocium-' + section, [keys.map(key => fieldLabels[key]),
      ...rows.map(row => keys.map(key => key === 'reste' ? remaining(row) : key === 'paye' || (key === 'montant' && row[key]) ? Number(row[key] || 0) : display(row, key)))]);
  }

  const term = query.trim().toLowerCase();
  const today = dateToday();
  const entries = page === 'tasks'
    ? [...(kindFilter !== 'hearings' ? data.tasks : []), ...(kindFilter !== 'tasks' ? data.audiences.map(row => ({ ...row, hearing: true, _kind: 'audiences' })) : []),
      ...(kindFilter === 'all' ? [...data.delais.map(row => ({ ...row, _kind: 'delais', date: row.echeance, objet: ruleName(row.voie) })), ...['consultations', 'rdv'].flatMap(kind => data[kind].map(row => ({ ...row, _kind: kind, objet: [row.client, row.objet].filter(Boolean).join(' — ') })))] : [])]
    : page === 'expenses' ? data.expenses.map(row => ({ ...row, client: data.dossiers.find(dossier => dossier.id === row.dossier)?.client || '' }))
    : data[page] || [];
  const shown = entries.filter(row => {
    const relatedCase = data.dossiers.find(item => item.id === row.dossier);
    const client = data.clients.find(item => item.nom === row.client);
    const matches = !term || Object.entries(row).some(([key, value]) => !key.startsWith('_') && typeof value !== 'object' && String(value ?? '').toLowerCase().includes(term)
      || String(display(row, key)).toLowerCase().includes(term))
      || [relatedCase?.objet, relatedCase?.reference, client?.telephone, client?.cin].some(value => String(value ?? '').toLowerCase().includes(term));
    const selected = !filter || (filter === 'overdue'
      ? page === 'tasks' ? !row._kind && row.statut !== 'مكتملة' && row.date < today : isOverdue(row, today)
      : filter === 'today' ? row.date === today : row.statut === filter);
    return matches && selected && (!category || (page === 'memos' ? row.type : row.categorie) === category)
      && (!caseFilter || row.dossier === caseFilter);
  });
  const kindOf = row => row._kind || page;
  const open = row => start(kindOf(row), data[kindOf(row)].find(item => item.id === row.id));
  const openCase = id => { if (data.dossiers.some(row => row.id === id)) { navigate('dossiers'); setCaseId(id); } };
  const openClient = id => { navigate('clients'); setClientId(id); };
  const currentClient = page === 'clients' && data.clients.find(row => row.id === clientId);
  const openResult = (kind, row) => kind === 'dossiers' ? openCase(row.id) : kind === 'clients' ? openClient(row.id) : can(kind, 2) ? start(kind, row) : navigate(kind);
  const currentCase = page === 'dossiers' && data.dossiers.find(row => row.id === caseId);
  const visible = id => id === 'team' ? !session || user.role === 'admin' : id === 'agenda' || id === 'dashboard' ? can('dossiers', 1) : id === 'billing' ? Boolean(session && user.role === 'admin' && (session.operator || session.subscription.until !== null)) : ['settings', 'help'].includes(id) || can(id, 1);
  const deadline = modal === 'delais' && computeDeadline(form, data.dossiers.find(row => row.id === form.dossier)?.type);
  const conflicts = modal === 'clients' ? findConflicts(data, { client: form.nom }) : modal === 'dossiers' ? findConflicts(data, { client: form.client, adverse: form.adverse, dossierId: form.id }) : [];
  const alerts = reminders(data, today);
  const controls = {
    delais: [['table', t('قائمة')], ['month', t('شهر')]],
    consultations: [['table', t('قائمة')], ['month', t('شهر')], ['week', t('أسبوع')]],
    rdv: [['table', t('قائمة')], ['month', t('شهر')], ['week', t('أسبوع')]],
    clients: [['cards', t('بطاقات')], ['table', t('جدول')]],
    pros: [['cards', t('بطاقات')], ['table', t('جدول')]],
    memos: [['cards', t('بطاقات')], ['table', t('جدول')], ['board', t('كانبان')]],
    audiences: [['table', t('قائمة')], ['month', t('شهر')], ['week', t('أسبوع')], ['board', t('كانبان')]],
    expenses: [['table', t('جدول')], ['cards', t('بطاقات')]],
    documents: [['table', t('جدول')], ['cards', t('بطاقات')]],
    courts: [['table', t('جدول')], ['cards', t('بطاقات')]],
    tasks: [['month', t('تقويم')], ['board', t('كانبان')], ['table', t('قائمة')]],
    factures: [['grouped', t('بالموكل')], ['table', t('بالفاتورة')]],
  };
  const actions = row => <div className="row-actions">
    {['documents', 'memos', 'factures', 'expenses'].includes(page) && <button aria-label={t('عرض')} onClick={() => setPreview(row)}><Eye size={16}/></button>}
    {kindOf(row) === 'audiences' && row.date >= today && <WhatsAppButton hearing={row} data={data} firm={firm.nom}/>}
    {row.fileName && <button aria-label={t('تنزيل المرفق')} onClick={() => fetchAttachment(row)}><Download size={16}/></button>}
    {page === 'expenses' && <button aria-label={t('مشاركة المصروف')} onClick={() => {
      const email = data.clients.find(client => client.nom === row.client)?.email || '';
      const body = [row.dossier, row.categorie, money(row.montant), row.date, row.description].filter(Boolean).join('\n');
      window.location.href = 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent(t('مصروف الملف ') + row.dossier) + '&body=' + encodeURIComponent(body);
    }}><Send size={16}/></button>}
    {can(kindOf(row), 2) && <><button aria-label={t('تعديل')} onClick={() => open(row)}><Pencil size={16}/></button>
    <button aria-label={t('حذف')} onClick={() => remove(kindOf(row), row)}><Trash2 size={16}/></button></>}
  </div>;

  return <div className="shell arabic-shell" data-dir={dir} lang={lang}>
    <aside className={`sidebar ${mobile ? 'open' : ''}`} dir={dir} aria-label={t('القائمة الرئيسية')}>
      <div className="brand"><div className="brand-icon"><Scale size={26}/></div>
        <div><strong>AVOCIUM</strong><small>{t('إدارة المكتب القانوني')}</small></div>
        <button className="mobile-close" aria-label={t('إغلاق القائمة')} onClick={() => setMobile(false)}><X size={18}/></button>
      </div>
      <nav>{nav.filter(([id]) => visible(id)).map(([id, Icon, group]) => <Fragment key={id}>{group && <small className="nav-label">{group}</small>}<button className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}>
        <Icon size={19}/><span>{id === 'dashboard' ? t('لوحة التحكم') : titles[id]}</span>{id === 'messages' && lastMessage > seenMessage && <i className="nav-dot" aria-label={t('رسائل جديدة', 'Nouveaux messages')}/>}
      </button></Fragment>)}</nav>
      <div className="side-bottom"><div className="profile"><div className="avatar">{user ? user.name.trim()[0] : t('م')}</div><div><b dir="auto">{user?.name || t('إدارة المكتب')}</b><small>{user ? roleNames[user.role] : t('وضع تجريبي')}</small></div>{user && <button className="icon-button" aria-label={t('خروج', 'Se déconnecter')} onClick={onLogout}><LogOut size={17}/></button>}</div></div>
    </aside>
    <main className="main" dir={dir}>
      <header className="topbar">
        <div className="breadcrumb"><button className="hamburger" aria-label={t('فتح القائمة')} onClick={() => setMobile(true)}><Menu size={22}/></button><strong>{titles[page]}</strong></div>
        <div className="top-actions"><QuickSearch data={data} can={can} onOpen={openResult}/>
          <QuickActions can={can} onCreate={kind => start(kind)}/>
          <Notifications items={alerts} today={today} onOpen={openResult}/>
          <ThemeButton/>
          <button className="link" lang={lang === 'fr' ? 'ar' : 'fr'} onClick={() => setLanguage(lang === 'fr' ? 'ar' : 'fr')}>{lang === 'fr' ? 'العربية' : 'Français'}</button>
          {session ? pending && <span className="demo-label" role="status">{t('جارٍ الحفظ…', 'Enregistrement…')}</span> : <span className="demo-label">{t('وضع تجريبي')}</span>}</div>
      </header>
      {session?.subscription.until && (session.subscription.trial || session.subscription.expired) && <div className="presence trial"><span>{session.subscription.expired ? t('انتهى الاشتراك: البيانات للاطلاع فقط.', 'L’abonnement est terminé : les données sont en lecture seule.') : t('التجربة المجانية إلى غاية ', 'Essai gratuit jusqu’au ') + new Date(session.subscription.until).toLocaleDateString(locale)}</span>{user.role === 'admin' && <button className="link" onClick={() => navigate('billing')}>{t('عرض الباقات', 'Voir les forfaits')}</button>}</div>}
      {session && online.length > 0 && <div className="presence"><i/>{plural(online.length, 'متصل', 'connecté', 'connectés')}{online.slice(0, 6).map(row => <span className="mini-avatar" key={row.id} title={row.name}>{row.name.trim()[0]}</span>)}
        {user.role === 'admin' && <button className="link" onClick={() => navigate('team')}>{t('عرض نشاط الفريق', 'Activité de l’équipe')}</button>}</div>}
      {!visible(page) ? <div className="content"><p className="empty">{t('لا تملك الصلاحية لهذه الصفحة.', 'Vos droits ne donnent pas accès à cette page.')}</p></div>
        : page === 'agenda' ? <Agenda data={data} firm={firm.nom} onOpen={openResult} onCase={openCase}/>
        : currentCase ? <CaseView key={currentCase.id} dossier={currentCase} data={data} session={session} can={can} firm={firm.nom} notify={setToast} onBack={() => setCaseId(null)} onEdit={() => start('dossiers', currentCase)}
          onAdd={(kind, preset) => start(kind, null, preset)} onOpen={start} onDownload={(kind, row) => fetchAttachment(row, kind)}
          onTasks={rows => { setData(previous => ({ ...previous, tasks: [...rows, ...previous.tasks] })); setToast(t('تم الحفظ.')); }}
          onImport={(etapes, audiences) => { setData(previous => syncHearings({ ...previous, audiences: [...audiences, ...previous.audiences], dossiers: previous.dossiers.map(row => row.id === currentCase.id ? { ...row, mahakimCheck: today, etapes: [...(row.etapes || []), ...etapes] } : row) }, currentCase.id)); setToast(t('تم الاستيراد.', 'Importé.')); }}
          onUpdate={next => setData(previous => ({ ...previous, dossiers: previous.dossiers.map(row => row.id === next.id ? next : row) }))}/>
        : currentClient ? <ClientView key={currentClient.id} client={currentClient} data={data} can={can} onBack={() => setClientId(null)} onEdit={() => start('clients', currentClient)}
          onAdd={(kind, preset) => start(kind, null, preset)} onOpen={start} onCase={openCase} onDownload={(kind, row) => fetchAttachment(row, kind)}/>
        : ['messages', 'portal', 'assistant', 'team'].includes(page) ? <div className="content"><div className="page-heading"><h1>{titles[page]}</h1></div>
          {!session ? <p className="panel empty">{t('هذه الوظيفة تحتاج إلى تشغيل خادم المكتب. راجع ملف README.', 'Cette fonction demande le serveur du cabinet. Voir le fichier README pour le lancer.')}</p>
            : page === 'messages' ? <MessagesPage data={data} user={user} canWrite={can('messages', 2)}/> : page === 'portal' ? <PortalAdmin clients={data.clients} canWrite={can('portal', 2)} notify={setToast}/>
            : page === 'assistant' ? <Assistant enabled={session.ai}/> : <Team user={user} notify={setToast}/>}</div>
        : page === 'help' || page === 'billing' ? <div className="content"><div className="page-heading"><h1>{titles[page]}</h1></div>{page === 'help' ? <Help support={session?.support}/> : <Billing notify={setToast}/>}</div>
        : page === 'dashboard' ? <Analytics data={data} navigate={navigate}/>
        : page === 'templates' ? <Templates rows={data.templates} cases={data.dossiers} clients={data.clients} readOnly={!can('templates', 2)}
          onChange={update => setData(previous => ({ ...previous, templates: update(previous.templates) }))}/>
        : page === 'dossiers' ? <Dossiers data={data} canWrite={can('dossiers', 2)} selectedIds={Array.isArray(filter) ? filter : null} onCreate={() => start('dossiers')} onOpen={row => setCaseId(row.id)} onExport={() => exportRows('dossiers')}/>
        : <div className="content"><div className="page-heading"><h1>{titles[page]}</h1>
          {columns[page] && can(page, 2) && <button className="primary" onClick={() => start(page)}><Plus size={18}/>{addLabels[page]}</button>}
        </div>
        {page === 'expenses' && <div className="office-metrics">
          <article><span>{t('إجمالي المصاريف')}</span><strong>{money(shown.reduce((total, row) => total + Math.round(Number(row.montant) * 100), 0) / 100)}</strong></article>
          <article><span>{t('عدد المصاريف')}</span><strong>{shown.length}</strong></article>
        </div>}
        {page === 'factures' && <Finance invoices={data.factures} cases={data.dossiers}/>}
        {page === 'tasks' && <div className="office-metrics">
          <article><span>{t('نشطة')}</span><strong>{data.tasks.filter(row => row.statut !== 'مكتملة').length}</strong></article>
          <article><span>{t('متأخرة')}</span><strong>{data.tasks.filter(row => row.statut !== 'مكتملة' && row.date < today).length}</strong></article>
          <article><span>{t('اليوم')}</span><strong>{data.tasks.filter(row => row.date === today).length}</strong></article>
          <article><span>{t('جلسات مبرمجة')}</span><strong>{data.audiences.filter(row => row.statut === 'Programmée' && row.date >= today).length}</strong></article>
        </div>}
        {page === 'settings' ? <section className="panel settings-panel">
          <h2>{t('إعدادات المكتب')}</h2>
          <FirmForm key={JSON.stringify(firm)} firm={firm} canWrite={can('settings', 2)} onSave={next => {
            setData(previous => ({ ...previous, settings: [{ ...next, id: 'cabinet' }] })); setToast(t('تم الحفظ.'));
          }}/>
          <div className="setting-line"><b>{t('التخزين')}</b><span>{session ? t('خادم المكتب', 'Serveur du cabinet') : t('محلي في المتصفح')}</span></div>
          <div className="office-actions"><button className="outline" onClick={() => {
            const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
            const link = document.createElement('a'); link.href = url; link.download = `avocium-${today}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
          }}>{t('تنزيل نسخة من البيانات', 'Télécharger une copie des données')}</button>
          {session && <button className="outline" onClick={() => setPasswordOpen(true)}>{t('تغيير كلمة المرور', 'Changer mon mot de passe')}</button>}</div>
          {session && <TwoFactor user={user} notify={setToast}/>}
          {can('dossiers', 2) && can('clients', 2) && <CaseImport data={data} onImport={importCases}/>}
          {!session && <button className="danger" onClick={() => {
            if (window.confirm(t('هل تريد استعادة بيانات العرض التجريبي؟ ستُحذف تعديلاتك المحلية.'))) {
              setData(initial);
              setToast(t('تمت استعادة بيانات العرض.'));
            }
          }}>{t('استعادة بيانات العرض')}</button>}
        </section> : <section className="panel list-panel">
          <div className="list-tools">
            <label className="search"><Search size={18}/><input type="search" aria-label={t('بحث')} value={query} onChange={event => setQuery(event.target.value)} placeholder={page === "expenses" ? t('رقم الملف، اسم الموكل، رقم الهوية أو الهاتف…') : t('بحث…')}/></label>
            {page === 'audiences' && <select aria-label={t('حالة الجلسة')} value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="">{t('كل الحالات')}</option>{['Programmée', 'Reportée', 'Tenue', 'Annulée'].map(value => <option key={value} value={value}>{translate(value)}</option>)}
            </select>}
            {page === 'factures' && <select aria-label={t('حالة الفاتورة')} value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="">{t('كل الفواتير')}</option><option value="overdue">{t('متأخرة')}</option>
            </select>}
            {['documents', 'memos', 'expenses'].includes(page) && <select aria-label={t('النوع')} value={category} onChange={event => setCategory(event.target.value)}>
              <option value="">{t('كل الأنواع')}</option>{[...new Set([...(page === 'documents' ? documentTypes : page === 'expenses' ? expenseCategories : memoTypes), ...data[page].map(row => page === 'memos' ? row.type : row.categorie).filter(Boolean)])].map(type => <option key={type} value={type}>{translate(type)}</option>)}
            </select>}
            {page === 'tasks' && <>
              <select aria-label={t('نوع السجل')} value={kindFilter} onChange={event => { setKindFilter(event.target.value); setFilter(''); }}><option value="all">{t('الكل')}</option><option value="tasks">{t('المهام')}</option><option value="hearings">{t('الجلسات')}</option></select>
              <select aria-label={t('الملف')} value={caseFilter} onChange={event => setCaseFilter(event.target.value)}><option value="">{t('جميع الملفات')}</option>{data.dossiers.map(row => <option key={row.id} value={row.id}>{row.objet}</option>)}</select>
              <select aria-label={t('الحالة')} value={filter} onChange={event => setFilter(event.target.value)}><option value="">{t('كل الحالات')}</option><option value="today">{t('اليوم')}</option><option value="overdue">{t('متأخرة')}</option>{[...taskStates, 'Programmée', 'Tenue'].map(value => <option key={value} value={value}>{translate(value)}</option>)}</select>
            </>}
            {page === 'audiences' && <button className="outline" onClick={() => {
              const first = addDays(today, -new Date(today + 'T00:00:00Z').getUTCDay());
              exportRows(page, shown.filter(row => row.date >= first && row.date <= addDays(first, 6)));
            }}>{t('قائمة الأسبوع')}</button>}
            <button className="outline" onClick={() => exportRows(page, shown)}><Download size={16}/>{' '}{t('تصدير CSV')}</button>
          </div>
          {controls[page] && <div className="list-tools office-tools" role="group" aria-label={t('طريقة العرض')}>{controls[page].map(([key, label]) => <button className="outline" key={key} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>}
          {view === 'grouped' ? <Finance invoices={shown} cases={data.dossiers} grouped/>
            : view === 'month' || view === 'week' ? <Calendar entries={shown} weekly={view === 'week'} onOpen={open}/>
            : view === 'board' ? <Board entries={shown} states={[...(page === 'tasks' ? taskStates : []), 'Programmée', 'Reportée', 'Tenue', 'Annulée'].map(key => [key, translate(key)])} onOpen={open}/>
            : view === 'cards' && page === 'clients' ? <ClientCards rows={shown} data={data} onOpen={setClientId}/>
            : view === 'cards' ? <div className="office-cards">
              {shown.map(row => <article key={row.id}><h3 dir="auto">{row.nom || row.categorie}</h3>
                {columns[page].filter(([key]) => key !== 'nom' && row[key]).map(([key]) => <p key={key}><b>{fieldLabels[key]}</b> · <bdi>{display(row, key)}</bdi></p>)}{actions(row)}</article>)}
              {!shown.length && <p>{t('لا توجد نتائج مطابقة.')}</p>}
            </div> : <div className="table-wrap"><table><thead><tr>{columns[page].map(([key]) => <th key={key}>{fieldLabels[key]}</th>)}<th>{t('الإجراءات')}</th></tr></thead>
              <tbody>{shown.map(row => <tr key={row.id}>{columns[page].map(([key]) => <td key={key}><bdi>{display(row, key)}</bdi></td>)}
                <td>{actions(row)}</td>
              </tr>)}{!shown.length && <tr><td className="empty" colSpan={columns[page].length + 1}>{t('لا توجد نتائج مطابقة.')}</td></tr>}</tbody>
            </table></div>}
          <div className="table-footer">{shown.length}{' '}{t('نتائج')}</div>
        </section>}</div>}
    </main>
    {modal && <div className="modal-backdrop" dir={dir} onMouseDown={event => { if (!busy && event.target === event.currentTarget) setModal(null); }}>
      <div className="modal case-form" role="dialog" aria-modal="true" aria-labelledby="form-title">
        <div className="modal-head"><h2 id="form-title">{form.id ? t('تعديل السجل') : modal === 'dossiers' ? t('ملف جديد') : addLabels[modal]}</h2>
          <button type="button" className="icon-button" aria-label={t('إغلاق')} disabled={busy} onClick={() => setModal(null)}><X size={20}/></button></div>
        <form onSubmit={save}><div className="form-grid">{fields[modal].map(([key, , type, options]) => {
          const value = form[key] ?? '';
          const selection = type === 'client' ? data.clients.map(row => row.nom) : type === 'dossier' ? data.dossiers.map(row => row.id) : type === 'court' ? [...new Set(data.courts.map(row => row.nom).concat(value).filter(Boolean))] : options;
          const update = event => {
            const next = event.target.value;
            const related = key === 'dossier' && data.dossiers.find(row => row.id === next);
            setForm(previous => ({
              ...previous,
              ...(related && modal === 'factures' ? { client: related.client } : {}),
              ...(related && modal === 'audiences' ? { tribunal: related.tribunal || '', responsable: related.responsable || '' } : {}),
              [key]: next,
            }));
          };
          return <label key={key} className={type === 'checkbox' ? 'check' : ['objet', 'description', 'tribunal', 'adverse', 'notes', 'voie'].includes(key) ? 'wide' : ''}>
            <span>{modal === 'documents' && key === 'nom' ? t('اسم الوثيقة') : fieldLabels[key]}</span>
            {selection ? <select value={value} onChange={update} required={required(key)}>
              <option value="">{t('اختر…')}</option>
              {value && !selection.includes(value) && <option value={value}>{value}</option>}
              {selection.map(option => <option key={option} value={option}>{type === 'dossier' ? `${option} — ${data.dossiers.find(row => row.id === option)?.objet || ''}` : ['select', 'court'].includes(type) ? translate(option) : option}</option>)}
              {type === 'court' && courtGroups.map(group => <optgroup key={group.fr} label={t(group.ar, group.fr)}>{group.courts.filter(court => !selection.includes(court.nom)).map(court => <option key={court.id} value={court.nom}>{t(court.nom)}</option>)}</optgroup>)}
            </select> : type === 'checkbox' ? <input type="checkbox" checked={Boolean(value)} onChange={event => setForm(previous => ({ ...previous, [key]: event.target.checked }))}/>
              : type === 'textarea' ? <textarea dir="auto" value={value} onChange={update}/>
              : <input dir="auto" type={type || 'text'} value={value} onChange={update} required={required(key)} min={type === 'number' ? modal === 'expenses' ? 0.01 : 0 : undefined} max={key === 'tva' ? 100 : undefined} step={type === 'number' ? '0.01' : undefined}/>}
          </label>;
        })}</div>
        {deadline && <div className={deadline.problem ? 'conflict' : 'deadline'} role="status">{deadline.problem ? deadlineProblems[deadline.problem] : <>
          <p>{t('للتذكير، قبل نهاية يوم', 'À exercer au plus tard le')} <strong>{formatDate(deadline.prudent)}</strong> ({deadline.days} {t('يوماً', 'jours')}{deadline.article && ', ' + deadline.article})</p>
          <small>{t('آخر يوم إذا احتسبت الأيام كاملة: ', 'Dernier jour en jours francs : ')}{formatDate(deadline.limit)}. {t('تحقق دائماً من النص الجاري به العمل ومن العطل.', 'Vérifiez toujours le texte applicable et les jours fériés.')}</small></>}</div>}
        {conflicts.length > 0 && <ConflictNotice conflicts={conflicts}/>}
        {['documents', 'memos', 'clients'].includes(modal) && <div className="office-tools office-actions">
          <label className="outline">{modal === 'clients' ? t('وثيقة الهوية', 'Pièce d’identité') : t('اختيار مرفق')}<input type="file" className="visually-hidden" onChange={event => {
            const selected = event.target.files[0];
            if (selected?.size > 20 * 1024 * 1024) { event.target.value = ''; setToast(t('الحد الأقصى للمرفق 20 ميغابايت.')); return; }
            setFile(selected || null);
          }}/></label><bdi>{file?.name || form.fileName || t('لا يوجد مرفق')}</bdi>
        </div>}
        {modal === 'documents' && !session && <p className="form-note">{t('يُحفظ المرفق محلياً في هذا المتصفح. علامة السرية للتصنيف.')}</p>}
        {modal === 'factures' && (form.lines ? <InvoiceLines lines={form.lines} rate={form.tva} onChange={lines => setForm(previous => ({ ...previous, lines }))}/>
          : <label className="office-actions">{t('المبلغ الإجمالي (د.م.)')}{' '}<input type="number" required min="0.01" step="0.01" value={form.montant ?? ''} onChange={event => setForm(previous => ({ ...previous, montant: event.target.value }))}/></label>)}
        {modal === 'factures' && <PaymentLines lines={form.paiements || []} onChange={paiements => setForm(previous => ({ ...previous, paiements }))}/>}
        <div className="modal-actions">
          {['dossiers', 'clients'].includes(modal) && form.id && <button type="button" className="danger" onClick={() => remove(modal, form)}>{modal === 'clients' ? t('حذف الموكل', 'Supprimer le client') : t('حذف الملف')}</button>}
          <button type="button" className="outline" disabled={busy} onClick={() => setModal(null)}>{t('إلغاء')}</button>
          <button type="submit" disabled={busy} className="primary"><Save size={17}/>{' '}{t('حفظ')}</button>
        </div></form>
      </div>
    </div>}
    {preview && page === 'factures' ? <NotePrint invoice={preview} data={data} firm={firm} onClose={() => setPreview(null)}/> : preview && <div className="modal-backdrop" dir={dir}><article className="modal office-preview" role="dialog" aria-modal="true" aria-labelledby="preview-title">
      <div className="modal-head"><h2 id="preview-title">{preview.nom || preview.numero || preview.categorie || preview.id}</h2><button className="icon-button" aria-label={t('إغلاق')} onClick={() => setPreview(null)}><X size={18}/></button></div>
      {columns[page].filter(([key]) => key !== 'nom').map(([key]) => <p key={key}><b>{fieldLabels[key]}</b> · <bdi>{display(preview, key)}</bdi></p>)}
      {page === 'expenses' && <><p><b>{t('المورد')}</b> · <bdi>{preview.supplier || '—'}</bdi></p><p dir="auto">{preview.description}</p></>}
      {preview.lines?.map(line => <p key={line.id}><bdi>{line.objet}</bdi> · {line.quantity} × {money(line.price)}</p>)}
      <div className="office-actions">{preview.fileName && <button className="outline" onClick={() => fetchAttachment(preview)}>{t('تنزيل المرفق')}</button>}<button className="outline" onClick={() => window.print()}>{t('طباعة / PDF')}</button></div>
    </article></div>}
    {passwordOpen && <Password onClose={() => setPasswordOpen(false)} notify={setToast}/>}
    {toast && <div className="toast" dir={dir} role="status">{toast}</div>}
  </div>;
}
