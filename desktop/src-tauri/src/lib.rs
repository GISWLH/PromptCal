use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::{fs, path::{Component, Path, PathBuf}, sync::Mutex, time::Duration};
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager, State, WebviewWindow,
};
use tokio::io::{AsyncReadExt, AsyncWriteExt};

/// Connection settings for the PromptCal server, stored in the app config dir.
#[derive(Default, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct ConnConfig {
    server_url: String,
    token: String,
    /// PEM of the private CA that signed the server certificate (pinned; public roots are not trusted).
    ca_pem: Option<String>,
}

struct AppState {
    cfg: Mutex<ConnConfig>,
    client: Mutex<Option<reqwest::Client>>,
    path: PathBuf,
}

fn build_client(cfg: &ConnConfig) -> Result<reqwest::Client, String> {
    let mut b = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(10))
        .timeout(Duration::from_secs(200))
        .use_rustls_tls();
    if let Some(pem) = cfg.ca_pem.as_deref().filter(|p| !p.trim().is_empty()) {
        let cert = reqwest::Certificate::from_pem(pem.as_bytes()).map_err(|e| format!("Invalid CA certificate: {e}"))?;
        b = b.tls_built_in_root_certs(false).add_root_certificate(cert);
    }
    b.build().map_err(|e| e.to_string())
}

fn load_cfg(path: &PathBuf) -> ConnConfig {
    fs::read_to_string(path).ok().and_then(|s| serde_json::from_str(&s).ok()).unwrap_or_default()
}

async fn call(state: &AppState, method: &str, path: &str, body: Option<Value>) -> Result<Value, String> {
    let (cfg, client) = {
        let cfg = state.cfg.lock().unwrap().clone();
        let mut cl = state.client.lock().unwrap();
        if cl.is_none() {
            *cl = Some(build_client(&cfg)?);
        }
        (cfg, cl.clone().unwrap())
    };
    if cfg.server_url.is_empty() || cfg.token.is_empty() {
        return Err("NOT_CONFIGURED".into());
    }
    let url = format!("{}{}", cfg.server_url.trim_end_matches('/'), path);
    let m = reqwest::Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
    let mut req = client.request(m, &url).bearer_auth(&cfg.token);
    if let Some(b) = body {
        req = req.json(&b);
    }
    let res = req.send().await.map_err(|e| {
        let mut msg = e.to_string();
        let mut src = std::error::Error::source(&e);
        while let Some(s) = src {
            msg = format!("{msg}: {s}");
            src = s.source();
        }
        format!("NETWORK: {msg}")
    })?;
    let status = res.status();
    let text = res.text().await.map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_str(&text).unwrap_or(Value::String(text));
    if status.is_success() {
        Ok(v)
    } else {
        let msg = v.get("error").and_then(|e| e.as_str()).map(String::from).unwrap_or_else(|| v.to_string());
        Err(format!("HTTP {}: {}", status.as_u16(), msg))
    }
}

#[tauri::command]
async fn api(state: State<'_, AppState>, method: String, path: String, body: Option<Value>) -> Result<Value, String> {
    call(&state, &method, &path, body).await
}

#[tauri::command]
fn get_connection(state: State<'_, AppState>) -> Value {
    let c = state.cfg.lock().unwrap();
    json!({ "serverUrl": c.server_url, "hasToken": !c.token.is_empty(), "hasCa": c.ca_pem.is_some() })
}

#[tauri::command]
fn save_connection(
    state: State<'_, AppState>,
    server_url: String,
    token: Option<String>,
    ca_pem: Option<String>,
) -> Result<(), String> {
    let mut c = state.cfg.lock().unwrap().clone();
    c.server_url = server_url.trim().to_string();
    if let Some(t) = token.filter(|t| !t.trim().is_empty()) {
        c.token = t.trim().to_string();
    }
    if let Some(p) = ca_pem {
        c.ca_pem = if p.trim().is_empty() { None } else { Some(p) };
    }
    let client = build_client(&c)?;
    if let Some(dir) = state.path.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(&state.path, serde_json::to_string_pretty(&c).unwrap()).map_err(|e| e.to_string())?;
    *state.cfg.lock().unwrap() = c;
    *state.client.lock().unwrap() = Some(client);
    Ok(())
}

