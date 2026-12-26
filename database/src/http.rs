//! Read-only HTTP API for the browser graph.
//!
//! The TCP JSON-lines port (7101-7103) is for the CLI and cluster peers.
//! Browsers cannot speak raw TCP, so this module adds a small HTTP listener
//! on 7104-7106 that reads the same local Storage and returns JSON with CORS
//! headers for loopback and private LAN web origins.
//!
//! Security (DB-08): optional TLS with the node certificate, a per-IP rate
//! limit (429), and an audit line when a peer is rate limited. The API is
//! read-only public catalog data, so it does not ask for the TCP token.

use crate::audit::AuditLog;
use crate::rate::{Decision, RateLimiter};
use crate::server::ReadWrite;
use crate::store::{normalize_key, Dish, Storage};
use crate::tls;
use rustls::ServerConfig;
use serde_json::{json, Value};
use std::collections::{BTreeMap, BTreeSet};
use std::io::{BufRead, BufReader, Write};
use std::net::{SocketAddr, TcpListener};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::Duration;

pub const DEFAULT_GRAPH_DISHES: usize = 16;
pub const MAX_GRAPH_DISHES: usize = 30;

pub fn serve(
    listener: TcpListener,
    store: Arc<Mutex<Storage>>,
    tls_config: Option<Arc<ServerConfig>>,
    rate: Arc<RateLimiter>,
    audit: Arc<AuditLog>,
    auth_enabled: bool,
) {
    for incoming in listener.incoming() {
        match incoming {
            Ok(stream) => {
                let store = Arc::clone(&store);
                let tls_config = tls_config.clone();
                let tls_enabled = tls_config.is_some();
                let rate = Arc::clone(&rate);
                let audit = Arc::clone(&audit);
                thread::spawn(move || {
                    let _ = stream.set_read_timeout(Some(Duration::from_secs(30)));
                    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));
                    let peer = match stream.peer_addr() {
                        Ok(peer) => peer,
                        Err(error) => {
                            eprintln!("http peer address error: {error}");
                            return;
                        }
                    };
                    let io: Box<dyn ReadWrite> = match &tls_config {
                        Some(config) => match tls::wrap_server(stream, config) {
                            Ok(tls_stream) => {
                                let _ = tls_stream.sock.set_read_timeout(Some(Duration::from_secs(30)));
                                let _ = tls_stream.sock.set_write_timeout(Some(Duration::from_secs(30)));
                                Box::new(tls_stream)
                            }
                            Err(error) => {
                                eprintln!("http tls handshake error: {error}");
                                return;
                            }
                        },
                        None => Box::new(stream),
                    };
                    if let Err(error) =
                        handle_connection(io, peer, &store, &rate, &audit, auth_enabled, tls_enabled)
                    {
                        eprintln!("http connection error: {error}");
                    }
                });
            }
            Err(error) => eprintln!("http accept error: {error}"),
        }
    }
}

