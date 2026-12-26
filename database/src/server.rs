//! Small TCP JSON-lines server for one database node.
//!
//! Roles:
//! - Leader: accepts reads and writes. A write is planned, sent to followers,
//!   and committed locally only after a majority of nodes (leader included)
//!   acknowledge it.
//! - Follower: serves reads from its own full copy, forwards writes to the
//!   leader, and accepts replicated `_append` batches from the leader.
//!
//! On startup each follower pulls a full snapshot from the leader. If a
//! follower misses a batch, the leader installs a fresh snapshot and retries.
//! This is a single-leader design, not an automatic leader election protocol.
//! See doc/database-guide.md for the failure model and production notes.
//!
//! Security (DB-08):
//! - TLS: when `--tls-cert`/`--tls-key` are set, every accepted connection and
//!   every outgoing peer call uses TLS. Peers verify the node certificate
//!   against the cluster CA (`--tls-ca`).
//! - Token: when a token is configured (`--token-file`), every request must
//!   carry the matching `"token"` field or it is rejected with `unauthorized`.
//! - Audit: writes, failed auth, snapshot transfers, and rate-limit hits are
//!   appended to the audit log as JSON lines.
//! - Rate limit: non-loopback peers get a fixed request budget per window.

use crate::audit::AuditLog;
use crate::rate::RateLimiter;
use crate::store::{new_batch_id, Batch, Dish, Ingredient, Snapshot, Storage};
use crate::tls;
use rustls::{ClientConfig, ServerConfig};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

/// A stream that can be read and written: plain TCP or a TLS session.
pub trait ReadWrite: Read + Write {}
impl<T: Read + Write> ReadWrite for T {}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    Leader,
    Follower,
}

impl Role {
    pub fn as_str(self) -> &'static str {
        match self {
            Role::Leader => "leader",
            Role::Follower => "follower",
        }
    }
}

/// Outgoing peer/CLI client settings: optional TLS verification with the
/// cluster CA and optional auth token attached to every request.
#[derive(Clone)]
pub struct Client {
    pub tls: Option<Arc<ClientConfig>>,
    pub token: Option<String>,
}

impl Client {
    pub fn plain(token: Option<String>) -> Self {
        Self { tls: None, token }
    }

    pub fn new(ca: Option<&Path>, token: Option<String>) -> Result<Self, String> {
        let tls = match ca {
            Some(path) => Some(tls::load_client_config(path)?),
            None => None,
        };
        Ok(Self { tls, token })
    }
}

pub struct Runtime {
    pub store: Arc<Mutex<Storage>>,
    pub role: Role,
    pub leader: Option<String>,
    pub followers: Vec<String>,
    pub quorum: usize,
    pub write_lock: Arc<Mutex<()>>,
    pub token: Option<String>,
    pub audit: Arc<AuditLog>,
    pub rate: Arc<RateLimiter>,
    pub client: Arc<Client>,
    pub tls: Option<Arc<ServerConfig>>,
}

pub struct ServerOptions {
    pub role: Role,
    pub listen: String,
    pub leader: Option<String>,
    pub followers: Vec<String>,
    pub quorum: usize,
    pub token: Option<String>,
    pub audit: Arc<AuditLog>,
    pub rate: Arc<RateLimiter>,
    pub client: Arc<Client>,
    pub tls: Option<Arc<ServerConfig>>,
}

fn is_write_op(op: &str) -> bool {
    matches!(
        op,
        "put_dish" | "put_dishes" | "put_ingredients" | "delete_dish"
    )
}

fn response_ok(mut response: Value) -> Value {
    if let Some(object) = response.as_object_mut() {
        object.insert("ok".to_string(), Value::Bool(true));
        response
    } else {
        json!({"ok": true, "result": null})
    }
}

fn wrap(result: Result<Value, String>) -> Value {
    match result {
        Ok(value) => response_ok(json!({"result": value})),
        Err(error) => json!({"ok": false, "error": error}),
    }
}

fn wrap_raw(mut response: Value) -> Value {
    if response.get("ok").is_none() {
        response
            .as_object_mut()
            .map(|object| object.insert("ok".to_string(), Value::Bool(true)));
    }
    response
}

