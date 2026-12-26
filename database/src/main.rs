//! Foodienod database command line.
//!
//! Run `foodienod-db --help` for the command list. Operations that need a
//! running cluster use `--endpoint host:port` (default 127.0.0.1:7101);
//! `import --data-dir` and `snapshot` work directly on one data directory.
//!
//! Security flags (DB-08):
//! - `--tls-ca FILE` (or env `FOODIENOD_TLS_CA`): verify the node certificate
//!   with the cluster CA and connect over TLS. Use the same flag on `serve` so
//!   peer nodes are verified.
//! - `--token-file FILE` (or env `FOODIENOD_TOKEN`): token attached to every
//!   request. `serve` also uses it to require a token from every caller.

use foodienod_db::audit::AuditLog;
use foodienod_db::http;
use foodienod_db::rate::{RateLimiter, HTTP_RATE_LIMIT, RATE_WINDOW, TCP_RATE_LIMIT};
use foodienod_db::server::{rpc, run_server, Client, Role, ServerOptions};
use foodienod_db::store::{Catalog, Dish, Storage};
use foodienod_db::tls;
use serde_json::{json, Value};
use std::collections::HashMap;
use std::fs;
use std::net::TcpListener;
use std::path::Path;
use std::sync::{Arc, Mutex};
use std::thread;

const DEFAULT_ENDPOINT: &str = "127.0.0.1:7101";
const IMPORT_CHUNK: usize = 100;

fn usage() -> &'static str {
    "foodienod-db — custom B-tree graph database\n\
\n\
Start nodes:\n\
  foodienod-db serve --role leader|follower --listen ADDR --data-dir DIR [--leader ADDR] [--followers A,B] [--cluster-size N] [--snapshot-every N] [--http-listen ADDR]\n\
                     [--tls-cert FILE --tls-key FILE --tls-ca FILE] [--token-file FILE] [--audit-log FILE]\n\
\n\
Data:\n\
  foodienod-db import --catalog FILE (--endpoint ADDR | --data-dir DIR) [--max-dishes N]\n\
  foodienod-db snapshot --data-dir DIR\n\
  foodienod-db put-dish FILE [--endpoint ADDR]\n\
  foodienod-db delete-dish ID [--endpoint ADDR]\n\
\n\
Read:\n\
  foodienod-db health [--endpoint ADDR]\n\
  foodienod-db stats [--endpoint ADDR]\n\
  foodienod-db get-ingredient KEY [--endpoint ADDR]\n\
  foodienod-db get-dish ID [--endpoint ADDR]\n\
  foodienod-db metadata ID [--endpoint ADDR]\n\
  foodienod-db neighbors ID [--kind ingredient|dish] [--limit N] [--endpoint ADDR]\n\
  foodienod-db match KEY [KEY ...] [--limit N] [--endpoint ADDR]\n\
  foodienod-db search QUERY [--limit N] [--endpoint ADDR]\n\
\n\
Security flags for node commands: --tls-ca FILE (or FOODIENOD_TLS_CA), --token-file FILE (or FOODIENOD_TOKEN).\n\
\n\
Examples:\n\
  foodienod-db serve --role leader --listen 127.0.0.1:7101 --data-dir .data/cluster/node1 --followers 127.0.0.1:7102,127.0.0.1:7103 --http-listen 127.0.0.1:7104\n\
  foodienod-db import --catalog data/catalog/catalog.json --endpoint 127.0.0.1:7101\n\
  curl 'http://127.0.0.1:7104/api/graph?limit=16'\n\
  foodienod-db match tomato basil --endpoint 127.0.0.1:7102 --tls-ca ca.crt --token-file token\n\
  foodienod-db search \"miso soup\" --endpoint 127.0.0.1:7103 --tls-ca ca.crt --token-file token\n\
"
}

fn parse_args(args: &[String]) -> (HashMap<String, String>, Vec<String>) {
    let mut flags = HashMap::new();
    let mut positional = Vec::new();
    let mut index = 0;
    while index < args.len() {
        let arg = &args[index];
        if let Some(name) = arg.strip_prefix("--") {
            let value = args.get(index + 1).cloned().unwrap_or_default();
            flags.insert(name.to_string(), value);
            index += 2;
        } else {
            positional.push(arg.clone());
            index += 1;
        }
    }
    (flags, positional)
}

fn flag(flags: &HashMap<String, String>, name: &str) -> Option<String> {
    flags.get(name).cloned().filter(|value| !value.is_empty())
}

