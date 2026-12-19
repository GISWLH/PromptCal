# PromptCal Mobile & Multi-Platform Handoff Spec (v0.5.0)

This document captures the server contract, authentication/TLS model, data schemas, and client expectations needed to build the **Android** and **Apple (iOS / macOS)** clients against the existing PromptCal server.

> **Security note:** Never commit server IPs, SSH aliases, API tokens, CA private keys, LLM keys, or browser cookies to this public repository. Connection details are imported at runtime via a private `connection.json` bundle (or QR code / paste).

---

## 1. Repository Layout & Current Status

- `server/` — Zero-dependency Node 24 TypeScript server (`node:sqlite`, type-stripping, no build step). Handles events, to-dos, Inbox, AI agent loop, link-reading Skills, background Inbox summarization, and two-way Google Calendar sync.
- `desktop/` — Tauri 2 desktop app (TypeScript + FullCalendar + Vite). Builds **Windows** (`-setup.exe`) and **macOS Apple Silicon** (`.dmg`) via `.github/workflows/build.yml` on `v*` tags.
- `docs/MOBILE_HANDOFF.md` — This specification for building mobile clients (`android/` and/or `ios/`, or a shared Tauri 2 Mobile / Capacitor / native client).

---

## 2. Connection Bundle & TLS Pinning

Every client connects to a single self-hosted PromptCal server over HTTPS using a Bearer token and an optional **private self-signed CA certificate** (PEM).

### `connection.json` schema (imported by paste, file, or QR)

```json
{
  "serverUrl": "https://<server-host>:8790",
  "token": "<64-char-bearer-token>",
  "caPem": "-----BEGIN CERTIFICATE-----\n...\n-----END CERTIFICATE-----\n"
}
```

### Mandatory TLS & Auth Requirements

1. **Auth header:** Send `Authorization: Bearer <token>` on every `/api/*` request.
2. **Private CA pinning:** When `caPem` is non-empty, trust **only** that PEM CA certificate (do not fall back to system public roots, and do **not** blindly disable TLS verification):
   - **Desktop (Rust / reqwest):** `tls_built_in_root_certs(false).add_root_certificate(cert)` (see `desktop/src-tauri/src/lib.rs`).
   - **Android (OkHttp / Kotlin):** Build a custom `X509TrustManager` + `SSLContext` from the `caPem` `CertificateFactory("X.509")` + `KeyStore`, and attach it to `OkHttpClient.Builder().sslSocketFactory(...)` (works on Android 7+ without modifying system CAs).
   - **iOS / macOS (Swift / URLSession):** Implement `URLSessionDelegate.urlSession(_:didReceive:completionHandler:)` using `SecTrustSetAnchorCertificates` + `SecTrustSetAnchorCertificatesOnly(trust, true)` with the parsed DER bytes from `caPem`.
   - **Tauri 2 Mobile:** Reuses the exact existing Rust `reqwest` client in `desktop/src-tauri/src/lib.rs` on both Android and iOS!
3. **Timeouts:** Standard requests 10–30s; `POST /api/agent/chat` or `POST /api/skills/read` can take up to 120–180s (prefer the async job endpoints `/api/agent/jobs` for chat!).
4. **Timezone:** Keep `PUT /api/settings { "timezone": "<IANA tz>" }` in sync with the user's chosen timezone (default `Asia/Shanghai`).

---

## 3. Server REST API Contract (v0.5.0)

All responses are JSON (`Cache-Control: no-store`). Errors return `{ "error": "message" }` with HTTP 4xx/5xx.

### Health & Polling / Sync Status

- `GET /healthz` *(no auth)* → `{ "ok": true }`
- `GET /api/version` (optional `?poke=1` to trigger non-blocking background Google sync if stale > 30s)
  → `{ "version": number, "google": { "connected": boolean, "syncing": boolean, "lastSync": string | null, "lastError": string | null } }`
  - Clients poll every 20s and on app foreground (`?poke=1`). Refetch data whenever `version` changes.

### Settings

