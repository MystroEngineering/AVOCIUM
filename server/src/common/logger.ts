/**
 * Journal applicatif JSON avec masquage (SEC-04) : jamais de mots de passe, jetons, cookies,
 * contenus de pièces, notes ni corps de messages.
 */
const SENSITIVE = /pass|token|secret|cookie|authorization|csrf|contenu|content|body|corps|note|message_client|codes?Secours|code$/i;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === 'bigint') return Number(value);
  if (Buffer.isBuffer(value)) return `[binaire ${value.length} o]`;
  if (Array.isArray(value)) return value.slice(0, 20).map(item => redact(item, depth + 1));
  if (typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, SENSITIVE.test(key) ? '[masqué]' : redact(item, depth + 1)]));
  }
  if (typeof value === 'string' && value.length > 300) return value.slice(0, 300) + '…';
  return value;
}

type Sink = (line: string) => void;
let sink: Sink = line => process.stdout.write(line + '\n');

export const logger = {
  setSink(next: Sink) { sink = next; },
  write(level: string, event: string, fields: Record<string, unknown> = {}) {
    if (process.env.LOG_SILENT === '1' && level !== 'error') return;
    sink(JSON.stringify({ t: new Date().toISOString(), niveau: level, evenement: event, ...(redact(fields) as object) }));
  },
  info(event: string, fields?: Record<string, unknown>) { this.write('info', event, fields); },
  warn(event: string, fields?: Record<string, unknown>) { this.write('warn', event, fields); },
  error(event: string, fields?: Record<string, unknown>) { this.write('error', event, fields); },
};
