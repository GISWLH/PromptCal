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