/// Google OAuth: loopback redirect on 127.0.0.1, browser consent, then the server exchanges the code.
#[tauri::command]
async fn google_connect(state: State<'_, AppState>) -> Result<Value, String> {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.map_err(|e| e.to_string())?;
    let port = listener.local_addr().map_err(|e| e.to_string())?.port();
    let redirect = format!("http://127.0.0.1:{port}/callback");
    let r = call(&state, "POST", "/api/google/auth-url", Some(json!({ "redirectUri": redirect }))).await?;
    let auth_url = r["url"].as_str().ok_or("server returned no auth url")?.to_string();
    open::that(&auth_url).map_err(|e| format!("Could not open browser: {e}"))?;

    let wait = async {
        loop {
            let (mut sock, _) = listener.accept().await.map_err(|e| e.to_string())?;
            let mut buf = vec![0u8; 8192];
            let mut n = 0;
            while n < buf.len() {
                let k = sock.read(&mut buf[n..]).await.map_err(|e| e.to_string())?;
                if k == 0 { break; }
                n += k;
                if buf[..n].windows(4).any(|w| w == b"\r\n\r\n") { break; }
            }
            let head = String::from_utf8_lossy(&buf[..n]).to_string();
            let target = head.split_whitespace().nth(1).unwrap_or("/").to_string();
            if !target.starts_with("/callback") {
                let _ = sock.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
                continue;
            }
            let u = url::Url::parse(&format!("http://127.0.0.1{target}")).map_err(|e| e.to_string())?;
            let q: std::collections::HashMap<String, String> = u.query_pairs().into_owned().collect();
            let ok = q.contains_key("code");
            let page = if ok {
                "<h2 style='font-family:sans-serif'>PromptCal connected to Google. You can close this tab.</h2>"
            } else {
                "<h2 style='font-family:sans-serif'>Google authorization was not completed.</h2>"
            };
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                page.len(),
                page
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            return if ok {
                Ok((q["code"].clone(), q.get("state").cloned().unwrap_or_default()))
            } else {
                Err(format!("Google authorization failed: {}", q.get("error").cloned().unwrap_or_default()))
            };
        }
    };
    let (code, st) = tokio::time::timeout(Duration::from_secs(300), wait)
        .await
        .map_err(|_| "Timed out waiting for Google authorization".to_string())??;
    call(&state, "POST", "/api/google/exchange", Some(json!({ "code": code, "state": st }))).await
}

/// Window layer: "bottom" (desktop widget), "normal", or "top".
#[tauri::command]
fn set_layer(window: WebviewWindow, mode: String) -> Result<(), String> {
    match mode.as_str() {
        "top" => {
            window.set_always_on_bottom(false).map_err(|e| e.to_string())?;
            window.set_always_on_top(true).map_err(|e| e.to_string())
        }
        "normal" => {
            window.set_always_on_top(false).map_err(|e| e.to_string())?;
            window.set_always_on_bottom(false).map_err(|e| e.to_string())
        }
        _ => {
            window.set_always_on_top(false).map_err(|e| e.to_string())?;
            window.set_always_on_bottom(true).map_err(|e| e.to_string())
        }
    }
}

#[tauri::command]
fn set_skip_taskbar(window: WebviewWindow, skip: bool) -> Result<(), String> {
    // macOS has no taskbar: the same preference shows/hides the Dock icon.
    #[cfg(target_os = "macos")]
    return window.app_handle().set_dock_visibility(!skip).map_err(|e| e.to_string());
    #[cfg(not(target_os = "macos"))]
    window.set_skip_taskbar(skip).map_err(|e| e.to_string())
}

/// Opens http(s) links in the default browser.
#[tauri::command]
fn open_url(url: String) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("Only http(s) links can be opened".into());
    }
    open::that(&url).map_err(|e| e.to_string())
}

#[tauri::command]
fn platform() -> &'static str {
    std::env::consts::OS
}

/// Vaults known to Obsidian (from its own obsidian.json), most recently opened first.
#[tauri::command]
fn obsidian_vaults(app: AppHandle) -> Vec<String> {
    let Ok(dir) = app.path().config_dir() else { return vec![] };
    let Ok(text) = fs::read_to_string(dir.join("obsidian").join("obsidian.json")) else { return vec![] };
    let Ok(v) = serde_json::from_str::<Value>(&text) else { return vec![] };
    let mut out: Vec<(bool, i64, String)> = v["vaults"]
        .as_object()
        .map(|m| {
            m.values()
                .filter_map(|x| {
                    let p = x["path"].as_str()?.to_string();
                    Some((x["open"].as_bool().unwrap_or(false), x["ts"].as_i64().unwrap_or(0), p))
                })
                .collect()
        })
        .unwrap_or_default();
    out.sort_by(|a, b| b.0.cmp(&a.0).then(b.1.cmp(&a.1)));
    out.into_iter().map(|x| x.2).filter(|p| Path::new(p).join(".obsidian").is_dir()).collect()
}

