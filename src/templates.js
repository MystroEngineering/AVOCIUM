export const languages = [['ar', 'العربية'], ['fr', 'Français'], ['en', 'English']];
/** Catégories de modèles. « اتفاق أتعاب » reste la première : elle seule porte un mode de rémunération. */
export const types = ['اتفاق أتعاب', 'مقال', 'مذكرة', 'طلب', 'إنذار', 'وكالة', 'عقد', 'مراسلة'];
/** Modèles rangés par degré, comme le dossier : général, première instance, appel, cassation, exécution. */
export const templateLevels = ['عام', 'ابتدائي', 'استئناف', 'نقض', 'تنفيذ'];
export const pricing = ['بالساعة', 'مبلغ ثابت', 'نسبة نجاح'];
export const knownVariables = ['client.name', 'client.email', 'client.address', 'client.cin', 'adverse.name', 'adverse.address', 'case.reference', 'case.subject', 'case.chamber',
  'court.name', 'hearing.date', 'judgment.date', 'judgment.reference', 'attorney.name', 'firm.name', 'firm.city', 'bar.name', 'date', 'amount', 'hourly_rate', 'success_rate', 'scope'];
/** Domaines affichés sur les cartes, en plus de la catégorie et du degré. */
export const domaines = ['المكتب', 'مساطر', 'تنفيذ', 'تجارة', 'أسرة', 'كراء', 'شغل', 'مراسلات', 'صلح ودي'];
const variablePattern = /\{\{\s*([\w.]+)\s*\}\}/g;
export const variables = text => [...new Set(Array.from(text.matchAll(variablePattern), match => match[1]))];
export const fillTemplate = (text, values) => text.replace(variablePattern, (token, key) => Object.hasOwn(values, key) && values[key] ? values[key] : token);

/*
 * Bibliothèque d'exemples d'AVOCIUM. Ce sont des trames de mise en forme rédigées pour l'application, à adapter par
 * l'avocat : elles ne citent aucun article de loi et ne fixent aucun délai. Les passages « …… » sont à rédiger.
 */
const tete = '{{firm.name}}\nالأستاذ(ة) {{attorney.name}}\nمحام(ية) بهيئة {{bar.name}}\n';
const entete = 'Cabinet {{firm.name}}\nMaître {{attorney.name}}\nAvocat au barreau de {{bar.name}}\n';
const parties = 'لفائدة: {{client.name}}، العنوان: {{client.address}}\nينوب عنه: الأستاذ(ة) {{attorney.name}}\nضد: {{adverse.name}}، العنوان: {{adverse.address}}\n';
const partiesFr = 'Pour : {{client.name}}, demeurant {{client.address}}\nReprésenté par : Maître {{attorney.name}}\nContre : {{adverse.name}}, demeurant {{adverse.address}}\n';
const dossierAr = 'الملف عدد: {{case.reference}} — {{case.chamber}}\nالجلسة: {{hearing.date}}\n';
const dossierFr = 'Dossier n° : {{case.reference}} — {{case.chamber}}\nAudience du : {{hearing.date}}\n';
const fin = '\nوالسلام.\nحرر بتاريخ {{date}}\nالأستاذ(ة) {{attorney.name}}';
const finFr = '\nSous toutes réserves.\nFait le {{date}}\nMaître {{attorney.name}}';
const t = (id, nom, type, niveau, content, extra = {}) => ({ id, nom, type, niveau, pricing: '', content, ...extra });

/*
 * Deuxième série : trames bilingues (AR / FR) reprises des modèles du cabinet, à vérifier avant usage. Les champs connus
 * du dossier sont des variables ; les crochets [ … ] restent à rédiger. Deux trames (mise en demeure de payer) gardent un
 * délai de huit jours et, en français, un renvoi aux articles 254 et suivants du DOC : à valider par l'avocat.
 */
const m = (id, nom, type, niveau, domaine, content, extra = {}) => t(id, nom, type, niveau, content, { domaine, ...extra });
const brouillon = 'مسودة مهنية للمراجعة — تحذف هذه العبارة بعد التكييف والتحقق من الجهة والمسطرة والمرفقات.\n\n';
const brouillonCourt = 'مسودة للمراجعة والتكييف قبل الاستعمال.\n\n';
const signe = '\n\n{{firm.city}}، في {{date}}\nالأستاذ(ة) {{attorney.name}} [التوقيع]';
const devant = 'أمام {{court.name}}، لفائدة {{client.name}} بواسطة الأستاذ(ة) {{attorney.name}}، في مواجهة {{adverse.name}}، مرجع الملف {{case.reference}} [يستكمل بحسب الحالة].\n\n';
const projet = 'Projet à adapter — supprimer cette mention après vérification du destinataire, de la procédure et des pièces applicables.\n\n';
const projetCourt = 'Projet à adapter et à valider avant utilisation.\n\n';
const signeFr = '\n\nFait à {{firm.city}}, le {{date}}\nMe {{attorney.name}} [signature]';
const devantFr = 'Devant {{court.name}}, pour {{client.name}}, par Me {{attorney.name}}, à l’égard de {{adverse.name}}. Référence du dossier {{case.reference}} [à compléter selon le cas].\n\n';

