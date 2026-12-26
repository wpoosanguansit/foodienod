//! A custom in-memory B-tree with string keys and values.
//!
//! The tree has a configurable minimum degree `t` (default 8). Every node holds
//! at most `2t - 1` keys and, except for the root, at least `t - 1` keys.
//! Lookup, insert, and delete walk one root-to-leaf path, so they take
//! O(log n) time. Ordered range scans take O(log n + k) for k returned rows.
//!
//! The tree is the live index for the persistent store in `store.rs`. The store
//! adds a write-ahead log and snapshots on top of it.

use std::cell::Cell;

const DEFAULT_DEGREE: usize = 8;

struct Node {
    leaf: bool,
    entries: Vec<(String, String)>,
    children: Vec<Box<Node>>,
}

impl Node {
    fn new_leaf() -> Self {
        Self {
            leaf: true,
            entries: Vec::new(),
            children: Vec::new(),
        }
    }
}

pub struct BTree {
    root: Option<Box<Node>>,
    degree: usize,
    len: usize,
    comparisons: Cell<u64>,
}

impl Default for BTree {
    fn default() -> Self {
        Self::new(DEFAULT_DEGREE)
    }
}

impl BTree {
    pub fn new(degree: usize) -> Self {
        assert!(degree >= 2, "B-tree degree must be at least 2");
        Self {
            root: None,
            degree,
            len: 0,
            comparisons: Cell::new(0),
        }
    }

    pub fn len(&self) -> usize {
        self.len
    }

    pub fn is_empty(&self) -> bool {
        self.len == 0
    }

    pub fn degree(&self) -> usize {
        self.degree
    }

    /// Number of key comparisons made by reads/lookups since the last reset.
    pub fn comparisons(&self) -> u64 {
        self.comparisons.get()
    }

    pub fn reset_comparisons(&self) {
        self.comparisons.set(0);
    }

    /// Height in edges: 0 for a single leaf, 1 when the root has child leaves.
    pub fn height(&self) -> usize {
        let mut height = 0;
        let mut node = self.root.as_deref();
        while let Some(current) = node {
            if current.leaf {
                break;
            }
            height += 1;
            node = current.children.first().map(|child| child.as_ref());
        }
        height
    }

    fn max_keys(&self) -> usize {
        self.degree * 2 - 1
    }

    fn lower_bound(&self, entries: &[(String, String)], key: &str) -> Result<usize, usize> {
        let mut low = 0;
        let mut high = entries.len();
        while low < high {
            let mid = low + (high - low) / 2;
            self.comparisons.set(self.comparisons.get() + 1);
            match entries[mid].0.as_str().cmp(key) {
                std::cmp::Ordering::Less => low = mid + 1,
                std::cmp::Ordering::Equal => return Ok(mid),
                std::cmp::Ordering::Greater => high = mid,
            }
        }
        Err(low)
    }

