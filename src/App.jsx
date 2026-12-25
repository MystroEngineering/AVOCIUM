import Templates from './Templates.jsx';
import { templateSeeds } from './templates.js';
import { Board, Finance, InvoiceLines } from './OfficeViews.jsx';
import { addDays, archiveFile, newLine as newInvoiceLine, courtSeeds, courtTypes, documentTypes, downloadAttachment, hearingTypes, invoiceStates, invoiceTotals, isOpenTask, isOverdue, memoTypes, newLine, taskStates } from './office.js';
import Dossiers, { labels as caseLabels } from './Dossiers.jsx';
import DossierDetail from './DossierDetail.jsx';
import DossierForm from './DossierForm.jsx';
import Clients, { ClientFiche } from './Clients.jsx';
import Consultations, { ConsultationForm } from './Consultations.jsx';
import Hearings from './Hearings.jsx';
import { nextConsultRef, normalizeConsultation } from './consultations.js';
import Settings from './Settings.jsx';
import { caseCollections, newId } from './caseModel.js';
import { choices as settingChoices, defaultSettings, fontFamily, withDefaults } from './settings.js';
import { useEffect, useRef, useState } from 'react';
import Login from './Login.jsx';
import { BackToTop, useActiveInView, useScrollMemory, useTopbarHeight } from './scrolling.jsx';
import { api, auth, serverMode, setCsrf } from './api.js';
import { chargerTout, corpsCreation, fusionner, rechargerClients, rechargerDossier, SERVER_COLLECTIONS, synchroniser, Unsupported } from './server.js';
import Analytics from './Analytics.jsx';
import Dashboard from './Dashboard.jsx';
import Agenda, { reminders, WhatsAppButton } from './Agenda.jsx';
import NotePrint from './NotePrint.jsx';
import ConflictNotice from './ConflictNotice.jsx';
import { Notifications, QuickSearch } from './Topbar.jsx';
import { courtGroups } from './courts.js';
import { computeDeadline, RULES } from './deadlines.js';
import { findConflicts } from './conflicts.js';
import { formatDate } from './i18n.js';
import Delais from './Delais.jsx';
import Portail from './Portail.jsx';
import { downloadExport, sourceId } from './migration.js';
import { downloadCsv, money } from './locale.js';
import { Scale, LayoutDashboard, FolderOpen, Users, CalendarDays, Files, Receipt, Settings as SettingsIcon, Search, Plus, Eye, Send, Landmark, ClipboardList, FileText, Menu, X, Trash2, Pencil, Save, Download, ChevronLeft, LogOut, Info, Gavel, CalendarCheck, Handshake, BarChart3, PenLine, CalendarRange, Contact } from 'lucide-react';
import CalendarPage from './CalendarPage.jsx';
import CalendarBoard from './CalendarBoard.jsx';
import Writing from './Writing.jsx';
import Procedures from './Procedures.jsx';
import Professionals from './Professionals.jsx';
import { priorities, procedureKinds, procedureStates, procedureTypes, proKinds, proLinkKinds } from './professionals.js';

