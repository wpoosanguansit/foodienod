import {
  chefHighlights,
  dishes,
  feedItems,
  ingredientCatalog,
  localOffers,
  starterPairings,
} from './data.js';
import {
  buildFlavourGraph,
  cleanText,
  dishIngredientKeys,
  findDishMatches,
  layoutFlavourGraph,
  normalizeIngredient,
  parseIngredientLines,
  parseStepLines,
  pluralize,
  rankPopularDishes,
  resolveSection,
  SECTION_IDS,
  sanitizeIds,
  searchDishes,
  titleCase,
  toggleId,
} from './logic.js';

// ---------------------------------------------------------------------------
// Constants, element references, and small helpers
// ---------------------------------------------------------------------------

const KEYS = {
  localRecipes: 'foodienod:local-recipes:v1',
  localFeed: 'foodienod:local-feed:v1',
  feedSupport: 'foodienod:feed-support:v1',
  savedOffers: 'foodienod:saved-offers:v1',
};

const LIMITS = {
  minIngredients: 2,
  name: 30,
  note: 240,
  localRecipes: 12,
  localFeed: 20,
};

const THEMES = ['saffron', 'tomato', 'olive', 'plum', 'ocean', 'cocoa', 'berry'];

const GRAPH_DISH_LIMIT = 30;
const DB_API_URLS = (
  document.querySelector('meta[name="foodienod-db-api"]')?.content ??
  'http://127.0.0.1:7104,http://127.0.0.1:7105,http://127.0.0.1:7106'
)
  .split(',')
  .map((value) => value.trim())
  .filter(Boolean);
const DB_FETCH_TIMEOUT_MS = 2500;

const ICONS = {
  heart: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
  bookmark: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
  copy: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  check: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
};

const el = {
  sectionTabs: document.getElementById('section-tabs'),
  studioShell: document.getElementById('studio-shell'),
  picker: document.getElementById('ingredient-picker'),
  ingredientFilter: document.getElementById('ingredient-filter'),
  ingredientCount: document.getElementById('ingredient-count'),
  customForm: document.getElementById('custom-ingredient-form'),
  customInput: document.getElementById('custom-ingredient'),
  addIngredientBtn: document.getElementById('add-ingredient-btn'),
  limitNote: document.getElementById('ingredient-limit-note'),
  ingredientError: document.getElementById('ingredient-error'),
  graphStage: document.getElementById('graph-stage'),
  graphSource: document.getElementById('graph-source'),
  graphDishCount: document.getElementById('graph-dish-count'),
  graphIngredientCount: document.getElementById('graph-ingredient-count'),
  graphEdgeCount: document.getElementById('graph-edge-count'),
  matchPanel: document.getElementById('match-panel'),
  searchBox: document.getElementById('search-box'),
  searchInput: document.getElementById('dish-search'),
  searchResults: document.getElementById('search-results'),
  highlightsGrid: document.getElementById('highlights-grid'),
  feedTabs: document.getElementById('feed-tabs'),
  feedGrid: document.getElementById('feed-grid'),
  feedCount: document.getElementById('feed-count'),
  postForm: document.getElementById('post-form'),
  postName: document.getElementById('post-name'),
  postDish: document.getElementById('post-dish'),
  postNote: document.getElementById('post-note'),
  postError: document.getElementById('post-error'),
  areaFilters: document.getElementById('area-filters'),
  offersGrid: document.getElementById('offers-grid'),
  offerSaveCount: document.getElementById('offer-save-count'),
  selectedDishes: document.getElementById('selected-dishes'),
  selectedDishesHead: document.getElementById('selected-dishes-handle'),
  selectedDishesList: document.getElementById('selected-dishes-list'),
  selectedDishesCount: document.getElementById('selected-dishes-count'),
  submitDialog: document.getElementById('submit-dialog'),
  submitForm: document.getElementById('submit-form'),
  submitName: document.getElementById('submit-name'),
  submitAuthor: document.getElementById('submit-author'),
  submitCountry: document.getElementById('submit-country'),
  submitOrigin: document.getElementById('submit-origin'),
  submitStory: document.getElementById('submit-story'),
  submitIngredients: document.getElementById('submit-ingredients'),
  submitSteps: document.getElementById('submit-steps'),
  submitError: document.getElementById('submit-error'),
  liveRegion: document.getElementById('live-region'),
};

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

let announceTimer;
function announce(message) {
  window.clearTimeout(announceTimer);
  el.liveRegion.textContent = '';
  announceTimer = window.setTimeout(() => {
    el.liveRegion.textContent = message;
  }, 40);
}

function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function newId(prefix) {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  return `${prefix}-${random}`;
}

function focusElement(node, options = { preventScroll: true }) {
  if (node && typeof node.focus === 'function') node.focus(options);
}

// ---------------------------------------------------------------------------
// State and storage normalization
// ---------------------------------------------------------------------------

function normalizeLocalRecipe(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string') return null;
  const name = cleanText(raw.name, 60);
  const country = cleanText(raw.country, 40);
  const story = cleanText(raw.story, 360);
  if (!name || !country || !story) return null;
  const ingredients = Array.isArray(raw.ingredients)
    ? raw.ingredients
        .map((item) => ({
          name: normalizeIngredient(item?.name ?? item?.label),
          label: cleanText(item?.label, 60),
          amount: cleanText(item?.amount, 40),
        }))
        .filter((item) => item.name && item.label)
    : [];
  const steps = Array.isArray(raw.steps) ? raw.steps.map((step) => cleanText(step, 400)).filter(Boolean) : [];
  if (ingredients.length < 2 || steps.length < 3) return null;
  return {
    id: raw.id.slice(0, 80),
    name,
    cuisine: country,
    meal: 'Community',
    emoji: '🍲',
    theme: THEMES.includes(raw.theme) ? raw.theme : 'saffron',
    time: cleanText(raw.time, 20) || '25 min',
    difficulty: 'Easy',
    servings: 2,
    country,
    origin: cleanText(raw.origin, 60) || country,
    description: story,
    story,
    ingredients,
    steps,
    tip: 'A community recipe. Taste as you cook and make it yours.',
    tags: ['Community recipe'],
    author: cleanText(raw.author, 30) || 'A Foodienod cook',
  };
}

function normalizeLocalFeed(raw, allowedDishIds) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      if (!item || typeof item !== 'object' || typeof item.id !== 'string') return null;
      const dishId = typeof item.dishId === 'string' ? item.dishId : '';
      const note = cleanText(item.note, LIMITS.note);
      if (!allowedDishIds.has(dishId) || !note) return null;
      return {
        id: item.id.slice(0, 80),
        kind: 'foodie',
        author: cleanText(item.author, LIMITS.name) || 'Guest foodie',
        role: item.recipePost ? 'Foodie · New recipe' : 'Foodie',
        avatar: '🍴',
        theme: 'berry',
        dishId,
        place: item.recipePost ? 'Community recipe' : '',
        note,
        tags: item.recipePost ? ['New recipe'] : [],
        likes: 0,
        time: 'Shared in this browser',
        isNew: true,
        local: true,
        recipePost: Boolean(item.recipePost),
      };
    })
    .filter(Boolean)
    .slice(0, LIMITS.localFeed);
}

function loadState() {
  const rawRecipes = readStorage(KEYS.localRecipes, []);
  const localRecipes = (Array.isArray(rawRecipes) ? rawRecipes : [])
    .map(normalizeLocalRecipe)
    .filter(Boolean)
    .slice(0, LIMITS.localRecipes);
  const allowedDishIds = new Set([...dishes.map((dish) => dish.id), ...localRecipes.map((dish) => dish.id)]);
  const localFeed = normalizeLocalFeed(readStorage(KEYS.localFeed, []), allowedDishIds);
  const allowedFeedIds = new Set([...feedItems.map((item) => item.id), ...localFeed.map((item) => item.id)]);
  const feedSupport = sanitizeIds(readStorage(KEYS.feedSupport, []), [...allowedFeedIds]);
  return {
    localRecipes,
    localFeed,
    feedSupport,
    savedOffers: sanitizeIds(readStorage(KEYS.savedOffers, []), localOffers.map((offer) => offer.id)),
    selectedIngredients: [],
    ingredientFilter: '',
    selectedDishIds: [],
    expandedDishIds: [],
    feedTab: 'popular',
    activeArea: 'all',
  };
}

const state = loadState();
let activeSection = 'studio';

const graphCache = { key: '', layout: null };
const graphSource = { status: 'loading', via: '', meta: null };
let databaseDishes = [];
let databaseIngredients = new Map();
let databaseSearchDishes = new Map();
let extraGraphDishes = new Map();
let graphFromDatabase = null;
const graphView = { scale: 1, tx: 0, ty: 0, width: 0, height: 0, dragging: false, moved: false, suppressClick: false, pointerId: null, startX: 0, startY: 0, originX: 0, originY: 0, mode: 'pan', nodeId: null };
const NODE_PADDING = 5;
let lastStageWidth = 0;
let lastStageHeight = 0;

function allDishes() {
  return [...state.localRecipes, ...(databaseDishes.length ? databaseDishes : dishes), ...extraGraphDishes.values()];
}

function findDish(id) {
  return allDishes().find((dish) => dish.id === id) ?? databaseSearchDishes.get(id) ?? null;
}

function getCatalogItem(key) {
  const staticItem = ingredientCatalog.find((item) => item.key === key) ?? null;
  const databaseItem = databaseIngredients.get(key) ?? null;
  if (!staticItem && !databaseItem) return null;
  return {
    key,
    name: staticItem?.name ?? databaseItem?.name ?? titleCase(key),
    emoji: staticItem?.emoji ?? '✦',
    description: databaseItem?.description ?? '',
  };
}

// Merge a database dish row with the local seed metadata that the database
// does not store (theme, tip, chef note). Database fields win.
function mergeDatabaseDish(raw, index) {
  if (!raw || typeof raw.id !== 'string' || !raw.id) return null;
  const seed = dishes.find((item) => item.id === raw.id) ?? null;
  const base = seed ? { ...seed, ...raw } : { ...raw };
  const servings = Number(base.servings);
  return {
    ...base,
    theme: THEMES.includes(base.theme) ? base.theme : THEMES[index % THEMES.length],
    emoji: cleanText(base.emoji, 8) || seed?.emoji || '🍽️',
    meal: cleanText(base.meal, 40) || seed?.meal || 'Dish',
    origin: cleanText(base.origin, 80) || seed?.origin || '',
    description: cleanText(base.description, 400) || seed?.description || '',
    story: cleanText(base.story, 600) || seed?.story || '',
    ingredients: Array.isArray(base.ingredients) ? base.ingredients : seed?.ingredients ?? [],
    steps: Array.isArray(base.steps) ? base.steps : seed?.steps ?? [],
    tags: Array.isArray(base.tags) ? base.tags : seed?.tags ?? [],
    time: cleanText(base.time, 24) || seed?.time || 'Not stated',
    difficulty: cleanText(base.difficulty, 24) || seed?.difficulty || 'Not stated',
    servings: Number.isFinite(servings) ? servings : seed?.servings ?? 0,
    tip: base.tip ?? seed?.tip ?? '',
    chef: base.chef ?? seed?.chef ?? null,
    author: base.author ?? seed?.author ?? '',
  };
}

