// App state, derived data, and state transitions for the htmx server.
// Pure helpers and seed data come from src/data.js and src/logic.js.
import {
  chefHighlights,
  dishes,
  feedItems,
  ingredientCatalog,
  localOffers,
  starterPairings,
} from "./data.js";
import driversFile from "../components/map/shared/drivers.json" with { type: "json" };
import {
  boardCenterFor,
  boardIdFor,
  contract as usaContract,
  haversineMeters,
  isValidLocation,
  nearestCity,
  sampleBoardById,
  stateAt,
  stateByCode,
} from "../components/usa-map/web/rules.ts";
import {
  buildFlavourGraph,
  cleanText,
  findDishMatches,
  layoutFlavourGraph,
  guessDishEmoji,
  layoutSpatialGraph,
  normalizeIngredient,
  parseIngredientLines,
  parseStepLines,
  rankPopularDishes,
  sanitizeIds,
  searchDishes,
  titleCase,
  toggleId,
} from "./logic.js";

export const LIMITS = {
  minIngredients: 2,
  name: 30,
  note: 240,
  localRecipes: 12,
  localFeed: 20,
};

export const THEMES = ["saffron", "tomato", "olive", "plum", "ocean", "cocoa", "berry"];
export const SPATIAL_VIEW = { yaw: -0.55, pitch: 0.32, zoom: 1 };
export const SPATIAL_SIZE = { width: 1200, height: 720 };

export const seedDishes = dishes;
export const catalog = ingredientCatalog;
export const baseFeed = feedItems;
export const offers = localOffers;
export const highlights = chefHighlights;
export const pairings = starterPairings;
export const AREAS = ["all", ...new Set(offers.map((offer) => offer.area))];

export const EMPTY_SUBMIT = {
  name: "",
  author: "",
  country: "",
  origin: "",
  story: "",
  ingredients: "",
  steps: "",
};

export function createState() {
  return {
    hydrated: false,
    stage: { width: 1200, height: 720 },
    localRecipes: [],
    localFeed: [],
    feedSupport: [],
    savedOffers: [],
    picks: [],
    pickFilter: "",
    ingredientError: "",
    customIngredient: "",
    selectedDishIds: [],
    expandedDishIds: [],
    source: "offline",
    sourceMeta: null,
    dbDishes: [],
    dbIngredients: [],
    dbGraph: null,
    searchDishes: [],
    extraDishes: [],
    matches: null,
    query: "",
    search: { query: "", open: false, results: [] },
    feedTab: "popular",
    postAuthor: "",
    postDishId: "",
    postNote: "",
    postError: "",
    postErrorField: "",
    activeArea: "all",
    copy: null,
    submit: { open: false, ...EMPTY_SUBMIT },
    submitError: "",
    submitErrorField: "",
    announcement: "",
    spatialFocus: null,
    mapPaused: false,
    mapSpeedScale: 1,
    mapSelectedCar: "car-0001",
    mapFollow: false,
    layout: null,
    layoutKey: "",
    usa: createUsaState(),
  };
}

export function createUsaState() {
  return {
    level: "country",
    stateCode: "",
    stateName: "",
    city: "",
    address: "",
    userLng: null,
    userLat: null,
    boardId: "",
    boardLng: null,
    boardLat: null,
    distanceMeters: null,
    canPost: false,
    posts: [],
    notice: "",
    postError: "",
    viewBoard: "",
    viewedPosts: [],
    sampleCounts: {},
    panelTab: "board",
    mailboxId: "",
    mailboxTarget: "",
    mailboxes: [],
    mailbox: null,
    mailboxMessages: [],
  };
}

// ---------------------------------------------------------------------------
// USA map and location boards
// ---------------------------------------------------------------------------

/** Reports the user's location, picks the board of the current cell, and
 * sets the breadcrumb from the location when the view is at country level. */
