import { api, type CalEvent, type Todo } from './api';
import { t } from './i18n';
import { store, mutate, defaultCal, calById } from './store';
import { h, modal, choose, ymd, parseYmd, addDays, icon } from './ui';
import { zYmd, zHm, wallToIso, wallMsOf, wallParts, toWallMs } from './tz';

export const COLORS = ['#4f7cff', '#22a06b', '#f59f00', '#e8590c', '#e03131', '#d6336c', '#ae3ec9', '#0c8599', '#5c677d'];

function colorPicker(initial: string | null, onPick: (c: string | null) => void) {
  const wrap = h('div', { class: 'swatches' });
  const render = (sel: string | null) => {
    wrap.replaceChildren(
      h('button', { type: 'button', class: `swatch none ${sel === null ? 'sel' : ''}`, onclick: () => { onPick(null); render(null); } }),
      ...COLORS.map((c) => h('button', {
        type: 'button', class: `swatch ${sel === c ? 'sel' : ''}`, style: { background: c }, onclick: () => { onPick(c); render(c); },
      })),
    );
  };
  render(initial);
  return wrap;
}

const field = (label: string, ...control: (Node | null)[]) => h('label', { class: 'field' }, h('span', {}, label), ...control);

/** start/end are real instants (timed); startDate/endDate are "YYYY-MM-DD" with an exclusive end (all-day). */
export function openEventEditor(opts: { event?: CalEvent; start?: Date; end?: Date; startDate?: string; endDate?: string; allDay?: boolean }) {
  const ev = opts.event;
  const writableCals = store.calendars.filter((c) => !c.readonly);
  const cal = ev ? calById(ev.calendarId) : defaultCal();
  const readonly = !!cal?.readonly;

  let allDay = ev ? ev.allDay : !!opts.allDay;
  // Everything is edited as wall time in the app timezone (tz.ts).
  let sD: string, sT: string, eD: string, eT: string;
  const lastDay = (exclusiveEnd: string) => ymd(addDays(parseYmd(exclusiveEnd), -1));
  if (ev) {
    if (ev.allDay) { sD = ev.start; eD = lastDay(ev.end); sT = '09:00'; eT = '10:00'; }
    else { sD = zYmd(ev.start); sT = zHm(ev.start); eD = zYmd(ev.end); eT = zHm(ev.end); }
  } else if (opts.startDate) {
    sD = opts.startDate; eD = opts.endDate ? lastDay(opts.endDate) : sD; sT = '09:00'; eT = '10:00';
  } else {
    const w = opts.start ? toWallMs(opts.start.getTime()) : (Math.floor(toWallMs(Date.now()) / 3600000) + 1) * 3600000;
    const we = opts.start && opts.end ? toWallMs(opts.end.getTime()) : w + 3600000;
    ({ date: sD, time: sT } = wallParts(w));
    ({ date: eD, time: eT } = wallParts(we));
  }
  let color = ev?.color ?? null;

  const title = h('input', { class: 'input big', value: ev?.title || '' });
  const sDate = h('input', { type: 'date', class: 'input', value: sD });
  const sTime = h('input', { type: 'time', class: 'input', value: sT, step: 300 });
  const eDate = h('input', { type: 'date', class: 'input', value: eD });
  const eTime = h('input', { type: 'time', class: 'input', value: eT, step: 300 });
  const allDayBox = h('input', { type: 'checkbox', checked: allDay });
  const calSel = h('select', { class: 'input' }, ...writableCals.map((c) => h('option', { value: c.id, selected: c.id === cal?.id }, c.name)));
  const location = h('input', { class: 'input', value: ev?.location || '' });
  const notes = h('textarea', { class: 'input', rows: 3 }, ev?.description || '');
  const repeat = h('select', { class: 'input' },
    ...[['', t.none], ['DAILY', t.daily], ['WEEKLY', t.weekly], ['MONTHLY', t.monthly], ['YEARLY', t.yearly]].map(([v, l]) => h('option', { value: v }, l)));
  const count = h('input', { type: 'number', class: 'input count', min: 1, max: 400, value: 10 });

  // Keep end >= start while editing.
  let lastStart = wallMsOf(sDate.value, sTime.value);
  const onStartChange = () => {
    const ns = wallMsOf(sDate.value, sTime.value);
    const ne = wallMsOf(eDate.value, eTime.value);
    const shifted = wallParts(ne + (ns - lastStart));
    eDate.value = shifted.date;
    eTime.value = shifted.time;
    lastStart = ns;
  };
  sDate.addEventListener('change', onStartChange);
  sTime.addEventListener('change', onStartChange);

  const timeRow = h('div', { class: 'time-grid' },
    h('span', { class: 'lbl' }, t.start), sDate, sTime,
    h('span', { class: 'lbl' }, t.end), eDate, eTime);
  const sync = () => {
    timeRow.classList.toggle('all-day', allDayBox.checked);
  };
  allDayBox.addEventListener('change', () => { allDay = allDayBox.checked; sync(); });
  sync();

  const isRecurring = !!(ev?.seriesId || ev?.recurringEventId);
  const body = h('form', { class: 'editor', onsubmit: (e: Event) => { e.preventDefault(); void save(); } },
    title,
    h('div', { class: 'row gap' }, h('label', { class: 'check' }, allDayBox, t.allDay),
      isRecurring ? h('span', { class: 'chip' }, icon('repeat', 12), t.recurring) : null,
      readonly ? h('span', { class: 'chip warn' }, t.readOnly) : null),
    timeRow,
    !ev ? h('div', { class: 'row gap' }, h('span', { class: 'lbl' }, t.repeat), repeat, h('span', { class: 'lbl' }, t.endsAfter), count, h('span', { class: 'lbl' }, t.times)) : null,
    field(t.calendar, calSel),
    field(t.color, colorPicker(color, (c) => (color = c))),
    field(t.location, location),
    field(t.notes, notes),
    h('button', { type: 'submit', hidden: true }),
  );

  async function save() {
    const payload: any = {
      title: title.value.trim() || t.untitled, allDay, location: location.value, description: notes.value, color, calendarId: calSel.value,
    };
    if (allDay) {
      payload.start = sDate.value;
      const e = parseYmd(eDate.value) < parseYmd(sDate.value) ? parseYmd(sDate.value) : parseYmd(eDate.value);
      payload.end = ymd(addDays(e, 1));
    } else {
      const s = wallMsOf(sDate.value, sTime.value || '09:00');
      let e = wallMsOf(eDate.value, eTime.value || '10:00');
      if (e <= s) e = s + 3600000;
      const sp = wallParts(s), ep = wallParts(e);
      payload.start = wallToIso(sp.date, sp.time);
      payload.end = wallToIso(ep.date, ep.time);
    }
    if (!ev && repeat.value) payload.recurrence = `FREQ=${repeat.value};COUNT=${Math.max(1, Math.min(400, Number(count.value) || 10))}`;
    const ok = await mutate(() => (ev ? api('PATCH', `/api/events/${ev.id}`, payload) : api('POST', '/api/events', payload)));
    if (ok !== undefined) m.close();
  }

  async function del() {
    if (!ev) return;
    let scope = 'single';
    if (isRecurring) {
      const c = await choose(t.delete, t.deleteRecurringQ, [{ label: t.deleteOne, value: 'single' }, { label: t.deleteSeries, value: 'series', danger: true }]);
      if (!c) return;
      scope = c;
    }
    const ok = await mutate(() => api('DELETE', `/api/events/${ev.id}?scope=${scope}`));
    if (ok !== undefined) m.close();
  }

  const m = modal(ev ? t.editEvent : t.newEvent, body, [
    ev && !readonly ? h('button', { class: 'btn ghost danger', onclick: del }, icon('trash', 14), t.delete) : h('span'),
    h('span', { class: 'spacer' }),
    h('button', { class: 'btn ghost', onclick: () => m.close() }, t.cancel),
    !readonly ? h('button', { class: 'btn primary', onclick: save }, t.save) : null,
  ]);
  if (!ev) setTimeout(() => title.focus(), 40);
}

