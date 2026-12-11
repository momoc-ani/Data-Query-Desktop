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
    pub database: String,
    pub path: String,
    #[serde(default)]
    pub remarks: String,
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
    use super::Profile;

    // Older saved connections omit remarks and must remain readable after the upgrade.
    #[test]
    fn profile_remarks_default_and_round_trip() {
        let legacy = serde_json::json!({
            "id": "legacy", "name": "Local", "kind": "mysql", "host": "localhost",
            "port": 3306, "username": "root", "database": "", "path": ""
        });
        let mut profile: Profile = serde_json::from_value(legacy).unwrap();
        assert!(profile.remarks.is_empty());
        profile.remarks = "中文备注\nsecond line 🐬\n  keep spacing  ".into();
        let encoded = serde_json::to_vec(&profile).unwrap();
        let decoded: Profile = serde_json::from_slice(&encoded).unwrap();
        assert_eq!(decoded.remarks, profile.remarks);
        profile.remarks.clear();
        let decoded: Profile =
            serde_json::from_value(serde_json::to_value(profile).unwrap()).unwrap();
        assert!(decoded.remarks.is_empty());
    }
}