function recipeMetaText(dish) {
  const parts = [];
  if (dish.time && dish.time !== 'Not stated') parts.push(dish.time);
  if (dish.difficulty && dish.difficulty !== 'Not stated') parts.push(dish.difficulty);
  if (Number(dish.servings) > 0) parts.push(`Serves ${dish.servings}`);
  return parts.join(' · ') || 'Recipe details not stated by source';
}

function currentGraph() {
  if (!graphFromDatabase) return buildFlavourGraph(allDishes(), ingredientCatalog);
  const dishTheme = new Map(allDishes().map((dish) => [dish.id, dish.theme]));
  const graph = {
    nodes: graphFromDatabase.nodes.map((node) =>
      node.type === 'dish'
        ? { ...node, theme: dishTheme.get(node.dishId) ?? 'saffron' }
        : { ...node, emoji: getCatalogItem(node.key)?.emoji ?? '✦' },
    ),
    edges: graphFromDatabase.edges.map((edge) => ({ ...edge })),
  };
  const added = [...state.localRecipes, ...extraGraphDishes.values()];
  if (added.length) {
    const part = buildFlavourGraph(added, ingredientCatalog);
    const nodeIds = new Set(graph.nodes.map((node) => node.id));
    const edgeIds = new Set(graph.edges.map((edge) => edge.id));
    for (const node of part.nodes) {
      if (nodeIds.has(node.id)) continue;
      nodeIds.add(node.id);
      graph.nodes.push(node);
    }
    for (const edge of part.edges) {
      if (edgeIds.has(edge.id)) continue;
      edgeIds.add(edge.id);
      graph.edges.push(edge);
    }
  }
  return graph;
}

function updateGraphSourceNote() {
  if (!el.graphSource) return;
  if (graphSource.status === 'database' && graphSource.meta) {
    const meta = graphSource.meta;
    const totalDishes = Number(meta.totalDishes) || 0;
    const totalIngredients = Number(meta.totalIngredients) || 0;
    const shownDishes = Number(meta.shownDishes) || 0;
    const shownIngredients = Number(meta.shownIngredients) || 0;
    el.graphSource.textContent = `Rust database · ${shownDishes} dishes and ${shownIngredients} ingredients shown · search all ${totalDishes.toLocaleString('en-US')} dishes and ${totalIngredients.toLocaleString('en-US')} ingredients`;
  } else if (graphSource.status === 'offline') {
    el.graphSource.textContent = 'Database offline · showing built-in sample';
  } else {
    el.graphSource.textContent = 'Connecting to the Rust database…';
  }
}

function ingredientFromKey(key) {
  const catalogItem = getCatalogItem(key);
  return catalogItem
    ? { key: catalogItem.key, name: catalogItem.name, emoji: catalogItem.emoji }
    : { key: normalizeIngredient(key), name: titleCase(key), emoji: '✦' };
}

// ---------------------------------------------------------------------------
// Ingredient studio: picker, matching graph, and dish suggestion
// ---------------------------------------------------------------------------

function showIngredientError(message) {
  el.ingredientError.textContent = message;
  el.ingredientError.hidden = false;
}

function clearIngredientError() {
  el.ingredientError.textContent = '';
  el.ingredientError.hidden = true;
}

let remoteMatches = { key: '', results: [] };
let matchRequestSeq = 0;

function picksKey(picks) {
  return picks.map((item) => item.key).join('|');
}

function getMatchState() {
  const picks = state.selectedIngredients;
  const matches =
    picks.length >= 2 && remoteMatches.key === picksKey(picks)
      ? remoteMatches.results
      : findDishMatches(allDishes(), picks.map((item) => item.key));
  const top = matches[0] ?? null;
  return { matches, top, alternatives: matches.filter((match) => match.dish.id !== top?.dish.id) };
}

async function fetchMatchesFromDatabase(keys, limit = 8) {
  for (const baseUrl of DB_API_URLS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), DB_FETCH_TIMEOUT_MS);
    try {
      const query = encodeURIComponent(keys.join('|'));
      const response = await fetch(`${baseUrl}/api/match?keys=${query}&limit=${limit}`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      window.clearTimeout(timer);
      if (!response.ok) continue;
      const payload = await response.json();
      if (!payload || !Array.isArray(payload.results)) continue;
      return payload.results;
    } catch {
      window.clearTimeout(timer);
    }
  }
  return null;
}

// Find dishes in the full database that use every picked ingredient.
function refreshRemoteMatches() {
  const picks = state.selectedIngredients;
  const seq = ++matchRequestSeq;
  if (graphSource.status !== 'database' || picks.length < 2) {
    remoteMatches = { key: '', results: [] };
    return Promise.resolve();
  }
  const key = picksKey(picks);
  return fetchMatchesFromDatabase(picks.map((item) => item.key)).then((rows) => {
    if (seq !== matchRequestSeq) return;
    if (rows === null) {
      remoteMatches = { key: '', results: [] };
      return;
    }
    const results = [];
    for (const row of rows) {
      const dish = mergeDatabaseDish(row?.dish, results.length);
      if (!dish) continue;
      databaseSearchDishes.set(dish.id, dish);
      results.push({ dish, matched: [], missing: Array.isArray(row.missing) ? row.missing : [] });
    }
    remoteMatches = { key, results };
    if (picksKey(state.selectedIngredients) === key) {
      renderMatchPanel();
      renderGraph();
      announceMatch();
    }
  });
}