fn handle_connection(
    stream: Box<dyn ReadWrite>,
    peer: SocketAddr,
    store: &Arc<Mutex<Storage>>,
    rate: &RateLimiter,
    audit: &AuditLog,
    auth_enabled: bool,
    tls_enabled: bool,
) -> Result<(), String> {
    let mut reader = BufReader::new(stream);
    let mut request_line = String::new();
    reader
        .read_line(&mut request_line)
        .map_err(|error| error.to_string())?;
    if request_line.trim().is_empty() {
        return Ok(());
    }
    let parts: Vec<&str> = request_line.split_whitespace().collect();
    if parts.len() < 2 {
        let mut stream = reader.into_inner();
        return write_response(
            &mut stream,
            400,
            &json!({"ok": false, "error": "bad HTTP request"}),
            None,
        );
    }
    let method = parts[0];
    let target = parts[1];
    let mut origin: Option<String> = None;
    loop {
        let mut header = String::new();
        let read = reader
            .read_line(&mut header)
            .map_err(|error| error.to_string())?;
        if read == 0 || header == "\r\n" || header == "\n" {
            break;
        }
        if let Some((name, value)) = header.split_once(':') {
            if name.trim().eq_ignore_ascii_case("origin") {
                origin = Some(value.trim().to_string());
            }
        }
        if header.len() > 8192 {
            let mut stream = reader.into_inner();
            return write_response(
                &mut stream,
                400,
                &json!({"ok": false, "error": "HTTP header too long"}),
                origin.as_deref(),
            );
        }
    }
    let mut stream = reader.into_inner();
    if let Decision::Limited { first } = rate.allow(peer.ip()) {
        if first {
            audit.log(
                "rate_limited",
                json!({"proto": "http", "target": target, "peer": peer.ip().to_string()}),
            );
        }
        return write_response(
            &mut stream,
            429,
            &json!({"ok": false, "error": "rate limit exceeded; try again later"}),
            origin.as_deref(),
        );
    }
    let (status, body) = route(
        store,
        method,
        target,
        auth_enabled,
        audit.is_enabled(),
        tls_enabled,
    );
    write_response(&mut stream, status, &body, origin.as_deref())
}

