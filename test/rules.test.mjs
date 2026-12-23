import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { computeDeadline } from '../src/deadlines.js';
import { amountInWords } from '../src/words.js';
import { allCourts, courtGroups } from '../src/courts.js';
import { findConflicts, sameParty } from '../src/conflicts.js';
import { fr } from '../src/fr.js';
import { difference } from '../src/sync.js';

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
});
test('chaque texte arabe sans traduction sur place existe dans fr.js', () => {
  const missing = [];
  for (const name of readdirSync('src').filter(file => /\.jsx?$/.test(file))) for (const [, text] of readFileSync('src/' + name, 'utf8').matchAll(/\bt\('((?:[^'\\]|\\.)*[\u0600-\u06ff](?:[^'\\]|\\.)*)'\)/g)) if (!(text in fr) && text !== 'نص') missing.push(name + ': ' + text);
  assert.deepEqual(missing, []);
});
test('synchronisation : seules les différences partent', () => {
  const a = { id: 'a', _v: 2 }, b = { id: 'b' };
  assert.deepEqual(difference({ clients: [a, b] }, { clients: [{ ...a, nom: 'x' }] }).map(({ op, id, version }) => [op, id, version]), [['put', 'a', 2], ['delete', 'b', 0]]);
});
test('mode sombre : clair et foncé s’échangent', async () => {
  const { invert } = await import('../vite.dark.js');
  assert.match(invert('#fff'), /13%\)$/); assert.match(invert('#000000'), /96%\)$/);
});
