use crate::models::*;
use futures_util::TryStreamExt;
use serde_json::{json, Value};
use sqlx::{Column as _, Row, TypeInfo, ValueRef};
use std::time::Instant;

#[derive(Clone)]
pub enum Database {
    Sqlite(sqlx::SqlitePool),
    Mysql(sqlx::MySqlPool),
    Postgres(sqlx::PgPool),
}

// Open an independent session pool using the explicitly supplied connection profile.
pub async fn connect(
    profile: &Profile,
    password: &str,
    database: Option<&str>,
) -> Result<Database, String> {
    connect_configured(profile, password, database, false).await
}

// Map the observed SSL switch to transport modes while preserving existing profile defaults.
fn mysql_ssl_mode(ssl: &MysqlSsl, verify: bool) -> Result<sqlx::mysql::MySqlSslMode, String> {
    use sqlx::mysql::MySqlSslMode;

    if ssl.use_ssl && ssl.use_authentication && !ssl.specified_cipher.is_empty() {
        return Err("MySQL SSL custom ciphers are not supported yet".into());
    }
    if ssl.transport_configured && !ssl.use_ssl {
        if verify {
            return Err("Enable MySQL SSL or turn off certificate verification in Settings".into());
        }
        return Ok(MySqlSslMode::Disabled);
    }
    if mysql_verifies_ca(ssl) && ssl.ca_certificate.trim().is_empty() {
        return Err("Choose a CA certificate to verify the MySQL server".into());
    }
    if verify {
        return Ok(MySqlSslMode::VerifyIdentity);
    }
    if mysql_verifies_ca(ssl) {
        return Ok(MySqlSslMode::VerifyCa);
    }
    Ok(if ssl.use_ssl {
        MySqlSslMode::Required
    } else {
        MySqlSslMode::Preferred
    })
}

// Use the profile CA only when all three SSL verification controls are active.
fn mysql_verifies_ca(ssl: &MysqlSsl) -> bool {
    ssl.use_ssl && ssl.use_authentication && ssl.verify_server_certificate
}

// Initialize each physical connection once. Keep the first failure so the pool cannot replay a partially executed script.
async fn connect_mysql_with_initial_queries(
    pool: sqlx::mysql::MySqlPoolOptions,
    options: sqlx::mysql::MySqlConnectOptions,
    script: &str,
) -> Result<sqlx::MySqlPool, String> {
    if script.trim().is_empty() {
        return pool
            .connect_with(options)
            .await
            .map_err(|error| error.to_string());
    }

    let timeout = pool.get_acquire_timeout();
    let script: std::sync::Arc<str> = script.into();
    let failure = std::sync::Arc::new(std::sync::OnceLock::<String>::new());
    let failed = std::sync::Arc::new(tokio::sync::Notify::new());
    let pool = pool.after_connect({
        let failure = failure.clone();
        let failed = failed.clone();
        move |connection, _| {
            let script = script.clone();
            let failure = failure.clone();
            let failed = failed.clone();
            Box::pin(async move {
                if failure.get().is_some() {
                    return Err(sqlx::Error::Protocol(
                        "MySQL initial queries failed earlier".into(),
                    ));
                }
                // Execute the user-authored script as one MySQL batch, preserving SQL quoting and statement order.
                let result = tokio::time::timeout(timeout, async {
                    sqlx::raw_sql(sqlx::AssertSqlSafe(script.as_ref()))
                        .execute(connection)
                        .await
                })
                .await;
                let detail = match result {
                    Ok(Ok(_)) => return Ok(()),
                    Ok(Err(error)) => error.to_string(),
                    Err(_) => "execution timed out".into(),
                };
                failure.get_or_init(|| format!("MySQL initial queries failed: {detail}"));
                failed.notify_one();
                // The user gets the database error above. The pool's tracing message excludes SQL and values.
                Err(sqlx::Error::Protocol("MySQL initial queries failed".into()))
            })
        }
    });
    let notified = failed.notified();
    let connecting = pool.connect_with(options);
    futures_util::pin_mut!(notified, connecting);
    match futures_util::future::select(notified, connecting).await {
        futures_util::future::Either::Left(_) => Err(failure
            .get()
            .expect("failure recorded before notification")
            .clone()),
        futures_util::future::Either::Right((result, _)) => {
            result.map_err(|error| error.to_string())
        }
    }
}

