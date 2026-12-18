// Run: node --test desktop/src/obsidian-merge.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planSync, finishSync, snapshotOf, parseNote, attachIds, type Item } from './obsidian-merge.ts';

const A: Item = { id: 'aaa111', text: 'alpha', done: false };
const B: Item = { id: 'bbb222', text: 'beta', done: false };
const note = (...l: string[]) => l.join('\n');

test('first import: plain task lines are created, other lines kept', () => {
  const src = note('---', 'tags: inbox', '---', '# Inbox', '- [ ] one', '- [x] two ✅ 2026-12-01', '  - [ ] nested stays', 'free text', '');
  const p = planSync(src, [], {});
  assert.deepEqual(p.ops, [
    { op: 'create', ref: 'L0', text: 'one', done: false },
    { op: 'create', ref: 'L1', text: 'two', done: true },
  ]);
  const out = finishSync(p, { L0: 'id0', L1: 'id1' });
  assert.equal(out, note('---', 'tags: inbox', '---', '# Inbox', '- [ ] one %%pc:id0%%', '- [x] two ✅ 2026-12-01 %%pc:id1%%', '  - [ ] nested stays', 'free text', ''));
});

test('no changes -> no ops, identical note', () => {
  const src = note('# Inbox', '- [ ] alpha %%pc:aaa111%%', '- [ ] beta %%pc:bbb222%%');
  const p = planSync(src, [A, B], snapshotOf([A, B]));
  assert.equal(p.ops.length, 0);
  assert.equal(finishSync(p, {}), src);
});

test('edited / checked in the note -> update server', () => {
  const src = note('- [x] alpha edited %%pc:aaa111%%', '- [ ] beta %%pc:bbb222%%');
  const p = planSync(src, [A, B], snapshotOf([A, B]));
  assert.deepEqual(p.ops, [{ op: 'update', id: 'aaa111', text: 'alpha edited', done: true }]);
});

test('changed in PromptCal -> rewrite the line', () => {
  const src = note('- [ ] alpha %%pc:aaa111%%');
  const p = planSync(src, [{ ...A, text: 'alpha v2', done: true }], snapshotOf([A]));
  assert.equal(p.ops.length, 0);
  assert.equal(finishSync(p, {}), '- [x] alpha v2 %%pc:aaa111%%');
});

test('conflict: both changed -> the note wins', () => {
  const src = note('- [ ] alpha (note) %%pc:aaa111%%');
  const p = planSync(src, [{ ...A, text: 'alpha (app)' }], snapshotOf([A]));
  assert.deepEqual(p.ops, [{ op: 'update', id: 'aaa111', text: 'alpha (note)', done: false }]);
});

test('deleted in the note -> delete on server; deleted in app -> drop line', () => {
  const src = note('- [ ] alpha %%pc:aaa111%%');
  const p1 = planSync(src, [A, B], snapshotOf([A, B]));
  assert.deepEqual(p1.ops, [{ op: 'delete', id: 'bbb222' }]);
  const p2 = planSync(note('- [ ] alpha %%pc:aaa111%%', '- [ ] beta %%pc:bbb222%%'), [A], snapshotOf([A, B]));
  assert.equal(p2.ops.length, 0);
  assert.equal(finishSync(p2, {}), '- [ ] alpha %%pc:aaa111%%');
});

test('new in PromptCal -> appended after the last task, before trailing blanks', () => {
  const src = note('# Inbox', '- [ ] alpha %%pc:aaa111%%', 'notes below', '');
  const p = planSync(src, [A, B], snapshotOf([A]));
  assert.equal(finishSync(p, {}), note('# Inbox', '- [ ] alpha %%pc:aaa111%%', '- [ ] beta %%pc:bbb222%%', 'notes below', ''));
  const p2 = planSync(note('# Inbox', '', ''), [B], {});
  assert.equal(finishSync(p2, {}), note('# Inbox', '- [ ] beta %%pc:bbb222%%', '', ''));
});

test('new device without snapshot: matching lines are a no-op, unknown ids are recreated', () => {
  const src = note('- [ ] alpha %%pc:aaa111%%', '- [ ] ghost %%pc:zzz999%%');
  const p = planSync(src, [A], {});
  assert.deepEqual(p.ops, [{ op: 'create', ref: 'L0', text: 'ghost', done: false }]);
  assert.equal(finishSync(p, { L0: 'new1' }), note('- [ ] alpha %%pc:aaa111%%', '- [ ] ghost %%pc:new1%%'));
});

test('duplicate lines of one item collapse to the first', () => {
  const p = planSync(note('- [ ] alpha %%pc:aaa111%%', '- [ ] alpha %%pc:aaa111%%'), [A], snapshotOf([A]));
  assert.equal(finishSync(p, {}), '- [ ] alpha %%pc:aaa111%%');
});

test('concurrent edit: created ids are attached to the fresh note, no duplicate creates', () => {
  const p = planSync(note('- [ ] one', '- [ ] two'), [], {});
  const created = { L0: 'id0', L1: 'id1' };
  // Meanwhile the user edited "two" and added "three".
  const fresh = attachIds(note('- [ ] one', '- [ ] two!', '- [ ] three'), p, created);
  assert.equal(fresh, note('- [ ] one %%pc:id0%%', '- [ ] two!', '- [ ] three'));
  const server = [{ id: 'id0', text: 'one', done: false }, { id: 'id1', text: 'two', done: false }];
  const p2 = planSync(fresh, server, snapshotOf(server));
  assert.deepEqual(p2.ops, [
    { op: 'create', ref: 'L0', text: 'two!', done: false },
    { op: 'create', ref: 'L1', text: 'three', done: false },
    { op: 'delete', id: 'id1' },
  ]);
});

test('CRLF and links survive', () => {
  const src = '- [ ] [Post](https://x.com/a?b=1) %%pc:aaa111%%\r\n';
  assert.equal(parseNote(src)[0].kind, 'task');
  const s = { id: 'aaa111', text: '[Post](https://x.com/a?b=1)', done: false };
  assert.equal(finishSync(planSync(src, [s], snapshotOf([s])), {}, '\r\n'), src);
});
