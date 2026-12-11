use std::path::{Path, PathBuf};
use tokio::io::{AsyncReadExt, AsyncSeekExt, AsyncWriteExt};

// Resolve the configured log folder, retaining the default for older preferences.
pub fn directory(base: &Path, prefs: &serde_json::Value) -> Result<PathBuf, String> {
    let configured = prefs
        .get("logDirectory")
        .and_then(serde_json::Value::as_str)
        .filter(|value| !value.is_empty());
    let path = configured.map_or_else(|| base.join("logs"), PathBuf::from);
    if !path.is_absolute() {
        return Err("Log directory must be an absolute path".into());
    }
    Ok(path)
}

// Verify a selected folder accepts log writes before saving its location.
pub async fn validate_directory(path: &Path) -> Result<(), String> {
    if !path.is_absolute() {
        return Err("Log directory must be an absolute path".into());
    }
    let probe = path.join(format!(".querydesk-write-{}", uuid::Uuid::new_v4()));
    let file = tokio::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&probe)
        .await
        .map_err(|error| error.to_string())?;
    drop(file);
    tokio::fs::remove_file(probe)
        .await
        .map_err(|error| error.to_string())
}

// Read a log limit from its independent history or diagnostic preference.
fn limit(prefs: &serde_json::Value, kind: &str, size: bool) -> Option<u64> {
    let (enabled, value, fallback, maximum) = match (kind, size) {
        ("diagnostic", false) => ("limitDiagnosticLogFiles", "diagnosticLogFiles", 10, 100),
        ("diagnostic", true) => ("limitDiagnosticLogSize", "diagnosticLogSizeMB", 50, 1000),
        (_, false) => ("limitHistoryLogFiles", "logFiles", 10, 100),
        (_, true) => ("limitHistoryLogSize", "logSizeMB", 50, 1000),
    };
    if !prefs
        .get(enabled)
        .and_then(serde_json::Value::as_bool)
        .unwrap_or(true)
    {
        return None;
    }
    Some(
        prefs
            .get(value)
            .or_else(|| prefs.get(if size { "logSizeMB" } else { "logFiles" }))
            .and_then(serde_json::Value::as_u64)
            .unwrap_or(fallback)
            .clamp(1, maximum)
            * if size { 1024 * 1024 } else { 1 },
    )
}

// Encode one JSON line, recording an explicit preview if a single event exceeds its file limit.
fn encode_event(event: &serde_json::Value, max_size: Option<u64>) -> Result<Vec<u8>, String> {
    let mut bytes = serde_json::to_vec(event).map_err(|error| error.to_string())?;
    if let Some(maximum) = max_size.filter(|maximum| bytes.len() as u64 + 1 > *maximum) {
        // Each source byte requires at most six bytes when JSON-escaped again.
        let text = String::from_utf8(bytes).map_err(|error| error.to_string())?;
        let mut end = (maximum as usize).saturating_sub(128) / 6;
        while !text.is_char_boundary(end) {
            end -= 1;
        }
        bytes = serde_json::to_vec(&serde_json::json!({
            "truncated": true,
            "originalBytes": text.len(),
            "preview": &text[..end],
        }))
        .map_err(|error| error.to_string())?;
    }
    bytes.push(b'\n');
    Ok(bytes)
}

// Enumerate this log's numbered archives without touching unrelated directory entries.
async fn archives(directory: &Path, kind: &str) -> Result<Vec<(u64, PathBuf)>, String> {
    let mut result = Vec::new();
    let mut entries = tokio::fs::read_dir(directory)
        .await
        .map_err(|error| error.to_string())?;
    while let Some(entry) = entries
        .next_entry()
        .await
        .map_err(|error| error.to_string())?
    {
        let name = entry.file_name();
        let name = name.to_string_lossy();
        let index = name
            .strip_prefix(&format!("{kind}."))
            .and_then(|name| name.strip_suffix(".log"))
            .and_then(|number| number.parse::<u64>().ok());
        if let Some(index) = index.filter(|index| *index > 0) {
            if entry
                .file_type()
                .await
                .map_err(|error| error.to_string())?
                .is_file()
            {
                result.push((index, entry.path()));
            }
        }
    }
    result.sort_by(|left, right| right.0.cmp(&left.0));
    Ok(result)
}

// Append and rotate one log while the caller holds the application's storage lock.
pub async fn append(
    directory: &Path,
    kind: &str,
    event: &serde_json::Value,
    prefs: &serde_json::Value,
) -> Result<(), String> {
    tokio::fs::create_dir_all(directory)
        .await
        .map_err(|error| error.to_string())?;
    let path = directory.join(format!("{kind}.log"));
    let max_size = limit(prefs, kind, true);
    let files = limit(prefs, kind, false);
    let bytes = encode_event(event, max_size)?;
    let current_size = match tokio::fs::metadata(&path).await {
        Ok(metadata) => metadata.len(),
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => 0,
        Err(error) => return Err(error.to_string()),
    };
    let rotate = current_size > 0
        && max_size.is_some_and(|maximum| current_size + bytes.len() as u64 > maximum);
    for (index, archive) in archives(directory, kind).await? {
        // The active file counts toward the file limit. Remove oldest archives first.
        let discard = files.is_some_and(|files| index >= files || (rotate && index >= files - 1));
        if discard {
            tokio::fs::remove_file(archive)
                .await
                .map_err(|error| error.to_string())?;
        } else if rotate {
            let next = index
                .checked_add(1)
                .ok_or("Log archive index is exhausted")?;
            tokio::fs::rename(archive, directory.join(format!("{kind}.{next}.log")))
                .await
                .map_err(|error| error.to_string())?;
        }
    }
    if rotate && files != Some(1) {
        // Descending archive moves leave this target free on Windows as well as Unix.
        tokio::fs::rename(&path, directory.join(format!("{kind}.1.log")))
            .await
            .map_err(|error| error.to_string())?;
    }
    let mut file = tokio::fs::OpenOptions::new()
        .create(true)
        .write(true)
        .append(!(rotate && files == Some(1)))
        .truncate(rotate && files == Some(1))
        .open(&path)
        .await
        .map_err(|error| error.to_string())?;
    file.write_all(&bytes)
        .await
        .map_err(|error| error.to_string())
}

