//! Persistent graph store built on the custom B-tree in `btree.rs`.
//!
//! The B-tree holds string keys with one-byte type prefixes. A record is a
//! JSON document; secondary indexes are separate keys so graph traversal,
//! recipe lookup, and prefix search all use ordered B-tree lookups instead of
//! scanning every record.
//!
//! Durability: every write batch is appended to `wal.log` and fsynced before it
//! is applied. `snapshot.json` is written atomically (temp file + rename) after
//! a configurable number of batches, then the WAL is truncated. On open, the
//! snapshot loads first and complete WAL batches replay after it.

use crate::btree::{prefix_upper_bound, BTree};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File, OpenOptions};
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

const SEP: char = '\u{1f}';

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Ingredient {
    pub key: String,
    pub name: String,
    #[serde(default)]
    pub description: String,
    #[serde(rename = "type", default)]
    pub kind: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub image_url: String,
    #[serde(default)]
    pub aliases: Vec<String>,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IngredientLine {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub label: String,
    #[serde(default)]
    pub amount: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, Default, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Dish {
    pub id: String,
    #[serde(default)]
    pub slug: String,
    pub name: String,
    #[serde(default)]
    pub cuisine: String,
    #[serde(default)]
    pub meal: String,
    #[serde(default)]
    pub category: String,
    #[serde(default)]
    pub emoji: String,
    #[serde(default)]
    pub country: String,
    #[serde(default)]
    pub origin: String,
    #[serde(default)]
    pub description: String,
    #[serde(default)]
    pub story: String,
    #[serde(default)]
    pub ingredients: Vec<IngredientLine>,
    #[serde(default)]
    pub steps: Vec<String>,
    #[serde(default)]
    pub tags: Vec<String>,
    #[serde(default)]
    pub time: String,
    #[serde(default)]
    pub difficulty: String,
    #[serde(default)]
    pub servings: i64,
    #[serde(default)]
    pub image_url: String,
    #[serde(default)]
    pub source: String,
    #[serde(default)]
    pub source_id: String,
    #[serde(default)]
    pub source_url: String,
    #[serde(default)]
    pub license: String,
    #[serde(default)]
    pub metadata: Value,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DishSummary {
    pub id: String,
    pub name: String,
    pub country: String,
    pub cuisine: String,
    pub emoji: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct IngredientNeighbor {
    pub key: String,
    pub label: String,
    pub amount: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct MatchResult {
    pub dish: DishSummary,
    pub selected_count: usize,
    pub missing_count: usize,
    pub total_ingredients: usize,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SearchResult {
    pub dish: DishSummary,
    pub score: i64,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct GraphStats {
    pub dishes: usize,
    pub dishes_with_images: usize,
    pub wikidata_dishes: usize,
    pub ingredients: usize,
    pub ingredients_with_images: usize,
    pub links: usize,
    pub steps: usize,
    pub search_terms: usize,
    pub aliases: usize,
    pub seq: u64,
    pub last_batch_id: String,
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub enum WriteOp {
    Put { key: String, value: String },
    Delete { key: String },
}

#[derive(Serialize, Deserialize, Clone, Debug, PartialEq)]
pub struct Batch {
    pub seq: u64,
    pub id: String,
    pub ops: Vec<WriteOp>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Snapshot {
    pub seq: u64,
    #[serde(default)]
    pub last_batch_id: String,
    pub entries: Vec<(String, String)>,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Catalog {
    #[serde(default)]
    pub meta: Value,
    #[serde(default)]
    pub ingredients: Vec<Ingredient>,
    #[serde(default)]
    pub dishes: Vec<Dish>,
}

fn sep(parts: &[&str]) -> String {
    parts.join(&SEP.to_string())
}

fn key_ingredient(key: &str) -> String {
    sep(&["I", key])
}
fn key_alias(alias: &str) -> String {
    sep(&["A", alias])
}
fn key_dish(id: &str) -> String {
    sep(&["D", id])
}
fn key_metadata(id: &str) -> String {
    sep(&["M", id])
}
fn key_edge_ingredient(ingredient: &str, dish: &str) -> String {
    sep(&["E", "i", ingredient, dish])
}
fn key_edge_dish(dish: &str, ingredient: &str, position: usize) -> String {
    sep(&["E", "d", dish, &format!("{position:04}"), ingredient])
}
fn prefix_edge_ingredient(ingredient: &str) -> String {
    sep(&["E", "i", ingredient, ""])
}
fn prefix_edge_dish(dish: &str) -> String {
    sep(&["E", "d", dish, ""])
}
fn key_step(dish: &str, position: usize) -> String {
    sep(&["S", dish, &format!("{position:04}")])
}
fn prefix_step(dish: &str) -> String {
    sep(&["S", dish, ""])
}
fn key_term(term: &str, dish: &str) -> String {
    sep(&["T", term, dish])
}
fn source_key(source: &str) -> String {
    let value = source.trim().to_lowercase();
    if value.is_empty() {
        "user".to_string()
    } else {
        value
    }
}
fn key_recipe(source: &str, dish: &str) -> String {
    sep(&["R", &source_key(source), dish])
}
fn prefix_recipe(source: &str) -> String {
    sep(&["R", &source_key(source), ""])
}

/// Normalize an ingredient key. This mirrors `normalizeIngredient` in
/// `src/logic.js` for ASCII food names so the browser and database agree.
pub fn normalize_key(value: &str) -> String {
    let mut text: String = value
        .trim()
        .to_lowercase()
        .chars()
        .map(|ch| {
            if ch.is_ascii_alphanumeric() || ch.is_whitespace() || ch == '-' || ch == '_' {
                ch
            } else {
                ' '
            }
        })
        .collect();
    text = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if text.is_empty() {
        return text;
    }
    let aliased = match text.as_str() {
        "tomatoes" => "tomato",
        "potatoes" => "potato",
        "peaches" => "peach",
        "chillies" | "chilies" | "chili" | "chillis" => "chilli",
        "ramen noodles" | "noodles" => "ramen",
        "miso paste" => "miso",
        other => other,
    };
    if aliased != text {
        return aliased.to_string();
    }
    let length = text.chars().count();
    if text.ends_with("ies") && length > 4 {
        let mut shortened: String = text.chars().take(length - 3).collect();
        shortened.push('y');
        text = shortened;
    } else if text.ends_with('s')
        && !text.ends_with("ss")
        && !text.ends_with("us")
        && !text.ends_with("is")
        && length > 3
    {
        text.pop();
    }
    text
}

fn tokenize(value: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    for ch in value.to_lowercase().chars() {
        if ch.is_alphanumeric() {
            current.push(ch);
        } else if !current.is_empty() {
            if current.chars().count() >= 2 {
                tokens.push(normalize_key(&current).replace(' ', "-"));
            }
            current.clear();
        }
    }
    if current.chars().count() >= 2 {
        tokens.push(normalize_key(&current).replace(' ', "-"));
    }
    tokens.retain(|token| !token.is_empty());
    tokens
}

fn search_terms_for(dish: &Dish) -> BTreeMap<String, i64> {
    let mut terms: BTreeMap<String, i64> = BTreeMap::new();
    let mut add = |text: &str, weight: i64| {
        for token in tokenize(text) {
            let entry = terms.entry(token).or_insert(weight);
            if weight > *entry {
                *entry = weight;
            }
        }
    };
    add(&dish.name, 8);
    add(&dish.cuisine, 4);
    add(&dish.country, 4);
    add(&dish.origin, 4);
    add(&dish.meal, 3);
    add(&dish.category, 3);
    for tag in &dish.tags {
        add(tag, 4);
    }
    for line in &dish.ingredients {
        add(&line.name, 4);
        add(&line.label, 4);
    }
    add(&dish.description, 1);
    add(&dish.story, 1);
    terms
}

fn valid_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 120
        && id
            .chars()
            .all(|ch| ch.is_ascii_alphanumeric() || matches!(ch, '-' | '_' | '.' | ':'))
}

fn validate_dish(dish: &Dish) -> Result<(), String> {
    if !valid_id(&dish.id) {
        return Err(
            "dish id must be 1-120 characters of letters, digits, '-', '_', '.', or ':'".into(),
        );
    }
    if dish.name.trim().is_empty() {
        return Err(format!("dish {} needs a name", dish.id));
    }
    if dish.name.chars().count() > 160 {
        return Err(format!(
            "dish {} name is longer than 160 characters",
            dish.id
        ));
    }
    let has_ingredient_list = !dish.ingredients.is_empty();
    let external = matches!(dish.source.as_str(), "wikidata" | "external");
    if !external {
        if dish.ingredients.len() < 2 {
            return Err(format!(
                "dish {} needs at least 2 ingredient lines",
                dish.id
            ));
        }
        if dish.steps.is_empty() {
            return Err(format!("dish {} needs at least 1 step", dish.id));
        }
    }
    if has_ingredient_list {
        let mut seen = BTreeSet::new();
        for line in &dish.ingredients {
            let raw = if line.name.trim().is_empty() {
                &line.label
            } else {
                &line.name
            };
            let key = normalize_key(raw);
            if key.is_empty() {
                return Err(format!("dish {} has an empty ingredient name", dish.id));
            }
            if !seen.insert(key.clone()) {
                return Err(format!("dish {} repeats ingredient key '{key}'", dish.id));
            }
        }
        if !external && seen.len() < 2 {
            return Err(format!(
                "dish {} needs at least 2 distinct ingredients",
                dish.id
            ));
        }
    }
    Ok(())
}

fn summary_of(dish: &Dish) -> DishSummary {
    DishSummary {
        id: dish.id.clone(),
        name: dish.name.clone(),
        country: dish.country.clone(),
        cuisine: dish.cuisine.clone(),
        emoji: dish.emoji.clone(),
    }
}

fn now_id(seq: u64) -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or(0);
    format!("{seq}-{nanos}")
}

/// Unique id for a proposed batch. Leaders put it in the batch they replicate;
/// followers use it to tell a duplicate from a conflicting batch at the same seq.
pub fn new_batch_id(seq: u64) -> String {
    now_id(seq)
}

pub struct Storage {
    tree: BTree,
    data_dir: PathBuf,
    wal_path: PathBuf,
    snapshot_path: PathBuf,
    wal: File,
    seq: u64,
    last_batch_id: String,
    batches_since_snapshot: u64,
    snapshot_every: u64,
}

impl Storage {
    pub fn open(data_dir: impl AsRef<Path>, snapshot_every: u64) -> io::Result<Self> {
        let data_dir = data_dir.as_ref().to_path_buf();
        fs::create_dir_all(&data_dir)?;
        let wal_path = data_dir.join("wal.log");
        let snapshot_path = data_dir.join("snapshot.json");

        let mut tree = BTree::default();
        let mut seq = 0u64;
        let mut last_batch_id = String::new();

        if snapshot_path.exists() {
            let bytes = fs::read(&snapshot_path)?;
            let snapshot: Snapshot = serde_json::from_slice(&bytes).map_err(|error| {
                io::Error::new(io::ErrorKind::InvalidData, format!("bad snapshot: {error}"))
            })?;
            for (key, value) in snapshot.entries {
                tree.insert(key, value);
            }
            seq = snapshot.seq;
            last_batch_id = snapshot.last_batch_id;
        }

        let mut valid_bytes = 0usize;
        if wal_path.exists() {
            let bytes = fs::read(&wal_path)?;
            for line in bytes.split_inclusive(|byte| *byte == b'\n') {
                if !line.ends_with(b"\n") {
                    break;
                }
                let Ok(batch) = serde_json::from_slice::<Batch>(&line[..line.len() - 1]) else {
                    break;
                };
                if batch.seq > seq {
                    if batch.seq != seq + 1 {
                        return Err(io::Error::new(
                            io::ErrorKind::InvalidData,
                            format!("WAL gap: snapshot at {seq}, batch at {}", batch.seq),
                        ));
                    }
                    for op in &batch.ops {
                        apply_op(&mut tree, op);
                    }
                    seq = batch.seq;
                    last_batch_id = batch.id.clone();
                }
                valid_bytes += line.len();
            }
        }

        let wal = OpenOptions::new()
            .create(true)
            .read(true)
            .write(true)
            .open(&wal_path)?;
        wal.set_len(valid_bytes as u64)?;
        drop(wal);
        let wal = OpenOptions::new().append(true).open(&wal_path)?;

        Ok(Self {
            tree,
            data_dir,
            wal_path,
            snapshot_path,
            wal,
            seq,
            last_batch_id,
            batches_since_snapshot: 0,
            snapshot_every,
        })
    }

    pub fn data_dir(&self) -> &Path {
        &self.data_dir
    }

    pub fn seq(&self) -> u64 {
        self.seq
    }

    pub fn last_batch_id(&self) -> &str {
        &self.last_batch_id
    }

    pub fn len(&self) -> usize {
        self.tree.len()
    }

    pub fn is_empty(&self) -> bool {
        self.tree.is_empty()
    }

    pub fn tree_height(&self) -> usize {
        self.tree.height()
    }

    pub fn get_raw(&self, key: &str) -> Option<&str> {
        self.tree.get(key)
    }

    fn parse_ingredient(&self, key: &str) -> Option<Ingredient> {
        self.tree
            .get(&key_ingredient(key))
            .and_then(|json| serde_json::from_str(json).ok())
    }

    fn parse_dish(&self, id: &str) -> Option<Dish> {
        self.tree
            .get(&key_dish(id))
            .and_then(|json| serde_json::from_str(json).ok())
    }

    pub fn get_ingredient(&self, key: &str) -> Result<Option<Ingredient>, String> {
        let normalized = normalize_key(key);
        let canonical = self
            .tree
            .get(&key_alias(&normalized))
            .map(str::to_string)
            .unwrap_or_else(|| normalized.clone());
        Ok(self
            .parse_ingredient(&canonical)
            .or_else(|| self.parse_ingredient(&normalized)))
    }

    pub fn get_dish(&self, id: &str) -> Result<Option<Dish>, String> {
        Ok(self.parse_dish(id))
    }

    pub fn get_metadata(&self, id: &str) -> Result<Option<Value>, String> {
        match self.tree.get(&key_metadata(id)) {
            Some(json) => serde_json::from_str(json)
                .map(Some)
                .map_err(|error| format!("bad metadata for {id}: {error}")),
            None => Ok(None),
        }
    }

    /// Ingredient lines of a dish, in recipe order, straight from the ordered
    /// `E d` edge index.
    pub fn dish_ingredients(&self, id: &str) -> Result<Vec<IngredientNeighbor>, String> {
        let prefix = prefix_edge_dish(id);
        let Some(end) = prefix_upper_bound(&prefix) else {
            return Ok(Vec::new());
        };
        let mut rows = Vec::new();
        for (_, value) in self.tree.range(&prefix, Some(&end)) {
            let mut neighbor: IngredientNeighbor =
                serde_json::from_str(&value).map_err(|error| error.to_string())?;
            neighbor.key = normalize_key(if neighbor.key.is_empty() {
                &neighbor.label
            } else {
                &neighbor.key
            });
            rows.push(neighbor);
        }
        Ok(rows)
    }

    /// Dishes for one source, from the ordered `R source dish` index.
    /// Used to pick a small graph view without scanning every dish.
    pub fn dishes_by_source(&self, source: &str, limit: usize) -> Result<Vec<Dish>, String> {
        if limit == 0 {
            return Ok(Vec::new());
        }
        let prefix = prefix_recipe(source);
        let Some(end) = prefix_upper_bound(&prefix) else {
            return Ok(Vec::new());
        };
        let mut rows = Vec::new();
        for (_, id) in self.tree.range(&prefix, Some(&end)) {
            if rows.len() >= limit {
                break;
            }
            if let Some(dish) = self.parse_dish(&id) {
                rows.push(dish);
            }
        }
        Ok(rows)
    }

    /// Dishes that have at least one ingredient edge, sorted by dish id.
    /// Used by the full graph view so dish records without ingredients stay
    /// out of the graph.
    pub fn dishes_with_ingredients(&self) -> Result<Vec<Dish>, String> {
        let prefix = sep(&["E", "i", ""]);
        let Some(end) = prefix_upper_bound(&prefix) else {
            return Ok(Vec::new());
        };
        let mut ids = BTreeSet::new();
        for (edge_key, _) in self.tree.range(&prefix, Some(&end)) {
            if let Some(id) = edge_key.rsplit(SEP).next() {
                ids.insert(id.to_string());
            }
        }
        let mut rows = Vec::new();
        for id in ids {
            if let Some(dish) = self.parse_dish(&id) {
                rows.push(dish);
            }
        }
        Ok(rows)
    }

    /// Every ingredient record, in key order.
    pub fn all_ingredients(&self) -> Result<Vec<Ingredient>, String> {
        let prefix = sep(&["I", ""]);
        let Some(end) = prefix_upper_bound(&prefix) else {
            return Ok(Vec::new());
        };
        let mut rows = Vec::new();
        for (_, value) in self.tree.range(&prefix, Some(&end)) {
            let item: Ingredient =
                serde_json::from_str(&value).map_err(|error| error.to_string())?;
            rows.push(item);
        }
        Ok(rows)
    }

    /// Dishes that use an ingredient, from the ordered `E i` edge index.
    pub fn ingredient_neighbors(
        &self,
        key: &str,
        limit: usize,
    ) -> Result<Vec<DishSummary>, String> {
        let canonical = self
            .get_ingredient(key)?
            .map(|item| item.key)
            .unwrap_or_else(|| normalize_key(key));
        if canonical.is_empty() {
            return Ok(Vec::new());
        }
        let prefix = prefix_edge_ingredient(&canonical);
        let Some(end) = prefix_upper_bound(&prefix) else {
            return Ok(Vec::new());
        };
        let mut rows = Vec::new();
        for (_, value) in self.tree.range(&prefix, Some(&end)) {
            if rows.len() >= limit {
                break;
            }
            let summary: DishSummary =
                serde_json::from_str(&value).map_err(|error| error.to_string())?;
            rows.push(summary);
        }
        Ok(rows)
    }

    /// Dishes that use every selected ingredient. Requires at least 2 picks.
    /// Each ingredient adjacency is a range scan; candidate dishes are checked
    /// through point lookups in the edge index. Results put dishes with fewer
    /// extra ingredients first, then sort by name.
    pub fn match_dishes(
        &self,
        selected: &[String],
        limit: usize,
    ) -> Result<Vec<MatchResult>, String> {
        if limit == 0 {
            return Ok(Vec::new());
        }
        let mut resolved = Vec::new();
        for raw in selected {
            let normalized = normalize_key(raw);
            if normalized.is_empty() {
                continue;
            }
            let canonical = self
                .tree
                .get(&key_alias(&normalized))
                .map(str::to_string)
                .unwrap_or(normalized);
            if !resolved.contains(&canonical) {
                resolved.push(canonical);
            }
        }
        if resolved.len() < 2 {
            return Ok(Vec::new());
        }

        // Read each selected ingredient's dish list (ordered edge index), then
        // intersect smallest-first. Each list is already sorted by dish id.
        let mut lists: Vec<(String, BTreeSet<String>)> = Vec::new();
        for key in &resolved {
            let prefix = prefix_edge_ingredient(key);
            let end =
                prefix_upper_bound(&prefix).ok_or_else(|| "bad ingredient key".to_string())?;
            let dishes: BTreeSet<String> = self
                .tree
                .range(&prefix, Some(&end))
                .into_iter()
                .filter_map(|(edge_key, _)| edge_key.rsplit(SEP).next().map(str::to_string))
                .collect();
            if dishes.is_empty() {
                return Ok(Vec::new());
            }
            lists.push((key.clone(), dishes));
        }
        lists.sort_by_key(|(_, dishes)| dishes.len());
        let mut candidates: BTreeSet<String> = lists[0].1.clone();
        for (_, dishes) in lists.iter().skip(1) {
            candidates.retain(|dish| dishes.contains(dish));
            if candidates.is_empty() {
                return Ok(Vec::new());
            }
        }

        let mut results = Vec::new();
        for dish_id in candidates {
            // Point lookups prove every selected ingredient is present; the
            // set intersection above already proved this, so count missing
            // ingredients from the dish's own edge range.
            let mut total = 0usize;
            let Some(end) = prefix_upper_bound(&prefix_edge_dish(&dish_id)) else {
                continue;
            };
            for (edge_key, _) in self.tree.range(&prefix_edge_dish(&dish_id), Some(&end)) {
                let ingredient_key = edge_key.rsplit(SEP).next().unwrap_or_default();
                if resolved.iter().any(|key| key == ingredient_key) {
                    total += 1;
                } else {
                    total += 1;
                }
            }
            let Some(dish) = self.parse_dish(&dish_id) else {
                continue;
            };
            results.push(MatchResult {
                dish: summary_of(&dish),
                selected_count: resolved.len(),
                missing_count: total.saturating_sub(resolved.len()),
                total_ingredients: total,
            });
        }
        results.sort_by(|a, b| {
            a.missing_count
                .cmp(&b.missing_count)
                .then_with(|| a.dish.name.to_lowercase().cmp(&b.dish.name.to_lowercase()))
                .then_with(|| a.dish.id.cmp(&b.dish.id))
        });
        results.truncate(limit);
        Ok(results)
    }

    /// Prefix search through the ordered `T term dish` index. Every query token
    /// must match the start of at least one term. Scores add the best weight
    /// for each token.
    pub fn search(&self, query: &str, limit: usize) -> Result<Vec<SearchResult>, String> {
        if limit == 0 {
            return Ok(Vec::new());
        }
        let tokens: Vec<String> = {
            let mut unique = Vec::new();
            for token in tokenize(query) {
                if !unique.contains(&token) {
                    unique.push(token);
                }
            }
            unique
        };
        if tokens.is_empty() {
            return Ok(Vec::new());
        }
        let mut totals: BTreeMap<String, i64> = BTreeMap::new();
        let mut token_matches: Vec<BTreeMap<String, i64>> = Vec::new();
        for token in &tokens {
            let start = sep(&["T", token]);
            let Some(end) = prefix_upper_bound(&start) else {
                return Ok(Vec::new());
            };
            let mut per_dish: BTreeMap<String, i64> = BTreeMap::new();
            for (edge_key, weight) in self.tree.range(&start, Some(&end)) {
                let Some(dish_id) = edge_key.rsplit(SEP).next() else {
                    continue;
                };
                let weight: i64 = weight.parse().unwrap_or(1);
                let entry = per_dish.entry(dish_id.to_string()).or_insert(weight);
                if weight > *entry {
                    *entry = weight;
                }
            }
            if per_dish.is_empty() {
                return Ok(Vec::new());
            }
            token_matches.push(per_dish);
        }
        for (dish_id, _) in &token_matches[0] {
            if token_matches
                .iter()
                .skip(1)
                .all(|map| map.contains_key(dish_id))
            {
                let score = token_matches
                    .iter()
                    .map(|map| *map.get(dish_id).unwrap_or(&0))
                    .sum();
                totals.insert(dish_id.clone(), score);
            }
        }
        let mut scored: Vec<(String, i64)> = totals.into_iter().collect();
        scored.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
        let mut results = Vec::new();
        for (dish_id, score) in scored {
            if results.len() >= limit {
                break;
            }
            if let Some(dish) = self.parse_dish(&dish_id) {
                results.push(SearchResult {
                    dish: summary_of(&dish),
                    score,
                });
            }
        }
        results.sort_by(|a, b| {
            b.score
                .cmp(&a.score)
                .then_with(|| a.dish.name.to_lowercase().cmp(&b.dish.name.to_lowercase()))
                .then_with(|| a.dish.id.cmp(&b.dish.id))
        });
        Ok(results)
    }

    pub fn stats(&self) -> GraphStats {
        let mut dishes = 0usize;
        let mut dishes_with_images = 0usize;
        let mut wikidata_dishes = 0usize;
        for (_, value) in self.tree.prefix(&sep(&["D", ""])) {
            let Ok(dish) = serde_json::from_str::<Dish>(&value) else {
                continue;
            };
            dishes += 1;
            if !dish.image_url.is_empty() {
                dishes_with_images += 1;
            }
            if dish.source == "wikidata" {
                wikidata_dishes += 1;
            }
        }
        let mut ingredients = 0usize;
        let mut ingredients_with_images = 0usize;
        for (_, value) in self.tree.prefix(&sep(&["I", ""])) {
            let Ok(item) = serde_json::from_str::<Ingredient>(&value) else {
                continue;
            };
            ingredients += 1;
            if !item.image_url.is_empty() {
                ingredients_with_images += 1;
            }
        }
        GraphStats {
            dishes,
            dishes_with_images,
            wikidata_dishes,
            ingredients,
            ingredients_with_images,
            links: self.tree.count_prefix(&sep(&["E", "i", ""])),
            steps: self.tree.count_prefix(&sep(&["S", ""])),
            search_terms: self.tree.count_prefix(&sep(&["T", ""])),
            aliases: self.tree.count_prefix(&sep(&["A", ""])),
            seq: self.seq,
            last_batch_id: self.last_batch_id.clone(),
        }
    }

    // ------------------------------------------------------------------
    // Write planning (pure reads) followed by separate commit. The server
    // replicates the planned batch before the leader commits it.
    // ------------------------------------------------------------------

    pub fn plan_put_ingredients(&self, ingredients: &[Ingredient]) -> Result<Vec<WriteOp>, String> {
        let mut ops = Vec::new();
        let mut seen = BTreeSet::new();
        for item in ingredients {
            let key = normalize_key(if item.key.trim().is_empty() {
                &item.name
            } else {
                &item.key
            });
            if key.is_empty() {
                return Err("ingredient needs a key or name".into());
            }
            if !seen.insert(key.clone()) {
                continue;
            }
            let mut record = item.clone();
            record.key = key.clone();
            if record.name.trim().is_empty() {
                record.name = key.clone();
            }
            let json = serde_json::to_string(&record).map_err(|error| error.to_string())?;
            ops.push(WriteOp::Put {
                key: key_ingredient(&key),
                value: json,
            });
            ops.push(WriteOp::Put {
                key: key_alias(&key),
                value: key.clone(),
            });
            for alias in &item.aliases {
                let alias_key = normalize_key(alias);
                if !alias_key.is_empty() && alias_key != key {
                    ops.push(WriteOp::Put {
                        key: key_alias(&alias_key),
                        value: key.clone(),
                    });
                }
            }
        }
        Ok(ops)
    }

    pub fn plan_put_dish(&self, dish: &Dish) -> Result<Vec<WriteOp>, String> {
        validate_dish(dish)?;
        let mut ops = Vec::new();
        let id = dish.id.as_str();

        // Remove old secondary keys before writing the replacement.
        if let Some(old) = self.parse_dish(id) {
            ops.extend(self.delete_dish_index_ops(&old));
        }
        ops.push(WriteOp::Delete { key: key_dish(id) });
        ops.push(WriteOp::Delete {
            key: key_metadata(id),
        });

        let clean_dish = Dish {
            slug: if dish.slug.trim().is_empty() {
                dish.id.clone()
            } else {
                dish.slug.clone()
            },
            emoji: if dish.emoji.trim().is_empty() {
                "🍽️".to_string()
            } else {
                dish.emoji.clone()
            },
            ..dish.clone()
        };
        let summary = summary_of(&clean_dish);
        let summary_json = serde_json::to_string(&summary).map_err(|error| error.to_string())?;
        let dish_json = serde_json::to_string(&clean_dish).map_err(|error| error.to_string())?;
        let metadata_json =
            serde_json::to_string(&clean_dish.metadata).map_err(|error| error.to_string())?;
        ops.push(WriteOp::Put {
            key: key_dish(id),
            value: dish_json,
        });
        ops.push(WriteOp::Put {
            key: key_metadata(id),
            value: metadata_json,
        });
        ops.push(WriteOp::Put {
            key: key_recipe(&clean_dish.source, id),
            value: id.to_string(),
        });

        let mut added_ingredients = BTreeSet::new();
        for (index, line) in clean_dish.ingredients.iter().enumerate() {
            let raw = if line.name.trim().is_empty() {
                &line.label
            } else {
                &line.name
            };
            let ingredient_key = normalize_key(raw);
            let label = if line.label.trim().is_empty() {
                raw.clone()
            } else {
                line.label.clone()
            };
            let edge_value = serde_json::to_string(&IngredientNeighbor {
                key: ingredient_key.clone(),
                label,
                amount: line.amount.clone(),
            })
            .map_err(|error| error.to_string())?;
            ops.push(WriteOp::Put {
                key: key_edge_dish(id, &ingredient_key, index + 1),
                value: edge_value,
            });
            ops.push(WriteOp::Put {
                key: key_edge_ingredient(&ingredient_key, id),
                value: summary_json.clone(),
            });
            if !self.tree.contains_key(&key_ingredient(&ingredient_key))
                && !added_ingredients.contains(&ingredient_key)
            {
                let minimal = Ingredient {
                    key: ingredient_key.clone(),
                    name: crate::store::title_case(&ingredient_key),
                    source: if clean_dish.source.is_empty() {
                        "user".to_string()
                    } else {
                        clean_dish.source.clone()
                    },
                    ..Ingredient::default()
                };
                ops.push(WriteOp::Put {
                    key: key_ingredient(&ingredient_key),
                    value: serde_json::to_string(&minimal).map_err(|error| error.to_string())?,
                });
                added_ingredients.insert(ingredient_key.clone());
            }
            // Keep a spelling alias, e.g. "San Marzano tomatoes" -> tomato.
            let alias = normalize_key(&line.label);
            if !alias.is_empty() && alias != ingredient_key {
                ops.push(WriteOp::Put {
                    key: key_alias(&alias),
                    value: ingredient_key.clone(),
                });
            }
        }
        for (index, step) in clean_dish.steps.iter().enumerate() {
            let cleaned = step.trim();
            if cleaned.is_empty() {
                continue;
            }
            ops.push(WriteOp::Put {
                key: key_step(id, index + 1),
                value: cleaned.to_string(),
            });
        }
        for (term, weight) in search_terms_for(&clean_dish) {
            ops.push(WriteOp::Put {
                key: key_term(&term, id),
                value: weight.to_string(),
            });
        }
        Ok(ops)
    }

    /// Plan inserts for a batch of dishes. Dish ids must be unique in one call.
    pub fn plan_put_dishes(&self, dishes: &[Dish]) -> Result<Vec<WriteOp>, String> {
        let mut seen = BTreeSet::new();
        let mut ops = Vec::new();
        for dish in dishes {
            if !seen.insert(dish.id.clone()) {
                return Err(format!(
                    "dish id '{}' appears more than once in this batch",
                    dish.id
                ));
            }
            ops.extend(self.plan_put_dish(dish)?);
        }
        Ok(ops)
    }

    fn delete_dish_index_ops(&self, old: &Dish) -> Vec<WriteOp> {
        let mut ops = Vec::new();
        let id = old.id.as_str();
        ops.push(WriteOp::Delete {
            key: key_recipe(&old.source, id),
        });
        for (edge_key, _) in self.tree.prefix(&prefix_edge_dish(id)) {
            let ingredient_key = edge_key.rsplit(SEP).next().unwrap_or_default().to_string();
            ops.push(WriteOp::Delete { key: edge_key });
            ops.push(WriteOp::Delete {
                key: key_edge_ingredient(&ingredient_key, id),
            });
        }
        for (step_key, _) in self.tree.prefix(&prefix_step(id)) {
            ops.push(WriteOp::Delete { key: step_key });
        }
        for (term, _) in search_terms_for(old) {
            ops.push(WriteOp::Delete {
                key: key_term(&term, id),
            });
        }
        ops
    }

    pub fn plan_delete_dish(&self, id: &str) -> Result<Vec<WriteOp>, String> {
        let Some(old) = self.parse_dish(id) else {
            return Err(format!("dish '{id}' not found"));
        };
        let mut ops = self.delete_dish_index_ops(&old);
        ops.push(WriteOp::Delete { key: key_dish(id) });
        ops.push(WriteOp::Delete {
            key: key_metadata(id),
        });
        Ok(ops)
    }

    /// Commit planned operations as the next WAL batch.
    pub fn commit_ops(&mut self, ops: Vec<WriteOp>) -> io::Result<u64> {
        let seq = self.seq + 1;
        let batch = Batch {
            seq,
            id: now_id(seq),
            ops,
        };
        self.commit_batch(&batch).map(|_| seq)
    }

    pub fn put_ingredients(&mut self, ingredients: &[Ingredient]) -> Result<u64, String> {
        let ops = self.plan_put_ingredients(ingredients)?;
        self.commit_ops(ops).map_err(|error| error.to_string())
    }

    pub fn put_dish(&mut self, dish: &Dish) -> Result<u64, String> {
        let ops = self.plan_put_dish(dish)?;
        self.commit_ops(ops).map_err(|error| error.to_string())
    }

    pub fn put_dishes(&mut self, dishes: &[Dish]) -> Result<u64, String> {
        let ops = self.plan_put_dishes(dishes)?;
        self.commit_ops(ops).map_err(|error| error.to_string())
    }

    pub fn delete_dish(&mut self, id: &str) -> Result<u64, String> {
        let ops = self.plan_delete_dish(id)?;
        self.commit_ops(ops).map_err(|error| error.to_string())
    }

    /// Append a batch to the WAL, fsync it, then apply it to the tree.
    /// The caller (leader or follower) must pass the next contiguous sequence.
    pub fn commit_batch(&mut self, batch: &Batch) -> io::Result<()> {
        if batch.seq != self.seq + 1 {
            return Err(io::Error::new(
                io::ErrorKind::InvalidData,
                format!("expected batch seq {}, got {}", self.seq + 1, batch.seq),
            ));
        }
        let line = serde_json::to_string(batch)
            .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
        self.wal.write_all(line.as_bytes())?;
        self.wal.write_all(b"\n")?;
        self.wal.sync_data()?;
        for op in &batch.ops {
            apply_op(&mut self.tree, op);
        }
        self.seq = batch.seq;
        self.last_batch_id = batch.id.clone();
        self.batches_since_snapshot += 1;
        if self.snapshot_every > 0 && self.batches_since_snapshot >= self.snapshot_every {
            self.write_snapshot()?;
        }
        Ok(())
    }

    pub fn snapshot(&self) -> Snapshot {
        Snapshot {
            seq: self.seq,
            last_batch_id: self.last_batch_id.clone(),
            entries: self.tree.range("", None),
        }
    }

    fn write_snapshot(&mut self) -> io::Result<()> {
        let snapshot = self.snapshot();
        write_snapshot_file(&self.snapshot_path, &snapshot)?;
        // WAL rows up to this sequence are now in the snapshot.
        let wal = File::create(&self.wal_path)?;
        wal.sync_data()?;
        drop(wal);
        self.wal = OpenOptions::new().append(true).open(&self.wal_path)?;
        self.batches_since_snapshot = 0;
        Ok(())
    }

    pub fn snapshot_to_disk(&mut self) -> io::Result<()> {
        self.write_snapshot()
    }

    /// Replace the whole store with a leader snapshot and make it durable.
    pub fn install_snapshot(&mut self, snapshot: Snapshot) -> io::Result<()> {
        write_snapshot_file(&self.snapshot_path, &snapshot)?;
        let wal = File::create(&self.wal_path)?;
        wal.sync_data()?;
        drop(wal);
        let mut tree = BTree::default();
        for (key, value) in &snapshot.entries {
            tree.insert(key.clone(), value.clone());
        }
        self.tree = tree;
        self.seq = snapshot.seq;
        self.last_batch_id = snapshot.last_batch_id;
        self.wal = OpenOptions::new().append(true).open(&self.wal_path)?;
        self.batches_since_snapshot = 0;
        Ok(())
    }
}

fn write_snapshot_file(path: &Path, snapshot: &Snapshot) -> io::Result<()> {
    let temp = path.with_extension("json.tmp");
    let mut file = File::create(&temp)?;
    serde_json::to_writer(&mut file, snapshot)
        .map_err(|error| io::Error::new(io::ErrorKind::InvalidData, error))?;
    file.write_all(b"\n")?;
    file.sync_all()?;
    drop(file);
    fs::rename(&temp, path)?;
    if let Some(parent) = path.parent() {
        if let Ok(dir) = File::open(parent) {
            let _ = dir.sync_all();
        }
    }
    Ok(())
}

fn apply_op(tree: &mut BTree, op: &WriteOp) {
    match op {
        WriteOp::Put { key, value } => {
            tree.insert(key.clone(), value.clone());
        }
        WriteOp::Delete { key } => {
            tree.remove(key);
        }
    }
}

fn title_case(value: &str) -> String {
    value
        .split(' ')
        .map(|word| {
            let mut chars = word.chars();
            match chars.next() {
                Some(first) => first.to_uppercase().collect::<String>() + chars.as_str(),
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static NEXT_DIR: AtomicU64 = AtomicU64::new(1);

    fn temp_dir() -> PathBuf {
        let id = NEXT_DIR.fetch_add(1, Ordering::SeqCst);
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|duration| duration.as_nanos())
            .unwrap_or(0);
        std::env::temp_dir().join(format!(
            "foodienod-db-unit-{}-{nanos}-{id}",
            std::process::id()
        ))
    }

    fn line(name: &str, label: &str, amount: &str) -> IngredientLine {
        IngredientLine {
            name: name.to_string(),
            label: label.to_string(),
            amount: amount.to_string(),
        }
    }

    fn dish(id: &str, name: &str, ingredients: &[(&str, &str)]) -> Dish {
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
            description: "A test dish with tomato and basil.".to_string(),
            story: "A story for the test dish.".to_string(),
            ingredients: ingredients
                .iter()
                .map(|(name, label)| line(name, label, "1"))
                .collect(),
            steps: vec![
                "Chop the ingredients.".to_string(),
                "Cook them together.".to_string(),
            ],
            tags: vec!["Test".to_string()],
            time: "10 min".to_string(),
            difficulty: "Easy".to_string(),
            servings: 2,
            image_url: "https://example.test/pizza.jpg".to_string(),
            source: "user".to_string(),
            source_id: id.to_string(),
            source_url: String::new(),
            license: "test".to_string(),
            metadata: serde_json::json!({"note": "test metadata", "country": "Testland"}),
        }
    }

    fn ingredients() -> Vec<Ingredient> {
        ["tomato", "basil", "mozzarella", "lettuce"]
            .iter()
            .map(|key| Ingredient {
                key: key.to_string(),
                name: title_case(key),
                description: format!("{key} ingredient"),
                kind: "Test".to_string(),
                source: "test".to_string(),
                image_url: format!("https://example.test/{key}.png"),
                aliases: vec![],
            })
            .collect()
    }

    #[test]
    fn normalization_matches_the_browser_rules() {
        assert_eq!(normalize_key("  Tomatoes "), "tomato");
        assert_eq!(normalize_key("Black beans"), "black bean");
        assert_eq!(normalize_key("ramen noodles"), "ramen");
        assert_eq!(normalize_key("Peaches!"), "peach");
        assert_eq!(normalize_key("couscous"), "couscous");
        assert_eq!(normalize_key(""), "");
        let tokens = tokenize("Miso-Peach Sorbet!");
        assert_eq!(tokens, vec!["miso", "peach", "sorbet"]);
    }

    #[test]
    fn put_match_search_neighbors_and_metadata() {
        let dir = temp_dir();
        let mut store = Storage::open(&dir, 0).unwrap();
        store.put_ingredients(&ingredients()).unwrap();
        store
            .put_dish(&dish(
                "pizza",
                "Test Pizza",
                &[
                    ("tomato", "Tomatoes"),
                    ("basil", "Basil"),
                    ("mozzarella", "Mozzarella"),
                ],
            ))
            .unwrap();
        store
            .put_dish(&dish(
                "salad",
                "Test Salad",
                &[
                    ("tomato", "Tomato"),
                    ("basil", "Basil"),
                    ("mozzarella", "Mozzarella"),
                    ("lettuce", "Lettuce"),
                ],
            ))
            .unwrap();

        let pizza = store.get_dish("pizza").unwrap().unwrap();
        assert_eq!(pizza.name, "Test Pizza");
        assert_eq!(
            store.get_metadata("pizza").unwrap().unwrap()["note"],
            "test metadata"
        );
        assert!(store.get_dish("missing").unwrap().is_none());

        let picked: Vec<String> = ["Tomatoes", "Basil"]
            .iter()
            .map(|key| key.to_string())
            .collect();
        let matches = store.match_dishes(&picked, 10).unwrap();
        assert_eq!(matches.len(), 2);
        assert_eq!(matches[0].dish.id, "pizza");
        assert_eq!(matches[0].missing_count, 1);
        assert_eq!(matches[1].dish.id, "salad");
        assert_eq!(matches[1].missing_count, 2);
        assert!(store
            .match_dishes(&["tomato".to_string()], 10)
            .unwrap()
            .is_empty());
        assert!(store
            .match_dishes(
                &[
                    "tomato".to_string(),
                    "lettuce".to_string(),
                    "basil".to_string()
                ],
                10
            )
            .unwrap()
            .iter()
            .all(|entry| entry.dish.id == "salad"));

        let found = store.search("test piz", 10).unwrap();
        assert_eq!(found[0].dish.id, "pizza");
        assert!(found.iter().any(|entry| entry.dish.id == "pizza"));
        assert!(store.search("zzzz", 10).unwrap().is_empty());

        let dishes_with_tomato = store.ingredient_neighbors("tomato", 10).unwrap();
        assert_eq!(dishes_with_tomato.len(), 2);
        let pizza_ingredients = store.dish_ingredients("pizza").unwrap();
        assert_eq!(pizza_ingredients.len(), 3);
        assert_eq!(pizza_ingredients[0].key, "tomato");
        assert_eq!(store.dishes_by_source("user", 10).unwrap().len(), 2);
        assert_eq!(store.dishes_by_source("user", 1).unwrap().len(), 1);
        assert!(store.dishes_by_source("seed", 10).unwrap().is_empty());

        let stats = store.stats();
        assert_eq!(stats.dishes, 2);
        assert_eq!(stats.ingredients, 4);
        assert_eq!(stats.links, 7);
        assert_eq!(stats.steps, 4);
        assert!(stats.search_terms > 0);
        drop(store);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn persistence_replays_wal_and_snapshots() {
        let dir = temp_dir();
        {
            let mut store = Storage::open(&dir, 2).unwrap();
            store.put_ingredients(&ingredients()).unwrap();
            let mut first = dish(
                "pizza",
                "Test Pizza",
                &[("tomato", "Tomato"), ("basil", "Basil")],
            );
            first.steps = vec!["Step one.".into(), "Step two.".into()];
            store.put_dish(&first).unwrap();
            let mut second = dish(
                "salad",
                "Test Salad",
                &[
                    ("tomato", "Tomato"),
                    ("basil", "Basil"),
                    ("lettuce", "Lettuce"),
                ],
            );
            second.steps = vec!["Step one.".into(), "Step two.".into()];
            store.put_dish(&second).unwrap();
            // Snapshot threshold is 2 batches: snapshot exists, then one more WAL batch.
            let mut third = dish(
                "soup",
                "Test Soup",
                &[("tomato", "Tomato"), ("lettuce", "Lettuce")],
            );
            third.steps = vec!["Step one.".into(), "Step two.".into()];
            store.put_dish(&third).unwrap();
            assert!(dir.join("snapshot.json").exists());
            assert!(dir.join("wal.log").exists());
        }
        {
            let store = Storage::open(&dir, 2).unwrap();
            assert_eq!(store.stats().dishes, 3);
            assert!(store.get_dish("pizza").unwrap().is_some());
            assert!(store.get_dish("soup").unwrap().is_some());
            assert_eq!(store.ingredient_neighbors("tomato", 10).unwrap().len(), 3);
            assert_eq!(store.search("soup", 5).unwrap()[0].dish.id, "soup");
        }
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn update_replaces_old_edges_and_terms_and_delete_cleans_up() {
        let dir = temp_dir();
        let mut store = Storage::open(&dir, 0).unwrap();
        store.put_ingredients(&ingredients()).unwrap();
        let mut original = dish(
            "pizza",
            "Old Pizza Name",
            &[("tomato", "Tomato"), ("basil", "Basil")],
        );
        original.steps = vec!["Old step.".to_string()];
        store.put_dish(&original).unwrap();
        assert_eq!(store.search("old", 5).unwrap().len(), 1);

        let mut changed = dish(
            "pizza",
            "New Pizza Name",
            &[("mozzarella", "Mozzarella"), ("basil", "Basil")],
        );
        changed.steps = vec!["New step one.".to_string(), "New step two.".to_string()];
        store.put_dish(&changed).unwrap();
        assert_eq!(
            store.get_dish("pizza").unwrap().unwrap().name,
            "New Pizza Name"
        );
        assert!(
            store.search("old", 5).unwrap().is_empty(),
            "old terms must be removed"
        );
        assert_eq!(store.search("new", 5).unwrap()[0].dish.id, "pizza");
        assert_eq!(store.ingredient_neighbors("tomato", 10).unwrap().len(), 0);
        assert_eq!(
            store.ingredient_neighbors("mozzarella", 10).unwrap().len(),
            1
        );
        assert_eq!(store.dish_ingredients("pizza").unwrap().len(), 2);
        assert_eq!(store.stats().links, 2);
        assert_eq!(store.stats().steps, 2);

        store.delete_dish("pizza").unwrap();
        assert!(store.get_dish("pizza").unwrap().is_none());
        assert!(store.get_metadata("pizza").unwrap().is_none());
        assert!(store.search("new", 5).unwrap().is_empty());
        assert_eq!(store.ingredient_neighbors("basil", 10).unwrap().len(), 0);
        assert_eq!(store.dishes_by_source("user", 10).unwrap().len(), 0);
        assert_eq!(store.stats().links, 0);
        assert_eq!(store.stats().steps, 0);
        assert!(store.delete_dish("pizza").is_err());
        drop(store);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn invalid_dishes_are_rejected() {
        let dir = temp_dir();
        let store = Storage::open(&dir, 0).unwrap();
        let mut bad = dish("bad", "Bad Dish", &[("tomato", "Tomato")]);
        bad.steps = vec!["Step.".into()];
        assert!(store.plan_put_dish(&bad).is_err());
        let mut external = dish("wikidata-q1", "External Dish", &[]);
        external.source = "wikidata".into();
        external.steps = vec![];
        assert!(store.plan_put_dish(&external).is_ok());
        let mut dup = dish(
            "dup",
            "Dup Dish",
            &[("tomato", "Tomato"), ("tomatoes", "Tomatoes")],
        );
        dup.steps = vec!["Step.".into()];
        assert!(store.plan_put_dish(&dup).is_err());
        drop(store);
        fs::remove_dir_all(&dir).ok();
    }

    #[test]
    fn snapshot_install_replaces_state() {
        let dir = temp_dir();
        let mut store = Storage::open(&dir, 0).unwrap();
        store.put_ingredients(&ingredients()).unwrap();
        let mut first = dish(
            "pizza",
            "Test Pizza",
            &[("tomato", "Tomato"), ("basil", "Basil")],
        );
        first.steps = vec!["Step.".into()];
        store.put_dish(&first).unwrap();
        let snapshot = store.snapshot();
        let mut other = Storage::open(&dir, 0).unwrap();
        other.install_snapshot(snapshot).unwrap();
        assert_eq!(other.seq(), 2);
        assert!(other.get_dish("pizza").unwrap().is_some());
        drop(store);
        drop(other);
        fs::remove_dir_all(&dir).ok();
    }
}