// Every ingredient the browser knows: the built-in catalogue first, then all
// ingredients from the Rust database, sorted by name.
function pickerItemList() {
  const items = [];
  const seen = new Set();
  const add = (key, name, emoji) => {
    if (!key || seen.has(key)) return;
    seen.add(key);
    items.push({ key, name: name || titleCase(key), emoji: emoji || '✦' });
  };
  for (const item of ingredientCatalog) add(item.key, item.name, item.emoji);
  const databaseItems = Array.from(databaseIngredients.values())
    .map((item) => ({
      key: normalizeIngredient(item.key),
      name: cleanText(item.name, 60) || titleCase(item.key),
      emoji: '✦',
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key));
  for (const item of databaseItems) add(item.key, item.name, item.emoji);
  return items;
}

function renderPicker() {
  const selectedKeys = new Set(state.selectedIngredients.map((item) => item.key));
  const all = pickerItemList();
  for (const pick of state.selectedIngredients) {
    if (!all.some((item) => item.key === pick.key)) {
      all.push({ key: pick.key, name: pick.name, emoji: pick.emoji });
    }
  }
  const filterText = cleanText(state.ingredientFilter, 40);
  const query = normalizeIngredient(filterText);
  const matches = (item) =>
    !query || item.key.includes(query) || normalizeIngredient(item.name).includes(query);
  const selectedItems = all.filter((item) => selectedKeys.has(item.key));
  const rest = all.filter((item) => !selectedKeys.has(item.key) && matches(item));
  const items = [...selectedItems, ...rest];
  const empty = filterText && rest.length === 0;
  el.picker.innerHTML = items.length
    ? items
        .map((item) => {
          const selected = selectedKeys.has(item.key);
          return `<button class="chip ${selected ? 'is-selected' : ''}" type="button" data-ingredient="${escapeHtml(item.key)}" aria-pressed="${selected}">
        <span class="chip-emoji" aria-hidden="true">${escapeHtml(item.emoji)}</span><span>${escapeHtml(item.name)}</span>${selected ? '<span class="chip-x" aria-hidden="true">×</span>' : ''}
      </button>`;
        })
        .join('')
    : '';
  if (empty) {
    el.picker.innerHTML += `<p class="picker-empty">No ingredient matches “${escapeHtml(filterText)}”. Use “Or add your own” to add it.</p>`;
  }
  const count = state.selectedIngredients.length;
  el.ingredientCount.textContent = count < LIMITS.minIngredients ? `${count} of ${LIMITS.minIngredients} min` : `${count} selected`;
  el.customInput.disabled = false;
  el.addIngredientBtn.disabled = false;
  el.limitNote.hidden = false;
  el.limitNote.textContent = 'Pick two or more ingredients. A dish must use every pick.';
}

// Dishes ranked from current feed likes and chef backs at the moment of render.
function getPopularNow(limit = 3) {
  return rankPopularDishes(allDishes(), allFeedItems(), state.feedSupport, limit);
}

function pairingButtons(title = 'Try a pairing') {
  return `<div class="pairings"><p class="pairings-title">${escapeHtml(title)}</p><div class="pairing-list">${starterPairings
    .map((pairing) => `<button class="pairing-btn" type="button" data-pairing="${escapeHtml(pairing.keys.join('|'))}"><span>${escapeHtml(pairing.label)}</span><span aria-hidden="true">→</span></button>`)
    .join('')}</div></div>`;
}

function renderMatchPanel() {
  const picks = state.selectedIngredients;
  const { top, alternatives } = getMatchState();

  if (picks.length === 0) {
    const popular = getPopularNow(3);
    const popularHtml = popular.length
      ? `<div class="popular-wrap">
          <p class="pairings-title">Popular right now</p>
          <ol class="popular-list">${popular
            .map(
              (entry, index) => `<li><button class="popular-item" type="button" data-select-dish="${escapeHtml(entry.dish.id)}">
                <span class="popular-rank" aria-hidden="true">${index + 1}</span>
                <span class="alt-emoji theme-${escapeHtml(entry.dish.theme)}" aria-hidden="true">${escapeHtml(entry.dish.emoji)}</span>
                <span class="popular-copy"><strong>${escapeHtml(entry.dish.name)}</strong><small>${escapeHtml(entry.dish.cuisine)} · ${escapeHtml(entry.dish.country)}</small></span>
                <span class="popular-score">${entry.score} ${entry.score === 1 ? 'vote' : 'votes'}</span>
              </button></li>`,
            )
            .join('')}</ol>
          <p class="popular-note">Votes are likes and chef backs in the feed at this moment. Select a dish to add it to your selected dishes, or pick ingredients to find your own match.</p>
        </div>`
      : '';
    el.matchPanel.innerHTML = `
      <div class="match-copy-block">
        <p class="eyebrow">Start here</p>
        <h3 class="match-title">What are you craving?</h3>
        <p class="match-copy">Pick two or more ingredients on the graph or below. We will link them to a dish that uses every pick.</p>
        ${popularHtml}
      </div>
      <div class="match-action-block">${pairingButtons('Or try a pairing')}</div>`;
    return;
  }

  if (picks.length === 1) {
    el.matchPanel.innerHTML = `
      <div class="match-copy-block">
        <p class="eyebrow">One more to go</p>
        <h3 class="match-title">Pair ${escapeHtml(picks[0].name)} with something.</h3>
        <p class="match-copy">A dish needs at least two ingredients. Add one or more on the graph or below, and the graph will link them.</p>
      </div>
      <div class="match-action-block">${pairingButtons('Need an idea?')}</div>`;
    return;
  }

  if (!top) {
    el.matchPanel.innerHTML = `
      <div class="match-copy-block">
        <p class="eyebrow">No dish yet</p>
        <h3 class="match-title">Nothing uses all of those picks yet.</h3>
        <p class="match-copy">Remove one ingredient, or try a pairing that already has a recipe.</p>
      </div>
      <div class="match-action-block">${pairingButtons('Try a pairing')}</div>`;
    return;
  }

  const dish = top.dish;
  const dishSelected = state.selectedDishIds.includes(dish.id);
  const alsoNeed = top.missing;
  const alsoText = alsoNeed
    .slice(0, 4)
    .map((item) => escapeHtml(item.label))
    .join(', ') + (alsoNeed.length > 4 ? ` +${alsoNeed.length - 4} more` : '');

  el.matchPanel.innerHTML = `
    <div class="match-copy-block">
      <p class="eyebrow">Best match</p>
      <div class="match-dish-head theme-${escapeHtml(dish.theme)}">
        <span class="match-emoji" aria-hidden="true">${escapeHtml(dish.emoji)}</span>
        <div>
          <h3 class="match-title">${escapeHtml(dish.name)}</h3>
          <p class="match-meta">${escapeHtml(dish.cuisine)} · ${escapeHtml(dish.time)} · ${escapeHtml(dish.difficulty)}</p>
        </div>
      </div>
      <p class="match-copy">${escapeHtml(dish.description)}</p>
      <div class="match-facts">
        <p><span class="fact-label">Your picks</span>${picks.map((item) => escapeHtml(item.name)).join(' · ')}</p>
        <p><span class="fact-label">Also needed</span>${alsoText || 'Nothing else — just your picks.'}</p>
      </div>
    </div>
    <div class="match-action-block">
      <button class="btn btn--primary btn--full" type="button" data-select-dish="${escapeHtml(dish.id)}">${dishSelected ? 'Selected — in your window' : 'Select dish and show recipe'} <span aria-hidden="true">→</span></button>
      ${
        alternatives.length
          ? `<div class="alt-matches"><p class="pairings-title">Also matches</p>${alternatives
              .slice(0, 3)
              .map((match) => `<button class="alt-match" type="button" data-select-dish="${escapeHtml(match.dish.id)}"><span class="alt-emoji" aria-hidden="true">${escapeHtml(match.dish.emoji)}</span><span><strong>${escapeHtml(match.dish.name)}</strong><small>${escapeHtml(match.dish.cuisine)} · ${escapeHtml(match.dish.time)}</small></span><span class="alt-arrow" aria-hidden="true">→</span></button>`)
              .join('')}</div>`
          : ''
      }
    </div>`;
}

function truncateLabel(text, maxLength = 16) {
  const value = String(text ?? '');
  return value.length > maxLength ? `${value.slice(0, maxLength - 1).trimEnd()}…` : value;
}

function dishLabelLines(text) {
  const words = String(text ?? '').split(/\s+/).filter(Boolean);
  let first = '';
  let rest = '';
  for (const word of words) {
    if (!first) first = word;
    else if (!rest && `${first} ${word}`.length <= 15) first += ` ${word}`;
    else rest = rest ? `${rest} ${word}` : word;
  }
  return [first, rest].filter(Boolean).map((line) => truncateLabel(line, 16));
}

function applyGraphTransform() {
  const viewport = el.graphStage.querySelector('.graph-viewport');
  if (viewport) viewport.setAttribute('transform', `translate(${graphView.tx.toFixed(1)} ${graphView.ty.toFixed(1)}) scale(${graphView.scale.toFixed(3)})`);
}

function zoomGraph(factor) {
  const maxScale = graphCache.layout?.dense ? 6 : 2.8;
  const next = Math.min(maxScale, Math.max(0.8, graphView.scale * factor));
  if (next === graphView.scale) return;
  const cx = graphView.width / 2;
  const cy = graphView.height / 2;
  const ratio = next / graphView.scale;
  graphView.tx = cx - (cx - graphView.tx) * ratio;
  graphView.ty = cy - (cy - graphView.ty) * ratio;
  graphView.scale = next;
  applyGraphTransform();
}

function resetGraphView() {
  graphView.scale = 1;
  graphView.tx = 0;
  graphView.ty = 0;
  applyGraphTransform();
}

function edgeGeometry(a, b) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy) || 1;
  const ux = dx / dist;
  const uy = dy / dist;
  const x1 = a.x + ux * (a.radius + 2);
  const y1 = a.y + uy * (a.radius + 2);
  const x2 = b.x - ux * (b.radius + 2);
  const y2 = b.y - uy * (b.radius + 2);
  return `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`;
}

function clampNodePosition(node, x, y) {
  const minX = node.radius + NODE_PADDING;
  const maxX = Math.max(minX, graphView.width - node.radius - NODE_PADDING);
  const minY = node.radius + NODE_PADDING;
  const maxY = Math.max(minY, graphView.height - node.radius - NODE_PADDING);
  return { x: Math.min(maxX, Math.max(minX, x)), y: Math.min(maxY, Math.max(minY, y)) };
}

// Move one graph node and redraw its labels and every connected edge.
function moveGraphNode(nodeId, x, y) {
  const layout = graphCache.layout;
  if (!layout) return null;
  const node = layout.nodes.find((item) => item.id === nodeId);
  if (!node) return null;
  const position = clampNodePosition(node, x, y);
  node.x = Math.round(position.x * 10) / 10;
  node.y = Math.round(position.y * 10) / 10;
  const nodeEl = Array.from(el.graphStage.querySelectorAll('[data-node-id]')).find((item) => item.dataset.nodeId === nodeId);
  if (nodeEl) nodeEl.setAttribute('transform', `translate(${node.x} ${node.y})`);
  const labelEl = Array.from(el.graphStage.querySelectorAll('[data-label-node-id]')).find((item) => item.dataset.labelNodeId === nodeId);
  if (labelEl) labelEl.setAttribute('transform', `translate(${node.x} ${node.y})`);
  const byId = new Map(layout.nodes.map((item) => [item.id, item]));
  layout.edges.forEach((edge, index) => {
    if (edge.source !== nodeId && edge.target !== nodeId) return;
    const a = byId.get(edge.source);
    const b = byId.get(edge.target);
    if (!a || !b) return;
    const path = el.graphStage.querySelector(`.gedge[data-edge-index="${index}"]`);
    if (path) path.setAttribute('d', edgeGeometry(a, b));
  });
  return node;
}

