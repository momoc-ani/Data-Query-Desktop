use serde::{Deserialize, Serialize};
use serde_json::Value;

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Profile {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub host: String,
    pub port: u16,
    pub username: String,
    #[serde(default)]
    pub save_password: bool,
    pub database: String,
    pub path: String,
    #[serde(default)]
    pub remarks: String,
    #[serde(default)]
    pub mysql_databases: MysqlDatabaseList,
    #[serde(default)]
    pub mysql_advanced: MysqlAdvanced,
    #[serde(default)]
    pub mysql_ssl: MysqlSsl,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MysqlSsl {
    pub use_ssl: bool,
    // Profiles saved before the switch controlled transport have no explicit off setting.
    #[serde(skip_serializing_if = "std::ops::Not::not")]
    pub transport_configured: bool,
    pub use_authentication: bool,
    pub client_key: String,
    pub client_certificate: String,
    pub ca_certificate: String,
    pub verify_server_certificate: bool,
    pub specified_cipher: String,
}

impl Default for MysqlSsl {
    // Preserve the legacy transport policy unless the profile explicitly sets it.
    fn default() -> Self {
        Self {
            use_ssl: false,
            transport_configured: false,
            use_authentication: false,
            client_key: String::new(),
            client_certificate: String::new(),
            ca_certificate: String::new(),
            verify_server_certificate: false,
            specified_cipher: String::new(),
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct MysqlAdvanced {
    pub character_set: String,
    pub encoding: String,
    pub keepalive_enabled: bool,
    pub keepalive_seconds: u32,
    pub connection_timeout_enabled: bool,
    pub connection_timeout_seconds: u32,
    pub read_timeout_enabled: bool,
    pub read_timeout_seconds: u32,
    pub write_timeout_enabled: bool,
    pub write_timeout_seconds: u32,
    pub compression: bool,
    pub auto_connect: bool,
    pub socket_enabled: bool,
    pub socket_path: String,
    pub session_limit_enabled: bool,
    pub session_limit: u32,
    pub initial_queries: String,
}

impl Default for MysqlAdvanced {
    // Match the verified Navicat defaults for its Advanced tab.
    fn default() -> Self {
        Self {
            character_set: "Auto".into(),
            encoding: "65001 - [utf-8] Unicode (UTF-8)".into(),
            keepalive_enabled: false,
            keepalive_seconds: 240,
            connection_timeout_enabled: true,
            connection_timeout_seconds: 30,
            read_timeout_enabled: false,
            read_timeout_seconds: 30,
            write_timeout_enabled: true,
            write_timeout_seconds: 30,
            compression: false,
            auto_connect: false,
            socket_enabled: false,
            socket_path: "/tmp/mysql.sock".into(),
            session_limit_enabled: false,
            session_limit: 0,
            initial_queries: String::new(),
        }
    }
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MysqlDatabaseList {
    pub enabled: bool,
    pub entries: Vec<DatabaseListEntry>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseListEntry {
    pub name: String,
    pub enabled: bool,
    pub auto_open: bool,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Column {
    pub name: String,
    pub data_type: String,
}

#[derive(Default, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueryResult {
    pub columns: Vec<Column>,
    pub rows: Vec<Vec<Value>>,
    pub affected_rows: u64,
    pub elapsed_ms: u128,
    pub truncated: bool,
}

#[derive(Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Field {
    pub name: String,
    pub data_type: String,
    pub nullable: bool,
    pub primary_key: bool,
    pub default_value: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbObject {
    pub name: String,
    pub schema: String,
    pub kind: String,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CellEdit {
    pub keys: Vec<(String, Value)>,
    pub column: String,
    pub original: Value,
    pub value: Value,
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedQuery {
    pub id: String,
    pub name: String,
    pub sql: String,
}

#[cfg(test)]
mod tests {
    use super::{DatabaseListEntry, Profile};

    // Keep older connections readable and preserve optional remarks and custom database choices.
    #[test]
    fn profile_optional_fields_default_and_round_trip() {
        let legacy = serde_json::json!({
            "id": "legacy", "name": "Local", "kind": "mysql", "host": "localhost",
            "port": 3306, "username": "root", "database": "", "path": ""
        });
        let mut profile: Profile = serde_json::from_value(legacy).unwrap();
        assert!(profile.remarks.is_empty());
        assert!(!profile.save_password);
        assert!(!profile.mysql_databases.enabled);
        assert!(profile.mysql_databases.entries.is_empty());
        assert_eq!(profile.mysql_advanced.character_set, "Auto");
        assert!(profile.mysql_advanced.connection_timeout_enabled);
        assert_eq!(profile.mysql_advanced.connection_timeout_seconds, 30);
        profile.mysql_advanced.initial_queries = "SELECT 1;\nSELECT 2;".into();
        profile.mysql_advanced.socket_enabled = true;
        profile.mysql_advanced.socket_path = "/tmp/test.sock".into();
        profile.mysql_databases.enabled = true;
        profile.mysql_databases.entries = vec![DatabaseListEntry {
            name: "数据库一".into(),
            enabled: true,
            auto_open: true,
        }];
        profile.remarks = "中文备注\nsecond line 🐬\n  keep spacing  ".into();
        let encoded = serde_json::to_vec(&profile).unwrap();
        let decoded: Profile = serde_json::from_slice(&encoded).unwrap();
        assert_eq!(decoded.remarks, profile.remarks);
        assert_eq!(
            decoded.mysql_advanced.initial_queries,
            "SELECT 1;\nSELECT 2;"
        );
        assert!(decoded.mysql_advanced.socket_enabled);
        assert_eq!(decoded.mysql_advanced.socket_path, "/tmp/test.sock");
        assert!(decoded.mysql_databases.enabled);
        assert_eq!(decoded.mysql_databases.entries[0].name, "数据库一");
        assert!(decoded.mysql_databases.entries[0].enabled);
        assert!(decoded.mysql_databases.entries[0].auto_open);
        profile.remarks.clear();
        let decoded: Profile =
            serde_json::from_value(serde_json::to_value(profile).unwrap()).unwrap();
        assert!(decoded.remarks.is_empty());
    }
}