// Read at most 64 KiB from a log, keeping the returned text on a UTF-8 boundary.
pub async fn read_tail(path: &Path) -> Result<String, String> {
    let mut file = match tokio::fs::File::open(path).await {
        Ok(file) => file,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(String::new()),
        Err(error) => return Err(error.to_string()),
    };
    let length = file
        .metadata()
        .await
        .map_err(|error| error.to_string())?
        .len();
    file.seek(std::io::SeekFrom::Start(length.saturating_sub(65536)))
        .await
        .map_err(|error| error.to_string())?;
    let mut bytes = Vec::new();
    file.take(65536)
        .read_to_end(&mut bytes)
        .await
        .map_err(|error| error.to_string())?;
    let start = bytes
        .iter()
        .position(|byte| byte & 0xc0 != 0x80)
        .unwrap_or(bytes.len());
    Ok(String::from_utf8_lossy(&bytes[start..]).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    struct TestDirectory(PathBuf);

    impl TestDirectory {
        // Create an isolated local folder for log regression tests.
        fn new() -> Self {
            let path =
                std::env::temp_dir().join(format!("querydesk-logs-{}", uuid::Uuid::new_v4()));
            std::fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TestDirectory {
        // Remove only this test's disposable files after the regression completes.
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }

    #[test]
    // Verify old settings, custom folders and UTF-8 tail reads.
    fn location_and_tail() {
        tauri::async_runtime::block_on(async {
            let folder = TestDirectory::new();
            assert_eq!(
                directory(&folder.0, &serde_json::json!({})).unwrap(),
                folder.0.join("logs")
            );
            assert_eq!(
                directory(&folder.0, &serde_json::json!({"logDirectory":folder.0})).unwrap(),
                folder.0
            );
            assert!(directory(&folder.0, &serde_json::json!({"logDirectory":"relative"})).is_err());
            validate_directory(&folder.0).await.unwrap();
            let path = folder.0.join("history.log");
            assert!(read_tail(&path).await.unwrap().is_empty());
            tokio::fs::write(&path, "中文".repeat(20000)).await.unwrap();
            let tail = read_tail(&path).await.unwrap();
            assert!(tail.len() <= 65536);
            assert!(!tail.contains('\u{fffd}'));
            assert!(validate_directory(&path).await.is_err());
        });
    }

    #[test]
    // Exercise repeated rotation, independent limits and reducing the retained file count.
    fn rotate_independent_limits() {
        tauri::async_runtime::block_on(async {
            let folder = TestDirectory::new();
            let mut prefs = serde_json::json!({"logFiles":3,"logSizeMB":1,"diagnosticLogFiles":1,"diagnosticLogSizeMB":1});
            let event = serde_json::json!({"sql":"中".repeat(200000)});
            for _ in 0..5 {
                append(&folder.0, "history", &event, &prefs).await.unwrap();
                append(&folder.0, "diagnostic", &event, &prefs)
                    .await
                    .unwrap();
            }
            assert_eq!(archives(&folder.0, "history").await.unwrap().len(), 2);
            assert!(archives(&folder.0, "diagnostic").await.unwrap().is_empty());
            for name in [
                "history.log",
                "history.1.log",
                "history.2.log",
                "diagnostic.log",
            ] {
                assert!(
                    tokio::fs::metadata(folder.0.join(name))
                        .await
                        .unwrap()
                        .len()
                        <= 1024 * 1024
                );
            }
            prefs["logFiles"] = 1.into();
            append(
                &folder.0,
                "history",
                &serde_json::json!({"sql":"SELECT 1"}),
                &prefs,
            )
            .await
            .unwrap();
            assert!(archives(&folder.0, "history").await.unwrap().is_empty());
            prefs["limitHistoryLogFiles"] = false.into();
            for _ in 0..4 {
                append(&folder.0, "history", &event, &prefs).await.unwrap();
            }
            assert!(archives(&folder.0, "history").await.unwrap().len() >= 3);
            prefs["limitDiagnosticLogSize"] = false.into();
            for _ in 0..3 {
                append(&folder.0, "diagnostic", &event, &prefs)
                    .await
                    .unwrap();
            }
            assert!(
                tokio::fs::metadata(folder.0.join("diagnostic.log"))
                    .await
                    .unwrap()
                    .len()
                    > 1024 * 1024
            );
        });
    }

    #[test]
    // Keep oversized SQL events within the enabled size cap and mark their preview explicitly.
    fn oversized_event_preview() {
        tauri::async_runtime::block_on(async {
            let folder = TestDirectory::new();
            let prefs = serde_json::json!({"logSizeMB":1});
            append(
                &folder.0,
                "history",
                &serde_json::json!({"sql":"中\\\"".repeat(400000)}),
                &prefs,
            )
            .await
            .unwrap();
            let bytes = tokio::fs::read(folder.0.join("history.log")).await.unwrap();
            assert!(bytes.len() <= 1024 * 1024);
            let entry: serde_json::Value = serde_json::from_slice(&bytes).unwrap();
            assert_eq!(entry["truncated"], true);
            assert!(entry["originalBytes"].as_u64().unwrap() > 1024 * 1024);
            assert!(!entry["preview"].as_str().unwrap().contains('\u{fffd}'));
        });
    }
}
