// Generates a compact, deterministic street network over downtown San Francisco
// for the Foodienod live-car map. Output: roads.json (lng/lat polylines).
// North of Market Street: San Francisco's east-west / north-south grid.
// South of Market (SoMa): the diagonal grid parallel and perpendicular to Market.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const CENTER = { lat: 37.783, lng: -122.412 };
const KM_PER_LAT = 110.57;
const KM_PER_LNG = 111.32 * Math.cos((CENTER.lat * Math.PI) / 180);
// Downtown San Francisco, kept west of the bay shoreline (about -122.390).
const X_MIN_KM = -2.45;
const X_MAX_KM = 1.95;
const Y_MIN_KM = -2.25;
const Y_MAX_KM = 2.35;
const SPACING_KM = 0.22;
const SAMPLE_KM = 0.28;
const MIN_ROAD_KM = 0.35;
const SQRT2 = Math.SQRT2;

// Local km coordinates: x east, y north (relative to CENTER).
const toLngLat = ([x, y]) => [
  Number((CENTER.lng + x / KM_PER_LNG).toFixed(6)),
  Number((CENTER.lat + y / KM_PER_LAT).toFixed(6)),
];

// Clip a segment p0->p1 against half-planes a*x + b*y + c >= 0.
function clipSegment(p0, p1, halfPlanes) {
  let [x0, y0] = p0;
  let [x1, y1] = p1;
  const dx = x1 - x0;
  const dy = y1 - y0;
  let t0 = 0;
  let t1 = 1;
  for (const [a, b, c] of halfPlanes) {
    const f0 = a * x0 + b * y0 + c;
    const f1 = a * x1 + b * y1 + c;
    if (f0 < 0 && f1 < 0) return null;
    if (f0 < 0) {
      t0 = Math.max(t0, f0 / (f0 - f1));
    } else if (f1 < 0) {
      t1 = Math.min(t1, f0 / (f0 - f1));
    }
    if (t0 > t1) return null;
  }
  const A = [x0 + dx * t0, y0 + dy * t0];
  const B = [x0 + dx * t1, y0 + dy * t1];
  return Math.hypot(B[0] - A[0], B[1] - A[1]) >= MIN_ROAD_KM ? [A, B] : null;
}

function sampleLine([A, B]) {
  const length = Math.hypot(B[0] - A[0], B[1] - A[1]);
  const steps = Math.max(1, Math.round(length / SAMPLE_KM));
  const points = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push(toLngLat([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t]));
  }
  return points;
}

const BBOX = [
  [1, 0, -X_MIN_KM],
  [-1, 0, X_MAX_KM],
  [0, 1, -Y_MIN_KM],
  [0, -1, Y_MAX_KM],
  // Keep the network on land: taper away from the bay shoreline in the
  // north-east (pier waterfront) and around Mission Bay in the south-east.
  [-1, -0.65, 2.01],
  [-1, 0.5, 2.15],
];
// Half-planes: y - x >= 0 (north-west of Market), x - y >= 0 (SoMa).
const NORTH_OF_MARKET = [...BBOX, [-1, 1, 0]];
const SOMA = [...BBOX, [1, -1, 0]];

const NORTH_EW_NAMES = [
  "Broadway", "Pacific Ave", "Jackson St", "Washington St", "Clay St", "Sacramento St",
  "California St", "Pine St", "Bush St", "Sutter St", "Post St", "Geary St", "O'Farrell St",
  "Ellis St", "Eddy St", "Turk St", "Golden Gate Ave", "McAllister St", "Fulton St",
  "Grove St", "Hayes St", "Fell St", "Oak St", "Page St", "Haight St",
];
const NORTH_NS_NAMES = [
  "Van Ness Ave", "Polk St", "Larkin St", "Hyde St", "Leavenworth St", "Jones St",
  "Taylor St", "Mason St", "Powell St", "Stockton St", "Grant Ave", "Kearny St",
  "Montgomery St", "Sansome St", "Battery St", "Front St", "Spear St", "Steuart St",
  "Davis St", "Drumm St", "Battery East", "Pierce St", "Steiner St", "Fillmore St",
  "Webster St", "Buchanan St", "Laguna St", "Octavia St", "Franklin St", "Gough St",
];
const SOMA_PARALLEL_NAMES = [
  "Market St", "Mission St", "Howard St", "Folsom St", "Harrison St", "Bryant St",
  "Brannan St", "Townsend St", "King St", "Berry St", "Channel St", "Cargo Way",
];
const SOMA_PERP_NAMES = [
  "The Embarcadero", "Steuart St", "Spear St", "Main St", "Beale St", "Fremont St",
  "1st St", "2nd St", "3rd St", "4th St", "5th St", "6th St", "7th St", "8th St",
  "9th St", "10th St", "11th St", "12th St", "13th St", "14th St",
];

