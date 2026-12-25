/** Carnet des professionnels judiciaires et vocabulaire des procédures (modèle Massattir). */
export const proKinds = [['commissaire', 'مفوض قضائي'], ['expert', 'خبير قضائي'], ['notaire', 'موثق'], ['adoul', 'عدل'], ['traducteur', 'ترجمان محلف'],
  ['avocat', 'محام (زميل)'], ['greffier', 'كتابة الضبط'], ['autre', 'أخرى']];
/** Professionnels auxquels une procédure peut être rattachée. */
export const proLinkKinds = proKinds.slice(0, 5);
export const proKindLabel = id => proKinds.find(([key]) => key === id)?.[1] || id || '';

export const procedureTypes = ['تبليغ الاستدعاء', 'إيداع المقال', 'الإدلاء بمذكرة', 'التعقيب', 'سحب الحكم', 'تبليغ الحكم', 'إيداع مقال الاستئناف',
  'فتح ملف التنفيذ', 'حجز تحفظي', 'تتبع الخبرة', 'معاينة', 'أداء الرسوم القضائية', 'سحب الوثائق', 'شهادة بعدم الاستئناف'];
export const priorities = [['basse', 'منخفضة'], ['normale', 'عادية'], ['haute', 'مرتفعة']];
/** Les états enregistrés restent ceux de taskStates ; l'écran affiche les libellés de Massattir. */
export const procedureStates = [['نشطة', 'في الانتظار'], ['قيد الإنجاز', 'قيد المعالجة'], ['مكتملة', 'منجز'], ['ملغاة', 'ملغى']];
export const procedureStateLabel = id => procedureStates.find(([key]) => key === id)?.[1] || id || '';
export const procedureKinds = [['tache', 'إجراء'], ['delai', 'أجل قانوني']];