function renderGraph() {
  const picks = state.selectedIngredients.map((item) => item.key);
  const pickSet = new Set(picks);
  const selectedDishSet = new Set(state.selectedDishIds);
  const { top } = getMatchState();
  const graph = currentGraph();
  const stageWidth = Math.round(el.graphStage.clientWidth) || 1200;
  const stageHeight = Math.round(el.graphStage.clientHeight) || 720;
  const cacheKey = `${stageWidth}x${stageHeight}|${graph.nodes.map((node) => node.id).join(',')}|${graph.edges.length}`;
  if (!graphCache.layout || graphCache.key !== cacheKey) {
    graphCache.key = cacheKey;
    graphCache.layout = layoutFlavourGraph(graph, stageWidth, stageHeight);
    graphView.scale = 1;
    graphView.tx = 0;
    graphView.ty = 0;
  }
  const layout = graphCache.layout;
  const width = layout.width || stageWidth;
  const height = layout.height || stageHeight;
  graphView.width = width;
  graphView.height = height;
  const dishCount = layout.nodes.filter((node) => node.type === 'dish').length;
  const ingredientCount = layout.nodes.length - dishCount;
  if (el.graphDishCount) el.graphDishCount.textContent = String(dishCount);
  if (el.graphIngredientCount) el.graphIngredientCount.textContent = String(ingredientCount);
  if (el.graphEdgeCount) el.graphEdgeCount.textContent = String(layout.edges.length);

  const bestDishId = top ? top.dish.id : null;
  // Selected dishes highlight themselves and their ingredients; the rest of
  // the graph dims in place. The view (pan and zoom) is not changed.
  const hasFocus = picks.length > 0 || selectedDishSet.size > 0;
  const popularDishIds = hasFocus ? new Set() : new Set(getPopularNow(3).map((entry) => entry.dish.id));
  const popularIngredientKeys = new Set();
  if (popularDishIds.size) {
    for (const edge of layout.edges) {
      if (popularDishIds.has(edge.dishId)) popularIngredientKeys.add(edge.ingredientKey);
    }
  }
  const activeDishes = new Set(selectedDishSet);
  const activeIngredients = new Set(pickSet);
  for (const edge of layout.edges) {
    if (selectedDishSet.has(edge.dishId)) activeIngredients.add(edge.ingredientKey);
  }
  if (bestDishId) {
    activeDishes.add(bestDishId);
    for (const edge of layout.edges) {
      if (edge.dishId === bestDishId) activeIngredients.add(edge.ingredientKey);
    }
  } else if (picks.length > 0) {
    for (const edge of layout.edges) {
      if (pickSet.has(edge.ingredientKey)) activeDishes.add(edge.dishId);
    }
    for (const edge of layout.edges) {
      if (activeDishes.has(edge.dishId)) activeIngredients.add(edge.ingredientKey);
    }
  }

  const positionById = new Map(layout.nodes.map((node) => [node.id, node]));
  const edgesHtml = layout.edges
    .map((edge, index) => {
      const a = positionById.get(edge.source);
      const b = positionById.get(edge.target);
      if (!a || !b) return '';
      const isBest = Boolean(bestDishId) && edge.dishId === bestDishId;
      const isDishSelected = selectedDishSet.has(edge.dishId);
      const touchesPick = pickSet.has(edge.ingredientKey) && (bestDishId ? edge.dishId === bestDishId : activeDishes.has(edge.dishId));
      const active = (hasFocus && (isBest || touchesPick)) || isDishSelected;
      const classes = ['gedge'];
      if (isBest) classes.push('is-best');
      else if (active) classes.push('is-active');
      if (hasFocus && !active) classes.push('is-dim');
      if (!hasFocus && popularDishIds.has(edge.dishId)) classes.push('is-popular');
      return `<path class="${classes.join(' ')}" d="${edgeGeometry(a, b)}" data-edge-index="${index}" data-edge-ingredient="${escapeHtml(edge.ingredientKey)}" data-edge-dish="${escapeHtml(edge.dishId)}"/>`;
    })
    .join('');

  const nodeRank = (node) => {
    if (node.type === 'dish') return node.dishId === bestDishId ? 4 : selectedDishSet.has(node.dishId) ? 3 : activeDishes.has(node.dishId) ? 2 : 1;
    return pickSet.has(node.key) ? 4 : activeIngredients.has(node.key) ? 2 : 0;
  };
  const orderedNodes = [...layout.nodes].sort((a, b) => nodeRank(a) - nodeRank(b));
  const nodeParts = [];
  const labelParts = [];
  for (const node of orderedNodes) {
    const isDish = node.type === 'dish';
    const isSelected = isDish ? selectedDishSet.has(node.dishId) : pickSet.has(node.key);
    const isBest = isDish && node.dishId === bestDishId;
    const isActive = isDish ? activeDishes.has(node.dishId) : activeIngredients.has(node.key);
    const isPopular = !hasFocus && (isDish ? popularDishIds.has(node.dishId) : popularIngredientKeys.has(node.key));
    const classes = ['gnode', isDish ? 'gnode--dish' : 'gnode--ingredient'];
    if (isDish) classes.push(`theme-${node.theme}`);
    if (isActive) classes.push('is-active');
    else if (hasFocus && !isSelected) classes.push('is-dim');
    if (isSelected) classes.push('is-selected');
    if (isBest) classes.push('is-best');
    if (isPopular) classes.push('is-popular');
    const aria = isDish
      ? `${node.label}. Dish. ${isSelected ? 'Selected. Activate to remove from selected dishes.' : 'Activate to select.'} Drag or use arrow keys to move.`
      : `${node.label}. Ingredient. ${isSelected ? 'Selected. Activate to remove.' : 'Activate to add.'} Drag or use arrow keys to move.`;
    const actionAttrs = isDish
      ? `data-select-dish="${escapeHtml(node.dishId)}"`
      : `data-ingredient="${escapeHtml(node.key)}"`;
    const emojiSize = layout.dense ? (isDish ? 30 : 17) : layout.compact ? (isDish ? 19 : 13) : (isDish ? 28 : 17);
    nodeParts.push(`<g class="${classes.join(' ')}" transform="translate(${node.x} ${node.y})" data-graph-node="${isDish ? 'dish' : 'ingredient'}" data-node-id="${escapeHtml(node.id)}" ${actionAttrs} role="button" tabindex="0" aria-label="${escapeHtml(aria)}" aria-pressed="${isSelected}">
        <title>${escapeHtml(node.label)}${isDish ? ' — dish' : ' — ingredient'}</title>
        <circle class="gnode-halo" r="${node.radius + (layout.compact ? 5 : 7)}"/>
        <circle class="gnode-disc" r="${node.radius}"/>
        <text class="gnode-emoji" x="0" y="0" text-anchor="middle" dominant-baseline="central" style="font-size:${emojiSize}px">${escapeHtml(node.emoji)}</text>
      </g>`);

    // A dense graph keeps labels only for the nodes that matter right now.
    if (!layout.dense || isActive || isSelected || isBest || isPopular) {
      const labelY = node.radius + (layout.compact ? 14 : 17) + (isDish ? 2 : 0);
      const labelSvg = isDish
        ? `<text class="gnode-label gnode-label--dish" x="0" y="${labelY}" text-anchor="middle">${dishLabelLines(node.label)
            .map((line, index) => `<tspan x="0" dy="${index === 0 ? '0' : '1.05em'}">${escapeHtml(line)}</tspan>`)
            .join('')}</text>`
        : `<text class="gnode-label" x="0" y="${labelY}" text-anchor="middle">${escapeHtml(truncateLabel(node.label, layout.compact ? 12 : 16))}</text>`;
      const labelClasses = ['glabel', isDish ? 'glabel--dish' : 'glabel--ingredient'];
      if (isActive) labelClasses.push('is-active');
      else if (hasFocus && !isSelected) labelClasses.push('is-dim');
      if (isSelected) labelClasses.push('is-selected');
      if (isBest) labelClasses.push('is-best');
      if (isPopular) labelClasses.push('is-popular');
      labelParts.push(`<g class="${labelClasses.join(' ')}" transform="translate(${node.x} ${node.y})" data-label-node-id="${escapeHtml(node.id)}">${labelSvg}</g>`);
    }
  }

  el.graphStage.classList.toggle('is-compact', layout.compact);
  el.graphStage.classList.toggle('is-dense', Boolean(layout.dense));
  const sourceLabel = graphFromDatabase ? 'the Foodienod database' : 'the built-in sample';
  el.graphStage.innerHTML = `<svg class="graph-svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Graph of ${dishCount} dishes linked to ${ingredientCount} ingredients from ${sourceLabel}">
    <g class="graph-viewport" transform="translate(${graphView.tx.toFixed(1)} ${graphView.ty.toFixed(1)}) scale(${graphView.scale.toFixed(3)})">
      <g class="graph-edges" aria-hidden="true">${edgesHtml}</g>
      <g class="graph-nodes">${nodeParts.join('')}</g>
      <g class="graph-labels" aria-hidden="true">${labelParts.join('')}</g>
    </g>
  </svg>`;
  lastStageWidth = width;
  lastStageHeight = height;
  updateGraphSourceNote();
}

function renderStudio(options = {}) {
  const { focusIngredient = null, focusCustom = false, shouldAnnounce = false } = options;
  renderPicker();
  renderMatchPanel();
  renderGraph();
  renderSelectedDishes();
  if (focusIngredient) {
    const chip = Array.from(el.picker.querySelectorAll('[data-ingredient]')).find((node) => node.dataset.ingredient === focusIngredient);
    focusElement(chip);
  }
  if (focusCustom) focusElement(el.customInput);
  if (shouldAnnounce) announceMatch();
}

function announceMatch() {
  const picks = state.selectedIngredients;
  const { top } = getMatchState();
  if (picks.length < 2) {
    announce(`${pluralize(picks.length, 'ingredient')} selected. Add ${2 - picks.length} more to see a dish.`);
  } else if (top) {
    announce(`${top.dish.name} matches your ingredients.`);
  } else {
    announce(`No recipe uses all ${picks.length} ingredients yet.`);
  }
}

function toggleIngredient(key) {
  const index = state.selectedIngredients.findIndex((item) => item.key === key);
  if (index >= 0) {
    state.selectedIngredients.splice(index, 1);
    clearIngredientError();
    renderStudio({ focusIngredient: key, shouldAnnounce: true });
    refreshRemoteMatches();
    return;
  }
  const ingredient = ingredientFromKey(key);
  if (!ingredient.key || state.selectedIngredients.some((item) => item.key === ingredient.key)) return;
  state.selectedIngredients.push(ingredient);
  clearIngredientError();
  renderStudio({ focusIngredient: ingredient.key, shouldAnnounce: true });
  refreshRemoteMatches();
}

function handleCustomIngredientSubmit(event) {
  event.preventDefault();
  clearIngredientError();
  const raw = el.customInput.value;
  const text = cleanText(raw, 24);
  if (!text) {
    showIngredientError('Type an ingredient first.');
    focusElement(el.customInput);
    return;
  }
  const key = normalizeIngredient(text);
  if (!key) {
    showIngredientError('Use letters or numbers for the ingredient name.');
    focusElement(el.customInput);
    return;
  }
  if (state.selectedIngredients.some((item) => item.key === key)) {
    showIngredientError(`${titleCase(text)} is already on the map.`);
    focusElement(el.customInput);
    return;
  }
  const ingredient = ingredientFromKey(key);
  ingredient.name = getCatalogItem(key)?.name ?? titleCase(text);
  state.selectedIngredients.push(ingredient);
  el.customInput.value = '';
  clearIngredientError();
  renderStudio({ focusCustom: true, shouldAnnounce: true });
  refreshRemoteMatches();
}

function applyPairing(rawKeys) {
  const keys = rawKeys.split('|').filter(Boolean);
  state.selectedIngredients = keys.map((key) => ingredientFromKey(key)).filter((item) => item.key);
  clearIngredientError();
  renderStudio({ shouldAnnounce: true });
  refreshRemoteMatches();
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

let searchRequestSeq = 0;

function closeSearchResults() {
  searchRequestSeq += 1;
  el.searchResults.hidden = true;
  el.searchResults.innerHTML = '';
  delete el.searchResults.dataset.query;
  el.searchInput.setAttribute('aria-expanded', 'false');
}

function dishSearchSubtitle(dish) {
  return [dish.cuisine, dish.time, dish.country]
    .filter((value) => value && value !== 'Not stated')
    .join(' · ');
}

function renderSearchList(results, query) {
  if (results.length === 0) {
    el.searchResults.innerHTML = `<p class="search-empty">No dish matches “${escapeHtml(query)}”. Try “ramen”, “paella”, or “tomato”.</p>`;
  } else {
    el.searchResults.innerHTML = results
      .slice(0, 6)
      .map((dish) => `<button class="search-result" type="button" data-select-dish="${escapeHtml(dish.id)}" data-search-dish="${escapeHtml(dish.id)}">
        <span class="search-result-emoji theme-${escapeHtml(dish.theme)}" aria-hidden="true">${escapeHtml(dish.emoji)}</span>
        <span class="search-result-copy"><strong>${escapeHtml(dish.name)}</strong><small>${escapeHtml(dishSearchSubtitle(dish))}</small></span>
        <span class="search-result-go" aria-hidden="true">${state.selectedDishIds.includes(dish.id) ? 'Selected ✓' : dish.steps.length ? 'Select dish →' : 'Select dish →'}</span>
      </button>`)
      .join('');
  }
  el.searchResults.hidden = false;
  el.searchResults.dataset.query = query;
  el.searchInput.setAttribute('aria-expanded', 'true');
  return results;
}

async function fetchSearchFromDatabase(query, limit = 8) {
  for (const baseUrl of DB_API_URLS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), DB_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(`${baseUrl}/api/search?q=${encodeURIComponent(query)}&limit=${limit}`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      window.clearTimeout(timer);
      if (!response.ok) continue;
      const payload = await response.json();
      if (!payload || !Array.isArray(payload.results)) continue;
      return payload.results;
    } catch {
      window.clearTimeout(timer);
    }
  }
  return null;
}