export function openTodoEditor(todo: Todo) {
  const title = h('input', { class: 'input big', value: todo.title });
  const dueDate = h('input', { type: 'date', class: 'input', value: todo.due ? (todo.dueAllDay ? todo.due : zYmd(todo.due)) : '' });
  const dueTime = h('input', { type: 'time', class: 'input', value: todo.due && !todo.dueAllDay ? zHm(todo.due) : '' });
  const prio = h('div', { class: 'prio-pick' });
  let prioVal = todo.priority || 0;
  const renderPrio = () => prio.replaceChildren(...[[0, t.pNone], [1, t.pLow], [2, t.pMed], [3, t.pHigh]].map(([v, l]) =>
    h('button', { type: 'button', class: `prio-opt p${v} ${prioVal === v ? 'sel' : ''}`, onclick: () => { prioVal = v as number; renderPrio(); } }, String(l))));
  renderPrio();
  const notes = h('textarea', { class: 'input', rows: 4 }, todo.notes);
  const save = async () => {
    let due: string | null = null;
    if (dueDate.value) due = dueTime.value ? wallToIso(dueDate.value, dueTime.value) : dueDate.value;
    const ok = await mutate(() => api('PATCH', `/api/todos/${todo.id}`, { title: title.value, due, priority: prioVal, notes: notes.value }), 'todos');
    if (ok !== undefined) m.close();
  };
  const m = modal(t.editTodo, h('form', { class: 'editor', onsubmit: (e: Event) => { e.preventDefault(); void save(); } },
    title,
    h('div', { class: 'row gap' }, h('span', { class: 'lbl' }, t.due), dueDate, dueTime,
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => { dueDate.value = ''; dueTime.value = ''; } }, icon('x', 12))),
    field(t.priority, prio),
    field(t.notes, notes),
    h('button', { type: 'submit', hidden: true })), [
    h('button', { class: 'btn ghost danger', onclick: async () => { if (await mutate(() => api('DELETE', `/api/todos/${todo.id}`), 'todos') !== undefined) m.close(); } }, icon('trash', 14), t.delete),
    h('span', { class: 'spacer' }),
    h('button', { class: 'btn ghost', onclick: () => m.close() }, t.cancel),
    h('button', { class: 'btn primary', onclick: save }, t.save),
  ]);
}