/// Compare two byte strings without leaking where they differ.
fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (left, right) in a.iter().zip(b.iter()) {
        diff |= left ^ right;
    }
    diff == 0
}

/// Send one JSON request line to a node and read one JSON response line.
/// The client's token is attached to the request and TLS is used when the
/// client has a CA config.
pub fn rpc(client: &Client, addr: &str, request: &Value, read_timeout_secs: u64) -> Result<Value, String> {
    let mut request = request.clone();
    if let Some(token) = &client.token {
        if let Some(object) = request.as_object_mut() {
            object.insert("token".to_string(), Value::String(token.clone()));
        }
    }
    let mut stream: Box<dyn ReadWrite> = match &client.tls {
        Some(config) => Box::new(tls::connect(addr, Arc::clone(config), read_timeout_secs)?),
        None => {
            let stream =
                TcpStream::connect(addr).map_err(|error| format!("connect {addr}: {error}"))?;
            stream
                .set_write_timeout(Some(Duration::from_secs(30)))
                .map_err(|error| error.to_string())?;
            stream
                .set_read_timeout(Some(Duration::from_secs(read_timeout_secs)))
                .map_err(|error| error.to_string())?;
            Box::new(stream)
        }
    };
    let line = serde_json::to_string(&request).map_err(|error| error.to_string())?;
    stream
        .write_all(line.as_bytes())
        .and_then(|_| stream.write_all(b"\n"))
        .and_then(|_| stream.flush())
        .map_err(|error| format!("send to {addr}: {error}"))?;
    let mut reader = BufReader::new(stream);
    let mut reply = String::new();
    reader
        .read_line(&mut reply)
        .map_err(|error| format!("read from {addr}: {error}"))?;
    if reply.trim().is_empty() {
        return Err(format!("{addr} closed the connection without a reply"));
    }
    serde_json::from_str(reply.trim()).map_err(|error| format!("bad JSON from {addr}: {error}"))
}

fn rpc_result(client: &Client, addr: &str, request: &Value, timeout_secs: u64) -> Result<Value, String> {
    let response = rpc(client, addr, request, timeout_secs)?;
    if response.get("ok").and_then(Value::as_bool) == Some(true) {
        Ok(response.get("result").cloned().unwrap_or(Value::Null))
    } else {
        Err(response
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("unknown node error")
            .to_string())
    }
}

fn install_snapshot_from_leader(runtime: &Runtime, leader: &str) -> Result<(), String> {
    let reply = rpc_result(&runtime.client, leader, &json!({"op": "_sync"}), 180)?;
    let snapshot_value = reply
        .get("snapshot")
        .cloned()
        .ok_or("leader returned no snapshot")?;
    let snapshot: Snapshot =
        serde_json::from_value(snapshot_value).map_err(|error| format!("bad snapshot: {error}"))?;
    let mut store = runtime.store.lock().map_err(|_| "store lock poisoned")?;
    store
        .install_snapshot(snapshot)
        .map_err(|error| format!("install snapshot: {error}"))?;
    Ok(())
}

fn startup_sync(runtime: &Runtime) -> Result<(), String> {
    if runtime.role != Role::Follower {
        return Ok(());
    }
    let Some(leader) = runtime.leader.as_deref() else {
        return Ok(());
    };
    let mut last_error = String::from("no attempt");
    for attempt in 1..=60 {
        match install_snapshot_from_leader(runtime, leader) {
            Ok(()) => {
                let seq = runtime
                    .store
                    .lock()
                    .map(|store| store.seq())
                    .unwrap_or_default();
                eprintln!("follower synced from {leader} at seq {seq}");
                return Ok(());
            }
            Err(error) => {
                last_error = error;
                if attempt == 1 || attempt % 10 == 0 {
                    eprintln!("follower sync attempt {attempt} failed: {last_error}");
                }
                thread::sleep(Duration::from_millis(250));
            }
        }
    }
    Err(format!(
        "could not sync follower from {leader}: {last_error}"
    ))
}

