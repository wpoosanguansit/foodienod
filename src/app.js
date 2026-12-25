import {
  chefHighlights,
  dishes,
  feedItems,
  ingredientCatalog,
  localOffers,
  starterPairings,
} from './data.js';
import {
  cleanText,
  findDishMatches,
  normalizeIngredient,
  parseIngredientLines,
  parseStepLines,
  pluralize,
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
  ingredients: 3,
  name: 30,
  note: 240,
  localRecipes: 12,
  localFeed: 20,
};

const THEMES = ['saffron', 'tomato', 'olive', 'plum', 'ocean', 'cocoa', 'berry'];

const ICONS = {
  heart: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>',
  bookmark: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>',
  copy: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>',
  check: '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
};

const el = {
  studioShell: document.getElementById('studio-shell'),
  picker: document.getElementById('ingredient-picker'),
  ingredientCount: document.getElementById('ingredient-count'),
  customForm: document.getElementById('custom-ingredient-form'),
  customInput: document.getElementById('custom-ingredient'),
  addIngredientBtn: document.getElementById('add-ingredient-btn'),
  limitNote: document.getElementById('ingredient-limit-note'),
  ingredientError: document.getElementById('ingredient-error'),
  graphStage: document.getElementById('graph-stage'),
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
  recipeDialog: document.getElementById('recipe-dialog'),
  recipeHero: document.getElementById('recipe-hero'),
  recipeEmoji: document.getElementById('recipe-emoji'),
  recipeEyebrow: document.getElementById('recipe-eyebrow'),
  recipeTitle: document.getElementById('recipe-title'),
  recipeMeta: document.getElementById('recipe-meta'),
  recipeOrigin: document.getElementById('recipe-origin'),
  recipeDescription: document.getElementById('recipe-description'),
  recipeChef: document.getElementById('recipe-chef'),
  recipeTags: document.getElementById('recipe-tags'),
  recipeIngredients: document.getElementById('recipe-ingredients'),
  recipeSteps: document.getElementById('recipe-steps'),
  recipeTip: document.getElementById('recipe-tip'),
  recipeStory: document.getElementById('recipe-story'),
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
    preferredDishId: null,
    feedTab: 'popular',
    activeArea: 'all',
  };
}

const state = loadState();
let currentGraph = { mode: 'empty', picks: [], dish: null };
let lastRecipeTrigger = null;
let lastRecipeSource = 'page';

function allDishes() {
  return [...state.localRecipes, ...dishes];
}

function findDish(id) {
  return allDishes().find((dish) => dish.id === id) ?? null;
}

