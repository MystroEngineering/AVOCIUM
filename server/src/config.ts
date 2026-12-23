import { z } from 'zod';

const key = z.string().refine(value => Buffer.from(value, 'base64').length === 32, 'doit contenir 32 octets encodés en base64');
const optional = z.string().optional().transform(value => value || undefined);

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'recette', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.string().min(1),
  APP_ORIGIN: z.string().url().default('http://localhost:5173'),
  APP_ENCRYPTION_KEY: key,
  STORAGE_KEY: key,
  STORAGE_DIR: z.string().default('./storage'),
  /** Pilote des pièces : « disque » (dossier local) ou « s3 » (stockage objet privé compatible S3). */
  STORAGE_DRIVER: z.enum(['disque', 's3']).default('disque'),
  S3_ENDPOINT: optional.pipe(z.string().url().optional()),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: optional,
  S3_PREFIX: z.string().default('pieces/'),
  S3_ACCESS_KEY_ID: optional,
  S3_SECRET_ACCESS_KEY: optional,
  S3_FORCE_PATH_STYLE: z.enum(['true', 'false']).default('true').transform(value => value === 'true'),
  BACKUP_KEY: key.optional(),
  UPLOAD_MAX_BYTES: z.coerce.number().int().positive().default(20 * 1024 * 1024),
  CLAMAV_HOST: z.string().optional().transform(value => value || undefined),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  SESSION_IDLE_MINUTES: z.coerce.number().int().positive().default(30),
  SESSION_ABSOLUTE_MINUTES: z.coerce.number().int().positive().default(720),
  /** Notifications externes (COM-01) : « aucun » tant qu'aucun prestataire n'est contractualisé ; « simule » pour le développement et les tests. */
  NOTIF_FOURNISSEUR: z.enum(['aucun', 'simule']).default('aucun'),
  /** Secret partagé pour vérifier la signature des rappels (callbacks) des fournisseurs. */
  NOTIF_RAPPEL_SECRET: optional.pipe(z.string().min(32, 'au moins 32 caractères').optional()),
  /** Source judiciaire externe (JUD-03) : désactivée par défaut ; « simulateur » sur données fictives. Aucun accès réel sans autorisation écrite. */
  MAHAKIM_MODE: z.enum(['desactive', 'simulateur']).default('desactive'),
  MAHAKIM_DELAI_MS: z.coerce.number().int().min(100).max(120_000).default(10_000),
  /** Créneaux quotidiens de vérification automatique, heure de Casablanca (« 09:00,12:00,15:00,18:00 »). */
  MAHAKIM_CRENEAUX: z.string().trim().regex(/^([01]\d|2[0-3]):[0-5]\d(\s*,\s*([01]\d|2[0-3]):[0-5]\d)*$/, 'liste d’heures HH:MM séparées par des virgules')
    .default('09:00,12:00,15:00,18:00').transform(value => [...new Set(value.split(',').map(item => item.trim()))].sort()),
  /** Attente minimale entre deux actualisations demandées par un utilisateur pour un même dossier. */
  MAHAKIM_ATTENTE_SECONDES: z.coerce.number().int().min(0).max(3_600).default(60),
});

export type Config = z.infer<typeof schema> & { secureCookies: boolean };

let cached: Config | undefined;

/** Lit et valide la configuration. Refuse de démarrer en recette/production sans antivirus ni TLS. */
export function config(): Config {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const detail = parsed.error.issues.map(issue => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Configuration invalide — ${detail}`);
  }
  const value = parsed.data;
  const strict = value.NODE_ENV === 'recette' || value.NODE_ENV === 'production';
  if (strict && !value.CLAMAV_HOST) throw new Error('CLAMAV_HOST est obligatoire en recette et en production (SEC-03).');
  if (strict && !value.APP_ORIGIN.startsWith('https://')) throw new Error('APP_ORIGIN doit être en https en recette et en production (SEC-04).');
  if (value.STORAGE_DRIVER === 's3') {
    const missing = (['S3_BUCKET', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY'] as const).filter(name => !value[name]);
    if (missing.length) throw new Error(`Stockage objet : ${missing.join(', ')} obligatoire(s) avec STORAGE_DRIVER=s3.`);
    if (strict && value.S3_ENDPOINT && !value.S3_ENDPOINT.startsWith('https://')) throw new Error('S3_ENDPOINT doit être en https en recette et en production (SEC-04).');
  }
  if (value.NODE_ENV === 'production' && value.NOTIF_FOURNISSEUR === 'simule') throw new Error('Le fournisseur de notifications simulé est interdit en production (COM-01).');
  if (value.NODE_ENV === 'production' && value.MAHAKIM_MODE === 'simulateur') throw new Error('Le simulateur Mahakim est interdit en production (JUD-03).');
  if (value.APP_ENCRYPTION_KEY === value.STORAGE_KEY) throw new Error('APP_ENCRYPTION_KEY et STORAGE_KEY doivent être distinctes.');
  if (value.BACKUP_KEY && [value.APP_ENCRYPTION_KEY, value.STORAGE_KEY].includes(value.BACKUP_KEY)) throw new Error('BACKUP_KEY doit être distincte des clés applicatives.');
  cached = { ...value, secureCookies: strict };
  return cached;
}

export function resetConfigForTests() {
  cached = undefined;
}
