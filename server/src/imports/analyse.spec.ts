import { analyser, exportSchema, normaliser } from './analyse';

const base = (donnees: Record<string, unknown>) => exportSchema.parse({ format: 'avocium-export-local', version: 1, sourceId: 'source-test', exporteLe: '2026-12-09', donnees });

describe('analyse de reprise (SOC-04)', () => {
  it('normalise les noms arabes et français', () => {
    expect(normaliser('  Société   ATLAS ')).toBe(normaliser('société atlas'));
    expect(normaliser('شَرِكَة الأطلس')).toBe(normaliser('شركة الأطلس'));
  });

  it('doublons d’identifiants et homonymes dans la source sont bloquants', () => {
    const rapport = analyser(base({
      clients: [{ id: 'C1', nom: 'Ahmed' }, { id: 'C1', nom: 'Ahmed bis' }, { id: 'C2', nom: 'ahmed' }],
      dossiers: [{ id: 'D1', client: 'Ahmed' }],
    }), []);
    const types = rapport.anomalies.map(a => a.type);
    expect(types).toEqual(expect.arrayContaining(['doublon_identifiant', 'clients_homonymes_source', 'client_introuvable']));
    expect(rapport.bloquant).toBe(true);
  });

  it('identifiant fiable prioritaire, similitude de nom à revoir', () => {
    const existantes = [{ id: 'p-1', nom: 'Autre nom', identifiant: 'AB123', sourceKey: null }, { id: 'p-2', nom: 'Fatima Benali', identifiant: null, sourceKey: null }];
    const rapport = analyser(base({ clients: [{ id: 'C1', nom: 'Ahmed', cin: 'ab123' }, { id: 'C2', nom: 'fatima  benali' }] }), existantes);
    expect(rapport.clients.find(c => c.id === 'C1')).toMatchObject({ statut: 'identifiant', partieId: 'p-1' });
    expect(rapport.clients.find(c => c.id === 'C2')).toMatchObject({ statut: 'a_revoir', candidats: [{ id: 'p-2', nom: 'Fatima Benali' }] });
    const decide = analyser(base({ clients: [{ id: 'C2', nom: 'fatima benali' }] }), existantes, { C2: 'nouveau' });
    expect(decide.clients[0]).toMatchObject({ statut: 'decide', partieId: null });
    expect(decide.bloquant).toBe(false);
  });

  it('règlement supérieur au facturé bloquant ; règlements sans date signalés', () => {
    const rapport = analyser(base({
      clients: [{ id: 'C1', nom: 'Client' }], dossiers: [{ id: 'D1', client: 'Client' }],
      factures: [{ id: 'F1', client: 'Client', dossier: 'D1', montant: 100, paye: 150 }, { id: 'F2', client: 'Client', dossier: 'D1', montant: 100, paye: 40 }],
    }), []);
    expect(rapport.anomalies.map(a => a.type)).toEqual(expect.arrayContaining(['regle_superieur', 'historique_a_rapprocher']));
    expect(rapport.totaux).toEqual({ facturesCentimes: 20000n, regleCentimes: 19000n, fraisCentimes: 0n });
  });

  it('empreinte stable pour un même contenu', () => {
    const data = base({ clients: [{ id: 'C1', nom: 'X' }] });
    expect(analyser(data, []).empreinte).toBe(analyser(base({ clients: [{ id: 'C1', nom: 'X' }] }), []).empreinte);
  });
});
