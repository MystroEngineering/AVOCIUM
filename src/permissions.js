// Partagé entre le serveur (qui applique les droits) et l'interface (qui les reflète).
export const moduleOf = {
  dossiers: 'dossiers', audiences: 'dossiers', delais: 'dossiers', memos: 'dossiers', tasks: 'dossiers', courts: 'dossiers',
  clients: 'clients', consultations: 'clients', rdv: 'clients', pros: 'clients', documents: 'documents', templates: 'documents',
  factures: 'finance', expenses: 'finance', settings: 'settings',
};
export const kinds = Object.keys(moduleOf);
export const modules = ['dossiers', 'clients', 'documents', 'finance', 'messages', 'portal', 'assistant'];
const preset = (...levels) => Object.fromEntries(modules.map((name, index) => [name, levels[index]]));
export const presets = {
  admin: preset(2, 2, 2, 2, 2, 2, 2),
  avocat: preset(2, 2, 2, 2, 2, 2, 2),
  stagiaire: preset(2, 1, 2, 0, 2, 0, 2),
  secretariat: preset(2, 2, 2, 1, 2, 2, 0),
  comptable: preset(1, 1, 0, 2, 2, 0, 0),
};
export function level(user, module) {
  if (user.role === 'admin') return 2;
  if (module === 'settings') return 1;
  return Number(user.perms?.[module] || 0);
}
