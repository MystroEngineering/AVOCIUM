import { t } from './i18n.js';

const messages = {
  offline: t('تعذر الاتصال بالخادم.', 'Le serveur ne répond pas. Vérifiez votre connexion.'),
  login: t('انتهت الجلسة. سجّل الدخول من جديد.', 'Votre session a expiré. Reconnectez-vous.'),
  bad_code: t('الرمز غير صحيح أو استُعمل من قبل.', 'Ce code est incorrect ou déjà utilisé.'),
  expired: t('انتهى الاشتراك: البيانات للاطلاع فقط.', 'L’abonnement est terminé : les données sont en lecture seule.'),
  seats: t('بلغتم عدد المستخدمين المسموح به في باقتكم.', 'Le nombre d’utilisateurs de votre forfait est atteint.'),
  too_many_users: t('عدد أعضائكم أكبر من سعة هذه الباقة.', 'Votre équipe compte trop de membres pour ce forfait.'),
  ai_plan: t('باقتكم لا تشمل المساعد.', 'Votre forfait ne comprend pas l’assistant.'),
  bad_login: t('المعلومات غير صحيحة.', 'Ces identifiants ne sont pas reconnus.'),
  too_many: t('محاولات كثيرة. أعد المحاولة بعد 15 دقيقة.', 'Trop de tentatives. Réessayez dans 15 minutes.'),
  forbidden: t('لا تملك الصلاحية لهذا الإجراء.', 'Vos droits ne permettent pas cette action.'),
  weak_password: t('كلمة المرور: 10 أحرف على الأقل.', 'Le mot de passe doit compter au moins 10 caractères.'),
  invalid_email: t('البريد الإلكتروني غير صحيح.', 'L’adresse e-mail n’est pas valide.'),
  email_used: t('هذا البريد مستعمل من قبل.', 'Cette adresse e-mail est déjà utilisée.'),
  signup_closed: t('التسجيل مغلق. اتصل بمدير المكتب.', 'Les inscriptions sont fermées. Demandez un accès à l’administrateur du cabinet.'),
  conflict: t('عدّل زميل هذا السجل قبلك. تم تحميل آخر نسخة، أعد إدخال تعديلك.', 'Un collègue a modifié cet élément entre-temps. La dernière version est affichée : refaites votre modification.'),
  duplicate_client: t('يوجد موكل بنفس الاسم. أضف ما يميزه.', 'Un client porte déjà ce nom. Ajoutez un élément distinctif.'),
  duplicate_number: t('رقم الفاتورة مستخدم بالفعل.'),
  linked: t('هذا السجل مرتبط بسجلات أخرى.', 'Cet élément est lié à d’autres. Archivez-le plutôt.'),
  issued: t('لا يمكن حذف فاتورة صادرة. غيّر حالتها إلى ملغاة.', 'Une facture émise ne se supprime pas. Passez-la à « Annulée ».'),
  signed: t('الوثيقة موقعة ولا يمكن تغييرها.', 'Ce document est signé : il ne peut plus être remplacé ni supprimé.'),
  cannot_sign: t('لا يمكن توقيع هذه الوثيقة.', 'Ce document ne peut pas être signé.'),
  too_large: t('الحد الأقصى للمرفق 20 ميغابايت.'),
  self: t('لا يمكنك سحب صلاحياتك بنفسك.', 'Vous ne pouvez pas retirer vos propres droits d’administrateur.'),
  ai_off: t('المساعد غير مفعّل على الخادم.', 'L’assistant n’est pas activé sur le serveur.'),
  ai_quota: t('بلغتم الحد الشهري للطلبات.', 'Le quota mensuel de demandes est atteint.'),
  ai_failed: t('تعذر الحصول على جواب. أعد المحاولة.', 'L’assistant n’a pas répondu. Réessayez.'),
};
export class ApiError extends Error {
  constructor(code, status = 0) {
    super(messages[code] || t('حدث خطأ في الخادم. أعد المحاولة.', 'Une erreur est survenue sur le serveur. Réessayez.'));
    this.code = code; this.status = status;
  }
}
export async function api(path, { method = 'GET', body, file } = {}) {
  let response;
  try {
    response = await fetch('/api/' + path, { method, headers: { 'X-Avocium': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: file || (body && JSON.stringify(body)) });
  } catch { throw new ApiError('offline'); }
  const json = response.headers.get('content-type')?.includes('application/json');
  if (!json) throw new ApiError(response.ok || response.status === 404 || response.status === 405 ? 'no_api' : 'offline', response.status);
  const value = await response.json();
  if (!response.ok) throw new ApiError(value.error, response.status);
  return value;
}
export async function download(path, name) {
  let response;
  try { response = await fetch('/api/' + path); } catch { throw new ApiError('offline'); }
  if (!response.ok) throw new ApiError((await response.json().catch(() => ({}))).error, response.status);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url; link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
