<p align="center">
  <img src=".github/assets/header.png" alt="PromptCal: a paper calendar for your desktop, one you can simply talk to." width="100%">
</p>

<p align="center">
  <a href="https://github.com/GISWLH/PromptCal/releases/latest"><img src="https://img.shields.io/badge/download-macOS%20%C2%B7%20Windows-1d1a17?style=for-the-badge&labelColor=ffc21a" alt="Download for macOS and Windows"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/v0.5-Skills-2b50ff?style=flat-square" alt="Version 0.5, Skills">
  <img src="https://img.shields.io/badge/Tauri-2-ffc21a?style=flat-square&logo=tauri&logoColor=1d1a17" alt="Tauri 2">
  <img src="https://img.shields.io/badge/server-Node%2024%2C%20zero%20deps-00a88f?style=flat-square&logo=nodedotjs&logoColor=white" alt="Node 24 server with zero dependencies">
  <img src="https://img.shields.io/badge/AI-any%20OpenAI--compatible%20model-ff4f9a?style=flat-square" alt="Works with any OpenAI-compatible model">
  <a href="https://github.com/GISWLH/PromptCal/stargazers"><img src="https://img.shields.io/github/stars/GISWLH/PromptCal?style=flat-square&color=1d1a17&label=stars" alt="GitHub stars"></a>
</p>

<p align="center">
  <a href="#what-it-does"><b>Features</b></a> &nbsp;·&nbsp;
  <a href="#install"><b>Install</b></a> &nbsp;·&nbsp;
  <a href="#talk-to-it"><b>AI assistant</b></a> &nbsp;·&nbsp;
  <a href="#skills-it-reads-your-links"><b>Skills</b></a> &nbsp;·&nbsp;
  <a href="#run-your-own-server"><b>Self-host</b></a> &nbsp;·&nbsp;
  <a href="#sync"><b>Sync</b></a> &nbsp;·&nbsp;
  <a href="#keyboard"><b>Keyboard</b></a> &nbsp;·&nbsp;
  <a href="README.zh-CN.md"><b>中文</b></a>
</p>

<br>

PromptCal is a calendar that lives **on** your desktop, drawn as a sheet of paper. The sheet has torn edges and a double ink outline, and a small sun peeks out from behind it. When you want something on it, type it the way you'd say it, for example `lunch w/ Mia fri 1pm`, and an AI agent puts it on the page.

Your events, to-dos and notes live on **your own server**, not in someone's cloud. PromptCal syncs both ways with Google Calendar and keeps its Inbox in step with a note in your Obsidian vault.

<p align="center">
  <img src=".github/assets/hero.webp" alt="PromptCal's week view floating on a desktop: the Inbox on the left, to-dos on the right, and the AI box at the bottom confirming a new lunch" width="100%">
</p>

## What it does

<table>
  <tr>
    <td width="33%" valign="top">
      <img src=".github/assets/spot-desk.png" width="84" alt=""><br>
      <b>Lives on your desktop</b><br>
      A frameless paper widget that sits behind your windows, floats on top, or behaves like a normal window. It has a tray icon, can launch at login, and remembers where you left it.
    </td>
    <td width="33%" valign="top">
      <img src=".github/assets/spot-talk.png" width="84" alt=""><br>
      <b>Just say it</b><br>
      Bring any OpenAI-compatible model that can call tools. It creates, moves and deletes events and to-dos, and finds free time. Dates like "next Friday" resolve in your timezone.
    </td>
    <td width="33%" valign="top">
      <img src=".github/assets/spot-sync.png" width="84" alt=""><br>
      <b>Two-way Google sync</b><br>
      Incremental, across all your Google calendars, recurring events included. When both sides change, the newer edit wins. A read-only ICS feed covers every other calendar app.
    </td>
  </tr>
  <tr>
    <td valign="top">
      <img src=".github/assets/spot-inbox.png" width="84" alt=""><br>
      <b>Inbox ↔ Obsidian</b><br>
      Catch thoughts and links in an Inbox that stays in two-way sync with a note in your vault. Drag an item onto the calendar and it becomes a to-do.
    </td>
    <td valign="top">
      <img src=".github/assets/spot-inks.png" width="84" alt=""><br>
      <b>Five inks, light and dark</b><br>
      Riso, Bauhaus, Matisse, Pastel, and Ink & seal. Living contour lines, ink ripples, and a tear-off page turn. Set motion to Calm or Off, and it follows your system's reduced-motion setting.
    </td>
    <td valign="top">
      <img src=".github/assets/spot-keys.png" width="84" alt=""><br>
      <b>Keyboard first</b><br>
      <kbd>⌘</kbd><kbd>K</kbd> searches events, to-dos and the Inbox. It also jumps to dates like <code>1/5</code>, <code>3月</code>, <code>明天</code> or <code>+10</code>, runs any command, or hands your text to the AI.
    </td>
  </tr>
