import { Injectable } from '@nestjs/common';
import { AudienceStatut, DossierStatut, FactureStatut, Niveau, PartieType, Qualite, TacheStatut } from '@prisma/client';
import type { Actor } from '../access/actor';
import { AuditService } from '../audit/audit.service';
import { conflict, notFound } from '../common/errors';
import { Faults } from '../common/faults';
import { ligneMontants, sum, toCentimes } from '../common/money';
import { PrismaService, Tx } from '../common/prisma.service';
import { DocumentsService } from '../documents/documents.service';
import { StorageService } from '../documents/storage.service';
import { statutFacture } from '../finance/synthese';
import { analyser, cle, DecisionClient, ExportLocal, normaliser, Rapport } from './analyse';

const s = (value: unknown) => (typeof value === 'string' ? value.trim() : value === null || value === undefined ? '' : String(value).trim());
const date = (value: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(s(value)) ? new Date(s(value) + 'T00:00:00Z') : null);
const STATUT_DOSSIER: Record<string, DossierStatut> = { 'En cours': 'EN_COURS', 'Audience prévue': 'EN_COURS', 'En attente': 'SUSPENDU', 'Clôturé': 'CLOS', 'Archivé': 'ARCHIVE' };
const NIVEAU: Record<string, Niveau> = { premiere_instance: 'PREMIERE_INSTANCE', appel: 'APPEL', cassation: 'CASSATION' };
const QUALITE: Record<string, Qualite> = { demandeur: 'DEMANDEUR', defendeur: 'DEFENDEUR', autre: 'AUTRE' };
const STATUT_AUDIENCE: Record<string, AudienceStatut> = { 'Programmée': 'PROGRAMMEE', 'Reportée': 'RENVOYEE', Tenue: 'TENUE', 'Annulée': 'ANNULEE' };
const STATUT_TACHE: Record<string, TacheStatut> = { 'نشطة': 'A_FAIRE', 'قيد الإنجاز': 'EN_COURS', 'مكتملة': 'FAITE' };

@Injectable()
export class ImportsService {
  constructor(private readonly prisma: PrismaService, private readonly documents: DocumentsService, private readonly storage: StorageService, private readonly audit: AuditService, private readonly faults: Faults) {}

  async analyser(actor: Actor, data: ExportLocal, decisions: Record<string, DecisionClient> = {}) {
    const existantes = await this.prisma.partie.findMany({ where: { cabinetId: actor.cabinetId }, select: { id: true, nom: true, identifiant: true, sourceKey: true } });
    return analyser(data, existantes, decisions);
  }