const initial={
  settings: defaultSettings,
  courts: courtSeeds, writing: [], professionals: [{id:'PRO-001',kind:'commissaire',nom:'ذ. عبد الإله الحسني',ville:'الدار البيضاء',tribunal:'المحكمة التجارية بالدار البيضاء',telephone:'0661 22 33 44'},{id:'PRO-002',kind:'expert',nom:'ذ. نادية بنسودة',specialty:'خبرة حسابية',ville:'الرباط',telephone:'0537 70 11 22',email:'expert@example.ma',notes:'خبيرة محاسبة معتمدة لدى محكمة الاستئناف بالرباط.'}], memos: [{id:'MEM-001',dossier:'DOS-2026-003',nom:'مذكرة تعقيبية على جواب الطرف الآخر',type:'تعقيبية',date:'2026-12-10',echeance:'2026-12-28',statut:'نشطة'}], expenses: [], templates: templateSeeds, motions: [], legalRefs: [],
  // Délais de recours calculés dans le navigateur (mode local) et rendez-vous ou consultations du cabinet.
  delais: [{id:'DEL-001',dossier:'DOS-2026-004',voie:'appel',jugement:'2026-10-20',notification:'2026-12-08',statut:'A faire',article:'art. 204, loi 58-25',echeance:'2027-01-07',limite:'2027-01-08'}],
  consultations: [{id:'CON-004',reference:'CON-2026-004',who:'client',client:'شركة الأطلس',ctype:'موعد',date:'2026-12-28',heure:'15:30',duree:60,mode:'visio',objet:'تتبع ملف استخلاص الدين',statut:'en_attente',responsable:'الأستاذ كريم العلوي',montant:0,dossier:'DOS-2026-001'},{id:'CON-005',reference:'CON-2026-005',who:'client',client:'فاطمة بنعلي',ctype:'موعد',date:'2027-01-05',heure:'11:00',duree:30,mode:'cabinet',objet:'التحضير لجلسة الصلح',statut:'en_attente',montant:0,dossier:'DOS-2026-003'},{id:'CON-001',reference:'CON-2026-001',who:'client',client:'أحمد المنصوري',ctype:'موعد',date:'2026-12-24',heure:'10:00',duree:45,mode:'cabinet',objet:'تحضير جلسة المرافعة',statut:'en_attente',responsable:'الأستاذ كريم العلوي',montant:0},{id:'CON-002',reference:'CON-2026-002',who:'prospect',prospectName:'سعيد الإدريسي',prospectPhone:'0661 98 76 54',ctype:'تأسيس شركة',date:'2026-12-15',heure:'11:30',duree:30,mode:'telephone',objet:'تأسيس شركة ذات مسؤولية محدودة بشريك وحيد',echeance:'2026-12-20',statut:'en_etude',responsable:'الأستاذة سلمى الإدريسي',montant:3000},{id:'CON-003',reference:'CON-2026-003',who:'client',client:'شركة الأطلس',ctype:'مراجعة وتحرير العقود',date:'2026-12-10',heure:'15:00',duree:60,mode:'cabinet',objet:'مراجعة عقد توزيع حصري',conseil:'تعديل بند الفسخ وإضافة شرط التحكيم.',echeance:'2026-12-18',statut:'livree',responsable:'الأستاذ كريم العلوي',montant:2500,regle:true}],
  tasks: [{id:'TSK-001',objet:'الإدلاء بمذكرة',kind:'delai',priority:'haute',dossier:'DOS-2026-001',date:'2026-12-15',statut:'نشطة',level:'premiere_instance',responsable:'الأستاذ كريم العلوي',lieu:'المحكمة التجارية بالدار البيضاء'},{id:'TSK-002',objet:'تبليغ الاستدعاء',dossier:'DOS-2026-002',date:'2026-12-01',statut:'قيد الإنجاز',proKind:'commissaire',professional:'PRO-001',priority:'normale',responsable:'ذة. سلمى بناني'},{id:'TSK-003',objet:'تتبع الخبرة',dossier:'DOS-2026-001',date:'2027-01-12',statut:'نشطة',proKind:'expert',professional:'PRO-002',priority:'normale',responsable:'الأستاذ كريم العلوي'}],
  judgments: [{id:'JUD-001',dossier:'DOS-2026-004',date:'2026-10-20',outcome:'favorable',tribunal:'المحكمة الابتدائية بفاس',number:'1301/2026/218',summary:'الحكم على المشغل بأداء التعويض عن الفصل التعسفي.',level:'premiere_instance',createdAt:'2026-10-20T10:00:00.000Z'}],
  notes: [{id:'NOT-001',dossier:'DOS-2026-001',body:'الموكل يتوفر على أصول الفواتير غير المؤداة، يجب إرفاقها بالمذكرة القادمة.',level:'premiere_instance',createdAt:'2026-11-02T09:15:00.000Z'}],
  steps: [{id:'STE-001',dossier:'DOS-2026-001',date:'2026-09-20',title:'إيداع المقال الافتتاحي',description:'أداء الرسوم القضائية وتسجيل المقال بكتابة الضبط.',createdAt:'2026-09-20T10:00:00.000Z'},{id:'STE-002',dossier:'DOS-2026-001',date:'2026-10-05',title:'إنذار بالأداء',description:'توجيه إنذار للخصم عن طريق مفوض قضائي.',createdAt:'2026-10-05T10:00:00.000Z'}],
  activities: [{id:'ACT-001',dossier:'DOS-2026-001',kind:'appel',text:'مكالمة مع الموكل لتأكيد مبلغ الدين.',at:'2026-11-03T11:20:00.000Z'},{id:'ACT-002',dossier:'DOS-2026-001',kind:'systeme',text:'فتح الملف',at:'2026-09-12T08:00:00.000Z'}],
  clients:[{id:'CLI-001',nom:'شركة الأطلس',type:'Personne morale',telephone:'0522 45 67 89',email:'contact@atlas.example',ville:'الدار البيضاء',ice:'001525874000089',formeJuridique:'SARL',rc:'412589',adresse:'شارع الزرقطوني، الطابق 3',nationalite:'مغربية',profession:'توزيع المواد الغذائية',dateCreation:'2026-09-01'},{id:'CLI-002',nom:'أحمد المنصوري',type:'Personne physique',telephone:'0612 34 56 78',email:'ahmed@example.com',ville:'مكناس',cin:'D452187',nationalite:'مغربية',profession:'تاجر',dateNaissance:'1978-04-12',lieuNaissance:'مكناس',dateCreation:'2026-08-01'},{id:'CLI-003',nom:'فاطمة بنعلي',type:'Personne physique',telephone:'0661 22 33 44',email:'fatima@example.com',ville:'الرباط',dateCreation:'2026-10-01'},{id:'CLI-004',nom:'شركة الأمل',type:'Personne morale',telephone:'0537 88 55 22',email:'admin@alamal.example',ville:'فاس',dateCreation:'2026-05-20'}],
  dossiers:[{id:'DOS-2026-001',objet:'نزاع تجاري – تحصيل مستحقات',client:'شركة الأطلس',type:'Commercial',tribunal:'المحكمة التجارية بالدار البيضاء',responsable:'الأستاذ كريم العلوي',statut:'En cours',ouverture:'2026-09-12',prochaine:'2026-11-24',reference:'2026/8201/1542',level:'premiere_instance',stage:'instruction',fileStatus:'audience',clientRole:'demandeur',adversaire:'شركة النور للتوزيع',chamber:'الغرفة الثالثة',judge:'ذ. محمد بناني',archiveRef:'A-14',honoraires:15000},{id:'DOS-2026-002',objet:'نزاع عقاري',client:'أحمد المنصوري',type:'Civil',tribunal:'المحكمة الابتدائية بمكناس',responsable:'الأستاذة سلمى الإدريسي',statut:'Audience prévue',ouverture:'2026-08-06',prochaine:'2026-11-26',reference:'2026/1101/329',level:'premiere_instance',stage:'instruction',fileStatus:'audience',clientRole:'defendeur',adversaire:'عبد الرحيم الفاسي',honoraires:8000},{id:'DOS-2026-003',objet:'طلاق ونفقة',client:'فاطمة بنعلي',type:'Famille',tribunal:'محكمة الأسرة بالرباط',responsable:'الأستاذ كريم العلوي',statut:'En cours',ouverture:'2026-10-01',prochaine:'2026-12-02',reference:'2026/1502/581'},{id:'DOS-2026-004',objet:'إنهاء عقد العمل',client:'شركة الأمل',type:'Social',tribunal:'المحكمة الابتدائية بفاس',responsable:'الأستاذة سلمى الإدريسي',statut:'Clôturé',ouverture:'2026-05-20',prochaine:'',reference:'2026/1301/218',level:'premiere_instance',stage:'clos',fileStatus:'archive',clientRole:'defendeur',adversaire:'يوسف الحمداوي',closedAt:'2026-11-10',result:'favorable'}],
  audiences:[{id:'AUD-001',date:'2026-11-24',heure:'09:30',dossier:'DOS-2026-001',objet:'جلسة إعداد القضية',tribunal:'المحكمة التجارية بالدار البيضاء',statut:'Tenue',resultat:'تأخير لتبادل المذكرات'},{id:'AUD-002',date:'2026-11-26',heure:'11:00',dossier:'DOS-2026-002',objet:'جلسة المرافعة',tribunal:'المحكمة الابتدائية بمكناس',statut:'Tenue',resultat:'مهلة للتعقيب على جواب المدعى عليه'},{id:'AUD-008',date:'2026-12-18',heure:'11:00',dossier:'DOS-2026-002',objet:'جلسة المرافعة',tribunal:'المحكمة الابتدائية بمكناس',salle:'2',statut:'Reportée'},{id:'AUD-003',date:'2026-12-02',heure:'10:00',dossier:'DOS-2026-003',objet:'جلسة الصلح',tribunal:'محكمة الأسرة بالرباط',statut:'Programmée'},{id:'AUD-004',date:'2026-12-23',heure:'09:00',dossier:'DOS-2026-001',objet:'تبادل المذكرات',tribunal:'المحكمة التجارية بالدار البيضاء',salle:'4',statut:'Programmée'},{id:'AUD-005',date:'2026-12-23',heure:'10:30',dossier:'DOS-2026-002',objet:'جلسة المرافعة',tribunal:'المحكمة الابتدائية بمكناس',salle:'2',judge:'ذ. سعاد الفاسي',statut:'Programmée'},{id:'AUD-006',date:'2027-01-06',heure:'09:30',dossier:'DOS-2026-001',objet:'المداولة',tribunal:'المحكمة التجارية بالدار البيضاء',salle:'4',statut:'Programmée'},{id:'AUD-007',date:'2026-12-29',heure:'11:00',dossier:'DOS-2026-003',objet:'جلسة الصلح الثانية',tribunal:'محكمة الأسرة بالرباط',statut:'Programmée'}],
  documents:[{id:'DOC-001',nom:'دعوى أداء.pdf',dossier:'DOS-2026-001',categorie:'Acte juridique',date:'2026-10-10'},{id:'DOC-002',nom:'عقد بيع.pdf',dossier:'DOS-2026-002',categorie:'Pièce justificative',date:'2026-09-18'},{id:'DOC-003',nom:'مذكرة الدفاع.pdf',dossier:'DOS-2026-003',categorie:'Conclusions',date:'2026-11-06'}],
  factures:[{id:'FAC-2026-001',client:'شركة الأطلس',dossier:'DOS-2026-001',montant:8500,paye:5000,date:'2026-10-15',echeance:'2026-11-01'},{id:'FAC-2026-002',client:'أحمد المنصوري',dossier:'DOS-2026-002',montant:6000,paye:6000,date:'2026-10-22'},{id:'FAC-2026-003',client:'فاطمة بنعلي',dossier:'DOS-2026-003',montant:4500,paye:1000,date:'2026-11-05',echeance:'2026-12-05'}]
};
const nav=[['dashboard','Tableau de bord',LayoutDashboard],['agenda','',CalendarCheck],['calendar','',CalendarRange],['dossiers','Dossiers judiciaires',FolderOpen],['clients','Clients & mandants',Users],['audiences','Audiences',CalendarDays],['redaction','',PenLine],['consultations','',Handshake],['documents','Documents',Files],['factures','Honoraires & factures',Receipt],['analytics','',BarChart3],['memos','',FileText],['courts','',Landmark],['tasks','',ClipboardList],['expenses','',Receipt],['templates','',Files],['professionals','',Contact],['delais','',Gavel],['settings','Paramètres',SettingsIcon]];
const fields={dossiers:[['objet','Intitulé du dossier'],['description','Description','textarea'],['client','Client','client'],['type','Type de dossier','select',['Civil','Pénal','Commercial','Social','Famille','Administratif','Autre']],['tribunal','Juridiction'],['responsable','Avocat responsable'],['reference','Référence tribunal'],['statut','Statut','select',['En cours','Audience prévue','En attente','Clôturé','Archivé']],['ouverture','Date d’ouverture','date'],['prochaine','Prochaine audience','date']],clients:[['nom','Nom / raison sociale'],['type','Type','select',['Personne physique','Personne morale']],['telephone','Téléphone'],['email','Adresse e-mail','email'],['ville','Ville']],audiences:[['dossier','Dossier','dossier'],['date','Date','date'],['heure','Heure','time'],['objet','Objet de l’audience'],['tribunal','Juridiction'],['statut','Statut','select',['Programmée','Reportée','Tenue','Annulée']]],documents:[['nom','Nom du document'],['dossier','Dossier','dossier'],['categorie','Catégorie','select',['Acte juridique','Pièce justificative','Conclusions','Correspondance','Autre']],['date','Date','date']],factures:[['client','Client','client'],['dossier','Dossier','dossier'],['montant','Montant (MAD)','number'],['paye','Montant réglé (MAD)','number'],['date','Date de facturation','date'],['echeance','Date d’échéance','date']]};
const columns={dossiers:[['id','Référence'],['objet','Objet'],['client','Client'],['type','Nature'],['statut','Statut'],['prochaine','Prochaine audience']],clients:[['id','Référence'],['nom','Client'],['type','Type'],['telephone','Téléphone'],['ville','Ville']],audiences:[['date','Date'],['heure','Heure'],['dossier','Dossier'],['objet','Objet'],['statut','Statut']],documents:[['nom','Document'],['dossier','Dossier'],['categorie','Catégorie'],['date','Date']],factures:[['id','Facture'],['client','Client'],['montant','Montant'],['paye','Réglé'],['reste','Solde']]};
const expenseCategories = ['رسوم التسجيل', 'أتعاب الخبير', 'الطابع القضائي', 'مصاريف التنقل', 'أخرى'];
Object.assign(fields, {
  expenses: [['dossier', '', 'dossier'], ['categorie', '', 'select', expenseCategories], ['description', '', 'textarea'], ['montant', '', 'number'], ['supplier'], ['date', '', 'date']],
  courts: [['nom'], ['type', '', 'select', courtTypes], ['ville'], ['adresse'], ['telephone', '', 'tel'], ['email', '', 'email']],
  memos: [['dossier', '', 'dossier'], ['nom'], ['type', '', 'select', memoTypes], ['date', '', 'date'], ['echeance', '', 'date'], ['statut', '', 'select', taskStates], ['notes', '', 'textarea']],
  tasks: [['dossier', '', 'dossier'], ['objet', '', 'suggest', procedureTypes], ['kind', '', 'select', procedureKinds], ['proKind', '', 'select', proLinkKinds], ['professional', '', 'professional'], ['date', '', 'date'], ['statut', '', 'select', procedureStates], ['lieu', '', 'suggest', []], ['priority', '', 'select', priorities], ['responsable'], ['notes', '', 'textarea']],
  professionals: [['nom'], ['kind', '', 'select', proKinds], ['specialty'], ['ville'], ['tribunal', '', 'court'], ['telephone'], ['email', '', 'email'], ['adresse'], ['notes', '', 'textarea']],
});
// Fiche mandant : identité selon le type (personne physique ou société), puis contact et notes.
fields.clients = [['type', '', 'select', ['Personne physique', 'Personne morale']], ['nom'], ['cin'], ['ice'], ['formeJuridique'], ['rc'],
  ['telephone', '', 'tel'], ['email', '', 'email'], ['adresse'], ['ville'], ['nationalite'], ['dateNaissance', '', 'date'], ['lieuNaissance'],
  ['profession'], ['notes', '', 'textarea']];