const roads = [];
const addRoad = (name, A, B) => {
  const points = sampleLine([A, B]);
  roads.push({ id: `r${String(roads.length).padStart(3, "0")}`, name, points });
};

// North of Market: axis-aligned grid.
let ew = 0;
for (let y = Y_MIN_KM; y <= Y_MAX_KM + 1e-9; y += SPACING_KM) {
  const clipped = clipSegment([X_MIN_KM, y], [X_MAX_KM, y], NORTH_OF_MARKET);
  if (clipped) addRoad(NORTH_EW_NAMES[ew++ % NORTH_EW_NAMES.length], clipped[0], clipped[1]);
}
let ns = 0;
for (let x = X_MIN_KM; x <= X_MAX_KM + 1e-9; x += SPACING_KM) {
  const clipped = clipSegment([x, Y_MIN_KM], [x, Y_MAX_KM], NORTH_OF_MARKET);
  if (clipped) addRoad(NORTH_NS_NAMES[ns++ % NORTH_NS_NAMES.length], clipped[0], clipped[1]);
}

// SoMa: grid aligned with Market Street (45 degrees).
const e1 = { x: SQRT2 / 2, y: SQRT2 / 2 }; // along Market, NE
const e2 = { x: -SQRT2 / 2, y: SQRT2 / 2 }; // perpendicular, NW
const along = (u, v) => [u * e1.x + v * e2.x, u * e1.y + v * e2.y];

let parallel = 0;
for (let v = -4.0; v <= 0; v += SPACING_KM) {
  const clipped = clipSegment(along(-4.0, v), along(4.0, v), SOMA);
  if (clipped) addRoad(SOMA_PARALLEL_NAMES[parallel++ % SOMA_PARALLEL_NAMES.length], clipped[0], clipped[1]);
}
let perp = 0;
for (let u = -4.0; u <= 4.0; u += SPACING_KM) {
  const clipped = clipSegment(along(u, -4.0), along(u, 0), SOMA);
  if (clipped) addRoad(SOMA_PERP_NAMES[perp++ % SOMA_PERP_NAMES.length], clipped[0], clipped[1]);
}

const out = {
  version: 1,
  city: "San Francisco",
  note: "Deterministic downtown street network generated for the Foodienod live-car simulation. Coordinates are [longitude, latitude].",
  bounds: {
    west: toLngLat([X_MIN_KM, 0])[0],
    east: toLngLat([X_MAX_KM, 0])[0],
    south: toLngLat([0, Y_MIN_KM])[1],
    north: toLngLat([0, Y_MAX_KM])[1],
  },
  center: [CENTER.lng, CENTER.lat],
  roads,
};

const file = join(dirname(fileURLToPath(import.meta.url)), "roads.json");
writeFileSync(file, JSON.stringify(out));
let km = 0;
for (const road of roads) {
  for (let i = 1; i < road.points.length; i += 1) {
    const [lng0, lat0] = road.points[i - 1];
    const [lng1, lat1] = road.points[i];
    const dx = (lng1 - lng0) * KM_PER_LNG;
    const dy = (lat1 - lat0) * KM_PER_LAT;
    km += Math.hypot(dx, dy);
  }
}
console.log(`roads=${roads.length} points=${roads.reduce((n, r) => n + r.points.length, 0)} totalKm=${km.toFixed(1)} bytes=${JSON.stringify(out).length}`);