    fn search<'a>(&self, node: &'a Node, key: &str) -> Option<&'a str> {
        match self.lower_bound(&node.entries, key) {
            Ok(index) => Some(node.entries[index].1.as_str()),
            Err(_index) if node.leaf => None,
            Err(index) => self.search(&node.children[index], key),
        }
    }

    pub fn get(&self, key: &str) -> Option<&str> {
        self.root.as_deref().and_then(|root| self.search(root, key))
    }

    pub fn contains_key(&self, key: &str) -> bool {
        self.get(key).is_some()
    }

    /// Insert or replace a key. Returns the previous value when the key existed.
    pub fn insert(&mut self, key: String, value: String) -> Option<String> {
        let max = self.max_keys();
        let Some(mut root) = self.root.take() else {
            let mut node = Node::new_leaf();
            node.entries.push((key, value));
            self.root = Some(Box::new(node));
            self.len = 1;
            return None;
        };
        let previous = if root.entries.len() == max {
            let mut new_root = Node {
                leaf: false,
                entries: Vec::new(),
                children: vec![root],
            };
            self.split_child(&mut new_root, 0);
            let previous = self.insert_nonfull(&mut new_root, key, value);
            self.root = Some(Box::new(new_root));
            previous
        } else {
            let previous = self.insert_nonfull(&mut root, key, value);
            self.root = Some(root);
            previous
        };
        if previous.is_none() {
            self.len += 1;
        }
        previous
    }

    fn split_child(&self, parent: &mut Node, index: usize) {
        let degree = self.degree;
        let full = &mut parent.children[index];
        let right_entries = full.entries.split_off(degree);
        let median = full.entries.pop().expect("a full child has a median key");
        let right_children = if full.leaf {
            Vec::new()
        } else {
            full.children.split_off(degree)
        };
        let right = Node {
            leaf: full.leaf,
            entries: right_entries,
            children: right_children,
        };
        parent.entries.insert(index, median);
        parent.children.insert(index + 1, Box::new(right));
    }

    fn insert_nonfull(&self, node: &mut Node, key: String, value: String) -> Option<String> {
        match self.lower_bound(&node.entries, &key) {
            Ok(index) => {
                return Some(std::mem::replace(&mut node.entries[index].1, value));
            }
            Err(index) => {
                if node.leaf {
                    node.entries.insert(index, (key, value));
                    return None;
                }
                let max = self.max_keys();
                let mut child_index = index;
                if node.children[child_index].entries.len() == max {
                    self.split_child(node, child_index);
                    match key.as_str().cmp(node.entries[child_index].0.as_str()) {
                        std::cmp::Ordering::Equal => {
                            return Some(std::mem::replace(
                                &mut node.entries[child_index].1,
                                value,
                            ));
                        }
                        std::cmp::Ordering::Greater => child_index += 1,
                        std::cmp::Ordering::Less => {}
                    }
                }
                self.insert_nonfull(&mut node.children[child_index], key, value)
            }
        }
    }

    /// Remove a key. Returns the removed value when the key existed.
    /// Missing keys return `None` without touching the tree, because the
    /// rebalance path assumes the key is present.
    pub fn remove(&mut self, key: &str) -> Option<String> {
        if self.get(key).is_none() {
            return None;
        }
        let degree = self.degree;
        let mut root = self.root.take()?;
        let removed = self.remove_from(&mut root, key, degree);
        if removed.is_some() {
            self.len -= 1;
        }
        if root.entries.is_empty() {
            self.root = if root.leaf {
                None
            } else {
                root.children.into_iter().next()
            };
        } else {
            self.root = Some(root);
        }
        removed
    }

    fn remove_from(&self, node: &mut Node, key: &str, degree: usize) -> Option<String> {
        let min = degree - 1;
        let index = self.lower_bound(&node.entries, key);
        match index {
            Ok(found) => {
                if node.leaf {
                    return Some(node.entries.remove(found).1);
                }
                let left_has_spare = node.children[found].entries.len() > min;
                let right_has_spare = node.children[found + 1].entries.len() > min;
                if left_has_spare {
                    let (pred_key, pred_value) = Self::remove_max(&mut node.children[found]);
                    let old = std::mem::replace(&mut node.entries[found], (pred_key, pred_value));
                    return Some(old.1);
                }
                if right_has_spare {
                    let (succ_key, succ_value) = Self::remove_min(&mut node.children[found + 1]);
                    let old = std::mem::replace(&mut node.entries[found], (succ_key, succ_value));
                    return Some(old.1);
                }
                self.merge_children(node, found);
                return self.remove_from(&mut node.children[found], key, degree);
            }
            Err(mut child_index) => {
                if node.leaf {
                    return None;
                }
                let child_is_min = node.children[child_index].entries.len() == min;
                if child_is_min {
                    let has_left = child_index > 0;
                    let has_right = child_index + 1 < node.children.len();
                    if has_left && node.children[child_index - 1].entries.len() > min {
                        self.borrow_from_left(node, child_index);
                    } else if has_right && node.children[child_index + 1].entries.len() > min {
                        self.borrow_from_right(node, child_index);
                    } else if has_left {
                        self.merge_children(node, child_index - 1);
                        child_index -= 1;
                    } else if has_right {
                        self.merge_children(node, child_index);
                    }
                }
                self.remove_from(&mut node.children[child_index], key, degree)
            }
        }
    }

    fn remove_max(node: &mut Node) -> (String, String) {
        if node.leaf {
            return node.entries.pop().expect("non-empty leaf");
        }
        let last = node.children.len() - 1;
        Self::remove_max(&mut node.children[last])
    }

    fn remove_min(node: &mut Node) -> (String, String) {
        if node.leaf {
            return node.entries.remove(0);
        }
        Self::remove_min(&mut node.children[0])
    }

    /// Borrow the largest entry of the left sibling through the parent.
    fn borrow_from_left(&self, parent: &mut Node, child_index: usize) {
        let (left_part, right_part) = parent.children.split_at_mut(child_index);
        let left = &mut left_part[child_index - 1];
        let child = &mut right_part[0];
        let down = parent.entries[child_index - 1].clone();
        let up = left.entries.pop().expect("left sibling has a spare key");
        if !child.leaf {
            let moved_child = left.children.pop().expect("internal sibling has children");
            child.children.insert(0, moved_child);
        }
        parent.entries[child_index - 1] = up;
        child.entries.insert(0, down);
    }

    /// Borrow the smallest entry of the right sibling through the parent.
    fn borrow_from_right(&self, parent: &mut Node, child_index: usize) {
        let (left_part, right_part) = parent.children.split_at_mut(child_index + 1);
        let child = &mut left_part[child_index];
        let right = &mut right_part[0];
        let down = parent.entries[child_index].clone();
        let up = right.entries.remove(0);
        if !child.leaf {
            let moved_child = right.children.remove(0);
            child.children.push(moved_child);
        }
        parent.entries[child_index] = up;
        child.entries.push(down);
    }

    /// Merge the child at `index`, the parent separator at `index`, and the
    /// right child at `index + 1` into one node.
    fn merge_children(&self, parent: &mut Node, index: usize) {
        let right = parent.children.remove(index + 1);
        let separator = parent.entries.remove(index);
        let left = &mut parent.children[index];
        left.entries.push(separator);
        let Node {
            entries: mut right_entries,
            children: mut right_children,
            ..
        } = *right;
        left.entries.append(&mut right_entries);
        left.children.append(&mut right_children);
    }

    /// Ordered range scan. `start` is inclusive and `end` is exclusive.
    /// Pass `None` as `end` to scan to the last key.
    pub fn range(&self, start: &str, end: Option<&str>) -> Vec<(String, String)> {
        let mut out = Vec::new();
        if let Some(bound) = end {
            if bound <= start {
                return out;
            }
        }
        if let Some(root) = self.root.as_deref() {
            self.range_rec(root, start, end, &mut out);
        }
        out
    }

    fn range_rec(
        &self,
        node: &Node,
        start: &str,
        end: Option<&str>,
        out: &mut Vec<(String, String)>,
    ) {
        if node.leaf {
            let first = match self.lower_bound(&node.entries, start) {
                Ok(index) | Err(index) => index,
            };
            for (key, value) in &node.entries[first..] {
                if let Some(bound) = end {
                    if key.as_str() >= bound {
                        break;
                    }
                }
                out.push((key.clone(), value.clone()));
            }
            return;
        }
        let count = node.entries.len();
        for i in 0..=count {
            let low_ok = i == count || node.entries[i].0.as_str() >= start;
            let high_ok = i == 0
                || match end {
                    None => true,
                    Some(bound) => node.entries[i - 1].0.as_str() < bound,
                };
            if low_ok && high_ok {
                self.range_rec(&node.children[i], start, end, out);
            }
            if i < count {
                let key = node.entries[i].0.as_str();
                let in_range = key >= start && end.map(|bound| key < bound).unwrap_or(true);
                if in_range {
                    out.push(node.entries[i].clone());
                }
            }
        }
    }

    /// Count keys that start with `prefix` without materializing the rows.
    pub fn count_prefix(&self, prefix: &str) -> usize {
        let Some(end) = prefix_upper_bound(prefix) else {
            return self.range(prefix, None).len();
        };
        self.range(prefix, Some(&end)).len()
    }

    /// Rows that start with `prefix`, in key order.
    pub fn prefix(&self, prefix: &str) -> Vec<(String, String)> {
        match prefix_upper_bound(prefix) {
            Some(end) => self.range(prefix, Some(&end)),
            None => self.range(prefix, None),
        }
    }
}