/** Champs propres à un seul type de mandant. */
const clientKindFields = { 'Personne morale': new Set(['cin', 'dateNaissance', 'lieuNaissance']), 'Personne physique': new Set(['ice', 'formeJuridique', 'rc']) };
/** Champs que l'API des parties ne conserve pas encore : masqués en mode serveur pour ne rien perdre en silence. */
const localOnlyFields = { audiences: new Set(['judge']), clients: new Set(['ice', 'adresse', 'notes', 'formeJuridique', 'rc', 'nationalite', 'dateNaissance', 'lieuNaissance', 'profession']) };
fields.delais = [['dossier', '', 'dossier'], ['voie', '', 'select', RULES.map(rule => rule.id)], ['jugement', '', 'date'], ['notification', '', 'date'], ['etranger', '', 'checkbox'], ['jours', '', 'number'], ['statut', '', 'select', ['A faire', 'Exercé', 'Sans objet']], ['notes', '', 'textarea']];
// La création et la modification des dossiers se font sur une page dédiée (DossierForm.jsx), sans fenêtre modale.
delete fields.dossiers;
fields.audiences = [['dossier', '', 'dossier'], ['tribunal', '', 'court'], ['date', '', 'date'], ['heure', '', 'time'], ['salle'], ['judge'], ['responsable'], ['hearingType', '', 'select', hearingTypes], ['statut', '', 'select', ['Programmée', 'Reportée', 'Tenue', 'Annulée']], ['objet'], ['resultat'], ['notes', '', 'textarea']];
fields.documents = [['dossier', '', 'dossier'], ['nom'], ['categorie', '', 'select', documentTypes], ['date', '', 'date'], ['tags'], ['prive', '', 'checkbox']];
fields.factures = [['numero'], ['invoiceStatus', '', 'select', invoiceStates], ['dossier', '', 'dossier'], ['client', '', 'client'], ['date', '', 'date'], ['echeance', '', 'date'], ['tva', '', 'number'], ['paye', '', 'number'], ['notes', '', 'textarea']];
for (const [key, keys] of Object.entries({
  expenses: ['categorie', 'dossier', 'client', 'montant', 'date'],
  courts: ['nom', 'type', 'ville', 'adresse', 'telephone', 'email'],
  memos: ['nom', 'type', 'dossier', 'echeance', 'statut'],
  delais: ['dossier', 'voie', 'notification', 'echeance', 'limite', 'article', 'statut'],
  tasks: ['objet', 'dossier', 'date', 'statut'],
  documents: ['nom', 'fileName', 'categorie', 'prive', 'dossier', 'date'],
  audiences: ['date', 'heure', 'dossier', 'tribunal', 'hearingType', 'objet', 'statut'],
  factures: ['numero', 'client', 'montant', 'paye', 'reste', 'echeance', 'invoiceStatus'],
})) columns[key] = keys.map(field => [field]);
const titles = { consultations: 'الاستشارات', dashboard: 'لوحة التحكم', analytics: 'لوحة التحليلات', dossiers: 'الملفات القضائية', clients: 'الموكلون', audiences: 'الجلسات', redaction: 'أجندة الكتابة', calendar: 'التقويم والمواعيد', documents: 'الوثائق', factures: 'الأتعاب والفواتير', settings: 'الإعدادات', courts: 'سجل المحاكم', memos: 'المذكرات', tasks: 'الإجراءات', professionals: 'المهنيون القضائيون', expenses: 'مصاريف الملفات', templates: 'النماذج', delais: serverMode ? 'الآجال والتنبيهات' : 'آجال الطعن', agenda: 'جدول اليوم' };
const fieldLabels = {
  proKind: 'مرتبط بـ', professional: 'المهني القضائي', lieu: 'المكان', priority: 'الأولوية', specialty: 'التخصص',
  voie: 'نوع الطعن', jugement: 'تاريخ الحكم', notification: 'تاريخ التبليغ', etranger: 'لا موطن للطرف بالمغرب', jours: 'عدد الأيام (يدوي، اختياري)',
  limite: 'آخر يوم (أيام كاملة)', article: 'المرجع القانوني', ice: 'التعريف الموحد (ICE)',
  formeJuridique: 'الشكل القانوني', rc: 'رقم السجل التجاري', nationalite: 'الجنسية', dateNaissance: 'تاريخ الازدياد',
  lieuNaissance: 'مكان الازدياد', profession: 'المهنة / النشاط',
  clientRole: 'صفة الموكل في الملف', adversaire: 'الخصوم (افصل بينهم بفاصلة)', adversaireRole: 'صفة الخصم في الملف', level: 'الدرجة',
  stage: 'مرحلة التقاضي', fileStatus: 'وضعية الملف', appealCourt: 'محكمة الاستئناف', chamber: 'الغرفة', judge: 'القاضي المقرر',
  theirRef: 'مرجعهم', archiveRef: 'مرجع الأرشيف', honoraires: 'الأتعاب المتفق عليها (د.م.)',
  cin: 'رقم البطاقة الوطنية', supplier: 'المورد', adresse: 'العنوان', notes: 'ملاحظات', salle: 'القاعة', hearingType: 'نوع الجلسة', resultat: 'النتيجة', tags: 'وسوم', prive: 'علامة السرية', fileName: 'اسم المرفق', numero: 'رقم الفاتورة', invoiceStatus: 'حالة الفاتورة', tva: 'نسبة الضريبة (%)', id: 'المرجع', objet: 'الموضوع', description: 'وصف الملف', client: 'الموكل', type: 'النوع',
  tribunal: 'المحكمة', responsable: 'المحامي المسؤول', reference: 'مرجع المحكمة', statut: 'الحالة',
  ouverture: 'تاريخ فتح الملف', prochaine: 'الجلسة المقبلة', nom: 'الاسم', telephone: 'الهاتف',
  email: 'البريد الإلكتروني', ville: 'المدينة', dossier: 'الملف', date: 'التاريخ', heure: 'الساعة',
  categorie: 'الفئة', montant: 'المبلغ (د.م.)', paye: 'المبلغ المسدد (د.م.)', reste: 'المبلغ المتبقي', echeance: 'تاريخ الاستحقاق',
};
const optionLabels = {
  'A faire': 'مفتوح', 'Exercé': 'تمت ممارسته', 'Sans objet': 'دون موضوع', Consultation: 'استشارة', 'Rendez-vous': 'موعد',
  ...Object.fromEntries(RULES.map(rule => [rule.id, rule.ar])),
  ...caseLabels, 'Personne physique': 'شخص ذاتي', 'Personne morale': 'شخص اعتباري',
  'Programmée': 'مبرمجة', 'Reportée': 'مؤجلة', Tenue: 'منعقدة', 'Annulée': 'ملغاة',
  'Acte juridique': 'محرر قانوني', 'Pièce justificative': 'وثيقة إثبات', Conclusions: 'مذكرة', Correspondance: 'مراسلة',
};
const translate = value => optionLabels[value] || value;
const dateToday = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Africa/Casablanca' }).format(new Date());
const remaining = row => Number(row.montant || 0) - Number(row.paye || 0);
const dateKeys = ['date', 'prochaine', 'echeance', 'ouverture', 'limite', 'jugement', 'notification'];
const deadlineProblems = {
  incomplete: 'أدخل تاريخ الحكم وتاريخ التبليغ.',
  order: 'تاريخ التبليغ يسبق تاريخ الحكم.',
  manual: 'هذا الأجل غير محسوب تلقائيا: أدخل عدد الأيام.',
};
const storage = 'avocium-demo-v1';
/** Libellés propres à un formulaire (procédure, professionnel). */
const modalLabels = { tasks: { objet: 'نوع الإجراء', date: 'الأجل', kind: 'الصنف', responsable: 'المكلفون (افصل بينهم بفاصلة)' }, professionals: { nom: 'الاسم الكامل', kind: 'النوع' } };
const optional = new Set(['clientRole', 'adversaire', 'adversaireRole', 'level', 'stage', 'fileStatus', 'appealCourt', 'chamber', 'judge', 'theirRef', 'archiveRef', 'honoraires', 'cin', 'ice', 'adresse', 'notes', 'formeJuridique', 'rc', 'nationalite', 'dateNaissance', 'lieuNaissance', 'profession', 'description', 'ouverture', 'prochaine', 'reference', 'responsable', 'telephone', 'email', 'ville', 'heure', 'tribunal', 'categorie', 'paye', 'echeance']);
const addLabels = { delais: 'أجل جديد', consultations: 'موعد جديد', clients: 'موكل جديد', audiences: 'جلسة جديدة', documents: 'وثيقة جديدة', factures: 'فاتورة جديدة', courts: 'محكمة جديدة', memos: 'مذكرة جديدة', tasks: 'إضافة إجراء', professionals: 'إضافة مهني', expenses: 'مصروف جديد' };
const starts = { delais: 'DEL', consultations: 'CON', dossiers: 'DOS', clients: 'CLI', audiences: 'AUD', documents: 'DOC', factures: 'FAC', courts: 'TRI', memos: 'MEM', tasks: 'TSK', professionals: 'PRO', expenses: 'EXP' };

