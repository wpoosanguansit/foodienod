// Pure helpers used by the page, the tests, and the Lean proof model.
// Every function here returns new values and does not mutate its inputs.

const INGREDIENT_ALIASES = new Map([
  ['tomatoes', 'tomato'],
  ['potatoes', 'potato'],
  ['peaches', 'peach'],
  ['chillies', 'chilli'],
  ['chilies', 'chilli'],
  ['chili', 'chilli'],
  ['chillis', 'chilli'],
  ['ramen noodles', 'ramen'],
  ['noodles', 'ramen'],
  ['miso paste', 'miso'],
]);

export function cleanText(value, maxLength = 240) {
  const limit = Math.max(0, Number(maxLength) || 0);
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.slice(0, limit).trim();
}

export function titleCase(value) {
  return cleanText(value, 60).replace(/\b\p{L}/gu, (char) => char.toUpperCase());
}

export function pluralize(count, singular, plural = `${singular}s`) {
  return `${count} ${count === 1 ? singular : plural}`;
}

export function toggleId(ids, id) {
  const list = Array.isArray(ids) ? ids : [];
  return list.includes(id) ? list.filter((item) => item !== id) : [...list, id];
}

export function sanitizeIds(value, allowedIds) {
  if (!Array.isArray(value)) return [];
  const allowed = new Set(allowedIds);
  const result = [];
  for (const id of value) {
    if (typeof id === 'string' && allowed.has(id) && !result.includes(id)) {
      result.push(id);
    }
  }
  return result;
}

export function normalizeIngredient(value) {
  let text = cleanText(value, 60)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  if (INGREDIENT_ALIASES.has(text)) return INGREDIENT_ALIASES.get(text);
  if (text.endsWith('ies') && text.length > 4) {
    text = `${text.slice(0, -3)}y`;
  } else if (
    text.endsWith('s') &&
    !text.endsWith('ss') &&
    !text.endsWith('us') &&
    !text.endsWith('is') &&
    text.length > 3
  ) {
    text = text.slice(0, -1);
  }
  return INGREDIENT_ALIASES.get(text) ?? text;
}

// A dish matches only when every selected ingredient is used by that dish.
// The selection must have at least 2 ingredients; there is no upper limit.
// Results put dishes that need fewer extra ingredients first.
export function findDishMatches(dishes, selectedKeys) {
  if (!Array.isArray(dishes) || !Array.isArray(selectedKeys)) return [];
  const keys = [...new Set(selectedKeys.map(normalizeIngredient).filter(Boolean))];
  if (keys.length < 2) return [];
  const matches = [];
  for (const dish of dishes) {
    const ingredients = Array.isArray(dish.ingredients) ? dish.ingredients : [];
    const dishKeys = [...new Set(ingredients.map((item) => normalizeIngredient(item.name)))];
    const matched = keys.filter((key) => dishKeys.includes(key));
    if (matched.length !== keys.length) continue;
    const missing = ingredients.filter((item) => !keys.includes(normalizeIngredient(item.name)));
    matches.push({ dish, matched, missing });
  }
  return matches.sort((a, b) => a.missing.length - b.missing.length || a.dish.name.localeCompare(b.dish.name));
}

// Build the sample graph from recipes: one node per dish, one node per
// ingredient used by at least one dish, and one edge for each use.
export function buildFlavourGraph(dishes, catalog = []) {
  if (!Array.isArray(dishes)) return { nodes: [], edges: [] };
  const catalogByKey = new Map(
    (Array.isArray(catalog) ? catalog : [])
      .map((item) => [normalizeIngredient(item?.key ?? item?.name), item])
      .filter(([key]) => key),
  );
  const nodes = [];
  const edges = [];
  const ingredientNodes = new Map();
  const dishNodes = new Set();
  for (const dish of dishes) {
    if (!dish || typeof dish !== 'object' || typeof dish.id !== 'string' || !dish.id) continue;
    const dishNodeId = `dish:${dish.id}`;
    if (!dishNodes.has(dishNodeId)) {
      dishNodes.add(dishNodeId);
      nodes.push({
        id: dishNodeId,
        type: 'dish',
        dishId: dish.id,
        label: cleanText(dish.name, 60) || 'Untitled dish',
        emoji: cleanText(dish.emoji, 8) || guessDishEmoji(dish.name) || '🍲',
        theme: cleanText(dish.theme, 20) || 'saffron',
      });
    }
    const seen = new Set();
    const ingredients = Array.isArray(dish.ingredients) ? dish.ingredients : [];
    for (const ingredient of ingredients) {
      const key = normalizeIngredient(ingredient?.name ?? ingredient?.label);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const ingredientId = `ingredient:${key}`;
      if (!ingredientNodes.has(key)) {
        const catalogItem = catalogByKey.get(key);
        const node = {
          id: ingredientId,
          type: 'ingredient',
          key,
          label: cleanText(catalogItem?.name ?? ingredient?.label ?? ingredient?.name ?? key, 32) || titleCase(key),
          emoji: cleanText(catalogItem?.emoji, 8) || '✦',
        };
        ingredientNodes.set(key, node);
        nodes.push(node);
      }
      edges.push({ id: `${ingredientId}->${dishNodeId}`, source: ingredientId, target: dishNodeId, ingredientKey: key, dishId: dish.id });
    }
  }
  return { nodes, edges };
}

