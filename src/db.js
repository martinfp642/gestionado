const path = require('path');
process.removeAllListeners('warning'); // silencia el aviso experimental de node:sqlite
const { DatabaseSync } = require('node:sqlite');
const cfg = require('./config');

const db = new DatabaseSync(path.join(cfg.dataDir, 'gestionado.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, google_sub TEXT UNIQUE, email TEXT NOT NULL, name TEXT, picture TEXT,
  refresh_token TEXT, scopes TEXT DEFAULT '', root_folder_id TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS projects (
  id INTEGER PRIMARY KEY, owner_id INTEGER NOT NULL REFERENCES users(id), name TEXT NOT NULL,
  description TEXT DEFAULT '', folder_id TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
-- Un "módulo" es una herramienta dentro de un proyecto: form | turnos | votacion
CREATE TABLE IF NOT EXISTS modules (
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  owner_id INTEGER NOT NULL REFERENCES users(id), type TEXT NOT NULL, slug TEXT UNIQUE NOT NULL,
  title TEXT NOT NULL, description TEXT DEFAULT '', config TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'draft', sheet_id TEXT, responses INTEGER NOT NULL DEFAULT 0,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
-- Turnos: solo se guarda el cupo ocupado; los datos personales van a Drive.
CREATE TABLE IF NOT EXISTS bookings (
  id INTEGER PRIMARY KEY, module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  slot TEXT NOT NULL, code TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS bookings_slot ON bookings(module_id, slot);
-- Votación. voters NO tiene fecha de voto y ballots NO tiene fecha ni referencia al votante.
CREATE TABLE IF NOT EXISTS voters (
  module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE, email_hash TEXT NOT NULL,
  voted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (module_id, email_hash)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS otps (
  module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE, email_hash TEXT NOT NULL,
  code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 1, PRIMARY KEY (module_id, email_hash)
) WITHOUT ROWID;
-- WITHOUT ROWID + id aleatorio: el orden físico no revela el orden de emisión.
CREATE TABLE IF NOT EXISTS ballots (
  id TEXT PRIMARY KEY, module_id INTEGER NOT NULL REFERENCES modules(id) ON DELETE CASCADE,
  choice TEXT NOT NULL, receipt TEXT NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY, to_addr TEXT, subject TEXT, body TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
`);

const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
  tx(fn) {
    db.exec('BEGIN IMMEDIATE');
    try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
  },
};
module.exports = q;