// Apply certificate verification to a newly opened database session.
pub async fn connect_configured(
    profile: &Profile,
    password: &str,
    database: Option<&str>,
    verify: bool,
) -> Result<Database, String> {
    let name = database.unwrap_or(&profile.database);
    match profile.kind.as_str() {
        "sqlite" => {
            let options = sqlx::sqlite::SqliteConnectOptions::new()
                .filename(&profile.path)
                .create_if_missing(true)
                .busy_timeout(std::time::Duration::from_secs(5))
                .foreign_keys(true);
            sqlx::sqlite::SqlitePoolOptions::new()
                .max_connections(1)
                .connect_with(options)
                .await
                .map(Database::Sqlite)
                .map_err(|e| e.to_string())
        }
        "mysql" => {
            let mut options = sqlx::mysql::MySqlConnectOptions::new()
                .host(&profile.host)
                .port(profile.port)
                .username(&profile.username)
                .password(password)
                .ssl_mode(mysql_ssl_mode(&profile.mysql_ssl, verify)?);
            let ssl = &profile.mysql_ssl;
            if ssl.use_ssl && ssl.use_authentication {
                match (ssl.client_certificate.is_empty(), ssl.client_key.is_empty()) {
                    (false, false) => {
                        options = options
                            .ssl_client_cert(&ssl.client_certificate)
                            .ssl_client_key(&ssl.client_key);
                    }
                    (true, true) => {}
                    _ => {
                        return Err(
                            "Choose both a MySQL client certificate and its private key".into()
                        )
                    }
                }
            }
            if mysql_verifies_ca(&profile.mysql_ssl) {
                options = options.ssl_ca(&profile.mysql_ssl.ca_certificate);
            }
            if !name.is_empty() {
                options = options.database(name);
            }
            if profile.mysql_advanced.socket_enabled {
                options = options.socket(&profile.mysql_advanced.socket_path);
            }
            if !["Auto", "None", ""].contains(&profile.mysql_advanced.character_set.as_str()) {
                options = options.charset(&profile.mysql_advanced.character_set);
            }
            let mut pool = sqlx::mysql::MySqlPoolOptions::new()
                .max_connections(1)
                .acquire_timeout(std::time::Duration::from_secs(10));
            if profile.mysql_advanced.connection_timeout_enabled
                && profile.mysql_advanced.connection_timeout_seconds > 0
            {
                pool = pool.acquire_timeout(std::time::Duration::from_secs(
                    profile.mysql_advanced.connection_timeout_seconds as u64,
                ));
            }
            connect_mysql_with_initial_queries(
                pool,
                options,
                &profile.mysql_advanced.initial_queries,
            )
            .await
            .map(Database::Mysql)
        }
        "postgres" => {
            let options = sqlx::postgres::PgConnectOptions::new()
                .host(&profile.host)
                .port(profile.port)
                .username(&profile.username)
                .password(password)
                .database(if name.is_empty() { "postgres" } else { name })
                .ssl_mode(if verify {
                    sqlx::postgres::PgSslMode::VerifyFull
                } else {
                    sqlx::postgres::PgSslMode::Prefer
                });
            sqlx::postgres::PgPoolOptions::new()
                .max_connections(1)
                .acquire_timeout(std::time::Duration::from_secs(10))
                .connect_with(options)
                .await
                .map(Database::Postgres)
                .map_err(|e| e.to_string())
        }
        _ => Err("Unsupported database driver".into()),
    }
}

// Decode common cell types without losing integer precision or silently replacing unsupported types.
macro_rules! common_value {
    ($row:expr, $index:expr) => {{
        let row = $row;
        let index = $index;
        if row.try_get_raw(index).map_err(|e| e.to_string())?.is_null() {
            Some(Value::Null)
        } else if let Ok(value) = row.try_get::<String, _>(index) {
            Some(json!(value))
        } else if let Ok(value) = row.try_get::<i64, _>(index) {
            Some(json!(value.to_string()))
        } else if let Ok(value) = row.try_get::<f64, _>(index) {
            Some(json!(value.to_string()))
        } else {
            None
        }
    }};
}

// Decode SQLite values, including blobs with a reversible hex representation.
fn sqlite_value(row: &sqlx::sqlite::SqliteRow, index: usize) -> Result<Value, String> {
    if let Some(value) = common_value!(row, index) {
        return Ok(value);
    }
    row.try_get::<Vec<u8>, _>(index)
        .map(|bytes| json!(hex(&bytes)))
        .map_err(|e| e.to_string())
}