function getCatalogItem(key) {
  return ingredientCatalog.find((item) => item.key === key) ?? null;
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

function getMatchState() {
  const picks = state.selectedIngredients;
  const matches = findDishMatches(allDishes(), picks.map((item) => item.key));
  let top = matches[0] ?? null;
  if (state.preferredDishId) {
    top = matches.find((match) => match.dish.id === state.preferredDishId) ?? top;
  }
  return { matches, top, alternatives: matches.filter((match) => match.dish.id !== top?.dish.id) };
}

function renderPicker() {
  const featured = ingredientCatalog.filter((item) => item.featured);
  const selectedKeys = new Set(state.selectedIngredients.map((item) => item.key));
  const items = featured.map((item) => ({
    key: item.key,
    name: item.name,
    emoji: item.emoji,
    selected: selectedKeys.has(item.key),
  }));
  for (const pick of state.selectedIngredients) {
    if (!items.some((item) => item.key === pick.key)) {
      items.push({ key: pick.key, name: pick.name, emoji: pick.emoji, selected: true });
    }
  }
  const atLimit = state.selectedIngredients.length >= LIMITS.ingredients;
  el.picker.innerHTML = items
    .map((item) => {
      const disabled = atLimit && !item.selected;
      return `<button class="chip ${item.selected ? 'is-selected' : ''}" type="button" data-ingredient="${escapeHtml(item.key)}" aria-pressed="${item.selected}" ${disabled ? 'disabled' : ''}>
        <span class="chip-emoji" aria-hidden="true">${escapeHtml(item.emoji)}</span><span>${escapeHtml(item.name)}</span>${item.selected ? '<span class="chip-x" aria-hidden="true">×</span>' : ''}
      </button>`;
    })
    .join('');
  el.ingredientCount.textContent = `${state.selectedIngredients.length} / ${LIMITS.ingredients}`;
  el.customInput.disabled = atLimit;
  el.addIngredientBtn.disabled = atLimit;
  el.limitNote.hidden = !atLimit;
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
    el.matchPanel.innerHTML = `
      <p class="eyebrow">Start here</p>
      <h3 class="match-title">What are you craving?</h3>
      <p class="match-copy">Pick two ingredients and we will link them to a dish. Add a third to sharpen the match.</p>
      ${pairingButtons('Or try a pairing')}`;
    return;
  }

  if (picks.length === 1) {
    el.matchPanel.innerHTML = `
      <p class="eyebrow">One more to go</p>
      <h3 class="match-title">Pair ${escapeHtml(picks[0].name)} with something.</h3>
      <p class="match-copy">A dish needs at least two ingredients. Add one more and the map will link them.</p>
      ${pairingButtons('Need an idea?')}`;
    return;
  }

  if (!top) {
    el.matchPanel.innerHTML = `
      <p class="eyebrow">No dish yet</p>
      <h3 class="match-title">Nothing uses all of those picks yet.</h3>
      <p class="match-copy">Remove one ingredient, or try a pairing that already has a recipe.</p>
      ${pairingButtons('Try a pairing')}`;
    return;
  }

  const dish = top.dish;
  const alsoNeed = top.missing;
  const alsoText = alsoNeed
    .slice(0, 4)
    .map((item) => escapeHtml(item.label))
    .join(', ') + (alsoNeed.length > 4 ? ` +${alsoNeed.length - 4} more` : '');

  el.matchPanel.innerHTML = `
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
    <button class="btn btn--primary btn--full" type="button" data-open-recipe="${escapeHtml(dish.id)}">View recipe &amp; steps <span aria-hidden="true">→</span></button>
    ${
      alternatives.length
        ? `<div class="alt-matches"><p class="pairings-title">Also matches</p>${alternatives
            .slice(0, 3)
            .map((match) => `<button class="alt-match" type="button" data-choose-dish="${escapeHtml(match.dish.id)}"><span class="alt-emoji" aria-hidden="true">${escapeHtml(match.dish.emoji)}</span><span><strong>${escapeHtml(match.dish.name)}</strong><small>${escapeHtml(match.dish.cuisine)} · ${escapeHtml(match.dish.time)}</small></span><span class="alt-arrow" aria-hidden="true">→</span></button>`)
            .join('')}</div>`
        : ''
    }`;
}

function ingredientNodeHtml(pick, index) {
  return `<span class="graph-node graph-ingredient" data-graph-ingredient="${index}" title="${escapeHtml(pick.name)}"><span class="graph-node-emoji" aria-hidden="true">${escapeHtml(pick.emoji)}</span><span class="graph-node-label">${escapeHtml(pick.name)}</span></span>`;
}

function renderGraph() {
  const picks = state.selectedIngredients;
  const { top } = getMatchState();
  if (picks.length === 0) {
    currentGraph = { mode: 'empty', picks: [], dish: null };
    el.graphStage.innerHTML = `
      <div class="graph-empty">
        <span class="graph-empty-orbit" aria-hidden="true"><i></i><i></i><i></i></span>
        <p>Your flavour map starts here.</p>
        <span>Pick two ingredients above to see a dish take shape.</span>
      </div>`;
    return;
  }
  if (picks.length === 1) {
    currentGraph = { mode: 'single', picks, dish: null };
    el.graphStage.innerHTML = `
      <svg class="graph-lines" aria-hidden="true"></svg>
      ${ingredientNodeHtml(picks[0], 0)}
      <div class="graph-hint"><strong>One more ingredient</strong><span>Add a second to link a dish.</span></div>`;
    drawGraph();
    return;
  }

  const dishNode = top
    ? `<button class="graph-dish theme-${escapeHtml(top.dish.theme)}" type="button" data-open-recipe="${escapeHtml(top.dish.id)}" aria-label="View recipe for ${escapeHtml(top.dish.name)}">
        <span class="graph-dish-emoji" aria-hidden="true">${escapeHtml(top.dish.emoji)}</span>
        <span class="graph-dish-copy"><small>Best match</small><strong>${escapeHtml(top.dish.name)}</strong><span>View recipe →</span></span>
      </button>`
    : '<div class="graph-no-match"><strong>No dish yet</strong><span>Try another pairing</span></div>';

  currentGraph = { mode: 'multi', picks, dish: top ? top.dish : null };
  el.graphStage.innerHTML = `
    <svg class="graph-lines" aria-hidden="true"></svg>
    ${picks.map((pick, index) => ingredientNodeHtml(pick, index)).join('')}
    ${dishNode}`;
  drawGraph();
}

