// Inbox CRUD, batch and lease tests. Run: node --test --disable-warning=ExperimentalWarning test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pc-inbox-'));
Object.assign(process.env, { DATA_DIR: dir, API_TOKEN: 'test-token-0123456789', PROMPTCAL_ENV: path.join(dir, 'none.env') });
const inbox = await import('../src/inbox.ts');
const ev = await import('../src/events.ts');

test('create / update / list / delete', () => {
  const a = inbox.createInbox('  first\nidea  ');
  assert.equal(a.text, 'first idea');
  assert.match(a.id, /^[0-9a-f]{10}$/);
  const b = inbox.createInbox('second');
  assert.ok(b.sort > a.sort);
  inbox.updateInbox(a.id, { done: true });
  assert.ok(inbox.getInbox(a.id).done_at);
  assert.equal(inbox.listInbox({ includeDone: false }).length, 1);
  assert.equal(inbox.listInbox().length, 2);
  inbox.updateInbox(a.id, { done: false, text: 'first idea (edited)' });
  assert.equal(inbox.getInbox(a.id).done_at, null);
  inbox.deleteInbox(b.id);
  assert.throws(() => inbox.getInbox(b.id));
  assert.throws(() => inbox.createInbox('   '));
});

test('promote turns an item into a to-do', () => {
  const a = inbox.createInbox('write the report');
  const t = inbox.promoteInbox(a.id, '2026-12-24');
  assert.equal(t.title, 'write the report');
  assert.equal(t.due, '2026-12-24');
  assert.throws(() => inbox.getInbox(a.id));
  assert.ok(ev.listTodos().some((x) => x.id === t.id));
});

test('batch applies creates, updates and deletes; skips unknown ids', () => {
  const keep = inbox.createInbox('keep me');
  const drop = inbox.createInbox('drop me');
  const r = inbox.batchInbox([
    { op: 'create', ref: 'L1', text: 'from obsidian', done: true },
    { op: 'create', ref: 'L2', text: '   ' },
    { op: 'update', id: keep.id, text: 'kept and edited' },
    { op: 'update', id: 'nope', text: 'x' },
    { op: 'delete', id: drop.id },
  ]);
  assert.ok(r.created.L1);
  assert.equal(r.created.L2, undefined);
  const byId = new Map(r.items.map((x) => [x.id, x]));
  assert.equal(byId.get(r.created.L1)!.done, true);
  assert.equal(byId.get(keep.id)!.text, 'kept and edited');
  assert.equal(byId.has(drop.id), false);
});

test('lease: one holder at a time, renewable, expires', async () => {
  assert.equal(inbox.takeLease('win', 50).owner, true);
  assert.equal(inbox.takeLease('mac', 50).owner, false);
  assert.equal(inbox.takeLease('win', 50).owner, true);
  await new Promise((r) => setTimeout(r, 70));
  assert.equal(inbox.takeLease('mac', 50).owner, true);
});