// Normalized, de-duplicated ingredient keys used by one dish.
export function dishIngredientKeys(dish) {
  const ingredients = Array.isArray(dish?.ingredients) ? dish.ingredients : [];
  const keys = [];
  for (const ingredient of ingredients) {
    const key = normalizeIngredient(ingredient?.name ?? ingredient?.label);
    if (key && !keys.includes(key)) keys.push(key);
  }
  return keys;
}

// Section tabs shown on the front page. The first id is the default view.
// SECTION_IDS keeps the classic order for callers and tests; the app adds the
// live car map tab through APP_SECTION_IDS.
export const SECTION_IDS = ['studio', '3d', 'community', 'local'];
export const MAP_SECTION_ID = 'map';
export const USA_SECTION_ID = 'usa';
export const APP_SECTION_IDS = ['studio', '3d', 'community', 'local', 'map', 'usa'];

// Map a URL hash such as "#community" to a known section id.
// Unknown or empty hashes fall back to the first section.
export function resolveSection(hash, ids = SECTION_IDS) {
  const allowed = Array.isArray(ids) && ids.length > 0 ? ids : SECTION_IDS;
  const raw = String(hash ?? '')
    .replace(/^#/, '')
    .trim()
    .toLowerCase();
  return allowed.includes(raw) ? raw : allowed[0];
}

// Rank dishes by feed activity at the moment of display. Each feed item adds
// its likes (foodie notes) or chef backs (chef tests) plus one when the local
// browser user liked or backed it. Only dishes with a score above zero are
// returned. Ties are broken by dish name so the result is stable.
export function rankPopularDishes(dishes, feedItems = [], supportIds = [], limit = 3) {
  if (!Array.isArray(dishes)) return [];
  const support = new Set(Array.isArray(supportIds) ? supportIds : []);
  const totals = new Map();
  for (const item of Array.isArray(feedItems) ? feedItems : []) {
    if (!item || typeof item !== 'object' || typeof item.dishId !== 'string' || !item.dishId) continue;
    const base = item.kind === 'chef' ? Number(item.backs) || 0 : Number(item.likes) || 0;
    const score = base + (support.has(item.id) ? 1 : 0);
    totals.set(item.dishId, (totals.get(item.dishId) ?? 0) + score);
  }
  const max = Math.max(0, Math.floor(Number(limit) || 0));
  return dishes
    .filter((dish) => dish && typeof dish === 'object' && typeof dish.id === 'string' && typeof dish.name === 'string')
    .map((dish) => ({ dish, score: totals.get(dish.id) ?? 0 }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.dish.name.localeCompare(b.dish.name) || a.dish.id.localeCompare(b.dish.id))
    .slice(0, max);
}

// Deterministic force-directed layout for the ingredient/dish graph.
// It returns new positioned nodes and leaves the input graph unchanged.
// Graphs above LARGE_GRAPH_NODES use a fast ellipse layout so the full
// database graph can render without a long force simulation.
export function layoutFlavourGraph(graph, width, height) {
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph?.edges) ? graph.edges : [];
  const w = Math.max(320, Math.round(Number(width) || 1200));
  const h = Math.max(320, Math.round(Number(height) || 720));
  const compact = w < 600;
  const count = nodes.length;
  if (count === 0) return { width: w, height: h, compact, dense: false, nodes: [], edges: [] };
  if (count > LARGE_GRAPH_NODES) return layoutLargeGraph(graph, w, h, compact);

  const padding = compact ? 22 : 52;
  const dishRadius = compact ? 23 : 38;
  const ingredientRadius = compact ? 13 : 22;
  const radiusOf = (node) => (node.type === 'dish' ? dishRadius : ingredientRadius);
  const innerWidth = Math.max(40, w - padding * 2);
  const innerHeight = Math.max(40, h - padding * 2);
  const centerX = w / 2;
  const centerY = h / 2;
  const seed = (i, salt) => {
    const value = Math.sin((i + 1) * 12.9898 + salt * 78.233) * 43758.5453;
    return value - Math.floor(value);
  };
  const ideal = Math.sqrt((innerWidth * innerHeight) / count) * 0.88;
  const sim = nodes.map((node, index) => {
    const angle = index * 2.399963229728653 + (seed(index, 1) - 0.5) * 0.9;
    const spread = Math.sqrt((index + 0.8) / count);
    return {
      ...node,
      x: centerX + Math.cos(angle) * spread * innerWidth * 0.43,
      y: centerY + Math.sin(angle) * spread * innerHeight * 0.42,
      vx: 0,
      vy: 0,
      radius: radiusOf(node),
    };
  });
  const indexById = new Map(sim.map((node, index) => [node.id, index]));
  const links = edges
    .map((edge) => ({ a: indexById.get(edge.source), b: indexById.get(edge.target) }))
    .filter((link) => Number.isInteger(link.a) && Number.isInteger(link.b));

  const iterations = 700;
  const cooling = 0.993;
  const gravity = 0.032;
  let temperature = Math.max(w, h) * 0.12;

  for (let step = 0; step < iterations; step += 1) {
    for (const node of sim) {
      node.vx = 0;
      node.vy = 0;
    }

    for (let i = 0; i < count; i += 1) {
      const a = sim[i];
      for (let j = i + 1; j < count; j += 1) {
        const b = sim[j];
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let distSq = dx * dx + dy * dy;
        if (distSq < 0.01) {
          dx = (seed(i + j * 7, 5) - 0.5) * 0.8 || 0.4;
          dy = (seed(j + i * 3, 6) - 0.5) * 0.8 || 0.3;
          distSq = dx * dx + dy * dy;
        }
        const dist = Math.sqrt(distSq);
        const ux = dx / dist;
        const uy = dy / dist;
        let force = ((ideal * ideal) / dist) * 0.012;
        const minDistance = a.radius + b.radius + 16;
        if (dist < minDistance) force += (minDistance - dist) * 0.8;
        a.vx += ux * force;
        a.vy += uy * force;
        b.vx -= ux * force;
        b.vy -= uy * force;
      }
    }

    for (const link of links) {
      const a = sim[link.a];
      const b = sim[link.b];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.max(0.1, Math.sqrt(dx * dx + dy * dy));
      const force = (dist - ideal) * 0.1;
      const ux = dx / dist;
      const uy = dy / dist;
      a.vx += ux * force;
      a.vy += uy * force;
      b.vx -= ux * force;
      b.vy -= uy * force;
    }

    for (const node of sim) {
      node.vx += (centerX - node.x) * gravity;
      node.vy += (centerY - node.y) * gravity;
      const speed = Math.hypot(node.vx, node.vy);
      if (speed > 0.001) {
        const move = Math.min(speed, temperature);
        node.x += (node.vx / speed) * move;
        node.y += (node.vy / speed) * move;
      }
      node.x = Math.min(w - padding - node.radius, Math.max(padding + node.radius, node.x));
      node.y = Math.min(h - padding - node.radius, Math.max(padding + node.radius, node.y));
    }
    temperature *= cooling;
  }

  // Spread the settled network to fill the stage. This keeps the graph large
  // and readable on narrow screens without changing its shape.
  const insetX = compact ? 34 : 64;
  const insetY = compact ? 26 : 54;
  const minX = Math.min(...sim.map((node) => node.x));
  const maxX = Math.max(...sim.map((node) => node.x));
  const minY = Math.min(...sim.map((node) => node.y));
  const maxY = Math.max(...sim.map((node) => node.y));
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const targetWidth = Math.max(1, w - insetX * 2);
  const targetHeight = Math.max(1, h - insetY * 2);
  const fitted = sim.map((node) => ({
    ...node,
    x: insetX + ((node.x - minX) / spanX) * targetWidth,
    y: insetY + ((node.y - minY) / spanY) * targetHeight,
  }));

  return {
    width: w,
    height: h,
    compact,
    dense: false,
    nodes: fitted.map(({ vx, vy, ...node }) => ({
      ...node,
      x: Math.round(node.x * 10) / 10,
      y: Math.round(node.y * 10) / 10,
    })),
    edges,
  };
}

const LARGE_GRAPH_NODES = 320;

// Fast layout for a large graph. Ingredients spread over an ellipse with even
// area (golden-angle sunflower). Each dish sits at the average position of its
// ingredients. A few grid-based passes push nodes apart so discs do not stack.
// The canvas grows with the node count; the browser scales the SVG view box to
// the stage, so the full graph stays visible and zoom lets you read details.
function layoutLargeGraph(graph, w, h, compact) {
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph?.edges) ? graph.edges : [];
  const count = nodes.length;
  const dishRadius = compact ? 20 : 30;
  const ingredientRadius = compact ? 11 : 16;
  const radiusOf = (node) => (node.type === 'dish' ? dishRadius : ingredientRadius);
  const areaPerNode = compact ? 2600 : 3600;
  const aspect = Math.max(1, w / h);
  const canvasArea = count * areaPerNode;
  const width = Math.max(w, Math.round(Math.sqrt(canvasArea * aspect)));
  const height = Math.max(h, Math.round(width / aspect));
  const insetX = compact ? 30 : 54;
  const insetY = compact ? 30 : 54;
  const centerX = width / 2;
  const centerY = height / 2;
  const halfW = Math.max(1, width / 2 - insetX);
  const halfH = Math.max(1, height / 2 - insetY);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const ordered = nodes
    .map((node) => ({
      ...node,
      x: centerX,
      y: centerY,
      radius: radiusOf(node),
    }))
    .sort((a, b) => {
      const rankA = a.type === 'dish' ? 1 : 0;
      const rankB = b.type === 'dish' ? 1 : 0;
      if (rankA !== rankB) return rankA - rankB;
      const labelA = String(a.label ?? a.key ?? '');
      const labelB = String(b.label ?? b.key ?? '');
      return labelA.localeCompare(labelB) || String(a.id).localeCompare(String(b.id));
    });
  const byId = new Map(ordered.map((node) => [node.id, node]));
  const ingredients = ordered.filter((node) => node.type !== 'dish');
  const dishes = ordered.filter((node) => node.type === 'dish');

  for (let index = 0; index < ingredients.length; index += 1) {
    const node = ingredients[index];
    const spread = Math.sqrt((index + 0.5) / Math.max(1, ingredients.length));
    const angle = index * goldenAngle;
    node.x = centerX + Math.cos(angle) * spread * halfW;
    node.y = centerY + Math.sin(angle) * spread * halfH;
  }

  // Each dish sits next to its first ingredient, with a small deterministic
  // offset so dishes for the same ingredient fan out instead of stacking.
  const firstIngredient = new Map();
  for (const edge of edges) {
    const source = byId.get(edge.source);
    const target = byId.get(edge.target);
    if (!source || !target) continue;
    const dish = source.type === 'dish' ? source : target;
    const ingredient = source.type === 'dish' ? target : source;
    if (dish.type !== 'dish' || ingredient.type === 'dish') continue;
    if (!firstIngredient.has(dish.id)) firstIngredient.set(dish.id, ingredient);
  }
  const gap = compact ? 5 : 8;
  const dishOffset = dishRadius + ingredientRadius + gap;
  for (let index = 0; index < dishes.length; index += 1) {
    const node = dishes[index];
    const anchor = firstIngredient.get(node.id);
    if (anchor) {
      const angle = index * goldenAngle;
      node.x = anchor.x + Math.cos(angle) * dishOffset;
      node.y = anchor.y + Math.sin(angle) * dishOffset;
    } else {
      const angle = index * goldenAngle;
      node.x = centerX + Math.cos(angle) * halfW;
      node.y = centerY + Math.sin(angle) * halfH;
    }
  }

  const cellSize = Math.max(32, dishRadius + ingredientRadius + gap);
  const passes = 64;
  for (let pass = 0; pass < passes; pass += 1) {
    const grid = new Map();
    for (const node of ordered) {
      const key = `${Math.floor(node.x / cellSize)}:${Math.floor(node.y / cellSize)}`;
      const bucket = grid.get(key);
      if (bucket) bucket.push(node);
      else grid.set(key, [node]);
    }
    for (const node of ordered) {
      const gx = Math.floor(node.x / cellSize);
      const gy = Math.floor(node.y / cellSize);
      for (let ox = -1; ox <= 1; ox += 1) {
        for (let oy = -1; oy <= 1; oy += 1) {
          const bucket = grid.get(`${gx + ox}:${gy + oy}`);
          if (!bucket) continue;
          for (const other of bucket) {
            if (other === node || other.id < node.id) continue;
            let dx = node.x - other.x;
            let dy = node.y - other.y;
            const min = node.radius + other.radius + gap;
            let dist = Math.hypot(dx, dy);
            if (dist >= min) continue;
            if (dist < 0.01) {
              dx = 0.5;
              dy = 0.25;
              dist = Math.hypot(dx, dy);
            }
            const shift = (min - dist) / 2;
            const ux = dx / dist;
            const uy = dy / dist;
            node.x += ux * shift;
            node.y += uy * shift;
            other.x -= ux * shift;
            other.y -= uy * shift;
          }
        }
      }
    }
    for (const node of ordered) {
      const minX = insetX + node.radius;
      const maxX = Math.max(minX, width - insetX - node.radius);
      const minY = insetY + node.radius;
      const maxY = Math.max(minY, height - insetY - node.radius);
      node.x = Math.min(maxX, Math.max(minX, node.x));
      node.y = Math.min(maxY, Math.max(minY, node.y));
    }
  }

  return {
    width,
    height,
    compact,
    dense: true,
    nodes: ordered.map(({ vx, vy, ...node }) => ({
      ...node,
      x: Math.round(node.x * 10) / 10,
      y: Math.round(node.y * 10) / 10,
    })),
    edges,
  };
}

