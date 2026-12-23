// Paramétrage du cabinet : listes personnalisables (libellés arabe + français) et champs obligatoires.
// Les identifiants reprennent les valeurs déjà stockées dans les dossiers, ce qui garde les données existantes valides.
import { documentTypes } from './office.js';

export const statusGroups = [['active', 'نشط', 'Actif'], ['pending', 'معلق', 'En attente'], ['closed', 'مغلق', 'Clôturé'], ['archived', 'مؤرشف', 'Archivé']];

/** Champs du formulaire dossier dont le caractère obligatoire est paramétrable (l'objet l'est toujours). */
export const caseFieldOptions = [
  ['client', 'الموكل', 'Client'], ['type', 'نوع الملف', 'Type de dossier'], ['statut', 'الحالة', 'Statut'],
  ['clientRole', 'صفة الموكل', 'Qualité du client'], ['adversaire', 'الخصم', 'Partie adverse'],
  ['tribunal', 'المحكمة', 'Juridiction'], ['reference', 'رقم الملف بالمحكمة', 'N° de dossier au tribunal'],
  ['chamber', 'الغرفة', 'Chambre'], ['judge', 'القاضي المقرر', 'Juge rapporteur'],
  ['responsable', 'المحامي المسؤول', 'Avocat responsable'], ['ouverture', 'تاريخ الفتح', 'Date d’ouverture'],
  ['honoraires', 'الأتعاب المتفق عليها', 'Honoraires convenus'], ['description', 'وصف الملف', 'Description'],
];

export const defaultSettings = {
  caseTypes: [
    ['Civil', 'مدني', 'Civil'], ['Pénal', 'جنائي', 'Pénal'], ['Commercial', 'تجاري', 'Commercial'], ['Social', 'اجتماعي', 'Social'],
    ['Famille', 'أسري', 'Famille'], ['Administratif', 'إداري', 'Administratif'], ['Immobilier', 'عقاري', 'Immobilier'], ['Autre', 'أخرى', 'Autre'],
  ].map(([id, ar, fr]) => ({ id, ar, fr, active: true })),
  caseStatuses: [
    ['En cours', 'نشط', 'En cours', 'active'], ['Audience prévue', 'جلسة مبرمجة', 'Audience prévue', 'active'],
    ['En attente', 'معلق', 'En attente', 'pending'], ['Clôturé', 'مغلق', 'Clôturé', 'closed'], ['Archivé', 'مؤرشف', 'Archivé', 'archived'],
  ].map(([id, ar, fr, group]) => ({ id, ar, fr, group, active: true })),
  documentCategories: documentTypes.map(id => ({ id, ar: id, fr: ({ 'مرفق': 'Pièce jointe', 'شكاية': 'Plainte', 'حكم': 'Jugement', 'عقد': 'Contrat', 'وثيقة إثبات': 'Pièce justificative', 'مراسلة': 'Correspondance' })[id] || id, active: true })),
  requiredFields: ['client', 'type', 'statut'],
  appearance: { font: 'tajawal' },
};

/**
 * Polices arabes proposées (auto-hébergées, licence OFL, chargées dans main.jsx).
 * Le navigateur ne télécharge que la police effectivement utilisée.
 */
export const fontOptions = [
  { id: 'tajawal', name: 'Tajawal', family: "'Tajawal'", hint: 'هندسية وهادئة، مريحة في القوائم الطويلة' },
  { id: 'readex', name: 'Readex Pro', family: "'Readex Pro Variable'", hint: 'عصرية وواسعة، أرقام واضحة' },
  { id: 'cairo', name: 'Cairo', family: "'Cairo Variable'", hint: 'متوازنة ومألوفة في الواجهات العربية' },
  { id: 'almarai', name: 'Almarai', family: "'Almarai'", hint: 'بسيطة ومستديرة، قراءة سريعة' },
  { id: 'plex', name: 'IBM Plex Sans Arabic', family: "'IBM Plex Sans Arabic'", hint: 'رسمية ومهنية' },
  { id: 'kufi', name: 'Noto Kufi Arabic', family: "'Noto Kufi Arabic Variable'", hint: 'كوفية واضحة، حضور قوي للعناوين' },
];
/** Public Sans (latin, chiffres) d'abord : Public Sans n'a pas de lettres arabes, qui s'affichent donc dans la police arabe choisie. */
export const fontFamily = settings => "'Public Sans Variable', " + (fontOptions.find(font => font.id === settings?.appearance?.font) || fontOptions[0]).family + ", 'Segoe UI', Tahoma, sans-serif";

/** Complète un paramétrage enregistré avec les valeurs par défaut (nouvelles clés après mise à jour). */
export const withDefaults = saved => ({ ...defaultSettings, ...(saved || {}), appearance: { ...defaultSettings.appearance, ...(saved?.appearance || {}) } });

const find = (list, id) => list.find(item => item.id === id);
export const typeLabel = (settings, id) => find(settings.caseTypes, id)?.ar || id || '—';
export const statusLabel = (settings, id) => find(settings.caseStatuses, id)?.ar || id || '—';
export const categoryLabel = (settings, id) => find(settings.documentCategories, id)?.ar || id || '—';
/** Regroupement d'un statut pour les compteurs et filtres (actif, en attente, clos, archivé). */
export const statusGroup = (settings, id) => find(settings.caseStatuses, id)?.group || 'active';
/** Options d'une liste pour un champ : éléments actifs, plus la valeur actuelle si elle a été désactivée. */
export const choices = (list, current) => list.filter(item => item.active || item.id === current).map(item => [item.id, item.ar]);
export const newSettingId = prefix => `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