const cabinetSeeds = [
  m('tpl-c-compte-rendu', 'إفادة الموكل بنتيجة الجلسة', 'مراسلة', 'عام', 'المكتب', {
    ar: brouillonCourt + 'إفادة الموكل بنتيجة الجلسة\n\nإلى {{client.name}}. جلسة [التاريخ] لدى {{court.name}} في الملف رقم {{case.reference}}. ملخص المناقشات والمقرر أو الإجراء المعلن [المعطيات المؤكدة]. الخطوة المقبلة [التاريخ إن تأكد والإجراءات والمسؤول عنها]. المطلوب منكم [الوثائق والأجل المتفق عليه ووسيلة الإرسال].' + signe,
    fr: projetCourt + 'Compte rendu d’audience au client\n\nÀ {{client.name}}. Audience du [date], {{court.name}}, dossier {{case.reference}}. Résumer les échanges et la décision ou mesure annoncée [éléments confirmés]. Prochaine étape [date si confirmée, démarches et responsable]. Éléments attendus de votre part [pièces, échéance convenue et canal de transmission].' + signeFr,
  }),
  m('tpl-c-mise-en-demeure', 'إنذار بالأداء', 'إنذار', 'عام', 'المكتب', {
    ar: '{{attorney.name}}\n{{firm.city}} في {{date}}\n\nإلى السيد(ة): {{adverse.name}}\n\nالموضوع: إنذار بالأداء\n\nسلام تام بوجود مولانا الإمام،\n\nوبعد، فنيابة عن موكلي {{client.name}}، أتشرف بإنذاركم بأداء مبلغ {{amount}} درهم المترتب بذمتكم بخصوص: ……، وذلك داخل أجل ثمانية (8) أيام من تاريخ توصلكم بهذا الإنذار.\n\nوفي حالة عدم الأداء داخل الأجل المذكور، فإن موكلي سيضطر إلى اللجوء إلى القضاء للمطالبة بحقوقه مع الفوائد القانونية والتعويض والمصاريف.\n\nوتقبلوا فائق التقدير والاحترام.\n\nالأستاذ(ة) {{attorney.name}}\nمحام بهيئة {{bar.name}}',
    fr: '{{attorney.name}}\n{{firm.city}}, le {{date}}\n\nÀ l’attention de : {{adverse.name}}\n\nObjet : Mise en demeure de payer\nLettre recommandée avec accusé de réception\n\nMadame, Monsieur,\n\nAgissant au nom et pour le compte de mon client, {{client.name}}, j’ai l’honneur de vous mettre en demeure de régler, dans un délai de huit (8) jours à compter de la réception de la présente, la somme de {{amount}} dirhams, au titre de : ……\n\nÀ défaut de règlement dans le délai imparti, mon client se verra contraint de saisir la juridiction compétente afin d’obtenir le paiement des sommes dues, augmentées des intérêts légaux, des dommages-intérêts et des frais de procédure.\n\nLa présente vaut mise en demeure au sens des articles 254 et suivants du Dahir des obligations et des contrats.\n\nVeuillez agréer, Madame, Monsieur, l’expression de mes salutations distinguées.\n\nMaître {{attorney.name}}\nAvocat au Barreau de {{bar.name}}',
  }),
  m('tpl-c-obligation', 'إنذار بتنفيذ التزام تعاقدي', 'إنذار', 'عام', 'مراسلات', {
    ar: brouillon + 'إلى {{adverse.name}}، العنوان: {{adverse.address}} [العنوان الكامل]\n\nنيابة عن {{client.name}}، وبالإشارة إلى [العقد وتاريخه والبند المعني]، نذكركم بالتزامكم بـ[وصف الالتزام بدقة]. وتتمثل الواقعة موضوع الإنذار في [بيان الإخلال وتاريخه والمراسلات السابقة].\n\nنطلب منكم تنفيذ [الإجراء المطلوب] داخل [الأجل المحدد بعد التحقق من العقد والقواعد المطبقة]، وموافاتنا بما يفيد التنفيذ على [وسيلة التواصل]. ويحتفظ موكلنا بحقوقه وما قد يتاح له من إجراءات بحسب الحال.\nالمرفقات [القائمة].' + signe,
    fr: projet + 'À {{adverse.name}}, {{adverse.address}} [adresse complète]\n\nPour le compte de {{client.name}}, je me réfère à [contrat, date et clause pertinente] et vous rappelle votre obligation de [décrire précisément la prestation]. Le manquement constaté est le suivant [faits, dates et échanges].\n\nJe vous mets en demeure de [mesure demandée] dans [délai à déterminer selon le contrat et les règles applicables], et de me transmettre le justificatif à [coordonnées]. Mon client se réserve les droits et recours ouverts selon les circonstances.\nPièces jointes [liste].' + signeFr,
  }),
  m('tpl-c-honoraires', 'اتفاقية الأتعاب', types[0], 'عام', 'المكتب', {
    ar: 'اتفاقية الأتعاب\n\nبين الموقعين أسفله:\n{{client.name}}، رقم البطاقة الوطنية/التعريف الموحد: {{client.cin}}، الساكن(ة) بـ {{client.address}}، بصفته "الموكل"،\nوالأستاذ(ة) {{attorney.name}}، المحامي(ة) بهيئة {{bar.name}}، بصفته "المحامي".\n\nالبند الأول: الموضوع\nيكلف الموكل المحامي بالدفاع عن مصالحه في القضية التالية: {{case.subject}} — {{court.name}}، ملف عدد {{case.reference}}\n\nالبند الثاني: الأتعاب\nحددت الأتعاب في مبلغ {{amount}} درهم دون احتساب الرسوم، تؤدى كما يلي: …………\n\nالبند الثالث: المصاريف\nتبقى المصاريف القضائية ومصاريف التبليغ والخبرة على عاتق الموكل.\n\nحرر بـ {{firm.city}} في {{date}} في نظيرين.\n\nالموكل                    المحامي',
    fr: 'CONVENTION D’HONORAIRES\n\nEntre les soussignés :\n{{client.name}}, CIN/ICE : {{client.cin}}, demeurant à {{client.address}}, ci-après « le Client »,\nEt Maître {{attorney.name}}, Avocat au Barreau de {{bar.name}}, {{firm.name}}, ci-après « l’Avocat ».\n\nArticle 1 – Objet\nLe Client confie à l’Avocat la défense de ses intérêts dans l’affaire suivante : {{case.subject}} — {{court.name}}, dossier n° {{case.reference}}.\n\nArticle 2 – Honoraires\nLes honoraires sont fixés à la somme de {{amount}} dirhams hors taxes, payables comme suit : …………\n\nArticle 3 – Frais\nLes frais de justice, de notification, d’expertise et de déplacement sont à la charge du Client.\n\nArticle 4 – Obligations\nL’Avocat s’engage à informer le Client de l’évolution du dossier. Le Client s’engage à communiquer toutes les pièces utiles.\n\nFait à {{firm.city}}, le {{date}}, en deux exemplaires.\n\nL’Avocat                    Le Client',
  }, { pricing: pricing[1] }),
  m('tpl-c-mandat', 'وكالة للتمثيل (Mandat)', 'وكالة', 'عام', 'المكتب', {
    fr: 'MANDAT DE REPRÉSENTATION\n\nJe soussigné(e) {{client.name}}, CIN/ICE : {{client.cin}}, demeurant à {{client.address}},\n\ndonne par la présente mandat à Maître {{attorney.name}}, Avocat au Barreau de {{bar.name}}, aux fins de me représenter, m’assister et accomplir en mon nom tous actes de procédure devant le {{court.name}} dans l’affaire relative à : {{case.subject}}.\n\nFait à {{firm.city}}, le {{date}}\n\nSignature du mandant',
  }),
  m('tpl-c-protocole', 'بروتوكول صلح ودي', 'عقد', 'عام', 'صلح ودي', {
    ar: brouillon + 'بين {{client.name}}، [الهوية والصفة والعنوان]، و{{adverse.name}}، [الهوية والصفة والعنوان].\n\nموضوع النزاع [الوقائع والطلبات وحدود النزاع الذي يشمله الصلح].\nالتزامات الطرف الأول [الإجراء والأجل وكيفية إثبات التنفيذ].\nالتزامات الطرف الثاني [الإجراء والأجل وكيفية إثبات التنفيذ].\nآثار التنفيذ الكامل والإخلال [تحديد ما تم تسويته وما يبقى محفوظا والإجراء المتفق عليه في حال الإخلال].\nالإجراءات المرتبطة بالملف القضائي إن وجد [الملف، والإجراء، ومن يتخذه، وتوقيته].\nحرر في {{firm.city}} بتاريخ {{date}} في [عدد] نسخ. توقيع الطرف الأول [التوقيع]. توقيع الطرف الثاني [التوقيع].',
    fr: projet + 'Entre {{client.name}}, [identité, qualité et adresse], et {{adverse.name}}, [identité, qualité et adresse].\n\nObjet du différend [faits, demandes et périmètre exact de l’accord].\nEngagements de la première partie [prestation, délai et preuve de l’exécution].\nEngagements de la seconde partie [prestation, délai et preuve de l’exécution].\nEffets de l’exécution intégrale et de l’inexécution [droits réglés ou réservés et suites convenues].\nSi une instance est en cours [dossier, démarche convenue, responsable et moment où elle intervient].\nFait à {{firm.city}}, le {{date}}, en [nombre] exemplaires. Signatures des deux parties [signatures].',
  }),
  m('tpl-c-facture', 'تذكير بأداء فاتورة تجارية', 'مراسلة', 'عام', 'تجارة', {
    ar: brouillonCourt + 'تذكير بأداء فاتورة تجارية\n\nإلى {{adverse.name}} لفائدة {{client.name}}، يذكر الطلب [المرجع] والتسليم أو تقديم الخدمة [التاريخ والإثبات] والفاتورة [الرقم والاستحقاق والمبلغ]. تخصم الأداءات والإشعارات الدائنة [التفاصيل]. يطلب أداء الرصيد [المبلغ والكيفية] أو بيان أسباب أي اعتراض.' + signe,
    fr: projetCourt + 'Relance pour facture commerciale impayée\n\nÀ {{adverse.name}}. Pour {{client.name}}, rappeler la commande [référence], la livraison ou prestation [date et preuve] et la facture [numéro, échéance, montant]. Déduire les paiements et avoirs [détail]. Demander le paiement du solde [montant et modalités] ou un retour motivé sur toute contestation.' + signeFr,
  }),
  m('tpl-c-salaires', 'مطالبة بأجور غير مؤداة', 'مراسلة', 'عام', 'شغل', {
    ar: brouillonCourt + 'مطالبة بأجور غير مؤداة\n\nإلى {{adverse.name}} لفائدة {{client.name}}، يذكر المنصب وفترة العمل والأجر المتفق عليه [التفاصيل]. تحصر المبالغ حسب الفترات [المستحق والمؤدى والباقي والمستند]. يطلب أداء الرصيد وموافاة المعني ببيان الأداء وفق الكيفيات [تحديد].' + signe,
    fr: projetCourt + 'Réclamation de salaires impayés\n\nÀ {{adverse.name}}. Pour {{client.name}}, rappeler le poste, la période de travail et la rémunération convenue [détails]. Ventiler les sommes par période [dû, versé, solde, justificatif]. Demander la régularisation et un relevé des sommes versées selon les modalités [à préciser].' + signeFr,
  }),
  m('tpl-c-loyers', 'مطالبة بواجبات الكراء والتكاليف غير المؤداة', 'مراسلة', 'عام', 'كراء', {
    ar: brouillonCourt + 'مطالبة بواجبات الكراء والتكاليف غير المؤداة\n\nإلى {{adverse.name}}، عقد الكراء بتاريخ [التاريخ]، المحل [العنوان والاستعمال]، لفائدة {{client.name}}. يرفق حساب مفصل لكل استحقاق [الكراء والتكاليف المثبتة والأداءات والباقي] مع الوثائق. يطلب الأداء [الكيفيات والأجل بعد التحقق من العقد والنظام المطبق].' + signe,
    fr: projetCourt + 'Réclamation de loyers et charges impayés\n\nÀ {{adverse.name}}. Bail du [date], local [adresse et usage], pour {{client.name}}. Présenter le décompte par échéance [loyer, charges justifiées, paiements et solde], avec les pièces. Demander la régularisation [modalités et délai à vérifier selon le bail et le régime applicable].' + signeFr,
  }),
  m('tpl-c-requete', 'مقال افتتاحي للدعوى', 'مقال', 'ابتدائي', 'مساطر', {
    ar: 'إلى السيد رئيس {{court.name}}\n\nمقال افتتاحي\n\nلفائدة: {{client.name}}، رقم البطاقة الوطنية/التعريف الموحد: {{client.cin}}، الساكن(ة) بـ {{client.address}}\nينوب عنه الأستاذ(ة) {{attorney.name}}، المحامي(ة) بهيئة {{bar.name}}\n— المدعي\nضد: {{adverse.name}}\n— المدعى عليه\n\nأولا: الوقائع\n…………\n\nثانيا: المناقشة\n…………\n\nلهذه الأسباب\nيلتمس المدعي من المحكمة الموقرة:\nفي الشكل: قبول الطلب.\nفي الموضوع: الحكم على المدعى عليه بـ………… مع تحميله الصائر.\n\nموضوع النزاع: {{case.subject}}\n\nحرر بـ {{firm.city}} في {{date}}\nالأستاذ(ة) {{attorney.name}}',
    fr: 'À Monsieur le Président du {{court.name}}\n\nREQUÊTE INTRODUCTIVE D’INSTANCE\n\nPOUR : {{client.name}}, CIN/ICE : {{client.cin}}, demeurant à {{client.address}}\nAyant pour avocat Maître {{attorney.name}}, Avocat au Barreau de {{bar.name}}\n— Demandeur\nCONTRE : {{adverse.name}}\n— Défendeur\n\nI. LES FAITS\n…………\n\nII. EN DROIT\n…………\n\nIII. PAR CES MOTIFS\nLe demandeur sollicite qu’il plaise au Tribunal :\n- Déclarer la présente requête recevable en la forme ;\n- Au fond, condamner le défendeur à ………… ;\n- Condamner le défendeur aux dépens.\n\nObjet du litige : {{case.subject}}\n\nFait à {{firm.city}}, le {{date}}\nMaître {{attorney.name}}',
  }),
  m('tpl-c-reponse', 'مذكرة جوابية', 'مذكرة', 'عام', 'مساطر', {
    ar: brouillon + 'أمام {{court.name}}، الملف رقم {{case.reference}}\n\nلفائدة {{client.name}} بواسطة الأستاذ(ة) {{attorney.name}}، في مواجهة {{adverse.name}}\nردا على [المقال أو المذكرة وتاريخها]، نعرض ما يلي.\n\nالوقائع: [الوقائع بالترتيب مع الإحالة على المرفقات].\nفي الشكل: [الدفع إن وجد وسنده وأثره المطلوب].\nفي الموضوع: [الرد على كل ادعاء على حدة مع السند القانوني والحجة المؤيدة].\nالطلبات: [طلبات محددة ومرتبة].\nالمرفقات: [قائمة مرقمة].' + signe,
    fr: projet + 'Devant {{court.name}}, dossier n° {{case.reference}}\n\nPour {{client.name}}, représenté(e) par Me {{attorney.name}}, contre {{adverse.name}}\nEn réponse à [acte ou mémoire et date], il est exposé ce qui suit.\n\nFaits [chronologie et renvoi aux pièces].\nSur la recevabilité, le cas échéant [moyen, fondement et conséquence demandée].\nAu fond [réponse à chaque prétention, fondement et preuve correspondante].\nDemandes [énoncer précisément les demandes dans l’ordre].\nPièces jointes [bordereau numéroté].' + signeFr,
  }),
  m('tpl-c-replique', 'مذكرة تعقيبية', 'مذكرة', 'عام', 'مساطر', {
    ar: brouillonCourt + 'مذكرة تعقيبية\n\n' + devant + 'ردا على المذكرة المؤرخة في [التاريخ]، تحدد النقاط التي بقيت محل نزاع. يبين بشأن كل نقطة قول الطرف الآخر والجواب عنه والوثيقة المؤيدة. وتحدد الطلبات المتمسك بها أو المعدلة [القائمة والتعليل].' + signe,
    fr: projetCourt + 'Mémoire en réplique\n\n' + devantFr + 'En réponse au mémoire du [date], préciser les points encore contestés. Pour chaque point, identifier le passage adverse, exposer la réponse et renvoyer à la pièce correspondante. Conclure par les demandes maintenues ou modifiées [liste et justification].' + signeFr,
  }),
  m('tpl-c-pieces', 'مذكرة إيداع وثائق', 'مذكرة', 'عام', 'مساطر', {
    ar: brouillon + 'إلى كتابة الضبط لدى {{court.name}}\n\nالملف رقم {{case.reference}}، لفائدة {{client.name}} بواسطة الأستاذ(ة) {{attorney.name}}، في مواجهة {{adverse.name}}\n\nألتمس ضم الوثائق الآتية إلى الملف:\n1. [وصف الوثيقة وتاريخها وعدد صفحاتها]\n2. [وصف الوثيقة وتاريخها وعدد صفحاتها]\n[تضاف بقية الوثائق بحسب الحاجة]. طريقة وتاريخ موافاة الطرف الآخر بالوثائق، عند الاقتضاء [البيان].' + signe,
    fr: projet + 'À l’attention du greffe de {{court.name}}\n\nDossier n° {{case.reference}}. Pour {{client.name}}, représenté(e) par Me {{attorney.name}}, contre {{adverse.name}}\n\nJe sollicite le versement au dossier des pièces suivantes :\n1. [Intitulé, date et nombre de pages]\n2. [Intitulé, date et nombre de pages]\n[Compléter si nécessaire]. Le cas échéant, préciser la date et le mode de communication à la partie adverse [détails].' + signeFr,
  }),
  m('tpl-c-expert', 'طلب تعيين خبير', 'طلب', 'عام', 'مساطر', {
    ar: brouillonCourt + 'طلب تعيين خبير\n\n' + devant + 'ينصب الخلاف على [المسألة التقنية]. وتفيد الوثائق [المراجع] في إثبات [العناصر الثابتة]، فيما يلزم التحقق من [النقاط]. يلتمس تعيين خبير للقيام بـ[المعاينات والقياسات والأسئلة التقنية]، والاطلاع على [المكان أو الوثائق] وتلقي ملاحظات الأطراف وفق المسطرة المطبقة.' + signe,
    fr: projetCourt + 'Demande de désignation d’un expert\n\n' + devantFr + 'Le désaccord porte sur [question technique]. Les pièces [références] établissent [éléments acquis] et laissent à vérifier [points]. Il est demandé de désigner un expert chargé de [constats, mesures et questions techniques], avec accès à [lieu ou documents] et observations des parties selon la procédure applicable.' + signeFr,
  }),
  m('tpl-c-observations', 'ملاحظات بشأن تقرير الخبرة', 'مذكرة', 'عام', 'مساطر', {
    ar: brouillonCourt + 'ملاحظات بشأن تقرير الخبرة\n\n' + devant + 'التقرير المؤرخ في [التاريخ] والمأمورية المحددة بموجب [المقرر أو المرجع]. تبين لكل ملاحظة الفقرة المعنية والنقطة المرتبطة بالمأمورية والوثيقة أو الحساب المطلوب التحقق منه. الطلب المعلل [الأخذ بالملاحظات أو طلب إيضاحات أو إجراء مناسب آخر].' + signe,
    fr: projetCourt + 'Observations sur un rapport d’expertise\n\n' + devantFr + 'Rapport du [date], mission définie par [décision ou référence]. Pour chaque observation, préciser le passage du rapport, le point de la mission concerné et la pièce ou le calcul à vérifier. Demande motivée [prise en compte des observations, éclaircissements ou autre mesure adaptée].' + signeFr,
  }),
  m('tpl-c-renvoi', 'طلب تأخير الجلسة', 'طلب', 'عام', 'مساطر', {
    ar: brouillon + 'إلى الهيئة الموقرة لدى {{court.name}}\n\nالملف رقم {{case.reference}}، لفائدة {{client.name}} بواسطة الأستاذ(ة) {{attorney.name}}، في مواجهة {{adverse.name}}\nالجلسة المعينة بتاريخ {{hearing.date}}.\n\nألتمس تأخير النظر في الملف إلى جلسة لاحقة للسبب الآتي [بيان السبب ووجه ضرورته]. الإجراء المراد استكماله [الوثيقة أو الإجراء] والمدة اللازمة تقديرا [المدة]. سند الطلب [الوثائق إن وجدت]، مع حفظ حقوق الأطراف.' + signe,
    fr: projet + 'À la formation saisie de {{court.name}}\n\nPour {{client.name}}, représenté(e) par Me {{attorney.name}}. Dossier n° {{case.reference}}. Audience du {{hearing.date}} contre {{adverse.name}}.\n\nJe sollicite le renvoi à une audience ultérieure pour le motif suivant [motif circonstancié]. Démarche à accomplir [acte ou pièce] et durée estimée [durée]. Justificatifs [liste, le cas échéant]. La demande est présentée sous réserve des droits des parties.' + signeFr,
  }),
  m('tpl-c-copie', 'طلب الحصول على نسخة من حكم أو قرار', 'طلب', 'عام', 'مساطر', {
    ar: brouillon + 'إلى السيد(ة) رئيس(ة) كتابة الضبط لدى {{court.name}}\n\nلفائدة {{client.name}}، ينوب عنه(ا) الأستاذ(ة) {{attorney.name}}.\nالملف رقم {{case.reference}} موضوعه {{case.subject}}\n\nألتمس تسليمي نسخة [عادية / مطابقة للأصل بحسب المطلوب] من [الحكم / القرار] رقم {{judgment.reference}} الصادر بتاريخ {{judgment.date}} في الملف المشار إليه. صفة مقدم الطلب [الصفة]، والمرفقات المؤيدة لها [قائمة الوثائق]. يرجى بيان إجراءات التسلم عند الاقتضاء.' + signe,
    fr: projet + 'À l’attention du greffe de {{court.name}}\n\nPour {{client.name}}, représenté(e) par Me {{attorney.name}}.\nDossier n° {{case.reference}}. Objet du dossier : {{case.subject}}.\n\nJe sollicite la délivrance d’une copie [simple / certifiée conforme selon le besoin] du [jugement / arrêt] n° {{judgment.reference}}, rendu le {{judgment.date}} dans le dossier indiqué. Qualité du demandeur [qualité]. Pièces justificatives [liste]. Merci de préciser, le cas échéant, les modalités de retrait.' + signeFr,
  }),
  m('tpl-c-attestation', 'طلب شهادة بشأن الطعن المفيد', 'طلب', 'عام', 'مساطر', {
    ar: brouillon + 'إلى كتابة الضبط لدى {{court.name}}\n\nلفائدة {{client.name}}، بواسطة الأستاذ(ة) {{attorney.name}}، الملف رقم {{case.reference}}\nالقرار أو الحكم رقم {{judgment.reference}} بتاريخ {{judgment.date}}. نوع الطعن المعني [حسب المقرر والطلب].\n\nألتمس، متى كانت هذه الشهادة متاحة وحسب وضعية الملف، إفادتي بما إذا كان قد تم تسجيل طعن من النوع المبين أعلاه بشأن المقرر المذكور، وتسليمي الشهادة المناسبة. المرفقات [نسخة المقرر وما يثبت الصفة والمستندات اللازمة بحسب الملف].' + signe,
    fr: projet + 'À l’attention du greffe de {{court.name}}\n\nPour {{client.name}}, par Me {{attorney.name}}. Dossier n° {{case.reference}}.\nDécision n° {{judgment.reference}} du {{judgment.date}}. Voie de recours visée [à préciser pour cette décision].\n\nSi ce document est délivrable au regard du dossier, je sollicite une attestation indiquant si un recours de la nature précisée a été enregistré contre la décision référencée. Pièces jointes [décision, justificatif de qualité et pièces utiles selon le dossier].' + signeFr,
  }),
  m('tpl-c-nafaqa', 'طلب تحديد النفقة أو مراجعتها', 'طلب', 'ابتدائي', 'أسرة', {
    ar: brouillonCourt + 'طلب تحديد النفقة أو مراجعتها\n\n' + devant + 'المستفيدون وصلتهم بالأطراف [تحديد]. الوضع العائلي والمقرر السابق إن وجد [المرجع والمبلغ]. تبين الحاجات والموارد المعروفة والمبالغ المؤداة والتغييرات الطارئة مع المستندات. الطلبات [المبلغ والفترة وباقي البيانات بحسب الملف].' + signe,
    fr: projetCourt + 'Demande de fixation ou de révision de pension alimentaire\n\n' + devantFr + 'Bénéficiaires et lien avec les parties [à préciser]. Situation familiale et décision antérieure le cas échéant [référence et montant]. Exposer les besoins, les ressources connues, les versements et les changements intervenus, justificatifs à l’appui. Demandes [montant, période et autres précisions selon le dossier].' + signeFr,
  }),
  m('tpl-c-appel', 'مسودة مقال استئنافي', 'مقال', 'استئناف', 'مساطر', {
    ar: brouillonCourt + 'مسودة مقال استئنافي\n\n' + devant + 'المقرر المطعون فيه [المحكمة والرقم والتاريخ والمنطوق ومعطيات التبليغ]. تحدد الأجزاء المطعون فيها [القائمة]. يبين لكل سبب الجزء المعني ووجه الطعن وسنده والوثائق المؤيدة له. الطلبات [النتيجة المطلوبة لكل جزء]. يراجع الأجل والاختصاص وطريقة الإيداع والمرفقات قبل التقديم.' + signe,
    fr: projetCourt + 'Trame de requête d’appel\n\n' + devantFr + 'Décision attaquée [juridiction, numéro, date, dispositif et éléments de notification]. Délimiter les chefs contestés [liste]. Pour chaque moyen, indiquer le chef concerné, le grief, son fondement et les pièces. Demandes [résultat demandé pour chaque chef]. Vérifier le délai, la juridiction, le mode de saisine et les pièces avant dépôt.' + signeFr,
  }),
  m('tpl-c-notification', 'طلب تبليغ حكم أو قرار', 'طلب', 'تنفيذ', 'تنفيذ', {
    ar: brouillon + 'إلى [الجهة المختصة بالتبليغ]\n\nلفائدة {{client.name}}، ينوب عنه(ا) الأستاذ(ة) {{attorney.name}}.\nالمقرر الصادر عن {{court.name}} في الملف رقم {{case.reference}}، تحت رقم {{judgment.reference}} بتاريخ {{judgment.date}}.\n\nألتمس مباشرة إجراءات تبليغ المقرر إلى {{adverse.name}} بالعنوان {{adverse.address}} [العنوان الكامل مع بيانات التحديد]، وفق المسطرة المطبقة، وموافاتي بما يفيد مآل إجراءات التبليغ. المرفقات [نسخة المقرر والمستندات اللازمة].' + signe,
    fr: projet + 'À l’attention de [autorité ou professionnel compétent pour la notification]\n\nPour {{client.name}}, représenté(e) par Me {{attorney.name}}.\nDécision de {{court.name}}, dossier n° {{case.reference}}, décision n° {{judgment.reference}} du {{judgment.date}}.\n\nJe vous prie de procéder à la notification à {{adverse.name}}, à l’adresse {{adverse.address}} [adresse complète et éléments de localisation], selon la procédure applicable, et de me transmettre le justificatif établi à l’issue de la démarche. Pièces jointes [décision et justificatifs utiles].' + signeFr,
  }),
  m('tpl-c-copie-executoire', 'طلب الحصول على نسخة تنفيذية', 'طلب', 'تنفيذ', 'تنفيذ', {
    ar: brouillon + 'إلى كتابة الضبط لدى {{court.name}}\n\nلفائدة {{client.name}}، بواسطة الأستاذ(ة) {{attorney.name}}، في الملف رقم {{case.reference}}\nألتمس تسليمي نسخة تنفيذية من [الحكم / القرار] رقم {{judgment.reference}} الصادر بتاريخ {{judgment.date}}، بعد التحقق من شروط تسليمها بحسب وضعية الملف. صفة المستفيد [الصفة]. المرفقات [الوثائق المثبتة للصفة وأي مستند يلزم بحسب الملف].' + signe,
    fr: projet + 'À l’attention du greffe de {{court.name}}\n\nPour {{client.name}}, par Me {{attorney.name}}, dossier n° {{case.reference}}.\nJe sollicite la délivrance d’une copie exécutoire du [jugement / arrêt] n° {{judgment.reference}}, rendu le {{judgment.date}}, sous réserve de la vérification des conditions de délivrance au regard du dossier. Qualité du bénéficiaire [qualité]. Pièces jointes [justificatifs de qualité et pièces pertinentes].' + signeFr,
  }),
  m('tpl-c-ouverture-execution', 'طلب فتح ملف التنفيذ', 'طلب', 'تنفيذ', 'تنفيذ', {
    ar: brouillon + 'إلى [الجهة المكلفة بالتنفيذ]\n\nلفائدة {{client.name}}، ينوب عنه(ا) الأستاذ(ة) {{attorney.name}}، في مواجهة {{adverse.name}}\nالسند موضوع التنفيذ [نوعه ورقمه وتاريخه]، صادر عن {{court.name}} في الملف رقم {{case.reference}}\n\nألتمس فتح ملف لتنفيذ ما قضى به السند، في حدود منطوقه [نقل المقتضى المراد تنفيذه]. عنوان المنفذ عليه {{adverse.address}}. المبالغ عند الاقتضاء [الأصل والمبالغ المؤداة والرصيد وطريقة الحساب]. المرفقات [السند القابل للتنفيذ والوثائق المتعلقة بالتبليغ بحسب الملف].' + signe,
    fr: projet + 'À l’attention de [service ou professionnel chargé de l’exécution]\n\nPour {{client.name}}, représenté(e) par Me {{attorney.name}}, à l’encontre de {{adverse.name}}\nTitre à exécuter [nature, numéro et date], délivré par {{court.name}} dans le dossier n° {{case.reference}}\n\nJe sollicite l’ouverture d’un dossier aux fins d’exécution de [reproduire la partie du dispositif concernée]. Adresse du débiteur : {{adverse.address}}. Le cas échéant, détail des sommes [principal, paiements déjà reçus, solde et calcul]. Pièces jointes [titre exécutoire et documents de notification pertinents].' + signeFr,
  }),
  m('tpl-c-etat-execution', 'طلب بيان مآل إجراءات التنفيذ', 'طلب', 'تنفيذ', 'تنفيذ', {
    ar: brouillonCourt + 'طلب بيان مآل إجراءات التنفيذ\n\nإلى [الجهة المكلفة بالتنفيذ]. السند [نوعه ورقمه وتاريخه] وملف التنفيذ [مرجعه الخاص]. يرجى بيان الإجراءات المنجزة والمحاضر المتاحة والمبالغ المستوفاة عند الاقتضاء والوثائق اللازمة للمتابعة. المرفقات [المراجع المفيدة].' + signe,
    fr: projetCourt + 'Demande d’état d’avancement d’une exécution\n\nÀ [service ou professionnel chargé de l’exécution]. Titre [nature, numéro et date], dossier d’exécution [référence propre]. Merci d’indiquer les diligences effectuées, les actes disponibles, les sommes éventuellement encaissées et les éléments à fournir pour la suite. Pièces jointes [références utiles].' + signeFr,
  }),
];

