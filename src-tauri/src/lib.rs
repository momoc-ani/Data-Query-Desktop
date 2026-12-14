mod credentials;
mod database;
mod logging;
mod models;

use database::Database;
use models::*;
use serde::Serialize;
use std::{collections::BTreeMap, path::PathBuf};
use tauri::Manager;
#[cfg(target_os = "macos")]
use tauri::Emitter;
use tokio::sync::{Mutex, RwLock};

#[derive(Clone)]
struct Session {
    db: Database,
}

struct AppState {
    directory: PathBuf,
    sessions: RwLock<BTreeMap<String, Session>>,
    storage: Mutex<()>,
    preferences: RwLock<serde_json::Value>,
}

// Return a cloned session so catalog operations do not hold the global state lock.
async fn session(state: &AppState, id: &str) -> Result<Database, String> {
    state
        .sessions
        .read()
        .await
        .get(id)
        .map(|s| s.db.clone())
        .ok_or_else(|| "Connection is closed".into())
}

// Read a local JSON collection, surfacing corrupt data instead of replacing it.
async fn read_json<T: serde::de::DeserializeOwned + Default>(
    path: &std::path::Path,
) -> Result<T, String> {
    match tokio::fs::read(path).await {
        Ok(bytes) => serde_json::from_slice(&bytes).map_err(|e| e.to_string()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(T::default()),
        Err(e) => Err(e.to_string()),
    }
}

// Persist application metadata in one serialized write, keeping the previous file until rename succeeds.
async fn write_json<T: Serialize>(path: &std::path::Path, data: &T) -> Result<(), String> {
    let temp = path.with_extension("tmp");
    tokio::fs::write(
        &temp,
        serde_json::to_vec_pretty(data).map_err(|e| e.to_string())?,
    )
    .await
    .map_err(|e| e.to_string())?;
    tokio::fs::rename(temp, path)
        .await
        .map_err(|e| e.to_string())
}

#[tauri::command]
// List saved connection metadata without credential contents.
async fn list_profiles(state: tauri::State<'_, AppState>) -> Result<Vec<Profile>, String> {
    let _guard = state.storage.lock().await;
    read_json(&state.directory.join("connections.json")).await
}

#[tauri::command]
// Read a registered profile's password when persistent saving is enabled.
async fn load_profile_password(
    state: tauri::State<'_, AppState>,
    id: String,
) -> Result<Option<String>, String> {
    let _guard = state.storage.lock().await;
    let profiles: Vec<Profile> = read_json(&state.directory.join("connections.json")).await?;
    if profiles
        .iter()
        .any(|p| p.id == id && p.kind == "mysql" && p.save_password)
    {
        credentials::read(&id).await
    } else {
        Ok(None)
    }
}

#[tauri::command]
// Save or replace a connection profile without writing a password to the profile file.
async fn save_profile(
    state: tauri::State<'_, AppState>,
    mut profile: Profile,
    password: Option<String>,
) -> Result<Profile, String> {
    let _guard = state.storage.lock().await;
    if profile.name.trim().is_empty() {
        return Err("Connection name is required".into());
    }
    if profile.kind == "mysql" && profile.mysql_databases.enabled {
        for (index, entry) in profile.mysql_databases.entries.iter().enumerate() {
            if entry.name.trim().is_empty()
                || profile.mysql_databases.entries[..index]
                    .iter()
                    .any(|previous| previous.name == entry.name)
            {
                return Err("Database names must be nonempty and unique".into());
            }
        }
    }
    if profile.id.is_empty() {
        profile.id = uuid::Uuid::new_v4().to_string();
    }
    let path = state.directory.join("connections.json");
    let mut profiles: Vec<Profile> = read_json(&path).await?;
    profile.save_password &= profile.kind == "mysql";
    let had_password = profiles
        .iter()
        .any(|p| p.id == profile.id && p.save_password);
    let change_credential = if profile.save_password {
        password
            .as_ref()
            .is_some_and(|value| had_password || !value.is_empty())
    } else {
        had_password
    };
    let previous = if change_credential && had_password {
        credentials::read(&profile.id).await?
    } else {
        None
    };
    if change_credential {
        let next = password.filter(|value| profile.save_password && !value.is_empty());
        credentials::write(&profile.id, next).await?;
    }
    profiles.retain(|p| p.id != profile.id);
    profiles.push(profile.clone());
    if let Err(error) = write_json(&path, &profiles).await {
        if change_credential {
            credentials::write(&profile.id, previous)
                .await
                .map_err(|rollback| {
                    format!("{error}. Could not restore the previous credential: {rollback}")
                })?;
        }
        return Err(error);
    }
    eprintln!("[profile] saved id={} driver={}", profile.id, profile.kind);
    Ok(profile)
}

#[tauri::command]
// Remove a saved profile and close all sessions under that profile.
async fn delete_profile(state: tauri::State<'_, AppState>, id: String) -> Result<(), String> {
    let _guard = state.storage.lock().await;
    let path = state.directory.join("connections.json");
    let mut profiles: Vec<Profile> = read_json(&path).await?;
    let stored = profiles.iter().any(|p| p.id == id && p.save_password);
    let previous = if stored {
        credentials::read(&id).await?
    } else {
        None
    };
    if previous.is_some() {
        credentials::write(&id, None).await?;
    }
    profiles.retain(|p| p.id != id);
    if let Err(error) = write_json(&path, &profiles).await {
        if previous.is_some() {
            credentials::write(&id, previous)
                .await
                .map_err(|rollback| {
                    format!("{error}. Could not restore the previous credential: {rollback}")
                })?;
        }
        return Err(error);
    }
    disconnect_profile(state.clone(), id).await
}

#[tauri::command]
// Test credentials in an isolated connection and close it immediately.
async fn test_connection(
    state: tauri::State<'_, AppState>,
    profile: Profile,
    password: String,
) -> Result<(), String> {
    let verify = state
        .preferences
        .read()
        .await
        .get("verifyCertificate")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false);
    let db = database::connect_configured(&profile, &password, None, verify).await?;
    db.close().await;
    Ok(())
}