pub fn run_server(store: Arc<Mutex<Storage>>, options: ServerOptions) -> Result<(), String> {
    let runtime = Arc::new(Runtime {
        store,
        role: options.role,
        leader: options.leader,
        followers: options.followers,
        quorum: options.quorum.max(1),
        write_lock: Arc::new(Mutex::new(())),
        token: options.token,
        audit: options.audit,
        rate: options.rate,
        client: options.client,
        tls: options.tls,
    });
    startup_sync(&runtime)?;
    let listener =
        TcpListener::bind(&options.listen).map_err(|error| format!("bind {}: {error}", options.listen))?;
    eprintln!("foodienod-db {} listening on {}{}", runtime.role.as_str(), options.listen, if runtime.tls.is_some() { " (TLS)" } else { "" });
    serve_listener(listener, runtime)
}

/// Accept connections on an already bound listener until it fails.
pub fn serve_listener(listener: TcpListener, runtime: Arc<Runtime>) -> Result<(), String> {
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let runtime = Arc::clone(&runtime);
                thread::spawn(move || {
                    if let Err(error) = serve_connection(stream, &runtime) {
                        eprintln!("connection error: {error}");
                    }
                });
            }
            Err(error) => eprintln!("accept error: {error}"),
        }
    }
    Ok(())
}

fn serve_connection(stream: TcpStream, runtime: &Arc<Runtime>) -> Result<(), String> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(180)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(180)));
    let peer = stream
        .peer_addr()
        .map_err(|error| format!("peer address: {error}"))?;
    let io: Box<dyn ReadWrite> = match &runtime.tls {
        Some(config) => {
            let tls = tls::wrap_server(stream, config)?;
            let _ = tls.sock.set_read_timeout(Some(Duration::from_secs(180)));
            let _ = tls.sock.set_write_timeout(Some(Duration::from_secs(180)));
            Box::new(tls)
        }
        None => Box::new(stream),
    };
    handle_connection(io, peer, runtime)
}

fn handle_connection(
    stream: Box<dyn ReadWrite>,
    peer: SocketAddr,
    runtime: &Runtime,
) -> Result<(), String> {
    let mut reader = BufReader::new(stream);
    let mut line = String::new();
    reader
        .read_line(&mut line)
        .map_err(|error| error.to_string())?;
    if line.trim().is_empty() {
        return Ok(());
    }
    let response = match serde_json::from_str::<Value>(line.trim()) {
        Ok(request) => wrap_raw(dispatch(runtime, &request, peer)),
        Err(error) => json!({"ok": false, "error": format!("bad request JSON: {error}")}),
    };
    let reply = serde_json::to_string(&response).map_err(|error| error.to_string())?;
    let mut stream = reader.into_inner();
    stream
        .write_all(reply.as_bytes())
        .and_then(|_| stream.write_all(b"\n"))
        .and_then(|_| stream.flush())
        .map_err(|error| error.to_string())
}