/// Resolves a note inside a vault. Only relative `.md` paths inside a folder containing `.obsidian/` are allowed.
fn vault_file(vault: &str, file: &str) -> Result<PathBuf, String> {
    let root = PathBuf::from(vault);
    if !root.join(".obsidian").is_dir() {
        return Err("Not an Obsidian vault (no .obsidian folder)".into());
    }
    let rel = Path::new(file);
    let ok = !rel.as_os_str().is_empty()
        && rel.components().all(|c| matches!(c, Component::Normal(_)))
        && rel.extension().map_or(false, |e| e.eq_ignore_ascii_case("md"));
    if !ok {
        return Err("The note must be a relative .md path inside the vault".into());
    }
    Ok(root.join(rel))
}

#[tauri::command]
fn vault_read(vault: String, file: String) -> Result<Option<String>, String> {
    match fs::read_to_string(vault_file(&vault, &file)?) {
        Ok(s) => Ok(Some(s)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

#[tauri::command]
fn vault_write(vault: String, file: String, content: String) -> Result<(), String> {
    let p = vault_file(&vault, &file)?;
    if let Some(dir) = p.parent() {
        fs::create_dir_all(dir).map_err(|e| e.to_string())?;
    }
    fs::write(p, content).map_err(|e| e.to_string())
}

/// Reads image files (copied in Explorer/Finder) or raw bitmap screenshots from the OS clipboard
/// and returns them as base64 data URLs (up to 4 images).
#[tauri::command]
fn read_clipboard_images() -> Result<Vec<String>, String> {
    use base64::Engine as _;
    let mut cb = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    let engine = base64::engine::general_purpose::STANDARD;

    if let Ok(files) = cb.get().file_list() {
        let mut out = Vec::new();
        for p in files {
            if out.len() >= 4 {
                break;
            }
            let ext = p
                .extension()
                .and_then(|e| e.to_str())
                .map(|s| s.to_ascii_lowercase())
                .unwrap_or_default();
            let mime = match ext.as_str() {
                "png" => "image/png",
                "jpg" | "jpeg" => "image/jpeg",
                "webp" => "image/webp",
                "gif" => "image/gif",
                _ => continue,
            };
            let meta = match fs::metadata(&p) {
                Ok(m) if m.is_file() && m.len() <= 20 * 1024 * 1024 => m,
                _ => continue,
            };
            let _ = meta;
            if let Ok(bytes) = fs::read(&p) {
                out.push(format!("data:{mime};base64,{}", engine.encode(bytes)));
            }
        }
        if !out.is_empty() {
            return Ok(out);
        }
    }

    if let Ok(img) = cb.get_image() {
        let mut buf = Vec::new();
        {
            let mut enc = png::Encoder::new(&mut buf, img.width as u32, img.height as u32);
            enc.set_color(png::ColorType::Rgba);
            enc.set_depth(png::BitDepth::Eight);
            let mut writer = enc.write_header().map_err(|e| e.to_string())?;
            writer.write_image_data(&img.bytes).map_err(|e| e.to_string())?;
        }
        return Ok(vec![format!("data:image/png;base64,{}", engine.encode(buf))]);
    }

    Ok(vec![])
}

#[tauri::command]
fn quit(app: AppHandle) {
    app.exit(0);
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_main(app)))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_autostart::init(tauri_plugin_autostart::MacosLauncher::LaunchAgent, None))
        .setup(|app| {
            let path = app.path().app_config_dir()?.join("connection.json");
            let cfg = load_cfg(&path);
            app.manage(AppState { cfg: Mutex::new(cfg), client: Mutex::new(None), path });

            let show = MenuItem::with_id(app, "show", "Show PromptCal", true, None::<&str>)?;
            let hide = MenuItem::with_id(app, "hide", "Hide", true, None::<&str>)?;
            let reset = MenuItem::with_id(app, "reset", "Reset window position", true, None::<&str>)?;
            let quit_i = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
            let menu = Menu::with_items(app, &[&show, &hide, &reset, &quit_i])?;
            TrayIconBuilder::with_id("tray")
                .icon(app.default_window_icon().unwrap().clone())
                .tooltip("PromptCal")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, e| match e.id.as_ref() {
                    "show" => show_main(app),
                    "hide" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.hide();
                        }
                    }
                    "reset" => {
                        if let Some(w) = app.get_webview_window("main") {
                            let _ = w.set_size(tauri::LogicalSize::new(980.0, 720.0));
                            let _ = w.center();
                            show_main(app);
                        }
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, e| {
                    if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                        show_main(tray.app_handle());
                    }
                })
                .build(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            api, get_connection, save_connection, google_connect, set_layer, set_skip_taskbar, quit,
            open_url, platform, obsidian_vaults, vault_read, vault_write, read_clipboard_images
        ])
        .run(tauri::generate_context!())
        .expect("error while running PromptCal");
}
