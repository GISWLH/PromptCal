// Pure three-way merge between an Obsidian markdown note and the PromptCal Inbox.
// File lines look like:  - [ ] some thought %%pc:3f2a9c01de%%
// The %%…%% part is an Obsidian comment (hidden in preview) that ties a line to a server item.
// Only top-level task lines are inbox items; every other line is preserved verbatim.

export interface Item { id: string; text: string; done: boolean }
export type Snapshot = Record<string, { text: string; done: boolean }>;
export type Op =
  | { op: 'create'; ref: string; text: string; done?: boolean }
  | { op: 'update'; id: string; text?: string; done?: boolean }
  | { op: 'delete'; id: string };

interface TaskLine { kind: 'task'; raw: string; text: string; done: boolean; id?: string; ref?: string }
interface OtherLine { kind: 'other'; raw: string }
type Line = TaskLine | OtherLine;

const TASK_RE = /^[-*+] \[([ xX])\] (.*)$/;
const MARK_RE = /\s*%%pc:([0-9a-z]+)%%\s*$/;
const DONE_DATE_RE = /\s*✅ \d{4}-\d{2}-\d{2}\s*$/; // added by the Tasks plugin when checking items off

export function parseNote(content: string): Line[] {
  return content.split(/\r?\n/).map((raw): Line => {
    const m = TASK_RE.exec(raw);
    if (!m) return { kind: 'other', raw };
    let body = m[2];
    let id: string | undefined;
    const mk = MARK_RE.exec(body);
    if (mk) { id = mk[1]; body = body.slice(0, mk.index); }
    const text = body.replace(DONE_DATE_RE, '').trim();
    if (!text) return { kind: 'other', raw };
    return { kind: 'task', raw, text, done: m[1] !== ' ', id };
  });
}

export const renderTask = (x: Item) => `- [${x.done ? 'x' : ' '}] ${x.text} %%pc:${x.id}%%`;

export interface Plan { lines: Line[]; ops: Op[] }

/**
 * Works out what changed on each side since the last sync (snapshot).
 * Conflicts (both sides changed the same item) resolve in favour of the note.
 */
export function planSync(content: string, server: Item[], snap: Snapshot): Plan {
  const lines = parseNote(content);
  const byId = new Map(server.map((s) => [s.id, s]));
  const ops: Op[] = [];
  const seen = new Set<string>();
  const out: Line[] = [];
  let ref = 0;

  for (const l of lines) {
    if (l.kind !== 'task') { out.push(l); continue; }
    if (l.id && seen.has(l.id)) continue; // duplicate line of an item already handled
    const s = l.id ? byId.get(l.id) : undefined;
    const p = l.id ? snap[l.id] : undefined;
    if (!l.id || (!s && !p)) {
      // New in the note (or an id nobody knows): create it.
      const r = `L${ref++}`;
      ops.push({ op: 'create', ref: r, text: l.text, done: l.done });
      out.push({ ...l, id: undefined, ref: r });
      continue;
    }
    seen.add(l.id);
    if (!s) continue; // deleted in PromptCal since last sync: drop the line
    const fileChanged = !p || l.text !== p.text || l.done !== p.done;
    const differs = l.text !== s.text || l.done !== s.done;
    if (fileChanged && differs) {
      ops.push({ op: 'update', id: s.id, text: l.text, done: l.done });
      out.push(l);
    } else if (differs) {
      out.push({ ...l, raw: renderTask(s), text: s.text, done: s.done }); // changed in PromptCal
    } else out.push(l);
  }

  // Removed from the note since last sync -> delete in PromptCal.
  for (const id of Object.keys(snap)) if (!seen.has(id) && byId.has(id)) ops.push({ op: 'delete', id });

  // New in PromptCal -> append after the last task line.
  const fresh = server.filter((s) => !seen.has(s.id) && !snap[s.id]);
  if (fresh.length) {
    let at = out.length;
    for (let i = out.length - 1; i >= 0; i--) if (out[i].kind === 'task') { at = i + 1; break; }
    if (at === out.length) while (at > 0 && out[at - 1].kind === 'other' && !out[at - 1].raw.trim()) at--; // before trailing blanks
    out.splice(at, 0, ...fresh.map((s): Line => ({ kind: 'task', raw: renderTask(s), text: s.text, done: s.done, id: s.id })));
  }
  return { lines: out, ops };
}

/** Produces the final note once the server has assigned ids to created lines. */
export function finishSync(plan: Plan, created: Record<string, string>, eol = '\n'): string {
  return plan.lines.flatMap((l) => {
    if (l.kind !== 'task') return [l.raw];
    if (l.ref) {
      const id = created[l.ref];
      return id ? [`${l.raw.replace(MARK_RE, '')} %%pc:${id}%%`] : [l.raw];
    }
    if (l.id && !MARK_RE.test(l.raw)) return [`${l.raw} %%pc:${l.id}%%`];
    return [l.raw];
  }).join(eol);
}

export const snapshotOf = (items: Item[]): Snapshot => Object.fromEntries(items.map((x) => [x.id, { text: x.text, done: x.done }]));

/**
 * After the server created items for id-less lines but the note changed meanwhile:
 * tag those same lines (matched by text) in the fresh content with their new ids, so they aren't created twice.
 */
export function attachIds(content: string, plan: Plan, created: Record<string, string>): string {
  const pending = plan.lines.flatMap((l) => (l.kind === 'task' && l.ref && created[l.ref] ? [{ text: l.text, id: created[l.ref] }] : []));
  if (!pending.length) return content;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  return content.split(/\r?\n/).map((raw) => {
    const [l] = parseNote(raw);
    if (l.kind !== 'task' || l.id) return raw;
    const i = pending.findIndex((p) => p.text === l.text);
    if (i < 0) return raw;
    const { id } = pending.splice(i, 1)[0];
    return `${raw} %%pc:${id}%%`;
  }).join(eol);
}

export const NEW_NOTE = '---\ntags: inbox\n---\n# Inbox\n\n';