fn endpoint(flags: &HashMap<String, String>) -> String {
    flag(flags, "endpoint").unwrap_or_else(|| DEFAULT_ENDPOINT.to_string())
}

fn token_from(flags: &HashMap<String, String>) -> Result<Option<String>, String> {
    if let Some(path) = flag(flags, "token-file") {
        let raw = fs::read_to_string(&path).map_err(|error| format!("read token file {path}: {error}"))?;
        let token = raw.trim().to_string();
        if token.is_empty() {
            return Err(format!("token file {path} is empty"));
        }
        return Ok(Some(token));
    }
    match std::env::var("FOODIENOD_TOKEN") {
        Ok(value) if !value.trim().is_empty() => Ok(Some(value.trim().to_string())),
        _ => Ok(None),
    }
}

fn ca_from(flags: &HashMap<String, String>) -> Option<String> {
    flag(flags, "tls-ca").or_else(|| {
        std::env::var("FOODIENOD_TLS_CA")
            .ok()
            .filter(|value| !value.trim().is_empty())
    })
}

fn client_from(flags: &HashMap<String, String>) -> Result<Client, String> {
    let token = token_from(flags)?;
    let ca = ca_from(flags);
    Client::new(ca.as_deref().map(Path::new), token)
}

fn rpc_result(client: &Client, endpoint: &str, request: &Value) -> Result<Value, String> {
    let response = rpc(client, endpoint, request, 240)?;
    if response.get("ok").and_then(Value::as_bool) == Some(true) {
        Ok(response.get("result").cloned().unwrap_or(Value::Null))
    } else {
        Err(response
            .get("error")
            .and_then(Value::as_str)
            .unwrap_or("unknown database error")
            .to_string())
    }
}

fn print_json(value: &Value) -> Result<(), String> {
    println!(
        "{}",
        serde_json::to_string_pretty(value).map_err(|error| error.to_string())?
    );
    Ok(())
}

fn load_catalog(path: &str) -> Result<Catalog, String> {
    let bytes = fs::read(path).map_err(|error| format!("read {path}: {error}"))?;
    serde_json::from_slice(&bytes).map_err(|error| format!("parse catalog {path}: {error}"))
}

fn run_import(flags: &HashMap<String, String>) -> Result<(), String> {
    let path = flag(flags, "catalog").ok_or("import needs --catalog FILE")?;
    let catalog = load_catalog(&path)?;
    let max_dishes: Option<usize> = flag(flags, "max-dishes").and_then(|value| value.parse().ok());
    let dishes: Vec<Dish> = match max_dishes {
        Some(limit) => catalog.dishes.into_iter().take(limit).collect(),
        None => catalog.dishes,
    };
    let total_dishes = dishes.len();
    let ingredient_count = catalog.ingredients.len();
    eprintln!(
        "catalog: {} ingredients, {} dishes to load",
        ingredient_count, total_dishes
    );

    if let Some(endpoint) = flag(flags, "endpoint") {
        let client = client_from(flags)?;
        let reply = rpc_result(
            &client,
            &endpoint,
            &json!({"op": "put_ingredients", "ingredients": catalog.ingredients}),
        )?;
        eprintln!(
            "ingredients stored: {}",
            reply.get("ops").and_then(Value::as_u64).unwrap_or(0)
        );
        let mut done = 0usize;
        for chunk in dishes.chunks(IMPORT_CHUNK) {
            rpc_result(&client, &endpoint, &json!({"op": "put_dishes", "dishes": chunk}))
                .map_err(|error| format!("import failed after {done} dishes: {error}"))?;
            done += chunk.len();
            if done % 500 < IMPORT_CHUNK || done == total_dishes {
                eprintln!("imported {done}/{total_dishes} dishes");
            }
        }
        let stats = rpc_result(&client, &endpoint, &json!({"op": "stats"}))?;
        print_json(&stats)?;
    } else {
        let data_dir = flag(flags, "data-dir").ok_or("import needs --endpoint or --data-dir")?;
        let snapshot_every: u64 = flag(flags, "snapshot-every")
            .and_then(|value| value.parse().ok())
            .unwrap_or(1000);
        let mut store =
            Storage::open(&data_dir, snapshot_every).map_err(|error| error.to_string())?;
        store
            .put_ingredients(&catalog.ingredients)
            .map_err(|error| format!("ingredients: {error}"))?;
        let mut done = 0usize;
        for chunk in dishes.chunks(IMPORT_CHUNK) {
            store
                .put_dishes(chunk)
                .map_err(|error| format!("import failed after {done} dishes: {error}"))?;
            done += chunk.len();
            if done % 500 < IMPORT_CHUNK || done == total_dishes {
                eprintln!("imported {done}/{total_dishes} dishes");
            }
        }
        store
            .snapshot_to_disk()
            .map_err(|error| error.to_string())?;
        print_json(&json!(store.stats()))?;
    }
    Ok(())
}