// Positions for the 3D dish graph. Dishes sit on a wide inner sphere (radius
// 96) and ingredients on an outer sphere (radius 132) on golden-angle spirals,
// so the dishes spread over most of the view and links radiate out to the
// ingredient ring. Plate models (radius 19) and spheres (radius 7.5) are kept
// small so nodes stay apart as the scene fills the stage. Coordinates are in
// world units and deterministic.
export function layoutSpatialGraph(graph) {
  const nodes = Array.isArray(graph?.nodes) ? graph.nodes : [];
  const edges = Array.isArray(graph?.edges) ? graph.edges : [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  const place = (list, radius, size) =>
    list.map((node, index) => {
      const y = 1 - (2 * (index + 0.5)) / Math.max(1, list.length);
      const ring = Math.sqrt(Math.max(0, 1 - y * y));
      const angle = index * goldenAngle;
      return {
        ...node,
        x: Math.round(Math.cos(angle) * ring * radius * 10) / 10,
        y: Math.round(y * radius * 10) / 10,
        z: Math.round(Math.sin(angle) * ring * radius * 10) / 10,
        radius: size,
      };
    });
  const dishes = nodes.filter((node) => node && node.type === 'dish');
  const ingredients = nodes.filter((node) => !node || node.type !== 'dish');
  return {
    nodes: [...place(dishes, 96, 19), ...place(ingredients, 132, 7.5)],
    edges,
  };
}

// Guess a food emoji from a dish name when the database has no picture icon.
// Only a small keyword list is used; unknown names keep the caller's fallback.
const DISH_EMOJI_RULES = [
  [/pizza/, '🍕'],
  [/burger/, '🍔'],
  [/taco|enchilada|burrito|quesadilla|tamal/, '🌮'],
  [/ramen|noodle|pad see ew|pad thai|pho|laksa|udon/, '🍜'],
  [/shrimp|prawn|garides|saganaki/, '🍤'],
  [/salmon|fish|tuna|cod/, '🍣'],
  [/tart|frangipan|pie/, '🥧'],
  [/gateau|cake|brownie/, '🍰'],
  [/stew|chili|soup|gratin|casserole|lentil|curry|ragu/, '🍲'],
  [/pasta|spaghetti|penne|rigatoni|bolognese|arrabiata|lasagna/, '🍝'],
  [/kapsalon|fries/, '🍟'],
  [/salad/, '🥗'],
  [/rice|risotto|paella/, '🍚'],
  [/chicken/, '🍗'],
  [/lamb|beef|pork|meat/, '🍖'],
];

export function guessDishEmoji(name) {
  const text = String(name ?? '').toLowerCase();
  if (!text) return '';
  for (const [pattern, emoji] of DISH_EMOJI_RULES) {
    if (pattern.test(text)) return emoji;
  }
  return '';
}

// Project one 3D point to the flat SVG view with a simple pinhole camera.
// Yaw turns around the vertical axis, pitch tilts up and down, and zoom
// changes the focal length. Larger depth means closer to the viewer.
export function projectSpatialNode(node, view, width, height) {
  const w = Math.max(1, Number(width) || 1200);
  const h = Math.max(1, Number(height) || 720);
  const yaw = Number(view?.yaw) || 0;
  const pitch = Number(view?.pitch) || 0;
  const zoom = Math.max(0.35, Number(view?.zoom) || 1);
  const x = Number(node?.x) || 0;
  const y = Number(node?.y) || 0;
  const z = Number(node?.z) || 0;
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const x1 = x * cosYaw + z * sinYaw;
  const z1 = -x * sinYaw + z * cosYaw;
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const y2 = y * cosPitch - z1 * sinPitch;
  const z2 = y * sinPitch + z1 * cosPitch;
  const camera = 440;
  const focal = Math.min(w, h) * 1.35 * zoom;
  const scale = focal / Math.max(40, camera - z2);
  return {
    x: Math.round((w / 2 + x1 * scale) * 10) / 10,
    y: Math.round((h / 2 + y2 * scale) * 10) / 10,
    scale: Math.round(scale * 1000) / 1000,
    depth: Math.round(z2 * 10) / 10,
  };
}

// Fit the 3D scene to the view box. The nodes are projected at zoom 1 and the
// flat positions spread to fill the width and the height, so the graph covers
// the whole stage. Node sizes grow a little, and the view zoom then scales the
// fitted scene around its center. Returns the fitted points by node id and the
// fit that dragging reuses.
export function projectSpatialScene(nodes, view, width, height) {
  const w = Math.max(1, Number(width) || 1200);
  const h = Math.max(1, Number(height) || 720);
  const list = Array.isArray(nodes) ? nodes : [];
  const zoom = Math.max(0.35, Number(view?.zoom) || 1);
  const flat = { yaw: Number(view?.yaw) || 0, pitch: Number(view?.pitch) || 0, zoom: 1 };
  const base = list.map((node) => ({ node, p: projectSpatialNode(node, flat, w, h) }));
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const { node, p } of base) {
    const r = Math.max(0, Number(node?.radius) || 0) * p.scale;
    minX = Math.min(minX, p.x - r);
    maxX = Math.max(maxX, p.x + r);
    minY = Math.min(minY, p.y - r);
    maxY = Math.max(maxY, p.y + r);
  }
  let fitX = 1;
  let fitY = 1;
  let size = 1;
  let offsetX = 0;
  let offsetY = 0;
  if (Number.isFinite(minX)) {
    const padX = Math.max(24, w * 0.035);
    const padY = Math.max(34, h * 0.07);
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    fitX = Math.min(6, Math.max(0.4, (w - padX * 2) / spanX));
    fitY = Math.min(6, Math.max(0.4, (h - padY * 2) / spanY));
    size = Math.min(1.12, Math.max(0.78, Math.min(fitX, fitY)));
    offsetX = w / 2 - ((minX + maxX) / 2) * fitX;
    offsetY = h / 2 - ((minY + maxY) / 2) * fitY;
  }
  const tx = w / 2 + zoom * (offsetX - w / 2);
  const ty = h / 2 + zoom * (offsetY - h / 2);
  const sx = fitX * zoom;
  const sy = fitY * zoom;
  const points = new Map();
  for (const { node, p } of base) {
    points.set(node.id, {
      x: tx + sx * p.x,
      y: ty + sy * p.y,
      scale: p.scale * size * zoom,
      depth: p.depth,
    });
  }
  return { points, fit: { sx, sy, tx, ty, zoom } };
}

