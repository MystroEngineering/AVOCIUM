/**
 * Modèles de messages (COM-01) : texte brut avec variables {{…}} d'une liste blanche.
 * Un modèle qui cite une variable inconnue est refusé à l'enregistrement : rien d'imprévu ne part chez un client.
 */
export const VARIABLES = [
  'cabinet.nom',
  'destinataire.nom',
  'dossier.reference',
  'dossier.objet',
  'audience.date',
  'audience.heure',
  'audience.tribunal',
  'audience.salle',
  'echeance.type',
  'echeance.date',
  'suivi.nouveautes',
  'suivi.ecarts',
] as const;
export type Variable = (typeof VARIABLES)[number];

const MOTIF = /\{\{\s*([a-zA-Z.]+)\s*\}\}/g;
const CONTROLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export function variablesInconnues(texte: string) {
  return [...texte.matchAll(MOTIF)].map(match => match[1]).filter(nom => !(VARIABLES as readonly string[]).includes(nom));
}

/** Remplace les variables ; une valeur absente donne une chaîne vide. Les caractères de contrôle sont retirés. */
export function rendre(texte: string, valeurs: Partial<Record<Variable, string | null | undefined>>) {
  return texte.replace(MOTIF, (_tout, nom: string) => String(valeurs[nom as Variable] ?? '').replace(CONTROLE, '')).replace(CONTROLE, '');
}