#[tauri::command]
// Discover databases for a draft without registering or replacing a workbench session.
async fn preview_databases(
    state: tauri::State<'_, AppState>,
    mut profile: Profile,
    password: String,
) -> Result<Vec<String>, String> {
    let verify = state
        .preferences
        .read()
        .await
        .get("verifyCertificate")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false);
    // Listing databases in a draft does not run its initial script.
    profile.mysql_advanced.initial_queries.clear();
    let db = database::connect_configured(&profile, &password, Some(""), verify).await?;
    let result = db.databases().await;
    // Release the preview pool even when database enumeration fails.
    db.close().await;
    eprintln!(
        "[connection] database preview driver={} success={}",
        profile.kind,
        result.is_ok()
    );
    result
}

#[tauri::command]
// Open the selected database and return its independent session identifier.
async fn open_connection(
    state: tauri::State<'_, AppState>,
    profile: Profile,
    password: String,
    database: Option<String>,
) -> Result<String, String> {
    let key = format!(
        "{}:{}",
        profile.id,
        database.as_deref().unwrap_or(&profile.database)
    );
    if state.sessions.read().await.contains_key(&key) {
        return Ok(key);
    }
    let verify = state
        .preferences
        .read()
        .await
        .get("verifyCertificate")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false);
    let db = database::connect_configured(&profile, &password, database.as_deref(), verify).await?;
    let mut sessions = state.sessions.write().await;
    if sessions.contains_key(&key) {
        drop(sessions);
        db.close().await;
        return Ok(key);
    }
    sessions.insert(key.clone(), Session { db });
    eprintln!("[connection] opened session={key} driver={}", profile.kind);
    Ok(key)
}

