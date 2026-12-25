import { SimulateurMahakim } from './source';

/** Simulateur Mahakim : déroulé d'affaire FICTIF, réaliste et qui avance avec le temps (JUD-03, développement). */
describe('simulateur Mahakim (données fictives)', () => {
  const simulateur = new SimulateurMahakim();
  const requete = { reference: '1542/8201/2026', tribunal: 'المحكمة التجارية بالدار البيضاء' };

  it('reste stable pour une même date et marque chaque élément comme simulé', () => {
    const a = simulateur.deroule(requete, '2026-12-23');
    expect(simulateur.deroule(requete, '2026-12-23')).toEqual(a);
    expect(a.every(element => element.details?.simulation === true)).toBe(true);
    expect(a[0]).toMatchObject({ type: 'AUTRE', libelle: 'إيداع المقال الافتتاحي وأداء الرسوم القضائية' });
  });

  it('ne montre que le passé et la prochaine audience, sans résultat pour celle-ci', () => {
    const elements = simulateur.deroule(requete, '2026-12-23');
    const futures = elements.filter(element => element.date! >= '2026-12-23');
    expect(futures.length).toBeLessThanOrEqual(1);
    if (futures.length) expect(futures[0]).toMatchObject({ type: 'AUDIENCE' }), expect(futures[0].details?.resultat).toBeUndefined();
    for (const audience of elements.filter(element => element.type === 'AUDIENCE' && element.date! < '2026-12-23')) expect(audience.details?.resultat).toEqual(expect.any(String));
  });

  it('avance avec le temps : l’audience passée reçoit son résultat, la suivante apparaît, puis jugement et notification', () => {
    const avant = simulateur.deroule(requete, '2026-09-01');
    expect(avant).toHaveLength(0);
    const debut = simulateur.deroule(requete, '2026-10-20');
    const fin = simulateur.deroule(requete, '2027-12-31');
    // Les clés sont stables : un même élément garde sa clé quand son contenu change.
    const commune = debut.find(element => element.type === 'AUDIENCE')!;
    const plusTard = fin.find(element => element.cle === commune.cle)!;
    expect(plusTard.date).toBe(commune.date);
    expect(plusTard.details?.resultat).toEqual(expect.any(String));
    expect(fin.map(element => element.type)).toEqual(expect.arrayContaining(['DECISION', 'NOTIFICATION']));
    expect(fin.filter(element => element.date! >= '2027-12-31')).toHaveLength(0);
  });

  it('produit des déroulés différents selon la référence (expertise, convocation)', () => {
    const libelles = ['1/8201/2026', '2/8201/2026', '3/8201/2026', '4/8201/2026', '5/8201/2026', '6/8201/2026']
      .flatMap(reference => simulateur.deroule({ ...requete, reference }, '2027-12-31'))
      .map(element => String(element.details?.resultat ?? element.libelle));
    expect(libelles).toEqual(expect.arrayContaining(['الأمر بإجراء خبرة حسابية', 'تأخير لاستدعاء المدعى عليه', 'إيداع تقرير الخبرة']));
  });
});
