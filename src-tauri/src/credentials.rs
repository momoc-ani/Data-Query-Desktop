const SERVICE: &str = "dev.querydesk.desktop.mysql";

// Run keychain operations outside the async executor and keep secrets out of logs.
async fn access<T: Send + 'static>(
    id: String,
    operation: impl FnOnce(keyring::Entry) -> Result<T, keyring::Error> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(move || {
        keyring::Entry::new(SERVICE, &id).and_then(operation)
    })
    .await
    .map_err(|error| error.to_string())?
    .map_err(|error| format!("Unable to access the system credential store: {error}"))
}

// Treat a missing credential as an empty store entry.
pub async fn read(id: &str) -> Result<Option<String>, String> {
    access(id.into(), |entry| match entry.get_password() {
        Ok(password) => Ok(Some(password)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(error) => Err(error),
    })
    .await
}

// Update one profile's credential or remove it when password saving is disabled.
pub async fn write(id: &str, password: Option<String>) -> Result<(), String> {
    access(id.into(), move |entry| match password {
        Some(password) => entry.set_password(&password),
        None => match entry.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(error) => Err(error),
        },
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    // Exercise the same system credential operations used when saving and clearing a profile.
    #[test]
    #[ignore = "requires an unlocked system credential store"]
    fn system_store_round_trip() {
        tauri::async_runtime::block_on(async {
            let id = uuid::Uuid::new_v4().to_string();
            write(&id, Some("local-fixture-only".into())).await.unwrap();
            let stored = read(&id).await;
            write(&id, None).await.unwrap();
            assert_eq!(stored.unwrap().as_deref(), Some("local-fixture-only"));
            assert_eq!(read(&id).await.unwrap(), None);
        });
    }
}