async function renderSearchResults() {
  const query = cleanText(el.searchInput.value, 80);
  const seq = ++searchRequestSeq;
  if (!query) {
    closeSearchResults();
    return [];
  }
  if (graphSource.status !== 'database') {
    return renderSearchList(searchDishes(allDishes(), query), query);
  }
  const localResults = searchDishes(state.localRecipes, query);
  const rawResults = await fetchSearchFromDatabase(query, 8);
  if (seq !== searchRequestSeq) return [];
  if (rawResults === null) {
    return renderSearchList(searchDishes(allDishes(), query), query);
  }
  const merged = [];
  const seen = new Set();
  for (const dish of localResults) {
    if (merged.length >= 6) break;
    seen.add(dish.id);
    merged.push(dish);
  }
  for (const row of rawResults) {
    const dish = mergeDatabaseDish(row?.dish, merged.length);
    if (!dish) continue;
    databaseSearchDishes.set(dish.id, dish);
    if (merged.length >= 6 || seen.has(dish.id)) continue;
    seen.add(dish.id);
    merged.push(dish);
  }
  return renderSearchList(merged, query);
}

async function handleSearchKeydown(event) {
  if (event.key === 'Escape') {
    closeSearchResults();
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    const query = cleanText(el.searchInput.value, 80);
    if (el.searchResults.hidden || el.searchResults.dataset.query !== query) await renderSearchResults();
    const first = el.searchResults.querySelector('[data-search-dish]');
    if (first) first.click();
    else announce('No dish matches that search.');
    return;
  }
  if (event.key === 'ArrowDown') {
    const query = cleanText(el.searchInput.value, 80);
    if (el.searchResults.hidden || el.searchResults.dataset.query !== query) await renderSearchResults();
    const first = el.searchResults.querySelector('.search-result');
    if (first) {
      event.preventDefault();
      first.focus();
    }
  }
}

function handleSearchResultsKeydown(event) {
  const buttons = Array.from(el.searchResults.querySelectorAll('.search-result'));
  if (!buttons.length) return;
  const index = buttons.indexOf(document.activeElement);
  if (event.key === 'Escape') {
    closeSearchResults();
    focusElement(el.searchInput);
    return;
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const next = (index + step + buttons.length) % buttons.length;
    buttons[next].focus();
  }
}

// ---------------------------------------------------------------------------
// Selected dishes window (replaces the old recipe popup)
// ---------------------------------------------------------------------------

function renderDishDetails(dish) {
  const origin = [dish.country, dish.origin].filter(Boolean).join(' · ');
  const tags =
    Array.isArray(dish.tags) && dish.tags.length
      ? `<div class="post-tags recipe-tags">${dish.tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div>`
      : '';
  const chefLine = dish.chef
    ? `In development with ${dish.chef.name} · ${dish.chef.kitchen} · ${dish.chef.stage}`
    : dish.author
      ? `Shared by ${dish.author}`
      : '';
  const ingredientsHtml = dish.ingredients.length
    ? `<ul class="recipe-ingredients">${dish.ingredients
        .map((item) => `<li><span>${escapeHtml(item.label)}</span><strong>${escapeHtml(item.amount)}</strong></li>`)
        .join('')}</ul>`
    : '<p class="recipe-note">This source gives no ingredient list yet.</p>';
  const stepsHtml = dish.steps.length
    ? `<ol class="recipe-steps">${dish.steps
        .map((step, index) => `<li><span class="step-number">${String(index + 1).padStart(2, '0')}</span><p>${escapeHtml(step)}</p></li>`)
        .join('')}</ol>`
    : '<p class="recipe-note">This source gives no cooking steps yet.</p>';
  const tipHtml = dish.tip ? `<div class="recipe-tip"><span>Chef’s note</span><p>${escapeHtml(dish.tip)}</p></div>` : '';
  return `
    ${origin ? `<p class="recipe-origin">${escapeHtml(origin)}</p>` : ''}
    ${dish.description ? `<p class="recipe-desc">${escapeHtml(dish.description)}</p>` : ''}
    ${chefLine ? `<p class="recipe-chef">${escapeHtml(chefLine)}</p>` : ''}
    ${tags}
    <div class="recipe-columns selected-dish-columns">
      <section class="recipe-col" aria-label="Ingredients">
        <h3>Ingredients</h3>
        ${ingredientsHtml}
        ${tipHtml}
      </section>
      <section class="recipe-col" aria-label="Method">
        <h3>Method</h3>
        ${stepsHtml}
      </section>
    </div>
    ${dish.story ? `<p class="recipe-story">${escapeHtml(dish.story)}</p>` : ''}`;
}

function renderSelectedDishes() {
  if (!el.selectedDishes || !el.selectedDishesList) return;
  const selected = state.selectedDishIds.map((id) => findDish(id)).filter(Boolean);
  el.selectedDishes.hidden = selected.length === 0;
  if (el.selectedDishesCount) el.selectedDishesCount.textContent = String(selected.length);
  if (!selected.length) {
    el.selectedDishesList.innerHTML = '';
    return;
  }
  el.selectedDishesList.innerHTML = selected
    .map((dish) => {
      const expanded = state.expandedDishIds.includes(dish.id);
      const meta = [dish.cuisine, dish.time, dish.difficulty]
        .filter((value) => value && value !== 'Not stated')
        .join(' · ');
      return `<article class="selected-dish" data-selected-dish="${escapeHtml(dish.id)}">
        <div class="selected-dish-head">
          <span class="selected-dish-emoji theme-${escapeHtml(dish.theme)}" aria-hidden="true">${escapeHtml(dish.emoji)}</span>
          <div class="selected-dish-copy">
            <h3>${escapeHtml(dish.name)}</h3>
            <p>${escapeHtml(meta)}</p>
          </div>
        </div>
        <div class="selected-dish-actions">
          <button class="btn btn--ghost btn--small" type="button" data-toggle-dish-details="${escapeHtml(dish.id)}" aria-expanded="${expanded}" aria-controls="selected-dish-details-${escapeHtml(dish.id)}">${expanded ? 'Hide details' : 'Show details'}</button>
          <button class="btn btn--ghost btn--small" type="button" data-remove-dish="${escapeHtml(dish.id)}" aria-label="Remove ${escapeHtml(dish.name)} from selected dishes">Remove</button>
        </div>
        <div class="selected-dish-details" id="selected-dish-details-${escapeHtml(dish.id)}"${expanded ? '' : ' hidden'}>
          ${renderDishDetails(dish)}
        </div>
      </article>`;
    })
    .join('');
  // Re-clamp after the list renders: expanding details changes the height.
  applySelectedDishesPosition();
}

// The Selected dishes window sits over the graph and can be dragged by its
// header (or moved with the arrow keys when the header has focus).
let selectedDishesPosition = null;

function isStackedPanel() {
  return window.matchMedia('(max-width: 760px)').matches;
}

function clampSelectedDishesPosition(left, top) {
  const panel = el.selectedDishes;
  const host = panel?.offsetParent;
  if (!panel || panel.hidden || !host) return null;
  const maxLeft = Math.max(8, host.clientWidth - panel.offsetWidth - 8);
  const maxTop = Math.max(8, host.clientHeight - panel.offsetHeight - 8);
  return {
    left: Math.round(Math.min(maxLeft, Math.max(8, left))),
    top: Math.round(Math.min(maxTop, Math.max(8, top))),
  };
}

function applySelectedDishesPosition() {
  const panel = el.selectedDishes;
  if (!panel) return;
  if (panel.hidden || !selectedDishesPosition || isStackedPanel()) {
    panel.style.left = '';
    panel.style.top = '';
    return;
  }
  const position = clampSelectedDishesPosition(selectedDishesPosition.left, selectedDishesPosition.top);
  if (!position) return;
  selectedDishesPosition = position;
  panel.style.left = `${position.left}px`;
  panel.style.top = `${position.top}px`;
}

// Add a selected dish to the graph so its ingredients can be explored.
function addDishToGraph(dish) {
  if (!dish || !graphFromDatabase) return false;
  if (databaseDishes.some((item) => item.id === dish.id)) return false;
  if (extraGraphDishes.has(dish.id)) return false;
  extraGraphDishes.set(dish.id, dish);
  graphCache.key = '';
  graphCache.layout = null;
  return true;
}

// Clicking a dish toggles it in the selected dishes window and highlights it
// (with its ingredients) in place; the graph view is not zoomed or moved.
function toggleDishSelection(dishId) {
  const dish = findDish(dishId);
  if (!dish) return;
  closeSearchResults();
  const index = state.selectedDishIds.indexOf(dish.id);
  if (index >= 0) {
    state.selectedDishIds.splice(index, 1);
    state.expandedDishIds = state.expandedDishIds.filter((id) => id !== dish.id);
    renderStudio();
    announce(`${dish.name} removed from selected dishes.`);
    return;
  }
  state.selectedDishIds.push(dish.id);
  addDishToGraph(dish);
  renderStudio();
  announce(`${dish.name} selected and highlighted. Use Show details in the selected dishes window to view its recipe.`);
}

function toggleDishDetails(dishId) {
  const expanded = state.expandedDishIds.includes(dishId);
  state.expandedDishIds = expanded
    ? state.expandedDishIds.filter((id) => id !== dishId)
    : [...state.expandedDishIds, dishId];
  renderSelectedDishes();
  if (!expanded) {
    const button = Array.from(el.selectedDishesList.querySelectorAll('[data-toggle-dish-details]')).find(
      (item) => item.dataset.toggleDishDetails === dishId,
    );
    focusElement(button);
  }
}

function clearSelectedDishes() {
  state.selectedDishIds = [];
  state.expandedDishIds = [];
  renderStudio();
  announce('Selected dishes cleared.');
}

// ---------------------------------------------------------------------------
// Chef highlights
// ---------------------------------------------------------------------------

function renderHighlights() {
  el.highlightsGrid.innerHTML = chefHighlights
    .map((highlight, index) => {
      const dish = dishes.find((item) => item.id === highlight.dishId);
      if (!dish) return '';
      const firstName = highlight.name.replace(/^Chef\s+/i, '').split(' ')[0];
      return `<article class="highlight-card ${index === 0 ? 'highlight-card--dark' : ''} theme-${escapeHtml(highlight.theme)}">
        <div class="highlight-art" aria-hidden="true"><span class="highlight-emoji">${escapeHtml(highlight.emoji)}</span></div>
        <div class="highlight-body">
          <p class="eyebrow">${escapeHtml(highlight.period)}</p>
          <h3>${escapeHtml(highlight.name)}</h3>
          <p class="highlight-kitchen">${escapeHtml(highlight.kitchen)}</p>
          <p class="highlight-quote">“${escapeHtml(highlight.quote)}”</p>
          <button class="highlight-link" type="button" data-select-dish="${escapeHtml(dish.id)}">See ${escapeHtml(firstName)}’s dish <span aria-hidden="true">→</span></button>
        </div>
      </article>`;
    })
    .join('');
}

// ---------------------------------------------------------------------------
// Community feed
// ---------------------------------------------------------------------------

function allFeedItems() {
  return [...state.localFeed, ...feedItems];
}