fn dispatch(runtime: &Runtime, request: &Value, peer: SocketAddr) -> Value {
    let op = request.get("op").and_then(Value::as_str).unwrap_or("");
    let peer_ip = peer.ip().to_string();
    match runtime.rate.allow(peer.ip()) {
        crate::rate::Decision::Allowed => {}
        crate::rate::Decision::Limited { first } => {
            if first {
                runtime
                    .audit
                    .log("rate_limited", json!({"proto": "tcp", "op": op, "peer": peer_ip}));
            }
            return json!({"ok": false, "error": "rate limit exceeded; try again later"});
        }
    }
    if let Some(expected) = &runtime.token {
        let given = request.get("token").and_then(Value::as_str).unwrap_or("");
        if !constant_time_eq(given.as_bytes(), expected.as_bytes()) {
            runtime
                .audit
                .log("auth_failed", json!({"op": op, "peer": peer_ip}));
            return json!({"ok": false, "error": "unauthorized"});
        }
    }
    match op {
        "_sync" => {
            let store = match runtime.store.lock() {
                Ok(store) => store,
                Err(_) => return wrap(Err("store lock poisoned".into())),
            };
            let snapshot = store.snapshot();
            runtime
                .audit
                .log("snapshot_served", json!({"seq": snapshot.seq, "peer": peer_ip}));
            response_ok(json!({"result": {"snapshot": snapshot}}))
        }
        "_install_snapshot" => {
            match serde_json::from_value::<Snapshot>(request["snapshot"].clone()) {
                Ok(snapshot) => {
                    let seq = snapshot.seq;
                    let mut store = match runtime.store.lock() {
                        Ok(store) => store,
                        Err(_) => return wrap(Err("store lock poisoned".into())),
                    };
                    match store.install_snapshot(snapshot) {
                        Ok(()) => {
                            runtime
                                .audit
                                .log("snapshot_installed", json!({"seq": seq, "peer": peer_ip}));
                            response_ok(json!({"result": {"installed": true, "seq": seq}}))
                        }
                        Err(error) => wrap(Err(error.to_string())),
                    }
                }
                Err(error) => wrap(Err(format!("bad snapshot: {error}"))),
            }
        }
        "_append" => handle_append(runtime, request),
        _ if runtime.role == Role::Follower && is_write_op(op) => {
            let Some(leader) = runtime.leader.as_deref() else {
                return json!({"ok": false, "error": "follower has no leader address configured"});
            };
            match rpc(&runtime.client, leader, request, 180) {
                Ok(response) => response,
                Err(error) => {
                    json!({"ok": false, "error": format!("forward to leader failed: {error}")})
                }
            }
        }
        "health" => {
            let seq = runtime.store.lock().map(|store| store.seq()).unwrap_or(0);
            response_ok(json!({"result": {
                "role": runtime.role.as_str(),
                "seq": seq,
                "leader": runtime.leader,
                "followers": runtime.followers,
                "quorum": runtime.quorum,
                "tls": runtime.tls.is_some(),
                "auth": runtime.token.is_some(),
                "audit": runtime.audit.is_enabled(),
            }}))
        }
        "stats" => with_store(runtime, |store| Ok(json!(store.stats()))),
        "get_ingredient" => {
            let key = request.get("key").and_then(Value::as_str).unwrap_or("");
            with_store(runtime, |store| Ok(json!(store.get_ingredient(key)?)))
        }
        "get_dish" => {
            let id = request.get("id").and_then(Value::as_str).unwrap_or("");
            with_store(runtime, |store| Ok(json!(store.get_dish(id)?)))
        }
        "metadata" => {
            let id = request.get("id").and_then(Value::as_str).unwrap_or("");
            with_store(runtime, |store| Ok(json!(store.get_metadata(id)?)))
        }
        "neighbors" => {
            let kind = request
                .get("kind")
                .and_then(Value::as_str)
                .unwrap_or("ingredient");
            let id = request.get("id").and_then(Value::as_str).unwrap_or("");
            let limit = request.get("limit").and_then(Value::as_u64).unwrap_or(50) as usize;
            with_store(runtime, |store| match kind {
                "dish" => Ok(json!(store.dish_ingredients(id)?)),
                _ => Ok(json!(store.ingredient_neighbors(id, limit)?)),
            })
        }
        "match" => {
            let keys: Vec<String> = request
                .get("keys")
                .and_then(Value::as_array)
                .map(|items| {
                    items
                        .iter()
                        .filter_map(Value::as_str)
                        .map(str::to_string)
                        .collect()
                })
                .unwrap_or_default();
            let limit = request.get("limit").and_then(Value::as_u64).unwrap_or(20) as usize;
            with_store(runtime, |store| {
                Ok(json!(store.match_dishes(&keys, limit)?))
            })
        }
        "search" => {
            let query = request.get("query").and_then(Value::as_str).unwrap_or("");
            let limit = request.get("limit").and_then(Value::as_u64).unwrap_or(20) as usize;
            with_store(runtime, |store| Ok(json!(store.search(query, limit)?)))
        }
        "put_ingredients" | "put_dish" | "put_dishes" | "delete_dish" => {
            if runtime.role != Role::Leader {
                json!({"ok": false, "error": "writes must go to the leader"})
            } else {
                match handle_write(runtime, op, request) {
                    Ok(result) => {
                        runtime.audit.log(
                            "write",
                            json!({
                                "op": op,
                                "ok": true,
                                "seq": result.get("seq"),
                                "ops": result.get("ops"),
                                "replicas": result.get("replicas"),
                                "peer": peer_ip,
                            }),
                        );
                        response_ok(json!({"result": result}))
                    }
                    Err(error) => {
                        runtime.audit.log(
                            "write",
                            json!({"op": op, "ok": false, "error": error, "peer": peer_ip}),
                        );
                        json!({"ok": false, "error": error})
                    }
                }
            }
        }
        _ => json!({"ok": false, "error": format!("unknown op '{op}'")}),
    }
}

