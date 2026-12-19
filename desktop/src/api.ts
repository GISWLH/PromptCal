// All server calls go through the Rust side (pinned TLS + token). In a plain browser (UI development),
// fall back to fetch() with settings from localStorage.
import { invoke } from '@tauri-apps/api/core';

export const inTauri = '__TAURI_INTERNALS__' in window;

// Browser-only development convenience: ?dev_token=...&lang=zh
if (!inTauri && import.meta.env.DEV) {
  const q = new URLSearchParams(location.search);
  if (q.get('dev_token')) localStorage.setItem('dev.token', q.get('dev_token')!);
  if (q.get('lang')) localStorage.setItem('pc.lang', q.get('lang')!);
  if (q.get('theme')) localStorage.setItem('pc.theme', q.get('theme')!);
  if (q.get('view')) localStorage.setItem('pc.view', q.get('view')!);
  if (q.get('veil')) localStorage.setItem('pc.paper', q.get('veil')!);
  for (const k of ['palette', 'motion', 'backdrop']) if (q.get(k)) localStorage.setItem(`pc.${k}`, q.get(k)!);
  // Simulated desktop wallpaper for screenshots: ?bg=<css background>
  if (q.get('bg')) document.documentElement.style.background = q.get('bg')!;
}

export interface CalEvent {
  id: string; calendarId: string; title: string; description: string; location: string;
  start: string; end: string; allDay: boolean; color: string | null; recurrence: string | null;
  seriesId: string | null; recurringEventId: string | null; googleId: string | null; updatedAt: string;
}
export interface Calendar {
  id: string; name: string; color: string; visible: boolean; isDefault: boolean;
  googleId: string | null; readonly: boolean; syncEnabled: boolean;
}
export interface Todo {
  id: string; title: string; notes: string; due: string | null; dueAllDay: boolean; done: boolean;
  priority: number; sort: number; completedAt: string | null; updatedAt: string;
}
/** Link-summary state of an Inbox item (server 0.5+). */
export interface InboxMeta {
  digest?: 'pending' | 'done' | 'failed';
  kind?: 'link' | 'image';
  url?: string; skill?: string; points?: string[]; error?: string; hint?: string; lang?: string; at?: string;
}
export interface InboxItem { id: string; text: string; done: boolean; sort: number; createdAt: string; updatedAt: string; doneAt: string | null; meta?: InboxMeta }
type L10n = { en: string; zh: string };
export interface SkillInfo {
  id: string; name: L10n; desc: L10n; login: 'none' | 'optional' | 'required'; cookieHelp: L10n | null;
  enabled: boolean; hasCookie: boolean; cookieHint: string;
}
export interface SkillsState { autoSummarize: boolean; skills: SkillInfo[] }
export interface ReadPreview { skill: string; title: string; author: string | null; site: string | null; published: string | null; chars: number; excerpt: string }
export interface Settings {
  timezone: string;
  llm: { baseUrl: string; model: string; visionModel?: string; hasKey: boolean; keyHint: string };
  google: { configured: boolean; clientId: string; connected: boolean; email: string | null; lastSync: string | null; lastError: string | null };
  icsPath: string | null;
}

export class ApiError extends Error {
  kind: 'config' | 'network' | 'http';
  constructor(kind: 'config' | 'network' | 'http', msg: string) {
    super(msg);
    this.kind = kind;
  }
}

function classify(e: unknown): ApiError {
  const s = String((e as any)?.message ?? e);
  if (s === 'NOT_CONFIGURED') return new ApiError('config', 'Server connection is not configured');
  if (s.startsWith('NETWORK:')) return new ApiError('network', s.slice(9));
  return new ApiError('http', s.replace(/^HTTP \d+: /, ''));
}

export async function api<T = any>(method: string, path: string, body?: unknown): Promise<T> {
  if (inTauri) {
    try {
      return (await invoke('api', { method, path, body: body ?? null })) as T;
    } catch (e) {
      throw classify(e);
    }
  }
  const url = localStorage.getItem('dev.serverUrl') || 'http://127.0.0.1:8790';
  const token = localStorage.getItem('dev.token') || '';
  if (!token) throw new ApiError('config', 'Server connection is not configured');
  let res: Response;
  try {
    res = await fetch(url + path, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (e) {
    throw new ApiError('network', String(e));
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError('http', data.error || res.statusText);
  return data as T;
}

export async function getConnection(): Promise<{ serverUrl: string; hasToken: boolean; hasCa: boolean }> {
  if (inTauri) return invoke('get_connection');
  return { serverUrl: localStorage.getItem('dev.serverUrl') || '', hasToken: !!localStorage.getItem('dev.token'), hasCa: false };
}

export async function saveConnection(serverUrl: string, token?: string, caPem?: string) {
  if (inTauri) return invoke('save_connection', { serverUrl, token: token || null, caPem: caPem ?? null });
  localStorage.setItem('dev.serverUrl', serverUrl);
  if (token) localStorage.setItem('dev.token', token);
}

export const googleConnect = (): Promise<{ ok: boolean; email: string | null }> => invoke('google_connect');
export const setLayer = (mode: string) => (inTauri ? invoke('set_layer', { mode }) : Promise.resolve());
export const setSkipTaskbar = (skip: boolean) => (inTauri ? invoke('set_skip_taskbar', { skip }) : Promise.resolve());
export const quitApp = () => (inTauri ? invoke('quit') : Promise.resolve());
/** Opens http(s) links in the system browser (the webview must never navigate away). */
export const openUrl = (url: string) => (inTauri ? invoke('open_url', { url }) : Promise.resolve(void window.open(url, '_blank')));
export const readClipboardImages = (): Promise<string[]> =>
  (inTauri ? invoke<string[]>('read_clipboard_images') : Promise.resolve([]));
export const platform = (): Promise<string> => (inTauri ? invoke('platform') : Promise.resolve('web'));
/** Obsidian vault access, limited by the Rust side to .md files inside a folder that contains .obsidian/. */
export const obsidianVaults = (): Promise<string[]> => (inTauri ? invoke('obsidian_vaults') : Promise.resolve([]));
export const vaultRead = (vault: string, file: string): Promise<string | null> => invoke('vault_read', { vault, file });
export const vaultWrite = (vault: string, file: string, content: string): Promise<void> => invoke('vault_write', { vault, file, content });
export const deviceId = (): string => {
  let id = localStorage.getItem('pc.device');
  if (!id) { id = `${navigator.platform || 'dev'}-${Math.random().toString(36).slice(2, 10)}`; localStorage.setItem('pc.device', id); }
  return id;
};