fn run_serve(flags: &HashMap<String, String>) -> Result<(), String> {
    let role_name = flag(flags, "role").unwrap_or_else(|| "leader".to_string());
    let role = match role_name.as_str() {
        "leader" => Role::Leader,
        "follower" => Role::Follower,
        other => return Err(format!("unknown role '{other}' (use leader or follower)")),
    };
    let listen = flag(flags, "listen").ok_or("serve needs --listen ADDR")?;
    let data_dir = flag(flags, "data-dir").ok_or("serve needs --data-dir DIR")?;
    let leader = flag(flags, "leader");
    let followers: Vec<String> = flag(flags, "followers")
        .map(|value| {
            value
                .split(',')
                .map(str::trim)
                .filter(|item| !item.is_empty())
                .map(str::to_string)
                .collect()
        })
        .unwrap_or_default();
    let snapshot_every: u64 = flag(flags, "snapshot-every")
        .and_then(|value| value.parse().ok())
        .unwrap_or(1000);
    let cluster_size: usize = flag(flags, "cluster-size")
        .and_then(|value| value.parse().ok())
        .unwrap_or(followers.len() + 1);
    let quorum: usize = flag(flags, "quorum")
        .and_then(|value| value.parse().ok())
        .unwrap_or(cluster_size / 2 + 1);
    if role == Role::Follower && leader.is_none() {
        return Err("follower needs --leader ADDR".into());
    }

    // TLS: cert + key enable it on both listeners; the CA verifies peer nodes.
    let tls_cert = flag(flags, "tls-cert");
    let tls_key = flag(flags, "tls-key");
    let tls_ca = flag(flags, "tls-ca");
    let tls_config = match (tls_cert.as_deref(), tls_key.as_deref()) {
        (Some(cert), Some(key)) => Some(tls::load_server_config(Path::new(cert), Path::new(key))?),
        (None, None) => None,
        _ => return Err("serve needs both --tls-cert and --tls-key, or neither".into()),
    };
    if tls_config.is_some() && tls_ca.is_none() {
        return Err("serve with TLS needs --tls-ca FILE to verify peer nodes".into());
    }

    // Token auth for the TCP protocol.
    let token = token_from(flags)?;
    if token.is_none() {
        eprintln!("warning: no --token-file; every TCP command is accepted without a token");
    }

    // Audit log.
    let audit = match flag(flags, "audit-log") {
        Some(path) => Arc::new(AuditLog::open(Path::new(&path))?),
        None => {
            eprintln!("warning: no --audit-log; writes and auth failures are not recorded to a file");
            Arc::new(AuditLog::disabled())
        }
    };

    let store = Storage::open(&data_dir, snapshot_every).map_err(|error| error.to_string())?;
    eprintln!(
        "opening {} ({} nodes total, write quorum {})",
        data_dir,
        cluster_size.max(quorum),
        quorum
    );
    let store = Arc::new(Mutex::new(store));

    let client = Arc::new(Client::new(tls_ca.as_deref().map(Path::new), token.clone())?);
    let http_rate = Arc::new(RateLimiter::new(HTTP_RATE_LIMIT, RATE_WINDOW));
    let http_auth_enabled = token.is_some();

    if let Some(http_listen) = flag(flags, "http-listen") {
        let listener = TcpListener::bind(&http_listen)
            .map_err(|error| format!("bind http {http_listen}: {error}"))?;
        let scheme = if tls_config.is_some() { "https" } else { "http" };
        eprintln!("foodienod-db read API listening on {scheme}://{http_listen}");
        let http_store = Arc::clone(&store);
        let http_tls = tls_config.clone();
        let http_audit = Arc::clone(&audit);
        thread::spawn(move || {
            http::serve(
                listener,
                http_store,
                http_tls,
                http_rate,
                http_audit,
                http_auth_enabled,
            )
        });
    }

    run_server(
        store,
        ServerOptions {
            role,
            listen,
            leader,
            followers,
            quorum,
            token,
            audit,
            rate: Arc::new(RateLimiter::new(TCP_RATE_LIMIT, RATE_WINDOW)),
            client,
            tls: tls_config,
        },
    )
}