// Move a 3D node by a screen-space drag. The node moves freely in the plane
// that faces the viewer (same depth); it is not held on a shell. The drag
// stops at the edge of the view box so a node cannot be lost off the page.
// width and height are the SVG view box sizes; stage is the on-screen size;
// fit is the fit from projectSpatialScene for the current view.
export function moveSpatialNode(node, view, delta, width, height, stage, fit) {
  const w = Math.max(1, Number(width) || 1200);
  const h = Math.max(1, Number(height) || 720);
  const stageW = Math.max(1, Number(stage?.width) || w);
  const stageH = Math.max(1, Number(stage?.height) || h);
  const cssScale = Math.min(stageW / w, stageH / h) || 1;
  const yaw = Number(view?.yaw) || 0;
  const pitch = Number(view?.pitch) || 0;
  const x = Number(node?.x) || 0;
  const y = Number(node?.y) || 0;
  const z = Number(node?.z) || 0;
  const projection = projectSpatialNode({ x, y, z }, { yaw, pitch, zoom: 1 }, w, h);
  const sx = Math.max(0.0001, Number(fit?.sx) || 1);
  const sy = Math.max(0.0001, Number(fit?.sy) || 1);
  const tx = Number(fit?.tx) || 0;
  const ty = Number(fit?.ty) || 0;
  const margin = 14 / cssScale;
  const fromX = tx + sx * projection.x;
  const fromY = ty + sy * projection.y;
  const toX = Math.min(w - margin, Math.max(margin, fromX + (Number(delta?.dx) || 0) / cssScale));
  const toY = Math.min(h - margin, Math.max(margin, fromY + (Number(delta?.dy) || 0) / cssScale));
  const a = (toX - fromX) / (sx * Math.max(0.0001, projection.scale));
  const b = (toY - fromY) / (sy * Math.max(0.0001, projection.scale));
  const cosYaw = Math.cos(yaw);
  const sinYaw = Math.sin(yaw);
  const cosPitch = Math.cos(pitch);
  const sinPitch = Math.sin(pitch);
  const nx = x + a * cosYaw + b * sinPitch * sinYaw;
  const ny = y + b * cosPitch;
  const nz = z + a * sinYaw - b * sinPitch * cosYaw;
  return {
    x: Math.round(nx * 10) / 10,
    y: Math.round(ny * 10) / 10,
    z: Math.round(nz * 10) / 10,
  };
}

