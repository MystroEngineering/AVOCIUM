import { formatDate, t } from './i18n.js';
export function whatsappNumber(phone) {
  let digits = String(phone ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  else if (/^0\d{9}$/.test(digits)) digits = '212' + digits.slice(1);
  return digits.length >= 10 && digits.length <= 15 ? digits : '';
}
export function hearingReminder(hearing, client, firm) {
  const court = t(hearing.tribunal || '');
  const when = formatDate(hearing.date) + (hearing.heure ? ' ' + t('على الساعة', 'à') + ' ' + hearing.heure : '');
  const message = t(
    `السلام عليكم ${client.nom}،\nنذكركم بجلستكم يوم ${when}${court ? ' بـ' + court : ''}${hearing.salle ? '، القاعة ' + hearing.salle : ''}.\n${firm}`,
    `Bonjour ${client.nom},\nNous vous rappelons votre audience du ${when}${court ? ', ' + court : ''}${hearing.salle ? ', salle ' + hearing.salle : ''}.\n${firm}`);
  return `https://wa.me/${whatsappNumber(client.telephone)}?text=${encodeURIComponent(message.trim())}`;
}