  /**
   * Import réel, reprenable : chaque ligne est écrite dans sa propre transaction et identifiée par sourceKey,
   * donc une reprise après interruption saute ce qui existe déjà ; un import répété ne duplique rien.
   */
  async importer(actor: Actor, data: ExportLocal, decisions: Record<string, DecisionClient>) {
    const rapport = await this.analyser(actor, data, decisions);
    const existing = await this.prisma.importLot.findUnique({ where: { cabinetId_empreinte: { cabinetId: actor.cabinetId, empreinte: rapport.empreinte } } });
    if (existing?.statut === 'IMPORTE') return { lot: existing, rejoue: true };
    if (rapport.bloquant) throw conflict('IMPORT_BLOQUE', 'L’analyse comporte des lignes à décider ou à corriger.', { anomalies: rapport.anomalies.filter(item => item.bloquante) });

    const rapportJson = JSON.parse(JSON.stringify(rapport, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
    const lot = existing && existing.statut === 'EN_COURS'
      ? existing
      : existing
        ? await this.prisma.importLot.update({ where: { id: existing.id }, data: { statut: 'EN_COURS', annuleLe: null, rapport: rapportJson } })
        : await this.prisma.importLot.create({ data: { cabinetId: actor.cabinetId, sourceId: data.sourceId, empreinte: rapport.empreinte, nomSource: data.poste, rapport: rapportJson, creeParId: actor.utilisateurId } });
    await this.audit.log(actor, { action: existing ? 'import.reprise' : 'import.debut', objetType: 'ImportLot', objetId: lot.id, details: { compteurs: rapport.compteurs } });

    try {
      const ecrits = await this.ecrire(actor, lot.id, data, rapport);
      const verification = await this.verifier(actor.cabinetId, data, rapport);
      const final = { ...rapportJson, ecrits, verification };
      const done = await this.prisma.importLot.update({ where: { id: lot.id }, data: { statut: 'IMPORTE', termineLe: new Date(), rapport: final } });
      await this.audit.log(actor, { action: 'import.termine', objetType: 'ImportLot', objetId: lot.id, details: { ecrits, conforme: verification.conforme } });
      return { lot: done, rejoue: false };
    } catch (error) {
      await this.audit.log(actor, { action: 'import.interrompu', objetType: 'ImportLot', objetId: lot.id, resultat: 'ECHEC' });
      throw error; // le lot reste EN_COURS : un nouvel appel reprend là où il s'est arrêté
    }
  }

  private async ecrire(actor: Actor, lotId: string, data: ExportLocal, rapport: Rapport) {
    const { cabinetId } = actor;
    const src = data.sourceId;
    const ecrits = { parties: 0, dossiers: 0, audiences: 0, taches: 0, documents: 0, pieces: 0, factures: 0, paiementsHistoriques: 0, frais: 0, dejaPresents: 0 };
    const once = async (model: 'partie' | 'dossier' | 'audience' | 'tache' | 'document' | 'facture' | 'frais', sourceKey: string, create: (tx: Tx) => Promise<unknown>, counter: keyof typeof ecrits) => {
      const found = await (this.prisma[model] as any).findUnique({ where: { cabinetId_sourceKey: { cabinetId, sourceKey } }, select: { id: true } });
      if (found) { ecrits.dejaPresents++; return found.id as string; }
      const created = (await this.prisma.$transaction(tx => create(tx))) as { id: string };
      ecrits[counter]++;
      return created.id;
    };

    // 1. Parties clientes (décisions de rapprochement appliquées).
    const partieParClient = new Map<string, string>();
    for (const client of rapport.clients) {
      const row = data.donnees.clients.find(item => s(item.id) === client.id)!;
      if (client.partieId) { partieParClient.set(normaliser(client.nom), client.partieId); continue; }
      const id = await once('partie', cle(src, 'client', client.id), tx => tx.partie.create({
        data: { cabinetId, importLotId: lotId, sourceKey: cle(src, 'client', client.id), type: s(row.type) === 'Personne morale' ? PartieType.MORALE : PartieType.PHYSIQUE, nom: client.nom, identifiant: s(row.cin) || null, telephone: s(row.telephone) || null, email: s(row.email) || null, adresse: s(row.ville) || null },
      }), 'parties');
      partieParClient.set(normaliser(client.nom), id);
    }

    // 2. Dossiers + parties du dossier + procédure, ensemble.
    const dossierIds = new Map<string, string>();
    for (const row of data.donnees.dossiers) {
      const sourceId = s(row.id);
      const clientPartie = partieParClient.get(normaliser(s(row.client)))!;
      const id = await once('dossier', cle(src, 'dossier', sourceId), async tx => {
        const taken = await tx.dossier.count({ where: { cabinetId, reference: sourceId } });
        const dossier = await tx.dossier.create({
          data: {
            cabinetId, importLotId: lotId, sourceKey: cle(src, 'dossier', sourceId), reference: taken ? `${sourceId}-IMP` : sourceId, objet: s(row.objet) || '(sans objet)', description: s(row.description) || null,
            type: s(row.type) || null, statut: STATUT_DOSSIER[s(row.statut)] ?? 'EN_COURS', niveau: NIVEAU[s(row.level)] ?? 'PREMIERE_INSTANCE', etape: s(row.stage) || null,
            ouvertLe: date(row.ouverture) ?? new Date(s(data.exporteLe).slice(0, 10) + 'T00:00:00Z'),
          },
        });
        await tx.partieDossier.create({ data: { cabinetId, dossierId: dossier.id, partieId: clientPartie, role: 'CLIENT', qualite: QUALITE[s(row.clientRole)] } });
        const adversaires = s(row.adversaire).split(/[،,]/).map(name => name.trim()).filter(Boolean);
        for (const [index, nom] of adversaires.entries()) {
          const partie = await tx.partie.create({ data: { cabinetId, importLotId: lotId, sourceKey: cle(src, `adversaire:${sourceId}`, String(index)), type: 'PHYSIQUE', nom } });
          await tx.partieDossier.create({ data: { cabinetId, dossierId: dossier.id, partieId: partie.id, role: 'ADVERSAIRE', qualite: QUALITE[s(row.adversaireRole)] } });
        }
        if (s(row.tribunal) || s(row.reference)) {
          await tx.procedure.create({ data: { cabinetId, dossierId: dossier.id, niveau: NIVEAU[s(row.level)] ?? 'PREMIERE_INSTANCE', juridiction: s(row.tribunal) || null, referenceJudiciaire: s(row.reference) || null, chambre: s(row.chamber) || null, juge: s(row.judge) || null } });
        }
        return dossier;
      }, 'dossiers');
      dossierIds.set(sourceId, id);
      this.faults.check('import.apres-dossier');
    }

    // 3. Audiences, tâches, frais.
    for (const row of data.donnees.audiences) {
      const dossierId = dossierIds.get(s(row.dossier));
      if (!dossierId) continue;
      const heure = /^([01]\d|2[0-3]):[0-5]\d$/.test(s(row.heure)) ? s(row.heure) : null;
      await once('audience', cle(src, 'audience', s(row.id)), tx => tx.audience.create({
        data: { cabinetId, dossierId, importLotId: lotId, sourceKey: cle(src, 'audience', s(row.id)), date: date(row.date), heure, tribunal: s(row.tribunal) || null, salle: s(row.salle) || null, objet: s(row.objet) || s(row.hearingType) || null, statut: STATUT_AUDIENCE[s(row.statut)] ?? (date(row.date) ? 'PROGRAMMEE' : 'A_DATER'), resultat: s(row.resultat) || null },
      }), 'audiences');
    }
    for (const row of data.donnees.tasks) {
      const dossierId = dossierIds.get(s(row.dossier));
      if (!dossierId) continue;
      await once('tache', cle(src, 'tache', s(row.id)), tx => tx.tache.create({ data: { cabinetId, dossierId, importLotId: lotId, sourceKey: cle(src, 'tache', s(row.id)), titre: s(row.objet) || '(sans titre)', echeance: date(row.date), statut: STATUT_TACHE[s(row.statut)] ?? 'A_FAIRE' } }), 'taches');
    }
    for (const row of data.donnees.expenses) {
      const dossierId = dossierIds.get(s(row.dossier));
      if (!dossierId) continue;
      await once('frais', cle(src, 'frais', s(row.id)), tx => tx.frais.create({ data: { cabinetId, dossierId, importLotId: lotId, sourceKey: cle(src, 'frais', s(row.id)), categorie: s(row.categorie) || 'Autre', libelle: s(row.description) || s(row.supplier) || null, montantCentimes: toCentimes(row.montant as number), date: date(row.date) ?? new Date() } }), 'frais');
    }

    // 4. Factures, lignes, anciens règlements sans date → « historique à rapprocher ».
    for (const row of data.donnees.factures) {
      const dossierId = dossierIds.get(s(row.dossier));
      const clientId = partieParClient.get(normaliser(s(row.client)));
      if (!dossierId || !clientId) continue;
      const sourceKey = cle(src, 'facture', s(row.id));
      await once('facture', sourceKey, async tx => {
        const total = toCentimes(row.montant as number);
        const paye = toCentimes((row.paye as number) ?? 0);
        const numeroSource = s(row.numero) || s(row.id);
        const taken = await tx.facture.count({ where: { cabinetId, numero: numeroSource } });
        const statutSource: FactureStatut = s(row.invoiceStatus) === 'مسودة' ? 'BROUILLON' : s(row.invoiceStatus) === 'ملغاة' ? 'ANNULEE' : 'EMISE';
        const tauxPb = Math.round(Number(row.tva || 0) * 100);
        const lignes = Array.isArray(row.lines) && row.lines.length
          ? (row.lines as Record<string, unknown>[]).map(line => {
            const quantiteMilli = Math.max(1, Math.round(Number(line.quantity || 1) * 1000));
            const prix = toCentimes((line.price as number) ?? 0);
            const { ht, tva } = ligneMontants(quantiteMilli, prix, tauxPb);
            return { libelle: s(line.objet) || s(line.category) || 'Prestation', quantiteMilli, prixUnitaireCentimes: prix, tauxTvaPb: tauxPb, montantHtCentimes: ht, montantTvaCentimes: tva };
          })
          : [{ libelle: 'Honoraires (reprise)', quantiteMilli: 1000, prixUnitaireCentimes: total, tauxTvaPb: 0, montantHtCentimes: total, montantTvaCentimes: 0n }];
        const facture = await tx.facture.create({
          data: {
            cabinetId, dossierId, clientId, importLotId: lotId, sourceKey, numero: taken ? `${numeroSource}-IMP` : numeroSource, statut: statutSource,
            dateEmission: date(row.date) ?? new Date(), dateEcheance: date(row.echeance), totalCentimes: total, lignes: { create: lignes },
          },
        });
        if (paye > 0n) {
          const paiement = await tx.paiement.create({ data: { cabinetId, clientId, importLotId: lotId, sourceKey: cle(src, 'paiement', s(row.id)), montantCentimes: paye, dateEffective: null, statut: 'HISTORIQUE_A_RAPPROCHER', mode: 'AUTRE', reference: 'Reprise prototype' } });
          await tx.affectationPaiement.create({ data: { cabinetId, paiementId: paiement.id, factureId: facture.id, montantCentimes: paye } });
          ecrits.paiementsHistoriques++;
        }
        const statut = statutFacture(statutSource, total, paye) as FactureStatut;
        if (statut !== statutSource) await tx.facture.update({ where: { id: facture.id }, data: { statut } });
        return facture;
      }, 'factures');
    }

    // 5. Documents et pièces : la pièce repasse par la quarantaine et l'antivirus.
    const pieces = new Map(data.pieces.map(item => [item.id, item]));
    for (const row of data.donnees.documents) {
      const dossierId = dossierIds.get(s(row.dossier));
      if (!dossierId) continue;
      const piece = pieces.get(s(row.id));
      await once('document', cle(src, 'document', s(row.id)), async tx => {
        const document = await tx.document.create({ data: { cabinetId, dossierId, importLotId: lotId, sourceKey: cle(src, 'document', s(row.id)), titre: s(row.nom) || s(row.fileName) || '(sans titre)', categorie: s(row.categorie) || 'PIECE', confidentiel: Boolean(row.prive) } });
        if (piece) {
          await this.documents.deposer(actor, document.id, piece.nom, Buffer.from(piece.contenuBase64, 'base64'), tx, piece.sha256);
          ecrits.pieces++;
        }
        return document;
      }, 'documents');
    }
    return ecrits;
  }

  /** Rapprochement après import : nombres d'enregistrements, totaux et empreintes des pièces. */
  private async verifier(cabinetId: string, data: ExportLocal, rapport: Rapport) {
    const keys = (entite: string, rows: Record<string, unknown>[]) => rows.map(row => cle(data.sourceId, entite, s(row.id)));
    const factureKeys = keys('facture', data.donnees.factures);
    const [dossiers, factures, regle, documentsVersions] = await Promise.all([
      this.prisma.dossier.count({ where: { cabinetId, sourceKey: { in: keys('dossier', data.donnees.dossiers) } } }),
      this.prisma.facture.findMany({ where: { cabinetId, sourceKey: { in: factureKeys } }, select: { totalCentimes: true } }),
      this.prisma.affectationPaiement.findMany({ where: { cabinetId, facture: { sourceKey: { in: factureKeys } }, paiement: { statut: { not: 'ANNULE' } } }, select: { montantCentimes: true } }),
      this.prisma.documentVersion.findMany({ where: { cabinetId, document: { sourceKey: { in: keys('document', data.donnees.documents) } } }, select: { sha256: true, document: { select: { sourceKey: true } } } }),
    ]);
    const attendues = new Map(data.pieces.map(item => [cle(data.sourceId, 'document', item.id), item.sha256]));
    const piecesConformes = documentsVersions.filter(item => attendues.get(item.document.sourceKey!) === item.sha256).length;
    const totalFactures = sum(factures.map(item => item.totalCentimes));
    const totalRegle = sum(regle.map(item => item.montantCentimes));
    // Attendus : lignes importables (dossier présent dans la source) ; les autres figurent dans les anomalies.
    const sourceDossiers = new Set(data.donnees.dossiers.map(row => s(row.id)));
    const importables = data.donnees.factures.filter(row => sourceDossiers.has(s(row.dossier)));
    const attenduFactures = sum(importables.map(row => toCentimes(row.montant as number)));
    const attenduRegle = sum(importables.map(row => toCentimes((row.paye as number) ?? 0)));
    return {
      dossiers: { attendus: data.donnees.dossiers.length, trouves: dossiers },
      factures: { attendues: importables.length, trouvees: factures.length, totalCentimes: totalFactures, totalAttenduCentimes: attenduFactures },
      regle: { totalCentimes: totalRegle, totalAttenduCentimes: attenduRegle },
      pieces: { attendues: data.pieces.length, conformes: piecesConformes },
      conforme: dossiers === data.donnees.dossiers.length && factures.length === importables.length && totalFactures === attenduFactures && totalRegle === attenduRegle && piecesConformes === rapport.compteurs.piecesValides,
    };
  }

  /** Annulation du seul lot concerné, refusée si ses données ont été modifiées ou réutilisées depuis. */
  async annuler(actor: Actor, lotId: string) {
    const lot = await this.prisma.importLot.findFirst({ where: { id: lotId, cabinetId: actor.cabinetId } });
    if (!lot) throw notFound('Lot d’import');
    if (lot.statut === 'ANNULE') throw conflict('DEJA_ANNULE', 'Lot déjà annulé.');
    const owned = { cabinetId: actor.cabinetId, importLotId: lotId };
    const dossiers = (await this.prisma.dossier.findMany({ where: owned, select: { id: true } })).map(row => row.id);
    const factures = (await this.prisma.facture.findMany({ where: owned, select: { id: true } })).map(row => row.id);
    const parties = (await this.prisma.partie.findMany({ where: owned, select: { id: true } })).map(row => row.id);
    const raisons: string[] = [];
    const check = async (label: string, count: Promise<number>) => { if (await count) raisons.push(label); };
    await Promise.all([
      check('dossiers modifiés depuis l’import', this.prisma.dossier.count({ where: { ...owned, version: { gt: 1 } } })),
      check('audiences modifiées ou renvoyées depuis l’import', this.prisma.audience.count({ where: { ...owned, OR: [{ version: { gt: 1 } }, { suivante: { isNot: null } }] } })),
      check('nouvelles audiences dans ces dossiers', this.prisma.audience.count({ where: { dossierId: { in: dossiers }, NOT: { importLotId: lotId } } })),
      check('nouvelles pièces ou versions', this.prisma.documentVersion.count({ where: { document: { dossierId: { in: dossiers } }, OR: [{ document: { NOT: { importLotId: lotId } } }, { numero: { gt: 1 } }] } })),
      check('nouvelles factures dans ces dossiers', this.prisma.facture.count({ where: { dossierId: { in: dossiers }, NOT: { importLotId: lotId } } })),
      check('règlements ajoutés sur ces factures', this.prisma.affectationPaiement.count({ where: { factureId: { in: factures }, paiement: { NOT: { importLotId: lotId } } } })),
      check('parties utilisées par d’autres dossiers ou factures', this.prisma.partieDossier.count({ where: { partieId: { in: parties }, dossierId: { notIn: dossiers } } })),
      check('affectations de membres sur ces dossiers', this.prisma.affectation.count({ where: { dossierId: { in: dossiers } } })),
    ]);
    if (raisons.length) throw conflict('ANNULATION_IMPOSSIBLE', 'Ce lot n’est plus réversible.', { raisons });

    const blobs = await this.prisma.$transaction(async tx => {
      const versions = await tx.documentVersion.findMany({ where: { document: { importLotId: lotId } }, select: { id: true, nomInterne: true } });
      await tx.publication.deleteMany({ where: { versionId: { in: versions.map(item => item.id) } } });
      await tx.documentVersion.deleteMany({ where: { id: { in: versions.map(item => item.id) } } });
      await tx.document.deleteMany({ where: owned });
      await tx.affectationPaiement.deleteMany({ where: { factureId: { in: factures } } });
      await tx.paiement.deleteMany({ where: owned });
      await tx.facture.deleteMany({ where: owned });
      await tx.frais.deleteMany({ where: owned });
      await tx.tache.deleteMany({ where: owned });
      await tx.audience.deleteMany({ where: owned });
      await tx.procedure.deleteMany({ where: { dossierId: { in: dossiers } } });
      await tx.partieDossier.deleteMany({ where: { dossierId: { in: dossiers } } });
      await tx.dossier.deleteMany({ where: owned });
      await tx.partie.deleteMany({ where: owned });
      await tx.importLot.update({ where: { id: lotId }, data: { statut: 'ANNULE', annuleLe: new Date() } });
      await this.audit.log(actor, { action: 'import.annule', objetType: 'ImportLot', objetId: lotId, details: { dossiers: dossiers.length, factures: factures.length } }, tx);
      return versions.map(item => item.nomInterne);
    });
    for (const name of blobs) await this.storage.remove(name);
    return { id: lotId, statut: 'ANNULE' };
  }
}