// Decode MySQL values and preserve date, decimal, JSON and binary data.
fn mysql_value(row: &sqlx::mysql::MySqlRow, index: usize) -> Result<Value, String> {
    if let Some(value) = common_value!(row, index) {
        return Ok(value);
    }
    if let Ok(v) = row.try_get::<u64, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<bool, _>(index) {
        return Ok(json!(v));
    }
    if let Ok(v) = row.try_get::<sqlx::types::BigDecimal, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<sqlx::types::chrono::NaiveDateTime, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<sqlx::types::chrono::NaiveDate, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<sqlx::types::chrono::NaiveTime, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<Value, _>(index) {
        return Ok(v);
    }
    row.try_get::<Vec<u8>, _>(index)
        .map(|bytes| json!(hex(&bytes)))
        .map_err(|e| e.to_string())
}

// Decode PostgreSQL scalar types and return a clear error for types still requiring a decoder.
fn postgres_value(row: &sqlx::postgres::PgRow, index: usize) -> Result<Value, String> {
    if let Some(value) = common_value!(row, index) {
        return Ok(value);
    }
    if let Ok(v) = row.try_get::<i32, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<i16, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<f32, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<bool, _>(index) {
        return Ok(json!(v));
    }
    if let Ok(v) = row.try_get::<sqlx::types::BigDecimal, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<sqlx::types::chrono::NaiveDateTime, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<sqlx::types::chrono::DateTime<sqlx::types::chrono::Utc>, _>(index)
    {
        return Ok(json!(v.to_rfc3339()));
    }
    if let Ok(v) = row.try_get::<sqlx::types::chrono::NaiveDate, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<sqlx::types::chrono::NaiveTime, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<uuid::Uuid, _>(index) {
        return Ok(json!(v.to_string()));
    }
    if let Ok(v) = row.try_get::<Value, _>(index) {
        return Ok(v);
    }
    if let Ok(v) = row.try_get::<Vec<String>, _>(index) {
        return Ok(json!(v));
    }
    if let Ok(v) = row.try_get::<Vec<u8>, _>(index) {
        return Ok(json!(hex(&v)));
    }
    Err(format!(
        "Unsupported result type {}. Cast this column to text in SQL.",
        row.columns()[index].type_info().name()
    ))
}

// Format binary content as hex for unambiguous display in the grid.
fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02X}")).collect()
}

// Stream all statements and cap each displayed result set at 2,000 rows.
macro_rules! execute_sql {
    ($pool:expr, $sql:expr, $decode:ident, $limit:expr) => {{
        let start = Instant::now();
        // The SQL editor intentionally runs the complete statement supplied by the user.
        let mut stream = sqlx::raw_sql(sqlx::AssertSqlSafe($sql)).fetch_many($pool);
        let mut results = Vec::new();
        let mut current = QueryResult::default();
        while let Some(item) = stream.try_next().await.map_err(|e| e.to_string())? {
            match item {
                sqlx::Either::Right(row) => {
                    if current.columns.is_empty() {
                        current.columns = row
                            .columns()
                            .iter()
                            .map(|c| Column {
                                name: c.name().into(),
                                data_type: c.type_info().name().into(),
                            })
                            .collect();
                    }
                    if current.rows.len() < $limit {
                        current.rows.push(
                            (0..row.len())
                                .map(|i| $decode(&row, i))
                                .collect::<Result<_, _>>()?,
                        );
                    } else {
                        current.truncated = true;
                    }
                }
                sqlx::Either::Left(done) => {
                    current.affected_rows = done.rows_affected();
                    current.elapsed_ms = start.elapsed().as_millis();
                    results.push(std::mem::take(&mut current));
                }
            }
        }
        if !current.columns.is_empty() || results.is_empty() {
            current.elapsed_ms = start.elapsed().as_millis();
            results.push(current);
        }
        Ok(results)
    }};
}

impl Database {
    // Execute SQL through the driver's streaming protocol, preserving multiple result sets.
    pub async fn query(&self, sql: &str) -> Result<Vec<QueryResult>, String> {
        self.query_limited(sql, 2000).await
    }

    // Apply the user's result display limit while draining all statements through the protocol.
    pub async fn query_limited(&self, sql: &str, limit: usize) -> Result<Vec<QueryResult>, String> {
        let limit = limit.clamp(1, 100000);
        match self {
            Self::Sqlite(pool) => execute_sql!(pool, sql, sqlite_value, limit),
            Self::Mysql(pool) => execute_sql!(pool, sql, mysql_value, limit),
            Self::Postgres(pool) => execute_sql!(pool, sql, postgres_value, limit),
        }
    }

    // Close every connection belonging to this session.
    pub async fn close(&self) {
        match self {
            Self::Sqlite(p) => p.close().await,
            Self::Mysql(p) => p.close().await,
            Self::Postgres(p) => p.close().await,
        }
    }

    // Quote an identifier according to the active database dialect.
    pub fn quote(&self, value: &str) -> String {
        match self {
            Self::Mysql(_) => format!("`{}`", value.replace('`', "``")),
            _ => format!("\"{}\"", value.replace('"', "\"\"")),
        }
    }

