// Inbox: uncommitted thoughts, articles and things to process later. Distinct from to-dos (committed work).
import crypto from 'node:crypto';
import { db, tx } from './db.ts';
import { changed, createTodo, type TodoRow } from './events.ts';
import { HttpError, nowIso } from './util.ts';

db.exec(`
CREATE TABLE IF NOT EXISTS inbox (
  id TEXT PRIMARY KEY,
  text TEXT NOT NULL,
  done INTEGER NOT NULL DEFAULT 0,
  sort REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  done_at TEXT
);
`);
// 0.5: per-item metadata (link summaries). Added in place so older databases keep working.
if (!(db.prepare('PRAGMA table_info(inbox)').all() as any[]).some((c) => c.name === 'meta')) db.exec('ALTER TABLE inbox ADD COLUMN meta TEXT');

export interface InboxRow { id: string; text: string; done: number; sort: number; created_at: string; updated_at: string; done_at: string | null; meta: string | null }

/** Link-summary state of an item: what the reader found and the key points the AI pulled out. */
export interface InboxMeta {
  digest?: 'pending' | 'done' | 'failed';
  kind?: 'link' | 'image';
  lang?: string;
  url?: string;
  skill?: string;
  points?: string[];
  error?: string;
  hint?: string;
  at?: string;
}

export const inboxMeta = (r: InboxRow): InboxMeta => { try { return r.meta ? JSON.parse(r.meta) : {}; } catch { return {}; } };

/** Short ids keep the Obsidian markers (%%pc:id%%) unobtrusive. */
const shortId = () => crypto.randomBytes(5).toString('hex');

export const inboxJson = (r: InboxRow) => ({
  id: r.id, text: r.text, done: !!r.done, sort: r.sort, createdAt: r.created_at, updatedAt: r.updated_at, doneAt: r.done_at,
  ...(r.meta ? { meta: inboxMeta(r) } : {}),
});

const clean = (s: unknown) => String(s ?? '').replace(/\s*\r?\n\s*/g, ' ').trim().slice(0, 2000);

export function getInbox(id: string): InboxRow {
  const r = db.prepare('SELECT * FROM inbox WHERE id = ?').get(id) as InboxRow | undefined;
  if (!r) throw new HttpError(404, `Inbox item not found: ${id}`);
  return r;
}

export function listInbox(opts: { includeDone?: boolean; q?: string } = {}): InboxRow[] {
  const where: string[] = [];
  const args: any[] = [];
  if (opts.includeDone === false) where.push('done = 0');
  if (opts.q) { where.push('text LIKE ?'); args.push(`%${opts.q}%`); }
  return db.prepare(`SELECT * FROM inbox ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY sort, created_at`)
    .all(...args) as unknown as InboxRow[];
}

function insert(text: string, done = false, notify = true): InboxRow {
  const t = clean(text);
  if (!t) throw new HttpError(400, 'text is required');
  const now = nowIso();
  const id = shortId();
  const maxSort = (db.prepare('SELECT COALESCE(MAX(sort), 0) AS m FROM inbox').get() as any).m as number;
  db.prepare('INSERT INTO inbox (id, text, done, sort, created_at, updated_at, done_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(id, t, done ? 1 : 0, maxSort + 1, now, now, done ? now : null);
  if (notify) changed();
  return getInbox(id);
}

export const createInbox = (text: string, done = false) => insert(text, done);

function patch(id: string, p: { text?: string; done?: boolean; sort?: number }, notify = true): InboxRow {
  const cur = getInbox(id);
  const now = nowIso();
  const done = p.done === undefined ? cur.done : p.done ? 1 : 0;
  const text = p.text !== undefined && clean(p.text) ? clean(p.text) : cur.text;
  db.prepare('UPDATE inbox SET text = ?, done = ?, sort = ?, updated_at = ?, done_at = ? WHERE id = ?')
    .run(text, done, p.sort ?? cur.sort, now, done ? (cur.done_at || now) : null, id);
  if (notify) changed();
  return getInbox(id);
}

export const updateInbox = (id: string, p: { text?: string; done?: boolean; sort?: number }) => patch(id, p);

/** Replaces an item's metadata (null clears it) and optionally its text; leaves updated_at alone for metadata-only changes. */
export function setInboxMeta(id: string, meta: InboxMeta | null, text?: string): InboxRow {
  const cur = getInbox(id);
  if (text !== undefined && clean(text) && clean(text) !== cur.text) {
    db.prepare('UPDATE inbox SET text = ?, meta = ?, updated_at = ? WHERE id = ?').run(clean(text), meta ? JSON.stringify(meta) : null, nowIso(), id);
  } else {
    db.prepare('UPDATE inbox SET meta = ? WHERE id = ?').run(meta ? JSON.stringify(meta) : null, id);
  }
  changed();
  return getInbox(id);
}

export function deleteInbox(id: string) {
  getInbox(id);
  db.prepare('DELETE FROM inbox WHERE id = ?').run(id);
  changed();
}

/** Turns an inbox item into a to-do (optionally scheduled) and removes it from the inbox. */
export function promoteInbox(id: string, due?: string | null): TodoRow {
  return tx(() => {
    const item = getInbox(id);
    const todo = createTodo({ title: item.text, due: due || null });
    db.prepare('DELETE FROM inbox WHERE id = ?').run(id);
    changed();
    return todo;
  });
}

export type InboxOp =
  | { op: 'create'; ref: string; text: string; done?: boolean }
  | { op: 'update'; id: string; text?: string; done?: boolean }
  | { op: 'delete'; id: string };

/** Applies several changes atomically (used by the Obsidian sync); unknown ids are skipped. */
export function batchInbox(ops: InboxOp[]) {
  if (!Array.isArray(ops)) throw new HttpError(400, 'ops[] required');
  const created: Record<string, string> = {};
  tx(() => {
    for (const o of ops) {
      if (o.op === 'create') { if (clean(o.text)) created[o.ref] = insert(o.text, !!o.done, false).id; }
      else if (o.op === 'update') { if (db.prepare('SELECT 1 FROM inbox WHERE id = ?').get(o.id)) patch(o.id, o, false); }
      else if (o.op === 'delete') db.prepare('DELETE FROM inbox WHERE id = ?').run(o.id);
    }
  });
  if (ops.length) changed();
  return { created, items: listInbox().map(inboxJson) };
}

// ----- Obsidian sync lease: only one device writes the vault file at a time. -----
let lease: { device: string; until: number } | null = null;
export function takeLease(device: string, ttlMs = 120000) {
  const d = String(device || '').slice(0, 100);
  if (!d) throw new HttpError(400, 'device required');
  const now = Date.now();
  if (!lease || lease.until < now || lease.device === d) lease = { device: d, until: now + ttlMs };
  return { owner: lease.device === d, holder: lease.device, until: new Date(lease.until).toISOString() };
}