export function applyUsaLocation(state, lng, lat) {
  const point = { lng: Number(lng), lat: Number(lat) };
  if (!isValidLocation(point)) {
    state.usa.notice = "Location is not valid.";
    return false;
  }
  const center = boardCenterFor(point.lng, point.lat);
  const boardId = boardIdFor(point.lng, point.lat);
  const distance = haversineMeters(point, center);
  const usa = state.usa;
  usa.userLng = point.lng;
  usa.userLat = point.lat;
  usa.boardId = boardId;
  usa.boardLng = center.lng;
  usa.boardLat = center.lat;
  usa.distanceMeters = Math.round(distance);
  usa.canPost = distance <= usaContract.board.radiusMeters;
  if (usa.level === "country") {
    const region = stateAt(point.lng, point.lat);
    const city = region ? nearestCity(point.lng, point.lat, region.code, 1.5) : null;
    usa.level = city ? "city" : region ? "state" : "country";
    usa.stateCode = region?.code ?? "";
    usa.stateName = region?.name ?? "";
    usa.city = city?.name ?? "";
    usa.address = "";
  }
  usa.notice = `Board ${boardId} · ${usa.distanceMeters} m from its center.`;
  usa.postError = "";
  usa.mailboxId = "";
  usa.mailbox = null;
  usa.mailboxMessages = [];
  state.announcement = usa.notice;
  return true;
}

/**
 * Opens a sample board in the floating panel, or closes it with an empty id.
 * This never moves the posting board: only the current-location cell can
 * receive posts. Returns the sample board, or null when the id is unknown.
 */
export function applyUsaView(state, boardId) {
  const id = String(boardId || "");
  const board = id ? sampleBoardById(id) : null;
  state.usa.viewBoard = board ? board.id : "";
  state.usa.viewedPosts = [];
  state.usa.postError = "";
  state.usa.mailboxId = "";
  state.usa.mailbox = null;
  state.usa.mailboxMessages = [];
  state.announcement = board ? `Sample board: ${board.name}.` : "Showing your location board.";
  return board;
}

/** Updates the breadcrumb reported by the map after a drill-down click. */
export function applyUsaDrill(state, params) {
  const level = ["country", "state", "city", "address"].includes(params.get("level")) ? params.get("level") : "country";
  const code = String(params.get("stateCode") || "").toUpperCase().slice(0, 2);
  const region = stateByCode(code);
  const usa = state.usa;
  usa.level = level;
  usa.stateCode = region?.code ?? "";
  usa.stateName = region?.name ?? "";
  usa.city = level === "country" ? "" : String(params.get("city") || "").slice(0, 60);
  usa.address = level === "address" ? String(params.get("address") || "").slice(0, 200) : "";
  usa.postError = "";
  state.announcement = level === "country" ? "USA overview." : `Viewing ${[usa.address, usa.city, usa.stateName].filter(Boolean).join(", ") || "USA"}.`;
  return usa;
}

/** Clears the breadcrumb back to the USA overview. */
export function resetUsaDrill(state) {
  state.usa.level = "country";
  state.usa.stateCode = "";
  state.usa.stateName = "";
  state.usa.city = "";
  state.usa.address = "";
  state.usa.postError = "";
  state.announcement = "USA overview.";
  return state.usa;
}

// ---------------------------------------------------------------------------
// Live car map controls
// ---------------------------------------------------------------------------

export const MAP_SPEED_SCALES = [0.5, 1, 2, 4];
export const MAP_CAR_COUNT = 1000;
export const MAP_DRIVERS = driversFile.drivers;
const mapDriverByCar = new Map(MAP_DRIVERS.map((driver) => [driver.carId, driver]));

export function normalizeCarId(value, carCount = MAP_CAR_COUNT) {
  const match = /^car-(\d{4})$/.exec(String(value ?? "").trim().toLowerCase());
  if (!match) return "";
  const index = Number(match[1]);
  if (!Number.isInteger(index) || index < 1 || index > carCount) return "";
  return `car-${String(index).padStart(4, "0")}`;
}