    // Build a schema-qualified table identifier without interpolating raw names.
    pub fn table(&self, schema: &str, name: &str) -> String {
        if schema.is_empty() {
            self.quote(name)
        } else {
            format!("{}.{}", self.quote(schema), self.quote(name))
        }
    }

    // Enumerate databases visible to the current authenticated connection.
    pub async fn databases(&self) -> Result<Vec<String>, String> {
        let sql = match self {
            Self::Sqlite(_) => "SELECT 'main' AS name",
            Self::Mysql(_) => {
                "SELECT CONVERT(schema_name USING utf8mb4) AS name FROM information_schema.schemata ORDER BY schema_name"
            }
            Self::Postgres(_) => {
                "SELECT datname AS name FROM pg_database WHERE datallowconn ORDER BY datname"
            }
        };
        let result = self.query(sql).await?;
        Ok(result
            .into_iter()
            .flat_map(|r| r.rows)
            .filter_map(|r| r.first().and_then(Value::as_str).map(String::from))
            .collect())
    }

    // Read tables and views from the selected database, keeping their schemas.
    pub async fn objects(&self) -> Result<Vec<DbObject>, String> {
        let sql = match self {
            Self::Sqlite(_) => "SELECT name, 'main', type FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name",
            Self::Mysql(_) => "SELECT CONVERT(table_name USING utf8mb4), CONVERT(table_schema USING utf8mb4), CASE WHEN table_type='VIEW' THEN 'view' ELSE 'table' END FROM information_schema.tables WHERE table_schema=DATABASE() ORDER BY table_name",
            Self::Postgres(_) => "SELECT table_name, table_schema, CASE WHEN table_type='VIEW' THEN 'view' ELSE 'table' END FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema') ORDER BY table_schema,table_name",
        };
        Ok(self
            .query(sql)
            .await?
            .into_iter()
            .flat_map(|r| r.rows)
            .map(|r| DbObject {
                name: text(&r[0]),
                schema: text(&r[1]),
                kind: text(&r[2]),
            })
            .collect())
    }

    // Load field metadata from database catalogs, including composite primary keys.
    pub async fn fields(&self, schema: &str, table: &str) -> Result<Vec<Field>, String> {
        if let Self::Sqlite(pool) = self {
            let sql = format!(
                "PRAGMA {}.table_info({})",
                self.quote(schema),
                self.quote(table)
            );
            // The PRAGMA arguments are escaped SQLite identifiers.
            let rows = sqlx::query(sqlx::AssertSqlSafe(sql))
                .fetch_all(pool)
                .await
                .map_err(|e| e.to_string())?;
            return rows
                .iter()
                .map(|r| {
                    Ok(Field {
                        name: r.try_get("name").map_err(|e| e.to_string())?,
                        data_type: r.try_get("type").map_err(|e| e.to_string())?,
                        nullable: r.try_get::<i64, _>("notnull").map_err(|e| e.to_string())? == 0,
                        primary_key: r.try_get::<i64, _>("pk").map_err(|e| e.to_string())? > 0,
                        default_value: r.try_get("dflt_value").map_err(|e| e.to_string())?,
                    })
                })
                .collect();
        }
        let rows = match self {
            Self::Mysql(pool) => {
                sqlx::query("SELECT CONVERT(column_name USING utf8mb4), CONVERT(column_type USING utf8mb4), CONVERT(is_nullable USING utf8mb4), CONVERT(column_key USING utf8mb4), CONVERT(column_default USING utf8mb4) FROM information_schema.columns WHERE table_schema=? AND table_name=? ORDER BY ordinal_position")
                    .bind(schema).bind(table).fetch_all(pool).await.map_err(|e| e.to_string())?.iter().map(|r| Field {
                        name: r.get(0), data_type: r.get(1), nullable: r.get::<String, _>(2) == "YES",
                        primary_key: r.get::<String, _>(3) == "PRI", default_value: r.get(4),
                    }).collect()
            }
            Self::Postgres(pool) => {
                sqlx::query("SELECT a.attname, format_type(a.atttypid,a.atttypmod), NOT a.attnotnull, EXISTS(SELECT 1 FROM pg_index i WHERE i.indrelid=c.oid AND i.indisprimary AND a.attnum=ANY(i.indkey)), pg_get_expr(d.adbin,d.adrelid) FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum WHERE n.nspname=$1 AND c.relname=$2 AND a.attnum>0 AND NOT a.attisdropped ORDER BY a.attnum")
                    .bind(schema).bind(table).fetch_all(pool).await.map_err(|e| e.to_string())?.iter().map(|r| Field {
                        name: r.get(0), data_type: r.get(1), nullable: r.get(2), primary_key: r.get(3), default_value: r.get(4),
                    }).collect()
            }
            _ => unreachable!(),
        };
        Ok(rows)
    }

