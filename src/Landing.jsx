import { CalendarCheck, FileText, Languages, Receipt, Scale, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { PlanCards } from './Account.jsx';
import { dir, lang, setLanguage, t } from './i18n.js';

const features = [
  [CalendarCheck, t('الجلسات والآجال', 'Audiences et délais'), t('جدول اليوم، آجال الطعن محسوبة، تذكير قبل كل موعد.', 'Rôle du jour, délais de recours calculés, rappels avant chaque échéance.')],
  [FileText, t('الملفات والوثائق', 'Dossiers et documents'), t('الأطراف والدرجات والمذكرات والوثائق، مع قوالب بالعربية والفرنسية.', 'Parties, degrés, mémoires et pièces, avec des modèles en arabe et en français.')],
  [Users, t('الموكلون', 'Clients'), t('فضاء خاص لكل موكل: ملفاته وجلساته وفواتيره وإيداع وثائقه.', 'Un espace pour chaque client : ses dossiers, audiences, factures et dépôts de pièces.')],
  [Receipt, t('الأتعاب', 'Honoraires'), t('بيانات مرقمة، ضريبة، المبلغ بالحروف، تتبع الأداءات.', 'Notes numérotées, TVA, montant en lettres, suivi des paiements.')],
  [ShieldCheck, t('الحماية', 'Sécurité'), t('صلاحيات لكل عضو، تحقق بخطوتين، مرفقات مشفرة.', 'Droits par personne, double authentification, pièces jointes chiffrées.')],
  [Sparkles, t('المساعد', 'Assistant'), t('صياغة وتلخيص وترجمة. المحامي يراجع كل جواب.', 'Rédaction, résumé et traduction. L’avocat vérifie chaque réponse.')],
];
const questions = [
  [t('هل يجب تثبيت برنامج؟', 'Faut-il installer un logiciel ?'), t('لا، يعمل في المتصفح. ويمكن إضافته إلى شاشة الهاتف.', 'Non, tout se passe dans le navigateur. Vous pouvez aussi l’ajouter à l’écran d’accueil du téléphone.')],
  [t('ماذا يحدث بعد نهاية التجربة؟', 'Que se passe-t-il après l’essai ?'), t('تبقى بياناتك متاحة للاطلاع. يعود التعديل بعد تفعيل الاشتراك.', 'Vos données restent consultables. Vous pouvez de nouveau les modifier dès que l’abonnement est actif.')],
  [t('كيف أؤدي ثمن الاشتراك؟', 'Comment payer ?'), t('بتحويل بنكي، ثم ترفع الإثبات من التطبيق.', 'Par virement bancaire, en joignant le justificatif depuis l’application.')],
  [t('هل يرتبط بموقع محاكم؟', 'Et mahakim.ma ?'), t('تنسخ نتيجة الملف وتلصقها، فيستخرج أفوسيوم الإجراءات والجلسات.', 'Vous copiez le résultat du dossier et le collez : AVOCIUM en extrait les étapes et les audiences.')],
];
export default function Landing({ plans, support, onEnter }) {
  return <div className="landing" dir={dir}><header><Scale size={26}/><strong>AVOCIUM</strong><button className="link" lang={lang === 'fr' ? 'ar' : 'fr'} onClick={() => setLanguage(lang === 'fr' ? 'ar' : 'fr')}><Languages size={16}/> {lang === 'fr' ? 'العربية' : 'Français'}</button><button className="outline" onClick={() => onEnter(false)}>{t('تسجيل الدخول', 'Se connecter')}</button></header>
    <main><section className="landing-top"><h1>{t('مكتب المحاماة، منظم من الموكل إلى الأتعاب', 'Le cabinet d’avocat, organisé du client aux honoraires')}</h1><p>{t('الملفات والجلسات والآجال والفواتير في مكان واحد، بالعربية والفرنسية.', 'Dossiers, audiences, délais et factures au même endroit, en arabe et en français.')}</p><button className="primary" onClick={() => onEnter(true)}>{t('ابدأ تجربة 14 يوما', 'Commencer l’essai de 14 jours')}</button></section>
      <section className="landing-grid">{features.map(([Icon, title, body]) => <article key={title}><Icon size={22}/><h2>{title}</h2><p>{body}</p></article>)}</section>
      <section><h2>{t('الباقات', 'Forfaits')}</h2><PlanCards plans={plans}/></section>
      <section><h2>{t('أسئلة متكررة', 'Questions fréquentes')}</h2>{questions.map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</section></main>
    {support && <footer><a href={'mailto:' + support}>{support}</a></footer>}</div>;
}
export function Help({ support }) {
  const steps = [[t('ابدأ بالموكل', 'Commencer par le client'), t('أضف الموكل، ثم أنشئ ملفه من بطاقته. ينبهك التطبيق إن كان خصما في ملف آخر.', 'Ajoutez le client, puis créez son dossier depuis sa fiche. Une alerte s’affiche s’il est adversaire dans un autre dossier.')],
    [t('حساب أجل الطعن', 'Calculer un délai de recours'), t('في الملف، افتح الآجال وأدخل تاريخ الحكم والتبليغ. تحقق دائما من النص.', 'Dans le dossier, ouvrez Délais et saisissez les dates de décision et de notification. Vérifiez toujours le texte.')],
    [t('تحيين ملف من محاكم', 'Mettre à jour depuis mahakim.ma'), t('في الملف، تبويب المتابعة: افتح محاكم، انسخ النتيجة كاملة وألصقها.', 'Dans le dossier, onglet Suivi : ouvrez mahakim.ma, copiez tout le résultat et collez-le.')],
    [t('إشراك الموكل', 'Donner un accès au client'), t('من فضاء الموكل، أنشئ ولوجا وأرسل الرابط والرمز منفصلين. الوثائق تظهر له فقط إذا شاركتها.', 'Dans Espace client, créez un accès et envoyez le lien et le code séparément. Il ne voit que les documents que vous partagez.')],
    [t('إضافة زميل', 'Ajouter un collègue'), t('من الفريق والصلاحيات، أنشئ حسابه وحدد ما يمكنه رؤيته أو تعديله.', 'Dans Équipe et droits, créez son compte et choisissez ce qu’il peut voir ou modifier.')]];
  return <section className="panel docket">{steps.map(([title, body]) => <details key={title}><summary>{title}</summary><p>{body}</p></details>)}{support && <p>{t('للدعم: ', 'Besoin d’aide : ')}<a href={'mailto:' + support}>{support}</a></p>}</section>;
}