function baseEngagement(item) {
  return item.kind === 'chef' ? (item.backs ?? 0) : (item.likes ?? 0);
}

function getVisibleFeed() {
  if (state.feedTab === 'popular') {
    return [...allFeedItems()]
      .sort((a, b) => {
        const scoreA = baseEngagement(a) + (state.feedSupport.includes(a.id) ? 1 : 0);
        const scoreB = baseEngagement(b) + (state.feedSupport.includes(b.id) ? 1 : 0);
        return scoreB - scoreA;
      })
      .slice(0, 4);
  }
  return [...state.localFeed, ...feedItems].slice(0, 4);
}

function renderFeedCard(item) {
  const dish = findDish(item.dishId);
  if (!dish) return '';
  const isChef = item.kind === 'chef';
  const supported = state.feedSupport.includes(item.id);
  const count = baseEngagement(item) + (supported ? 1 : 0);
  const badge = item.local
    ? (item.recipePost ? 'New recipe' : 'Your note')
    : isChef
      ? 'Chef’s test'
      : item.isNew
        ? 'New'
        : 'Tasting note';
  const fresh = Boolean(item.local || item.isNew || isChef);
  const placeLine = isChef
    ? [item.place || dish.cuisine, item.stage].filter(Boolean).join(' · ')
    : [item.place || dish.cuisine, dish.country].filter(Boolean).join(' · ');
  const tags = item.tags ?? [];
  const tagsHtml = tags.length
    ? `<div class="post-tags feed-tags">${tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('')}</div>`
    : '';
  const supportLabel = supported ? (isChef ? 'Backed' : 'Liked') : (isChef ? 'Back this dish' : 'Like');
  return `<article class="feed-card card" data-feed-id="${escapeHtml(item.id)}" tabindex="-1" aria-labelledby="feed-author-${escapeHtml(item.id)}">
    <span class="feed-badge ${fresh ? 'feed-badge--fresh' : ''}">${escapeHtml(badge)}</span>
    <header class="feed-head">
      <span class="avatar theme-${escapeHtml(item.theme)}" aria-hidden="true">${escapeHtml(item.avatar)}</span>
      <div><h3 id="feed-author-${escapeHtml(item.id)}">${escapeHtml(item.author)}</h3><p>${escapeHtml(item.role)} · ${escapeHtml(item.time)}</p></div>
    </header>
    <button class="feed-dish" type="button" data-select-dish="${escapeHtml(dish.id)}" aria-label="Select ${escapeHtml(dish.name)} to view its recipe">
      <span class="feed-dish-emoji theme-${escapeHtml(dish.theme)}" aria-hidden="true">${escapeHtml(dish.emoji)}</span>
      <span class="feed-dish-copy"><strong>${escapeHtml(dish.name)}</strong><small>${escapeHtml(placeLine)}</small></span>
      <span class="feed-dish-go" aria-hidden="true">Recipe →</span>
    </button>
    <p class="feed-note">${escapeHtml(item.note)}</p>
    ${tagsHtml}
    <footer class="feed-foot">
      <button class="support-btn ${supported ? 'is-active' : ''}" type="button" data-support-feed="${escapeHtml(item.id)}" aria-pressed="${supported}">
        ${ICONS.heart}<span class="support-label">${supportLabel}</span><span class="support-count">${count}</span>
      </button>
      <span class="feed-foot-note">${isChef ? 'Help shape the dish' : 'Tasting note'}</span>
    </footer>
  </article>`;
}

function focusFeedCard(id) {
  const card = Array.from(el.feedGrid.querySelectorAll('.feed-card')).find((node) => node.dataset.feedId === id);
  if (!card) return;
  focusElement(card);
  card.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
}

function renderFeed(focusId = null) {
  const visible = getVisibleFeed();
  el.feedGrid.innerHTML = visible.map(renderFeedCard).filter(Boolean).join('') || '<p class="search-empty">No posts yet. Share the first note.</p>';
  el.feedCount.textContent = pluralize(visible.length, 'post');
  el.feedTabs.querySelectorAll('[data-feed-tab]').forEach((button) => {
    const active = button.dataset.feedTab === state.feedTab;
    button.classList.toggle('is-active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  if (focusId) focusFeedCard(focusId);
}

function handleSupport(button) {
  const id = button.dataset.supportFeed;
  const item = allFeedItems().find((entry) => entry.id === id);
  if (!item) return;
  const isChef = item.kind === 'chef';
  const active = !state.feedSupport.includes(id);
  state.feedSupport = toggleId(state.feedSupport, id);
  writeStorage(KEYS.feedSupport, state.feedSupport);
  button.classList.toggle('is-active', active);
  button.setAttribute('aria-pressed', String(active));
  button.querySelector('.support-label').textContent = active ? (isChef ? 'Backed' : 'Liked') : (isChef ? 'Back this dish' : 'Like');
  button.querySelector('.support-count').textContent = String(baseEngagement(item) + (active ? 1 : 0));
  if (isChef) announce(active ? `You backed ${item.author}’s test dish.` : `You removed your backing from ${item.author}’s dish.`);
  else announce(active ? `You liked ${item.author}’s note.` : `You removed your like from ${item.author}’s note.`);
}

function clearPostError() {
  el.postError.textContent = '';
  el.postError.hidden = true;
  [el.postDish, el.postNote].forEach((field) => field.removeAttribute('aria-invalid'));
}

function showPostError(message, field) {
  el.postError.textContent = message;
  el.postError.hidden = false;
  [el.postDish, el.postNote].forEach((input) => input.removeAttribute('aria-invalid'));
  if (field) {
    field.setAttribute('aria-invalid', 'true');
    focusElement(field);
  }
}

function populateDishSelect() {
  const current = el.postDish.value;
  el.postDish.innerHTML = `<option value="">Choose a dish</option>${allDishes()
    .map((dish) => `<option value="${escapeHtml(dish.id)}">${escapeHtml(dish.name)} — ${escapeHtml(dish.country)}</option>`)
    .join('')}`;
  if (Array.from(el.postDish.options).some((option) => option.value === current)) el.postDish.value = current;
}

function handlePostSubmit(event) {
  event.preventDefault();
  clearPostError();
  const author = cleanText(el.postName.value, LIMITS.name) || 'Guest foodie';
  const dish = findDish(el.postDish.value);
  const note = cleanText(el.postNote.value, LIMITS.note);
  if (!dish) {
    showPostError('Choose a dish first.', el.postDish);
    return;
  }
  if (!note) {
    showPostError('Add a short tasting note before posting.', el.postNote);
    return;
  }
  const id = newId('note');
  const item = {
    id,
    kind: 'foodie',
    author,
    role: 'Foodie',
    avatar: '🍴',
    theme: 'berry',
    dishId: dish.id,
    place: dish.cuisine,
    note,
    tags: [],
    likes: 0,
    time: 'Shared in this browser',
    isNew: true,
    local: true,
    recipePost: false,
  };
  state.localFeed = [item, ...state.localFeed].slice(0, LIMITS.localFeed);
  writeStorage(KEYS.localFeed, state.localFeed);
  el.postForm.reset();
  state.feedTab = 'new';
  renderFeed(id);
  announce('Your tasting note is at the top of the New feed.');
}

// ---------------------------------------------------------------------------
// Local offers
// ---------------------------------------------------------------------------

const AREAS = ['all', ...new Set(localOffers.map((offer) => offer.area))];
const copyTimers = new WeakMap();

function renderAreaFilters() {
  el.areaFilters.innerHTML = AREAS.map((area) => {
    const active = state.activeArea === area;
    return `<button class="area-chip ${active ? 'is-active' : ''}" type="button" data-area="${escapeHtml(area)}" aria-pressed="${active}">${area === 'all' ? 'All areas' : escapeHtml(area)}</button>`;
  }).join('');
}

function offerCardHtml(offer) {
  const saved = state.savedOffers.includes(offer.id);
  return `<article class="offer-card theme-${escapeHtml(offer.theme)}" data-offer-id="${escapeHtml(offer.id)}">
    <div class="offer-top">
      <span class="offer-emoji" aria-hidden="true">${escapeHtml(offer.emoji)}</span>
      <button class="save-btn ${saved ? 'is-saved' : ''}" type="button" data-save-offer="${escapeHtml(offer.id)}" aria-pressed="${saved}">
        ${ICONS.bookmark}<span class="save-label">${saved ? 'Saved' : 'Save offer'}</span>
      </button>
    </div>
    <div class="offer-body">
      <p class="offer-restaurant">${escapeHtml(offer.restaurant)} <span>· ${escapeHtml(offer.kind)} · ${escapeHtml(offer.area)}</span></p>
      <h3>${escapeHtml(offer.title)}</h3>
      <p class="offer-desc">${escapeHtml(offer.description)}</p>
      <p class="offer-terms">${escapeHtml(offer.terms)}</p>
    </div>
    <div class="offer-footer">
      <button class="code-btn" type="button" data-copy-code="${escapeHtml(offer.code)}" data-offer-id="${escapeHtml(offer.id)}" aria-label="Copy promo code ${escapeHtml(offer.code)} from ${escapeHtml(offer.restaurant)}">
        <span class="code-text">${escapeHtml(offer.code)}</span><span class="copy-text">${ICONS.copy}<span>Copy</span></span>
      </button>
      <span class="offer-stamp">Demo offer</span>
    </div>
  </article>`;
}

function renderOffers() {
  const visible = state.activeArea === 'all' ? localOffers : localOffers.filter((offer) => offer.area === state.activeArea);
  el.offersGrid.innerHTML = visible.map(offerCardHtml).join('');
  el.offerSaveCount.textContent = String(state.savedOffers.length);
  renderAreaFilters();
}

function handleSaveOffer(button) {
  const id = button.dataset.saveOffer;
  const offer = localOffers.find((item) => item.id === id);
  if (!offer) return;
  const saved = !state.savedOffers.includes(id);
  state.savedOffers = toggleId(state.savedOffers, id);
  writeStorage(KEYS.savedOffers, state.savedOffers);
  button.classList.toggle('is-saved', saved);
  button.setAttribute('aria-pressed', String(saved));
  button.querySelector('.save-label').textContent = saved ? 'Saved' : 'Save offer';
  el.offerSaveCount.textContent = String(state.savedOffers.length);
  announce(saved ? `Offer from ${offer.restaurant} saved.` : `Offer from ${offer.restaurant} removed from saved.`);
}

async function copyText(text) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to the older copy path.
    }
  }
  const helper = document.createElement('textarea');
  helper.value = text;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.top = '-1000px';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  helper.remove();
  return copied;
}

