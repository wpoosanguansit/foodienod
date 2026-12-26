// Network calls to the Rust database read APIs, with board failover.
import { Effect } from "effect";
import {
  DB_FETCH_TIMEOUT_MS,
  GRAPH_DISH_LIMIT,
  mergeDatabaseDish,
  type DbIngredient,
  type Dish,
  type GraphEdge,
  type GraphNode,
  type RawGraph,
  type SourceMeta,
} from "./data";

export function dbApiUrls(): string[] {
  const meta =
    document.querySelector('meta[name="foodienod-db-api"]')?.getAttribute("content") ??
    "http://127.0.0.1:7104,http://127.0.0.1:7105,http://127.0.0.1:7106";
  return meta
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
}

// Try each board in order. A timeout or a bad reply moves on to the next one.
export const fetchJsonFromApi = (path: string): Effect.Effect<unknown | null> =>
  Effect.promise(async () => {
    for (const baseUrl of dbApiUrls()) {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), DB_FETCH_TIMEOUT_MS);
      try {
        const response = await fetch(`${baseUrl}${path}`, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) continue;
        return await response.json();
      } catch {
        // Try the next board.
      } finally {
        window.clearTimeout(timer);
      }
    }
    return null;
  });

export interface GraphLoadResult {
  dishes: Dish[];
  ingredients: DbIngredient[];
  graph: RawGraph;
  meta: SourceMeta | null;
}

export const loadGraphFromApi = (): Effect.Effect<GraphLoadResult | null> =>
  Effect.all(
    [fetchJsonFromApi(`/api/graph?limit=${GRAPH_DISH_LIMIT}`), fetchJsonFromApi("/api/ingredients")],
    { concurrency: 2 },
  ).pipe(
    Effect.map(([graphPayload, ingredientRows]): GraphLoadResult | null => {
      const payload = graphPayload as {
        dishes?: unknown[];
        ingredients?: unknown[];
        graph?: { nodes?: unknown[]; edges?: unknown[] };
        meta?: SourceMeta;
      } | null;
      if (
        !payload ||
        !Array.isArray(payload.dishes) ||
        payload.dishes.length === 0 ||
        !Array.isArray(payload.graph?.nodes) ||
        !Array.isArray(payload.graph?.edges)
      ) {
        return null;
      }
      const dishes = payload.dishes
        .map((raw, index) => mergeDatabaseDish(raw, index))
        .filter((dish): dish is Dish => dish !== null);
      if (dishes.length === 0) return null;
      const ingredientSource = Array.isArray(ingredientRows)
        ? (ingredientRows as DbIngredient[])
        : Array.isArray(payload.ingredients)
          ? (payload.ingredients as DbIngredient[])
          : [];
      return {
        dishes,
        ingredients: ingredientSource,
        graph: {
          nodes: payload.graph.nodes as GraphNode[],
          edges: payload.graph.edges as GraphEdge[],
        },
        meta: payload.meta ?? null,
      };
    }),
  );

export const loadMatchesFromApi = (keys: ReadonlyArray<string>, limit = 8): Effect.Effect<unknown[] | null> =>
  fetchJsonFromApi(`/api/match?keys=${encodeURIComponent(keys.join("|"))}&limit=${limit}`).pipe(
    Effect.map((payload) => {
      const results = (payload as { results?: unknown } | null)?.results;
      return Array.isArray(results) ? results : null;
    }),
  );

export const searchFromApi = (query: string, limit = 8): Effect.Effect<Dish[] | null> =>
  fetchJsonFromApi(`/api/search?q=${encodeURIComponent(query)}&limit=${limit}`).pipe(
    Effect.map((payload) => {
      const rows = (payload as { results?: unknown } | null)?.results;
      if (!Array.isArray(rows)) return null;
      const dishes: Dish[] = [];
      for (const row of rows as Array<{ dish?: unknown }>) {
        const dish = mergeDatabaseDish(row?.dish, dishes.length);
        if (dish) dishes.push(dish);
      }
      return dishes;
    }),
  );