#[tauri::command]
// Close every database session belonging to a connection profile.
async fn disconnect_profile(state: tauri::State<'_, AppState>, id: String) -> Result<(), String> {
    let removed = {
        let mut sessions = state.sessions.write().await;
        let keys: Vec<_> = sessions
            .keys()
            .filter(|k| k.starts_with(&format!("{id}:")))
            .cloned()
            .collect();
        keys.iter()
            .filter_map(|k| sessions.remove(k))
            .collect::<Vec<_>>()
    };
    for entry in removed {
        entry.db.close().await;
    }
    eprintln!("[connection] closed profile={id}");
    Ok(())
}

#[tauri::command]
// Enumerate databases available to the selected session.
async fn list_databases(
    state: tauri::State<'_, AppState>,
    id: String,
) -> Result<Vec<String>, String> {
    session(&state, &id).await?.databases().await
}

#[tauri::command]
// Enumerate tables and views in the current database.
async fn list_objects(
    state: tauri::State<'_, AppState>,
    id: String,
) -> Result<Vec<DbObject>, String> {
    session(&state, &id).await?.objects().await
}

#[tauri::command]
// Load catalog-backed field definitions for the structure panel.
async fn table_fields(
    state: tauri::State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
) -> Result<Vec<Field>, String> {
    session(&state, &id).await?.fields(&schema, &table).await
}

#[tauri::command]
// Execute an SQL script and log diagnostic timing without logging credentials or query text.
async fn run_query(
    state: tauri::State<'_, AppState>,
    id: String,
    sql: String,
) -> Result<Vec<QueryResult>, String> {
    if sql.trim().is_empty() {
        return Err("SQL is empty".into());
    }
    let start = std::time::Instant::now();
    let preferences = state.preferences.read().await.clone();
    let max_rows = preferences
        .get("maxResultRows")
        .and_then(serde_json::Value::as_u64)
        .unwrap_or(2000) as usize;
    let result = session(&state, &id)
        .await?
        .query_limited(&sql, max_rows)
        .await;
    let elapsed = start.elapsed().as_millis();
    let time = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap_or_default()
        .as_secs();
    eprintln!(
        "[query] session={id} elapsed_ms={elapsed} success={}",
        result.is_ok()
    );
    if preferences
        .get("historyLogging")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(true)
    {
        let event = serde_json::json!({
            "time": time,
            "session": id,
            "elapsedMs": elapsed,
            "success": result.is_ok(),
            "sql": sql,
        });
        if let Err(error) = append_log(&state, "history", &event, &preferences).await {
            eprintln!("[history] {error}");
        }
    }
    if preferences
        .get("diagnosticLogging")
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(false)
    {
        let event = serde_json::json!({
            "time": time,
            "session": id,
            "elapsedMs": elapsed,
            "success": result.is_ok(),
            "error": result.as_ref().err(),
        });
        if let Err(error) = append_log(&state, "diagnostic", &event, &preferences).await {
            eprintln!("[diagnostic] {error}");
        }
    }
    result
}

#[tauri::command]
// Read one table page with a total count for pagination.
async fn read_page(
    state: tauri::State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
    page: u32,
    size: u32,
) -> Result<(QueryResult, String), String> {
    session(&state, &id)
        .await?
        .page(&schema, &table, page, size)
        .await
}

#[tauri::command]
// Apply staged grid edits in a single transaction.
async fn save_edits(
    state: tauri::State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
    edits: Vec<CellEdit>,
) -> Result<(), String> {
    eprintln!("[edit] session={id} changes={}", edits.len());
    session(&state, &id)
        .await?
        .edit(&schema, &table, &edits)
        .await
}

#[tauri::command]
// Show the exact parameterized SQL and bound values that a grid commit will execute.
async fn preview_edits(
    state: tauri::State<'_, AppState>,
    id: String,
    schema: String,
    table: String,
    edits: Vec<CellEdit>,
) -> Result<Vec<(String, Vec<Option<String>>)>, String> {
    session(&state, &id)
        .await?
        .prepare_edits(&schema, &table, &edits)
        .await
}