    // Read one page in deterministic primary-key order and return a separate total count.
    pub async fn page(
        &self,
        schema: &str,
        table: &str,
        page: u32,
        size: u32,
    ) -> Result<(QueryResult, String), String> {
        let size = size.min(10000);
        let fields = self.fields(schema, table).await?;
        let keys: Vec<_> = fields
            .iter()
            .filter(|f| f.primary_key)
            .map(|f| self.quote(&f.name))
            .collect();
        let order = if keys.is_empty() {
            String::new()
        } else {
            format!(" ORDER BY {}", keys.join(","))
        };
        let target = self.table(schema, table);
        let limit = if size == 0 {
            String::new()
        } else {
            format!(" LIMIT {size} OFFSET {}", u64::from(page) * u64::from(size))
        };
        let sql = format!("SELECT * FROM {target}{order}{limit}");
        let mut result = self
            .query_limited(&sql, if size == 0 { 100000 } else { size as usize })
            .await?
            .into_iter()
            .next()
            .unwrap_or_default();
        if result.columns.is_empty() {
            result.columns = fields
                .iter()
                .map(|f| Column {
                    name: f.name.clone(),
                    data_type: f.data_type.clone(),
                })
                .collect();
        }
        let counts = self
            .query(&format!("SELECT COUNT(*) FROM {target}"))
            .await?;
        let total = counts
            .first()
            .and_then(|r| r.rows.first())
            .and_then(|r| r.first())
            .map(text)
            .unwrap_or_else(|| "0".into());
        Ok((result, total))
    }

    // Prepare the same validated parameterized statements for preview and execution.
    pub async fn prepare_edits(
        &self,
        schema: &str,
        table: &str,
        edits: &[CellEdit],
    ) -> Result<Vec<(String, Vec<Option<String>>)>, String> {
        let fields = self.fields(schema, table).await?;
        let primary: Vec<_> = fields.iter().filter(|f| f.primary_key).collect();
        if primary.is_empty() {
            return Err("This table has no primary key".into());
        }
        let mut statements = Vec::new();
        for edit in edits {
            let field = fields
                .iter()
                .find(|f| f.name == edit.column)
                .ok_or("Unknown field")?;
            if field.primary_key {
                return Err("Primary key editing is not available yet".into());
            }
            if edit.keys.len() != primary.len()
                || primary
                    .iter()
                    .any(|f| !edit.keys.iter().any(|(k, v)| k == &f.name && !v.is_null()))
            {
                return Err("A complete primary key is required".into());
            }
            let mut values = vec![optional_text(&edit.value)];
            let assignment = self.parameter(field, 1);
            let mut predicates = Vec::new();
            for (name, value) in edit.keys.iter().chain(std::iter::once(&(
                edit.column.clone(),
                edit.original.clone(),
            ))) {
                let f = fields
                    .iter()
                    .find(|f| &f.name == name)
                    .ok_or("Unknown key field")?;
                if value.is_null() {
                    predicates.push(format!("{} IS NULL", self.quote(name)));
                } else {
                    values.push(optional_text(value));
                    predicates.push(format!(
                        "{} = {}",
                        self.quote(name),
                        self.parameter(f, values.len())
                    ));
                }
            }
            let sql = format!(
                "UPDATE {} SET {} = {} WHERE {}",
                self.table(schema, table),
                self.quote(&edit.column),
                assignment,
                predicates.join(" AND ")
            );
            statements.push((sql, values));
        }
        Ok(statements)
    }

    // Commit staged changes atomically and roll back on stale data or any failed statement.
    pub async fn edit(&self, schema: &str, table: &str, edits: &[CellEdit]) -> Result<(), String> {
        let statements = self.prepare_edits(schema, table, edits).await?;
        // A transaction guarantees a failed or conflicting change never leaves a partial edit batch.
        macro_rules! commit {
            ($pool:expr) => {{
                let mut tx = $pool.begin().await.map_err(|e| e.to_string())?;
                for (sql, values) in &statements {
                    // prepare_edits quotes identifiers and binds all cell values below.
                    let mut query = sqlx::query(sqlx::AssertSqlSafe(sql.as_str()));
                    for value in values {
                        query = query.bind(value);
                    }
                    let result = query.execute(&mut *tx).await.map_err(|e| e.to_string())?;
                    if result.rows_affected() != 1 {
                        return Err("Data changed in another session. Refresh and retry.".into());
                    }
                }
                tx.commit().await.map_err(|e| e.to_string())
            }};
        }
        match self {
            Self::Sqlite(p) => commit!(p),
            Self::Mysql(p) => commit!(p),
            Self::Postgres(p) => commit!(p),
        }
    }