fn route(
    store: &Arc<Mutex<Storage>>,
    method: &str,
    target: &str,
    auth_enabled: bool,
    audit_enabled: bool,
    tls_enabled: bool,
) -> (u16, Value) {
    if method == "OPTIONS" {
        return (204, Value::Null);
    }
    if method != "GET" {
        return (
            405,
            json!({"ok": false, "error": "method not allowed; the browser API is read-only (GET)"}),
        );
    }
    let (path, query) = target.split_once('?').unwrap_or((target, ""));
    let params = parse_query(query);
    match path {
        "/api/health" => {
            let store = match store.lock() {
                Ok(store) => store,
                Err(_) => return (500, json!({"ok": false, "error": "store lock poisoned"})),
            };
            (
                200,
                json!({
                    "ok": true,
                    "service": "foodienod-db-http",
                    "stats": store.stats(),
                    "security": {
                        "tls": tls_enabled,
                        "auth": auth_enabled,
                        "audit": audit_enabled,
                    },
                }),
            )
        }
        "/api/graph" => {
            // `limit=all` or `limit=0` returns the full graph: every ingredient
            // and every dish that has ingredient links. A number keeps the
            // small graph view with a capped dish count.
            let raw_limit = params.get("limit").map(String::as_str).unwrap_or("");
            let limit = if raw_limit.eq_ignore_ascii_case("all") || raw_limit == "0" {
                0
            } else {
                raw_limit
                    .parse::<usize>()
                    .ok()
                    .unwrap_or(DEFAULT_GRAPH_DISHES)
                    .clamp(1, MAX_GRAPH_DISHES)
            };
            let store = match store.lock() {
                Ok(store) => store,
                Err(_) => return (500, json!({"ok": false, "error": "store lock poisoned"})),
            };
            match build_graph_payload(&store, limit) {
                Ok(payload) => (200, payload),
                Err(error) => (500, json!({"ok": false, "error": error})),
            }
        }
        "/api/ingredients" => {
            let store = match store.lock() {
                Ok(store) => store,
                Err(_) => return (500, json!({"ok": false, "error": "store lock poisoned"})),
            };
            match store.all_ingredients() {
                Ok(items) => {
                    let ingredients: Vec<Value> = items
                        .into_iter()
                        .map(|item| {
                            json!({
                                "key": item.key,
                                "name": item.name,
                                "description": item.description,
                                "imageUrl": item.image_url,
                            })
                        })
                        .collect();
                    let count = ingredients.len();
                    (
                        200,
                        json!({"ok": true, "count": count, "ingredients": ingredients}),
                    )
                }
                Err(error) => (500, json!({"ok": false, "error": error})),
            }
        }
        "/api/match" => {
            let raw = params.get("keys").map(String::as_str).unwrap_or("");
            let keys: Vec<String> = raw
                .split('|')
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .map(str::to_string)
                .collect();
            let limit = params
                .get("limit")
                .and_then(|value| value.parse::<usize>().ok())
                .unwrap_or(8)
                .clamp(1, 20);
            let store = match store.lock() {
                Ok(store) => store,
                Err(_) => return (500, json!({"ok": false, "error": "store lock poisoned"})),
            };
            match build_match_payload(&store, &keys, limit) {
                Ok(payload) => (200, payload),
                Err(error) => (500, json!({"ok": false, "error": error})),
            }
        }
        "/api/dish" => {
            let Some(id) = params.get("id") else {
                return (400, json!({"ok": false, "error": "dish needs ?id=DISH_ID"}));
            };
            let store = match store.lock() {
                Ok(store) => store,
                Err(_) => return (500, json!({"ok": false, "error": "store lock poisoned"})),
            };
            match store.get_dish(id) {
                Ok(Some(dish)) => (200, json!({"ok": true, "dish": dish})),
                Ok(None) => (
                    404,
                    json!({"ok": false, "error": format!("dish '{id}' not found")}),
                ),
                Err(error) => (500, json!({"ok": false, "error": error})),
            }
        }
        "/api/ingredient" => {
            let Some(key) = params.get("key") else {
                return (
                    400,
                    json!({"ok": false, "error": "ingredient needs ?key=INGREDIENT_KEY"}),
                );
            };
            let store = match store.lock() {
                Ok(store) => store,
                Err(_) => return (500, json!({"ok": false, "error": "store lock poisoned"})),
            };
            match store.get_ingredient(key) {
                Ok(Some(ingredient)) => (200, json!({"ok": true, "ingredient": ingredient})),
                Ok(None) => (
                    404,
                    json!({"ok": false, "error": format!("ingredient '{key}' not found")}),
                ),
                Err(error) => (500, json!({"ok": false, "error": error})),
            }
        }
        "/api/search" => {
            let query = params.get("q").map(String::as_str).unwrap_or("");
            let limit = params
                .get("limit")
                .and_then(|value| value.parse::<usize>().ok())
                .unwrap_or(8)
                .clamp(1, 20);
            let store = match store.lock() {
                Ok(store) => store,
                Err(_) => return (500, json!({"ok": false, "error": "store lock poisoned"})),
            };
            match build_search_payload(&store, query, limit) {
                Ok(payload) => (200, payload),
                Err(error) => (500, json!({"ok": false, "error": error})),
            }
        }
        _ => (
            404,
            json!({
                "ok": false,
                "error": "unknown route; use /api/health, /api/graph, /api/ingredients, /api/dish, /api/ingredient, /api/match, or /api/search"
            }),
        ),
    }
}

fn write_response(
    stream: &mut dyn Write,
    status: u16,
    body: &Value,
    origin: Option<&str>,
) -> Result<(), String> {
    let reason = match status {
        200 => "OK",
        204 => "No Content",
        400 => "Bad Request",
        404 => "Not Found",
        405 => "Method Not Allowed",
        429 => "Too Many Requests",
        500 => "Internal Server Error",
        _ => "Unknown",
    };
    let payload = if status == 204 {
        Vec::new()
    } else {
        serde_json::to_vec(body).map_err(|error| error.to_string())?
    };
    let mut head = format!(
        "HTTP/1.1 {status} {reason}\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\nAccess-Control-Allow-Methods: GET, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\n",
        payload.len()
    );
    if let Some(origin) = allowed_origin(origin) {
        head.push_str(&format!(
            "Access-Control-Allow-Origin: {origin}\r\nVary: Origin\r\n"
        ));
    }
    head.push_str("\r\n");
    stream
        .write_all(head.as_bytes())
        .and_then(|_| stream.write_all(&payload))
        .and_then(|_| stream.flush())
        .map_err(|error| error.to_string())
}