/** Driver profile and self-reported destination for a car id, or null. */
export function mapDriverFor(carId) {
  const id = normalizeCarId(carId);
  return id ? mapDriverByCar.get(id) ?? null : null;
}

export function applyMapPause(state) {
  state.mapPaused = !state.mapPaused;
  state.announcement = state.mapPaused ? "Car map paused." : "Car map running.";
  return state.mapPaused;
}

export function applyMapSpeed(state, scale) {
  const value = Number(scale);
  if (MAP_SPEED_SCALES.includes(value)) {
    state.mapSpeedScale = value;
    state.announcement = `Car map speed ${value} times.`;
    return value;
  }
  return state.mapSpeedScale;
}

export function applyMapSelect(state, id) {
  const next = normalizeCarId(id);
  if (next) {
    state.mapSelectedCar = next;
    state.announcement = `Selected ${next}.`;
    return next;
  }
  return state.mapSelectedCar;
}

export function applyMapFollow(state) {
  state.mapFollow = !state.mapFollow;
  state.announcement = state.mapFollow ? `Following ${state.mapSelectedCar}.` : "Follow mode off.";
  return state.mapFollow;
}

// ---------------------------------------------------------------------------
// Data helpers
// ---------------------------------------------------------------------------

export function allDishes(world) {
  return [...world.localRecipes, ...(world.dbDishes.length ? world.dbDishes : seedDishes), ...world.extraDishes];
}

export function findDish(world, searchDishesList, id) {
  return (
    allDishes(world).find((dish) => dish.id === id) ??
    (searchDishesList ?? []).find((dish) => dish.id === id) ??
    null
  );
}

export function getCatalogItem(key, dbIngredients) {
  const staticItem = catalog.find((item) => item.key === key) ?? null;
  const databaseItem = (dbIngredients ?? []).find((item) => normalizeIngredient(item.key) === key) ?? null;
  if (!staticItem && !databaseItem) return null;
  return {
    key,
    name: staticItem?.name ?? databaseItem?.name ?? titleCase(key),
    emoji: staticItem?.emoji ?? "✦",
    description: databaseItem?.description ?? "",
  };
}

export function ingredientFromKey(key, dbIngredients) {
  const normalized = normalizeIngredient(key);
  if (!normalized) return null;
  const item = getCatalogItem(normalized, dbIngredients);
  return item
    ? { key: item.key, name: item.name, emoji: item.emoji }
    : { key: normalized, name: titleCase(normalized), emoji: "✦" };
}

// Merge a database dish row with the local seed metadata that the database
// does not store (theme, tip, chef note). Database fields win.
export function mergeDatabaseDish(raw, index) {
  if (!raw || typeof raw !== "object" || typeof raw.id !== "string" || !raw.id) return null;
  const seed = seedDishes.find((item) => item.id === raw.id) ?? null;
  const base = seed ? { ...seed, ...raw } : { ...raw };
  const servings = Number(base.servings);
  const pick = (value, fallback) => (value === undefined || value === null ? fallback : value);
  const givenEmoji = cleanText(base.emoji, 8);
  const genericEmoji = !givenEmoji || givenEmoji === "🍽️" || givenEmoji === "🍽";
  return {
    ...base,
    theme: typeof base.theme === "string" && THEMES.includes(base.theme) ? base.theme : THEMES[index % THEMES.length],
    emoji: genericEmoji ? guessDishEmoji(base.name) || seed?.emoji || "🍽️" : givenEmoji,
    meal: cleanText(base.meal, 40) || seed?.meal || "Dish",
    origin: cleanText(base.origin, 80) || seed?.origin || "",
    description: cleanText(base.description, 400) || seed?.description || "",
    story: cleanText(base.story, 600) || seed?.story || "",
    ingredients: Array.isArray(base.ingredients) ? base.ingredients : (seed?.ingredients ?? []),
    steps: Array.isArray(base.steps) ? base.steps : (seed?.steps ?? []),
    tags: Array.isArray(base.tags) ? base.tags : (seed?.tags ?? []),
    time: cleanText(base.time, 24) || seed?.time || "Not stated",
    difficulty: cleanText(base.difficulty, 24) || seed?.difficulty || "Not stated",
    servings: Number.isFinite(servings) ? servings : (seed?.servings ?? 0),
    tip: pick(base.tip, seed?.tip ?? ""),
    chef: pick(base.chef, seed?.chef ?? null),
    author: pick(base.author, seed?.author ?? ""),
  };
}

