import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { computeDeadline } from '../src/deadlines.js';
import { amountInWords } from '../src/words.js';
import { allCourts, courtGroups } from '../src/courts.js';
import { findConflicts, sameParty } from '../src/conflicts.js';
import { fr } from '../src/fr.js';
import { needsWriting, writingGroups, writingItems } from '../src/writing.js';

test('délais : réforme, matière, étranger, date prudente', () => {
  const appel = (jugement, notification, type, extra) => computeDeadline({ voie: 'appel', jugement, notification, ...extra }, type);
  assert.deepEqual(appel('2026-09-10', '2026-11-12', 'Commercial'), { days: 30, article: 'art. 204, loi 58-25', prudent: '2026-12-12', limit: '2026-12-13' });
  // C'est la date du jugement, et non celle de la notification, qui fixe le régime.
  assert.equal(appel('2026-08-23', '2026-09-20', 'Commercial').days, 15);
  assert.equal(appel('2026-08-23', '2026-09-20', 'Famille').days, 15);
  assert.equal(appel('2026-08-23', '2026-09-20', 'Civil').days, 30);
  assert.equal(appel('2026-08-24', '2026-09-20', 'Civil', { etranger: true }).days, 60);
  assert.equal(appel('2026-09-10', '2026-09-20', 'Pénal').problem, 'manual');
  assert.equal(appel('2026-09-10', '2026-09-20', 'Pénal', { jours: '10' }).prudent, '2026-09-30');
  assert.equal(appel('2026-09-30', '2026-09-20', 'Civil').problem, 'order');
  assert.equal(computeDeadline({ voie: 'injonction', jugement: '2026-01-01', notification: '2026-01-02' }, 'Civil').problem, 'manual');
});
test('montants en lettres', () => {
  for (const [value, words] of [[1, 'un dirham'], [80, 'quatre-vingts dirhams'], [81, 'quatre-vingt-un dirhams'], [71, 'soixante et onze dirhams'], [91, 'quatre-vingt-onze dirhams'], [200, 'deux cents dirhams'], [21000, 'vingt et un mille dirhams'],
    [200000, 'deux cent mille dirhams'], [80000, 'quatre-vingt mille dirhams'], [1000000, 'un million de dirhams'], [2300000, 'deux millions trois cent mille dirhams'], [1250.5, 'mille deux cent cinquante dirhams et cinquante centimes'], [0, 'zéro dirham']]) assert.equal(amountInWords(value, 'fr'), words);
  for (const [value, words] of [[1, 'درهم واحد'], [2, 'درهمان'], [5, 'خمسة دراهم'], [25, 'خمسة وعشرون درهماً'], [100, 'مائة درهم'], [200, 'مائتا درهم'], [1000, 'ألف درهم'], [2000, 'ألفا درهم'], [5000, 'خمسة آلاف درهم'], [15000, 'خمسة عشر ألف درهم'],
    [8500, 'ثمانية آلاف وخمسمائة درهم'], [102, 'مائة درهم ودرهمان'], [3.5, 'ثلاثة دراهم وخمسون سنتيماً']]) assert.equal(amountInWords(value, 'ar'), words);
});
test('carte judiciaire : décret 2.23.665', () => {
  const count = type => allCourts.filter(row => row.type === type).length;
  assert.equal(count('المحكمة الابتدائية'), 88);
  assert.equal(count('محكمة الاستئناف'), 33);
  assert.equal(count('المحكمة التجارية'), 10);
  assert.equal(count('المحكمة الإدارية'), 10);
  assert.equal(courtGroups.filter(group => group.ar.startsWith('دائرة')).length, 23);
  assert.equal(new Set(allCourts.map(row => row.id)).size, allCourts.length);
  assert.equal(new Set(allCourts.map(row => row.nom)).size, allCourts.length);
});
test("conflits d'intérêts", () => {
  assert.ok(sameParty('شركة الأطلس', 'الاطلس')); assert.ok(sameParty('Société Atlas SARL', 'ATLAS')); assert.ok(!sameParty('أحمد المنصوري', 'أحمد العلوي')); assert.ok(!sameParty('SARL', 'SA'));
  const data = { clients: [{ nom: 'أحمد المنصوري' }], dossiers: [{ id: 'A', objet: 'x', adverse: 'شركة الأمل، فاطمة بنعلي' }] };
  assert.equal(findConflicts(data, { client: 'فاطمة بنعلي' }).length, 1);
  assert.equal(findConflicts(data, { client: 'فاطمة بنعلي', dossierId: 'A' }).length, 0);
  assert.equal(findConflicts(data, { adverse: 'المنصوري أحمد' })[0].kind, 'client');
  // Modèle de cette application : les adversaires sont dans « adversaire ».
  assert.equal(findConflicts({ clients: [], dossiers: [{ id: 'B', objet: 'y', adversaire: 'شركة النور للتوزيع' }] }, { client: 'النور للتوزيع' }).length, 1);
});
test('chaque texte arabe sans traduction sur place existe dans fr.js', () => {
  const missing = [];
  for (const name of readdirSync('src').filter(file => /\.jsx?$/.test(file))) for (const [, text] of readFileSync('src/' + name, 'utf8').matchAll(/\bt\('((?:[^'\\]|\\.)*[\u0600-\u06ff](?:[^'\\]|\\.)*)'\)/g)) if (!(text in fr) && text !== 'نص') missing.push(name + ': ' + text);
  assert.deepEqual(missing, []);
});