#[tauri::command]
// Return locally saved SQL queries.
async fn list_queries(state: tauri::State<'_, AppState>) -> Result<Vec<SavedQuery>, String> {
    let _guard = state.storage.lock().await;
    read_json(&state.directory.join("queries.json")).await
}

#[tauri::command]
// Save a named SQL document for reopening across application launches.
async fn save_query(state: tauri::State<'_, AppState>, query: SavedQuery) -> Result<(), String> {
    let _guard = state.storage.lock().await;
    let path = state.directory.join("queries.json");
    let mut queries: Vec<SavedQuery> = read_json(&path).await?;
    queries.retain(|q| q.id != query.id);
    queries.push(query);
    write_json(&path, &queries).await
}

#[tauri::command]
// Create an optional local tutorial database with real editable records.
async fn create_sample(state: tauri::State<'_, AppState>) -> Result<Profile, String> {
    let profile = Profile {
        id: "querydesk-sample".into(),
        name: "QueryDesk · SQLite".into(),
        kind: "sqlite".into(),
        host: String::new(),
        port: 0,
        username: String::new(),
        database: "main".into(),
        remarks: String::new(),
        mysql_databases: MysqlDatabaseList::default(),
        mysql_advanced: MysqlAdvanced::default(),
        mysql_ssl: MysqlSsl::default(),
        save_password: false,
        path: state
            .directory
            .join("sample.sqlite")
            .to_string_lossy()
            .into_owned(),
    };
    let db = database::connect(&profile, "", None).await?;
    db.query("CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY, name TEXT NOT NULL, owner TEXT, status TEXT DEFAULT 'active', budget NUMERIC, created_at TEXT); CREATE TABLE IF NOT EXISTS tasks (id INTEGER PRIMARY KEY, project_id INTEGER REFERENCES projects(id), title TEXT NOT NULL, completed INTEGER DEFAULT 0); CREATE VIEW IF NOT EXISTS active_projects AS SELECT * FROM projects WHERE status = 'active'; INSERT INTO projects SELECT 1,'QueryDesk','Engineering','active',24000,'2026-12-10' WHERE NOT EXISTS (SELECT 1 FROM projects); INSERT OR IGNORE INTO projects VALUES (2,'Website redesign','Design','active',12500,'2026-12-08'),(3,'Data platform','Analytics','planning',48000,'2026-12-05'),(4,'Mobile application','Product','active',36000,'2026-12-03'),(5,'Documentation','Engineering','completed',3200,'2026-12-01'); INSERT OR IGNORE INTO tasks VALUES (1,1,'Connection management',1),(2,1,'SQL workspace',1),(3,1,'Schema designer',0);").await?;
    db.close().await;
    save_profile(state, profile, None).await
}

// Rotate bounded local logs and append an event under the shared storage lock.
async fn append_log(
    state: &AppState,
    kind: &str,
    event: &serde_json::Value,
    prefs: &serde_json::Value,
) -> Result<(), String> {
    let _guard = state.storage.lock().await;
    let directory = logging::directory(&state.directory, prefs)?;
    logging::append(&directory, kind, event, prefs).await
}

#[tauri::command]
// Persist preferences used by the Rust query and connection services.
async fn set_preferences(
    state: tauri::State<'_, AppState>,
    preferences: serde_json::Value,
) -> Result<(), String> {
    let _guard = state.storage.lock().await;
    write_json(&state.directory.join("preferences.json"), &preferences).await?;
    *state.preferences.write().await = preferences;
    Ok(())
}

#[tauri::command]
// Return the last 64 KiB of each log for the settings viewer.
async fn read_log(
    state: tauri::State<'_, AppState>,
    directory: Option<String>,
) -> Result<String, String> {
    let _guard = state.storage.lock().await;
    let mut prefs = state.preferences.read().await.clone();
    if let Some(directory) = directory {
        prefs["logDirectory"] = directory.into();
    }
    let directory = logging::directory(&state.directory, &prefs)?;
    let mut result = String::new();
    for kind in ["history", "diagnostic"] {
        let path = directory.join(format!("{kind}.log"));
        result.push_str(&format!("{}\n", path.display()));
        result.push_str(&logging::read_tail(&path).await?);
        result.push('\n');
    }
    Ok(result)
}

