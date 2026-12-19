import { enable as enableAutostart, disable as disableAutostart, isEnabled as autostartEnabled } from '@tauri-apps/plugin-autostart';
import { api, getConnection, saveConnection, googleConnect, setLayer, setSkipTaskbar, inTauri, type Settings, type SkillsState, type SkillInfo, type ReadPreview, ApiError } from './api';
import { t, lang } from './i18n';
import { store, refreshAll, mutate } from './store';
import { h, modal, toast, icon } from './ui';
import { TZ, DEFAULT_TZ } from './tz';
import { obsPrefs, obsStatus, onObsStatus, syncObsidian, detectVault } from './obsidian';
import { obsidianVaults } from './api';
import { prefs, applyAppearance, setPref, PALETTES } from './prefs';
import { art } from './art';

export { prefs, applyAppearance };

export async function applyWindowPrefs() {
  await setLayer(prefs.layer).catch(() => {});
  await setSkipTaskbar(!prefs.taskbar).catch(() => {});
}

const errMsg = (e: unknown) => (e instanceof ApiError ? e.message : String(e));
const field = (label: string, ...c: (Node | string | null)[]) => h('label', { class: 'field' }, h('span', {}, label), ...c);
const status = () => h('span', { class: 'status-line muted' });

function connectionTab(): HTMLElement {
  const url = h('input', { class: 'input', placeholder: 'https://your-server:8790' });
  const token = h('input', { class: 'input', type: 'password', placeholder: '••••••••' });
  const ca = h('textarea', { class: 'input mono', rows: 4, placeholder: '-----BEGIN CERTIFICATE-----' });
  const bundle = h('textarea', { class: 'input mono', rows: 2, placeholder: '{"serverUrl": "...", "token": "...", "caPem": "..."}' });
  const st = status();
  void getConnection().then((c) => { url.value = c.serverUrl; if (c.hasToken) token.placeholder = '•••••••• (saved)'; if (c.hasCa) ca.placeholder = '(saved — paste to replace)'; });
  const test = async () => {
    try { await api('GET', '/api/version'); st.textContent = '✓ ' + t.connected; st.className = 'status-line ok'; await refreshAll(); }
    catch (e) { st.textContent = '✗ ' + errMsg(e); st.className = 'status-line err'; }
  };
  const save = async () => {
    try {
      if (bundle.value.trim()) {
        const b = JSON.parse(bundle.value);
        await saveConnection(b.serverUrl, b.token, b.caPem ?? '');
        bundle.value = '';
      } else {
        await saveConnection(url.value.trim(), token.value.trim() || undefined, ca.value.trim() ? ca.value : undefined);
      }
      toast(t.saved);
      await test();
    } catch (e) { st.textContent = '✗ ' + errMsg(e); st.className = 'status-line err'; }
  };
  return h('div', { class: 'tab-body' },
    field(t.importBundle, bundle),
    h('div', { class: 'divider' }),
    field(t.serverUrl, url), field(t.token, token), field(t.caPem, ca),
    h('div', { class: 'row gap' }, h('button', { class: 'btn primary', onclick: save }, t.save), h('button', { class: 'btn ghost', onclick: test }, t.test), st));
}