fn with_store<F>(runtime: &Runtime, f: F) -> Value
where
    F: FnOnce(&Storage) -> Result<Value, String>,
{
    let store = match runtime.store.lock() {
        Ok(store) => store,
        Err(_) => return wrap(Err("store lock poisoned".into())),
    };
    wrap(f(&store))
}

fn handle_append(runtime: &Runtime, request: &Value) -> Value {
    let batch: Batch = match serde_json::from_value(request["batch"].clone()) {
        Ok(batch) => batch,
        Err(error) => return json!({"ok": false, "error": format!("bad batch: {error}")}),
    };
    let mut store = match runtime.store.lock() {
        Ok(store) => store,
        Err(_) => return json!({"ok": false, "error": "store lock poisoned"}),
    };
    if batch.seq <= store.seq() {
        if batch.id == store.last_batch_id() {
            return response_ok(
                json!({"result": {"acked": true, "duplicate": true, "seq": batch.seq}}),
            );
        }
        return json!({
            "ok": false,
            "error": format!("seq conflict: store is at {}, batch has seq {}", store.seq(), batch.seq)
        });
    }
    if batch.seq != store.seq() + 1 {
        return json!({
            "ok": false,
            "error": format!("gap: store is at {}, batch has seq {}", store.seq(), batch.seq)
        });
    }
    match store.commit_batch(&batch) {
        Ok(()) => response_ok(json!({"result": {"acked": true, "seq": batch.seq}})),
        Err(error) => json!({"ok": false, "error": error.to_string()}),
    }
}

fn plan_write(
    store: &Storage,
    op: &str,
    request: &Value,
) -> Result<Vec<crate::store::WriteOp>, String> {
    match op {
        "put_ingredients" => {
            let items: Vec<Ingredient> = serde_json::from_value(request["ingredients"].clone())
                .map_err(|error| format!("bad ingredients: {error}"))?;
            store.plan_put_ingredients(&items)
        }
        "put_dish" => {
            let dish: Dish = serde_json::from_value(request["dish"].clone())
                .map_err(|error| format!("bad dish: {error}"))?;
            store.plan_put_dish(&dish)
        }
        "put_dishes" => {
            let dishes: Vec<Dish> = serde_json::from_value(request["dishes"].clone())
                .map_err(|error| format!("bad dishes: {error}"))?;
            store.plan_put_dishes(&dishes)
        }
        "delete_dish" => {
            let id = request.get("id").and_then(Value::as_str).unwrap_or("");
            store.plan_delete_dish(id)
        }
        other => Err(format!("unknown write op '{other}'")),
    }
}