#[tauri::command]
// Resolve the displayed log location, including the default application data folder.
fn get_log_directory(
    state: tauri::State<'_, AppState>,
    directory: String,
) -> Result<String, String> {
    logging::directory(
        &state.directory,
        &serde_json::json!({"logDirectory":directory}),
    )
    .map(|path| path.to_string_lossy().into_owned())
}

#[tauri::command]
// Validate the selected folder with a disposable write probe before applying it.
async fn check_log_directory(directory: String) -> Result<(), String> {
    logging::validate_directory(&PathBuf::from(directory)).await
}

#[tauri::command]
// Show the chosen logs folder through the platform's file manager without a shell.
async fn open_log_directory(
    state: tauri::State<'_, AppState>,
    directory: String,
) -> Result<(), String> {
    let path = logging::directory(
        &state.directory,
        &serde_json::json!({"logDirectory":directory}),
    )?;
    tokio::fs::create_dir_all(&path)
        .await
        .map_err(|error| error.to_string())?;
    let program = if cfg!(target_os = "macos") {
        "open"
    } else if cfg!(target_os = "windows") {
        "explorer"
    } else {
        "xdg-open"
    };
    std::process::Command::new(program)
        .arg(path)
        .spawn()
        .map_err(|error| error.to_string())?;
    Ok(())
}

#[tauri::command]
// Open a SQL snapshot in a configured external editor without invoking a shell.
async fn open_external_editor(
    state: tauri::State<'_, AppState>,
    executable: String,
    sql: String,
) -> Result<(), String> {
    let directory = state.directory.join("external-editor");
    tokio::fs::create_dir_all(&directory)
        .await
        .map_err(|e| e.to_string())?;
    let file = directory.join(format!("{}.sql", uuid::Uuid::new_v4()));
    tokio::fs::write(&file, sql)
        .await
        .map_err(|e| e.to_string())?;
    std::process::Command::new(executable)
        .arg(file)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
// Send an explicit SQL assistant request to the service configured by the user.
async fn ask_ai(
    endpoint: String,
    model: String,
    api_key: String,
    prompt: String,
    sql: String,
    language: String,
) -> Result<String, String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(90))
        .build()
        .map_err(|e| e.to_string())?;
    let mut request=client.post(endpoint).json(&serde_json::json!({"model":model,"messages":[{"role":"system","content":format!("You help edit SQL. Return explanations and SQL without running anything. Preferred language: {language}.")},{"role":"user","content":format!("{prompt}\n\nCurrent SQL:\n{sql}")}]}));
    if !api_key.is_empty() {
        request = request.bearer_auth(api_key);
    }
    let response = request.send().await.map_err(|e| e.to_string())?;
    let status = response.status();
    let body: serde_json::Value = response.json().await.map_err(|e| e.to_string())?;
    if !status.is_success() {
        return Err(format!("AI service {status}: {body}"));
    }
    body.pointer("/choices/0/message/content")
        .and_then(serde_json::Value::as_str)
        .map(String::from)
        .ok_or_else(|| "AI response has no message content".into())
}

/// Let the workspace menu represent the main window and its active tab.
#[cfg(target_os = "macos")]
fn configure_macos_window_menu(window: &tauri::WebviewWindow) -> tauri::Result<()> {
    let native = window.ns_window()?.cast::<objc2_app_kit::NSWindow>();
    // Tauri setup owns the window and runs on the AppKit main thread.
    unsafe { &*native }.setExcludedFromWindowsMenu(true);
    Ok(())
}