function aiTab(s: Settings | null): HTMLElement {
  const base = h('input', { class: 'input', value: s?.llm.baseUrl || 'https://api.deepseek.com', list: 'llm-bases' });
  const key = h('input', { class: 'input', type: 'password', placeholder: s?.llm.hasKey ? `${s.llm.keyHint} — ${t.keyKeep}` : 'sk-...' });
  const model = h('input', { class: 'input', value: s?.llm.model || 'deepseek-chat', list: 'llm-models' });
  const visionModel = h('input', { class: 'input', value: s?.llm.visionModel || '', placeholder: t.visionModelPh, list: 'llm-vision-models' });
  const st = status();
  const save = async () => {
    await mutate(() => api('PUT', '/api/settings', { llm: { baseUrl: base.value, model: model.value, visionModel: visionModel.value.trim(), apiKey: key.value } }), 'none');
    key.value = '';
    toast(t.saved);
  };
  const test = async () => {
    await save();
    st.textContent = '…';
    try { const r = await api('POST', '/api/agent/test'); st.textContent = `✓ ${r.model}: ${r.reply}`; st.className = 'status-line ok'; }
    catch (e) { st.textContent = '✗ ' + errMsg(e); st.className = 'status-line err'; }
  };
  return h('div', { class: 'tab-body' },
    h('datalist', { id: 'llm-bases' }, ...['https://api.deepseek.com', 'https://api.openai.com/v1', 'https://openrouter.ai/api/v1'].map((v) => h('option', { value: v }))),
    h('datalist', { id: 'llm-models' }, ...['deepseek-chat', 'deepseek-reasoner', 'deepseek-v4-flash', 'deepseek-v4-pro'].map((v) => h('option', { value: v }))),
    h('datalist', { id: 'llm-vision-models' }, ...['claude-sonnet-4-6', 'gemini-3.8-flash', 'gpt-5.4'].map((v) => h('option', { value: v }))),
    field(t.baseUrl, base), field(t.apiKey, key), field(t.model, model), field(t.visionModel, visionModel),
    h('div', { class: 'row gap' }, h('button', { class: 'btn primary', onclick: save }, t.save), h('button', { class: 'btn ghost', onclick: test }, t.test), st));
}

/** Settings → Skills: which sites the AI can read, login cookies for the walled ones, and a link tester. */
function skillsTab(): HTMLElement {
  const body = h('div', { class: 'tab-body' }, h('p', { class: 'muted small' }, t.skillsIntro));
  const put = async (patch: unknown) => {
    const r = await mutate(() => api<SkillsState>('PUT', '/api/skills', patch), 'none');
    if (r) { toast(t.saved); render(r); }
  };

  const card = (k: SkillInfo) => {
    const chip = !k.enabled ? h('span', { class: 'chip' }, t.skillOff)
      : k.hasCookie ? h('span', { class: 'chip ok' }, icon('check', 11), t.skillCookieSaved)
        : k.login === 'required' ? h('span', { class: 'chip warn' }, t.skillLimited)
          : h('span', { class: 'chip ok' }, icon('check', 11), t.skillReady);
    const on = h('input', { type: 'checkbox', checked: k.enabled, onchange: (e: Event) => void put({ skills: { [k.id]: { enabled: (e.target as HTMLInputElement).checked } } }) });
    let cookieBox: HTMLElement | null = null;
    if (k.login !== 'none') {
      const inp = h('input', { class: 'input mono', type: 'password', autocomplete: 'off', placeholder: k.hasCookie ? t.cookieSavedPh.replace('{n}', k.cookieHint) : t.cookiePh });
      cookieBox = h('div', { class: 'skill-cookie' },
        h('div', { class: 'row gap' }, inp,
          h('button', { class: 'btn small', onclick: () => { if (inp.value.trim()) void put({ skills: { [k.id]: { cookie: inp.value } } }); } }, t.save),
          k.hasCookie ? h('button', { class: 'btn ghost small danger', onclick: () => void put({ skills: { [k.id]: { cookie: '' } } }) }, t.clearCookie) : null),
        k.cookieHelp ? h('details', {}, h('summary', {}, t.howToCookie), h('p', {}, k.cookieHelp[lang]), h('p', { class: 'muted' }, t.cookieNote)) : null);
    }
    return h('div', { class: `skill-card ${k.enabled ? '' : 'off'}` },
      h('div', { class: 'skill-head' }, h('b', { class: 'skill-name' }, k.name[lang]), chip, h('span', { class: 'spacer' }), h('label', { class: 'check' }, on)),
      h('div', { class: 'muted small' }, k.desc[lang]),
      cookieBox);
  };

  const url = h('input', { class: 'input grow', placeholder: t.tryLinkPh });
  const result = h('div', { class: 'read-result', hidden: true });
  const tryRead = async () => {
    const u = url.value.trim();
    if (!u) return;
    result.hidden = false;
    result.className = 'read-result';
    result.replaceChildren(h('span', { class: 'spin' }), ` ${t.reading}`);
    try {
      const r = await api<ReadPreview>('POST', '/api/skills/read', { url: u });
      result.replaceChildren(
        h('div', { class: 'rr-title' }, r.title || '—'),
        h('div', { class: 'muted' }, [r.site, r.author, r.published, t.readChars.replace('{n}', String(r.chars))].filter(Boolean).join(' · ')),
        h('div', { class: 'rr-excerpt' }, r.excerpt.replace(/^## /gm, '')));
    } catch (e) {
      result.className = 'read-result err';
      result.replaceChildren(`✗ ${errMsg(e)}`);
    }
  };
  url.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); void tryRead(); } });
  const tester = h('div', { class: 'field skill-try' }, h('span', {}, t.tryLink),
    h('div', { class: 'row gap' }, url, h('button', { class: 'btn ghost', onclick: () => void tryRead() }, icon('book', 14), t.read)), result);

  const list = h('div', { class: 'skill-list' });
  const top = h('div', { class: 'skill-top' });
  const render = (st: SkillsState) => {
    top.replaceChildren(
      h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: st.autoSummarize, onchange: (e: Event) => void put({ autoSummarize: (e.target as HTMLInputElement).checked }) }), t.autoSummarize),
      h('p', { class: 'muted small' }, t.autoSummarizeHelp));
    list.replaceChildren(...st.skills.map(card));
  };
  body.append(top, h('div', { class: 'sec-title' }, t.skillReaders), list, tester);
  void api<SkillsState>('GET', '/api/skills').then(render).catch((e) => {
    top.replaceChildren(h('p', { class: 'status-line err' }, e instanceof ApiError && /not found/i.test(e.message) ? t.skillsOldServer : `✗ ${errMsg(e)}`));
  });
  return body;
}

