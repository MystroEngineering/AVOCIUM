import test from "node:test";
import assert from "node:assert/strict";
import { analyserTexteMahakim, normaliserReference, typeEtape } from "../src/mahakim.js";
/*
 * Textes FICTIFS, construits pour ressembler à un résultat de suivi copié depuis le portail (noms, numéros et dates
 * inventés). Ils couvrent les deux formes de copie : une rangée de tableau par ligne (cellules séparées par des
 * tabulations) et une cellule par ligne.
 */
const TABULE = [
    'بطاقة الملف',
    'المحكمة\tالمحكمة التجارية بالدار البيضاء',
    'رقم الملف\t1234/8201/2026',
    'تاريخ التسجيل\t05/01/2026',
    'القاضي المقرر\tذ. اسم وهمي',
    'لائحة الإجراءات',
    'تاريخ الإجراء\tنوع الإجراء\tالقرار\tتاريخ الجلسة المقبلة',
    '12/02/2026\tجلسة\tتأخير لجلسة\t12/03/2026',
    '12/03/2026\tجلسة\tحجز الملف للمداولة\t26/03/2026',
    '26/03/2026\tجلسة\tحكم بأداء المبلغ مع الصائر\t',
    '15/04/2026\tتبليغ الحكم',
    'تاريخ الطباعة : 20/04/2026',
].join('\n');
const CELLULES = [
    'رقم الملف',
    '١٢٣٤/٨٢٠١/٢٠٢٦',
    'تاريخ التسجيل',
    '05/01/2026',
    'القاضي المقرر',
    'ذ. اسم وهمي',
    'تاريخ الإجراء',
    'نوع الإجراء',
    'القرار',
    'تاريخ الجلسة المقبلة',
    '12/02/2026',
    'جلسة',
    'تأخير لجلسة',
    '12/03/2026',
    '12/03/2026',
    'جلسة',
    'إجراء خبرة حسابية',
    '30/04/2026 على الساعة 09:30',
].join('\n');
const resume = (texte) => analyserTexteMahakim(texte).elements.map(element => [element.cle, element.libelle, element.heure ?? null]);
test.describe('import du texte copié depuis le portail (analyse locale)', () => {
    test('lit la fiche, les audiences, ce qui s’y est passé et la prochaine audience (rangées tabulées)', () => {
        const analyse = analyserTexteMahakim(TABULE);
        assert.equal(analyse.reference, '1234/8201/2026');
        assert.equal(analyse.tribunal, 'المحكمة التجارية بالدار البيضاء');
        assert.deepEqual(resume(TABULE), [
            ['AUTRE:2026-01-05:1', 'تسجيل الملف', null],
            ['AUDIENCE:2026-02-12:1', 'جلسة', null],
            ['AUTRE:2026-02-12:1', 'تأخير لجلسة', null],
            ['AUDIENCE:2026-03-12:1', 'جلسة', null],
            ['AUTRE:2026-03-12:1', 'حجز الملف للمداولة', null],
            ['AUDIENCE:2026-03-26:1', 'جلسة', null],
            ['DECISION:2026-03-26:1', 'حكم بأداء المبلغ مع الصائر', null],
            ['NOTIFICATION:2026-04-15:1', 'تبليغ الحكم', null],
        ]);
        assert.deepEqual(analyse.avertissements, []);
    });
    test('lit la même information copiée une cellule par ligne, chiffres arabes orientaux compris', () => {
        const analyse = analyserTexteMahakim(CELLULES);
        assert.equal(analyse.reference, '1234/8201/2026');
        assert.deepEqual(resume(CELLULES), [
            ['AUTRE:2026-01-05:1', 'تسجيل الملف', null],
            ['AUDIENCE:2026-02-12:1', 'جلسة', null],
            ['AUTRE:2026-02-12:1', 'تأخير لجلسة', null],
            ['AUDIENCE:2026-03-12:1', 'جلسة', null],
            ['EXPERTISE:2026-03-12:1', 'إجراء خبرة حسابية', null],
            ['AUDIENCE:2026-04-30:1', 'جلسة', '09:30'],
        ]);
    });
    test('le même texte collé deux fois donne les mêmes clés ; le numéro du dossier n’est jamais lu comme une date', () => {
        assert.deepEqual(resume(TABULE), resume(TABULE));
        const analyse = analyserTexteMahakim('رقم الملف : 12/1201/2026\nالجلسة المقبلة : 2026-05-07 10h00');
        assert.equal(analyse.reference, '12/1201/2026');
        assert.deepEqual(analyse.elements, [{ cle: 'AUDIENCE:2026-05-07:1', type: 'AUDIENCE', date: '2026-05-07', heure: '10:00', libelle: 'جلسة' }]);
    });
    test('écarte les dates impossibles avec un avertissement et ne retient rien d’un texte sans date', () => {
        const analyse = analyserTexteMahakim('31/02/2026\tجلسة\tتأخير');
        assert.deepEqual(analyse.elements, []);
        assert.ok(analyse.avertissements[0].includes('31/02/2026'));
        assert.deepEqual(analyserTexteMahakim('لا توجد نتائج').elements, []);
    });
    test('classe les étapes sans confondre une mise en délibéré avec un jugement', () => {
        assert.equal(typeEtape('حكم بأداء المبلغ'), 'DECISION');
        assert.equal(typeEtape('حجز الملف للمداولة قصد النطق بالحكم'), 'AUTRE');
        assert.equal(typeEtape('تبليغ الحكم'), 'NOTIFICATION');
        assert.equal(typeEtape('إيداع تقرير الخبرة'), 'EXPERTISE');
        assert.equal(normaliserReference(' 01234 / 8201 / 2026 '), '1234/8201/2026');
        // Même dossier écrit dans l'ordre « année/code/numéro » : même forme normalisée, et il n'est pas lu comme une date.
        assert.equal(normaliserReference('2026/8221/69902'), '69902/8221/2026');
        const inverse = analyserTexteMahakim('رقم الملف : 2026/8221/69902\n12/10/2026\tجلسة\tتأخير');
        assert.equal(inverse.reference, '69902/8221/2026');
        assert.deepEqual(inverse.elements.map(element => element.cle), ['AUDIENCE:2026-10-12:1', 'AUTRE:2026-10-12:1']);
    });
});