// Configure the native desktop host and register the database command boundary.
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .on_page_load(|webview, payload| {
            eprintln!("[webview] event={:?} url={}", payload.event(), payload.url());
            if matches!(payload.event(), tauri::webview::PageLoadEvent::Finished) {
                let _ = webview.eval_with_callback(
                    "JSON.stringify({readyState:document.readyState,title:document.title,rootChildren:document.querySelector('#root')?.childElementCount ?? -1,rootHtmlLength:document.querySelector('#root')?.innerHTML.length ?? -1})",
                    |summary| eprintln!("[webview] document={summary}"),
                ).map_err(|error| eprintln!("[webview] document inspection failed: {error}"));
            }
        })
        .on_menu_event(|app, event| {
            // Route workspace selections independently of the rebuilt macOS submenu.
            #[cfg(target_os = "macos")]
            if let Some(tab) = event.id().as_ref().strip_prefix("workspace-tab:") {
                if let Err(error) = app.emit_to("main", "workspace-tab-selected", tab) {
                    eprintln!("[menu] workspace selection failed: {error}");
                }
            }
            #[cfg(not(target_os = "macos"))]
            let _ = (app, event);
        })
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let directory = app.path().app_data_dir()?;
            std::fs::create_dir_all(&directory)?;
            app.manage(AppState {
                directory: directory.clone(),
                sessions: RwLock::new(BTreeMap::new()),
                storage: Mutex::new(()),
                preferences: RwLock::new(
                    std::fs::read(directory.join("preferences.json"))
                        .ok()
                        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
                        .unwrap_or(serde_json::json!({})),
                ),
            });
            if let Some(window) = app.get_webview_window("main") {
                eprintln!(
                    "[window] startup visible={:?} minimized={:?}",
                    window.is_visible(),
                    window.is_minimized()
                );
                #[cfg(target_os = "macos")]
                configure_macos_window_menu(&window)?;
                window.show()?;
                window.unminimize()?;
                window.set_focus()?;
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            preview_edits,
            set_preferences,
            read_log,
            get_log_directory,
            check_log_directory,
            open_log_directory,
            open_external_editor,
            ask_ai,
            list_profiles,
            load_profile_password,
            save_profile,
            delete_profile,
            test_connection,
            preview_databases,
            open_connection,
            disconnect_profile,
            list_databases,
            list_objects,
            table_fields,
            run_query,
            read_page,
            save_edits,
            list_queries,
            save_query,
            create_sample
        ])
        .build(tauri::generate_context!())
        .expect("failed to build QueryDesk")
        .run(|_app, _event| {
            // Restore the workbench when the user reopens the app from the Dock.
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Reopen { .. } = _event {
                if let Some(window) = _app.get_webview_window("main") {
                    let _ = window.show();
                    let _ = window.unminimize();
                    let _ = window.set_focus();
                }
            }
        });
}

#[cfg(test)]
mod log_tests {
    use super::*;

    #[test]
    // Verify concurrent callers use the real application lock and produce intact JSON lines.
    fn concurrent_log_writes() {
        tauri::async_runtime::block_on(async {
            let directory =
                std::env::temp_dir().join(format!("querydesk-concurrent-{}", uuid::Uuid::new_v4()));
            tokio::fs::create_dir_all(&directory).await.unwrap();
            let prefs = serde_json::json!({"logDirectory":directory,"logFiles":2,"logSizeMB":1});
            let state = AppState {
                directory: directory.clone(),
                sessions: RwLock::new(BTreeMap::new()),
                storage: Mutex::new(()),
                preferences: RwLock::new(prefs.clone()),
            };
            let events: Vec<_> = (0..40)
                .map(|index| serde_json::json!({"index":index,"sql":"SELECT '中文'"}))
                .collect();
            let results = futures_util::future::join_all(
                events
                    .iter()
                    .map(|event| append_log(&state, "history", event, &prefs)),
            )
            .await;
            assert!(results.into_iter().all(|result| result.is_ok()));
            let contents = tokio::fs::read_to_string(directory.join("history.log"))
                .await
                .unwrap();
            let lines: Vec<_> = contents.lines().collect();
            assert_eq!(lines.len(), 40);
            assert!(lines
                .iter()
                .all(|line| serde_json::from_str::<serde_json::Value>(line).is_ok()));
            tokio::fs::remove_dir_all(directory).await.unwrap();
        });
    }
}