async function handleCopyCode(button) {
  const code = button.dataset.copyCode;
  const copyLabel = button.querySelector('.copy-text');
  const copied = await copyText(code);
  if (copied) {
    button.classList.remove('is-copy-error');
    button.classList.add('is-copied');
    copyLabel.innerHTML = `${ICONS.check}<span>Copied</span>`;
    announce(`Code ${code} copied.`);
  } else {
    button.classList.remove('is-copied');
    button.classList.add('is-copy-error');
    copyLabel.innerHTML = '<span>Copy failed</span>';
    announce(`Could not copy code ${code}. Select the code and copy it by hand.`);
  }
  const existing = copyTimers.get(button);
  if (existing) window.clearTimeout(existing);
  copyTimers.set(
    button,
    window.setTimeout(() => {
      button.classList.remove('is-copied', 'is-copy-error');
      copyLabel.innerHTML = `${ICONS.copy}<span>Copy</span>`;
      copyTimers.delete(button);
    }, 1800),
  );
}

// ---------------------------------------------------------------------------
// Submit-a-recipe dialog
// ---------------------------------------------------------------------------

function clearSubmitError() {
  el.submitError.textContent = '';
  el.submitError.hidden = true;
  [el.submitName, el.submitCountry, el.submitStory, el.submitIngredients, el.submitSteps].forEach((field) => field.removeAttribute('aria-invalid'));
}

function showSubmitError(message, field) {
  el.submitError.textContent = message;
  el.submitError.hidden = false;
  [el.submitName, el.submitCountry, el.submitStory, el.submitIngredients, el.submitSteps].forEach((input) => input.removeAttribute('aria-invalid'));
  if (field) {
    field.setAttribute('aria-invalid', 'true');
    focusElement(field);
  }
}

function openSubmitDialog() {
  el.submitForm.reset();
  clearSubmitError();
  document.documentElement.classList.add('dialog-open');
  if (typeof el.submitDialog.showModal === 'function') el.submitDialog.showModal();
  else el.submitDialog.setAttribute('open', '');
  window.requestAnimationFrame(() => focusElement(el.submitName));
}

function closeSubmitDialog() {
  if (typeof el.submitDialog.close === 'function') el.submitDialog.close();
  else el.submitDialog.removeAttribute('open');
}

function handleSubmitRecipe(event) {
  event.preventDefault();
  clearSubmitError();
  const name = cleanText(el.submitName.value, 60);
  const country = cleanText(el.submitCountry.value, 40);
  const origin = cleanText(el.submitOrigin.value, 60);
  const story = cleanText(el.submitStory.value, 360);
  const author = cleanText(el.submitAuthor.value, LIMITS.name) || 'A Foodienod cook';
  const ingredients = parseIngredientLines(el.submitIngredients.value);
  const steps = parseStepLines(el.submitSteps.value);
  if (!name) return showSubmitError('Add a dish name.', el.submitName);
  if (!country) return showSubmitError('Add the country the dish comes from.', el.submitCountry);
  if (!story) return showSubmitError('Tell us the story behind the dish.', el.submitStory);
  if (ingredients.length < 2) return showSubmitError('List at least two ingredients, one per line.', el.submitIngredients);
  if (steps.length < 3) return showSubmitError('Add at least three steps, one per line.', el.submitSteps);

  const recipeId = newId('recipe');
  const recipe = {
    id: recipeId,
    name,
    cuisine: country,
    meal: 'Community',
    emoji: '🍲',
    theme: THEMES[state.localRecipes.length % THEMES.length],
    time: '25 min',
    difficulty: 'Easy',
    servings: 2,
    country,
    origin: origin || country,
    description: story,
    story,
    ingredients,
    steps,
    tip: 'A community recipe. Taste as you cook and make it yours.',
    tags: ['Community recipe'],
    author,
  };
  state.localRecipes = [recipe, ...state.localRecipes].slice(0, LIMITS.localRecipes);
  writeStorage(KEYS.localRecipes, state.localRecipes);

  const feedId = newId('feed');
  const feedPost = {
    id: feedId,
    kind: 'foodie',
    author,
    role: 'Foodie · New recipe',
    avatar: '🍲',
    theme: 'berry',
    dishId: recipeId,
    place: 'Community recipe',
    note: cleanText(`Shared a new recipe from ${country}: ${name}. ${story}`, LIMITS.note),
    tags: ['New recipe'],
    likes: 0,
    time: 'Shared in this browser',
    isNew: true,
    local: true,
    recipePost: true,
  };
  state.localFeed = [feedPost, ...state.localFeed].slice(0, LIMITS.localFeed);
  writeStorage(KEYS.localFeed, state.localFeed);

  closeSubmitDialog();
  state.feedTab = 'new';
  populateDishSelect();
  renderFeed();
  renderStudio();
  showSection('community', { scroll: true });
  window.setTimeout(() => focusFeedCard(feedId), 0);
  announce(`${name} was added. It is now in the New feed, search, and ingredient studio.`);
}

// ---------------------------------------------------------------------------
// Section tabs
// ---------------------------------------------------------------------------

function scrollToSection(panel) {
  if (!panel) return;
  const header = document.querySelector('.site-header');
  const offset = (header?.offsetHeight ?? 0) + 8;
  const top = panel.getBoundingClientRect().top + window.scrollY - offset;
  window.scrollTo({ top: Math.max(0, top), behavior: 'auto' });
}

function showSection(section, options = {}) {
  const { updateHash = true, scroll = true, focusTab = false } = options;
  const next = resolveSection(`#${section}`, SECTION_IDS);
  activeSection = next;
  document.querySelectorAll('[data-section-panel]').forEach((panel) => {
    panel.hidden = panel.id !== next;
  });
  document.querySelectorAll('#section-tabs [role="tab"]').forEach((tab) => {
    const on = tab.dataset.sectionTab === next;
    tab.classList.toggle('is-active', on);
    tab.setAttribute('aria-selected', String(on));
    tab.tabIndex = on ? 0 : -1;
    if (on && focusTab) focusElement(tab, { preventScroll: true });
  });
  if (updateHash) {
    const hash = `#${next}`;
    if (window.location.hash !== hash) {
      try {
        window.history.pushState(null, '', hash);
      } catch {
        window.location.hash = hash;
      }
    }
  }
  if (next === 'studio') {
    // Recompute what is popular at the moment the graph is shown again.
    renderMatchPanel();
    renderGraph();
  }
  if (scroll) scrollToSection(document.getElementById(next));
}

// ---------------------------------------------------------------------------
// Event wiring and start-up
// ---------------------------------------------------------------------------

function openRecipeSearch() {
  if (activeSection !== 'studio') showSection('studio', { scroll: true });
  el.searchInput.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
  focusElement(el.searchInput, { preventScroll: true });
  if (cleanText(el.searchInput.value, 80)) renderSearchResults();
}