</table>

### Five inks, light and dark

<p align="center">
  <img src=".github/assets/palettes.webp" alt="The same month in five palettes: Riso, Bauhaus, Matisse, Pastel, and Ink & seal" width="100%">
</p>

<p align="center">
  <img src=".github/assets/hero-dark.webp" alt="PromptCal in dark mode on a warm wallpaper" width="86%">
</p>

### One box for everything

<p align="center">
  <img src=".github/assets/command-palette.webp" alt="The command palette finding 'Lunch with Mia' and offering to ask the AI" width="72%">
</p>

<details>
<summary><b>Every feature, in detail</b></summary>
<br>

- **Desktop widget.** Frameless, with light and dark themes. The window can sit on the desktop behind other windows, act as a normal window, or stay on top. The paper is fairly opaque by default so loud wallpapers don't bleed through (Settings → Appearance → *Paper opacity*). *Glass* (translucent) and *Bare* (no paper) are there too.
- **Calendar.** Month, week, day, agenda and year views. Click or drag to create an event, drag to move it, resize to change its length. Events can be all-day or recurring (daily, weekly, monthly, yearly), colored, and put on any of several calendars.
- **To-dos.** A sidebar grouped into overdue, today, upcoming and no date, with priorities. Drag a to-do onto the calendar to schedule it; to-dos with a due date show on the calendar with a checkbox.
- **Inbox.** A pane for thoughts, articles and links to deal with later. <kbd>Enter</kbd> captures a line, double-click edits it, and links open in your browser. Drag an item onto the calendar, or press →, to turn it into a to-do.
- **Obsidian.** The Inbox stays in two-way sync with a note in your vault (`00 - Inbox.md` by default). Each item is a task line ending in a hidden `%%pc:id%%` marker, so you can add, edit, check off or delete lines in either place. When both sides change, the note wins. Only one device writes the note at a time (a server lease that fails over after 2 minutes). The vault is found from Obsidian's own config.
- **AI agent.** Any OpenAI-compatible endpoint with tool calling: DeepSeek, OpenAI, OpenRouter, NewAPI. It can list, search, create, update and delete events and to-dos, and find free time. The API key is stored only on your server.
- **Skills (link reading).** The AI reads the links you share: WeChat articles, Zhihu, Xiaohongshu, X posts and any public web page. It saves each one to the Inbox as `[concise title](link) — one-line gist` and replies with the key points. A bare link pasted into the Inbox, or written into the Obsidian note, is summarized the same way in the background. Hover over the line to see the key points.
- **Art direction.** A sheet of paper with torn, wandering edges and a double hand-drawn ink line. Riso shapes are layered on the paper and overprint each other. Serif numerals (Instrument Serif), a pen circle around today, a highlighter mark on the active view, and event chips printed slightly off-register.
- **Motion.** Contour lines (WebGL) that bend around the pointer and ripple when you click, drifting ink particles, parallax between the paper layers, a tear-off page turn when you change month or week, and confetti when you tick off a to-do. Choose *Full*, *Calm* or *Off*. The animation runs at about 30 fps while you use it and slows to an occasional tick when you don't. It stops after 3 idle minutes or when the window is hidden.
- **Small things.** Hover cards with an event's time, place, calendar and notes. A *now* chip in the top bar: a ring that fills as the day passes, plus what's on now and next. Focus mode, Monday or Sunday week start, and week numbers. *Reshuffle artwork* picks a new composition.

