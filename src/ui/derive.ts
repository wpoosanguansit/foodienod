// Pure helpers that derive view data from the model.
import {
  buildFlavourGraph,
  cleanText,
  findDishMatches,
  normalizeIngredient,
  rankPopularDishes,
  titleCase,
} from "../logic.js";
import {
  allDishes,
  baseFeed,
  catalog,
  getCatalogItem,
  loadLayout,
  offers as offersList,
  type Dish,
  type FeedItem,
  type GraphEdge,
  type GraphNode,
  type Layout,
  type Match,
  type Pick,
  type RawGraph,
} from "./data";
import type { AppModel } from "./model";

export function picksKey(picks: ReadonlyArray<{ key: string }>): string {
  return picks.map((item) => item.key).join("|");
}

export function allFeedItems(m: AppModel): FeedItem[] {
  return [...m.localFeed, ...baseFeed];
}

export function baseEngagement(item: FeedItem): number {
  return item.kind === "chef" ? (item.backs ?? 0) : (item.likes ?? 0);
}

export function popularNow(m: AppModel, limit = 3): Array<{ dish: Dish; score: number }> {
  return rankPopularDishes(allDishes(m), allFeedItems(m), [...m.feedSupport], limit) as Array<{ dish: Dish; score: number }>;
}

export function getMatchState(m: AppModel): {
  matches: Match[];
  top: Match | null;
  alternatives: Match[];
} {
  const picks = m.picks;
  const matches: Match[] =
    picks.length >= 2 && m.matches && m.matches.key === picksKey(picks)
      ? m.matches.results
      : (findDishMatches(allDishes(m), picks.map((item) => item.key)) as Match[]);
  const top = matches[0] ?? null;
  return { matches, top, alternatives: matches.filter((match) => match.dish.id !== top?.dish.id) };
}

export function currentGraph(m: AppModel): RawGraph {
  if (!m.dbGraph) {
    return buildFlavourGraph(allDishes(m), catalog) as RawGraph;
  }
  const dishTheme = new Map(allDishes(m).map((dish) => [dish.id, dish.theme]));
  const nodes: GraphNode[] = m.dbGraph.nodes.map((node) =>
    node.type === "dish"
      ? { ...node, theme: dishTheme.get(node.dishId ?? "") ?? "saffron" }
      : { ...node, emoji: getCatalogItem(node.key ?? "", m.dbIngredients)?.emoji ?? "✦" },
  );
  const edges: GraphEdge[] = m.dbGraph.edges.map((edge) => ({ ...edge }));
  const added = [...m.localRecipes, ...m.extraDishes];
  if (added.length) {
    const part = buildFlavourGraph(added, catalog) as RawGraph;
    const nodeIds = new Set(nodes.map((node) => node.id));
    const edgeIds = new Set(edges.map((edge) => edge.id));
    for (const node of part.nodes) {
      if (nodeIds.has(node.id)) continue;
      nodeIds.add(node.id);
      nodes.push(node);
    }
    for (const edge of part.edges) {
      if (edgeIds.has(edge.id)) continue;
      edgeIds.add(edge.id);
      edges.push(edge);
    }
  }
  return { nodes, edges };
}

// Recompute the deterministic layout only when the graph or stage size changed.
export function withLayout(m: AppModel): AppModel {
  const graph = currentGraph(m);
  const key = `${Math.round(m.stage.width)}x${Math.round(m.stage.height)}|${graph.nodes.map((node) => node.id).join(",")}|${graph.edges.length}|${m.extraDishes.length}`;
  if (m.layout && m.layoutKey === key) return m;
  const layout = loadLayout(graph, m.stage.width, m.stage.height);
  return { ...m, layout, layoutKey: key, view: { scale: 1, tx: 0, ty: 0 }, drag: null, skipNextClick: false };
}

// Every ingredient the browser knows: the built-in catalogue first, then all
// ingredients from the Rust database, sorted by name.
export function pickerItemList(m: AppModel): Pick[] {
  const items: Pick[] = [];
  const seen = new Set<string>();
  const add = (key: unknown, name: unknown, emoji: unknown) => {
    const normalized = normalizeIngredient(key) as string;
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    const label = (cleanText(name, 60) as string) || (titleCase(normalized) as string);
    items.push({ key: normalized, name: label, emoji: (cleanText(emoji, 8) as string) || "✦" });
  };
  for (const item of catalog) add(item.key, item.name, item.emoji);
  const databaseItems = m.dbIngredients
    .map((item) => ({
      key: normalizeIngredient(item.key) as string,
      name: (cleanText(item.name, 60) as string) || (titleCase(item.key) as string),
      emoji: "✦",
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  for (const item of databaseItems) add(item.key, item.name, item.emoji);
  for (const pick of m.picks) add(pick.key, pick.name, pick.emoji);
  return items;
}

export function sourceNote(m: AppModel): string {
  if (m.source === "database" && m.sourceMeta) {
    const meta = m.sourceMeta;
    const totalDishes = Number(meta.totalDishes) || 0;
    const totalIngredients = Number(meta.totalIngredients) || 0;
    const shownDishes = Number(meta.shownDishes) || 0;
    const shownIngredients = Number(meta.shownIngredients) || 0;
    return `Rust database · ${shownDishes} dishes and ${shownIngredients} ingredients shown · search all ${totalDishes.toLocaleString("en-US")} dishes and ${totalIngredients.toLocaleString("en-US")} ingredients`;
  }
  if (m.source === "offline") return "Database offline · showing built-in sample";
  return "Connecting to the Rust database…";
}

export function visibleFeed(m: AppModel): FeedItem[] {
  if (m.feedTab === "popular") {
    return [...allFeedItems(m)]
      .sort((a, b) => {
        const scoreA = baseEngagement(a) + (m.feedSupport.includes(a.id) ? 1 : 0);
        const scoreB = baseEngagement(b) + (m.feedSupport.includes(b.id) ? 1 : 0);
        return scoreB - scoreA;
      })
      .slice(0, 4);
  }
  return allFeedItems(m).slice(0, 4);
}

export function visibleOffers(m: AppModel) {
  const list = offersList;
  return m.activeArea === "all" ? list : list.filter((offer) => offer.area === m.activeArea);
}

