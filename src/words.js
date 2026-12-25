// Montants en toutes lettres, en français et en arabe.
const small = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize', 'dix-sept', 'dix-huit', 'dix-neuf'];
const tens = ['', '', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt'];
function below100(n, final) {
  if (n < 20) return small[n];
  const ten = Math.floor(n / 10), base = [7, 9].includes(ten) ? ten - 1 : ten, rest = n - base * 10;
  if (!rest) return tens[ten] + (n === 80 && final ? 's' : '');
  return tens[ten] + ([1, 11].includes(rest) && ten < 8 ? ' et ' : '-') + small[rest];
}
function below1000(n, final) {
  const hundreds = Math.floor(n / 100), rest = n % 100;
  const head = hundreds ? (hundreds > 1 ? small[hundreds] + ' cent' + (!rest && final ? 's' : '') : 'cent') : '';
  return [head, rest && below100(rest, final)].filter(Boolean).join(' ');
}
function french(n) {
  if (!n) return 'zéro';
  const millions = Math.floor(n / 1e6), thousands = Math.floor(n / 1e3) % 1e3, rest = n % 1e3;
  return [millions && below1000(millions, true) + (millions > 1 ? ' millions' : ' million'),
    thousands && (thousands > 1 ? below1000(thousands, false) + ' ' : '') + 'mille', rest && below1000(rest, true)].filter(Boolean).join(' ');
}

const units = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة', 'عشرة', 'أحد عشر', 'اثنا عشر', 'ثلاثة عشر', 'أربعة عشر', 'خمسة عشر', 'ستة عشر', 'سبعة عشر', 'ثمانية عشر', 'تسعة عشر'];
const decades = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];
const hundreds = ['', 'مائة', 'مائتان', 'ثلاثمائة', 'أربعمائة', 'خمسمائة', 'ستمائة', 'سبعمائة', 'ثمانمائة', 'تسعمائة'];
function arabic1000(n) {
  const rest = n % 100;
  const tail = rest < 20 ? units[rest] : [units[rest % 10], decades[Math.floor(rest / 10)]].filter(Boolean).join(' و');
  return [hundreds[Math.floor(n / 100)], tail].filter(Boolean).join(' و');
}
// Nom compté : [singulier, duel, pluriel (3 à 10), accusatif (11 à 99)]
function counted(n, [one, two, few, many]) {
  if (n === 1) return one;
  if (n === 2) return two;
  const rest = n % 100;
  if (n > 100 && (rest === 1 || rest === 2)) return `${hundreds[Math.floor(n / 100)]} ${one} و${rest === 1 ? one : two}`;
  const head = arabic1000(n);
  return rest === 0 ? `${head.replace(/مائتان$/, 'مائتا')} ${one}` : `${head} ${rest <= 10 ? few : many}`;
}
const dirham = ['درهم', 'درهمان', 'دراهم', 'درهماً'], centime = ['سنتيم', 'سنتيمان', 'سنتيمات', 'سنتيماً'];
function arabic(n, noun) {
  if (!n) return 'صفر ' + noun[0];
  const millions = Math.floor(n / 1e6), thousands = Math.floor(n / 1e3) % 1e3, rest = n % 1e3;
  const parts = [millions && counted(millions, ['مليون', 'مليونان', 'ملايين', 'مليوناً']), thousands && counted(thousands, ['ألف', 'ألفان', 'آلاف', 'ألفاً'])].filter(Boolean);
  if (!parts.length) return rest === 1 ? noun[0] + ' واحد' : counted(rest, noun);
  if (rest) return [...parts, counted(rest, noun)].join(' و');
  return parts.join(' و').replace(/(ألف|مليون)ان$/, '$1ا').replace(/(ألف|مليون)اً$/, '$1') + ' ' + noun[0];
}

export function amountInWords(value, lang) {
  const total = Math.round(Number(value) * 100);
  if (!Number.isFinite(total) || total < 0 || total >= 1e11) return '';
  const whole = Math.floor(total / 100), cents = total % 100;
  if (lang === 'ar') return arabic(whole, dirham) + (cents ? ' و' + arabic(cents, centime) : '');
  const link = whole >= 1e6 && whole % 1e6 === 0 ? ' de ' : ' ';
  return french(whole) + link + (whole > 1 ? 'dirhams' : 'dirham') + (cents ? ` et ${french(cents)} centime${cents > 1 ? 's' : ''}` : '');
}
