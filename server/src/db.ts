import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { config } from './config.ts';
import { nowIso, uid } from './util.ts';

export const db = new DatabaseSync(path.join(config.dataDir, 'promptcal.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);

CREATE TABLE IF NOT EXISTS calendars (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL DEFAULT '#4f7cff',
  visible INTEGER NOT NULL DEFAULT 1,
  is_default INTEGER NOT NULL DEFAULT 0,
  google_id TEXT UNIQUE,
  readonly INTEGER NOT NULL DEFAULT 0,
  sync_enabled INTEGER NOT NULL DEFAULT 1,
  sync_token TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  calendar_id TEXT NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  location TEXT NOT NULL DEFAULT '',
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  all_day INTEGER NOT NULL DEFAULT 0,
  color TEXT,
  recurrence TEXT,
  series_id TEXT,
  recurring_event_id TEXT,
  google_id TEXT,
  etag TEXT,
  remote_updated TEXT,
  dirty INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS events_range ON events(start, end);
CREATE UNIQUE INDEX IF NOT EXISTS events_google ON events(calendar_id, google_id);
CREATE INDEX IF NOT EXISTS events_dirty ON events(dirty);

-- Google deletions waiting to be pushed (the local row is already gone).
CREATE TABLE IF NOT EXISTS pending_deletes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  google_calendar_id TEXT NOT NULL,
  google_event_id TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS todos (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  due TEXT,
  due_all_day INTEGER NOT NULL DEFAULT 1,
  done INTEGER NOT NULL DEFAULT 0,
  priority INTEGER NOT NULL DEFAULT 0,
  sort REAL NOT NULL DEFAULT 0,
  google_id TEXT,
  etag TEXT,
  remote_updated TEXT,
  dirty INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS oauth_states (
  state TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  redirect_uri TEXT NOT NULL,
  created_at TEXT NOT NULL
);
`);

// In-place migration for existing databases: Google Calendar two-way sync columns on todos.
const todoCols = new Set((db.prepare('PRAGMA table_info(todos)').all() as any[]).map((c) => c.name));
if (!todoCols.has('google_id')) db.exec('ALTER TABLE todos ADD COLUMN google_id TEXT');
if (!todoCols.has('etag')) db.exec('ALTER TABLE todos ADD COLUMN etag TEXT');
if (!todoCols.has('remote_updated')) db.exec('ALTER TABLE todos ADD COLUMN remote_updated TEXT');
if (!todoCols.has('dirty')) db.exec('ALTER TABLE todos ADD COLUMN dirty INTEGER NOT NULL DEFAULT 0');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS todos_google ON todos(google_id)');
db.exec('CREATE INDEX IF NOT EXISTS todos_dirty ON todos(dirty)');

// Make sure a default local calendar exists.
if (!db.prepare('SELECT id FROM calendars WHERE is_default = 1').get()) {
  const t = nowIso();
  db.prepare('INSERT INTO calendars (id, name, color, is_default, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)')
    .run(uid(), 'My Calendar', '#4f7cff', t, t);
}

export function getSetting<T = any>(key: string, fallback: T): T {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value) as T;
  } catch {
    return fallback;
  }
}

export function setSetting(key: string, value: unknown) {
  if (value === undefined || value === null) db.prepare('DELETE FROM settings WHERE key = ?').run(key);
  else db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

let txDepth = 0;
export function tx<T>(fn: () => T): T {
  if (txDepth > 0) return fn();
  txDepth++;
  try {
    return txInner(fn);
  } finally {
    txDepth--;
  }
}
function txInner<T>(fn: () => T): T {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

// A cheap global change counter that clients poll to know when to refetch.
let version = Date.now();
const listeners = new Set<() => void>();
export function bumpVersion() {
  version++;
  for (const l of listeners) l();
}
export const getVersion = () => version;
export const onChange = (fn: () => void) => listeners.add(fn);