export function normalizeLocalRecipe(raw) {
  const item = raw;
  if (!item || typeof item !== "object" || typeof item.id !== "string") return null;
  const name = cleanText(item.name, 60);
  const country = cleanText(item.country, 40);
  const story = cleanText(item.story, 360);
  if (!name || !country || !story) return null;
  const ingredients = Array.isArray(item.ingredients)
    ? item.ingredients
        .map((row) => ({
          name: normalizeIngredient(row?.name ?? row?.label),
          label: cleanText(row?.label, 60),
          amount: cleanText(row?.amount, 40),
        }))
        .filter((row) => row.name && row.label)
    : [];
  const steps = Array.isArray(item.steps) ? item.steps.map((step) => cleanText(step, 400)).filter(Boolean) : [];
  if (ingredients.length < 2 || steps.length < 3) return null;
  const theme = typeof item.theme === "string" && THEMES.includes(item.theme) ? item.theme : "saffron";
  return {
    id: item.id.slice(0, 80),
    name,
    cuisine: country,
    meal: "Community",
    emoji: "🍲",
    theme,
    time: cleanText(item.time, 20) || "25 min",
    difficulty: "Easy",
    servings: 2,
    country,
    origin: cleanText(item.origin, 60) || country,
    description: story,
    story,
    ingredients,
    steps,
    tip: "A community recipe. Taste as you cook and make it yours.",
    tags: ["Community recipe"],
    author: cleanText(item.author, 30) || "A Foodienod cook",
  };
}

export function normalizeLocalFeed(raw, allowedDishIds) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== "object" || typeof item.id !== "string") return null;
      const dishId = typeof item.dishId === "string" ? item.dishId : "";
      const note = cleanText(item.note, LIMITS.note);
      if (!allowedDishIds.has(dishId) || !note) return null;
      return {
        id: item.id.slice(0, 80),
        kind: "foodie",
        author: cleanText(item.author, LIMITS.name) || "Guest foodie",
        role: item.recipePost ? "Foodie · New recipe" : "Foodie",
        avatar: "🍴",
        theme: "berry",
        dishId,
        place: item.recipePost ? "Community recipe" : "",
        note,
        tags: item.recipePost ? ["New recipe"] : [],
        likes: 0,
        time: "Shared in this browser",
        isNew: true,
        local: true,
        recipePost: Boolean(item.recipePost),
      };
    })
    .filter((item) => item !== null)
    .slice(0, LIMITS.localFeed);
}

// ---------------------------------------------------------------------------
// Derived view data
// ---------------------------------------------------------------------------

export function picksKey(picks) {
  return picks.map((item) => item.key).join("|");
}

export function allFeedItems(m) {
  return [...m.localFeed, ...baseFeed];
}

export function baseEngagement(item) {
  return item.kind === "chef" ? (item.backs ?? 0) : (item.likes ?? 0);
}

export function popularNow(m, limit = 3) {
  return rankPopularDishes(allDishes(m), allFeedItems(m), [...m.feedSupport], limit);
}

export function getMatchState(m) {
  const picks = m.picks;
  const matches =
    picks.length >= 2 && m.matches && m.matches.key === picksKey(picks)
      ? m.matches.results
      : findDishMatches(allDishes(m), picks.map((item) => item.key));
  const top = matches[0] ?? null;
  return { matches, top, alternatives: matches.filter((match) => match.dish.id !== top?.dish.id) };
}

