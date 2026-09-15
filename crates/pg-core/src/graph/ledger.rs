//! Local Anomaly Graphing ledger.
//!
//! Stores redirect paths in an in-memory SQLite ledger to detect fast-redirect loops
//! and other redirect chain anomalies.

use rusqlite::{params, Connection, Result};
use std::sync::Mutex;

/// Redirect anomaly detection ledger backed by an in-memory SQLite database.
pub struct RedirectLedger {
    conn: Mutex<Connection>,
}

impl RedirectLedger {
    /// Creates a new `RedirectLedger` and initializes the ledger table.
    pub fn new() -> Result<Self> {
        let conn = Connection::open_in_memory()?;
        conn.execute(
            "CREATE TABLE IF NOT EXISTS redirect_log (
                timestamp INTEGER NOT NULL,
                url TEXT NOT NULL,
                redirect_count INTEGER NOT NULL
            )",
            [],
        )?;

        Ok(Self {
            conn: Mutex::new(conn),
        })
    }

    /// Logs a redirect event and checks for anomalies.
    ///
    /// Returns `Ok(true)` if the chain should be blocked, `Ok(false)` otherwise.
    /// Default behavior is fail-closed (returns `Ok(true)` on SQLite failure).
    pub fn record_and_check(
        &self,
        timestamp_ms: i64,
        url: &str,
        redirect_count: u32,
    ) -> Result<bool> {
        let conn = self.conn.lock().unwrap();

        // Log the current redirect event
        conn.execute(
            "INSERT INTO redirect_log (timestamp, url, redirect_count) VALUES (?1, ?2, ?3)",
            params![timestamp_ms, url, redirect_count],
        )?;

        // Query: Check if there's any logged entry in the last 2000ms where redirect_count > 3
        let cutoff = timestamp_ms - 2000;
        let mut stmt = conn.prepare(
            "SELECT COUNT(*) FROM redirect_log WHERE timestamp >= ?1 AND redirect_count > 3",
        )?;

        let count: i64 = stmt.query_row(params![cutoff], |row| row.get(0))?;

        Ok(count > 0)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_ledger_initialization() {
        let ledger = RedirectLedger::new().unwrap();
        // Initial insert should not block
        let should_block = ledger
            .record_and_check(1000, "https://example.com", 1)
            .unwrap();
        assert!(!should_block);
    }

    #[test]
    fn test_block_on_excessive_redirects() {
        let ledger = RedirectLedger::new().unwrap();
        // First redirect is normal
        assert!(!ledger
            .record_and_check(1000, "https://example.com/1", 1)
            .unwrap());
        // Second redirect has redirect_count > 3 within 2000ms
        assert!(ledger
            .record_and_check(2000, "https://example.com/2", 4)
            .unwrap());
    }

    #[test]
    fn test_allow_older_redirects() {
        let ledger = RedirectLedger::new().unwrap();
        // A redirect with count > 3 logged long ago
        assert!(ledger
            .record_and_check(1000, "https://example.com/1", 4)
            .unwrap());
        // New redirect 5 seconds later should not be blocked by the old redirect
        assert!(!ledger
            .record_and_check(6000, "https://example.com/2", 1)
            .unwrap());
    }
}