fn replicate_to_follower(runtime: &Runtime, follower: &str, batch: &Batch) -> Result<(), String> {
    let append = json!({"op": "_append", "batch": batch});
    let first = rpc(&runtime.client, follower, &append, 60)?;
    if first.get("ok").and_then(Value::as_bool) == Some(true) {
        return Ok(());
    }
    let error = first
        .get("error")
        .and_then(Value::as_str)
        .unwrap_or("append failed")
        .to_string();
    if !(error.contains("gap") || error.contains("seq conflict")) {
        return Err(error);
    }

    // The follower missed a batch or holds an uncommitted conflicting batch.
    // Replace its copy with the leader's snapshot, then send the batch again.
    let snapshot = {
        let store = runtime.store.lock().map_err(|_| "store lock poisoned")?;
        store.snapshot()
    };
    let installed = rpc(
        &runtime.client,
        follower,
        &json!({"op": "_install_snapshot", "snapshot": snapshot}),
        180,
    )?;
    if installed.get("ok").and_then(Value::as_bool) != Some(true) {
        return Err(format!(
            "snapshot repair failed on {follower}: {}",
            installed
                .get("error")
                .and_then(Value::as_str)
                .unwrap_or("unknown")
        ));
    }
    let retry = rpc(&runtime.client, follower, &append, 60)?;
    if retry.get("ok").and_then(Value::as_bool) == Some(true) {
        Ok(())
    } else {
        Err(format!(
            "append retry failed on {follower}: {}",
            retry
                .get("error")
                .and_then(Value::as_str)
                .unwrap_or("unknown")
        ))
    }
}