- `GET /api/settings` →
  ```ts
  {
    timezone: string;
    llm: { baseUrl: string; model: string; hasKey: boolean; keyHint: string };
    google: { configured: boolean; clientId: string; connected: boolean; email: string | null; lastSync: string | null; lastError: string | null };
    icsPath: string | null;
  }
  ```
- `PUT /api/settings` — partial update of `{ timezone?, llm?, google? }`

### Calendars & Events

- `GET /api/calendars` → `Calendar[]`
- `POST /api/calendars` `{ name, color? }` → `Calendar`
- `PATCH /api/calendars/:id` `{ name?, color?, visible?, syncEnabled? }` → `Calendar`
- `DELETE /api/calendars/:id` → `{ ok: true }` (cannot delete default calendar)
- `GET /api/events?from=<ISO>&to=<ISO>&q=<text>` → `CalEvent[]`
- `POST /api/events` `{ calendarId?, title, start, end?, allDay?, description?, location?, color?, recurrence? }` → `CalEvent[]`
- `PATCH /api/events/:id` (partial) → `CalEvent`
- `DELETE /api/events/:id?scope=single|series` → `{ deleted: number }`

**Time format rules:**
- All-day events: `start` and `end` are `"YYYY-MM-DD"` with **exclusive** `end` (e.g. a 1-day event on `2026-12-25` has `end = "2026-12-26"`).
- Timed events: UTC ISO-8601 strings (`"2026-12-20T10:00:00.000Z"`). Server accepts local wall time `"YYYY-MM-DDTHH:mm"` (interpreted in `settings.timezone`) or ISO timestamps.

### To-dos (Two-way Synced with Google Primary Calendar)

- `GET /api/todos?done=1` → `Todo[]` (`done=1` includes older completed items; default includes open + completed within 2 days)
- `POST /api/todos` `{ title, notes?, due?, done?, priority?, sort? }` → `Todo`
- `PATCH /api/todos/:id` (partial; `due: null` clears date) → `Todo`
- `DELETE /api/todos/:id` → `{ ok: true }`
- **Google Calendar sync behavior:** Dated to-dos (`due != null`) automatically two-way sync to the user's primary Google Calendar as transparent events (`☐ <title>` / `☑ <title>`, tagged via `extendedProperties.private.promptcalKind = "todo"`). Undated to-dos stay local. Clearing `due` removes the Google event while keeping the to-do locally.

### Inbox & Background Link Summarization (v0.5.0)

- `GET /api/inbox?done=0|1` → `InboxItem[]` (default includes done)
- `POST /api/inbox` `{ text: string, done?: boolean, lang?: "zh" | "en" }` → `InboxItem`
  - **Auto-summarize:** If `text` contains a bare URL (not already `[title](url)`) and `autoSummarize` is enabled, the server immediately returns `meta.digest = "pending"`, reads the page via Skills, summarizes it with the LLM, and rewrites `text` to `[concise title](url) — one-sentence gist` with `meta = { digest: "done", url, skill, points: string[], at }`. Poll `/api/inbox` every 2.5s while any item has `meta.digest === "pending"`.
- `POST /api/inbox/:id/digest` `{ lang?: "zh" | "en" }` → `InboxItem` (manually re-summarize or retry a link item)
- `PATCH /api/inbox/:id` `{ text?, done?, sort? }` → `InboxItem`
- `DELETE /api/inbox/:id` → `{ ok: true }`
- `POST /api/inbox/:id/promote` `{ due?: string | null }` → `Todo` (converts Inbox item to a To-do and removes from Inbox)
- `POST /api/inbox/batch` `{ ops: InboxOp[], lang?: "zh" | "en" }` → `{ created, items }` (used by Obsidian two-way sync)

### Skills (Link Readers)

- `GET /api/skills` → `{ autoSummarize: boolean, skills: SkillInfo[] }`
  - Built-in skills: `wechat` (WeChat Official Accounts), `zhihu` (Zhihu pins public; articles/answers need cookie), `xhs` (Xiaohongshu notes need cookie), `x` (X/Twitter posts & X Articles via FxTwitter/syndication), `web` (general web pages, arXiv PDF→abs).