export function currentGraph(m) {
  if (!m.dbGraph) return buildFlavourGraph(allDishes(m), catalog);
  const dishTheme = new Map(allDishes(m).map((dish) => [dish.id, dish.theme]));
  const dishEmoji = new Map(allDishes(m).map((dish) => [dish.id, dish.emoji]));
  const nodes = m.dbGraph.nodes.map((node) =>
    node.type === "dish"
      ? { ...node, theme: dishTheme.get(node.dishId ?? "") ?? "saffron", emoji: dishEmoji.get(node.dishId ?? "") || node.emoji }
      : { ...node, emoji: getCatalogItem(node.key ?? "", m.dbIngredients)?.emoji ?? "✦" },
  );
  const edges = m.dbGraph.edges.map((edge) => ({ ...edge }));
  const added = [...m.localRecipes, ...m.extraDishes];
  if (added.length) {
    const part = buildFlavourGraph(added, catalog);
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

export function spatialScene(m) {
  return layoutSpatialGraph(currentGraph(m));
}

export function ensureLayout(m) {
  const graph = currentGraph(m);
  const width = m.stage.width;
  const height = m.stage.height;
  const key = `${Math.round(width)}x${Math.round(height)}|${graph.nodes.map((node) => node.id).join(",")}|${graph.edges.length}|${m.extraDishes.length}`;
  if (m.layout && m.layoutKey === key) return m.layout;
  m.layout = layoutFlavourGraph(graph, width, height);
  m.layoutKey = key;
  return m.layout;
}

export function pickerItemList(m) {
  const items = [];
  const seen = new Set();
  const add = (key, name, emoji) => {
    const normalized = normalizeIngredient(key);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    const label = cleanText(name, 60) || titleCase(normalized);
    items.push({ key: normalized, name: label, emoji: cleanText(emoji, 8) || "✦" });
  };
  for (const item of catalog) add(item.key, item.name, item.emoji);
  const databaseItems = m.dbIngredients
    .map((item) => ({
      key: normalizeIngredient(item.key),
      name: cleanText(item.name, 60) || titleCase(item.key),
      emoji: "✦",
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  for (const item of databaseItems) add(item.key, item.name, item.emoji);
  for (const pick of m.picks) add(pick.key, pick.name, pick.emoji);
  return items;
}

export function pickerState(m) {
  const selectedKeys = new Set(m.picks.map((item) => item.key));
  const all = pickerItemList(m);
  const filterText = cleanText(m.pickFilter, 40);
  const query = normalizeIngredient(filterText);
  const matches = (item) =>
    !query || item.key.includes(query) || normalizeIngredient(item.name).includes(query);
  const selectedItems = all.filter((item) => selectedKeys.has(item.key));
  const rest = all.filter((item) => !selectedKeys.has(item.key) && matches(item));
  return {
    items: [...selectedItems, ...rest],
    filterText,
    empty: Boolean(filterText) && rest.length === 0,
  };
}

export function sourceNote(m) {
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

export function visibleFeed(m) {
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

export function visibleOffers(m) {
  return m.activeArea === "all" ? offers : offers.filter((offer) => offer.area === m.activeArea);
}

export function selectedDishes(m) {
  return m.selectedDishIds
    .map((id) => findDish(m, m.searchDishes, id))
    .filter((dish) => dish !== null);
}

export function ingredientLabel(m, key) {
  return ingredientFromKey(key, m.dbIngredients)?.name ?? key;
}

// ---------------------------------------------------------------------------
// Transitions (mutate the session state and return an update description)
// ---------------------------------------------------------------------------

export function applyLoadedGraph(m, loaded) {
  if (loaded) {
    m.source = "database";
    m.sourceMeta = loaded.meta;
    m.dbDishes = loaded.dishes;
    m.dbIngredients = loaded.ingredients;
    m.dbGraph = loaded.graph;
    m.matches = null;
  } else {
    m.source = "offline";
    m.sourceMeta = null;
    m.dbDishes = [];
    m.dbIngredients = [];
    m.dbGraph = null;
    m.searchDishes = [];
    m.extraDishes = [];
    m.matches = null;
  }
  m.layout = null;
  m.layoutKey = "";
}

export function matchAnnouncement(m) {
  const picks = m.picks;
  const { top } = getMatchState(m);
  if (picks.length < 2) {
    const count = picks.length;
    return `${count} ${count === 1 ? "ingredient" : "ingredients"} selected. Add ${2 - count} more to see a dish.`;
  }
  if (top) return `${top.dish.name} matches your ingredients.`;
  return `No recipe uses all ${picks.length} ingredients yet.`;
}

export function togglePick(m, key) {
  const index = m.picks.findIndex((item) => item.key === key);
  if (index >= 0) {
    m.picks = m.picks.filter((_, i) => i !== index);
  } else {
    const ingredient = ingredientFromKey(key, m.dbIngredients);
    if (!ingredient || m.picks.some((item) => item.key === ingredient.key)) return false;
    m.picks = [...m.picks, ingredient];
  }
  m.ingredientError = "";
  m.announcement = matchAnnouncement(m);
  return true;
}

export function applyPairing(m, rawKeys) {
  const keys = rawKeys.split("|").filter(Boolean);
  m.picks = keys.map((key) => ingredientFromKey(key, m.dbIngredients)).filter((item) => item !== null);
  m.ingredientError = "";
  m.announcement = matchAnnouncement(m);
}

export function applyCustomIngredient(m) {
  const text = cleanText(m.customIngredient, 24);
  if (!text) {
    m.ingredientError = "Type an ingredient first.";
    return false;
  }
  const key = normalizeIngredient(text);
  if (!key) {
    m.ingredientError = "Use letters or numbers for the ingredient name.";
    return false;
  }
  if (m.picks.some((item) => item.key === key)) {
    m.ingredientError = `${titleCase(text)} is already on the map.`;
    return false;
  }
  const ingredient = ingredientFromKey(key, m.dbIngredients);
  if (!ingredient) {
    m.ingredientError = "Use letters or numbers for the ingredient name.";
    return false;
  }
  const name = getCatalogItem(key, m.dbIngredients)?.name ?? titleCase(text);
  m.picks = [...m.picks, { ...ingredient, name }];
  m.customIngredient = "";
  m.ingredientError = "";
  m.announcement = matchAnnouncement(m);
  return true;
}

export function applyDishToggle(m, dishId) {
  const dish = findDish(m, m.searchDishes, dishId);
  if (!dish) return false;
  m.search.open = false;
  if (m.selectedDishIds.includes(dish.id)) {
    m.selectedDishIds = m.selectedDishIds.filter((id) => id !== dish.id);
    m.expandedDishIds = m.expandedDishIds.filter((id) => id !== dish.id);
    m.announcement = `${dish.name} removed from selected dishes.`;
    return true;
  }
  const addToGraph =
    m.source === "database" &&
    !m.dbDishes.some((item) => item.id === dish.id) &&
    !m.extraDishes.some((item) => item.id === dish.id);
  m.selectedDishIds = [...m.selectedDishIds, dish.id];
  if (addToGraph) {
    m.extraDishes = [...m.extraDishes, dish];
    m.layout = null;
    m.layoutKey = "";
  }
  m.announcement = `${dish.name} selected and highlighted. Use Show details in the selected dishes window to view its recipe.`;
  return true;
}

export function applyMatchesLoaded(m, key, rows) {
  if (key !== picksKey(m.picks)) return false;
  if (rows === null) {
    m.matches = null;
    return true;
  }
  const results = [];
  const searchDishesList = [...m.searchDishes];
  for (const row of rows) {
    const dish = mergeDatabaseDish(row?.dish, results.length);
    if (!dish) continue;
    if (!searchDishesList.some((item) => item.id === dish.id)) searchDishesList.push(dish);
    results.push({
      dish,
      matched: [],
      missing: Array.isArray(row.missing) ? row.missing : [],
    });
  }
  m.searchDishes = searchDishesList;
  m.matches = { key, results };
  m.announcement = matchAnnouncement(m);
  return true;
}

export function setSearchResults(m, query, rawResults) {
  const searchDishesNext = [...m.searchDishes];
  let results;
  if (rawResults === null) {
    results = searchDishes(allDishes(m), query).slice(0, 6);
  } else {
    const merged = [];
    const seen = new Set();
    for (const dish of searchDishes(m.localRecipes, query)) {
      if (merged.length >= 6) break;
      seen.add(dish.id);
      merged.push(dish);
    }
    for (const dish of rawResults) {
      if (!dish || typeof dish.id !== "string") continue;
      if (!searchDishesNext.some((item) => item.id === dish.id)) searchDishesNext.push(dish);
      if (merged.length >= 6 || seen.has(dish.id)) continue;
      seen.add(dish.id);
      merged.push(dish);
    }
    results = merged;
  }
  m.searchDishes = searchDishesNext;
  m.search = { query, open: true, results };
  return true;
}

export function toggleSpatialFocus(m, kind, id) {
  const current = m.spatialFocus;
  if (current && current.kind === kind && current.id === id) {
    m.spatialFocus = null;
    m.announcement = "3D focus cleared.";
    return;
  }
  let label = id;
  if (kind === "dish") label = findDish(m, m.searchDishes, id)?.name ?? id;
  else label = ingredientLabel(m, id);
  m.spatialFocus = { kind, id };
  m.announcement = `${label} focused in 3D.`;
}

export function toggleSupport(m, id) {
  const item = allFeedItems(m).find((entry) => entry.id === id);
  if (!item) return false;
  const active = !m.feedSupport.includes(id);
  m.feedSupport = toggleId(m.feedSupport, id);
  m.announcement =
    item.kind === "chef"
      ? active
        ? `You backed ${item.author}’s test dish.`
        : `You removed your backing from ${item.author}’s dish.`
      : active
        ? `You liked ${item.author}’s note.`
        : `You removed your like from ${item.author}’s note.`;
  return true;
}

export function submitPost(m) {
  const author = cleanText(m.postAuthor, LIMITS.name) || "Guest foodie";
  const dish = findDish(m, m.searchDishes, m.postDishId);
  const note = cleanText(m.postNote, LIMITS.note);
  if (!dish) {
    m.postError = "Choose a dish first.";
    m.postErrorField = "dish";
    return { focusFieldId: "post-dish", feedId: null };
  }
  if (!note) {
    m.postError = "Add a short tasting note before posting.";
    m.postErrorField = "note";
    return { focusFieldId: "post-note", feedId: null };
  }
  const id = `note-${globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`}`;
  const item = {
    id,
    kind: "foodie",
    author,
    role: "Foodie",
    avatar: "🍴",
    theme: "berry",
    dishId: dish.id,
    place: dish.cuisine,
    note,
    tags: [],
    likes: 0,
    time: "Shared in this browser",
    isNew: true,
    local: true,
    recipePost: false,
  };
  m.localFeed = [item, ...m.localFeed].slice(0, LIMITS.localFeed);
  m.feedTab = "new";
  m.postAuthor = "";
  m.postDishId = "";
  m.postNote = "";
  m.postError = "";
  m.postErrorField = "";
  m.announcement = "Your tasting note is at the top of the New feed.";
  return { focusFieldId: null, feedId: id };
}

export function toggleOfferSave(m, id) {
  const offer = offers.find((item) => item.id === id);
  if (!offer) return false;
  const saved = !m.savedOffers.includes(id);
  m.savedOffers = toggleId(m.savedOffers, id);
  m.announcement = saved ? `Offer from ${offer.restaurant} saved.` : `Offer from ${offer.restaurant} removed from saved.`;
  return true;
}

export function applyRecipeSubmit(m) {
  const name = cleanText(m.submit.name, 60);
  const country = cleanText(m.submit.country, 40);
  const origin = cleanText(m.submit.origin, 60);
  const story = cleanText(m.submit.story, 360);
  const author = cleanText(m.submit.author, LIMITS.name) || "A Foodienod cook";
  const ingredients = parseIngredientLines(m.submit.ingredients);
  const steps = parseStepLines(m.submit.steps);
  const fail = (message, field, focusFieldId) => {
    m.submitError = message;
    m.submitErrorField = field;
    return { focusFieldId, feedId: null };
  };
  if (!name) return fail("Add a dish name.", "name", "submit-name");
  if (!country) return fail("Add the country the dish comes from.", "country", "submit-country");
  if (!story) return fail("Tell us the story behind the dish.", "story", "submit-story");
  if (ingredients.length < 2) return fail("List at least two ingredients, one per line.", "ingredients", "submit-ingredients");
  if (steps.length < 3) return fail("Add at least three steps, one per line.", "steps", "submit-steps");

  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const recipeId = `recipe-${random}`;
  const recipe = {
    id: recipeId,
    name,
    cuisine: country,
    meal: "Community",
    emoji: "🍲",
    theme: THEMES[m.localRecipes.length % THEMES.length],
    time: "25 min",
    difficulty: "Easy",
    servings: 2,
    country,
    origin: origin || country,
    description: story,
    story,
    ingredients,
    steps,
    tip: "A community recipe. Taste as you cook and make it yours.",
    tags: ["Community recipe"],
    author,
  };
  m.localRecipes = [recipe, ...m.localRecipes].slice(0, LIMITS.localRecipes);

  const feedId = `feed-${random}`;
  const feedPost = {
    id: feedId,
    kind: "foodie",
    author,
    role: "Foodie · New recipe",
    avatar: "🍲",
    theme: "berry",
    dishId: recipeId,
    place: "Community recipe",
    note: cleanText(`Shared a new recipe from ${country}: ${name}. ${story}`, LIMITS.note),
    tags: ["New recipe"],
    likes: 0,
    time: "Shared in this browser",
    isNew: true,
    local: true,
    recipePost: true,
  };
  m.localFeed = [feedPost, ...m.localFeed].slice(0, LIMITS.localFeed);
  m.feedTab = "new";
  m.submit = { open: false, ...EMPTY_SUBMIT };
  m.submitError = "";
  m.submitErrorField = "";
  m.announcement = `${name} was added. It is now in the New feed, search, and ingredient studio.`;
  m.layout = null;
  m.layoutKey = "";
  return { focusFieldId: null, feedId };
}

export function hydrateState(m, raw) {
  let store = raw;
  if (typeof raw === "string") {
    try {
      store = JSON.parse(raw);
    } catch {
      store = null;
    }
  }
  m.hydrated = true;
  if (!store || typeof store !== "object") return false;
  const rawRecipes = Array.isArray(store.localRecipes) ? store.localRecipes : [];
  const localRecipes = rawRecipes
    .map(normalizeLocalRecipe)
    .filter((dish) => dish !== null)
    .slice(0, LIMITS.localRecipes);
  const allowedDishIds = new Set([...seedDishes.map((dish) => dish.id), ...localRecipes.map((dish) => dish.id)]);
  const localFeed = normalizeLocalFeed(store.localFeed, allowedDishIds);
  const allowedFeedIds = new Set([...baseFeed.map((item) => item.id), ...localFeed.map((item) => item.id)]);
  const feedSupport = sanitizeIds(store.feedSupport, [...allowedFeedIds]);
  const savedOffers = sanitizeIds(store.savedOffers, offers.map((offer) => offer.id));
  m.localRecipes = localRecipes;
  m.localFeed = localFeed;
  m.feedSupport = feedSupport;
  m.savedOffers = savedOffers;
  m.layout = null;
  m.layoutKey = "";
  return true;
}
