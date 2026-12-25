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

use crate::store::{new_batch_id, Batch, Dish, Ingredient, Snapshot, Storage};
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Write};
use std::net::{TcpListener, TcpStream};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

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

pub struct Runtime {
    pub store: Arc<Mutex<Storage>>,
    pub role: Role,
    pub leader: Option<String>,
    pub followers: Vec<String>,
    pub quorum: usize,
    pub write_lock: Arc<Mutex<()>>,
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

/// Send one JSON request line to a node and read one JSON response line.
pub fn rpc(addr: &str, request: &Value, read_timeout_secs: u64) -> Result<Value, String> {
    let mut stream =
        TcpStream::connect(addr).map_err(|error| format!("connect {addr}: {error}"))?;
    stream
        .set_write_timeout(Some(Duration::from_secs(30)))
        .map_err(|error| error.to_string())?;
    stream
        .set_read_timeout(Some(Duration::from_secs(read_timeout_secs)))
        .map_err(|error| error.to_string())?;
    let line = serde_json::to_string(request).map_err(|error| error.to_string())?;
    stream
        .write_all(line.as_bytes())
        .and_then(|_| stream.write_all(b"\n"))
        .and_then(|_| stream.flush())
        .map_err(|error| format!("send to {addr}: {error}"))?;
    let mut reader = BufReader::new(stream.try_clone().map_err(|error| error.to_string())?);
    let mut reply = String::new();
    reader
        .read_line(&mut reply)
        .map_err(|error| format!("read from {addr}: {error}"))?;
    if reply.trim().is_empty() {
        return Err(format!("{addr} closed the connection without a reply"));
    }
    serde_json::from_str(reply.trim()).map_err(|error| format!("bad JSON from {addr}: {error}"))
}

fn rpc_result(addr: &str, request: &Value, timeout_secs: u64) -> Result<Value, String> {
    let response = rpc(addr, request, timeout_secs)?;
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
    let reply = rpc_result(leader, &json!({"op": "_sync"}), 180)?;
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

pub fn run_server(
    store: Arc<Mutex<Storage>>,
    role: Role,
    listen: &str,
    leader: Option<String>,
    followers: Vec<String>,
    quorum: usize,
) -> Result<(), String> {
    let runtime = Arc::new(Runtime {
        store,
        role,
        leader,
        followers,
        quorum: quorum.max(1),
        write_lock: Arc::new(Mutex::new(())),
    });
    startup_sync(&runtime)?;
    let listener = TcpListener::bind(listen).map_err(|error| format!("bind {listen}: {error}"))?;
    eprintln!("foodienod-db {} listening on {listen}", role.as_str());
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let runtime = Arc::clone(&runtime);
                thread::spawn(move || {
                    if let Err(error) = handle_connection(stream, &runtime) {
                        eprintln!("connection error: {error}");
                    }
                });
            }
            Err(error) => eprintln!("accept error: {error}"),
        }
    }
    Ok(())
}

fn handle_connection(mut stream: TcpStream, runtime: &Runtime) -> Result<(), String> {
    let _ = stream.set_read_timeout(Some(Duration::from_secs(180)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(180)));
    let mut reader = BufReader::new(stream.try_clone().map_err(|error| error.to_string())?);
    let mut line = String::new();
    reader
        .read_line(&mut line)
        .map_err(|error| error.to_string())?;
    if line.trim().is_empty() {
        return Ok(());
    }
    let response = match serde_json::from_str::<Value>(line.trim()) {
        Ok(request) => wrap_raw(dispatch(runtime, &request)),
        Err(error) => json!({"ok": false, "error": format!("bad request JSON: {error}")}),
    };
    let reply = serde_json::to_string(&response).map_err(|error| error.to_string())?;
    stream
        .write_all(reply.as_bytes())
        .and_then(|_| stream.write_all(b"\n"))
        .and_then(|_| stream.flush())
        .map_err(|error| error.to_string())
}

fn dispatch(runtime: &Runtime, request: &Value) -> Value {
    let op = request.get("op").and_then(Value::as_str).unwrap_or("");
    match op {
        "_sync" => {
            let store = match runtime.store.lock() {
                Ok(store) => store,
                Err(_) => return wrap(Err("store lock poisoned".into())),
            };
            let snapshot = store.snapshot();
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
                        Ok(()) => response_ok(json!({"result": {"installed": true, "seq": seq}})),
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
            match rpc(leader, request, 180) {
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
                    Ok(result) => response_ok(json!({"result": result})),
                    Err(error) => json!({"ok": false, "error": error}),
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
    let first = rpc(follower, &append, 60)?;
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
    let retry = rpc(follower, &append, 60)?;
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
        // A write that only touches one node? No, replicate to every follower.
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
