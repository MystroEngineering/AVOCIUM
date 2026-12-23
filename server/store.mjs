import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

export function openStore(dir) {
  mkdirSync(join(dir, 'files'), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(dir, 'avocium.db'));
  db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS firms(id TEXT PRIMARY KEY, name TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, firm TEXT NOT NULL REFERENCES firms(id), email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
      role TEXT NOT NULL, perms TEXT NOT NULL, hash TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1);
    CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, kind TEXT NOT NULL, subject TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS records(firm TEXT NOT NULL REFERENCES firms(id), kind TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL,
      version INTEGER NOT NULL, PRIMARY KEY(firm, kind, id));
    CREATE TABLE IF NOT EXISTS files(firm TEXT NOT NULL REFERENCES firms(id), kind TEXT NOT NULL, record TEXT NOT NULL, path TEXT NOT NULL, name TEXT NOT NULL,
      size INTEGER NOT NULL, sha256 TEXT NOT NULL, PRIMARY KEY(firm, kind, record));
    CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, firm TEXT NOT NULL REFERENCES firms(id), dossier TEXT NOT NULL,
      user TEXT NOT NULL, author TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS portals(id TEXT PRIMARY KEY, firm TEXT NOT NULL REFERENCES firms(id), client TEXT NOT NULL, token TEXT NOT NULL UNIQUE,
      code TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, expires INTEGER NOT NULL, revoked INTEGER NOT NULL DEFAULT 0, seen TEXT);
    CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY AUTOINCREMENT, firm TEXT NOT NULL, actor TEXT NOT NULL, action TEXT NOT NULL,
      target TEXT NOT NULL, at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS ai_usage(firm TEXT NOT NULL, month TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(firm, month));
  `);
  db.exec(`CREATE TABLE IF NOT EXISTS payments(id TEXT PRIMARY KEY, firm TEXT NOT NULL REFERENCES firms(id), plan TEXT NOT NULL, months INTEGER NOT NULL, amount REAL NOT NULL,
    reference TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', path TEXT NOT NULL, name TEXT NOT NULL, at TEXT NOT NULL);`);
  // Colonnes ajoutées après la première version : une base existante est complétée sans perte.
  for (const [table, column, type] of [['firms', 'plan', 'TEXT'], ['firms', 'until', 'INTEGER'], ['firms', 'trial', 'INTEGER NOT NULL DEFAULT 0'],
    ['users', 'totp', 'BLOB'], ['users', 'pending', 'BLOB'], ['users', 'totp_last', 'INTEGER NOT NULL DEFAULT 0'], ['users', 'recovery', "TEXT NOT NULL DEFAULT '[]'"]])
    if (!db.prepare(`PRAGMA table_info(${table})`).all().some(row => row.name === column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  const cache = new Map();
  const prepare = sql => {
    if (!cache.has(sql)) cache.set(sql, db.prepare(sql));
    return cache.get(sql);
  };
  return {
    get: (sql, ...args) => prepare(sql).get(...args),
    all: (sql, ...args) => prepare(sql).all(...args),
    run: (sql, ...args) => prepare(sql).run(...args),
    transaction(work) {
      db.exec('BEGIN IMMEDIATE');
      try { const result = work(); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    close: () => db.close(),
  };
}