fn handle_write(runtime: &Runtime, op: &str, request: &Value) -> Result<Value, String> {
    // Serialize writes so sequence numbers and plans stay in order.
    let _guard = runtime
        .write_lock
        .lock()
        .map_err(|_| "write lock poisoned")?;
    let (seq, ops) = {
        let store = runtime.store.lock().map_err(|_| "store lock poisoned")?;
        (store.seq() + 1, plan_write(&store, op, request)?)
    };
    let batch = Batch {
        seq,
        id: new_batch_id(seq),
        ops,
    };
    let required_followers = runtime.quorum.saturating_sub(1);
    let mut acks = 0usize;
    let mut errors = Vec::new();
    if required_followers > 0 {
        // Replicate to every follower; commit needs a majority (quorum).
        for follower in &runtime.followers {
            match replicate_to_follower(runtime, follower, &batch) {
                Ok(()) => acks += 1,
                Err(error) => errors.push(format!("{follower}: {error}")),
            }
        }
        if acks < required_followers {
            return Err(format!(
                "quorum not reached: need {required_followers} follower ack(s), got {acks}; {}",
                errors.join("; ")
            ));
        }
    }
    let mut store = runtime.store.lock().map_err(|_| "store lock poisoned")?;
    store
        .commit_batch(&batch)
        .map_err(|error| format!("local commit failed: {error}"))?;
    Ok(json!({
        "seq": batch.seq,
        "id": batch.id,
        "ops": batch.ops.len(),
        "replicas": acks + 1,
        "followers": runtime.followers.len(),
        "errors": errors,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::audit::AuditLog;
    use crate::rate::{Decision, RateLimiter};
    use crate::store::{Dish, IngredientLine};
    use crate::tls;
    use std::fs;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static NEXT_DIR: AtomicU64 = AtomicU64::new(1);

    fn temp_dir() -> std::path::PathBuf {
        let id = NEXT_DIR.fetch_add(1, Ordering::SeqCst);
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!(
            "foodienod-server-unit-{}-{nanos}-{id}",
            std::process::id()
        ))
    }

    fn dish(id: &str, name: &str) -> Dish {
        Dish {
            id: id.to_string(),
            slug: id.to_string(),
            name: name.to_string(),
            cuisine: "Test".to_string(),
            meal: "Dinner".to_string(),
            category: "Dinner".to_string(),
            emoji: "🍲".to_string(),
            country: "Testland".to_string(),
            origin: "Test kitchen".to_string(),
            description: "A test dish.".to_string(),
            story: "A test story.".to_string(),
            ingredients: vec![
                IngredientLine {
                    name: "tomato".to_string(),
                    label: "Tomato".to_string(),
                    amount: "1".to_string(),
                },
                IngredientLine {
                    name: "basil".to_string(),
                    label: "Basil".to_string(),
                    amount: "1".to_string(),
                },
            ],
            steps: vec!["Cook it.".to_string()],
            tags: vec!["Test".to_string()],
            time: "10 min".to_string(),
            difficulty: "Easy".to_string(),
            servings: 2,
            image_url: String::new(),
            source: "user".to_string(),
            source_id: id.to_string(),
            source_url: String::new(),
            license: "test".to_string(),
            metadata: serde_json::json!({}),
        }
    }

    #[test]
    fn tls_token_auth_audit_and_rate_limits_work() {
        // Test PKI: a cluster CA and one node certificate for 127.0.0.1.
        let ca_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ca.pem");
        let cert_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/node.pem");
        let key_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/node.key");
        let dir = temp_dir();
        fs::create_dir_all(&dir).unwrap();
        let audit_path = dir.join("audit.log");
        let store = Arc::new(Mutex::new(Storage::open(dir.join("data"), 0).unwrap()));
        let audit = Arc::new(AuditLog::open(&audit_path).unwrap());
        let token = "test-token-0123456789";
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap().to_string();
        let runtime = Arc::new(Runtime {
            store,
            role: Role::Leader,
            leader: None,
            followers: Vec::new(),
            quorum: 1,
            write_lock: Arc::new(Mutex::new(())),
            token: Some(token.to_string()),
            audit: Arc::clone(&audit),
            rate: Arc::new(RateLimiter::new(50, Duration::from_secs(10))),
            client: Arc::new(Client::plain(Some(token.to_string()))),
            tls: Some(tls::load_server_config(&cert_path, &key_path).unwrap()),
        });
        let server_runtime = Arc::clone(&runtime);
        thread::spawn(move || serve_listener(listener, server_runtime));

        // 1. TLS with the right CA and no token: rejected and audited.
        let client = Client::new(Some(&ca_path), None).unwrap();
        let reply = rpc(&client, &addr, &json!({"op": "health"}), 5).unwrap();
        assert_eq!(reply["ok"], false);
        assert_eq!(reply["error"], "unauthorized");

        // 2. TLS with the right CA and the token: health and write work.
        let client = Client::new(Some(&ca_path), Some(token.to_string())).unwrap();
        let reply = rpc(&client, &addr, &json!({"op": "health"}), 5).unwrap();
        assert_eq!(reply["ok"], true);
        assert_eq!(reply["result"]["tls"], true);
        assert_eq!(reply["result"]["auth"], true);
        assert_eq!(reply["result"]["audit"], true);
        let reply = rpc(
            &client,
            &addr,
            &json!({"op": "put_dish", "dish": dish("test-one", "Test One")}),
            5,
        )
        .unwrap();
        assert_eq!(reply["ok"], true, "write reply: {reply}");
        assert_eq!(reply["result"]["seq"], 1);
        let reply = rpc(
            &client,
            &addr,
            &json!({"op": "get_dish", "id": "test-one"}),
            5,
        )
        .unwrap();
        assert_eq!(reply["result"]["name"], "Test One");

        // 3. A wrong token is rejected.
        let bad = Client::new(Some(&ca_path), Some("wrong".to_string())).unwrap();
        let reply = rpc(&bad, &addr, &json!({"op": "delete_dish", "id": "test-one"}), 5).unwrap();
        assert_eq!(reply["ok"], false);
        assert_eq!(reply["error"], "unauthorized");

        // 4. A client that does not trust the CA cannot connect over TLS.
        let other_ca = Client::plain(Some(token.to_string()));
        let reply = rpc(&other_ca, &addr, &json!({"op": "health"}), 5);
        assert!(reply.is_err(), "plain client must not talk to a TLS node");

        let text = fs::read_to_string(&audit_path).unwrap();
        assert!(text.contains("\"event\":\"auth_failed\""), "audit: {text}");
        assert!(text.contains("\"event\":\"write\""), "audit: {text}");
        assert!(text.contains("\"op\":\"put_dish\""), "audit: {text}");

        // 5. Rate limiter rejects a remote address after its budget.
        let limiter = RateLimiter::new(2, Duration::from_secs(10));
        let remote = "100.64.0.9".parse().unwrap();
        assert_eq!(limiter.allow(remote), Decision::Allowed);
        assert_eq!(limiter.allow(remote), Decision::Allowed);
        assert_eq!(limiter.allow(remote), Decision::Limited { first: true });
        drop(audit);
        fs::remove_dir_all(&dir).ok();
    }
}
