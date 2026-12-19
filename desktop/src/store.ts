import type { Calendar as FC } from '@fullcalendar/core';
import { api, type Calendar, type Todo, type InboxItem, ApiError } from './api';
import { toast } from './ui';

type Listener = () => void;

export const store = {
  calendars: [] as Calendar[],
  todos: [] as Todo[],
  inbox: [] as InboxItem[],
  fc: null as FC | null,
  online: true,
  listeners: new Set<Listener>(),
};

export const onStore = (fn: Listener) => store.listeners.add(fn);
const emit = () => store.listeners.forEach((l) => l());

export const calById = (id: string) => store.calendars.find((c) => c.id === id);
export const defaultCal = () => store.calendars.find((c) => c.isDefault) || store.calendars[0];

export async function loadCalendars() {
  store.calendars = await api<Calendar[]>('GET', '/api/calendars');
  localStorage.setItem('cache.calendars', JSON.stringify(store.calendars));
  emit();
}

export async function loadTodos() {
  store.todos = await api<Todo[]>('GET', '/api/todos');
  localStorage.setItem('cache.todos', JSON.stringify(store.todos));
  emit();
  store.fc?.getEventSourceById('todos')?.refetch();
}

export async function loadInbox() {
  store.inbox = await api<InboxItem[]>('GET', '/api/inbox');
  localStorage.setItem('cache.inbox', JSON.stringify(store.inbox));
  emit();
}

export function loadCached() {
  try {
    store.calendars = JSON.parse(localStorage.getItem('cache.calendars') || '[]');
    store.todos = JSON.parse(localStorage.getItem('cache.todos') || '[]');
    store.inbox = JSON.parse(localStorage.getItem('cache.inbox') || '[]');
  } catch { /* ignore */ }
}

export async function refreshAll() {
  await Promise.all([loadCalendars(), loadTodos(), loadInbox().catch(() => {})]);
  store.fc?.refetchEvents();
}

let pendingMutations = 0;
export const hasPendingMutations = () => pendingMutations > 0;

function sortTodos(list: Todo[]) {
  list.sort((a, b) =>
    Number(a.done) - Number(b.done)
    || (a.due ? 0 : 1) - (b.due ? 0 : 1)
    || (a.due || '').localeCompare(b.due || '')
    || a.sort - b.sort);
}

/** Optimistically toggles a to-do checkbox in 0 ms, syncs via PATCH, and rolls back on failure. */
export async function toggleTodo(id: string): Promise<void> {
  const idx = store.todos.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const prev = store.todos.slice();
  const cur = store.todos[idx];
  const done = !cur.done;
  const now = new Date().toISOString();
  store.todos[idx] = { ...cur, done, completedAt: done ? now : null, updatedAt: now };
  sortTodos(store.todos);
  localStorage.setItem('cache.todos', JSON.stringify(store.todos));
  emit();
  store.fc?.getEventSourceById('todos')?.refetch();

  pendingMutations++;
  try {
    const saved = await api<Todo>('PATCH', `/api/todos/${id}`, { done });
    const i = store.todos.findIndex((x) => x.id === id);
    if (i >= 0) {
      const changed = store.todos[i].done !== saved.done;
      store.todos[i] = saved;
      localStorage.setItem('cache.todos', JSON.stringify(store.todos));
      if (changed) {
        sortTodos(store.todos);
        emit();
        store.fc?.getEventSourceById('todos')?.refetch();
      }
    }
  } catch (e) {
    store.todos = prev;
    localStorage.setItem('cache.todos', JSON.stringify(store.todos));
    emit();
    store.fc?.getEventSourceById('todos')?.refetch();
    toast(e instanceof ApiError ? e.message : String(e), 'error', 6000);
  } finally {
    pendingMutations--;
  }
}

/** Optimistically toggles an Inbox item's done state in 0 ms, syncs via PATCH, and rolls back on failure. */
export async function toggleInbox(id: string): Promise<void> {
  const idx = store.inbox.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const prev = store.inbox.slice();
  const cur = store.inbox[idx];
  const done = !cur.done;
  const now = new Date().toISOString();
  store.inbox[idx] = { ...cur, done, doneAt: done ? now : null, updatedAt: now };
  localStorage.setItem('cache.inbox', JSON.stringify(store.inbox));
  emit();

  pendingMutations++;
  try {
    const saved = await api<InboxItem>('PATCH', `/api/inbox/${id}`, { done });
    const i = store.inbox.findIndex((x) => x.id === id);
    if (i >= 0) {
      const changed = store.inbox[i].done !== saved.done || store.inbox[i].text !== saved.text;
      store.inbox[i] = saved;
      localStorage.setItem('cache.inbox', JSON.stringify(store.inbox));
      if (changed) emit();
    }
  } catch (e) {
    store.inbox = prev;
    localStorage.setItem('cache.inbox', JSON.stringify(store.inbox));
    emit();
    toast(e instanceof ApiError ? e.message : String(e), 'error', 6000);
  } finally {
    pendingMutations--;
  }
}

/** Run a mutation, report errors, then refresh. */
export async function mutate<T>(fn: () => Promise<T>, refresh: 'events' | 'todos' | 'inbox' | 'all' | 'none' = 'events'): Promise<T | undefined> {
  try {
    const r = await fn();
    if (refresh === 'events') store.fc?.getEventSourceById('events')?.refetch();
    else if (refresh === 'todos') await loadTodos();
    else if (refresh === 'inbox') await loadInbox();
    else if (refresh === 'all') await refreshAll();
    return r;
  } catch (e) {
    toast(e instanceof ApiError ? e.message : String(e), 'error', 6000);
    return undefined;
  }
}