    // Cast string-bound grid values to each field's catalog-provided type.
    fn parameter(&self, field: &Field, index: usize) -> String {
        match self {
            Self::Postgres(_) => format!("CAST(CAST(${index} AS text) AS {})", field.data_type),
            Self::Sqlite(_) => {
                let kind = field.data_type.to_uppercase();
                if kind.contains("INT") {
                    "CAST(? AS INTEGER)".into()
                } else if kind.contains("REAL") || kind.contains("FLOA") || kind.contains("DOUB") {
                    "CAST(? AS REAL)".into()
                } else if kind.contains("NUM") || kind.contains("DEC") {
                    "CAST(? AS NUMERIC)".into()
                } else {
                    "?".into()
                }
            }
            Self::Mysql(_) => "?".into(),
        }
    }
}

// Convert a cell to text while preserving the distinction between SQL NULL and empty text.
fn optional_text(value: &Value) -> Option<String> {
    if value.is_null() {
        None
    } else {
        Some(text(value))
    }
}

// Convert catalog and result values to their display form.
fn text(value: &Value) -> String {
    value
        .as_str()
        .map(String::from)
        .unwrap_or_else(|| value.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    // Exercise catalog reads, typed query results, and transactional edits on an isolated local server.
    async fn verify_local_server(kind: &str, port_env: &str) {
        let mut profile = Profile {
            id: "test".into(),
            name: "Local test".into(),
            kind: kind.into(),
            host: "127.0.0.1".into(),
            port: std::env::var(port_env)
                .expect("set the loopback test port")
                .parse()
                .unwrap(),
            username: "querydesk".into(),
            database: "querydesk".into(),
            remarks: String::new(),
            mysql_databases: MysqlDatabaseList::default(),
            mysql_advanced: MysqlAdvanced::default(),
            mysql_ssl: MysqlSsl::default(),
            save_password: false,
            path: String::new(),
        };
        if kind == "mysql" {
            profile.mysql_advanced.character_set = "utf8mb4".into();
            profile.mysql_advanced.connection_timeout_seconds = 12;
        }
        let db = connect(&profile, "querydesk-test", None).await.unwrap();
        let schema = if kind == "postgres" {
            "public"
        } else {
            "querydesk"
        };
        let databases = db.databases().await.unwrap();
        assert!(databases.contains(&profile.database), "{databases:?}");
        if kind == "mysql" {
            let results = db.query("SELECT @@character_set_client").await.unwrap();
            assert_eq!(results[0].rows[0][0], "utf8mb4");
        }
        db.query("DROP TABLE IF EXISTS qd_smoke; CREATE TABLE qd_smoke (id INTEGER PRIMARY KEY, label VARCHAR(80), amount DECIMAL(18,2)); INSERT INTO qd_smoke VALUES (1, 'first', 12345678901234.25), (2, 'second', NULL);").await.unwrap();
        assert!(db
            .objects()
            .await
            .unwrap()
            .iter()
            .any(|obj| obj.name == "qd_smoke"));
        assert!(db.fields(schema, "qd_smoke").await.unwrap()[0].primary_key);
        let (result, total) = db.page(schema, "qd_smoke", 0, 1).await.unwrap();
        assert_eq!(total, "2");
        assert_eq!(result.rows[0][2], "12345678901234.25");
        db.edit(
            schema,
            "qd_smoke",
            &[CellEdit {
                keys: vec![("id".into(), json!("1"))],
                column: "label".into(),
                original: json!("first"),
                value: json!("你好 ' QueryDesk"),
            }],
        )
        .await
        .unwrap();
        let result = db
            .query("SELECT label FROM qd_smoke WHERE id=1; SELECT id FROM qd_smoke WHERE id=2;")
            .await
            .unwrap();
        assert_eq!(result.len(), 2);
        assert_eq!(result[0].rows[0][0], "你好 ' QueryDesk");
        assert_eq!(result[1].rows[0][0], "2");
        db.close().await;
    }

    // Run the PostgreSQL smoke test against its dedicated loopback container.
    #[test]
    #[ignore = "requires an isolated PostgreSQL instance"]
    fn postgres_local_smoke() {
        tauri::async_runtime::block_on(verify_local_server("postgres", "QUERYDESK_TEST_PG_PORT"));
    }

    // Run the MySQL smoke test against its dedicated loopback container.
    #[test]
    #[ignore = "requires an isolated MySQL instance"]
    fn mysql_local_smoke() {
        tauri::async_runtime::block_on(verify_local_server("mysql", "QUERYDESK_TEST_MYSQL_PORT"));
    }

    // Build a profile for the dedicated loopback MySQL TLS container.
    fn tls_test_profile() -> Profile {
        Profile {
            id: "tls-probe".into(),
            name: "Local TLS test".into(),
            kind: "mysql".into(),
            host: "127.0.0.1".into(),
            port: std::env::var("QUERYDESK_TEST_MYSQL_PORT")
                .unwrap()
                .parse()
                .unwrap(),
            username: "querydesk".into(),
            database: "querydesk".into(),
            path: String::new(),
            remarks: String::new(),
            mysql_databases: MysqlDatabaseList::default(),
            mysql_advanced: MysqlAdvanced::default(),
            mysql_ssl: MysqlSsl::default(),
            save_password: false,
        }
    }

    // Verify the client certificate is actually presented to a MySQL account requiring X509.
    #[test]
    #[ignore = "requires an isolated MySQL account with REQUIRE X509 and its test certificate files"]
    fn mysql_client_certificate_local_smoke() {
        tauri::async_runtime::block_on(async {
            let mut profile = tls_test_profile();
            let ssl = &mut profile.mysql_ssl;
            ssl.use_ssl = true;
            ssl.use_authentication = true;
            ssl.verify_server_certificate = true;
            ssl.ca_certificate = std::env::var("QUERYDESK_TEST_MYSQL_CA").unwrap();
            let password = "querydesk-test";
            let Err(error) = connect(&profile, password, None).await else {
                panic!("X509 account accepted a connection without a client certificate");
            };
            assert!(error.contains("1045"), "{error}");
            profile.mysql_ssl.client_certificate =
                std::env::var("QUERYDESK_TEST_MYSQL_CLIENT_CERT").unwrap();
            let Err(error) = connect(&profile, password, None).await else {
                panic!("MySQL accepted a client certificate without its key");
            };
            assert!(error.contains("private key"), "{error}");
            profile.mysql_ssl.client_key =
                std::env::var("QUERYDESK_TEST_MYSQL_CLIENT_KEY").unwrap();
            connect(&profile, password, None)
                .await
                .unwrap()
                .close()
                .await;
            profile.mysql_ssl.use_authentication = false;
            let Err(error) = connect(&profile, password, None).await else {
                panic!("Client certificate was used with authentication disabled");
            };
            assert!(error.contains("1045"), "{error}");
        });
    }

    // Check SQL order, session scope and the first failure on a dedicated MySQL instance.
    #[test]
    #[ignore = "requires an isolated MySQL instance"]
    fn mysql_initial_queries_local_smoke() {
        tauri::async_runtime::block_on(async {
            let mut profile = tls_test_profile();
            profile.mysql_advanced.initial_queries =
                "SET @qd_init = 'a;b';\nSET @qd_init = CONCAT(@qd_init, 'c');".into();
            for database in [None, Some("")] {
                let db = connect(&profile, "querydesk-test", database).await.unwrap();
                let result = db.query("SELECT @qd_init").await.unwrap();
                assert_eq!(result[0].rows[0][0], "a;bc");
                db.close().await;
            }
            profile.mysql_advanced.initial_queries =
                "SELECT querydesk_missing_init_column; SET @qd_init = 1;".into();
            let Err(error) = connect(&profile, "querydesk-test", None).await else {
                panic!("Invalid initial query left the connection open");
            };
            assert!(
                error.contains("1054") && error.contains("MySQL initial queries failed"),
                "{error}"
            );
        });
    }

    // Verify a TLS-only server rejects explicit plaintext and negotiates a cipher with SSL enabled.
    #[test]
    #[ignore = "requires an isolated MySQL server with require_secure_transport enabled"]
    fn mysql_tls_local_smoke() {
        tauri::async_runtime::block_on(async {
            let mut profile = tls_test_profile();
            let password = "querydesk-test";
            // Existing profiles should still connect to TLS-only servers through Preferred mode.
            connect(&profile, password, None)
                .await
                .unwrap()
                .close()
                .await;
            profile.mysql_ssl.transport_configured = true;
            let Err(error) = connect(&profile, password, None).await else {
                panic!("TLS-only server accepted plaintext");
            };
            assert!(error.contains("3159"), "{error}");
            assert!(mysql_ssl_mode(&profile.mysql_ssl, true).is_err());
            profile.mysql_ssl.use_ssl = true;
            let db = connect(&profile, password, None).await.unwrap();
            let result = db
                .query("SHOW SESSION STATUS LIKE 'Ssl_cipher'")
                .await
                .unwrap();
            assert!(result[0].rows[0][1]
                .as_str()
                .is_some_and(|cipher| !cipher.is_empty()));
            db.close().await;
            profile.mysql_ssl.use_authentication = true;
            profile.mysql_ssl.verify_server_certificate = true;
            assert!(mysql_ssl_mode(&profile.mysql_ssl, false).is_err());

            profile.mysql_ssl.ca_certificate = std::env::var("QUERYDESK_TEST_MYSQL_CA").unwrap();
            connect(&profile, password, None)
                .await
                .unwrap()
                .close()
                .await;
            let Err(error) = connect_configured(&profile, password, None, true).await else {
                panic!("Global identity verification accepted a certificate without the host name");
            };
            assert!(error.contains("127.0.0.1"), "{error}");
            profile.mysql_ssl.ca_certificate =
                std::env::var("QUERYDESK_TEST_MYSQL_WRONG_CA").unwrap();
            let Err(error) = connect(&profile, password, None).await else {
                panic!("MySQL accepted the wrong CA with verification enabled");
            };
            assert!(
                error.contains("UnknownIssuer") || error.contains("unknown issuer"),
                "{error}"
            );
            profile.mysql_ssl.verify_server_certificate = false;
            connect(&profile, password, None)
                .await
                .unwrap()
                .close()
                .await;
        });
    }

    // Verify paging, views, composite keys, parameter binding, NULL and transaction rollback on SQLite.
    #[test]
    fn sqlite_workbench_round_trip() {
        tauri::async_runtime::block_on(async {
            let options = sqlx::sqlite::SqliteConnectOptions::new().in_memory(true);
            let pool = sqlx::sqlite::SqlitePoolOptions::new()
                .max_connections(1)
                .connect_with(options)
                .await
                .unwrap();
            let db = Database::Sqlite(pool);
            db.query("CREATE TABLE demo (id INTEGER, region TEXT, label TEXT, PRIMARY KEY (id, region)); INSERT INTO demo VALUES (1, 'a', 'first'), (2, 'b', 'second'); CREATE VIEW demo_view AS SELECT * FROM demo;").await.unwrap();
            assert_eq!(db.databases().await.unwrap(), ["main"]);
            assert_eq!(db.objects().await.unwrap().len(), 2);
            assert_eq!(
                db.fields("main", "demo")
                    .await
                    .unwrap()
                    .iter()
                    .filter(|f| f.primary_key)
                    .count(),
                2
            );
            let (page, total) = db.page("main", "demo", 1, 1).await.unwrap();
            assert_eq!(total, "2");
            assert_eq!(page.rows[0][2], "second");
            let (all, _) = db.page("main", "demo", 0, 0).await.unwrap();
            assert_eq!(all.rows.len(), 2);
            let limited = db
                .query_limited("SELECT * FROM demo ORDER BY id", 1)
                .await
                .unwrap();
            assert_eq!(limited[0].rows.len(), 1);
            assert!(limited[0].truncated);
            let accepted = CellEdit {
                keys: vec![("id".into(), json!("1")), ("region".into(), json!("a"))],
                column: "label".into(),
                original: json!("first"),
                value: Value::Null,
            };
            let conflict = CellEdit {
                keys: vec![("id".into(), json!("2")), ("region".into(), json!("b"))],
                column: "label".into(),
                original: json!("stale"),
                value: json!("updated"),
            };
            assert!(db
                .edit("main", "demo", &[accepted, conflict])
                .await
                .is_err());
            let (page, _) = db.page("main", "demo", 0, 1).await.unwrap();
            assert_eq!(page.rows[0][2], "first");
            let edit = CellEdit {
                keys: vec![("id".into(), json!("1")), ("region".into(), json!("a"))],
                column: "label".into(),
                original: json!("first"),
                value: Value::Null,
            };
            let statements = db
                .prepare_edits("main", "demo", std::slice::from_ref(&edit))
                .await
                .unwrap();
            assert!(statements[0].0.starts_with("UPDATE"));
            assert_eq!(statements[0].1[0], None);
            db.edit("main", "demo", &[edit]).await.unwrap();
            let results = db
                .query("SELECT label FROM demo WHERE id=1; SELECT id FROM demo WHERE id=2;")
                .await
                .unwrap();
            assert_eq!(results.len(), 2);
            assert!(results[0].rows[0][0].is_null());
            assert_eq!(results[1].rows[0][0], "2");
        });
    }
}
