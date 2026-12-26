//! Append-only JSON-lines audit log for the database node.
//!
//! Each line is one JSON object with a `ts` field (Unix seconds), an `event`
//! name, and fields about what happened. Events: `write` (committed or
//! failed), `auth_failed`, `rate_limited`, `snapshot_installed`,
//! `snapshot_served`. The file is opened in append mode; a missing file is
//! created. Write errors print to stderr and never stop the node.

use serde_json::{json, Value};
use std::fs::{File, OpenOptions};
use std::io::Write;
use std::path::Path;
use std::sync::Mutex;
use std::time::{SystemTime, UNIX_EPOCH};

pub struct AuditLog {
    file: Option<Mutex<File>>,
}

impl AuditLog {
    pub fn disabled() -> Self {
        Self { file: None }
    }

    pub fn open(path: &Path) -> Result<Self, String> {
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .open(path)
            .map_err(|error| format!("open audit log {}: {error}", path.display()))?;
        Ok(Self {
            file: Some(Mutex::new(file)),
        })
    }

    pub fn is_enabled(&self) -> bool {
        self.file.is_some()
    }

    pub fn log(&self, event: &str, fields: Value) {
        let Some(file) = &self.file else {
            return;
        };
        let mut record = match fields {
            Value::Object(map) => map,
            _ => serde_json::Map::new(),
        };
        record.insert("ts".to_string(), json!(unix_seconds()));
        record.insert("event".to_string(), json!(event));
        let line = match serde_json::to_string(&Value::Object(record)) {
            Ok(line) => line,
            Err(error) => {
                eprintln!("audit log serialize error: {error}");
                return;
            }
        };
        let mut file = match file.lock() {
            Ok(file) => file,
            Err(_) => {
                eprintln!("audit log lock poisoned");
                return;
            }
        };
        if let Err(error) = file
            .write_all(line.as_bytes())
            .and_then(|_| file.write_all(b"\n"))
            .and_then(|_| file.flush())
        {
            eprintln!("audit log write error: {error}");
        }
    }
}

fn unix_seconds() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};

    static NEXT: AtomicU64 = AtomicU64::new(1);

    #[test]
    fn audit_log_appends_json_lines() {
        let id = NEXT.fetch_add(1, Ordering::SeqCst);
        let dir = std::env::temp_dir().join(format!(
            "foodienod-audit-unit-{}-{id}",
            std::process::id()
        ));
        fs::create_dir_all(&dir).unwrap();
        let path = dir.join("audit.log");
        let log = AuditLog::open(&path).unwrap();
        log.log("auth_failed", json!({"op": "put_dish", "peer": "100.64.0.9"}));
        log.log("write", json!({"op": "put_dish", "ok": true, "seq": 91}));
        let text = fs::read_to_string(&path).unwrap();
        let lines: Vec<&str> = text.lines().collect();
        assert_eq!(lines.len(), 2);
        let first: Value = serde_json::from_str(lines[0]).unwrap();
        assert_eq!(first["event"], "auth_failed");
        assert_eq!(first["peer"], "100.64.0.9");
        assert!(first["ts"].as_u64().unwrap() > 0);
        let second: Value = serde_json::from_str(lines[1]).unwrap();
        assert_eq!(second["event"], "write");
        assert_eq!(second["seq"], 91);
        drop(log);
        fs::remove_dir_all(&dir).ok();
    }
}