function setCenter(node, x, y) {
  node.style.left = `${Math.round(x)}px`;
  node.style.top = `${Math.round(y)}px`;
}

function curvePath(x1, y1, x2, y2) {
  const midX = x1 + (x2 - x1) * 0.5;
  return `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
}

function drawGraph() {
  const { mode, picks, dish } = currentGraph;
  if (mode === 'empty') return;
  const stage = el.graphStage;
  const width = stage.clientWidth;
  const height = stage.clientHeight;
  if (width < 20 || height < 20) return;
  const nodes = Array.from(stage.querySelectorAll('.graph-ingredient'));
  const dishEl = stage.querySelector('.graph-dish, .graph-no-match');
  const hintEl = stage.querySelector('.graph-hint');
  const svg = stage.querySelector('.graph-lines');
  if (mode === 'single') {
    if (!nodes.length) return;
    const wide = width >= 560;
    const nodePos = wide ? { x: width * 0.27, y: height * 0.5 } : { x: width * 0.5, y: height * 0.3 };
    setCenter(nodes[0], nodePos.x, nodePos.y);
    if (hintEl) {
      setCenter(hintEl, wide ? width * 0.68 : width * 0.5, wide ? height * 0.5 : height * 0.68);
    }
    return;
  }

  const wide = width >= 560;
  const positions = [];
  let dishPos;
  if (wide) {
    const ix = width * 0.25;
    const ys = picks.length === 2 ? [height * 0.32, height * 0.68] : [height * 0.2, height * 0.5, height * 0.8];
    picks.forEach((_, index) => positions.push({ x: ix, y: ys[index] }));
    dishPos = { x: width * 0.75, y: height * 0.5 };
  } else {
    const iy = 64;
    const xs = picks.length === 2 ? [width * 0.3, width * 0.7] : [width * 0.18, width * 0.5, width * 0.82];
    picks.forEach((_, index) => positions.push({ x: xs[index], y: iy }));
    dishPos = { x: width * 0.5, y: height * 0.72 };
  }
  nodes.forEach((node, index) => {
    if (positions[index]) setCenter(node, positions[index].x, positions[index].y);
  });
  if (dishEl) setCenter(dishEl, dishPos.x, dishPos.y);
  if (!svg) return;
  const paths = [];
  for (let i = 0; i < positions.length - 1; i += 1) {
    const a = positions[i];
    const b = positions[i + 1];
    paths.push(`<path class="graph-edge--pair" d="M ${a.x} ${a.y} L ${b.x} ${b.y}"/>`);
  }
  if (dish) {
    for (const point of positions) {
      paths.push(`<path class="graph-edge--dish" d="${curvePath(point.x, point.y, dishPos.x, dishPos.y)}"/>`);
    }
  }
  svg.innerHTML = paths.join('');
}

function renderStudio(options = {}) {
  const { focusIngredient = null, focusCustom = false, focusRecipeButton = false, shouldAnnounce = false } = options;
  renderPicker();
  renderMatchPanel();
  renderGraph();
  if (focusIngredient) {
    const chip = Array.from(el.picker.querySelectorAll('[data-ingredient]')).find((node) => node.dataset.ingredient === focusIngredient);
    focusElement(chip);
  }
  if (focusCustom && !el.customInput.disabled) focusElement(el.customInput);
  if (focusRecipeButton) focusElement(el.matchPanel.querySelector('[data-open-recipe]'));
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
    state.preferredDishId = null;
    clearIngredientError();
    renderStudio({ focusIngredient: key, shouldAnnounce: true });
    return;
  }
  if (state.selectedIngredients.length >= LIMITS.ingredients) {
    showIngredientError('Three ingredients is the limit. Remove one first.');
    return;
  }
  const ingredient = ingredientFromKey(key);
  if (!ingredient.key || state.selectedIngredients.some((item) => item.key === ingredient.key)) return;
  state.selectedIngredients.push(ingredient);
  state.preferredDishId = null;
  clearIngredientError();
  renderStudio({ focusIngredient: ingredient.key, shouldAnnounce: true });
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
  if (state.selectedIngredients.length >= LIMITS.ingredients) {
    showIngredientError('Three ingredients is the limit. Remove one first.');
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
  state.preferredDishId = null;
  el.customInput.value = '';
  clearIngredientError();
  const atLimit = state.selectedIngredients.length >= LIMITS.ingredients;
  renderStudio({ focusIngredient: atLimit ? ingredient.key : null, focusCustom: !atLimit, shouldAnnounce: true });
}

function applyPairing(rawKeys) {
  const keys = rawKeys.split('|').filter(Boolean);
  state.selectedIngredients = keys.map((key) => ingredientFromKey(key)).filter((item) => item.key).slice(0, LIMITS.ingredients);
  state.preferredDishId = null;
  clearIngredientError();
  renderStudio({ shouldAnnounce: true });
}

function chooseDish(dishId) {
  const { matches } = getMatchState();
  if (!matches.some((match) => match.dish.id === dishId)) return;
  state.preferredDishId = dishId;
  renderStudio({ shouldAnnounce: true, focusRecipeButton: true });
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

function closeSearchResults() {
  el.searchResults.hidden = true;
  el.searchResults.innerHTML = '';
  el.searchInput.setAttribute('aria-expanded', 'false');
}

function renderSearchResults() {
  const query = cleanText(el.searchInput.value, 80);
  if (!query) {
    closeSearchResults();
    return [];
  }
  const results = searchDishes(allDishes(), query);
  if (results.length === 0) {
    el.searchResults.innerHTML = `<p class="search-empty">No dish matches “${escapeHtml(query)}”. Try “ramen”, “peach”, or “tomato”.</p>`;
  } else {
    el.searchResults.innerHTML = results
      .slice(0, 6)
      .map((dish) => `<button class="search-result" type="button" data-open-recipe="${escapeHtml(dish.id)}" data-search-dish="${escapeHtml(dish.id)}">
        <span class="search-result-emoji theme-${escapeHtml(dish.theme)}" aria-hidden="true">${escapeHtml(dish.emoji)}</span>
        <span class="search-result-copy"><strong>${escapeHtml(dish.name)}</strong><small>${escapeHtml(dish.cuisine)} · ${escapeHtml(dish.time)} · ${escapeHtml(dish.country)}</small></span>
        <span class="search-result-go" aria-hidden="true">Open recipe →</span>
      </button>`)
      .join('');
  }
  el.searchResults.hidden = false;
  el.searchInput.setAttribute('aria-expanded', 'true');
  return results;
}

function handleSearchKeydown(event) {
  if (event.key === 'Escape') {
    closeSearchResults();
    return;
  }
  if (event.key === 'Enter') {
    event.preventDefault();
    const first = el.searchResults.querySelector('[data-search-dish]') ?? (renderSearchResults(), el.searchResults.querySelector('[data-search-dish]'));
    if (first) first.click();
    else announce('No dish matches that search.');
    return;
  }
  if (event.key === 'ArrowDown') {
    if (el.searchResults.hidden) renderSearchResults();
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
// Recipe dialog
// ---------------------------------------------------------------------------

function openRecipe(dishId, trigger = null, source = 'page') {
  const dish = findDish(dishId);
  if (!dish) return;
  lastRecipeTrigger = trigger;
  lastRecipeSource = source;
  closeSearchResults();
  el.recipeHero.className = `recipe-hero theme-${dish.theme}`;
  el.recipeEmoji.textContent = dish.emoji;
  el.recipeEyebrow.textContent = `${dish.cuisine} · ${dish.meal}`;
  el.recipeTitle.textContent = dish.name;
  el.recipeMeta.textContent = `${dish.time} · ${dish.difficulty} · Serves ${dish.servings}`;
  el.recipeOrigin.textContent = [dish.country, dish.origin].filter(Boolean).join(' · ');
  el.recipeOrigin.hidden = !el.recipeOrigin.textContent;
  el.recipeDescription.textContent = dish.description ?? '';
  if (dish.chef) {
    el.recipeChef.hidden = false;
    el.recipeChef.textContent = `In development with ${dish.chef.name} · ${dish.chef.kitchen} · ${dish.chef.stage}`;
  } else if (dish.author) {
    el.recipeChef.hidden = false;
    el.recipeChef.textContent = `Shared by ${dish.author}`;
  } else {
    el.recipeChef.hidden = true;
    el.recipeChef.textContent = '';
  }
  const tags = dish.tags ?? [];
  el.recipeTags.hidden = tags.length === 0;
  el.recipeTags.innerHTML = tags.map((tag) => `<span class="tag">${escapeHtml(tag)}</span>`).join('');
  el.recipeIngredients.innerHTML = dish.ingredients
    .map((item) => `<li><span>${escapeHtml(item.label)}</span><strong>${escapeHtml(item.amount)}</strong></li>`)
    .join('');
  el.recipeSteps.innerHTML = dish.steps
    .map((step, index) => `<li><span class="step-number">${String(index + 1).padStart(2, '0')}</span><p>${escapeHtml(step)}</p></li>`)
    .join('');
  el.recipeTip.hidden = !dish.tip;
  el.recipeTip.innerHTML = dish.tip ? `<span>Chef’s note</span><p>${escapeHtml(dish.tip)}</p>` : '';
  el.recipeStory.textContent = dish.story ?? '';
  el.recipeStory.hidden = !dish.story;
  document.documentElement.classList.add('dialog-open');
  if (typeof el.recipeDialog.showModal === 'function') el.recipeDialog.showModal();
  else el.recipeDialog.setAttribute('open', '');
  el.recipeDialog.scrollTop = 0;
}

function closeRecipeDialog() {
  if (typeof el.recipeDialog.close === 'function') el.recipeDialog.close();
  else el.recipeDialog.removeAttribute('open');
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
          <button class="highlight-link" type="button" data-open-recipe="${escapeHtml(dish.id)}">See ${escapeHtml(firstName)}’s dish <span aria-hidden="true">→</span></button>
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
    <button class="feed-dish" type="button" data-open-recipe="${escapeHtml(dish.id)}" aria-label="Open recipe for ${escapeHtml(dish.name)}">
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
  window.setTimeout(() => focusFeedCard(feedId), 0);
  announce(`${name} was added. It is now in the New feed, search, and ingredient studio.`);
}

// ---------------------------------------------------------------------------
// Event wiring and start-up
// ---------------------------------------------------------------------------

function bindEvents() {
  el.studioShell.addEventListener('click', (event) => {
    const target = event.target.closest?.('[data-ingredient], [data-pairing], [data-choose-dish]');
    if (!target) return;
    if (target.dataset.ingredient) toggleIngredient(target.dataset.ingredient);
    else if (target.dataset.pairing) applyPairing(target.dataset.pairing);
    else if (target.dataset.chooseDish) chooseDish(target.dataset.chooseDish);
  });
  el.customForm.addEventListener('submit', handleCustomIngredientSubmit);
  el.customInput.addEventListener('input', () => {
    if (!el.ingredientError.hidden) clearIngredientError();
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
    if (el.recipeDialog.open || el.submitDialog.open) return;
    const target = event.target;
    if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
    event.preventDefault();
    el.searchInput.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    focusElement(el.searchInput, { preventScroll: true });
    if (cleanText(el.searchInput.value, 80)) renderSearchResults();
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

  document.querySelectorAll('[data-close-recipe]').forEach((button) => button.addEventListener('click', closeRecipeDialog));
  document.querySelectorAll('[data-close-submit]').forEach((button) => button.addEventListener('click', closeSubmitDialog));
  el.recipeDialog.addEventListener('click', (event) => {
    if (event.target === el.recipeDialog) closeRecipeDialog();
  });
  el.submitDialog.addEventListener('click', (event) => {
    if (event.target === el.submitDialog) closeSubmitDialog();
  });
  el.recipeDialog.addEventListener('close', () => {
    document.documentElement.classList.remove('dialog-open');
    if (lastRecipeSource === 'search' || !lastRecipeTrigger?.isConnected) focusElement(el.searchInput);
    else focusElement(lastRecipeTrigger);
    lastRecipeTrigger = null;
    lastRecipeSource = 'page';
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
    if (target.closest('[data-open-submit]')) {
      openSubmitDialog();
      return;
    }
    const recipeTrigger = target.closest('[data-open-recipe]');
    if (recipeTrigger) {
      const source = el.searchResults.contains(recipeTrigger) ? 'search' : 'page';
      openRecipe(recipeTrigger.dataset.openRecipe, recipeTrigger, source);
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

function start() {
  bindEvents();
  renderHighlights();
  populateDishSelect();
  renderFeed();
  renderOffers();
  renderStudio();
  if ('ResizeObserver' in window) {
    new ResizeObserver(() => {
      if (currentGraph.mode !== 'empty') drawGraph();
    }).observe(el.graphStage);
  }
  window.addEventListener('resize', () => {
    if (currentGraph.mode !== 'empty') drawGraph();
  });
  registerServiceWorker();
}

start();