- `PUT /api/skills` `{ autoSummarize?: boolean, skills?: Record<string, { enabled?: boolean, cookie?: string }> }` → `SkillsState` (cookies are write-only, never echoed back).
- `POST /api/skills/read` `{ url: string }` → `{ skill, title, author, site, published, chars, excerpt }` (HTTP 422 with message + hint on `SkillError`).

### AI Agent Chat

- `POST /api/agent/jobs` `{ messages: { role: "user" | "assistant", content: string }[], timezone?: string }` → `{ id: string }`
- `GET /api/agent/jobs/:id` → `{ status: "running" | "done" | "error", steps: Step[], elapsed: number, reply?: string, actions?: string[], error?: string }`
  - Poll every ~700ms while `status === "running"` to display live tool-call progress (`read_url`, `create_event`, `add_inbox`, etc.).
- `POST /api/agent/chat` (synchronous fallback, same request body)
- `POST /api/agent/test` → `{ ok: true, reply, model }`

### Google Calendar Sync Control

- `POST /api/sync` → `{ ok: true, lastSync: string }` (forces immediate two-way sync for calendars, events, and dated to-dos)
- `POST /api/google/auth-url` `{ redirectUri }` → `{ url }` (loopback OAuth)
- `POST /api/google/exchange` `{ code, state }` → `{ ok: true, email }`
- `POST /api/google/disconnect` → `{ ok: true }`

---

## 4. Recommended Mobile Features & Architecture

### Key Mobile User Workflows (Why Mobile Matters)

1. **System Share Sheet → PromptCal Inbox (Top Priority!):**
   - **Android:** Register `ACTION_SEND` (`text/plain`) intent filter so sharing from WeChat, Zhihu, Xiaohongshu, X, or Chrome sends the URL/share-text directly to `POST /api/inbox` (with `lang`) in one tap — triggering automatic server-side reading & summarization without even opening the full app.
   - **iOS:** Share Extension (`NSExtensionActivationSupportsText` + `URL`) posting to `POST /api/inbox` using shared App Group credentials.
2. **Mobile Views (Bottom Tab Bar):**
   - **Calendar** (Agenda / Day / Week / Month, showing both `events` and dated `todos`, tap to create/edit, pull-to-refresh calls `/api/sync`).
   - **Inbox** (Quick capture bar, pending/done/failed digest badges, tap to open link or inspect key points, swipe to mark done / promote to To-do / retry summarize).
   - **To-dos** (Open & scheduled tasks, quick check-off, due date picker).
   - **AI Chat** (Async `/api/agent/jobs` with live step chips, Markdown rendering for links/tables/headings, share links directly in chat).
   - **Settings** (Import `connection.json` by paste/file/QR, Skills toggles + cookie paste + "Try a link", Google sync status & manual sync, timezone/theme/language).
3. **Offline Read Cache:** Cache last `calendars`, `events`, `todos`, and `inbox` locally so the app opens instantly even on flaky mobile networks.

### Platform Build & CI Strategy

- **macOS (Apple Silicon `.dmg`):** Already automated in `.github/workflows/build.yml` on every `v*` tag. Download from GitHub Releases on Mac.
- **Android (`.apk`):** Add an `android` job to `.github/workflows/build.yml` running on `ubuntu-latest` (which includes Android SDK, NDK, JDK 17/21, and Gradle) so every `v*` tag or `workflow_dispatch` automatically produces a downloadable `.apk` (and attaches it to the GitHub Release).
  - Recommended options:
    - **Option 1 (Fastest & cleanest mobile UX):** Dedicated Kotlin + Jetpack Compose app in `android/` (native Share Sheet Intent, OkHttp private CA pinning, Material 3 + riso palette, home-screen widget ready, reliable Gradle build on GitHub Actions `ubuntu-latest`).
    - **Option 2 (Shared UI codebase):** Tauri 2 Mobile (`desktop/src-tauri` with `tauri android init` / `tauri ios init`), reusing the existing Rust `reqwest` TLS pinning and TypeScript UI with responsive mobile CSS.
- **iOS (`.ipa`):** Built on macOS (Xcode + Apple Developer signing / AltStore / TestFlight) via either SwiftUI (`ios/`) or Tauri 2 iOS.