function googleTab(s: Settings | null, rerender: () => void): HTMLElement {
  const g = s?.google;
  const cid = h('input', { class: 'input', value: g?.clientId || '', placeholder: 'xxxx.apps.googleusercontent.com' });
  const secret = h('input', { class: 'input', type: 'password', placeholder: g?.configured ? '•••••••• (saved)' : 'GOCSPX-...' });
  const st = status();
  const saveCreds = async () => {
    await mutate(() => api('PUT', '/api/settings', { google: { clientId: cid.value, clientSecret: secret.value } }), 'none');
    toast(t.saved);
    rerender();
  };
  const connect = async () => {
    st.textContent = '… browser';
    try { const r = await googleConnect(); toast(`${t.connected}: ${r.email || ''}`); await refreshAll(); rerender(); }
    catch (e) { st.textContent = '✗ ' + errMsg(e); st.className = 'status-line err'; }
  };
  const syncNow = async () => {
    st.textContent = '…';
    try { await api('POST', '/api/sync'); st.textContent = '✓'; st.className = 'status-line ok'; await refreshAll(); rerender(); }
    catch (e) { st.textContent = '✗ ' + errMsg(e); st.className = 'status-line err'; }
  };
  const icsUrl = s?.icsPath ? `${localStorage.getItem('pc.serverUrlHint') || ''}${s.icsPath}` : null;

  return h('div', { class: 'tab-body' },
    h('p', { class: 'muted small' }, t.googleHelp),
    field(t.googleClientId, cid), field(t.googleClientSecret, secret),
    h('div', { class: 'row gap' },
      h('button', { class: 'btn ghost', onclick: saveCreds }, t.save),
      g?.connected
        ? h('button', { class: 'btn ghost danger', onclick: async () => { await mutate(() => api('POST', '/api/google/disconnect'), 'none'); rerender(); } }, t.disconnect)
        : h('button', { class: 'btn primary', disabled: !g?.configured || !inTauri, onclick: connect }, t.connectGoogle),
      g?.connected ? h('button', { class: 'btn primary', onclick: syncNow }, icon('sync', 14), t.syncNow) : null,
      st),
    h('div', { class: 'kv' },
      h('span', {}, 'Google'), h('b', { class: g?.connected ? 'ok' : '' }, g?.connected ? `${t.connected} · ${g.email || ''}` : t.notConnected),
      h('span', {}, t.lastSync), h('span', {}, g?.lastSync ? new Date(g.lastSync).toLocaleString() : '—'),
      g?.lastError ? h('span', {}, '⚠') : null, g?.lastError ? h('span', { class: 'err' }, g.lastError) : null),
    g?.connected ? h('div', { class: 'sync-cals' },
      h('div', { class: 'group-label' }, t.syncedCalendars),
      ...store.calendars.filter((c) => c.googleId).map((c) =>
        h('div', { class: 'sync-cal' },
          h('span', { class: 'dot', style: { background: c.color } }), h('span', { class: 'grow' }, c.name, c.readonly ? h('span', { class: 'muted tiny' }, ` · ${t.readOnly}`) : null),
          h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: c.syncEnabled, onchange: (e: Event) => mutate(() => api('PATCH', `/api/calendars/${c.id}`, { syncEnabled: (e.target as HTMLInputElement).checked }), 'all') }), t.sync)))) : null,
    s?.icsPath ? h('div', { class: 'field' }, h('span', {}, t.icsFeed),
      h('div', { class: 'row gap' }, h('code', { class: 'ics grow' }, icsUrl || s.icsPath),
        h('button', { class: 'btn ghost small', onclick: () => { void navigator.clipboard.writeText(icsUrl || s.icsPath!); toast(t.copied); } }, t.copy))) : null,
  );
}

