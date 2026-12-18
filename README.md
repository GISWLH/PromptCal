# PromptCal

A lightweight personal calendar that lives on the Windows desktop, with an AI agent chat box and two-way Google Calendar sync.

```
desktop/   Tauri 2 app (Rust + TypeScript + FullCalendar) — frameless, semi-transparent desktop widget
server/    Node 24 service (zero npm dependencies; node:sqlite) — REST API, AI agent, Google sync, ICS feed
```

## Features

- **Desktop widget**: frameless and translucent with adjustable opacity, light and dark themes. The window can sit on the desktop (behind other windows), behave as a normal window, or stay always on top. It has a tray icon, can launch at startup, and remembers its size and position.
- **Calendar**: month, week, day, agenda and year views. Click or drag a range to create an event, drag to move, resize to change duration. Events can be all-day, recurring (daily, weekly, monthly or yearly), colored, and assigned to one of several calendars.
- **To-dos**: a sidebar grouped into overdue, today, upcoming and no date. Check items off and give them a priority. Drag a to-do onto the calendar to schedule it; to-dos with a due date appear on the calendar with a checkbox.
- **Inbox**: a separate pane (left) for uncommitted thoughts, articles and links to process later. Enter captures a line, double-click edits, links open in the browser. Drag an item onto the calendar (or use →) to turn it into a to-do.
- **Obsidian**: the Inbox stays in two-way sync with a note in your vault (default `00 - Inbox.md`). Each item is a task line ending in a hidden `%%pc:id%%` marker; add, edit, check off or delete lines in either place. Conflicts favour the note. Only one device writes the note at a time (server lease, automatic failover after 2 minutes). Configure under **Settings → Obsidian** (the vault is detected from Obsidian's own config).
- **AI agent** (bottom chat box): any OpenAI-compatible endpoint with tool calling (DeepSeek, OpenAI, OpenRouter, NewAPI). It can list, search, create, update and delete events and to-dos, and find free time. Relative dates are resolved in your timezone. The API key is stored only on the server.
- **Sync**: two-way Google Calendar sync. It's incremental (sync tokens), covers all your Google calendars, handles recurring events, and resolves conflicts by keeping the newer edit. There's also a read-only ICS feed.
- Keyboard: `n` new event · `t` today · `←/→` navigate · `1`–`5` switch view · `Ctrl/⌘+K` or `k` search & commands · `i` Inbox · `l` to-dos · `f` focus mode · `/` focus the AI box · `?` all shortcuts.

### Look & feel (0.4 "Line & Layer")

- **Art direction**: the widget is a sheet of paper with torn, wandering edges, outlined by a double hand-drawn ink line, with a small sun peeking out from behind it and soft riso shapes layered (multiply) on the paper. Serif display numerals (Instrument Serif, bundled locally), a pen circle around today, a highlighter mark on the active view, riso event chips with a misregistered offset print.
- **Backdrop that survives loud wallpapers**: the paper is fairly opaque by default (Settings → Appearance → *Paper opacity*), with paper grain and fibres. *Glass* (translucent) and *Bare* (old floating look) are still available.
- **Motion**: living contour lines (WebGL) that bend around the pointer and ripple when you click, drifting ink particles, parallax between the paper layers, ink ripples on click, a tear-off page turn when you change month/week (View Transitions), confetti when you tick off a to-do, staggered title reveals. *Motion: Full / Calm / Off* (defaults to Calm when the OS asks for reduced motion). It throttles itself: ~30 fps while you use it, a slow ambient tick when idle, a full stop after 3 idle minutes or when hidden.
- **Palettes**: Riso, Bauhaus, Matisse, Pastel, Ink & seal — each in light and dark. *Reshuffle artwork* picks a new composition.
- **New tools**: a command palette (search events across ±1 year, to-dos and the Inbox, jump to a date such as `2027-01-05`, `1/5`, `3月`, `明天`, `+10`, run any command, or hand the text to the AI); hover cards with an event's time, place, calendar and notes; a *now* chip in the top bar (a ring that fills as the day passes, plus what's on now / next — click to open it); focus mode; week start (Mon/Sun) and week numbers.