export const templateSeeds = [
  // ——— Général : honoraires, procuration, contrats, mises en demeure, correspondance ———
  t('tpl-fees', 'اتفاق أتعاب بالساعة', types[0], 'عام', {
    ar: 'مشروع اتفاق أتعاب\nالتاريخ: {{date}}\n\nبين: {{firm.name}}، في شخص الأستاذ(ة) {{attorney.name}}\nو: {{client.name}}، العنوان: {{client.address}}\n\nالملف: {{case.reference}} — {{case.subject}}\nنطاق العمل: {{scope}}\n\nالأتعاب: {{hourly_rate}} درهم عن كل ساعة عمل، تُحتسب حسب كشف مفصل يُسلَّم للموكل.\nالمصاريف القضائية ومصاريف التنقل والتبليغ على عاتق الموكل وتؤدى عند تقديم الوصل.\n\nإمضاء المحامي                    إمضاء الموكل',
    fr: 'Projet de convention d’honoraires\nDate : {{date}}\n\nEntre : {{firm.name}}, représenté par Maître {{attorney.name}}\nEt : {{client.name}}, demeurant {{client.address}}\n\nDossier : {{case.reference}} — {{case.subject}}\nMission : {{scope}}\n\nHonoraires : {{hourly_rate}} MAD par heure, selon relevé détaillé remis au client.\nLes frais de justice, de déplacement et de signification sont à la charge du client, sur justificatif.\n\nL’avocat                    Le client',
    en: 'Draft fee agreement\nDate: {{date}}\n\nBetween: {{firm.name}}, represented by {{attorney.name}}\nAnd: {{client.name}}, {{client.address}}\n\nCase: {{case.reference}} — {{case.subject}}\nScope: {{scope}}\n\nFees: {{hourly_rate}} MAD per hour, based on a detailed statement given to the client.\nCourt, travel and service costs are borne by the client, upon receipt.\n\nThe lawyer                    The client',
  }, { pricing: pricing[0] }),
  t('tpl-fees-fixed', 'اتفاق أتعاب بمبلغ ثابت', types[0], 'عام', {
    ar: 'مشروع اتفاق أتعاب\nالتاريخ: {{date}}\n\nبين: {{firm.name}}، في شخص الأستاذ(ة) {{attorney.name}}\nو: {{client.name}}\n\nالملف: {{case.reference}} — {{case.subject}}\nنطاق العمل: {{scope}}\n\nالأتعاب الجزافية: {{amount}} درهم، تؤدى على النحو التالي:\n— …… عند التوقيع على هذا الاتفاق؛\n— …… عند ……\nالمصاريف القضائية غير داخلة في هذا المبلغ.\n\nإمضاء المحامي                    إمضاء الموكل',
    fr: 'Projet de convention d’honoraires forfaitaires\nDate : {{date}}\n\nEntre : {{firm.name}}, représenté par Maître {{attorney.name}}\nEt : {{client.name}}\n\nDossier : {{case.reference}} — {{case.subject}}\nMission : {{scope}}\n\nHonoraires forfaitaires : {{amount}} MAD, payables comme suit :\n— …… à la signature ;\n— …… à ……\nLes frais de justice ne sont pas compris dans ce forfait.\n\nL’avocat                    Le client',
  }, { pricing: pricing[1] }),
  t('tpl-fees-success', 'اتفاق أتعاب مع نسبة عن النتيجة', types[0], 'عام', {
    ar: 'مشروع اتفاق أتعاب\nالتاريخ: {{date}}\n\nبين: {{firm.name}}، في شخص الأستاذ(ة) {{attorney.name}}\nو: {{client.name}}\n\nالملف: {{case.reference}} — {{case.subject}}\n\nأتعاب ثابتة: {{amount}} درهم.\nأتعاب إضافية مرتبطة بالنتيجة: {{success_rate}} من المبالغ المحصلة فعليا لفائدة الموكل.\nيحدد الطرفان بتراض كيفية الأداء عند التحصيل.\n\nإمضاء المحامي                    إمضاء الموكل',
    fr: 'Projet de convention d’honoraires avec complément de résultat\nDate : {{date}}\n\nEntre : {{firm.name}}, représenté par Maître {{attorney.name}}\nEt : {{client.name}}\n\nDossier : {{case.reference}} — {{case.subject}}\n\nHonoraires fixes : {{amount}} MAD.\nHonoraire de résultat : {{success_rate}} des sommes effectivement recouvrées au profit du client.\nLes modalités de règlement sont convenues lors du recouvrement.\n\nL’avocat                    Le client',
  }, { pricing: pricing[2] }),
  t('tpl-procuration', 'وكالة خاصة للتقاضي', types[5], 'عام', {
    ar: 'وكالة خاصة\n\nأنا الموقع(ة) أسفله: {{client.name}}\nرقم البطاقة الوطنية: {{client.cin}}\nالعنوان: {{client.address}}\n\nأوكل الأستاذ(ة) {{attorney.name}}، المحامي(ة) بهيئة {{bar.name}}، لينوب عني في الملف {{case.reference}} أمام {{court.name}}، في موضوع: {{case.subject}}، وله في ذلك تقديم المقالات والمذكرات والطعون وتسلم الوثائق.\n\nحرر بتاريخ: {{date}}\nالإمضاء:',
    fr: 'Procuration spéciale\n\nJe soussigné(e) : {{client.name}}\nCIN : {{client.cin}}\nDemeurant : {{client.address}}\n\nDonne pouvoir à Maître {{attorney.name}}, avocat au barreau de {{bar.name}}, de me représenter dans le dossier {{case.reference}} devant {{court.name}}, objet : {{case.subject}}, et à cet effet de déposer requêtes, mémoires et recours et de retirer toutes pièces.\n\nFait le : {{date}}\nSignature :',
  }),
  t('tpl-mise-en-demeure', 'إنذار بالأداء', types[4], 'عام', {
    ar: tete + '\nالتاريخ: {{date}}\n\nإلى السيد(ة): {{adverse.name}}\nالعنوان: {{adverse.address}}\n\nالموضوع: إنذار بأداء مبلغ {{amount}} درهم\n\nبناء على تكليف موكلنا {{client.name}}، نطلب منكم أداء المبلغ المذكور أعلاه، المترتب عن ……، داخل الأجل المحدد في هذا الإنذار، وإلا سنضطر إلى سلوك المساطر القانونية المناسبة دون إشعار آخر.\n\nوتقبلوا فائق الاحترام.\nالأستاذ(ة) {{attorney.name}}',
    fr: entete + '\nDate : {{date}}\n\nÀ : {{adverse.name}}\nAdresse : {{adverse.address}}\n\nObjet : mise en demeure de payer la somme de {{amount}} MAD\n\nAgissant pour le compte de notre client {{client.name}}, nous vous mettons en demeure de régler la somme ci-dessus, due au titre de ……, dans le délai indiqué au présent courrier, faute de quoi nous engagerons sans autre avis les procédures appropriées.\n\nMaître {{attorney.name}}',
  }),
  t('tpl-mise-en-demeure-local', 'إنذار بإفراغ محل', types[4], 'عام', {
    ar: tete + '\nالتاريخ: {{date}}\n\nإلى السيد(ة): {{adverse.name}}\nالعنوان: {{adverse.address}}\n\nالموضوع: إنذار بالإفراغ\n\nبناء على تكليف موكلنا {{client.name}}، مالك المحل الكائن بـ……، نخبركم بأن موكلنا يطالب بإفراغ المحل للأسباب التالية: ……\nوعليه، نطلب منكم إفراغ المحل داخل الأجل المنصوص عليه قانونا، وإلا سيتم اللجوء إلى القضاء.\n\nوتقبلوا فائق الاحترام.\nالأستاذ(ة) {{attorney.name}}',
  }),
  t('tpl-contract', 'مشروع عقد خدمات', types[6], 'عام', {
    ar: 'عقد تقديم خدمات\n\nبتاريخ {{date}}، تم الاتفاق بين:\nالطرف الأول: {{client.name}}، العنوان: {{client.address}}\nالطرف الثاني: {{adverse.name}}، العنوان: {{adverse.address}}\n\nالبند 1 — الموضوع: {{scope}}\nالبند 2 — المدة: ……\nالبند 3 — المقابل: {{amount}} درهم، يؤدى ……\nالبند 4 — التزامات الطرفين: ……\nالبند 5 — الفسخ: ……\nالبند 6 — النزاعات: يختص بالنظر فيها ……\n\nإمضاء الطرف الأول                    إمضاء الطرف الثاني',
    fr: 'Contrat de prestation de services\n\nLe {{date}}, entre :\nPartie 1 : {{client.name}}, demeurant {{client.address}}\nPartie 2 : {{adverse.name}}, demeurant {{adverse.address}}\n\nArticle 1 — Objet : {{scope}}\nArticle 2 — Durée : ……\nArticle 3 — Prix : {{amount}} MAD, payable ……\nArticle 4 — Obligations des parties : ……\nArticle 5 — Résiliation : ……\nArticle 6 — Litiges : compétence de ……\n\nPartie 1                    Partie 2',
  }),
  t('tpl-transaction', 'محضر صلح بين الطرفين', types[6], 'عام', {
    ar: 'محضر صلح\n\nبتاريخ {{date}}، اتفق كل من:\n{{client.name}}، العنوان: {{client.address}}\nو {{adverse.name}}، العنوان: {{adverse.address}}\n\nعلى إنهاء النزاع موضوع الملف {{case.reference}} المعروض على {{court.name}}، وذلك وفق ما يلي:\n1. ……\n2. ……\n3. يتنازل الطرفان عن كل مطالبة أخرى تتعلق بموضوع هذا النزاع بعد تنفيذ ما سبق.\n\nإمضاء الطرف الأول                    إمضاء الطرف الثاني',
  }),
  t('tpl-letter', 'مراسلة لتحديث ملف', types[7], 'عام', {
    ar: tete + '\nإلى {{client.name}}\nالتاريخ: {{date}}\n\nالموضوع: متابعة الملف {{case.reference}}\nالمحكمة: {{court.name}}\n\nتحية طيبة، وبعد،\nنحيطكم علما بآخر مستجدات ملفكم: {{scope}}\n\nنبقى رهن إشارتكم لكل استفسار.\nالأستاذ(ة) {{attorney.name}}',
    fr: entete + '\nÀ : {{client.name}}\nDate : {{date}}\n\nObjet : suivi du dossier {{case.reference}}\nJuridiction : {{court.name}}\n\nMadame, Monsieur,\nNous vous informons de l’état de votre dossier : {{scope}}\n\nNous restons à votre disposition.\nMaître {{attorney.name}}',
  }),
  t('tpl-letter-hearing', 'إخبار الموكل بموعد جلسة', types[7], 'عام', {
    ar: 'السلام عليكم {{client.name}}،\nنخبركم بأن ملفكم عدد {{case.reference}} مدرج بجلسة {{hearing.date}} أمام {{court.name}} ({{case.chamber}}).\nالمطلوب منكم: ……\nمع تحيات {{firm.name}}',
    fr: 'Bonjour {{client.name}},\nVotre dossier n° {{case.reference}} est inscrit à l’audience du {{hearing.date}} devant {{court.name}} ({{case.chamber}}).\nÀ prévoir de votre part : ……\n{{firm.name}}',
  }),
  t('tpl-letter-judgment', 'إخبار الموكل بصدور الحكم', types[7], 'عام', {
    ar: tete + '\nإلى {{client.name}}\nالتاريخ: {{date}}\n\nالموضوع: صدور حكم في الملف {{case.reference}}\n\nنخبركم بصدور الحكم عدد {{judgment.reference}} بتاريخ {{judgment.date}} عن {{court.name}}، وقد قضى بما يلي: ……\n\nنقترح عليكم ما يلي: ……\nنرجو منكم موافاتنا بقراركم في أقرب الآجال.\nالأستاذ(ة) {{attorney.name}}',
    fr: entete + '\nÀ : {{client.name}}\nDate : {{date}}\n\nObjet : jugement rendu dans le dossier {{case.reference}}\n\nLe jugement n° {{judgment.reference}} a été rendu le {{judgment.date}} par {{court.name}}. Il a décidé : ……\n\nNous vous proposons : ……\nMerci de nous faire part de votre décision dans les meilleurs délais.\nMaître {{attorney.name}}',
  }),

  // ——— Première instance ———
  t('tpl-requete-paiement', 'مقال افتتاحي من أجل الأداء', types[1], 'ابتدائي', {
    ar: tete + '\nإلى السيد رئيس {{court.name}}\n\nمقال افتتاحي من أجل الأداء\n\n' + parties + '\nيتشرف العارض بأن يعرض ما يلي:\nفي الوقائع:\nإن العارض دائن للمدعى عليه بمبلغ {{amount}} درهم، ناتج عن …… (الفواتير / الكمبيالات / العقد المؤرخ في ……).\nوقد امتنع المدعى عليه عن الأداء رغم الإنذار الموجه إليه بتاريخ ……\n\nفي القانون:\n……\n\nلهذه الأسباب، يلتمس العارض:\nفي الشكل: قبول المقال.\nفي الموضوع: الحكم على المدعى عليه بأدائه لفائدة العارض مبلغ {{amount}} درهم، مع الفوائد القانونية من تاريخ ……، وتعويض عن التماطل قدره …… درهم، وتحميله الصائر.\n\nالمرفقات: ……' + fin,
    fr: entete + '\nÀ Monsieur le Président de {{court.name}}\n\nRequête introductive d’instance en paiement\n\n' + partiesFr + '\nLe requérant a l’honneur d’exposer :\nEn fait :\nLe requérant est créancier du défendeur de la somme de {{amount}} MAD, au titre de …… (factures / effets / contrat du ……).\nMalgré la mise en demeure du ……, le défendeur n’a pas payé.\n\nEn droit :\n……\n\nPar ces motifs, le requérant sollicite :\nEn la forme : recevoir la requête.\nAu fond : condamner le défendeur à lui payer la somme de {{amount}} MAD, avec les intérêts légaux à compter du ……, des dommages-intérêts pour retard de …… MAD, et les dépens.\n\nPièces jointes : ……' + finFr,
  }),
  t('tpl-requete-indemnite', 'مقال افتتاحي من أجل التعويض', types[1], 'ابتدائي', {
    ar: tete + '\nإلى السيد رئيس {{court.name}}\n\nمقال افتتاحي من أجل التعويض\n\n' + parties + '\nفي الوقائع:\nبتاريخ ……، تعرض العارض لضرر تمثل في …… بسبب ……\nويتحمل المدعى عليه مسؤولية هذا الضرر لأن ……\n\nفي الضرر:\n— ضرر مادي: ……\n— ضرر معنوي: ……\n\nلهذه الأسباب، يلتمس العارض:\nفي الشكل: قبول المقال.\nفي الموضوع: الحكم على المدعى عليه بأدائه تعويضا قدره {{amount}} درهم، واحتياطيا إجراء خبرة لتحديد الضرر مع حفظ حق العارض في تقديم مطالبه بعدها، وتحميله الصائر.' + fin,
  }),
  t('tpl-memoire-reponse', 'مذكرة جوابية', types[2], 'ابتدائي', {
    ar: tete + '\nإلى السيد رئيس {{court.name}}\n\nمذكرة جوابية\n\n' + dossierAr + parties + '\nجوابا على المقال الافتتاحي، يتشرف العارض بأن يعرض ما يلي:\n\nفي الشكل:\n……\n\nفي الموضوع:\n1. ……\n2. ……\n\nلهذه الأسباب، يلتمس العارض:\nفي الشكل: ……\nفي الموضوع: رفض الطلب وتحميل المدعي الصائر.' + fin,
    fr: entete + '\nÀ Monsieur le Président de {{court.name}}\n\nMémoire en réponse\n\n' + dossierFr + partiesFr + '\nEn réponse à la requête introductive, le concluant expose :\n\nEn la forme :\n……\n\nAu fond :\n1. ……\n2. ……\n\nPar ces motifs, le concluant sollicite :\nEn la forme : ……\nAu fond : le rejet de la demande et la condamnation du demandeur aux dépens.' + finFr,
  }),
  t('tpl-memoire-replique', 'مذكرة تعقيبية', types[2], 'ابتدائي', {
    ar: tete + '\nإلى السيد رئيس {{court.name}}\n\nمذكرة تعقيبية\n\n' + dossierAr + parties + '\nتعقيبا على مذكرة الطرف المدعى عليه المدلى بها بجلسة ……، يتشرف العارض بأن يعرض ما يلي:\n\n1. بخصوص الدفع بـ ……: ……\n2. بخصوص ……: ……\n\nلهذه الأسباب، يلتمس العارض:\nرد دفوع المدعى عليه، والحكم وفق ما جاء في المقال الافتتاحي.' + fin,
    fr: entete + '\nÀ Monsieur le Président de {{court.name}}\n\nMémoire en réplique\n\n' + dossierFr + partiesFr + '\nEn réplique au mémoire du défendeur produit à l’audience du ……, le concluant expose :\n\n1. Sur le moyen tiré de …… : ……\n2. Sur …… : ……\n\nPar ces motifs, le concluant sollicite :\nle rejet des moyens du défendeur et l’adjudication des conclusions de la requête introductive.' + finFr,
  }),
  t('tpl-memoire-expertise', 'مذكرة بعد الخبرة', types[2], 'ابتدائي', {
    ar: tete + '\nإلى السيد رئيس {{court.name}}\n\nمذكرة بعد الخبرة\n\n' + dossierAr + parties + '\nبعد الاطلاع على تقرير الخبرة المنجزة من طرف الخبير(ة) …… والمودع بتاريخ ……، يتشرف العارض بأن يبدي ما يلي:\n\n1. حول احترام الخبير لمقتضيات الحكم التمهيدي: ……\n2. حول النتائج المتوصل إليها: ……\n\nلهذه الأسباب، يلتمس العارض:\nالمصادقة على تقرير الخبرة / استبعاده وإجراء خبرة مضادة، والحكم وفق مطالب العارض.' + fin,
  }),
  t('tpl-demande-expertise', 'ملتمس إجراء خبرة', types[3], 'ابتدائي', {
    ar: tete + '\nإلى السيد رئيس {{court.name}}\n\nملتمس من أجل إجراء خبرة\n\n' + dossierAr + parties + '\nيلتمس العارض الأمر بإجراء خبرة ……، يعهد بها إلى خبير مختص، تكون مهمته:\n1. ……\n2. ……\n3. ……\nمع حفظ حق العارض في الإدلاء بمستنتجاته بعد الخبرة.' + fin,
  }),
  t('tpl-demande-report', 'ملتمس تأخير القضية', types[3], 'ابتدائي', {
    ar: tete + '\nإلى السيد رئيس {{court.name}}\n\nملتمس تأخير\n\n' + dossierAr + '\nيلتمس الأستاذ(ة) {{attorney.name}}، نائب(ة) {{client.name}}، تأخير الملف المدرج بجلسة {{hearing.date}} لجلسة لاحقة، وذلك من أجل ……\n\nوتقبلوا فائق التقدير والاحترام.\nحرر بتاريخ {{date}}',
  }),

  // ——— Appel ———
  t('tpl-appel', 'مقال استئنافي', types[1], 'استئناف', {
    ar: tete + '\nإلى السيد الرئيس الأول\n{{court.name}}\n\nمقال استئنافي\n\nالمستأنف: {{client.name}}، العنوان: {{client.address}}\nينوب عنه: الأستاذ(ة) {{attorney.name}}\nالمستأنف عليه: {{adverse.name}}، العنوان: {{adverse.address}}\n\nضد الحكم عدد {{judgment.reference}} الصادر بتاريخ {{judgment.date}} في الملف عدد {{case.reference}}، والقاضي بما يلي: ……\n\nفي الشكل:\nقدم الاستئناف داخل الأجل القانوني ووفق الشكليات المطلوبة، مما يتعين معه قبوله.\n\nفي الموضوع — أسباب الاستئناف:\nالسبب الأول: ……\nالسبب الثاني: ……\n\nلهذه الأسباب، يلتمس العارض:\nفي الشكل: قبول الاستئناف.\nفي الموضوع: إلغاء الحكم المستأنف، والحكم من جديد بـ……، وتحميل المستأنف عليه الصائر.' + fin,
    fr: entete + '\nÀ Monsieur le Premier Président de {{court.name}}\n\nRequête d’appel\n\nAppelant : {{client.name}}, demeurant {{client.address}}\nReprésenté par : Maître {{attorney.name}}\nIntimé : {{adverse.name}}, demeurant {{adverse.address}}\n\nContre le jugement n° {{judgment.reference}} rendu le {{judgment.date}} dans le dossier n° {{case.reference}}, qui a décidé : ……\n\nEn la forme :\nL’appel a été interjeté dans le délai et les formes légales ; il est recevable.\n\nAu fond — moyens d’appel :\nPremier moyen : ……\nDeuxième moyen : ……\n\nPar ces motifs, l’appelant sollicite :\nEn la forme : recevoir l’appel.\nAu fond : infirmer le jugement entrepris, statuer à nouveau en ……, et condamner l’intimé aux dépens.' + finFr,
  }),
  t('tpl-memoire-reponse-appel', 'مذكرة جوابية في المرحلة الاستئنافية', types[2], 'استئناف', {
    ar: tete + '\nإلى السيد الرئيس الأول\n{{court.name}}\n\nمذكرة جوابية\n\n' + dossierAr + 'لفائدة المستأنف عليه: {{client.name}}\nينوب عنه: الأستاذ(ة) {{attorney.name}}\nضد المستأنف: {{adverse.name}}\n\nجوابا على المقال الاستئنافي، يتشرف العارض بأن يعرض ما يلي:\n1. ردا على السبب الأول: ……\n2. ردا على السبب الثاني: ……\n\nلهذه الأسباب، يلتمس العارض:\nتأييد الحكم المستأنف فيما قضى به، وتحميل المستأنف الصائر.' + fin,
  }),

  // ——— Cassation ———
  t('tpl-cassation', 'عريضة النقض', types[1], 'نقض', {
    ar: tete + '\nإلى السادة الرئيس الأول والمستشارين بمحكمة النقض\n\nعريضة النقض\n\nطالب النقض: {{client.name}}، العنوان: {{client.address}}\nينوب عنه: الأستاذ(ة) {{attorney.name}}\nالمطلوب في النقض: {{adverse.name}}، العنوان: {{adverse.address}}\n\nضد القرار عدد {{judgment.reference}} الصادر بتاريخ {{judgment.date}} عن {{court.name}} في الملف عدد {{case.reference}}.\n\nملخص الوقائع:\n……\n\nوسائل النقض:\nالوسيلة الأولى: ……\nالوسيلة الثانية: ……\n\nلهذه الأسباب، يلتمس العارض:\nنقض القرار المطعون فيه وإحالة الملف على نفس المحكمة للبت فيه من جديد طبقا للقانون، وتحميل المطلوب في النقض الصائر.' + fin,
  }),

  // ——— Exécution ———
  t('tpl-demande-execution', 'طلب تنفيذ حكم', types[3], 'تنفيذ', {
    ar: tete + '\nإلى السيد رئيس مصلحة كتابة الضبط — قسم التنفيذ لدى {{court.name}}\n\nطلب تنفيذ\n\nطالب التنفيذ: {{client.name}}\nينوب عنه: الأستاذ(ة) {{attorney.name}}\nالمنفذ عليه: {{adverse.name}}، العنوان: {{adverse.address}}\n\nيلتمس العارض تنفيذ الحكم عدد {{judgment.reference}} الصادر بتاريخ {{judgment.date}} في الملف عدد {{case.reference}}، والقاضي بـ……\n\nالمرفقات: نسخة تنفيذية من الحكم، ……' + fin,
  }),
  t('tpl-notification', 'طلب تبليغ حكم', types[3], 'تنفيذ', {
    ar: tete + '\nإلى السيد رئيس كتابة الضبط لدى {{court.name}}\n\nطلب تبليغ\n\nيلتمس الأستاذ(ة) {{attorney.name}}، نائب(ة) {{client.name}}، تبليغ الحكم عدد {{judgment.reference}} الصادر بتاريخ {{judgment.date}} في الملف عدد {{case.reference}} إلى {{adverse.name}} بعنوانه: {{adverse.address}}.\n\nوتقبلوا فائق التقدير والاحترام.\nحرر بتاريخ {{date}}',
  }),
  t('tpl-copie-jugement', 'طلب الحصول على نسخة حكم', types[3], 'تنفيذ', {
    ar: 'إلى السيد رئيس كتابة الضبط لدى {{court.name}}\n\nالموضوع: طلب نسخة من الحكم\nالملف عدد: {{case.reference}}\nبين: {{client.name}} و {{adverse.name}}\n\nيشرفني أن ألتمس منكم تسليمي نسخة (عادية / تنفيذية) من الحكم الصادر في الملف المشار إليه أعلاه.\n\nوتقبلوا فائق التقدير والاحترام.\nالأستاذ(ة) {{attorney.name}} — {{date}}',
    fr: 'À Monsieur le Greffier en chef de {{court.name}}\n\nObjet : demande de copie de jugement\nDossier n° : {{case.reference}}\nEntre : {{client.name}} et {{adverse.name}}\n\nJ’ai l’honneur de solliciter la délivrance d’une copie (simple / exécutoire) du jugement rendu dans le dossier ci-dessus.\n\nMaître {{attorney.name}} — {{date}}',
  }),

  // ——— Trames bilingues du cabinet ———
  ...cabinetSeeds,
];

export function exportText(name, contents) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/plain;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name.replace(/[<>:"/\\|?*]/g, '-') + '.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
