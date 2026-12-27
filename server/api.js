// Server-side calls to the Rust database read APIs, with board failover.
// The browser no longer calls the database; the Node server does it for the
// htmx fragments and for the first page render.
import { existsSync, readFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { homedir } from "node:os";
import { join } from "node:path";
import { mergeDatabaseDish } from "../src/state.js";

const DEFAULT_API = [
  "https://100.65.202.98:7104",
  "https://100.119.254.28:7104",
  "https://100.68.167.38:7104",
  "http://127.0.0.1:7104",
  "http://127.0.0.1:7105",
  "http://127.0.0.1:7106",
];

const FETCH_TIMEOUT_MS = Number(process.env.FOODIENOD_DB_TIMEOUT_MS) || 1800;
export const GRAPH_DISH_LIMIT = 30;

export function dbApiUrls() {
  const configured = process.env.FOODIENOD_DB_API;
  if (configured) {
    return configured
      .split(",")
      .map((value) => value.trim().replace(/\/+$/, ""))
      .filter(Boolean);
  }
  return DEFAULT_API;
}

// The Pi boards use a self-made cluster CA. Trust it for server-side HTTPS
// reads when the deploy script made a CA file on this machine.
function clusterCa() {
  const file = process.env.FOODIENOD_CA_FILE || join(homedir(), ".foodienod", "tls", "ca.crt");
  try {
    return existsSync(file) ? readFileSync(file, "utf8") : undefined;
  } catch {
    return undefined;
  }
}

function requestJson(urlString) {
  return new Promise((resolve) => {
    let settled = false;
    const done = (value) => {
      if (!settled) {
        settled = true;
        resolve(value);
      }
    };
    let target;
    try {
      target = new URL(urlString);
    } catch {
      done(null);
      return;
    }
    const isHttps = target.protocol === "https:";
    let req;
    try {
      req = (isHttps ? httpsRequest : httpRequest)(target, { method: "GET", ca: isHttps ? clusterCa() : undefined }, (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          done(null);
          return;
        }
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          try {
            done(JSON.parse(body));
          } catch {
            done(null);
          }
        });
        res.on("error", () => done(null));
      });
    } catch {
      done(null);
      return;
    }
    req.setTimeout(FETCH_TIMEOUT_MS, () => {
      req.destroy();
      done(null);
    });
    req.on("error", () => done(null));
    req.end();
  });
}

// Try each node in order. A timeout or a bad reply moves on to the next one.
export async function fetchJsonFromApi(path) {
  for (const baseUrl of dbApiUrls()) {
    const data = await requestJson(`${baseUrl}${path}`);
    if (data !== null && data !== undefined) return data;
  }
  return null;
}

export async function loadGraphFromApi() {
  const [graphPayload, ingredientRows] = await Promise.all([
    fetchJsonFromApi(`/api/graph?limit=${GRAPH_DISH_LIMIT}`),
    fetchJsonFromApi("/api/ingredients"),
  ]);
  const payload = graphPayload;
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
    .filter((dish) => dish !== null);
  if (dishes.length === 0) return null;
  const ingredients = Array.isArray(ingredientRows)
    ? ingredientRows
    : Array.isArray(payload.ingredients)
      ? payload.ingredients
      : [];
  return {
    dishes,
    ingredients,
    graph: { nodes: payload.graph.nodes, edges: payload.graph.edges },
    meta: payload.meta ?? null,
  };
}

export async function loadMatchesFromApi(keys, limit = 8) {
  const payload = await fetchJsonFromApi(`/api/match?keys=${encodeURIComponent(keys.join("|"))}&limit=${limit}`);
  const results = payload?.results;
  return Array.isArray(results) ? results : null;
}

export async function searchFromApi(query, limit = 8) {
  const payload = await fetchJsonFromApi(`/api/search?q=${encodeURIComponent(query)}&limit=${limit}`);
  const rows = payload?.results;
  if (!Array.isArray(rows)) return null;
  const dishes = [];
  for (const row of rows) {
    const dish = mergeDatabaseDish(row?.dish, dishes.length);
    if (dish) dishes.push(dish);
  }
  return dishes;
}
