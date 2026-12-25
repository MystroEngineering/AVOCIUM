// Carte judiciaire : décret n° 2.23.665 (10 novembre 2023), tableaux 1 à 3.
// Certaines juridictions créées par ce décret n'ouvrent qu'à la nomination de leurs responsables.
const ordinary = `الرباط|Rabat: تمارة|Témara, سلا|Salé, الخميسات|Khémisset, تيفلت|Tiflet, الرماني|Rommani
القنيطرة|Kénitra: سيدي قاسم|Sidi Kacem, مشرع بلقصيري|Mechra Bel Ksiri, سيدي سليمان|Sidi Slimane, سوق الأربعاء الغرب|Souk El Arbaa du Gharb
الدار البيضاء|Casablanca: المحمدية|Mohammédia, بنسليمان|Benslimane, بوزنيقة|Bouznika
الجديدة|El Jadida: سيدي بنور|Sidi Bennour
فاس|Fès: تاونات|Taounate, صفرو|Sefrou, بولمان|Boulemane
تازة|Taza: جرسيف|Guercif
مراكش|Marrakech: تحناوت|Tahannaout, شيشاوة|Chichaoua, امنتانوت|Imintanoute, قلعة السراغنة|El Kelâa des Sraghna, ابن جرير|Ben Guerir
ورزازات|Ouarzazate: زاكورة|Zagora, تنغير|Tinghir
آسفي|Safi: اليوسفية|Youssoufia, الصويرة|Essaouira
مكناس|Meknès: أزرو|Azrou, الحاجب|El Hajeb
الرشيدية|Errachidia: أرفود|Erfoud, ميدلت|Midelt, الريش|Er-Rich
أكادير|Agadir: إنزكان|Inezgane, بيوكرى|Biougra, تارودانت|Taroudant, تيزنيت|Tiznit, طاطا|Tata
كلميم|Guelmim: طانطان|Tan-Tan, أسا|Assa, سيدي إفني|Sidi Ifni
العيون|Laâyoune: بوجدور|Boujdour, السمارة|Es-Semara
الداخلة|Dakhla
طنجة|Tanger: أصيلة|Asilah, العرائش|Larache, القصر الكبير|Ksar El Kébir
تطوان|Tétouan: المضيق|M’diq, شفشاون|Chefchaouen, وزان|Ouezzane
سطات|Settat: بن أحمد|Ben Ahmed, برشيد|Berrechid
بني ملال|Béni Mellal: قصبة تادلة|Kasba Tadla, الفقيه بن صالح|Fquih Ben Salah, سوق السبت أولاد النمة|Souk Sebt Oulad Nemma, أزيلال|Azilal, دمنات|Demnate, خنيفرة|Khénifra
خريبكة|Khouribga: وادي زم|Oued Zem, أبي الجعد|Boujad
وجدة|Oujda: جرادة|Jerada, تاوريرت|Taourirt, بركان|Berkane, فجيج|Figuig
الناضور|Nador: الدريوش|Driouch
الحسيمة|Al Hoceima: تارجيست|Targuist`;
const special = `الرباط|Rabat: الدار البيضاء|Casablanca
فاس|Fès: وجدة|Oujda
طنجة|Tanger
مراكش|Marrakech: بني ملال|Béni Mellal
أكادير|Agadir: العيون|Laâyoune, الداخلة|Dakhla`;
const pair = text => text.trim().split('|');
const at = name => 'ب' + name; // بالرباط، بفاس
const parse = text => text.split('\n').map(line => {
  const [head, rest] = line.split(': ');
  return [pair(head), rest ? rest.split(', ').map(pair) : []];
});
const DE = /^[AEÉIOU]/;
const de = city => (DE.test(city) ? 'd’' : 'de ') + city;
const court = (type, ar, fr, city) => ({ id: 'MAP-' + type + '-' + city[1], type, nom: ar + ' ' + at(city[0]), fr: fr + ' ' + de(city[1]), ville: city[0] });

const T = ['المحكمة الابتدائية', 'محكمة الاستئناف', 'المحكمة التجارية', 'المحكمة الإدارية', 'محكمة النقض'];
export const courtGroups = [
  ...parse(ordinary).map(([seat, others]) => ({
    ar: 'دائرة استئناف ' + seat[0], fr: 'Ressort ' + de(seat[1]),
    courts: [court(T[1], T[1], 'Cour d’appel', seat),
      ...(seat[1] === 'Casablanca'
        ? [['المحكمة الابتدائية المدنية', 'Tribunal de première instance civil'], ['المحكمة الابتدائية الاجتماعية', 'Tribunal de première instance social'], ['المحكمة الابتدائية الزجرية', 'Tribunal de première instance pénal']]
          .map(([ar, fr], index) => ({ ...court(T[0], ar, fr, seat), id: 'MAP-CASA-' + index }))
        : [court(T[0], T[0], 'Tribunal de première instance', seat)]),
      ...others.map(city => court(T[0], T[0], 'Tribunal de première instance', city))],
  })),
  ...[['التجارية', 'commerciale', 'de commerce', T[2], special.replace('الرباط|Rabat: الدار البيضاء|Casablanca', 'الدار البيضاء|Casablanca: الرباط|Rabat')], ['الإدارية', 'administrative', 'administratif', T[3], special]]
    .map(([ar, feminine, masculine, type, map]) => ({
      ar: 'المحاكم ' + ar, fr: feminine === 'commerciale' ? 'Juridictions commerciales' : 'Juridictions administratives',
      courts: parse(map).flatMap(([seat, others]) => [
        { ...court(T[1], `محكمة الاستئناف ${ar}`, `Cour d’appel ${feminine}`, seat), id: `MAP-CA-${feminine}-${seat[1]}` },
        ...[seat, ...others].map(city => court(type, 'المحكمة ' + ar, 'Tribunal ' + masculine, city))]),
    })),
  { ar: 'محكمة النقض', fr: 'Cour de cassation', courts: [{ id: 'MAP-CASSATION', type: T[4], nom: 'محكمة النقض', fr: 'Cour de cassation', ville: 'الرباط' }] },
];
export const allCourts = courtGroups.flatMap(group => group.courts);
export const courtFrench = new Map(allCourts.map(row => [row.nom, row.fr]));