function bindEvents() {
  el.studioShell.addEventListener('click', (event) => {
    const zoomButton = event.target.closest?.('[data-graph-zoom]');
    if (zoomButton) {
      zoomGraph(zoomButton.dataset.graphZoom === 'in' ? 1.22 : 1 / 1.22);
      return;
    }
    if (event.target.closest?.('[data-graph-reset]')) {
      resetGraphView();
      return;
    }
    const target = event.target.closest?.('[data-ingredient], [data-pairing]');
    if (!target) return;
    if (target.dataset.ingredient) toggleIngredient(target.dataset.ingredient);
    else if (target.dataset.pairing) applyPairing(target.dataset.pairing);
  });

  el.graphStage.addEventListener(
    'click',
    (event) => {
      if (!graphView.suppressClick) return;
      event.preventDefault();
      event.stopPropagation();
    },
    true,
  );
  el.graphStage.addEventListener('keydown', (event) => {
    const node = event.target.closest?.('[data-graph-node]');
    if (!node) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      node.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
      return;
    }
    const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const direction = arrows[event.key];
    if (!direction) return;
    event.preventDefault();
    const stepX = direction[0] * (event.shiftKey ? 3 : 1);
    const stepY = direction[1] * (event.shiftKey ? 3 : 1);
    const current = graphCache.layout?.nodes.find((item) => item.id === node.dataset.nodeId);
    if (current) moveGraphNode(node.dataset.nodeId, current.x + stepX * 12, current.y + stepY * 12);
  });
  el.graphStage.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary) return;
    const node = event.target.closest?.('[data-graph-node]');
    graphView.dragging = true;
    graphView.moved = false;
    graphView.pointerId = event.pointerId;
    graphView.startX = event.clientX;
    graphView.startY = event.clientY;
    graphView.mode = node ? 'node' : 'pan';
    graphView.nodeId = node?.dataset.nodeId ?? null;
    if (node) {
      const current = graphCache.layout?.nodes.find((item) => item.id === graphView.nodeId);
      graphView.originX = current?.x ?? 0;
      graphView.originY = current?.y ?? 0;
    } else {
      graphView.originX = graphView.tx;
      graphView.originY = graphView.ty;
      try {
        el.graphStage.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture can fail if the pointer already ended.
      }
    }
    // Capture starts in pointermove after a drag passes the threshold,
    // so a plain click still lands on the node.
  });
  el.graphStage.addEventListener('pointermove', (event) => {
    if (!graphView.dragging || event.pointerId !== graphView.pointerId) return;
    const dx = event.clientX - graphView.startX;
    const dy = event.clientY - graphView.startY;
    if (!graphView.moved && Math.hypot(dx, dy) > 5) {
      graphView.moved = true;
      el.graphStage.classList.add('is-dragging');
      try {
        el.graphStage.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture can fail if the pointer already ended.
      }
    }
    if (!graphView.moved) return;
    // View box coordinates can differ from screen pixels on the dense graph.
    const perPixel = graphView.width / (el.graphStage.clientWidth || 1);
    if (graphView.mode === 'node' && graphView.nodeId) {
      const scale = graphView.scale || 1;
      moveGraphNode(
        graphView.nodeId,
        graphView.originX + (dx * perPixel) / scale,
        graphView.originY + (dy * perPixel) / scale,
      );
      return;
    }
    graphView.tx = graphView.originX + dx * perPixel;
    graphView.ty = graphView.originY + dy * perPixel;
    applyGraphTransform();
  });
  const endGraphDrag = (event) => {
    if (!graphView.dragging || (event && event.pointerId !== graphView.pointerId)) return;
    const wasMoved = graphView.moved;
    graphView.dragging = false;
    graphView.moved = false;
    graphView.pointerId = null;
    graphView.mode = 'pan';
    graphView.nodeId = null;
    el.graphStage.classList.remove('is-dragging');
    if (wasMoved) {
      graphView.suppressClick = true;
      window.setTimeout(() => {
        graphView.suppressClick = false;
      }, 160);
    }
  };
  el.graphStage.addEventListener('pointerup', endGraphDrag);
  el.graphStage.addEventListener('pointercancel', endGraphDrag);

  const moveSelectedDishesBy = (dx, dy) => {
    const panel = el.selectedDishes;
    const host = panel?.offsetParent;
    if (!panel || panel.hidden || !host || isStackedPanel()) return;
    const panelRect = panel.getBoundingClientRect();
    const hostRect = host.getBoundingClientRect();
    const base = selectedDishesPosition ?? {
      left: panelRect.left - hostRect.left,
      top: panelRect.top - hostRect.top,
    };
    selectedDishesPosition = { left: base.left + dx, top: base.top + dy };
    applySelectedDishesPosition();
  };
  if (el.selectedDishesHead) {
    let panelDrag = null;
    el.selectedDishesHead.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || !event.isPrimary) return;
      if (event.target.closest?.('button, a, input')) return;
      const panel = el.selectedDishes;
      const host = panel?.offsetParent;
      if (!panel || panel.hidden || !host || isStackedPanel()) return;
      const panelRect = panel.getBoundingClientRect();
      const hostRect = host.getBoundingClientRect();
      panelDrag = {
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        left: panelRect.left - hostRect.left,
        top: panelRect.top - hostRect.top,
        moved: false,
      };
      try {
        el.selectedDishesHead.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture can fail if the pointer already ended.
      }
    });
    el.selectedDishesHead.addEventListener('pointermove', (event) => {
      if (!panelDrag || event.pointerId !== panelDrag.pointerId) return;
      const dx = event.clientX - panelDrag.startX;
      const dy = event.clientY - panelDrag.startY;
      if (!panelDrag.moved && Math.hypot(dx, dy) < 3) return;
      if (!panelDrag.moved) {
        panelDrag.moved = true;
        el.selectedDishesHead.classList.add('is-dragging');
      }
      event.preventDefault();
      selectedDishesPosition = { left: panelDrag.left + dx, top: panelDrag.top + dy };
      applySelectedDishesPosition();
    });
    const endPanelDrag = (event) => {
      if (!panelDrag || (event && event.pointerId !== panelDrag.pointerId)) return;
      panelDrag = null;
      el.selectedDishesHead.classList.remove('is-dragging');
    };
    el.selectedDishesHead.addEventListener('pointerup', endPanelDrag);
    el.selectedDishesHead.addEventListener('pointercancel', endPanelDrag);
    el.selectedDishesHead.addEventListener('keydown', (event) => {
      if (event.target.closest?.('button')) return;
      const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
      const direction = arrows[event.key];
      if (!direction) return;
      event.preventDefault();
      const step = event.shiftKey ? 48 : 16;
      moveSelectedDishesBy(direction[0] * step, direction[1] * step);
    });
    window.addEventListener('resize', applySelectedDishesPosition);
  }
  el.sectionTabs.addEventListener('keydown', (event) => {
    const tab = event.target.closest?.('[role="tab"]');
    if (!tab) return;
    const tabs = Array.from(el.sectionTabs.querySelectorAll('[role="tab"]'));
    const index = tabs.indexOf(tab);
    let nextIndex = null;
    if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIndex = 0;
    else if (event.key === 'End') nextIndex = tabs.length - 1;
    if (nextIndex === null) return;
    event.preventDefault();
    showSection(tabs[nextIndex].dataset.sectionTab, { focusTab: true, scroll: true });
  });
  window.addEventListener('popstate', syncSectionFromLocation);
  window.addEventListener('hashchange', syncSectionFromLocation);
  el.customForm.addEventListener('submit', handleCustomIngredientSubmit);
  el.customInput.addEventListener('input', () => {
    if (!el.ingredientError.hidden) clearIngredientError();
  });
  el.ingredientFilter?.addEventListener('input', () => {
    state.ingredientFilter = el.ingredientFilter.value;
    renderPicker();
  });

  el.searchInput.addEventListener('input', renderSearchResults);
  el.searchInput.addEventListener('focus', () => {
    if (cleanText(el.searchInput.value, 80)) renderSearchResults();
  });
  el.searchInput.addEventListener('keydown', handleSearchKeydown);
  el.searchResults.addEventListener('keydown', handleSearchResultsKeydown);
  document.querySelectorAll('[data-search-suggestion]').forEach((button) => {
    button.addEventListener('click', () => {
      el.searchInput.value = button.dataset.searchSuggestion;
      renderSearchResults();
      focusElement(el.searchInput);
      el.searchInput.setSelectionRange(el.searchInput.value.length, el.searchInput.value.length);
    });
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
    if (el.submitDialog.open) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    openRecipeSearch();
  });

  el.feedTabs.addEventListener('click', (event) => {
    const tab = event.target.closest?.('[data-feed-tab]');
    if (!tab || tab.dataset.feedTab === state.feedTab) return;
    state.feedTab = tab.dataset.feedTab;
    renderFeed();
  });
  el.feedGrid.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-support-feed]');
    if (button) handleSupport(button);
  });
  el.postForm.addEventListener('submit', handlePostSubmit);
  [el.postName, el.postDish, el.postNote].forEach((field) => {
    field.addEventListener('input', clearPostError);
    field.addEventListener('change', clearPostError);
  });

  el.areaFilters.addEventListener('click', (event) => {
    const button = event.target.closest?.('[data-area]');
    if (!button || button.dataset.area === state.activeArea) return;
    state.activeArea = button.dataset.area;
    renderOffers();
  });
  el.offersGrid.addEventListener('click', (event) => {
    const target = event.target.closest?.('[data-save-offer], [data-copy-code]');
    if (!target) return;
    if (target.dataset.saveOffer) handleSaveOffer(target);
    else if (target.dataset.copyCode) handleCopyCode(target);
  });

  document.querySelectorAll('[data-close-submit]').forEach((button) => button.addEventListener('click', closeSubmitDialog));
  el.submitDialog.addEventListener('click', (event) => {
    if (event.target === el.submitDialog) closeSubmitDialog();
  });
  el.submitDialog.addEventListener('close', () => {
    document.documentElement.classList.remove('dialog-open');
  });
  el.submitForm.addEventListener('submit', handleSubmitRecipe);
  [el.submitName, el.submitCountry, el.submitStory, el.submitIngredients, el.submitSteps].forEach((field) => {
    field.addEventListener('input', () => {
      if (!el.submitError.hidden) clearSubmitError();
    });
  });

  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const sectionTab = target.closest('[data-section-tab]');
    if (sectionTab) {
      event.preventDefault();
      showSection(sectionTab.dataset.sectionTab, { scroll: true });
      return;
    }
    if (target.closest('[data-open-submit]')) {
      openSubmitDialog();
      return;
    }
    const dishTrigger = target.closest('[data-select-dish]');
    if (dishTrigger) {
      toggleDishSelection(dishTrigger.dataset.selectDish);
      return;
    }
    const detailsTrigger = target.closest('[data-toggle-dish-details]');
    if (detailsTrigger) {
      toggleDishDetails(detailsTrigger.dataset.toggleDishDetails);
      return;
    }
    const removeTrigger = target.closest('[data-remove-dish]');
    if (removeTrigger) {
      toggleDishSelection(removeTrigger.dataset.removeDish);
      return;
    }
    if (target.closest('[data-clear-dishes]')) {
      clearSelectedDishes();
      return;
    }
    if (!el.searchBox.contains(target)) closeSearchResults();
  });
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (!['http:', 'https:'].includes(window.location.protocol)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

function syncSectionFromLocation() {
  showSection(resolveSection(window.location.hash), { updateHash: false, scroll: true });
}

async function fetchGraphPayload() {
  for (const baseUrl of DB_API_URLS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), DB_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(`${baseUrl}/api/graph?limit=${GRAPH_DISH_LIMIT}`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      window.clearTimeout(timer);
      if (!response.ok) continue;
      const payload = await response.json();
      if (
        !payload ||
        !Array.isArray(payload.dishes) ||
        payload.dishes.length === 0 ||
        !Array.isArray(payload.graph?.nodes) ||
        !Array.isArray(payload.graph?.edges)
      ) {
        continue;
      }
      return { baseUrl, payload };
    } catch {
      window.clearTimeout(timer);
    }
  }
  return null;
}

async function fetchIngredientsFromDatabase() {
  for (const baseUrl of DB_API_URLS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), DB_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(`${baseUrl}/api/ingredients`, {
        signal: controller.signal,
        cache: 'no-store',
      });
      window.clearTimeout(timer);
      if (!response.ok) continue;
      const payload = await response.json();
      if (!payload || !Array.isArray(payload.ingredients) || payload.ingredients.length === 0) continue;
      return payload.ingredients;
    } catch {
      window.clearTimeout(timer);
    }
  }
  return null;
}

async function loadGraphFromDatabase() {
  graphSource.status = 'loading';
  updateGraphSourceNote();
  const [result, ingredientRows] = await Promise.all([fetchGraphPayload(), fetchIngredientsFromDatabase()]);
  if (result) {
    const merged = result.payload.dishes.map(mergeDatabaseDish).filter(Boolean);
    if (merged.length > 0) {
      databaseDishes = merged;
      const ingredientSource = ingredientRows ?? (Array.isArray(result.payload.ingredients) ? result.payload.ingredients : []);
      databaseIngredients = new Map(
        ingredientSource
          .filter((item) => item && typeof item.key === 'string')
          .map((item) => [normalizeIngredient(item.key), item]),
      );
      graphFromDatabase = {
        nodes: result.payload.graph.nodes,
        edges: result.payload.graph.edges,
      };
      graphSource.status = 'database';
      graphSource.meta = result.payload.meta ?? null;
      graphSource.via = result.baseUrl;
      graphCache.key = '';
      graphCache.layout = null;
      graphView.scale = 1;
      graphView.tx = 0;
      graphView.ty = 0;
      populateDishSelect();
      renderFeed();
      renderStudio();
      return;
    }
  }
  databaseDishes = [];
  databaseIngredients = new Map();
  databaseSearchDishes = new Map();
  extraGraphDishes = new Map();
  graphFromDatabase = null;
  graphSource.status = 'offline';
  graphSource.meta = null;
  graphCache.key = '';
  graphCache.layout = null;
  renderStudio();
}

function start() {
  bindEvents();
  renderHighlights();
  populateDishSelect();
  renderFeed();
  renderOffers();
  renderStudio();
  loadGraphFromDatabase();
  const initialSection = resolveSection(window.location.hash);
  showSection(initialSection, { updateHash: false, scroll: initialSection !== 'studio' });
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      const width = el.graphStage.clientWidth;
      const height = el.graphStage.clientHeight;
      if (!width || !height || (width === lastStageWidth && height === lastStageHeight)) return;
      renderGraph();
    }).observe(el.graphStage);
  }
  window.addEventListener('resize', () => {
    const width = el.graphStage.clientWidth;
    const height = el.graphStage.clientHeight;
    if (width && height && (width !== lastStageWidth || height !== lastStageHeight)) renderGraph();
  });
  registerServiceWorker();
}

start();