/** A row of pill buttons; the chosen one gets an ink highlight. */
function segPick(cur: string, opts: [string, string][], onPick: (v: string) => void) {
  const wrap = h('div', { class: 'seg-pick' });
  const render = (v: string) => wrap.replaceChildren(...opts.map(([k, l]) =>
    h('button', { type: 'button', class: k === v ? 'on' : '', onclick: () => { onPick(k); render(k); } }, l)));
  render(cur);
  return wrap;
}

const PALETTE_INK: Record<string, string[]> = {
  riso: ['#2b50ff', '#ff4f9a', '#ffc21a', '#00a88f'],
  bauhaus: ['#1f4fb4', '#e63a2e', '#f4c20d', '#1a1a1a'],
  matisse: ['#2342b0', '#ff6f59', '#3bb273', '#f2a93b'],
  pastel: ['#6d7cf0', '#f49fbc', '#9ad4b5', '#f6c89f'],
  ink: ['#2b2723', '#d23c2a', '#a39a8c', '#5e7d6b'],
};

function appearanceTab(): HTMLElement {
  const sel = (key: string, cur: string, opts: [string, string][], after?: () => void) =>
    h('select', { class: 'input', onchange: (e: Event) => { localStorage.setItem(key, (e.target as HTMLSelectElement).value); applyAppearance(); after?.(); } },
      ...opts.map(([v, l]) => h('option', { value: v, selected: v === cur }, l)));
  const opacity = h('input', { type: 'range', min: 0.3, max: 1, step: 0.01, value: prefs.opacity, class: 'range' });
  opacity.addEventListener('input', () => setPref('pc.paper', opacity.value));

  const palettes = h('div', { class: 'palette-pick' });
  const renderPalettes = () => palettes.replaceChildren(...PALETTES.map((p) =>
    h('button', { type: 'button', class: `pal-card ${prefs.palette === p ? 'on' : ''}`, onclick: () => { setPref('pc.palette', p); renderPalettes(); } },
      h('span', { class: 'pal-swatch' }, ...PALETTE_INK[p].map((c, i) => h('i', { style: { background: c, '--i': String(i) } as any }))),
      h('span', { class: 'pal-name' }, t.palettes[p]))));
  renderPalettes();

  const check = (key: string, on: boolean, label: string, after?: () => void) => h('label', { class: 'check' },
    h('input', { type: 'checkbox', checked: on, onchange: (e: Event) => { setPref(key, (e.target as HTMLInputElement).checked ? '1' : '0'); after?.(); } }), label);
  const zones: string[] = (Intl as any).supportedValuesOf?.('timeZone') || [DEFAULT_TZ];
  const offsetOf = (z: string) => new Intl.DateTimeFormat('en-US', { timeZone: z, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value.replace('GMT', 'UTC') || '';
  const tzSel = h('select', {
    class: 'input',
    onchange: async (e: Event) => {
      const v = (e.target as HTMLSelectElement).value;
      localStorage.setItem('pc.tz', v);
      await api('PUT', '/api/settings', { timezone: v }).catch(() => {});
      location.reload();
    },
  }, ...[DEFAULT_TZ, ...zones.filter((z) => z !== DEFAULT_TZ)].map((z) => h('option', { value: z, selected: z === TZ }, `${offsetOf(z) || 'UTC'}  ${z}`)));
  const taskbar = h('input', { type: 'checkbox', checked: prefs.taskbar, onchange: (e: Event) => { localStorage.setItem('pc.taskbar', (e.target as HTMLInputElement).checked ? '1' : '0'); void applyWindowPrefs(); } });
  const auto = h('input', { type: 'checkbox', disabled: !inTauri });
  if (inTauri) {
    void autostartEnabled().then((v) => (auto.checked = v)).catch(() => {});
    auto.addEventListener('change', () => void (auto.checked ? enableAutostart() : disableAutostart()).catch((e) => toast(String(e), 'error')));
  }
  return h('div', { class: 'tab-body' },
    h('div', { class: 'sec-title' }, t.artStyle),
    field(t.palette, palettes),
    field(t.backdrop, segPick(prefs.backdrop, [['paper', t.bdPaper], ['glass', t.bdGlass], ['bare', t.bdBare]], (v) => setPref('pc.backdrop', v))),
    field(t.paperOpacity, opacity),
    field(t.motion, segPick(prefs.motion, [['full', t.motionFull], ['calm', t.motionCalm], ['off', t.motionOff]], (v) => setPref('pc.motion', v))),
    h('div', { class: 'row gap wrap' },
      check('pc.particles', prefs.particles, t.particles),
      check('pc.contours', prefs.contours, t.contours),
      h('span', { class: 'spacer' }),
      h('button', { type: 'button', class: 'btn ghost small', onclick: () => art.reshuffle() }, icon('shuffle', 13), t.reshuffle)),
    h('div', { class: 'sec-title' }, t.display),
    field(t.theme, segPick(prefs.theme, [['auto', t.auto], ['light', t.light], ['dark', t.dark]], (v) => setPref('pc.theme', v))),
    h('div', { class: 'row gap' },
      h('label', { class: 'field grow' }, h('span', {}, t.weekStart), segPick(String(prefs.weekStart), [['1', t.monday], ['0', t.sunday]], (v) => { setPref('pc.weekStart', v); store.fc?.setOption('firstDay', Number(v)); }))),
    check('pc.weekNumbers', prefs.weekNumbers, t.weekNumbers, () => store.fc?.setOption('weekNumbers', prefs.weekNumbers)),
    field(t.timezone, tzSel),
    field(t.language, sel('pc.lang', localStorage.getItem('pc.lang') || 'auto', [['auto', t.auto], ['zh', '中文'], ['en', 'English']], () => location.reload())),
    h('div', { class: 'sec-title' }, t.windowSec),
    field(t.layer, sel('pc.layer', prefs.layer, [['bottom', t.layerBottom], ['normal', t.layerNormal], ['top', t.layerTop]], () => void applyWindowPrefs())),
    h('label', { class: 'check' }, taskbar, t.showTaskbar),
    h('label', { class: 'check' }, auto, t.autostart),
  );
}

function obsidianTab(): HTMLElement {
  const on = h('input', { type: 'checkbox', checked: obsPrefs.enabled, disabled: !inTauri });
  const vault = h('input', { class: 'input', value: obsPrefs.vault, list: 'obs-vaults', placeholder: 'D:\\…\\MyVault' });
  const file = h('input', { class: 'input', value: obsPrefs.file });
  const vaults = h('datalist', { id: 'obs-vaults' });
  void obsidianVaults().then((vs) => vaults.replaceChildren(...vs.map((v) => h('option', { value: v }))));
  if (!obsPrefs.vault) void detectVault().then((v) => { if (v) vault.value = v; });
  const st = status();
  const show = () => {
    if (obsStatus.error) { st.textContent = '✗ ' + obsStatus.error; st.className = 'status-line err'; }
    else if (!obsStatus.owner) { st.textContent = `${t.syncOwner} (${obsStatus.holder})`; st.className = 'status-line muted'; }
    else if (obsStatus.lastSync) { st.textContent = `✓ ${t.syncedAt} ${new Date(obsStatus.lastSync).toLocaleTimeString()}`; st.className = 'status-line ok'; }
  };
  onObsStatus(show);
  show();
  const save = () => {
    localStorage.setItem('pc.obs.on', on.checked ? '1' : '0');
    localStorage.setItem('pc.obs.vault', vault.value.trim());
    localStorage.setItem('pc.obs.file', file.value.trim() || '00 - Inbox.md');
    void syncObsidian();
  };
  return h('div', { class: 'tab-body' },
    vaults,
    h('label', { class: 'check' }, on, t.obsidianSync),
    field(t.vault, vault), field(t.inboxFile, file),
    h('div', { class: 'row gap' }, h('button', { class: 'btn primary', onclick: save }, t.save), h('button', { class: 'btn ghost', onclick: () => void syncObsidian() }, icon('sync', 14), t.syncNow), st));
}

export async function openSettings(tab: 'connection' | 'ai' | 'skills' | 'google' | 'obsidian' | 'appearance' = 'connection') {
  let s: Settings | null = null;
  try { s = await api<Settings>('GET', '/api/settings'); } catch { /* not connected yet */ }
  const conn = await getConnection();
  if (conn.serverUrl) localStorage.setItem('pc.serverUrlHint', conn.serverUrl.replace(/\/+$/, ''));
  const tabs: [typeof tab, string][] = [['connection', t.connection], ['ai', t.ai], ['skills', t.skills], ['google', t.google], ['obsidian', t.obsidian], ['appearance', t.appearance]];
  const body = h('div', { class: 'settings' });
  const nav = h('nav', { class: 'tabs' });
  const pane = h('div', { class: 'pane' });
  const show = async (k: typeof tab, reload = false) => {
    tab = k;
    if (reload) { try { s = await api<Settings>('GET', '/api/settings'); } catch { /* ignore */ } }
    nav.replaceChildren(...tabs.map(([key, label]) => h('button', { class: `tab ${key === tab ? 'active' : ''}`, onclick: () => void show(key) }, label)));
    pane.replaceChildren(
      k === 'connection' ? connectionTab() : k === 'ai' ? aiTab(s) : k === 'skills' ? skillsTab() : k === 'google' ? googleTab(s, () => void show('google', true)) : k === 'obsidian' ? obsidianTab() : appearanceTab(),
    );
  };
  body.append(nav, pane);
  void show(tab);
  modal(t.settings, body, [], 'wide');
}