test('أجندة الكتابة : dernière décision du dossier, échéance à la prochaine audience', () => {
  const data = {
    dossiers: [{ id: 'D1', statut: 'En cours' }, { id: 'D2', statut: 'Clôturé' }],
    audiences: [
      { id: 'A1', dossier: 'D1', date: '2026-11-01', statut: 'Tenue', resultat: 'مهلة للجواب' },
      { id: 'A2', dossier: 'D1', date: '2026-12-01', heure: '09:00', statut: 'Programmée' },
      { id: 'A3', dossier: 'D2', date: '2026-11-02', statut: 'Tenue', resultat: 'مهلة للجواب' },
    ],
    memos: [{ id: 'M1', dossier: 'D1', nom: 'مذكرة', echeance: '2026-11-20', statut: 'مكتملة' }],
    writing: [],
  };
  assert.equal(needsWriting('Délai pour conclusions'), true);
  assert.equal(needsWriting('حجز الملف للمداولة'), false);
  const items = writingItems(data, '2026-11-10');
  assert.deepEqual(items.map(row => row.key), ['mem:M1', 'aud:A1']);
  assert.equal(items[1].deadline, '2026-12-01');
  assert.equal(items[1].time, '09:00');
  const late = writingGroups(writingItems(data, '2026-12-05'), '2026-12-05');
  assert.deepEqual([late.todo.length, late.late.length, late.done.length], [0, 1, 1]);
  // Repris en mémoire, le résultat d'audience n'apparaît plus qu'une fois.
  const drafted = writingItems({ ...data, memos: [{ id: 'M2', dossier: 'D1', nom: 'مذكرة جوابية', fromHearing: 'A1', echeance: '2026-12-01', statut: 'نشطة' }] }, '2026-11-10');
  assert.deepEqual(drafted.map(row => row.key), ['mem:M2']);
  const marked = writingItems({ ...data, writing: [{ id: 'aud:A1', at: '2026-11-15' }] }, '2026-11-20');
  assert.equal(marked.find(row => row.key === 'aud:A1').writtenAt, '2026-11-15');
});

test('mahakim.ma : parties du numéro et numéro complet (année + code + numéro)', async () => {
  const { partiesDossier, MAHAKIM_SUIVI_URL } = await import('../src/mahakim.js');
  assert.equal(MAHAKIM_SUIVI_URL, 'https://www.mahakim.ma/suivi/dossier-suivi');
  assert.deepEqual(partiesDossier('123/1201/2025'), { annee: '2025', code: '1201', numero: '123', complet: '20251201123' });
  // Ordre inverse « année/code/numéro », tel qu'enregistré dans les fiches de démonstration.
  assert.deepEqual(partiesDossier('2026/8201/1542'), { annee: '2026', code: '8201', numero: '1542', complet: '202682011542' });
  // Chiffres arabes, espaces et zéros de tête.
  assert.equal(partiesDossier(' ٠١٢٣ / ١٢٠١ / ٢٠٢٥ ').complet, '20251201123');
  // Forme complète déjà saisie.
  assert.deepEqual(partiesDossier('20251201123'), { annee: '2025', code: '1201', numero: '123', complet: '20251201123' });
  // Numéros incomplets ou ambigus : rien n'est deviné.
  for (const ref of ['', null, '1542/2026', '1542/82/2026', '12/34/56', '12345678901', '0/1201/2025']) assert.equal(partiesDossier(ref), null, String(ref));
});