fn allowed_origin(origin: Option<&str>) -> Option<String> {
    let origin = origin?.trim();
    let lower = origin.to_ascii_lowercase();
    let local = ["http://127.0.0.1:", "http://localhost:", "http://[::1]:"]
        .iter()
        .any(|prefix| lower.starts_with(prefix));
    if local || is_lan_http_origin(&lower) {
        Some(origin.to_string())
    } else {
        None
    }
}

// Allow pages served over plain HTTP on a private LAN (for example on a
// Raspberry Pi board: http://192.168.1.20:4173 or http://foodienod.local:4173)
// so a browser on another machine can read the API. Public origins stay out.
fn is_lan_http_origin(lower: &str) -> bool {
    let Some(rest) = lower.strip_prefix("http://") else {
        return false;
    };
    let host = rest.split(['/', ':']).next().unwrap_or("");
    if host.ends_with(".local") {
        return true;
    }
    let parts: Vec<&str> = host.split('.').collect();
    if parts.len() != 4 || parts.iter().any(|part| part.parse::<u8>().is_err()) {
        return false;
    }
    let first: u8 = parts[0].parse().unwrap_or(0);
    let second: u8 = parts[1].parse().unwrap_or(0);
    match first {
        10 => true,
        192 => second == 168,
        172 => (16..=31).contains(&second),
        _ => false,
    }
}

fn parse_query(query: &str) -> BTreeMap<String, String> {
    let mut params = BTreeMap::new();
    for pair in query.split('&') {
        if pair.is_empty() {
            continue;
        }
        let (key, value) = pair.split_once('=').unwrap_or((pair, ""));
        params.insert(decode_component(key), decode_component(value));
    }
    params
}

fn decode_component(value: &str) -> String {
    let bytes = value.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        match bytes[index] {
            b'+' => {
                out.push(b' ');
                index += 1;
            }
            b'%' if index + 2 < bytes.len() => {
                let hex = std::str::from_utf8(&bytes[index + 1..index + 3]).unwrap_or("");
                match u8::from_str_radix(hex, 16) {
                    Ok(byte) => {
                        out.push(byte);
                        index += 3;
                    }
                    Err(_) => {
                        out.push(bytes[index]);
                        index += 1;
                    }
                }
            }
            byte => {
                out.push(byte);
                index += 1;
            }
        }
    }
    String::from_utf8_lossy(&out).to_string()
}

/// Prefix search through the ordered `T term dish` index and return full
/// dish rows so the browser can open a recipe without a second request.
pub fn build_search_payload(store: &Storage, query: &str, limit: usize) -> Result<Value, String> {
    let rows = store.search(query, limit)?;
    let mut results = Vec::new();
    for row in rows {
        if let Some(dish) = store.get_dish(&row.dish.id)? {
            results.push(json!({"dish": dish, "score": row.score}));
        }
    }
    Ok(json!({
        "ok": true,
        "query": query,
        "limit": limit,
        "results": results,
    }))
}

/// Full dishes that use every key, with the ingredients the dish still
/// needs beside the picks.
pub fn build_match_payload(
    store: &Storage,
    keys: &[String],
    limit: usize,
) -> Result<Value, String> {
    let rows = store.match_dishes(keys, limit)?;
    let resolved: Vec<String> = keys
        .iter()
        .map(|key| normalize_key(key))
        .filter(|key| !key.is_empty())
        .collect();
    let mut results = Vec::new();
    for row in rows {
        let Some(dish) = store.get_dish(&row.dish.id)? else {
            continue;
        };
        let missing: Vec<Value> = dish
            .ingredients
            .iter()
            .filter(|line| {
                let raw = if line.name.trim().is_empty() {
                    &line.label
                } else {
                    &line.name
                };
                let key = normalize_key(raw);
                !resolved.iter().any(|pick| pick == &key)
            })
            .map(|line| {
                json!({
                    "name": line.name,
                    "label": line.label,
                    "amount": line.amount,
                })
            })
            .collect();
        results.push(json!({
            "dish": dish,
            "selectedCount": row.selected_count,
            "missingCount": missing.len(),
            "missing": missing,
        }));
    }
    Ok(json!({
        "ok": true,
        "keys": keys,
        "results": results,
        "limit": limit
    }))
}