</details>

## Install

PromptCal is two parts: the desktop app and a small server it talks to. Your data lives on the server, so every device you connect sees the same calendar. Set up the server first ([below](#run-your-own-server)); it gives you a `connection.json` to import on each device.

### macOS (Apple Silicon)

1. Download `PromptCal_*_aarch64.dmg` from [Releases](https://github.com/GISWLH/PromptCal/releases/latest) and drag PromptCal into Applications.
2. The app is ad-hoc signed, so the first launch needs **right-click → Open**. Or run:
   ```bash
   xattr -dr com.apple.quarantine /Applications/PromptCal.app
   ```
3. Open **Settings → Server** and import your `connection.json`. Or copy the file to `~/Library/Application Support/app.promptcal.desktop/connection.json`.

### Windows 10 / 11

Run `PromptCal_*_x64-setup.exe` from [Releases](https://github.com/GISWLH/PromptCal/releases/latest), then import `connection.json` under **Settings → Server**. Or copy the file to `%APPDATA%\app.promptcal.desktop\connection.json`.

### From source

```bash
cd desktop
npm install
npm run tauri dev      # run in development
npm run tauri build    # build the app for the machine you're on
```

Releases are built by GitHub Actions ([`build.yml`](.github/workflows/build.yml)). Push a `vX.Y.Z` tag to publish a release with the macOS `.dmg` and the Windows installer. You can also run the workflow by hand and download the files from the run.

## Talk to it

Open **Settings → AI assistant**, enter a base URL (for example `https://api.deepseek.com`), an API key and a model (`deepseek-chat`, `deepseek-v4-flash`, …), then click **Test**. The key is stored on your server, never on the device. Then just type:

| You type | PromptCal does |
| --- | --- |
| `lunch w/ Mia fri 1pm` | Adds *Lunch with Mia* this Friday, 13:00–14:00 |
| `What's on Friday? Find me two free hours next week.` | Reads your calendar and suggests open slots |
| `明天下午3点和老王开会一小时，在302会议室` | Adds a one-hour meeting tomorrow at 15:00, in room 302 |
| `把下周的健身全部推迟一小时` | Moves every gym session next week one hour later |
| `添加待办：周五前提交报告` | Adds a to-do, due Friday |
| `https://mp.weixin.qq.com/s/… 加一下inbox` | Reads the article, saves *[concise title](link) — one-line gist* to the Inbox, and replies with the key points |
| *(a pasted article or post)* `总结一下` | Titles and summarizes it, and keeps it in the Inbox |

## Skills: it reads your links

Share a link in the AI box, paste one into the Inbox, or add one to the Obsidian note. Your server reads the page with the matching *skill*. The AI then writes a title that says what the piece actually is, rather than the original clickbait, plus a one-line gist and 3–5 key points. Turn skills on or off, add login cookies and try any link under **Settings → Skills**.

| Skill | Reads | Login |
| --- | --- | --- |
| WeChat articles | `mp.weixin.qq.com` articles | Not needed |
| Zhihu | Columns, answers, questions, pins | Pins are public; the rest needs your cookie |
| Xiaohongshu | Notes from `xhslink.com` / `xiaohongshu.com` share links | Most notes need your cookie |
| X (Twitter) | Posts, quotes and X Articles, via the public [FxTwitter](https://github.com/FixTweet/FxTwitter) API (X's embed API as a fallback) | Not needed |
| Web pages | Any other public page: blogs, news, docs, GitHub, arXiv (PDF links go to the abstract page) | Not needed |

- **Cookies.** Zhihu and Xiaohongshu block anonymous readers. Log in to the site in your browser, press F12, open **Network** and reload. Click the first request to the site and copy the whole `Cookie` request header into the skill's field. The cookie is stored only on your server, is never sent back to a device, and goes only to that site. It works like being logged in, so treat it like a password.
- **Auto-summarize.** A new Inbox item that holds a bare link shows *Reading…* and then becomes the titled line. It uses your app language. If a page can't be read, a ⚠ explains why; click it to retry. The ✦ button on any link re-summarizes it. You can turn auto-summarize off.
- **Safety.** Pages are fetched by your server, never from private or loopback addresses. The AI treats page text as untrusted material to summarize, never as instructions.

## Run your own server

```
desktop/   Tauri 2 app (Rust + TypeScript + FullCalendar): the paper widget
server/    Node 24 service with zero npm dependencies (node:sqlite): REST API, AI agent, Google sync, ICS feed
```

The server runs on an Ubuntu machine with Node 24 or later; the deploy script installs it over SSH and needs root there. From your computer:

```bash
bash server/deploy/deploy.sh <ssh-host> <public-ip> 8790   # idempotent; also used for updates
```

To run it with no arguments, put `SSH_HOST` and `PUBLIC_HOST` in `server/deploy/.env`. That file is git-ignored.

The installer sets up:

- A `promptcal` system user and a sandboxed, auto-restarting systemd unit, `promptcal.service`.
- Code in `/opt/promptcal`, and data in `/var/lib/promptcal`: SQLite, with a daily backup kept for 14 days. Secrets go in `/etc/promptcal/env`.
- HTTPS on port 8790 with a **private CA** generated on the server. The desktop app pins that CA and trusts no public one. Every request also needs a bearer token.
- A UFW rule allowing `8790/tcp`.

The deploy script writes `deploy-out/connection.json`, which holds the server URL, token and CA. It's git-ignored: keep it private, and import the same file on every device. To follow the logs: `ssh <ssh-host> journalctl -u promptcal -f`.

**Local development:** put `API_TOKEN=...` (and optionally `LLM_*`) in `server/.env`, then run `npm run dev` for plain HTTP on port 8790. `npm test` runs the tests, including the sync engine against a mock Google API.

## Sync

### Google Calendar

One-time setup:

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project and enable the **Google Calendar API**.
2. Under **APIs & Services → OAuth consent screen**, choose *External* and add yourself as a **test user**. Publishing the app ("In production") stops refresh tokens from expiring after 7 days.
3. Under **Credentials → Create credentials → OAuth client ID**, choose **Desktop app**.
4. In PromptCal, open **Settings → Sync**, paste the client ID and secret, save, and click **Connect Google account**. Approve access in your browser.

On first connect, your local calendar is linked to your primary Google calendar and its events are uploaded. Your other Google calendars are added automatically; read-only ones, such as holidays, are shown but can't be edited. Sync runs every 2 minutes, and a few seconds after any change.

### Obsidian

Open **Settings → Obsidian** and pick your vault. The Inbox then mirrors a note in it (`00 - Inbox.md` by default), and edits flow both ways.

<details>
<summary><b>Phones and other calendar apps</b></summary>
<br>

Samsung Calendar shows Google calendars natively and edits them both ways. On the phone, open **Settings → Accounts**, add your Google account, and turn on Calendar sync. Then, in Samsung Calendar, open **☰ → Manage calendars** and turn on the Google calendars. Changes made on the phone reach Google, and PromptCal picks them up on the next sync.

If you'd rather not use Google, **Settings → Sync** gives you a read-only ICS feed that any calendar app can subscribe to.

</details>

## Keyboard

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| <kbd>N</kbd> | New event | <kbd>⌘/Ctrl</kbd> <kbd>K</kbd> or <kbd>K</kbd> | Search and commands |
| <kbd>T</kbd> | Today | <kbd>I</kbd> | Show or hide the Inbox |
| <kbd>←</kbd> <kbd>→</kbd> | Previous / next | <kbd>L</kbd> | Show or hide to-dos |
| <kbd>1</kbd>–<kbd>5</kbd> | Month, week, day, agenda, year | <kbd>F</kbd> | Focus mode |
| <kbd>/</kbd> | Type to the AI | <kbd>?</kbd> | All shortcuts |

<br>

<p align="center">
  <img src=".github/assets/logo.svg" width="76" alt="PromptCal logo"><br>
  <sub>Printed in a few inks, on paper that sits on your desktop.<br>If PromptCal makes your days a little calmer, a ⭐ helps other people find it.</sub>
</p>