fn run() -> Result<(), String> {
    tls::install_provider();
    let args: Vec<String> = std::env::args().skip(1).collect();
    let Some(command) = args.first() else {
        print!("{}", usage());
        return Ok(());
    };
    if matches!(command.as_str(), "help" | "--help" | "-h") {
        print!("{}", usage());
        return Ok(());
    }
    let (flags, positional) = parse_args(&args[1..]);
    match command.as_str() {
        "serve" => run_serve(&flags),
        "import" => run_import(&flags),
        "snapshot" => {
            let data_dir = flag(&flags, "data-dir").ok_or("snapshot needs --data-dir DIR")?;
            let mut store = Storage::open(&data_dir, 0).map_err(|error| error.to_string())?;
            store
                .snapshot_to_disk()
                .map_err(|error| error.to_string())?;
            print_json(&json!({"snapshot": data_dir, "seq": store.seq(), "keys": store.len()}))?;
            Ok(())
        }
        "put-dish" => {
            let path = positional.first().ok_or("put-dish needs FILE")?;
            let bytes = fs::read(path).map_err(|error| format!("read {path}: {error}"))?;
            let dish: Dish =
                serde_json::from_slice(&bytes).map_err(|error| format!("parse dish: {error}"))?;
            let client = client_from(&flags)?;
            print_json(&rpc_result(
                &client,
                &endpoint(&flags),
                &json!({"op": "put_dish", "dish": dish}),
            )?)
        }
        "delete-dish" => {
            let id = positional.first().ok_or("delete-dish needs ID")?;
            let client = client_from(&flags)?;
            print_json(&rpc_result(
                &client,
                &endpoint(&flags),
                &json!({"op": "delete_dish", "id": id}),
            )?)
        }
        "health" => {
            let client = client_from(&flags)?;
            print_json(&rpc_result(&client, &endpoint(&flags), &json!({"op": "health"}))?)
        }
        "stats" => {
            let client = client_from(&flags)?;
            print_json(&rpc_result(&client, &endpoint(&flags), &json!({"op": "stats"}))?)
        }
        "get-ingredient" => {
            let key = positional.first().ok_or("get-ingredient needs KEY")?;
            let client = client_from(&flags)?;
            print_json(&rpc_result(
                &client,
                &endpoint(&flags),
                &json!({"op": "get_ingredient", "key": key}),
            )?)
        }
        "get-dish" => {
            let id = positional.first().ok_or("get-dish needs ID")?;
            let client = client_from(&flags)?;
            print_json(&rpc_result(
                &client,
                &endpoint(&flags),
                &json!({"op": "get_dish", "id": id}),
            )?)
        }
        "metadata" => {
            let id = positional.first().ok_or("metadata needs ID")?;
            let client = client_from(&flags)?;
            print_json(&rpc_result(
                &client,
                &endpoint(&flags),
                &json!({"op": "metadata", "id": id}),
            )?)
        }
        "neighbors" => {
            let id = positional
                .first()
                .ok_or("neighbors needs an ingredient key or dish id")?;
            let kind = flag(&flags, "kind").unwrap_or_else(|| "ingredient".to_string());
            let limit: usize = flag(&flags, "limit")
                .and_then(|value| value.parse().ok())
                .unwrap_or(50);
            let client = client_from(&flags)?;
            print_json(&rpc_result(
                &client,
                &endpoint(&flags),
                &json!({"op": "neighbors", "kind": kind, "id": id, "limit": limit}),
            )?)
        }
        "match" => {
            if positional.len() < 2 {
                return Err("match needs at least 2 ingredient keys".into());
            }
            let limit: usize = flag(&flags, "limit")
                .and_then(|value| value.parse().ok())
                .unwrap_or(20);
            let client = client_from(&flags)?;
            print_json(&rpc_result(
                &client,
                &endpoint(&flags),
                &json!({"op": "match", "keys": positional, "limit": limit}),
            )?)
        }
        "search" => {
            let query = positional.first().ok_or("search needs QUERY")?;
            let limit: usize = flag(&flags, "limit")
                .and_then(|value| value.parse().ok())
                .unwrap_or(20);
            let client = client_from(&flags)?;
            print_json(&rpc_result(
                &client,
                &endpoint(&flags),
                &json!({"op": "search", "query": query, "limit": limit}),
            )?)
        }
        other => Err(format!("unknown command '{other}' (run with --help)")),
    }
}

fn main() {
    if let Err(error) = run() {
        eprintln!("error: {error}");
        std::process::exit(1);
    }
}