/** Routes des dossiers : #/dossiers/nouveau, #/dossiers/<id> (fiche) et #/dossiers/<id>/modifier. */
function routeFromHash() {
  const match = window.location.hash.match(/^#\/dossiers\/([^/?#]+)(\/modifier)?/);
  if (!match) return { id: '', mode: '' };
  let id;
  try { id = decodeURIComponent(match[1]); } catch { return { id: '', mode: '' }; }
  if (id === 'nouveau') return { id: '', mode: 'new' };
  return { id, mode: match[2] ? 'edit' : 'view' };
}

/** Fiche mandant : #/clients/<id>. */
function clientFromHash() {
  const match = window.location.hash.match(/^#\/clients\/([^/?#]+)/);
  try { return match ? decodeURIComponent(match[1]) : ''; } catch { return ''; }
}

/** Référence interne lisible et séquentielle par année : DOS-2026-005. */
function nextCaseId(dossiers, today) {
  const year = today.slice(0, 4);
  const used = dossiers.map(row => row.id.match(new RegExp(`^DOS-${year}-(\\d+)$`))?.[1]).filter(Boolean).map(Number);
  return `DOS-${year}-${String(Math.max(0, ...used) + 1).padStart(3, '0')}`;
}

/**
 * Mode serveur : dossiers, mandants, audiences et pièces viennent de l'API ; les autres rubriques (factures, tâches,
 * mémos, frais, modèles, paramètres) restent dans ce navigateur, sous une clé propre au cabinet, sans données de démonstration.
 */
const localOnly = { ...initial, writing: [], professionals: [], delais: [], consultations: [], tasks: [], judgments: [], notes: [], steps: [], activities: [], memos: [], expenses: [], motions: [], legalRefs: [], factures: [], dossiers: [], clients: [], audiences: [], documents: [] };
const localKey = cabinetId => `avocium-poste-v1:${cabinetId}`;
function loadLocal(cabinetId) {
  try {
    const saved = JSON.parse(localStorage.getItem(localKey(cabinetId)));
    if (saved) return { ...localOnly, ...saved, consultations: (saved.consultations || []).map(normalizeConsultation), settings: withDefaults(saved.settings), dossiers: [], clients: [], audiences: [], documents: [] };
  } catch {}
  return localOnly;
}
const roleLabels = { ASSOCIE: 'شريك', AVOCAT: 'محام', SECRETAIRE: 'كتابة', COMPTABLE: 'محاسبة', ADMIN: 'إدارة تقنية', CLIENT: 'موكل' };
const serverPages = new Set(['dashboard', 'calendar', 'analytics', 'dossiers', 'clients', 'audiences', 'documents', 'settings', 'delais']);
// Pages propres au mode serveur (lot P2) : absentes du menu en démonstration locale.
const serverOnly = new Set();
const shownNav = nav.filter(([id]) => serverMode || !serverOnly.has(id));
/** Écrans « fiche » (dossier, client) : le retour vers l'écran d'origine rétablit sa position de défilement. */
const isDetailView = key => key.startsWith('dossier:') || key.startsWith('client:');

function load() {
  if (serverMode) return localOnly;
  try {
    const saved = JSON.parse(localStorage.getItem(storage) ?? localStorage.getItem('lexcabinet-demo-v1'));
    if (saved && ['dossiers', 'clients', 'audiences', 'documents', 'factures'].every(key => Array.isArray(saved[key]))) return { ...initial, ...saved, consultations: (saved.consultations || initial.consultations).map(normalizeConsultation), settings: withDefaults(saved.settings) };
  } catch {}
  return initial;
}

function display(row, key, settings) {
  const value = row[key];
  // Libellés paramétrés par le cabinet (types, statuts de dossier, catégories de pièces).
  const configured = settings && { type: settings.caseTypes, statut: settings.caseStatuses, categorie: settings.documentCategories }[key]?.find(item => item.id === value);
  if (configured) return configured.ar;
  if (key === 'prive') return value ? 'سري' : '—';
  if (key === 'etranger') return value ? 'نعم' : '—';
  if (key === 'voie') return translate(value) || '—';
  if (key === 'numero') return value || row.id;
  if (key === 'invoiceStatus') return value || 'صادرة';
  if (key === 'reste') return money(remaining(row));
  if (key === 'montant' || key === 'paye') return money(value);
  if (dateKeys.includes(key)) return value ? value.split('-').reverse().join('/') : '—';
  return (['statut', 'type', 'categorie'].includes(key) ? translate(value) : value) || '—';
}

export default function App() {
  const [data, setData] = useState(load);
  // Mode serveur : session (null = déconnecté, 'verification' = en cours), chargement et limites d'affichage.
  const [session, setSession] = useState(serverMode ? 'verification' : null);
  const [loading, setLoading] = useState(false);
  const [limits, setLimits] = useState({});
  const dataRef = useRef(data);
  const queue = useRef(Promise.resolve());
  useEffect(() => { dataRef.current = data; }, [data]);
  const [page, setPage] = useState(() => {
    if (routeFromHash().mode) return 'dossiers';
    if (clientFromHash()) return 'clients';
    // « المواعيد » est fusionnée dans « التقويم والمواعيد » : l'ancienne adresse y mène.
    const path = window.location.pathname.slice(1) === 'rendezvous' ? 'calendar' : window.location.pathname.slice(1);
    return Object.hasOwn(titles, path) && (serverMode || !serverOnly.has(path)) ? path : 'dashboard';
  });
  const [route, setRoute] = useState(routeFromHash);
  const caseId = route.id;
  const [clientId, setClientId] = useState(clientFromHash);
  /** Valeurs reprises dans un nouveau dossier ouvert depuis la fiche d'un mandant. */
  const [casePreset, setCasePreset] = useState(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('');
  const [mobile, setMobile] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [view, setView] = useState(() => ({ tasks: 'month', memos: 'cards', factures: 'grouped' })[page] || 'table');
  const [category, setCategory] = useState('');
  const [caseFilter, setCaseFilter] = useState('');
  const [source, setSource] = useState('all');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState(null);
  const [consultForm, setConsultForm] = useState(null);
  const [rollDay, setRollDay] = useState(null);
  /** Consultation à rattacher au prochain dossier créé (« فتح ملف » depuis la liste des consultations). */
  const consultToLink = useRef('');
  const [toast, setToast] = useState('');

  useEffect(() => {
    try {
      if (!serverMode) localStorage.setItem(storage, JSON.stringify(data));
      else if (session?.cabinetId) localStorage.setItem(localKey(session.cabinetId), JSON.stringify(Object.fromEntries(Object.entries(data).filter(([key]) => !SERVER_COLLECTIONS.includes(key)))));
    }
    catch { setToast('تعذر حفظ البيانات في المتصفح.'); }
  }, [data, session]);

  async function loadServer(current) {
    // Compte client (portail) : pas de chargement des données du cabinet, l'écran portail lit ses propres routes.
    if (current?.role === 'CLIENT') return;
    setLoading(true);
    try {
      const loaded = await chargerTout(dateToday());
      setLimits(loaded.limites);
      setData({ ...loadLocal(current.cabinetId), ...loaded });
    } catch (failure) { setToast(failure.message); }
    finally { setLoading(false); }
  }
  // Reprise de session au chargement de la page (cookie HttpOnly) ; expiration signalée par api.js.
  useEffect(() => {
    if (!serverMode) return;
    auth.moi().then(current => {
      setCsrf(current.csrfToken);
      setSession(current.etatMfa === 'OK' ? current : { ...current, partial: true });
      if (current.etatMfa === 'OK') loadServer(current);
    }).catch(() => setSession(null));
    const expired = () => { setSession(null); setData(localOnly); };
    window.addEventListener('avocium:session-expiree', expired);
    return () => window.removeEventListener('avocium:session-expiree', expired);
  }, []);

  /** Recharge la fiche ouverte après une action du lot P2 (instances, audiences, publications). */
  async function reloadCase(id) {
    try {
      const next = fusionner(dataRef.current, id, await rechargerDossier(id));
      dataRef.current = next;
      setData(next);
    } catch (failure) { setToast(failure.message); }
  }

  async function refreshAfter(result) {
    let next = dataRef.current;
    for (const id of result.dossiers) next = fusionner(next, id, await rechargerDossier(id));
    if (result.clients) next = { ...next, clients: await rechargerClients() };
    dataRef.current = next;
    setData(next);
  }

  /**
   * Point d'entrée unique des modifications faites à l'écran. Mode local : état + localStorage.
   * Mode serveur : affichage immédiat, puis appels API dans l'ordre ; en cas de refus, retour à l'état
   * précédent et rechargement depuis le serveur (aucune modification n'est perdue en silence).
   */
  function commit(change) {
    if (!serverMode) return setData(change);
    const before = dataRef.current;
    const after = typeof change === 'function' ? change(before) : change;
    dataRef.current = after;
    setData(after);
    queue.current = queue.current.then(async () => {
      try { await refreshAfter(await synchroniser(before, after, after.settings)); }
      catch (failure) {
        dataRef.current = before;
        setData(before);
        setToast(failure instanceof Unsupported ? failure.message : failure.message || 'تعذر حفظ التعديل على الخادم.');
        if (!(failure instanceof Unsupported)) await loadServer(session);
      }
    });
    return queue.current;
  }

  // Fiche ouverte : chargement du détail (procédure, parties, audiences et pièces du dossier).
  useEffect(() => {
    if (!serverMode || !route.id || session?.etatMfa !== 'OK') return;
    const row = dataRef.current.dossiers.find(item => item.id === route.id);
    if (row?._full) return;
    rechargerDossier(route.id).then(loaded => { const next = fusionner(dataRef.current, route.id, loaded); dataRef.current = next; setData(next); })
      .catch(failure => setToast(failure.message));
  }, [route.id, session, loading]);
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

  useEffect(() => {
    const sync = () => {
      const next = routeFromHash();
      setRoute(next);
      if (next.mode) setPage('dossiers');
      const client = clientFromHash();
      setClientId(client);
      if (client) setPage('clients');
    };
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, []);

  // Défilement : haut de page à chaque changement d'écran, position retrouvée au retour d'une fiche vers sa liste.
  const viewKey = route.mode === 'new' ? 'dossier:nouveau' : route.id ? `dossier:${route.id}:${route.mode}` : clientId ? `client:${clientId}` : `page:${page}`;
  useScrollMemory(viewKey, isDetailView);
  useTopbarHeight();
  useActiveInView('.arabic-shell .sidebar nav', [page, mobile]);

  const openCase = id => { window.location.hash = `/dossiers/${encodeURIComponent(id)}`; };
  const editCase = row => { window.location.hash = `/dossiers/${encodeURIComponent(row.id)}/modifier`; };
  const newCase = (preset = null) => { setCasePreset(preset); window.location.hash = '/dossiers/nouveau'; };
  const openClient = id => { window.location.hash = `/clients/${encodeURIComponent(id)}`; };
  const leaveCase = () => {
    if (window.location.hash) window.history.pushState(null, '', window.location.pathname + window.location.search);
    setRoute({ id: '', mode: '' });
    setClientId('');
  };

  /**
   * Enregistrement depuis la page dossier : nouveau client, dossier et pièces jointes en une fois.
   * Les pièces sont écrites d'abord ; en cas d'échec rien n'est enregistré et le formulaire garde la saisie.
   */
  function linkConsultation(caseId) {
    const consultId = consultToLink.current;
    if (!consultId) return;
    consultToLink.current = '';
    setData(previous => ({ ...previous, consultations: previous.consultations.map(row => row.id === consultId ? { ...row, dossier: caseId } : row) }));
  }

  /** Mandant de la consultation ; un prospect devient mandant (nom et téléphone) au moment d'ouvrir un dossier ou de facturer. */
  function clientForConsultation(row) {
    if (row.who !== 'prospect') return row.client;
    const name = row.prospectName.trim();
    const existing = data.clients.find(client => client.nom.trim() === name);
    commit(previous => ({
      ...previous,
      clients: existing ? previous.clients : [{ id: `CLI-${crypto.randomUUID()}`, nom: name, type: 'Personne physique', telephone: row.prospectPhone || '', dateCreation: dateToday() }, ...previous.clients],
      consultations: previous.consultations.map(item => item.id === row.id ? { ...item, who: 'client', client: name, prospectName: '', prospectPhone: '' } : item),
    }));
    if (!existing) setToast(`أضيف «${name}» إلى الموكلين.`);
    return name;
  }
  const consultationActions = {
    onAdd: preset => setConsultForm(preset?.date ? { date: preset.date } : {}),
    onEdit: row => setConsultForm(row),
    onStatus: (row, statut) => setData(previous => ({ ...previous, consultations: previous.consultations.map(item => item.id === row.id ? { ...item, statut } : item) })),
    onDelete: row => {
      if (!window.confirm(`حذف الاستشارة ${row.reference || ''}؟`)) return;
      setData(previous => ({ ...previous, consultations: previous.consultations.filter(item => item.id !== row.id) }));
      setToast('تم الحذف.');
    },
    onToCase: row => { const client = clientForConsultation(row); consultToLink.current = row.id; newCase({ client, objet: row.objet || '' }); },
    onToInvoice: row => {
      const client = clientForConsultation(row);
      const amount = Number(row.montant) || 0;
      start('factures', null, { client, dossier: row.dossier || '', consultation: row.id, paye: row.regle ? amount : 0, notes: row.reference || '',
        lines: [{ ...newInvoiceLine(), objet: `${row.ctype || 'استشارة قانونية'} — ${row.objet || ''}`, price: amount }] });
    },
    onOpenCase: openCase,
    onOpenInvoice: id => { const invoice = data.factures.find(row => row.id === id); navigate('factures'); if (invoice) setPreview(invoice); },
  };
  /** « تمت الكتابة » : un mémoire passe à l'état terminé ; un écrit tiré d'une audience est noté dans data.writing. */
  function markWritten(row, done) {
    const at = dateToday();
    if (row.source === 'memo') commit(previous => ({ ...previous, memos: previous.memos.map(item => item.id === row.memoId ? { ...item, statut: done ? 'مكتملة' : taskStates[0], doneAt: done ? at : undefined } : item) }));
    else commit(previous => ({ ...previous, writing: [...(previous.writing || []).filter(item => item.id !== row.key), ...(done ? [{ id: row.key, at }] : [])] }));
    setToast(done ? 'سُجلت المذكرة كمكتوبة.' : 'أُرجعت إلى «للكتابة».');
  }

  /** Ajout rapide depuis le calendrier : rendez-vous, tâche et mémoire sont créés ; la جلسة ouvre son formulaire complet. */
  function createEvent({ kind, title, date, time, dossier, where, who }) {
    const today = dateToday();
    const related = data.dossiers.find(row => row.id === dossier);
    if (kind === 'hearing') { start('audiences', null, { dossier, date, heure: time, objet: title, tribunal: where || related?.tribunal || '', responsable: who || related?.responsable || '' }); return; }
    if (kind === 'meeting') {
      const record = normalizeConsultation({ id: `CON-${crypto.randomUUID()}`, reference: nextConsultRef(data.consultations, today), who: 'client', client: related?.client || '', ctype: 'موعد',
        objet: title, date, heure: time, duree: 30, mode: 'cabinet', responsable: who, montant: 0, statut: 'en_attente', notes: where, dossier: dossier || '' });
      commit(previous => ({ ...previous, consultations: [record, ...previous.consultations] }));
    } else if (kind === 'task') {
      commit(previous => ({ ...previous, tasks: [{ id: `TSK-${crypto.randomUUID()}`, objet: title, dossier, date, heure: time, responsable: who, lieu: where, statut: taskStates[0] }, ...previous.tasks] }));
    } else {
      commit(previous => ({ ...previous, memos: [{ id: `MEM-${crypto.randomUUID()}`, nom: title, dossier, type: memoTypes[0], date: today, echeance: date, statut: taskStates[0], notes: [who && `المكلف: ${who}`, where].filter(Boolean).join(' · ') }, ...previous.memos] }));
    }
    setToast('أضيف إلى التقويم.');
  }
  const editRecord = (section, row) => section === 'consultations' ? setConsultForm(row) : start(section, row);
  const causeList = date => { navigate('audiences'); setRollDay(date); };

  function saveConsultation(record) {
    setData(previous => ({ ...previous, consultations: previous.consultations.some(row => row.id === record.id)
      ? previous.consultations.map(row => row.id === record.id ? record : row) : [record, ...previous.consultations] }));
    setConsultForm(null);
    setToast('تم حفظ الاستشارة.');
  }

  async function saveCase({ record, newClient, attachments }) {
    if (serverMode) return saveCaseServer({ record, newClient, attachments });
    const today = dateToday();
    const isNew = !record.id;
    const id = record.id || nextCaseId(data.dossiers, today);
    const client = newClient && { id: `CLI-${crypto.randomUUID()}`, ...newClient, dateCreation: today };
    const now = new Date().toISOString();
    const docs = attachments.map(item => ({ id: `DOC-${crypto.randomUUID()}`, nom: item.nom.trim() || item.file.name, dossier: id, categorie: item.categorie, date: today, fileName: item.file.name, level: record.level, createdAt: now }));
    const stored = [];
    try {
      for (const [index, doc] of docs.entries()) { await archiveFile(doc.id, attachments[index].file); stored.push(doc.id); }
    } catch {
      for (const docId of stored) await archiveFile(docId, null).catch(() => {});
      setToast('تعذر حفظ المرفقات في هذا المتصفح. لم يُحفظ شيء، وما زالت بياناتك في النموذج.');
      return false;
    }
    const saved = { ...record, id, client: client ? client.nom : record.client };
    const log = text => ({ id: newId('ACT'), dossier: id, kind: 'systeme', text, at: now });
    const entries = [log(isNew ? 'فتح الملف' : 'تعديل معلومات الملف'), ...(client ? [log(`إضافة الموكل ${client.nom}`)] : []), ...(docs.length ? [log(`إرفاق ${docs.length} وثيقة`)] : [])];
    setData(previous => ({
      ...previous,
      dossiers: isNew ? [saved, ...previous.dossiers] : previous.dossiers.map(row => row.id === id ? saved : row),
      clients: client ? [client, ...previous.clients] : previous.clients,
      documents: [...docs, ...previous.documents],
      activities: [...entries, ...(previous.activities || [])],
    }));
    if (isNew) linkConsultation(id);
    setToast(isNew ? 'تم إنشاء الملف.' : 'تم حفظ التعديلات.');
    openCase(id);
    return true;
  }

  /** Enregistrement sur le serveur : dossier (avec client, adversaires, juridiction), audience prévue, puis pièces. */
  async function saveCaseServer({ record, newClient, attachments }) {
    let id = record.id;
    try {
      if (!id) {
        id = (await api.post('/dossiers', corpsCreation(record, dataRef.current, data.settings, newClient))).id;
        if (record.prochaine) await api.post(`/dossiers/${id}/audiences`, { date: record.prochaine, ...(record.tribunal ? { tribunal: record.tribunal } : {}) });
      } else {
        let base = dataRef.current;
        if (newClient) {
          await api.post('/parties', { type: newClient.type === 'Personne morale' ? 'MORALE' : 'PHYSIQUE', nom: newClient.nom, ...(newClient.cin ? { identifiant: newClient.cin } : {}), ...(newClient.telephone ? { telephone: newClient.telephone } : {}), ...(newClient.email ? { email: newClient.email } : {}), ...(newClient.ville ? { adresse: newClient.ville } : {}) });
          base = { ...base, clients: await rechargerClients() };
        }
        const previous = base.dossiers.find(row => row.id === id);
        const next = { ...previous, ...record, client: newClient ? newClient.nom : record.client };
        await synchroniser(base, { ...base, dossiers: base.dossiers.map(row => row.id === id ? next : row) }, data.settings);
      }
    } catch (failure) {
      setToast(failure.message || 'تعذر حفظ الملف على الخادم. ما زالت بياناتك في النموذج.');
      if (record.id) await loadServer(session);
      return false;
    }
    const failed = [];
    for (const item of attachments) {
      try { await api.upload(`/dossiers/${id}/documents`, { titre: item.nom.trim() || item.file.name, categorie: item.categorie || 'مرفق', confidentiel: 'false' }, item.file); }
      catch (failure) { failed.push(`${item.file.name} (${failure.message})`); }
    }
    let next = fusionner(dataRef.current, id, await rechargerDossier(id));
    if (newClient) next = { ...next, clients: await rechargerClients() };
    const now = new Date().toISOString();
    const log = text => ({ id: newId('ACT'), dossier: id, kind: 'systeme', text, at: now });
    next = { ...next, activities: [log(record.id ? 'تعديل معلومات الملف' : 'فتح الملف'), ...(attachments.length - failed.length ? [log(`إرفاق ${attachments.length - failed.length} وثيقة (قيد الفحص الأمني)`)] : []), ...(next.activities || [])] };
    dataRef.current = next;
    setData(next);
    if (!record.id) linkConsultation(id);
    setToast(failed.length ? `تم حفظ الملف، لكن تعذر رفع: ${failed.join('، ')}. أعد إرفاقها من تبويب الوثائق.` : record.id ? 'تم حفظ التعديلات.' : 'تم إنشاء الملف.');
    openCase(id);
    return true;
  }

  async function logout() {
    try { await auth.deconnexion(); } catch {}
    setSession(null);
    setData(localOnly);
    setCsrf('');
  }

  function navigate(next, selectedFilter = '') {
    setRollDay(null);
    leaveCase();
    setPage(next);
    setView(next === 'tasks' ? 'month' : next === 'memos' ? 'cards' : next === 'factures' && !selectedFilter ? 'grouped' : 'table');
    setCategory('');
    setCaseFilter('');
    setSource('all');
    setQuery('');
    setFilter(selectedFilter);
    setMobile(false);
  }

  function start(section, row, preset = {}) {
    const today = dateToday();
    setModal(section);
    setFile(null);
    const defaults = { date: today, dateCreation: today, ouverture: today, paye: 0 };
    if (section === 'audiences') Object.assign(defaults, { statut: 'Programmée', heure: '09:00', hearingType: hearingTypes[0] });
    if (section === 'documents') defaults.categorie = data.settings.documentCategories.find(item => item.active)?.id || documentTypes[0];
    if (section === 'courts') defaults.type = courtTypes[0];
    if (section === 'memos') Object.assign(defaults, { type: memoTypes[0], statut: taskStates[0] });
    if (section === 'delais') Object.assign(defaults, { voie: 'appel', statut: 'A faire' });
    if (section === 'expenses') defaults.categorie = expenseCategories[0];
    if (section === 'clients') Object.assign(defaults, { type: 'Personne physique', nationalite: 'مغربية' });
    if (section === 'tasks') Object.assign(defaults, { statut: taskStates[0], kind: 'tache', priority: 'normale' });
    if (section === 'professionals') defaults.kind = 'commissaire';
    if (section === 'factures') Object.assign(defaults, { numero: `FAC-${today.slice(0, 4)}-${Date.now()}`, invoiceStatus: invoiceStates[0], echeance: addDays(today, 30), tva: 0, lines: [newLine()] });
    setForm(row ? { ...row, ...(section === 'factures' ? { numero: row.numero || row.id, invoiceStatus: row.invoiceStatus || 'صادرة' } : {}) } : { ...defaults, ...preset });
  }

  async function removeCase(row) {
    if (serverMode) { setToast('حذف الملفات غير متاح في وضع الخادم؛ أغلق الملف أو أرشفه بدلا من ذلك.'); return; }
    const related = caseCollections.flatMap(key => (data[key] || []).filter(item => item.dossier === row.id).map(item => [key, item]));
    const hearings = related.filter(([key]) => key === 'audiences').length;
    if (!window.confirm(`حذف الملف «${row.objet || row.id}» نهائيا؟\n\nسيحذف معه كل ما يتعلق به (${related.length} عنصرا، منها ${hearings} جلسة): الجلسات، الإجراءات، الوثائق، الأحكام، الملاحظات والفواتير.\nلا يمكن التراجع عن هذا الحذف. إذا انتهى الملف، يفضل إغلاقه بدل حذفه.`)) return;
    try {
      for (const [, item] of related) if (item.fileName) await archiveFile(item.id, null);
    } catch { setToast('تعذر حذف بعض المرفقات.'); return; }
    setData(previous => {
      const next = { ...previous, dossiers: previous.dossiers.filter(item => item.id !== row.id).map(item => item.parent === row.id ? { ...item, parent: row.parent || '' } : item) };
      for (const key of caseCollections) if (previous[key]) next[key] = previous[key].filter(item => item.dossier !== row.id);
      return next;
    });
    setModal(null);
    if (caseId === row.id) { window.location.hash = '/dossiers'; setRoute({ id: '', mode: '' }); }
    setToast('تم حذف الملف.');
  }

  function required(key) {
    if (modal === 'expenses') return ['dossier', 'categorie', 'montant', 'date'].includes(key);
    if (modal === 'audiences') return ['dossier', 'tribunal', 'date', 'heure', 'hearingType', 'statut'].includes(key);
    if (modal === 'documents') return ['dossier', 'nom', 'categorie', 'date'].includes(key);
    if (modal === 'courts') return ['nom', 'type', 'ville'].includes(key);
    if (modal === 'memos') return ['dossier', 'nom'].includes(key);
    if (modal === 'tasks') return ['objet', 'date', 'statut'].includes(key);
    if (modal === 'professionals') return ['nom', 'kind'].includes(key);
    if (modal === 'delais') return ['dossier', 'voie', 'notification', 'statut'].includes(key);
    // Une facture de consultation peut ne se rattacher à aucun dossier.
    if (modal === 'factures') return ['numero', 'invoiceStatus', 'client', 'date', ...(form.consultation ? [] : ['dossier'])].includes(key);
    return !optional.has(key);
  }

  async function save(event) {
    event.preventDefault();
    if (busy) return;
    if (formFields.some(([key]) => required(key) && !String(form[key] ?? '').trim())) {
      setToast('يرجى ملء الحقول المطلوبة.');
      return;
    }
    if (modal === 'documents' && !form.id && !file) {
      setToast('يرجى اختيار ملف لإرفاقه.');
      return;
    }
    const record = { ...form, id: form.id || `${starts[modal]}-${crypto.randomUUID()}` };
    if (modal === 'delais') {
      const result = computeDeadline(form, data.dossiers.find(row => row.id === form.dossier)?.type);
      if (result.problem) { setToast(deadlineProblems[result.problem]); return; }
      Object.assign(record, { article: result.article, echeance: result.prudent, limite: result.limit });
    }
    if (modal === 'expenses') {
      const dossier = data.dossiers.find(row => row.id === record.dossier);
      record.montant = Number(record.montant);
      if (!dossier || !Number.isFinite(record.montant) || record.montant <= 0) {
        setToast('اختر ملفاً وأدخل مبلغاً أكبر من الصفر.');
        return;
      }
      delete record.client;
    }
    if (modal === 'factures') {
      record.montant = form.lines ? invoiceTotals(form.lines, form.tva).total : Number(form.montant);
      if (!Number.isFinite(record.montant) || record.montant <= 0 || Number(form.paye || 0) > record.montant || (form.echeance && form.echeance < form.date)) {
        setToast('تحقق من المبلغ وتواريخ الفاتورة.');
        return;
      }
      if (data.factures.some(row => row.id !== record.id && (row.numero || row.id) === form.numero.trim())) {
        setToast('رقم الفاتورة مستخدم بالفعل.');
        return;
      }
      record.numero = form.numero.trim();
    }
    if (file) {
      setBusy(true);
      try {
        await archiveFile(record.id, file);
        record.fileName = file.name;
      } catch {
        setToast('تعذر حفظ المرفق في المتصفح.');
        return;
      } finally { setBusy(false); }
    }
    if (modal === 'clients') {
      record.nom = record.nom.trim();
      if (data.clients.some(row => row.id !== record.id && row.nom.trim() === record.nom)) { setToast('يوجد موكل بهذا الاسم بالفعل.'); return; }
    }
    // Les dossiers, factures et rendez-vous désignent le mandant par son nom : un renommage les suit.
    const renamed = modal === 'clients' && form.id && data.clients.find(row => row.id === form.id)?.nom;
    const follow = (rows, local) => rows && renamed && renamed !== record.nom && local ? rows.map(row => row.client === renamed ? { ...row, client: record.nom } : row) : rows;
    commit(previous => ({ ...previous, [modal]: form.id ? previous[modal].map(row => row.id === form.id ? record : row) : [record, ...previous[modal]],
      ...(modal === 'clients' ? { dossiers: follow(previous.dossiers, !serverMode), factures: follow(previous.factures, true), consultations: follow(previous.consultations, true) } : {}),
      ...(modal === 'factures' && record.consultation ? { consultations: previous.consultations.map(row => row.id === record.consultation ? { ...row, facture: record.id } : row) } : {}) }));
    setModal(null);
    // Nouveau mandant : sa fiche s'ouvre (en mode serveur l'identifiant n'est connu qu'après la réponse de l'API).
    if (modal === 'clients' && !form.id && !serverMode) openClient(record.id);
    setToast(serverMode && SERVER_COLLECTIONS.includes(modal) ? 'جارٍ الحفظ على الخادم…' : 'تم الحفظ.');
  }

  async function fetchAttachment(row) {
    if (serverMode && row._versionId) {
      try {
        const blob = await api.blob(`/documents/versions/${row._versionId}/contenu`);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = row.fileName || row.nom;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch (failure) { setToast(failure.message); }
      return;
    }
    try {
      if (!await downloadAttachment(row.id, row.fileName)) setToast('المرفق غير متاح في هذا المتصفح.');
    } catch { setToast('تعذر تنزيل المرفق.'); }
  }

  async function remove(section, row) {
    if (section === 'dossiers') return removeCase(row);
    if (section === 'clients') {
      const linked = data.dossiers.filter(item => item.client === row.nom).length;
      if (linked) { setToast(`لا يمكن حذف موكل له ${linked === 1 ? 'ملف' : linked + ' ملفات'}؛ احذف ملفاته أو انقلها أولا.`); return false; }
    }
    if (!window.confirm('هل تريد حذف هذا السجل نهائياً؟')) return false;
    if (row.fileName) {
      try { await archiveFile(row.id, null); } catch { setToast('تعذر حذف المرفق.'); return; }
    }
    commit(previous => ({ ...previous, [section]: previous[section].filter(item => item.id !== row.id) }));
    setModal(null);
    setToast(serverMode && SERVER_COLLECTIONS.includes(section) ? 'جارٍ الحذف على الخادم…' : 'تم الحذف.');
    return true;
  }

  function exportRows(section, rows = data[section]) {
    const keys = columns[section].map(([key]) => key);
    downloadCsv('avocium-' + section, [keys.map(key => fieldLabels[key]),
      ...rows.map(row => keys.map(key => key === 'reste' ? remaining(row) : key === 'paye' || key === 'montant' ? Number(row[key] || 0) : display(row, key, data.settings)))]);
  }

  const term = query.trim().toLowerCase();
  const today = dateToday();
  const entries = page === 'tasks'
    ? [...(source !== 'hearings' ? data.tasks : []), ...(source !== 'tasks' ? data.audiences.map(row => ({ ...row, hearing: true })) : [])]
    : page === 'expenses' ? data.expenses.map(row => ({ ...row, client: data.dossiers.find(dossier => dossier.id === row.dossier)?.client || '' }))
    : Array.isArray(data[page]) ? data[page] : [];
  const shown = entries.filter(row => {
    const relatedCase = data.dossiers.find(item => item.id === row.dossier);
    const client = data.clients.find(item => item.nom === row.client);
    const matches = !term || Object.entries(row).some(([key, value]) => String(value ?? '').toLowerCase().includes(term)
      || String(display(row, key, data.settings)).toLowerCase().includes(term))
      || [relatedCase?.objet, relatedCase?.reference, client?.telephone, client?.cin].some(value => String(value ?? '').toLowerCase().includes(term));
    const selected = !filter || (filter === 'overdue'
      ? page === 'tasks' ? !row.hearing && isOpenTask(row) && row.date < today : isOverdue(row, today)
      : filter === 'today' ? row.date === today : row.statut === filter);
    return matches && selected && (!category || (page === 'memos' ? row.type : row.categorie) === category)
      && (!caseFilter || row.dossier === caseFilter);
  });
  const open = row => start(row.hearing ? 'audiences' : page, row);
  const firm = data.settings.cabinet || {};
  /** Résultat de la recherche rapide ou d'un rappel : la fiche pour un dossier, sinon la rubrique et son formulaire. */
  const openResult = (kind, row) => {
    if (kind === 'dossiers') return openCase(row.id);
    if (kind === 'clients') return openClient(row.id);
    if (kind === 'consultations') { navigate('consultations'); return setConsultForm(row); }
    navigate(kind);
    if (fields[kind]) start(kind, row);
  };
  const alerts = reminders(data, today);
  const formFields = modal ? fields[modal].filter(([key]) => !(serverMode && localOnlyFields[modal]?.has(key))
    && !(modal === 'clients' && clientKindFields[form.type]?.has(key))) : [];
  const openClientRow = clientId && data.clients.find(row => row.id === clientId);
  const conflicts = modal === 'clients' ? findConflicts(data, { client: form.nom }) : [];
  const deadline = modal === 'delais' && computeDeadline(form, data.dossiers.find(row => row.id === form.dossier)?.type);
  const openDossier = caseId && data.dossiers.find(row => row.id === caseId);
  const controls = {
    audiences: [['table', 'قائمة'], ['month', 'شهر'], ['week', 'أسبوع'], ['board', 'كانبان']],
    expenses: [['table', 'جدول'], ['cards', 'بطاقات']],
    documents: [['table', 'جدول'], ['cards', 'بطاقات']],
    courts: [['table', 'جدول'], ['cards', 'بطاقات']],
    tasks: [['month', 'تقويم'], ['board', 'كانبان'], ['table', 'قائمة']],
    factures: [['grouped', 'بالموكل'], ['table', 'بالفاتورة']],
  };
  const actions = row => <div className="row-actions">
    {['documents', 'memos', 'factures', 'expenses'].includes(page) && <button aria-label="عرض" onClick={() => setPreview(row)}><Eye size={16}/></button>}
    {(page === 'audiences' || row.hearing) && row.date >= today && <WhatsAppButton hearing={row} data={data} firm={firm.nom || 'AVOCIUM'}/>}
    {row.fileName && <button aria-label="تنزيل المرفق" onClick={() => fetchAttachment(row)}><Download size={16}/></button>}
    {page === 'expenses' && <button aria-label="مشاركة المصروف" onClick={() => {
      const email = data.clients.find(client => client.nom === row.client)?.email || '';
      const body = [row.dossier, row.categorie, money(row.montant), row.date, row.description].filter(Boolean).join('\n');
      window.location.href = 'mailto:' + encodeURIComponent(email) + '?subject=' + encodeURIComponent('مصروف الملف ' + row.dossier) + '&body=' + encodeURIComponent(body);
    }}><Send size={16}/></button>}
    <button aria-label="تعديل" onClick={() => open(row)}><Pencil size={16}/></button>
    <button aria-label="حذف" onClick={() => remove(row.hearing ? 'audiences' : page, row)}><Trash2 size={16}/></button>
  </div>;

  // Fil d'Ariane : accueil › rubrique › dossier › action ; le dernier élément est la page courante.
  const crumbs = [];
  if (page !== 'dashboard') crumbs.push(['لوحة التحكم', '/', () => navigate('dashboard')]);
  crumbs.push([titles[page], '#/' + page, () => navigate(page)]);
  if (page === 'dossiers' && openDossier) crumbs.push([openDossier.objet || openDossier.id, `#/dossiers/${encodeURIComponent(openDossier.id)}`, () => openCase(openDossier.id)]);
  if (page === 'dossiers' && route.mode === 'edit' && openDossier) crumbs.push(['تعديل الملف']);
  if (page === 'dossiers' && route.mode === 'new') crumbs.push(['ملف جديد']);
  if (page === 'clients' && openClientRow) crumbs.push([openClientRow.nom]);

  if (serverMode && (session === 'verification' || loading && !data.dossiers.length)) {
    return <div className="login-page" dir="rtl" style={{ '--font': fontFamily(data.settings) }}><p className="login-hint" role="status">جارٍ تحميل بيانات المكتب…</p></div>;
  }
  if (serverMode && (!session || session.partial)) {
    return <div className="arabic-shell" style={{ '--font': fontFamily(data.settings) }}>
      <Login initial={session?.partial ? session : null} onSession={current => { setSession(current); loadServer(current); }}/>
    </div>;
  }

  if (serverMode && session?.role === 'CLIENT') {
    return <div className="arabic-shell" style={{ '--font': fontFamily(data.settings) }}>
      <Portail session={session} notify={setToast} onLogout={logout}/>
      {toast && <div className="toast" dir="rtl" role="status">{toast}</div>}
    </div>;
  }

  return <div className="shell arabic-shell" dir="rtl" style={{ '--font': fontFamily(data.settings) }}>
    <aside className={`sidebar ${mobile ? 'open' : ''}`} dir="rtl" aria-label="القائمة الرئيسية">
      <div className="brand"><div className="brand-icon"><Scale size={21}/></div>
        <div><strong>AVOCIUM</strong><small>إدارة المكتب القانوني</small></div>
        <button className="mobile-close" aria-label="إغلاق القائمة" onClick={() => setMobile(false)}><X size={18}/></button>
      </div>
      <nav>{shownNav.map(([id, , Icon]) => <button key={id} className={`nav-item ${page === id ? 'active' : ''}`} aria-current={page === id ? 'page' : undefined} onClick={() => navigate(id)}>
        <Icon size={19}/><span>{id === 'dashboard' ? 'لوحة التحكم' : titles[id]}</span>
      </button>)}</nav>
      <div className="side-bottom">{serverMode
        ? <div className="profile"><div className="avatar">{session.utilisateur?.nom?.[0] || 'م'}</div><div><b dir="auto">{session.utilisateur?.nom}</b><small>{roleLabels[session.role] || session.role}</small></div>
          <button className="icon-button logout" aria-label="تسجيل الخروج" title="تسجيل الخروج" onClick={logout}><LogOut size={18}/></button></div>
        : <div className="profile"><div className="avatar">م</div><div><b>إدارة المكتب</b></div></div>}</div>
    </aside>
    <main className="main" dir="rtl">
      <header className="topbar">
        <div className="breadcrumb"><button className="hamburger" aria-label="فتح القائمة" onClick={() => setMobile(true)}><Menu size={22}/></button>
          <nav className="breadcrumbs" aria-label="مسار التنقل"><ol>{crumbs.map(([text, href, go], index) => <li key={index}>
            {index > 0 && <ChevronLeft size={15} aria-hidden="true"/>}
            {index === crumbs.length - 1 ? <span aria-current="page" dir="auto">{text}</span>
              : <a href={href} dir="auto" onClick={event => { event.preventDefault(); go(); }}>{text}</a>}
          </li>)}</ol></nav>
        </div>
        <div className="topbar-tools">
          <QuickSearch data={data} onOpen={openResult}/>
          <Notifications items={alerts} today={today} onOpen={openResult}/>
          {serverMode && <span className="demo-label server-label">متصل بخادم المكتب</span>}
        </div>
      </header>
      {page === 'dashboard' ? <Dashboard data={data} today={today} userName={serverMode ? session?.utilisateur?.nom : ''} firm={firm.nom || 'AVOCIUM'}
          navigate={navigate} onOpenCase={openCase} onNewCase={() => newCase()} onAddHearing={() => start('audiences')} onAddTask={() => start('tasks')}
          onAddMeeting={() => setConsultForm({})} onToggleTask={row => { commit(previous => ({ ...previous, tasks: previous.tasks.map(item => item.id === row.id ? { ...item, statut: 'مكتملة' } : item) })); setToast('تم إنجاز المهمة.'); }}/>
        : page === 'analytics' ? <Analytics data={data} navigate={navigate}/>
        : page === 'agenda' ? <Agenda data={data} firm={firm.nom || 'AVOCIUM'} onOpen={openResult} onCase={openCase}/>
        : page === 'delais' && serverMode ? <Delais data={data} notify={setToast} onOpenCase={openCase}/>
        : page === 'tasks' ? <Procedures data={data} today={today} onAdd={preset => start('tasks', null, preset)} onEdit={row => start('tasks', row)} onDelete={row => remove('tasks', row)}
          onOpenCase={openCase} onOpenDelais={() => navigate('delais')}
          onStatus={(row, statut) => { commit(previous => ({ ...previous, tasks: previous.tasks.map(item => item.id === row.id ? { ...item, statut, ...(statut === 'مكتملة' ? { doneAt: dateToday() } : {}) } : item) })); setToast('تم تحديث حالة الإجراء.'); }}/>
        : page === 'professionals' ? <Professionals rows={data.professionals || []} onAdd={preset => start('professionals', null, preset)} onEdit={row => start('professionals', row)} onDelete={row => remove('professionals', row)}/>
        : page === 'templates' ? <Templates rows={data.templates} cases={data.dossiers} clients={data.clients} firm={firm.nom || ''} bar={firm.barreau || ''}
          onChange={update => setData(previous => ({ ...previous, templates: update(previous.templates) }))}/>
        : page === 'clients' && openClientRow ? <ClientFiche key={openClientRow.id} data={data} client={openClientRow} settings={data.settings} today={today} localOnly={serverMode}
          onBack={() => navigate('clients')} onEdit={() => start('clients', openClientRow)} onOpenCase={openCase} onDownload={fetchAttachment}
          onNewCase={() => newCase({ client: openClientRow.nom })}
          onDelete={async () => { if (await remove('clients', openClientRow)) navigate('clients'); }}/>
        : page === 'audiences' ? <Hearings key={rollDay || 'today'} initialDay={rollDay} data={data} settings={data.settings} today={today} firm={firm.nom || 'AVOCIUM'}
          onAdd={preset => start('audiences', null, preset)} onEdit={row => start('audiences', row)} onOpenCase={openCase}/>
        : page === 'calendar' ? <CalendarPage data={data} today={today} firm={firm.nom || 'AVOCIUM'} onOpenCase={openCase} onEdit={editRecord} onWritten={markWritten} onCreate={createEvent} onCauseList={causeList}
          onAddAppointment={preset => setConsultForm({ ctype: 'موعد', who: 'client', ...preset })} onEditAppointment={row => setConsultForm(row)} onDeleteAppointment={consultationActions.onDelete}/>
        : page === 'redaction' ? <Writing data={data} today={today} onOpenCase={openCase} onWritten={markWritten}
          onAddMemo={preset => start('memos', null, preset)} onEditMemo={row => start('memos', row)}
          onDraft={row => start('memos', null, { dossier: row.dossier, nom: /تعقيب/.test(row.text) ? 'مذكرة تعقيبية' : 'مذكرة جوابية', type: /تعقيب/.test(row.text) ? 'تعقيبية' : 'جوابية',
            echeance: row.deadline || '', fromHearing: row.hearingId, notes: `قرار جلسة ${formatDate(row.decided)}: ${row.text}` })}/>
        : page === 'consultations' ? <Consultations data={data} today={today} {...consultationActions}/>
        : page === 'clients' ? <Clients data={data} today={today} onOpen={openClient} onAdd={() => start('clients')} onExport={() => exportRows('clients')}/>
        : page === 'dossiers' && route.mode === 'new' ? <DossierForm key="nouveau" data={data} settings={data.settings} today={today} preset={casePreset}
          onSave={saveCase} onCancel={() => { window.location.hash = '/dossiers'; }}/>
        : page === 'dossiers' && route.mode === 'edit' && openDossier ? <DossierForm key={openDossier.id} data={data} settings={data.settings} dossier={openDossier} today={today}
          onSave={saveCase} onCancel={() => openCase(openDossier.id)}/>
        : page === 'dossiers' && openDossier ? <DossierDetail key={openDossier.id} data={data} settings={data.settings} dossier={openDossier} today={today}
          update={commit} notify={setToast} onOpenCase={openCase}
          onEdit={editCase} onAdd={(section, preset) => start(section, null, preset)} onEditRow={(section, row) => start(section, row)}
          onDeleteRow={remove} onDeleteCase={removeCase} onDownload={fetchAttachment} onReload={() => reloadCase(openDossier.id)}/>
        : page === 'dossiers' ? <Dossiers data={data} settings={data.settings} today={today} selectedIds={Array.isArray(filter) ? filter : null} onCreate={() => newCase()} onOpen={row => openCase(row.id)}/>
        : page === 'settings' ? <div className="content"><div className="page-heading"><div><h1>الإعدادات</h1><p>تخصيص المكتب: أنواع الملفات، الحالات، المحاكم، الحقول الإلزامية والنماذج.</p></div></div>
          <Settings data={data} settings={data.settings} deviceId={sourceId()}
            onSettings={settings => setData(previous => ({ ...previous, settings }))}
            onCourts={courts => setData(previous => ({ ...previous, courts }))}
            onTemplates={templates => setData(previous => ({ ...previous, templates }))}
            onOpenTemplates={() => navigate('templates')}
            onExport={async () => {
              try {
                const result = await downloadExport(data);
                setToast(`تم تصدير ${result.dossiers} ملفاً و${result.pieces} مرفقاً${result.missing ? ` — ${result.missing} مرفق غير موجود في هذا المتصفح` : ''}.`);
              } catch { setToast('تعذر إنشاء ملف التصدير.'); }
            }}
            onReset={serverMode ? undefined : () => {
              if (window.confirm('هل تريد استعادة بيانات العرض التجريبي؟ ستُحذف تعديلاتك المحلية.')) { setData(initial); setToast('تمت استعادة بيانات العرض.'); }
            }}/></div>
        : <div className="content"><div className="page-heading"><h1>{titles[page]}</h1>
          {columns[page] && <button className="primary" onClick={() => start(page)}><Plus size={18}/>{addLabels[page]}</button>}
        </div>
        {serverMode && !serverPages.has(page) && <p className="local-notice" role="note"><Info size={16}/> هذه البيانات محفوظة في هذا المتصفح فقط في هذه المرحلة؛ لا يراها باقي أعضاء المكتب.</p>}
        {page === 'expenses' && <div className="office-metrics">
          <article><span>إجمالي المصاريف</span><strong>{money(shown.reduce((total, row) => total + Math.round(Number(row.montant) * 100), 0) / 100)}</strong></article>
          <article><span>عدد المصاريف</span><strong>{shown.length}</strong></article>
        </div>}
        {page === 'factures' && <Finance invoices={data.factures} cases={data.dossiers}/>}
        {page === 'tasks' && <div className="office-metrics">
          <article><span>نشطة</span><strong>{data.tasks.filter(row => isOpenTask(row)).length}</strong></article>
          <article><span>متأخرة</span><strong>{data.tasks.filter(row => isOpenTask(row) && row.date < today).length}</strong></article>
          <article><span>اليوم</span><strong>{data.tasks.filter(row => row.date === today).length}</strong></article>
          <article><span>جلسات مبرمجة</span><strong>{data.audiences.filter(row => row.statut === 'Programmée' && row.date >= today).length}</strong></article>
        </div>}
        <section className="panel list-panel">
          <div className="list-tools">
            <label className="search"><Search size={18}/><input type="search" aria-label="بحث" value={query} onChange={event => setQuery(event.target.value)} placeholder={page === "expenses" ? "رقم الملف، اسم الموكل، رقم الهوية أو الهاتف…" : "بحث…"}/></label>
            {page === 'audiences' && <select aria-label="حالة الجلسة" value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="">كل الحالات</option>{['Programmée', 'Reportée', 'Tenue', 'Annulée'].map(value => <option key={value} value={value}>{translate(value)}</option>)}
            </select>}
            {page === 'factures' && <select aria-label="حالة الفاتورة" value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="">كل الفواتير</option><option value="overdue">متأخرة</option>
            </select>}
            {['documents', 'memos', 'expenses'].includes(page) && <select aria-label="النوع" value={category} onChange={event => setCategory(event.target.value)}>
              <option value="">كل الأنواع</option>{[...new Set([...(page === 'documents' ? data.settings.documentCategories.filter(item => item.active).map(item => item.id) : page === 'expenses' ? expenseCategories : memoTypes), ...data[page].map(row => page === 'memos' ? row.type : row.categorie).filter(Boolean)])].map(type => <option key={type} value={type}>{display({ categorie: type }, 'categorie', data.settings)}</option>)}
            </select>}
            {page === 'tasks' && <>
              <select aria-label="نوع السجل" value={source} onChange={event => { setSource(event.target.value); setFilter(''); }}><option value="all">الكل</option><option value="tasks">المهام</option><option value="hearings">الجلسات</option></select>
              <select aria-label="الملف" value={caseFilter} onChange={event => setCaseFilter(event.target.value)}><option value="">جميع الملفات</option>{data.dossiers.map(row => <option key={row.id} value={row.id}>{row.objet}</option>)}</select>
              <select aria-label="الحالة" value={filter} onChange={event => setFilter(event.target.value)}><option value="">كل الحالات</option><option value="today">اليوم</option><option value="overdue">متأخرة</option>{[...taskStates, 'Programmée', 'Tenue'].map(value => <option key={value} value={value}>{translate(value)}</option>)}</select>
            </>}
            {page === 'audiences' && <button className="outline" onClick={() => {
              const first = addDays(today, -new Date(today + 'T00:00:00Z').getUTCDay());
              exportRows(page, shown.filter(row => row.date >= first && row.date <= addDays(first, 6)));
            }}>قائمة الأسبوع</button>}
            <button className="outline" onClick={() => exportRows(page, shown)}><Download size={16}/> تصدير CSV</button>
          </div>
          {controls[page] && <div className="list-tools office-tools" role="group" aria-label="طريقة العرض">{controls[page].map(([key, label]) => <button className="outline" key={key} aria-pressed={view === key} onClick={() => setView(key)}>{label}</button>)}</div>}
          {view === 'grouped' ? <Finance invoices={shown} cases={data.dossiers} grouped/>
            : view === 'month' || view === 'week' ? <CalendarBoard key={view} initialView={view} today={today} onOpenCase={openCase}
              types={[['task', 'المهام'], ['hearing', 'الجلسات']].filter(([type]) => shown.some(row => (row.hearing ? 'hearing' : 'task') === type))}
              onAdd={page === 'tasks' ? date => start('tasks', null, { date }) : undefined} addLabel="مهمة جديدة في هذا اليوم"
              events={shown.filter(row => row.date).map(row => ({ id: `${row.hearing ? 'aud' : 'row'}-${row.id}`, type: row.hearing ? 'hearing' : 'task', date: row.date, time: row.heure || '',
                title: row.objet || row.nom || row.dossier, sub: data.dossiers.find(item => item.id === row.dossier)?.client || '', where: row.tribunal || row.lieu || '', who: row.responsable || '',
                caseId: row.dossier, note: row.notes || '', actions: [{ label: 'تعديل', run: () => open(row) }] }))}/>
            : view === 'board' ? <Board entries={shown} states={[...(page === 'tasks' ? taskStates : []), 'Programmée', 'Reportée', 'Tenue', 'Annulée'].map(key => [key, translate(key)])} onOpen={open}/>
            : view === 'cards' ? <div className="office-cards">
              {shown.map(row => <article key={row.id}><h3 dir="auto">{row.nom || row.categorie}</h3>
                {columns[page].filter(([key]) => key !== 'nom' && row[key]).map(([key]) => <p key={key}><b>{fieldLabels[key]}</b> · <bdi>{display(row, key, data.settings)}</bdi></p>)}{actions(row)}</article>)}
              {!shown.length && <p>لا توجد نتائج مطابقة.</p>}
            </div> : <div className="table-wrap"><table><thead><tr>{columns[page].map(([key]) => <th key={key}>{fieldLabels[key]}</th>)}<th>الإجراءات</th></tr></thead>
              <tbody>{shown.map(row => <tr key={row.id}>{columns[page].map(([key]) => <td key={key}><bdi>{display(row, key, data.settings)}</bdi></td>)}
                <td>{actions(row)}</td>
              </tr>)}{!shown.length && <tr><td className="empty" colSpan={columns[page].length + 1}>لا توجد نتائج مطابقة.</td></tr>}</tbody>
            </table></div>}
          <div className="table-footer">{shown.length} نتائج</div>
        </section></div>}
    </main>
    {modal && <div className="modal-backdrop" dir="rtl" onMouseDown={event => { if (!busy && event.target === event.currentTarget) setModal(null); }}>
      <div className="modal case-form" role="dialog" aria-modal="true" aria-labelledby="form-title">
        <div className="modal-head"><h2 id="form-title">{form.id ? modal === 'clients' ? 'تعديل بيانات الموكل' : 'تعديل السجل' : addLabels[modal]}</h2>
          <button type="button" className="icon-button" aria-label="إغلاق" disabled={busy} onClick={() => setModal(null)}><X size={20}/></button></div>
        <form onSubmit={save}><div className="form-grid">{formFields.map(([key, , type, options]) => {
          const selection = type === 'suggest' ? null : type === 'professional' ? (data.professionals || []).filter(row => !form.proKind || row.kind === form.proKind).map(row => [row.id, row.nom]) : modal === 'documents' && key === 'categorie' ? settingChoices(data.settings.documentCategories, form[key]) : type === 'client' ? data.clients.map(row => row.nom) : type === 'dossier' ? data.dossiers.map(row => row.id) : type === 'court' ? [...new Set([...data.courts.map(row => row.nom), ...data.dossiers.map(row => row.tribunal)].filter(Boolean))] : options;
          const choices = selection?.map(option => Array.isArray(option) ? option
            : [option, type === 'dossier' ? `${data.dossiers.find(row => row.id === option)?.code || option} — ${data.dossiers.find(row => row.id === option)?.objet || ''}` : type === 'select' ? translate(option) : option]);
          const value = form[key] ?? '';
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
          return <label key={key} className={[`field-${key}`, (['objet', 'description', 'tribunal', 'adversaire'].includes(key) || (modal === 'clients' && ['type', 'nom', 'profession', 'notes'].includes(key))) && 'wide'].filter(Boolean).join(' ')}>
            <span>{modalLabels[modal]?.[key] || (modal === 'documents' && key === 'nom' ? 'اسم الوثيقة' : modal === 'clients' && key === 'nom' ? (form.type === 'Personne morale' ? 'اسم الشركة' : 'الاسم الكامل') : fieldLabels[key])}</span>
            {choices ? <select value={value} onChange={update} required={required(key)}>
              <option value="">اختر…</option>
              {value && !choices.some(([option]) => option === value) && <option value={value}>{value}</option>}
              {choices.map(([option, text]) => <option key={option} value={option}>{text}</option>)}
              {type === 'court' && courtGroups.map(group => <optgroup key={group.fr} label={group.ar}>{group.courts.filter(court => !selection.includes(court.nom)).map(court => <option key={court.id} value={court.nom}>{court.nom}</option>)}</optgroup>)}
            </select> : type === 'checkbox' ? <input type="checkbox" checked={Boolean(value)} onChange={event => setForm(previous => ({ ...previous, [key]: event.target.checked }))}/>
              : type === 'textarea' ? <textarea dir="auto" value={value} onChange={update}/>
              : type === 'suggest' ? <><input dir="auto" list={`list-${key}`} value={value} onChange={update} required={required(key)}/><datalist id={`list-${key}`}>{(key === 'lieu' ? [...new Set([data.dossiers.find(row => row.id === form.dossier)?.tribunal, data.dossiers.find(row => row.id === form.dossier)?.appealCourt, 'المكتب'].filter(Boolean))] : options).map(option => <option key={option} value={option}/>)}</datalist></>
              : <input dir="auto" type={type || 'text'} value={value} onChange={update} required={required(key)} min={type === 'number' ? modal === 'expenses' ? 0.01 : 0 : undefined} max={key === 'tva' ? 100 : undefined} step={type === 'number' ? '0.01' : undefined}/>}
          </label>;
        })}</div>
        {['documents', 'memos'].includes(modal) && <div className="office-tools office-actions">
          <label className="outline">اختيار مرفق<input type="file" hidden onChange={event => {
            const selected = event.target.files[0];
            if (selected?.size > 20 * 1024 * 1024) { event.target.value = ''; setToast('الحد الأقصى للمرفق 20 ميغابايت.'); return; }
            setFile(selected || null);
          }}/></label><bdi>{file?.name || form.fileName || 'لا يوجد مرفق'}</bdi>
        </div>}
        {conflicts.length > 0 && <ConflictNotice conflicts={conflicts}/>}
        {deadline && <div className={deadline.problem ? 'conflict' : 'deadline'} role="status">{deadline.problem ? deadlineProblems[deadline.problem] : <>
          <p>للتذكير، قبل نهاية يوم <strong><bdi>{formatDate(deadline.prudent)}</bdi></strong> (المدة: {deadline.days} يوما{deadline.article && <> · <bdi dir="ltr">{deadline.article}</bdi></>})</p>
          <small>آخر يوم إذا احتسبت الأيام كاملة: <bdi>{formatDate(deadline.limit)}</bdi>. تحقق دائما من النص الجاري به العمل ومن أيام العطل؛ هذه القواعد مأخوذة من شروح منشورة ويجب أن يصادق عليها محام.</small></>}</div>}
        {modal === 'documents' && <p className="form-note">يُحفظ المرفق محلياً في هذا المتصفح. علامة السرية للتصنيف.</p>}
        {modal === 'factures' && (form.lines ? <InvoiceLines lines={form.lines} rate={form.tva} onChange={lines => setForm(previous => ({ ...previous, lines }))}/>
          : <label className="office-actions">المبلغ الإجمالي (د.م.) <input type="number" required min="0.01" step="0.01" value={form.montant ?? ''} onChange={event => setForm(previous => ({ ...previous, montant: event.target.value }))}/></label>)}
        <div className="modal-actions">
          <button type="button" className="outline" disabled={busy} onClick={() => setModal(null)}>إلغاء</button>
          <button type="submit" disabled={busy} className="primary"><Save size={17}/> حفظ</button>
        </div></form>
      </div>
    </div>}
    {preview && page === 'factures' ? <NotePrint invoice={preview} data={data} firm={firm} onClose={() => setPreview(null)}/>
      : preview && <div className="modal-backdrop" dir="rtl"><article className="modal office-preview" role="dialog" aria-modal="true" aria-labelledby="preview-title">
      <div className="modal-head"><h2 id="preview-title">{preview.nom || preview.numero || preview.categorie || preview.id}</h2><button className="icon-button" aria-label="إغلاق" onClick={() => setPreview(null)}><X size={18}/></button></div>
      {columns[page].filter(([key]) => key !== 'nom').map(([key]) => <p key={key}><b>{fieldLabels[key]}</b> · <bdi>{display(preview, key, data.settings)}</bdi></p>)}
      {page === 'expenses' && <><p><b>المورد</b> · <bdi>{preview.supplier || '—'}</bdi></p><p dir="auto">{preview.description}</p></>}
      {preview.lines?.map(line => <p key={line.id}><bdi>{line.objet}</bdi> · {line.quantity} × {money(line.price)}</p>)}
      <div className="office-actions">{preview.fileName && <button className="outline" onClick={() => fetchAttachment(preview)}>تنزيل المرفق</button>}<button className="outline" onClick={() => window.print()}>طباعة / PDF</button></div>
    </article></div>}
    {consultForm && <ConsultationForm initial={consultForm} data={data} today={today} onSave={saveConsultation} onClose={() => setConsultForm(null)}/>}
    {route.mode !== 'new' && route.mode !== 'edit' && !modal && <BackToTop/>}
    {toast && <div className="toast" dir="rtl" role="status">{toast}</div>}
  </div>;
}