## Server (self-hosted)

```bash
bash server/deploy/deploy.sh <ssh-host> <public-ip> 8790   # idempotent; also used for updates
```

To run it with no arguments, put `SSH_HOST` and `PUBLIC_HOST` in `server/deploy/.env` (git-ignored).

The installer sets up:
- A `promptcal` system user and systemd unit `promptcal.service` (sandboxed, auto-restart).
- Code in `/opt/promptcal`, data in `/var/lib/promptcal` (SQLite, with a daily backup in `backups/` kept for 14 days), and secrets in `/etc/promptcal/env`.
- HTTPS on port 8790, using a **private CA** generated on the server (`/etc/promptcal/ca.crt`). The desktop app pins this CA and trusts no public CAs. Every API call needs the bearer token.
- A UFW rule allowing `8790/tcp`.

The deploy script writes `deploy-out/connection.json` (server URL, token and CA). It is git-ignored; keep it private. Import it in the app under **Settings → Server**, or copy it to `%APPDATA%\app.promptcal.desktop\connection.json`.

Logs: `ssh <ssh-host> journalctl -u promptcal -f`

Local development: create `server/.env` with `API_TOKEN=...` (and optionally `LLM_*`), then `npm run dev` (HTTP on 8790). Run the tests with `npm test`; the sync engine is tested against a mock Google API.

## Desktop

```bash
cd desktop
npm install
npm run tauri dev      # development
npm run tauri build    # -> src-tauri/target/release/bundle/nsis/PromptCal_*_x64-setup.exe
```

**macOS (Apple Silicon)** is built by GitHub Actions (`.github/workflows/build.yml`, `macos-14` runner): push a tag `vX.Y.Z` to publish a release with the `.dmg` and the Windows installer, or run the workflow manually and download the artifacts. The app is ad-hoc signed, so the first launch needs right-click → Open (or `xattr -dr com.apple.quarantine /Applications/PromptCal.app`). Import the same `connection.json` on every device; all devices share the server, so events, to-dos and the Inbox stay in sync.

## AI assistant

Open **Settings → AI assistant** and fill in the base URL (e.g. `https://api.deepseek.com`), the API key and the model (`deepseek-chat`, `deepseek-v4-flash`, …), then click Test. Example requests:

- "明天下午3点和老王开会一小时，在302会议室"
- "把下周的健身全部推迟一小时"
- "What's on Friday? Find me two free hours next week."
- "添加待办：周五前提交报告"

## Google Calendar sync (one-time setup)

1. Go to <https://console.cloud.google.com/>, create a project, and enable the **Google Calendar API**.
2. Under **APIs & Services → OAuth consent screen**, choose External and add yourself as a **test user**. Publishing the app ("In production") keeps refresh tokens from expiring after 7 days.
3. Under **Credentials → Create credentials → OAuth client ID**, choose application type **Desktop app**.
4. In PromptCal, open **Settings → Sync**, paste the client ID and secret, save, then click **Connect Google account**. Your browser opens; approve access.

When you first connect, your local "My Calendar" is linked to your Google primary calendar and its existing events are uploaded. Your other Google calendars are added automatically; read-only ones (such as holidays) are shown but can't be edited. Sync runs every 2 minutes and a few seconds after any change.

## Samsung Calendar

Samsung Calendar shows Google calendars natively and two-way. On the phone, open **Settings → Accounts → add your Google account → enable Calendar sync**. In Samsung Calendar, go to **☰ → Manage calendars** and turn on the Google calendars. Changes made on the phone reach Google, and from there PromptCal, on the next sync.

If you don't want to use Google, the **ICS feed** (Settings → Sync) is a read-only subscription URL that any calendar app can subscribe to.