export function searchDishes(dishes, query) {
  if (!Array.isArray(dishes)) return [];
  const text = cleanText(query, 80).toLowerCase();
  if (!text) return [];
  const tokens = text.split(' ').filter(Boolean);
  return dishes
    .map((dish) => {
      const name = String(dish.name ?? '').toLowerCase();
      const ingredients = Array.isArray(dish.ingredients) ? dish.ingredients : [];
      const haystack = [
        name,
        dish.cuisine,
        dish.country,
        dish.origin,
        dish.story,
        dish.description,
        ...(dish.tags ?? []),
        ...ingredients.map((item) => `${item.name} ${item.label}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!tokens.every((token) => haystack.includes(token))) return null;
      let score = 0;
      if (name === text) score += 100;
      else if (name.startsWith(text)) score += 70;
      else if (name.includes(text)) score += 50;
      for (const token of tokens) {
        if (name.includes(token)) score += 20;
        else if (haystack.includes(token)) score += 4;
      }
      return { dish, score };
    })
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.dish.name.localeCompare(b.dish.name))
    .map((item) => item.dish);
}

// Each non-empty line is "Ingredient | amount". The amount is optional.
export function parseIngredientLines(value) {
  if (typeof value !== 'string') return [];
  return value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [labelPart, ...amountParts] = line.split('|');
      const label = cleanText(labelPart, 60);
      const amount = cleanText(amountParts.join('|'), 40);
      return { name: normalizeIngredient(label), label, amount };
    })
    .filter((item) => item.name && item.label);
}

export function parseStepLines(value) {
  if (typeof value !== 'string') return [];
  return value
    .split(/\r?\n/)
    .map((line) => cleanText(line, 400))
    .filter(Boolean);
}
