// Client de l'API AVOCIUM (/api/v1). Activé quand VITE_API_URL est défini (ex. « /api/v1 » derrière le proxy Vite) ;
// sinon l'application reste en mode démonstration locale (localStorage).
const BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
export const serverMode = Boolean(BASE);

/** Messages arabes des codes d'erreur de l'API (le message serveur, en français, n'est jamais affiché tel quel). */
const messages = {
  IDENTIFIANTS_INVALIDES: 'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
  COMPTE_BLOQUE: 'تم إيقاف الحساب مؤقتا بعد محاولات فاشلة متعددة. أعد المحاولة بعد 15 دقيقة.',
  TROP_DE_REQUETES: 'محاولات كثيرة في وقت قصير. انتظر دقيقة ثم أعد المحاولة.',
  AUCUN_CABINET: 'هذا الحساب غير مرتبط بأي مكتب.',
  NON_AUTHENTIFIE: 'انتهت الجلسة. سجّل الدخول من جديد.',
  MFA_REQUISE: 'أدخل رمز التحقق بخطوتين.',
  REFUS: 'ليست لديك صلاحية القيام بهذه العملية.',
  INTROUVABLE: 'العنصر غير موجود أو لا يمكنك الوصول إليه.',
  CONFLIT_VERSION: 'عُدّل هذا العنصر من جهاز آخر. أعدنا تحميل البيانات الحالية، راجعها ثم أعد المحاولة.',
  ENTREE_INVALIDE: 'بعض البيانات غير صالحة.',
  FICHIER_TROP_VOLUMINEUX: 'الملف أكبر من الحجم المسموح به.',
  TYPE_REFUSE: 'نوع الملف غير مقبول (PDF أو صورة أو مستند مكتبي).',
  PIECE_EN_QUARANTAINE: 'الوثيقة قيد الفحص الأمني. أعد المحاولة بعد لحظات.',
  PIECE_INDISPONIBLE: 'الوثيقة غير متاحة (مرفوضة أو مسحوبة).',
  MFA_DEJA_ACTIVE: 'التحقق بخطوتين مفعّل مسبقا.',
  ERREUR_INTERNE: 'حدث خطأ في الخادم. أعد المحاولة؛ وإذا تكرر الخطأ أبلغ المسؤول.',
  INVITATION_INVALIDE: 'رمز الدعوة منتهي الصلاحية أو ملغى أو مستعمل مسبقا. اطلب دعوة جديدة من المكتب.',
  DEJA_MEMBRE: 'هذا الحساب عضو في المكتب بدور آخر.',
  STATUT_INCOMPATIBLE: 'تمت المصادقة على هذا الأجل أو إغلاقه من قبل.',
  DEJA_TRAITEE: 'عولج هذا الفرق من قبل.',
  SUIVI_INACTIF: 'المتابعة الآلية موقوفة لهذه الدرجة.',
  PATIENTER: 'المرجو الانتظار دقيقة قبل طلب تحيين جديد.',
  REFERENCE_DIFFERENTE: 'رقم الملف في النص المنسوخ لا يطابق رقم هذه الدرجة. تحقق من أنك نسخت نتيجة الملف الصحيح.',
  EVENEMENT_ANNULE: 'هذه الواقعة ملغاة.',
  SOURCE_EXTERNE: 'واقعة مستوردة من المصدر: تُصحَّح عبر مراجعة الفروق.',
};

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(messages[code] || message || 'تعذر الاتصال بالخادم.');
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

let csrf = '';
export const setCsrf = token => { csrf = token || ''; };

async function request(method, path, { body, form, headers = {}, raw = false } = {}) {
  const init = { method, credentials: 'include', headers: { ...headers } };
  if (method !== 'GET') init.headers['X-CSRF-Token'] = csrf;
  if (form) init.body = form;
  else if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
  let response;
  try { response = await fetch(BASE + path, init); }
  catch { throw new ApiError(0, 'RESEAU', 'تعذر الاتصال بالخادم. تحقق من الشبكة.'); }
  if (response.ok && raw) return response;
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error = payload?.erreur || {};
    const failure = new ApiError(response.status, error.code || `HTTP_${response.status}`, error.message, error.details);
    if (response.status === 401 && error.code === 'NON_AUTHENTIFIE') window.dispatchEvent(new CustomEvent('avocium:session-expiree'));
    throw failure;
  }
  return payload;
}

export const api = {
  get: path => request('GET', path),
  post: (path, body, headers) => request('POST', path, { body, headers }),
  patch: (path, body) => request('PATCH', path, { body }),
  del: path => request('DELETE', path),
  upload: (path, fields, file) => {
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.append(key, value);
    form.append('fichier', file, file.name);
    return request('POST', path, { form });
  },
  blob: async path => (await request('GET', path, { raw: true })).blob(),
};

/** Toutes les pages d'une liste paginée, dans la limite de `max` éléments (§7 : pas de chargement illimité). */
export async function pages(path, max = 1000) {
  const separator = path.includes('?') ? '&' : '?';
  const rows = [];
  let total = 0;
  for (let page = 1; rows.length < max; page++) {
    const result = await api.get(`${path}${separator}page=${page}&taille=100`);
    total = result.total;
    rows.push(...result.donnees);
    if (!result.donnees.length || rows.length >= total) break;
  }
  return { rows, total };
}

export const auth = {
  moi: () => api.get('/auth/moi'),
  connexion: (email, motDePasse, cabinetId) => api.post('/auth/connexion', { email, motDePasse, ...(cabinetId ? { cabinetId } : {}) }),
  verification: payload => api.post('/auth/mfa/verification', payload),
  enrolement: () => api.post('/auth/mfa/enrolement'),
  activation: code => api.post('/auth/mfa/activation', { code }),
  acceptation: body => api.post('/auth/invitations/acceptation', body),
  deconnexion: () => api.post('/auth/deconnexion'),
};
