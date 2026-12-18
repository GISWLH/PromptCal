// Keeps the PromptCal Inbox and an Obsidian note in two-way sync (runs on the desktop, which can see the vault).
import { api, inTauri, deviceId, vaultRead, vaultWrite, obsidianVaults, type InboxItem } from './api';
import { store, loadInbox, onStore } from './store';
import { lang } from './i18n';
import { planSync, finishSync, snapshotOf, attachIds, NEW_NOTE, type Snapshot, type Op } from './obsidian-merge';

export const obsPrefs = {
  get enabled() { return localStorage.getItem('pc.obs.on') !== '0'; },
  get vault() { return localStorage.getItem('pc.obs.vault') || ''; },
  get file() { return localStorage.getItem('pc.obs.file') || '00 - Inbox.md'; },
};

export const obsStatus = { lastSync: '', owner: true, holder: '', error: '' };
const statusListeners = new Set<() => void>();
export const onObsStatus = (fn: () => void) => statusListeners.add(fn);
const setStatus = (p: Partial<typeof obsStatus>) => { Object.assign(obsStatus, p); statusListeners.forEach((f) => f()); };

const snapKey = () => `pc.obs.snap:${obsPrefs.vault}|${obsPrefs.file}`;
const loadSnap = (): Snapshot => { try { return JSON.parse(localStorage.getItem(snapKey()) || '{}'); } catch { return {}; } };
const saveSnap = (s: Snapshot) => localStorage.setItem(snapKey(), JSON.stringify(s));

let running = false;
let again = false;

export async function syncObsidian(): Promise<void> {
  if (!inTauri || !obsPrefs.enabled || !obsPrefs.vault) return;
  if (running) { again = true; return; }
  running = true;
  try {
    const lease = await api<{ owner: boolean; holder: string }>('POST', '/api/obsidian/lease', { device: deviceId() });
    setStatus({ owner: lease.owner, holder: lease.holder });
    if (!lease.owner) return;

    const { vault, file } = obsPrefs;
    let before = await vaultRead(vault, file);
    let content = before ?? NEW_NOTE;
    let server = await api<InboxItem[]>('GET', '/api/inbox');
    let snap = loadSnap();
    let changedServer = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      const eol = content.includes('\r\n') ? '\r\n' : '\n';
      const plan = planSync(content, server, snap);
      let items = server;
      let created: Record<string, string> = {};
      if (plan.ops.length) {
        const r = await api<{ created: Record<string, string>; items: InboxItem[] }>('POST', '/api/inbox/batch', { ops: plan.ops as Op[], lang });
        items = r.items;
        created = r.created;
        changedServer = true;
      }
      const next = finishSync(plan, created, eol);
      const now = await vaultRead(vault, file);
      if (now === before) {
        if (next !== before) await vaultWrite(vault, file, next);
        saveSnap(snapshotOf(items));
        if (changedServer) await loadInbox();
        setStatus({ lastSync: new Date().toISOString(), error: '' });
        return;
      }
      // Edited in Obsidian while we were talking to the server: re-plan on the fresh note against the new server state.
      before = now;
      content = attachIds(now ?? NEW_NOTE, plan, created);
      server = items;
      snap = snapshotOf(items);
      saveSnap(snap);
    }
    if (changedServer) await loadInbox();
    again = true;
  } catch (e) {
    setStatus({ error: String((e as Error)?.message ?? e) });
  } finally {
    running = false;
    if (again) { again = false; setTimeout(() => void syncObsidian(), 1500); }
  }
}

/** Picks the vault from Obsidian's own config the first time. */
export async function detectVault(): Promise<string> {
  if (obsPrefs.vault) return obsPrefs.vault;
  const v = (await obsidianVaults().catch(() => []))[0] || '';
  if (v) localStorage.setItem('pc.obs.vault', v);
  return v;
}

export function startObsidianSync() {
  if (!inTauri) return;
  void detectVault().then(() => void syncObsidian());
  setInterval(() => void syncObsidian(), 15000);
  window.addEventListener('focus', () => void syncObsidian());
  // Push app-side changes to the note shortly after they happen.
  let last = '';
  let timer: ReturnType<typeof setTimeout> | undefined;
  onStore(() => {
    const sig = JSON.stringify(store.inbox.map((x) => [x.id, x.text, x.done]));
    if (sig === last) return;
    last = sig;
    clearTimeout(timer);
    timer = setTimeout(() => void syncObsidian(), 800);
  });
}