/// Build a small graph view from the database: seed dishes first, then
/// TheMealDB recipes, then user recipes. Each dish's ingredient edges come
/// from the ordered `E d` index and each ingredient comes from the `I` index.
pub fn build_graph_payload(store: &Storage, limit: usize) -> Result<Value, String> {
    let stats = store.stats();
    let mut dishes: Vec<Dish> = Vec::new();
    if limit == 0 {
        dishes = store.dishes_with_ingredients()?;
    } else {
        for source in ["seed", "themealdb", "user"] {
            if dishes.len() >= limit {
                break;
            }
            let mut rows = store.dishes_by_source(source, limit - dishes.len())?;
            dishes.append(&mut rows);
        }
    }

    let mut nodes: Vec<Value> = Vec::new();
    let mut edges: Vec<Value> = Vec::new();
    let mut ingredients: Vec<Value> = Vec::new();
    let mut seen_ingredients = BTreeSet::new();
    let mut seen_dishes = BTreeSet::new();

    for dish in &dishes {
        if !seen_dishes.insert(dish.id.clone()) {
            continue;
        }
        let dish_node_id = format!("dish:{}", dish.id);
        let dish_emoji = if dish.emoji.trim().is_empty() {
            "🍽️"
        } else {
            dish.emoji.as_str()
        };
        nodes.push(json!({
            "id": dish_node_id,
            "type": "dish",
            "dishId": dish.id,
            "label": dish.name,
            "emoji": dish_emoji,
        }));

        for line in store.dish_ingredients(&dish.id)? {
            let key = line.key;
            if key.is_empty() {
                continue;
            }
            if seen_ingredients.insert(key.clone()) {
                let record = store.get_ingredient(&key)?;
                let label = match &record {
                    Some(item) if !item.name.trim().is_empty() => item.name.clone(),
                    _ if !line.label.trim().is_empty() => line.label.clone(),
                    _ => key.clone(),
                };
                let ingredient_node_id = format!("ingredient:{key}");
                match &record {
                    Some(item) => {
                        nodes.push(json!({
                            "id": ingredient_node_id,
                            "type": "ingredient",
                            "key": key,
                            "label": label,
                            "imageUrl": item.image_url,
                        }));
                        ingredients.push(json!({
                            "key": key,
                            "name": label,
                            "description": item.description,
                            "imageUrl": item.image_url,
                        }));
                    }
                    None => {
                        nodes.push(json!({
                            "id": ingredient_node_id,
                            "type": "ingredient",
                            "key": key,
                            "label": label,
                        }));
                        ingredients.push(json!({
                            "key": key,
                            "name": label,
                        }));
                    }
                }
            }
            edges.push(json!({
                "id": format!("ingredient:{key}->dish:{}", dish.id),
                "source": format!("ingredient:{key}"),
                "target": dish_node_id,
                "ingredientKey": key,
                "dishId": dish.id,
            }));
        }
    }

    // The full graph also lists every ingredient, including ones no dish
    // links to yet, so the browser can offer all of them as picks.
    if limit == 0 {
        for item in store.all_ingredients()? {
            let key = item.key.clone();
            if key.is_empty() || !seen_ingredients.insert(key.clone()) {
                continue;
            }
            let label = if item.name.trim().is_empty() {
                key.clone()
            } else {
                item.name.clone()
            };
            nodes.push(json!({
                "id": format!("ingredient:{key}"),
                "type": "ingredient",
                "key": key,
                "label": label,
                "imageUrl": item.image_url,
            }));
            ingredients.push(json!({
                "key": key,
                "name": label,
                "description": item.description,
                "imageUrl": item.image_url,
            }));
        }
    }

    let shown_dishes = seen_dishes.len();
    let shown_ingredients = seen_ingredients.len();
    let shown_links = edges.len();
    Ok(json!({
        "ok": true,
        "graph": { "nodes": nodes, "edges": edges },
        "dishes": dishes,
        "ingredients": ingredients,
        "meta": {
            "source": "rust-db",
            "totalDishes": stats.dishes,
            "totalIngredients": stats.ingredients,
            "totalLinks": stats.links,
            "shownDishes": shown_dishes,
            "shownIngredients": shown_ingredients,
            "shownLinks": shown_links,
            "seq": stats.seq,
            "limit": limit,
        }
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::store::{Ingredient, IngredientLine};
    use std::fs;
    use std::path::PathBuf;
    use std::sync::atomic::{AtomicU64, Ordering};
    use std::time::{SystemTime, UNIX_EPOCH};

    static NEXT_DIR: AtomicU64 = AtomicU64::new(1);

    fn temp_dir() -> PathBuf {
        let id = NEXT_DIR.fetch_add(1, Ordering::SeqCst);
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!(
            "foodienod-http-unit-{}-{nanos}-{id}",
            std::process::id()
        ))
    }

    fn dish(id: &str, name: &str, source: &str) -> Dish {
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
            source: source.to_string(),
            source_id: id.to_string(),
            source_url: String::new(),
            license: "test".to_string(),
            metadata: serde_json::json!({}),
        }
    }

    #[test]
    fn parses_query_strings_and_allows_only_loopback_origins() {
        let params = parse_query("limit=4&key=olive+oil&id=themealdb-52772&x=%E2%9C%A6");
        assert_eq!(params.get("limit").map(String::as_str), Some("4"));
        assert_eq!(params.get("key").map(String::as_str), Some("olive oil"));
        assert_eq!(
            params.get("id").map(String::as_str),
            Some("themealdb-52772")
        );
        assert_eq!(params.get("x").map(String::as_str), Some("✦"));
        assert_eq!(
            allowed_origin(Some("http://127.0.0.1:4173")).as_deref(),
            Some("http://127.0.0.1:4173")
        );
        assert_eq!(
            allowed_origin(Some("http://localhost:4173")).as_deref(),
            Some("http://localhost:4173")
        );
        assert_eq!(
            allowed_origin(Some("http://192.168.1.20:4173")).as_deref(),
            Some("http://192.168.1.20:4173")
        );
        assert_eq!(
            allowed_origin(Some("http://foodienod.local:4173")).as_deref(),
            Some("http://foodienod.local:4173")
        );
        assert!(allowed_origin(Some("http://8.8.8.8:4173")).is_none());
        assert!(allowed_origin(Some("https://evil.example")).is_none());
        assert!(allowed_origin(Some("http://172.15.0.2:4173")).is_none());
        assert!(allowed_origin(None).is_none());
    }

    #[test]
    fn search_payload_returns_full_dishes_with_scores() {
        let dir = temp_dir();
        let mut store = Storage::open(&dir, 0).unwrap();
        store
            .put_dish(&dish("seed-one", "Seed Pasta", "seed"))
            .unwrap();
        store
            .put_dish(&dish("meal-one", "Meal Pasta", "themealdb"))
            .unwrap();

        let payload = build_search_payload(&store, "pasta", 5).unwrap();
        let results = payload["results"].as_array().unwrap();
        assert_eq!(results.len(), 2);
        assert!(results[0]["score"].as_i64().unwrap() > 0);
        let first_dish = &results[0]["dish"];
        assert!(first_dish["id"] == "seed-one" || first_dish["id"] == "meal-one");
        assert_eq!(first_dish["ingredients"].as_array().unwrap().len(), 2);

        let none = build_search_payload(&store, "zzzz", 5).unwrap();
        assert!(none["results"].as_array().unwrap().is_empty());
        drop(store);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn graph_payload_uses_the_source_index_and_dish_edges() {
        let dir = temp_dir();
        let mut store = Storage::open(&dir, 0).unwrap();
        store
            .put_dish(&dish("seed-one", "Seed One", "seed"))
            .unwrap();
        store
            .put_dish(&dish("meal-one", "Meal One", "themealdb"))
            .unwrap();
        store
            .put_dish(&dish("wiki-one", "Wiki One", "wikidata"))
            .unwrap();

        let payload = build_graph_payload(&store, 1).unwrap();
        assert_eq!(payload["meta"]["shownDishes"], 1);
        assert_eq!(payload["dishes"][0]["id"], "seed-one");
        assert_eq!(payload["graph"]["nodes"].as_array().unwrap().len(), 3);
        assert_eq!(payload["graph"]["edges"].as_array().unwrap().len(), 2);

        let all = build_graph_payload(&store, 10).unwrap();
        assert_eq!(all["meta"]["totalDishes"], 3);
        assert_eq!(all["meta"]["shownDishes"], 2);
        assert_eq!(all["dishes"][0]["id"], "seed-one");
        assert_eq!(all["dishes"][1]["id"], "meal-one");
        assert_eq!(all["meta"]["shownIngredients"], 2);
        assert_eq!(all["meta"]["shownLinks"], 4);
        drop(store);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn graph_payload_all_includes_every_ingredient_and_linked_dishes() {
        let dir = temp_dir();
        let mut store = Storage::open(&dir, 0).unwrap();
        store
            .put_dish(&dish("seed-one", "Seed One", "seed"))
            .unwrap();
        store
            .put_dish(&dish("meal-one", "Meal One", "themealdb"))
            .unwrap();
        store
            .put_ingredients(&[Ingredient {
                key: "saffron".to_string(),
                name: "Saffron".to_string(),
                ..Ingredient::default()
            }])
            .unwrap();

        let all = build_graph_payload(&store, 0).unwrap();
        assert_eq!(all["meta"]["shownDishes"], 2);
        // Two linked ingredients (tomato, basil) plus the unlinked saffron.
        assert_eq!(all["meta"]["shownIngredients"], 3);
        assert_eq!(all["graph"]["nodes"].as_array().unwrap().len(), 5);
        assert_eq!(all["graph"]["edges"].as_array().unwrap().len(), 4);
        let names: Vec<&str> = all["ingredients"]
            .as_array()
            .unwrap()
            .iter()
            .filter_map(|item| item["key"].as_str())
            .collect();
        assert!(names.contains(&"saffron"));
        assert!(names.contains(&"tomato"));
        drop(store);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn match_payload_returns_full_dishes_with_missing_lines() {
        let dir = temp_dir();
        let mut store = Storage::open(&dir, 0).unwrap();
        let mut first = dish("seed-one", "Seed One", "seed");
        first.ingredients.push(IngredientLine {
            name: "chilli".to_string(),
            label: "Chilli".to_string(),
            amount: "1".to_string(),
        });
        store.put_dish(&first).unwrap();
        store
            .put_dish(&dish("meal-one", "Meal One", "themealdb"))
            .unwrap();

        let keys = vec!["tomato".to_string(), "basil".to_string()];
        let payload = build_match_payload(&store, &keys, 5).unwrap();
        let results = payload["results"].as_array().unwrap();
        assert_eq!(results.len(), 2);
        let seed = results
            .iter()
            .find(|row| row["dish"]["id"] == "seed-one")
            .unwrap();
        assert_eq!(seed["missingCount"], 1);
        assert_eq!(seed["missing"][0]["label"], "Chilli");
        assert!(seed["dish"]["steps"].is_array());

        let none = build_match_payload(&store, &["tomato".to_string()], 5).unwrap();
        assert!(none["results"].as_array().unwrap().is_empty());
        drop(store);
        fs::remove_dir_all(&dir).ok();
    }
}