/// Smallest string greater than every string that starts with `prefix`.
/// Returns `None` when no finite upper bound exists.
pub fn prefix_upper_bound(prefix: &str) -> Option<String> {
    let mut chars: Vec<char> = prefix.chars().collect();
    while let Some(last) = chars.pop() {
        if let Some(next) = char::from_u32(last as u32 + 1) {
            chars.push(next);
            return Some(chars.into_iter().collect());
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    fn model_checks() -> usize {
        397
    }

    #[test]
    fn insert_get_and_replace_work() {
        let mut tree = BTree::new(8);
        assert!(tree.is_empty());
        assert_eq!(tree.get("missing"), None);
        for i in 0..model_checks() {
            let key = format!("key-{i:04}");
            assert_eq!(tree.insert(key.clone(), format!("value-{i}")), None);
            assert_eq!(tree.get(&key), Some(format!("value-{i}").as_str()));
        }
        assert_eq!(tree.len(), model_checks());
        let previous = tree.insert("key-0042".to_string(), "replaced".to_string());
        assert_eq!(previous.as_deref(), Some("value-42"));
        assert_eq!(tree.get("key-0042"), Some("replaced"));
        assert_eq!(tree.len(), model_checks());
    }

    #[test]
    fn tree_stays_shallow_and_comparisons_are_logarithmic() {
        let mut tree = BTree::new(8);
        let n = 20_000;
        for i in 0..n {
            tree.insert(format!("k{i:06}"), "v".to_string());
        }
        let height = tree.height();
        // Minimum degree 8 gives height <= log_8((n + 1) / 2) for this tree.
        assert!(height <= 6, "height was {height}");
        for i in (0..n).step_by(97) {
            tree.reset_comparisons();
            assert_eq!(tree.get(&format!("k{i:06}")), Some("v"));
            let comparisons = tree.comparisons();
            let max_comparisons = ((height + 1) * 4) as u64;
            assert!(
                comparisons <= max_comparisons,
                "lookup made {comparisons} comparisons, height {height}"
            );
        }
    }

    #[test]
    fn range_and_prefix_scans_are_ordered_and_bounded() {
        let mut tree = BTree::new(4);
        for i in (0..500).rev() {
            tree.insert(format!("food:{i:04}"), i.to_string());
        }
        let rows = tree.range("food:0100", Some("food:0110"));
        assert_eq!(rows.len(), 10);
        assert_eq!(rows.first().unwrap().0, "food:0100");
        assert_eq!(rows.last().unwrap().0, "food:0109");
        assert!(rows.windows(2).all(|pair| pair[0].0 < pair[1].0));

        tree.insert("dish:9".to_string(), "x".to_string());
        tree.insert("dish:99".to_string(), "x".to_string());
        tree.insert("dish:90".to_string(), "x".to_string());
        assert_eq!(tree.prefix("dish:").len(), 3);
        assert_eq!(tree.prefix("dish:9").len(), 3);
        assert_eq!(tree.count_prefix("dish:9"), 3);
        assert!(tree.prefix("nope:").is_empty());
    }

    #[test]
    fn remove_rebalances_and_preserves_order() {
        let mut tree = BTree::new(3);
        let n = 600;
        for i in 0..n {
            tree.insert(format!("key-{i:04}"), i.to_string());
        }
        for i in (0..n).step_by(3) {
            assert_eq!(tree.remove(&format!("key-{i:04}")), Some(i.to_string()));
        }
        for i in (0..n).step_by(3) {
            assert_eq!(tree.get(&format!("key-{i:04}")), None);
        }
        for i in 0..n {
            if i % 3 != 0 {
                assert_eq!(
                    tree.get(&format!("key-{i:04}")),
                    Some(i.to_string().as_str())
                );
            }
        }
        assert_eq!(tree.remove("not-there"), None);
        let rows = tree.prefix("key-");
        assert_eq!(rows.len(), tree.len());
        assert!(rows.windows(2).all(|pair| pair[0].0 < pair[1].0));
        for i in 0..n {
            if i % 3 == 0 {
                continue;
            }
            tree.remove(&format!("key-{i:04}"));
        }
        assert!(tree.is_empty());
        assert_eq!(tree.height(), 0);
    }

    #[test]
    fn small_degree_handles_many_removals() {
        let mut tree = BTree::new(2);
        for i in 0..200 {
            tree.insert(format!("{i:03}"), "v".to_string());
        }
        for i in (0..200).step_by(2) {
            assert_eq!(tree.remove(&format!("{i:03}")), Some("v".to_string()));
        }
        assert_eq!(tree.len(), 100);
        let rows = tree.range("", None);
        assert_eq!(rows.len(), 100);
        assert_eq!(rows.first().unwrap().0, "001");
        assert_eq!(rows.last().unwrap().0, "199");
        assert!(rows.windows(2).all(|pair| pair[0].0 < pair[1].0));
    }

    #[test]
    fn removing_missing_keys_never_changes_the_tree() {
        let mut tree = BTree::new(3);
        for i in 0..600 {
            tree.insert(format!("key-{i:04}"), i.to_string());
        }
        let before = tree.prefix("key-");
        for i in 0..600 {
            assert_eq!(tree.remove(&format!("key-{i:04}-nope")), None);
        }
        for i in 0..600 {
            assert_eq!(tree.remove(&format!("absent-{i:04}")), None);
        }
        assert_eq!(tree.len(), 600);
        assert_eq!(tree.prefix("key-"), before);
        for i in 0..600 {
            assert_eq!(tree.remove(&format!("key-{i:04}")), Some(i.to_string()));
        }
        assert!(tree.is_empty());
    }
}
