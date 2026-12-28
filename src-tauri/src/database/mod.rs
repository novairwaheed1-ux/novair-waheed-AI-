use rusqlite::Connection;
use serde::Serialize;
use std::path::Path;

const INITIAL_MIGRATION: &str = include_str!("../../migrations/001_initial.sql");

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConversationSummary {
    pub id: String,
    pub title: String,
    pub project_id: Option<String>,
    pub model_mode: String,
    pub saved: bool,
    pub created_at: String,
    pub updated_at: String,
}

pub fn init_database(path: &Path) -> Result<Connection, String> {
    let conn = Connection::open(path).map_err(|e| format!("Failed to open SQLite: {e}"))?;
    conn.execute_batch("PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL;")
        .map_err(|e| format!("Failed to configure SQLite pragmas: {e}"))?;

    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS schema_migrations (
            version INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            applied_at TEXT NOT NULL
        );",
    )
    .map_err(|e| format!("Failed to initialize migrations table: {e}"))?;

    let applied: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM schema_migrations WHERE version = 1",
            [],
            |row| row.get(0),
        )
        .unwrap_or(0);

    if applied == 0 {
        conn.execute_batch(INITIAL_MIGRATION)
            .map_err(|e| format!("Migration 001 failed: {e}"))?;
        conn.execute(
            "INSERT INTO schema_migrations (version, name, applied_at) VALUES (1, 'initial_novair_schema', ?)",
            [chrono::Utc::now().to_rfc3339()],
        )
        .map_err(|e| format!("Failed to record migration 001: {e}"))?;
    }

    Ok(conn)
}

pub fn fetch_conversations(conn: &Connection) -> Result<Vec<ConversationSummary>, String> {
    let mut stmt = conn
        .prepare("SELECT id, title, project_id, model_mode, saved, created_at, updated_at FROM conversations ORDER BY updated_at DESC")
        .map_err(|e| e.to_string())?;

    let rows = stmt
        .query_map([], |row| {
            Ok(ConversationSummary {
                id: row.get(0)?,
                title: row.get(1)?,
                project_id: row.get(2)?,
                model_mode: row.get(3)?,
                saved: row.get::<_, i64>(4)? != 0,
                created_at: row.get(5)?,
                updated_at: row.get(6)?,
            })
        })
        .map_err(|e| e.to_string())?;

    let mut out = Vec::new();
    for item in rows {
        out.push(item.map_err(|e| e.to_string())?);
    }
    Ok(out)
}
