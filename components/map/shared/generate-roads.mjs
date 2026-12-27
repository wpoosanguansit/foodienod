// Builds the shared street network for the Foodienod live-car map from real
// OpenStreetMap roads in downtown San Francisco (via the Overpass API), so cars
// drive on the streets drawn on the basemap and not through buildings.
// Output: roads.json (lng/lat polylines). Use `--input=<file>` to rebuild from
// a saved Overpass JSON response without network access.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const HERE = dirname(fileURLToPath(import.meta.url));
const BBOX = { south: 37.7626, west: -122.4399, north: 37.8043, east: -122.3898 };
const HIGHWAY = "^(primary|secondary|tertiary|trunk|residential)$";
const CENTER = { lat: 37.783, lng: -122.412 };
const METRES_PER_LAT = 110570;
const METRES_PER_LNG = 111320 * Math.cos((CENTER.lat * Math.PI) / 180);
const SIMPLIFY_METRES = 3.5;
const OVERPASS = "https://overpass-api.de/api/interpreter";

const toMetres = ([lng, lat]) => [(lng - CENTER.lng) * METRES_PER_LNG, (lat - CENTER.lat) * METRES_PER_LAT];
const round = (value) => Number(value.toFixed(6));
const normalize = ([lng, lat]) => [round(lng), round(lat)];
const pointKey = ([lng, lat]) => `${lng.toFixed(6)},${lat.toFixed(6)}`;

function perpendicularDistance(point, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSq = dx * dx + dy * dy;
  if (lengthSq === 0) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  const t = Math.min(1, Math.max(0, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSq));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

function simplify(points, tolerance) {
  if (points.length <= 2) return points;
  const metres = points.map(toMetres);
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    let index = -1;
    let maxDistance = 0;
    for (let i = start + 1; i < end; i += 1) {
      const distance = perpendicularDistance(metres[i], metres[start], metres[end]);
      if (distance > maxDistance) {
        maxDistance = distance;
        index = i;
      }
    }
    if (index >= 0 && maxDistance > tolerance) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  const result = [];
  for (let i = 0; i < points.length; i += 1) if (keep[i]) result.push(points[i]);
  return result;
}

async function loadOverpass() {
  const arg = process.argv.find((value) => value.startsWith("--input="));
  if (arg) return JSON.parse(readFileSync(arg.slice("--input=".length), "utf8"));
  const query = `[out:json][timeout:60];way["highway"~"${HIGHWAY}"](${BBOX.south},${BBOX.west},${BBOX.north},${BBOX.east});out geom;`;
  const response = await fetch(OVERPASS, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "FoodienodMap/1.0 (local development; live car map road data)",
      Accept: "application/json",
    },
    body: new URLSearchParams({ data: query }),
  });
  if (!response.ok) throw new Error(`Overpass API returned ${response.status}`);
  return response.json();
}

// Join OSM ways that share a street name and a touching endpoint into longer
// roads, so cars travel along a whole street before they respawn.
function mergeStreet(ways) {
  const unused = new Set(ways.keys());
  const byEndpoint = new Map();
  for (const [index, points] of ways.entries()) {
    for (const key of [pointKey(points[0]), pointKey(points[points.length - 1])]) {
      if (!byEndpoint.has(key)) byEndpoint.set(key, new Set());
      byEndpoint.get(key).add(index);
    }
  }
  const candidates = (key) => [...(byEndpoint.get(key) ?? [])].filter((index) => unused.has(index));
  const chains = [];
  for (const seed of ways.keys()) {
    if (!unused.has(seed)) continue;
    unused.delete(seed);
    let chain = ways[seed].slice();
    for (let guard = 0; guard < ways.length; guard += 1) {
      const tailKey = pointKey(chain[chain.length - 1]);
      const next = candidates(tailKey).find((index) => {
        const points = ways[index];
        return pointKey(points[0]) === tailKey ? points.length > 1 : pointKey(points[points.length - 1]) === tailKey;
      });
      if (next === undefined) break;
      unused.delete(next);
      const points = ways[next];
      const forward = pointKey(points[0]) === tailKey;
      const ordered = forward ? points : points.slice().reverse();
      chain = chain.concat(ordered.slice(1));
    }
    for (let guard = 0; guard < ways.length; guard += 1) {
      const headKey = pointKey(chain[0]);
      const next = candidates(headKey).find((index) => {
        const points = ways[index];
        return pointKey(points[points.length - 1]) === headKey ? points.length > 1 : pointKey(points[0]) === headKey;
      });
      if (next === undefined) break;
      unused.delete(next);
      const points = ways[next];
      const forward = pointKey(points[points.length - 1]) === headKey;
      const ordered = forward ? points : points.slice().reverse();
      chain = ordered.slice(0, -1).concat(chain);
    }
    chains.push(chain);
  }
  return chains;
}

const data = await loadOverpass();
const byName = new Map();
for (const element of data.elements ?? []) {
  const highway = element.tags?.highway;
  if (!highway || !new RegExp(HIGHWAY).test(highway)) continue;
  const name = String(element.tags?.name ?? "").trim();
  const geometry = element.geometry;
  if (!name || !Array.isArray(geometry) || geometry.length < 2) continue;
  const points = [];
  for (const point of geometry) {
    const next = normalize([point.lon, point.lat]);
    if (!Number.isFinite(next[0]) || !Number.isFinite(next[1])) continue;
    if (next[0] < BBOX.west - 1e-4 || next[0] > BBOX.east + 1e-4) continue;
    if (next[1] < BBOX.south - 1e-4 || next[1] > BBOX.north + 1e-4) continue;
    if (points.length && pointKey(points[points.length - 1]) === pointKey(next)) continue;
    points.push(next);
  }
  if (points.length < 2) continue;
  const simplified = simplify(points, SIMPLIFY_METRES);
  if (simplified.length < 2) continue;
  if (!byName.has(name)) byName.set(name, []);
  byName.get(name).push(simplified);
}

const roads = [];
for (const name of [...byName.keys()].sort()) {
  for (const points of mergeStreet(byName.get(name))) {
    if (points.length < 2) continue;
    roads.push({ id: `r${String(roads.length).padStart(3, "0")}`, name, points });
  }
}

let west = Infinity;
let east = -Infinity;
let south = Infinity;
let north = -Infinity;
let km = 0;
let pointCount = 0;
for (const road of roads) {
  pointCount += road.points.length;
  for (let i = 0; i < road.points.length; i += 1) {
    const [lng, lat] = road.points[i];
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
    if (i > 0) {
      const [lng0, lat0] = road.points[i - 1];
      km += Math.hypot((lng - lng0) * METRES_PER_LNG, (lat - lat0) * METRES_PER_LAT) / 1000;
    }
  }
}

const out = {
  version: 2,
  city: "San Francisco",
  note: "Real downtown San Francisco streets from OpenStreetMap (© OpenStreetMap contributors), fetched with the Overpass API and simplified for the Foodienod live-car simulation. Coordinates are [longitude, latitude].",
  bounds: {
    west: round(west),
    east: round(east),
    south: round(south),
    north: round(north),
  },
  center: [CENTER.lng, CENTER.lat],
  roads,
};

const file = join(HERE, "roads.json");
writeFileSync(file, JSON.stringify(out));
console.log(
  `roads=${roads.length} points=${pointCount} totalKm=${km.toFixed(1)} bytes=${JSON.stringify(out).length} bounds=${JSON.stringify(out.bounds)}`,
);
