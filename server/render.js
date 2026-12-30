// Server-side HTML rendering for the htmx app. Every dynamic value is escaped.
// Markup and class names follow the existing stylesheets.
import { cleanText, pluralize, SECTION_IDS } from "../src/logic.js";
import {
  boardCenterAtCell,
  canPostToBoard,
  contract as usaContract,
  formatMicros,
  haversineMeters,
  mailboxPriceText,
  parseBoardId,
  sampleBoards,
  sampleBoardById,
  sampleBoardPosts,
} from "../components/usa-map/web/rules.ts";
import {
  AREAS,
  allDishes,
  baseEngagement,
  currentGraph,
  ensureLayout,
  findDish,
  getCatalogItem,
  ingredientFromKey,
  ingredientLabel,
  pairings,
  pickerState,
  popularNow,
  selectedDishes,
  sourceNote,
  spatialScene,
  SPATIAL_VIEW,
  visibleFeed,
  visibleOffers,
  highlights,
  seedDishes,
  getMatchState,
  MAP_SPEED_SCALES,
  mapDriverFor,
} from "../src/state.js";
import {
  ariaBool,
  dishLabelLines,
  dishSearchSubtitle,
  edgeGeometry,
  esc,
  truncateLabel,
} from "../src/view-helpers.js";

export const SECTION_TABS = [
  { id: "studio", label: "Graph" },
  { id: "3d", label: "3D graph" },
  { id: "community", label: "Community" },
  { id: "local", label: "Local offers" },
  { id: "map", label: "Live map" },
  { id: "usa", label: "USA map" },
];

const cls = (...parts) => parts.filter(Boolean).join(" ");
const hidden = (isHidden) => (isHidden ? "hidden" : "");
const jsonForScript = (value) => JSON.stringify(value).replace(/</g, "\\u003c");

const ICON_HEART =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"></path></svg>';
const ICON_BOOKMARK =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path></svg>';
const ICON_COPY =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
const ICON_CHECK =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 6 9 17l-5-5"></path></svg>';
const ICON_SEARCH =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m20 20-4-4"></path></svg>';
const ICON_X =
  '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg>';

const appTarget = `hx-target="#app" hx-swap="innerHTML"`;

// ---------------------------------------------------------------------------
// Root, header, footer
// ---------------------------------------------------------------------------

function skipLink() {
  return '<a class="skip-link" href="#main">Skip to content</a>';
}

function header(m) {
  return `<header class="site-header">
  <div class="container header-inner">
    <a class="brand" href="#studio" aria-label="Foodienod home — open the ingredient graph">
      <span class="brand-mark" aria-hidden="true">F</span>
      <span class="brand-word">Foodienod</span>
    </a>
    <button class="header-cta" type="button" data-open-submit hx-post="/htmx/submit-open" ${appTarget}>Share a recipe</button>
  </div>
  <nav class="section-tabs-wrap" aria-label="Sections">
    <div class="container section-tabs" id="section-tabs" role="tablist" aria-label="Foodienod sections">
      ${SECTION_TABS.map((tab) => {
        const active = tab.id === "studio";
        return `<a class="${cls("section-tab", active && "is-active")}" id="tab-${tab.id}" role="tab" href="#${tab.id}" aria-controls="${tab.id}" aria-selected="${ariaBool(active)}" tabindex="${active ? "0" : "-1"}" data-section-tab="${tab.id}">${tab.label}</a>`;
      }).join("\n      ")}
    </div>
  </nav>
</header>`;
}

function footer() {
  return `<footer class="site-footer">
  <div class="container footer-inner">
    <div>
      <div class="footer-brand"><span class="brand-mark" aria-hidden="true">F</span> Foodienod</div>
      <p class="footer-tagline">Where food lovers, chefs, and kitchens meet.</p>
    </div>
    <p class="footer-note">Early prototype. Sample people, chefs, kitchens, dishes, and offers are fictional. Notes, recipes, likes, and saves stay in this browser. The web app is installable on mobile as a PWA.</p>
  </div>
</footer>`;
}

function liveRegion(m) {
  return `<div class="sr-only" id="live-region" aria-live="polite" aria-atomic="true">${esc(m.announcement)}</div>`;
}

function persistData(m) {
  const payload = {
    localRecipes: m.localRecipes,
    localFeed: m.localFeed,
    feedSupport: m.feedSupport,
    savedOffers: m.savedOffers,
  };
  return `<script type="application/json" id="persist-data">${jsonForScript(payload)}</script>`;
}

function summaryText(text, limit = 120) {
  const clean = cleanText(text, limit + 20);
  if (!clean) return "";
  return clean.length > limit ? `${clean.slice(0, limit - 1).trimEnd()}…` : clean;
}

// Short hover summaries for every graph node, keyed by node id. The browser
// reads this JSON (embedded in the app fragment) and shows a small card on
// hover, so no request is needed and nothing is selected.
export function nodeSummaries(m) {
  const graph = currentGraph(m);
  const dishesById = new Map(allDishes(m).map((dish) => [dish.id, dish]));
  const dishLabelById = new Map();
  for (const node of graph.nodes) {
    if (node.type === "dish") dishLabelById.set(node.dishId ?? "", node.label);
  }
  const usage = new Map();
  for (const edge of graph.edges) {
    const list = usage.get(edge.ingredientKey) ?? [];
    const label = dishLabelById.get(edge.dishId ?? "") ?? edge.dishId;
    if (label && !list.includes(label)) list.push(label);
    usage.set(edge.ingredientKey, list);
  }
  const summaries = {};
  for (const node of graph.nodes) {
    if (node.type === "dish") {
      const dish = dishesById.get(node.dishId ?? "") ?? null;
      const places = [];
      for (const place of [dish?.cuisine, dish?.country]) {
        const text = String(place ?? "").trim();
        if (text && !places.some((item) => item.toLowerCase() === text.toLowerCase())) places.push(text);
      }
      const meta = places.join(" · ");
      const time = dish?.time && dish.time !== "Not stated" ? dish.time : "";
      const difficulty = dish?.difficulty && dish.difficulty !== "Not stated" ? dish.difficulty : "";
      const facts = [time, difficulty].filter(Boolean).join(" · ");
      const ingredientCount = Array.isArray(dish?.ingredients) ? dish.ingredients.length : 0;
      const stepCount = Array.isArray(dish?.steps) ? dish.steps.length : 0;
      const detail = [facts, ingredientCount ? pluralize(ingredientCount, "ingredient") : "", stepCount ? pluralize(stepCount, "step") : ""]
        .filter(Boolean)
        .join(" · ");
      summaries[node.id] = {
        kind: "dish",
        emoji: node.emoji || "🍽️",
        title: dish?.name ?? node.label,
        meta,
        detail,
        description: summaryText(dish?.description || dish?.story || "", 128),
        hint: "Double-click to select this dish",
      };
    } else {
      const key = node.key ?? "";
      const item = getCatalogItem(key, m.dbIngredients);
      const used = usage.get(key) ?? [];
      const names = used.slice(0, 3);
      const more = used.length > names.length ? ` +${used.length - names.length} more` : "";
      summaries[node.id] = {
        kind: "ingredient",
        emoji: node.emoji && node.emoji !== "✦" ? node.emoji : "",
        title: item?.name ?? node.label ?? key,
        meta: used.length ? `Used by ${pluralize(used.length, "dish", "dishes")} in this view` : "No linked dishes in this view",
        detail: names.length ? `${names.slice(0, 3).join(", ")}${more}` : "",
        description: summaryText(item?.description ?? "", 110),
        hint: "Double-click to add to your picks",
      };
    }
  }
  return summaries;
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

export function searchResultsHtml(m) {
  const queryText = cleanText(m.query, 80);
  const ready = m.search.open && m.search.query === queryText;
  const results = ready ? m.search.results : [];
  const inner = !ready
    ? ""
    : results.length === 0
      ? `<p class="search-empty">No dish matches “${esc(queryText)}”. Try “ramen”, “paella”, or “tomato”.</p>`
      : results
          .slice(0, 6)
          .map((dish, index) => {
            const selected = m.selectedDishIds.includes(dish.id);
            const vals = esc(JSON.stringify({ id: dish.id }));
            return `<button class="search-result" type="button" id="search-result-${index}" data-select-dish="${esc(dish.id)}" data-search-dish="${esc(dish.id)}" hx-post="/htmx/dish-toggle" hx-vals='${vals}' ${appTarget}>
          <span class="search-result-emoji theme-${esc(dish.theme)}" aria-hidden="true">${esc(dish.emoji)}</span>
          <span class="search-result-copy"><strong>${esc(dish.name)}</strong><small>${esc(dishSearchSubtitle(dish))}</small></span>
          <span class="search-result-go" aria-hidden="true">${selected ? "Selected ✓" : "Select dish →"}</span>
        </button>`;
          })
          .join("\n        ");
  return `<div class="search-results" id="search-results" aria-label="Dish search results" ${hidden(!ready)}>${inner}</div>`;
}

function searchArea(m) {
  const queryText = cleanText(m.query, 80);
  const ready = m.search.open && m.search.query === queryText;
  return `<div class="front-search" role="search" aria-label="Recipe finder">
    <label class="front-search-label" for="dish-search">Find a dish</label>
    <div class="search-box" id="search-box">
      <div class="search-field">
        ${ICON_SEARCH}
        <label class="sr-only" for="dish-search">Search for a dish</label>
        <input id="dish-search" type="search" name="q" placeholder="Try “miso ramen” or “peach”" autocomplete="off" aria-controls="search-results" aria-expanded="${ariaBool(ready)}" value="${esc(m.query)}" hx-get="/htmx/search" hx-trigger="input changed delay:220ms, search" hx-target="#search-results" hx-swap="outerHTML" hx-sync="this:replace">
        <kbd aria-hidden="true">/</kbd>
      </div>
      ${searchResultsHtml(m)}
    </div>
    <div class="quick-searches"><span>Try</span>${["Miso ramen", "Shakshuka", "Mango sticky rice"]
      .map(
        (value) =>
          `<button class="quick-search" type="button" data-search-suggestion="${esc(value)}" hx-post="/htmx/search-suggestion" hx-vals='${esc(JSON.stringify({ value }))}' ${appTarget}>${esc(value)}</button>`,
      )
      .join("")}</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// 2D graph (server-rendered SVG)
// ---------------------------------------------------------------------------

function isDishNode(node) {
  return node.type === "dish";
}

function graphSvg(m, layout) {
  const pickSet = new Set(m.picks.map((item) => item.key));
  const selectedDishSet = new Set(m.selectedDishIds);
  const { top } = getMatchStateSafe(m);
  const bestDishId = top ? top.dish.id : null;
  const hasFocus = pickSet.size > 0 || selectedDishSet.size > 0;
  const popular = hasFocus ? [] : popularNow(m, 3);
  const popularDishIds = new Set(popular.map((entry) => entry.dish.id));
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
  } else if (pickSet.size > 0) {
    for (const edge of layout.edges) {
      if (pickSet.has(edge.ingredientKey)) activeDishes.add(edge.dishId);
    }
    for (const edge of layout.edges) {
      if (activeDishes.has(edge.dishId)) activeIngredients.add(edge.ingredientKey);
    }
  }

  const positionById = new Map(layout.nodes.map((node) => [node.id, node]));
  const edges = layout.edges
    .map((edge, index) => {
      const a = positionById.get(edge.source);
      const b = positionById.get(edge.target);
      if (!a || !b) return "";
      const isBest = Boolean(bestDishId) && edge.dishId === bestDishId;
      const isDishSelected = selectedDishSet.has(edge.dishId);
      const touchesPick =
        pickSet.has(edge.ingredientKey) && (bestDishId ? edge.dishId === bestDishId : activeDishes.has(edge.dishId));
      const active = (hasFocus && (isBest || touchesPick)) || isDishSelected;
      return `<path class="${cls(
        "gedge",
        isBest ? "is-best" : active ? "is-active" : null,
        hasFocus && !active && "is-dim",
        !hasFocus && popularDishIds.has(edge.dishId) && "is-popular",
      )}" d="${edgeGeometry(a, b)}" data-edge-index="${index}" data-edge-ingredient="${esc(edge.ingredientKey)}" data-edge-dish="${esc(edge.dishId)}" data-edge-source="${esc(edge.source)}" data-edge-target="${esc(edge.target)}"></path>`;
    })
    .join("");

  const nodeRank = (node) => {
    if (isDishNode(node)) {
      return node.dishId === bestDishId
        ? 4
        : selectedDishSet.has(node.dishId ?? "")
          ? 3
          : activeDishes.has(node.dishId ?? "")
            ? 2
            : 1;
    }
    return pickSet.has(node.key ?? "") ? 4 : activeIngredients.has(node.key ?? "") ? 2 : 0;
  };
  const ordered = [...layout.nodes].sort((a, b) => nodeRank(a) - nodeRank(b));
  const nodeParts = [];
  const labelParts = [];
  for (const node of ordered) {
    const isDish = isDishNode(node);
    const dishId = node.dishId ?? "";
    const key = node.key ?? "";
    const isSelected = isDish ? selectedDishSet.has(dishId) : pickSet.has(key);
    const isBest = isDish && dishId === bestDishId;
    const isActive = isDish ? activeDishes.has(dishId) : activeIngredients.has(key);
    const isPopular = !hasFocus && (isDish ? popularDishIds.has(dishId) : popularIngredientKeys.has(key));
    const aria = isDish
      ? `${node.label}. Dish. ${isSelected ? "Selected. Double-click or press Enter to remove from selected dishes." : "Double-click or press Enter to select."} Drag or use arrow keys to move.`
      : `${node.label}. Ingredient. ${isSelected ? "Selected. Double-click or press Enter to remove." : "Double-click or press Enter to add."} Drag or use arrow keys to move.`;
    const emojiSize = layout.dense ? (isDish ? 30 : 17) : layout.compact ? (isDish ? 19 : 13) : isDish ? 28 : 17;
    nodeParts.push(`<g class="${cls(
      "gnode",
      isDish ? "gnode--dish" : "gnode--ingredient",
      isDish && `theme-${node.theme ?? "saffron"}`,
      isActive ? "is-active" : hasFocus && !isSelected ? "is-dim" : null,
      isSelected && "is-selected",
      isBest && "is-best",
      isPopular && "is-popular",
    )}" transform="translate(${node.x} ${node.y})" data-graph-node="${isDish ? "dish" : "ingredient"}" data-node-id="${esc(node.id)}" data-radius="${node.radius}" data-select-dish="${isDish ? esc(dishId) : ""}" data-ingredient="${isDish ? "" : esc(key)}" role="button" tabindex="0" aria-label="${esc(aria)}" aria-pressed="${ariaBool(isSelected)}">
      <circle class="gnode-halo" r="${node.radius + (layout.compact ? 5 : 7)}"></circle>
      <circle class="gnode-disc" r="${node.radius}"></circle>
      <text class="gnode-emoji" x="0" y="0" text-anchor="middle" dominant-baseline="central" style="font-size:${emojiSize}px">${esc(node.emoji ?? "")}</text>
    </g>`);
    if (!layout.dense || isActive || isSelected || isBest || isPopular) {
      const labelY = node.radius + (layout.compact ? 14 : 17) + (isDish ? 2 : 0);
      const label = isDish
        ? `<text class="gnode-label gnode-label--dish" x="0" y="${labelY}" text-anchor="middle">${dishLabelLines(node.label)
            .map((line, index) => `<tspan x="0" dy="${index === 0 ? "0" : "1.05em"}">${esc(line)}</tspan>`)
            .join("")}</text>`
        : `<text class="gnode-label" x="0" y="${labelY}" text-anchor="middle">${esc(truncateLabel(node.label, layout.compact ? 12 : 16))}</text>`;
      labelParts.push(`<g class="${cls(
        "glabel",
        isDish ? "glabel--dish" : "glabel--ingredient",
        isActive ? "is-active" : hasFocus && !isSelected ? "is-dim" : null,
        isSelected && "is-selected",
        isBest && "is-best",
        isPopular && "is-popular",
      )}" transform="translate(${node.x} ${node.y})" data-label-node-id="${esc(node.id)}" aria-hidden="true">${label}</g>`);
    }
  }

  const dishCount = layout.nodes.filter(isDishNode).length;
  const ingredientCount = layout.nodes.length - dishCount;
  const sourceLabel = m.dbGraph ? "the Foodienod database" : "the built-in sample";
  return `<svg class="graph-svg" viewBox="0 0 ${layout.width} ${layout.height}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="${esc(
    `Graph of ${dishCount} dishes linked to ${ingredientCount} ingredients from ${sourceLabel}`,
  )}">
    <g class="graph-viewport" transform="translate(0 0) scale(1)">
      <g class="graph-edges" aria-hidden="true">${edges}</g>
      <g class="graph-nodes">${nodeParts.join("")}</g>
      <g class="graph-labels" aria-hidden="true">${labelParts.join("")}</g>
    </g>
  </svg>`;
}

function getMatchStateSafe(m) {
  return getMatchState(m);
}

function graphFrame(m, layout) {
  return `<div class="graph-frame">
  <div class="graph-topline">
    <div class="graph-legend" aria-label="Graph legend">
      <span class="legend-item"><i class="legend-dot legend-dot--ingredient" aria-hidden="true"></i>Ingredient</span>
      <span class="legend-item"><i class="legend-dot legend-dot--dish" aria-hidden="true"></i>Dish</span>
      <span class="legend-item"><i class="legend-dot legend-dot--popular" aria-hidden="true"></i>Popular now</span>
      <span class="legend-item"><i class="legend-dot legend-dot--pick" aria-hidden="true"></i>Your pick</span>
      <span class="legend-item"><i class="legend-dot legend-dot--match" aria-hidden="true"></i>Best match</span>
    </div>
    <p class="graph-source" id="graph-source" aria-live="polite">${esc(sourceNote(m))}</p>
  </div>
  <div class="graph-canvas">
    <div class="${cls("graph-stage", layout.compact && "is-compact", layout.dense && "is-dense")}" id="graph-stage" aria-label="Graph of dishes and ingredients from the Foodienod database" data-layout-key="${esc(m.layoutKey)}" data-layout-width="${layout.width}" data-layout-height="${layout.height}" data-layout-compact="${ariaBool(layout.compact)}" data-layout-dense="${ariaBool(layout.dense)}">
      ${graphSvg(m, layout)}
    </div>
    <div class="graph-map-controls" id="graph-controls" role="group" aria-label="Graph view controls">
      <div class="map-pad">
        <button class="map-btn" type="button" data-graph-zoom="in" aria-label="Zoom in">+</button>
        <button class="map-btn" type="button" data-graph-zoom="out" aria-label="Zoom out">−</button>
        <button class="map-btn map-btn--fit" type="button" data-graph-reset aria-label="Fit graph to screen">Fit</button>
      </div>
    </div>
    ${selectedDishesPanel(m)}
  </div>
  <p class="graph-help">The graph opens with 30 popular recipes from the Rust database and their ingredients. Double-click a dish node, or click a dish in search, the feed, or the match panel, to select it: the dish and its ingredients highlight while the rest of the graph dims in place. Selected dishes appear in the window over the graph; drag that window by its header to move it, and select Show details to view the recipe and Hide details to close it. Pick ingredients to find dishes you can cook from the full database (8,771 dishes, 1,003 ingredients). Drag a node to move it, or drag empty space to pan. Use + and − to zoom and Fit to reset. Press / to search.</p>
</div>`;
}

// ---------------------------------------------------------------------------
// Selected dishes window
// ---------------------------------------------------------------------------

function renderDishDetails(dish) {
  const origin = [dish.country, dish.origin].filter(Boolean).join(" · ");
  const tags = Array.isArray(dish.tags) && dish.tags.length ? dish.tags : [];
  const chefLine = dish.chef
    ? `In development with ${dish.chef.name} · ${dish.chef.kitchen} · ${dish.chef.stage}`
    : dish.author
      ? `Shared by ${dish.author}`
      : "";
  const ingredients = Array.isArray(dish.ingredients) ? dish.ingredients : [];
  const steps = Array.isArray(dish.steps) ? dish.steps : [];
  return [
    origin ? `<p class="recipe-origin">${esc(origin)}</p>` : "",
    dish.description ? `<p class="recipe-desc">${esc(dish.description)}</p>` : "",
    chefLine ? `<p class="recipe-chef">${esc(chefLine)}</p>` : "",
    tags.length
      ? `<div class="post-tags recipe-tags">${tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join("")}</div>`
      : "",
    `<div class="recipe-columns selected-dish-columns">
      <section class="recipe-col" aria-label="Ingredients">
        <h3>Ingredients</h3>
        ${
          ingredients.length
            ? `<ul class="recipe-ingredients">${ingredients
                .map((item) => `<li><span>${esc(item.label)}</span><strong>${esc(item.amount)}</strong></li>`)
                .join("")}</ul>`
            : '<p class="recipe-note">This source gives no ingredient list yet.</p>'
        }
        ${dish.tip ? `<div class="recipe-tip"><span>Chef’s note</span><p>${esc(dish.tip)}</p></div>` : ""}
      </section>
      <section class="recipe-col" aria-label="Method">
        <h3>Method</h3>
        ${
          steps.length
            ? `<ol class="recipe-steps">${steps
                .map(
                  (step, index) =>
                    `<li><span class="step-number">${String(index + 1).padStart(2, "0")}</span><p>${esc(step)}</p></li>`,
                )
                .join("")}</ol>`
            : '<p class="recipe-note">This source gives no cooking steps yet.</p>'
        }
      </section>
    </div>`,
    dish.story ? `<p class="recipe-story">${esc(dish.story)}</p>` : "",
  ].join("\n");
}

function selectedDishesPanel(m) {
  const selected = selectedDishes(m);
  return `<aside class="selected-dishes card" id="selected-dishes" aria-labelledby="selected-dishes-title" ${hidden(selected.length === 0)}>
    <header class="selected-dishes-head" id="selected-dishes-handle" tabindex="0" title="Drag to move this window">
      <div>
        <p class="eyebrow">Your selection</p>
        <h2 id="selected-dishes-title">Selected dishes <span class="count-pill" id="selected-dishes-count">${selected.length}</span></h2>
      </div>
      <button class="btn btn--ghost selected-dishes-clear" type="button" data-clear-dishes hx-post="/htmx/clear-dishes" ${appTarget}>Clear all</button>
    </header>
    <div class="selected-dishes-list" id="selected-dishes-list">
      ${selected
        .map((dish) => {
          const expanded = m.expandedDishIds.includes(dish.id);
          const meta = [dish.cuisine, dish.time, dish.difficulty]
            .filter((value) => value && value !== "Not stated")
            .join(" · ");
          const vals = esc(JSON.stringify({ id: dish.id }));
          return `<article class="selected-dish" data-selected-dish="${esc(dish.id)}">
        <div class="selected-dish-head">
          <span class="selected-dish-emoji theme-${esc(dish.theme)}" aria-hidden="true">${esc(dish.emoji)}</span>
          <div class="selected-dish-copy"><h3>${esc(dish.name)}</h3><p>${esc(meta)}</p></div>
        </div>
        <div class="selected-dish-actions">
          <button class="btn btn--ghost btn--small" type="button" data-toggle-dish-details="${esc(dish.id)}" aria-expanded="${ariaBool(expanded)}" aria-controls="selected-dish-details-${esc(dish.id)}" hx-post="/htmx/dish-details" hx-vals='${vals}' ${appTarget}>${expanded ? "Hide details" : "Show details"}</button>
          <button class="btn btn--ghost btn--small" type="button" data-remove-dish="${esc(dish.id)}" aria-label="Remove ${esc(dish.name)} from selected dishes" hx-post="/htmx/dish-toggle" hx-vals='${vals}' ${appTarget}>Remove</button>
        </div>
        <div class="selected-dish-details" id="selected-dish-details-${esc(dish.id)}" ${hidden(!expanded)}>${renderDishDetails(dish)}</div>
      </article>`;
        })
        .join("\n      ")}
    </div>
  </aside>`;
}

// ---------------------------------------------------------------------------
// Picker, custom ingredient, match panel
// ---------------------------------------------------------------------------

export function pickerChipsHtml(m) {
  const { items, filterText, empty } = pickerState(m);
  const selectedKeys = new Set(m.picks.map((item) => item.key));
  return `<div class="picker" id="ingredient-picker" role="group" aria-labelledby="picker-label">
    ${items
      .map((item) => {
        const selected = selectedKeys.has(item.key);
        const vals = esc(JSON.stringify({ key: item.key }));
        return `<button class="${cls("chip", selected && "is-selected")}" type="button" data-ingredient="${esc(item.key)}" aria-pressed="${ariaBool(selected)}" hx-post="/htmx/pick" hx-vals='${vals}' ${appTarget}><span class="chip-emoji" aria-hidden="true">${esc(item.emoji)}</span><span>${esc(item.name)}</span>${selected ? '<span class="chip-x" aria-hidden="true">×</span>' : ""}</button>`;
      })
      .join("\n    ")}
    ${empty ? `<p class="picker-empty">No ingredient matches “${esc(filterText)}”. Use “Or add your own” to add it.</p>` : ""}
  </div>`;
}

function studioControls(m) {
  const count = m.picks.length;
  return `<div class="container studio-controls-wrap" id="studio-controls">
  <div class="studio-controls">
    <div class="picker-block">
      <div class="studio-label-row">
        <span class="studio-label" id="picker-label">Choose 2 or more ingredients</span>
        <span class="count-pill" id="ingredient-count" aria-live="polite">${count < 2 ? `${count} of 2 min` : `${count} selected`}</span>
      </div>
      <label class="picker-filter-label" for="ingredient-filter">Find an ingredient</label>
      <input class="picker-filter" id="ingredient-filter" type="search" name="f" placeholder="e.g. tomato, feta, lime" autocomplete="off" value="${esc(m.pickFilter)}" hx-get="/htmx/picker" hx-trigger="input changed delay:200ms" hx-target="#ingredient-picker" hx-swap="outerHTML" hx-sync="this:replace">
      ${pickerChipsHtml(m)}
      <p class="custom-hint" id="ingredient-limit-note">Pick two or more ingredients. A dish must use every pick.</p>
    </div>
    <form class="custom-ingredient" id="custom-ingredient-form" novalidate hx-post="/htmx/custom-ingredient" ${appTarget}>
      <label for="custom-ingredient">Or add your own</label>
      <div class="custom-row">
        <input id="custom-ingredient" name="value" type="text" maxlength="24" placeholder="e.g. aubergine, lime, egg" autocomplete="off" value="${esc(m.customIngredient)}">
        <button class="btn-add" id="add-ingredient-btn" type="submit">Add</button>
      </div>
    </form>
  </div>
  <p class="field-error" id="ingredient-error" role="alert" ${hidden(!m.ingredientError)}>${esc(m.ingredientError)}</p>
  <aside class="studio-side" id="match-panel" aria-label="Suggested dish">
    ${matchPanel(m)}
  </aside>
</div>`;
}

function pairingButtons(title) {
  return `<div class="pairings">
    <p class="pairings-title">${esc(title)}</p>
    <div class="pairing-list">
      ${pairings
        .map((pairing) => {
          const keys = pairing.keys.join("|");
          return `<button class="pairing-btn" type="button" data-pairing="${esc(keys)}" hx-post="/htmx/pairing" hx-vals='${esc(JSON.stringify({ keys }))}' ${appTarget}><span>${esc(pairing.label)}</span><span aria-hidden="true">→</span></button>`;
        })
        .join("\n      ")}
    </div>
  </div>`;
}

function matchPanel(m) {
  const picks = m.picks;
  const { top, alternatives } = getMatchStateSafe(m);
  if (picks.length === 0) {
    const popular = popularNow(m, 3);
    return `<div class="match-copy-block">
      <p class="eyebrow">Start here</p>
      <h3 class="match-title">What are you craving?</h3>
      <p class="match-copy">Pick two or more ingredients on the graph or below. We will link them to a dish that uses every pick.</p>
      ${
        popular.length
          ? `<div class="popular-wrap">
        <p class="pairings-title">Popular right now</p>
        <ol class="popular-list">
          ${popular
            .map(
              (entry, index) =>
                `<li><button class="popular-item" type="button" data-select-dish="${esc(entry.dish.id)}" hx-post="/htmx/dish-toggle" hx-vals='${esc(JSON.stringify({ id: entry.dish.id }))}' ${appTarget}>
              <span class="popular-rank" aria-hidden="true">${index + 1}</span>
              <span class="alt-emoji theme-${esc(entry.dish.theme)}" aria-hidden="true">${esc(entry.dish.emoji)}</span>
              <span class="popular-copy"><strong>${esc(entry.dish.name)}</strong><small>${esc(`${entry.dish.cuisine} · ${entry.dish.country}`)}</small></span>
              <span class="popular-score">${entry.score} ${entry.score === 1 ? "vote" : "votes"}</span>
            </button></li>`,
            )
            .join("\n          ")}
        </ol>
        <p class="popular-note">Votes are likes and chef backs in the feed at this moment. Select a dish to add it to your selected dishes, or pick ingredients to find your own match.</p>
      </div>`
          : ""
      }
    </div>
    <div class="match-action-block">${pairingButtons("Or try a pairing")}</div>`;
  }
  if (picks.length === 1) {
    return `<div class="match-copy-block">
      <p class="eyebrow">One more to go</p>
      <h3 class="match-title">Pair ${esc(picks[0].name)} with something.</h3>
      <p class="match-copy">A dish needs at least two ingredients. Add one or more on the graph or below, and the graph will link them.</p>
    </div>
    <div class="match-action-block">${pairingButtons("Need an idea?")}</div>`;
  }
  if (!top) {
    return `<div class="match-copy-block">
      <p class="eyebrow">No dish yet</p>
      <h3 class="match-title">Nothing uses all of those picks yet.</h3>
      <p class="match-copy">Remove one ingredient, or try a pairing that already has a recipe.</p>
    </div>
    <div class="match-action-block">${pairingButtons("Try a pairing")}</div>`;
  }
  const dish = top.dish;
  const dishSelected = m.selectedDishIds.includes(dish.id);
  const alsoNeed = top.missing;
  const alsoText =
    alsoNeed
      .slice(0, 4)
      .map((item) => item.label)
      .join(", ") + (alsoNeed.length > 4 ? ` +${alsoNeed.length - 4} more` : "");
  return `<div class="match-copy-block">
    <p class="eyebrow">Best match</p>
    <div class="match-dish-head theme-${esc(dish.theme)}">
      <span class="match-emoji" aria-hidden="true">${esc(dish.emoji)}</span>
      <div>
        <h3 class="match-title">${esc(dish.name)}</h3>
        <p class="match-meta">${esc(`${dish.cuisine} · ${dish.time} · ${dish.difficulty}`)}</p>
      </div>
    </div>
    <p class="match-copy">${esc(dish.description)}</p>
    <div class="match-facts">
      <p><span class="fact-label">Your picks</span> ${esc(picks.map((item) => item.name).join(" · "))}</p>
      <p><span class="fact-label">Also needed</span> ${esc(alsoText || "Nothing else — just your picks.")}</p>
    </div>
  </div>
  <div class="match-action-block">
    <button class="btn btn--primary btn--full" type="button" data-select-dish="${esc(dish.id)}" hx-post="/htmx/dish-toggle" hx-vals='${esc(JSON.stringify({ id: dish.id }))}' ${appTarget}>${dishSelected ? "Selected — in your window" : "Select dish and show recipe"} <span aria-hidden="true">→</span></button>
    ${
      alternatives.length
        ? `<div class="alt-matches">
      <p class="pairings-title">Also matches</p>
      ${alternatives
        .slice(0, 3)
        .map(
          (match) =>
            `<button class="alt-match" type="button" data-select-dish="${esc(match.dish.id)}" hx-post="/htmx/dish-toggle" hx-vals='${esc(JSON.stringify({ id: match.dish.id }))}' ${appTarget}>
        <span class="alt-emoji" aria-hidden="true">${esc(match.dish.emoji)}</span>
        <span><strong>${esc(match.dish.name)}</strong><small>${esc(`${match.dish.cuisine} · ${match.dish.time}`)}</small></span>
        <span class="alt-arrow" aria-hidden="true">→</span>
      </button>`,
        )
        .join("\n      ")}
    </div>`
        : ""
    }
  </div>`;
}

// ---------------------------------------------------------------------------
// Studio and 3D sections
// ---------------------------------------------------------------------------

function studioSection(m, layout) {
  const dishCount = layout.nodes.filter(isDishNode).length;
  const ingredientCount = layout.nodes.filter((node) => !isDishNode(node)).length;
  return `<section class="studio-section section-panel" id="studio" role="tabpanel" aria-labelledby="tab-studio" data-section-panel>
  <div class="container">
    <div class="front-bar">
      <div class="front-copy">
        <p class="eyebrow">Where foodies, chefs, and kitchens meet</p>
        <h1 id="hero-title">Two or more ingredients. <em>One memorable dish.</em></h1>
      </div>
      ${searchArea(m)}
    </div>
    <div class="studio-head">
      <div class="studio-intro">
        <p class="eyebrow">Ingredient studio</p>
        <p class="studio-lede">Pick 2 or more ingredients on the graph or below to find dishes you can cook. Double-click a dish node to select it. Selected dishes show up in a window with their recipe; open or hide the details there.</p>
      </div>
      <dl class="graph-stats" aria-label="Visible graph data">
        <div><dt>Dishes</dt><dd id="graph-dish-count">${dishCount}</dd></div>
        <div><dt>Ingredients</dt><dd id="graph-ingredient-count">${ingredientCount}</dd></div>
        <div><dt>Links</dt><dd id="graph-edge-count">${layout.edges.length}</dd></div>
      </dl>
    </div>
  </div>
  <div class="studio-shell" id="studio-shell">
    ${graphFrame(m, layout)}
    ${studioControls(m)}
  </div>
</section>`;
}

function mapControlsHtml(m) {
  const paused = Boolean(m.mapPaused);
  const speed = MAP_SPEED_SCALES.includes(Number(m.mapSpeedScale)) ? Number(m.mapSpeedScale) : 1;
  const selected = /^car-\d{4}$/.test(String(m.mapSelectedCar ?? "")) ? m.mapSelectedCar : "car-0001";
  const follow = Boolean(m.mapFollow);
  const driver = mapDriverFor(selected);
  const destination = driver?.destination ?? null;
  return `<div class="map-controls" id="map-controls" data-paused="${ariaBool(paused)}" data-speed="${speed}" data-selected="${esc(selected)}" data-follow="${ariaBool(follow)}">
    <div class="map-controls-head">
      <h3 class="map-controls-title">Live cars</h3>
      <span class="${cls("map-status", !paused && "is-live")}" id="map-status">${paused ? "Paused" : "Live 20 Hz"}</span>
    </div>
    ${driver ? `<div class="map-driver-card" id="map-driver-card" data-driver-car="${esc(driver.carId)}">
      <p class="map-driver-head"><strong id="map-driver-name">${esc(driver.name)}</strong> <span class="map-driver-rating" id="map-driver-rating">★ ${Number(driver.rating).toFixed(2)}</span></p>
      <p class="map-driver-line" id="map-driver-vehicle">${esc(driver.vehicle)}</p>
      <p class="map-driver-line" id="map-driver-trips">${Number(driver.trips).toLocaleString("en-US")} trips</p>
      ${destination
        ? `<p class="map-driver-dest"><span class="map-driver-label">Heading to</span> <strong id="map-destination-name">${esc(destination.name)}</strong></p>
      <p class="map-driver-line" id="map-destination-address">${esc(destination.address)}</p>`
        : `<p class="map-driver-dest map-driver-dest--none" id="map-destination">No destination reported</p>`}
    </div>` : ""}
    <div class="map-control-group">
      <p class="map-control-label">Motion</p>
      <div class="map-btn-row">
        <button class="${cls("map-control-btn map-control-btn--primary")}" type="button" data-map-pause hx-post="/htmx/map-pause" hx-target="#map-controls" hx-swap="outerHTML" aria-pressed="${ariaBool(paused)}">${paused ? "Resume" : "Pause"}</button>
        <button class="${cls("map-control-btn", follow && "is-active")}" type="button" data-map-follow hx-post="/htmx/map-follow" hx-target="#map-controls" hx-swap="outerHTML" aria-pressed="${ariaBool(follow)}">${follow ? "Following" : "Follow car"}</button>
      </div>
    </div>
    <div class="map-control-group">
      <p class="map-control-label">Speed</p>
      <div class="map-btn-row" role="group" aria-label="Map speed">
        ${MAP_SPEED_SCALES.map((scale) => {
          const active = scale === speed;
          const vals = esc(JSON.stringify({ scale }));
          return `<button class="${cls("map-control-btn", active && "is-active")}" type="button" data-map-speed="${scale}" aria-pressed="${ariaBool(active)}" hx-post="/htmx/map-speed" hx-vals='${vals}' hx-target="#map-controls" hx-swap="outerHTML">${scale}×</button>`;
        }).join("\n        ")}
      </div>
    </div>
    <div class="map-control-group">
      <p class="map-control-label">Select car</p>
      <form class="map-select-form" hx-post="/htmx/map-select" hx-target="#map-controls" hx-swap="outerHTML">
        <label class="sr-only" for="map-car-input">Car id</label>
        <input id="map-car-input" name="id" type="text" value="${esc(selected)}" list="map-car-ids" autocomplete="off" spellcheck="false">
        <datalist id="map-car-ids"><option value="car-0001"></option><option value="car-0500"></option><option value="car-1000"></option></datalist>
        <button class="map-control-btn" type="submit">Select</button>
      </form>
      <p class="map-selected-line">Selected: <strong id="map-selected-car">${esc(selected)}</strong></p>
    </div>
    <ul class="map-legend" aria-label="Car speed colors">
      <li><span class="map-dot map-dot--fast" aria-hidden="true"></span>Fast · 12 m/s and up</li>
      <li><span class="map-dot map-dot--medium" aria-hidden="true"></span>Medium · 8 to 12 m/s</li>
      <li><span class="map-dot map-dot--slow" aria-hidden="true"></span>Slow · under 8 m/s</li>
      <li><span class="map-dot map-dot--selected" aria-hidden="true"></span>Selected car</li>
    </ul>
  </div>`;
}

function mapSection(m) {
  return `<section class="section map-section section-panel" id="map" role="tabpanel" aria-labelledby="tab-map" data-section-panel hidden>
  <div class="container">
    <div class="section-head">
      <div>
        <p class="eyebrow">Live car map</p>
        <h2 id="map-title">1,000 cars on San Francisco streets.</h2>
        <p>OpenFreeMap tiles and MapLibre draw the city. A deterministic simulation moves 1,000 cars at 20 Hz. Select a car, follow it, pause the motion, or change the speed.</p>
      </div>
      <span class="section-count"><strong>1,000</strong> cars · 20 Hz</span>
    </div>
    <div class="map-shell">
      <div class="map-canvas" id="map-canvas" aria-label="Live map of 1,000 cars in San Francisco"></div>
      ${mapControlsHtml(m)}
    </div>
    <p class="map-help">Click any car on the map to select it and see the driver and the destination they reported. A purple pin marks a reported destination. Use Follow car to keep the camera on the selected car. The map pauses while this tab is hidden or the browser tab is in the background.</p>
  </div>
</section>`;
}

function usaPostHtml(post) {
  const when = Number.isFinite(Number(post.createdAt))
    ? `${new Date(Number(post.createdAt)).toISOString().replace("T", " ").slice(0, 16)} UTC`
    : "";
  const sealed = post.visibility === "zk" || post.payload?.kind === "zk";
  if (sealed) {
    return `<article class="usa-post usa-post--zk" data-post-id="${esc(post.id)}" data-envelope="${esc(JSON.stringify(post.payload))}">
        <p class="usa-post-head"><strong>Sealed post</strong><span class="usa-badge usa-badge--zk">Zero-knowledge</span></p>
        <p class="usa-post-when">${esc(when)}</p>
        <details class="usa-zk-open">
          <summary>Enter the passphrase to open</summary>
          <label class="usa-field" for="usa-pass-${esc(post.id)}"><span>Passphrase</span><input id="usa-pass-${esc(post.id)}" type="password" data-zk-pass autocomplete="off"></label>
          <button class="usa-btn" type="button" data-zk-open>Open sealed post</button>
          <div class="usa-zk-output" data-zk-output></div>
        </details>
      </article>`;
  }
  const payload = post.payload ?? {};
  const text = typeof payload.text === "string" ? esc(payload.text) : "";
  let media = "";
  if (payload.media && typeof payload.media.id === "string") {
    const src = `/api/usa/media/${encodeURIComponent(payload.media.id)}`;
    media =
      payload.kind === "video"
        ? `<video class="usa-post-video" controls preload="metadata" src="${esc(src)}"></video>`
        : `<img class="usa-post-image" src="${esc(src)}" alt="Snapshot posted on this board" loading="lazy">`;
  }
  const kindLabel = payload.kind === "snapshot" ? "Snapshot" : payload.kind === "video" ? "Video" : "Note";
  return `<article class="usa-post" data-post-id="${esc(post.id)}">
        <p class="usa-post-head"><strong>${kindLabel}</strong><span class="usa-badge">Public</span></p>
        ${media}${text ? `<p class="usa-post-text">${text}</p>` : ""}
        <p class="usa-post-when">${esc(when)}</p>
      </article>`;
}

/** Steps for moving the test location to a board and adding a simple post. */
function usaGuideHtml(board, u) {
  const center = board.center;
  const radius = usaContract.board.radiusMeters;
  const hasLocation = u.userLng !== null && u.userLat !== null;
  let here = "Your location is not known yet.";
  if (hasLocation) {
    const meters = Math.round(haversineMeters({ lng: u.userLng, lat: u.userLat }, center));
    here =
      meters <= radius
        ? `You are ${meters} m from the center now, so you can post here.`
        : `You are ${meters} m from the center now. Move inside the cell to post.`;
  }
  return `<div class="usa-guide" id="usa-guide">
        <h4>How to add a simple post to this board</h4>
        <ol>
          <li>Your location must be inside this board’s cell: within ${radius} m of ${center.lat}, ${center.lng}. ${esc(here)}</li>
          <li>Move your test location. In the browser, open DevTools → More tools → Sensors → Location → Other and enter latitude ${center.lat} and longitude ${center.lng}. On the Android emulator run <code>adb emu geo fix ${center.lng} ${center.lat}</code>. On the iOS Simulator run <code>xcrun simctl location booted set ${center.lat},${center.lng}</code>.</li>
          <li>Press <strong>Use my location</strong>. This board becomes your location board.</li>
          <li>Type a short message in the <strong>Leave a message</strong> box and press <strong>Send</strong>. Open <strong>More options</strong> for a snapshot, video, or sealed post.</li>
        </ol>
        <div class="usa-guide-actions">
          <button class="usa-btn" type="button" data-usa-show-board="${esc(board.id)}">Show on map</button>
          <button class="usa-btn" type="button" data-usa-view-close>Back to my board</button>
        </div>
      </div>`;
}

function usaWhen(ts) {
  const value = Number(ts);
  return Number.isFinite(value) && value > 0
    ? `${new Date(value).toISOString().replace("T", " ").slice(0, 16)} UTC`
    : "";
}

function shortKey(key) {
  const text = String(key || "");
  return text.length > 12 ? `${text.slice(0, 6)}…${text.slice(-4)}` : text;
}

/** Mailboxes tab: all personal mailboxes on the board tile in the panel. */
function usaMailboxesHtml(u, { targetBoardId, targetCenter, inRange, hasLocation }) {
  const mailboxCfg = usaContract.mailbox;
  const mailboxes = Array.isArray(u.mailboxes) ? u.mailboxes : [];
  const price = formatMicros(mailboxCfg.priceMicros, mailboxCfg.currency);
  const priceText = mailboxPriceText(usaContract);
  const walletLine = `<div class="usa-mailbox-wallet-box"><p class="usa-mailbox-wallet" data-usa-wallet>Wallet: loading…</p>
        <div class="usa-mailbox-topup" data-usa-topup></div></div>`;
  if (!targetBoardId) {
    return `<section class="usa-board usa-mailboxes" aria-labelledby="usa-mailbox-title">
      <h3 id="usa-mailbox-title">Mailboxes on this tile</h3>
      <p class="usa-board-meta">Allow location to find the tile and its mailboxes.</p>
    </section>`;
  }
  const opened = u.mailbox && u.mailbox.id && u.mailbox.boardId === targetBoardId ? u.mailbox : null;
  if (opened) {
    const messages = Array.isArray(u.mailboxMessages) ? u.mailboxMessages : [];
    const msgCards = messages
      .map(
        (message) => `<article class="usa-mailbox-msg" data-mailbox-msg data-mailbox-id="${esc(message.id)}" data-owner-key="${esc(opened.ownerKey)}" data-envelope="${esc(JSON.stringify(message.envelope))}">
        <p class="usa-mailbox-msg-head">Encrypted message · ${esc(usaWhen(message.createdAt))}</p>
        <div class="usa-mailbox-msg-body" data-mailbox-output><p class="usa-mailbox-locked">Encrypted for the owner. Only the owner can open it.</p></div>
      </article>`,
      )
      .join("\n        ");
    const canSend = opened.active && inRange;
    const ruleText = !opened.active
      ? "This mailbox has expired. Only a renewal by its owner accepts new messages."
      : inRange
        ? "You are within " + usaContract.board.radiusMeters + " m of this tile’s center. Your message will be encrypted for the owner."
        : "You must be within " + usaContract.board.radiusMeters + " m of this tile’s center to leave a message.";
    return `<section class="usa-board usa-mailboxes" aria-labelledby="usa-mailbox-title" data-mailbox-board="${esc(targetBoardId)}" data-owner-key="${esc(opened.ownerKey)}">
      <button class="usa-btn usa-mailbox-back" type="button" data-usa-mailbox-back>← All mailboxes</button>
      <div class="usa-mailbox-head">
        <h3 id="usa-mailbox-title">${esc(opened.name)}</h3>
        ${opened.active ? '<span class="usa-badge">Active</span>' : '<span class="usa-badge usa-badge--zk">Expired</span>'}
        <span class="usa-mailbox-mine usa-badge usa-badge--sample" data-usa-mine hidden>Yours</span>
      </div>
      <p class="usa-mailbox-meta">${opened.messageCount} ${opened.messageCount === 1 ? "message" : "messages"} · ${opened.active ? `Active until ${esc(usaWhen(opened.expiresAt))}` : `Expired on ${esc(usaWhen(opened.expiresAt))}`} · renew for ${esc(priceText)}</p>
      <p class="usa-mailbox-key" data-usa-mailbox-owner="${esc(opened.ownerKey)}">Owner key ${esc(shortKey(opened.ownerKey))}</p>
      <div class="usa-mailbox-pay" data-usa-mailbox-pay>
        <h4>Pay to renew · ${esc(priceText)}</h4>
        ${walletLine}
        <p class="usa-mailbox-hint">Step 1: add money to your wallet. Step 2: press Renew — ${esc(price)} to take ${esc(price)} from your wallet.</p>
      </div>
      <button class="usa-btn usa-mailbox-renew" type="button" data-usa-mailbox-renew="${esc(opened.id)}" hidden>Renew — ${esc(price)}</button>
      <p class="usa-post-status" id="usa-mailbox-status" role="status"></p>
      <h4 class="usa-posts-title">Messages</h4>
      <div class="usa-mailbox-messages" id="usa-mailbox-messages">${msgCards || '<p class="usa-posts-empty">No messages in this mailbox yet.</p>'}</div>
      <p class="${cls("usa-board-rule", canSend ? "is-allowed" : "is-blocked")}">${esc(ruleText)}</p>
      ${canSend
        ? `<form class="usa-mailbox-form" id="usa-mailbox-form" data-mailbox-id="${esc(opened.id)}" data-owner-key="${esc(opened.ownerKey)}" data-board-id="${esc(targetBoardId)}">
        <label class="usa-field" for="usa-mailbox-text"><span>Message for this mailbox (encrypted for the owner only)</span>
          <textarea id="usa-mailbox-text" rows="2" maxlength="${mailboxCfg.maxTextLength}" placeholder="Write a private message…"></textarea>
        </label>
        <label class="usa-field" for="usa-mailbox-media"><span>Image (up to 5 MB) or video (up to 25 MB), optional</span>
          <input id="usa-mailbox-media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime">
        </label>
        <button class="usa-btn usa-btn--primary" type="submit">Send encrypted message</button>
        <p class="usa-mailbox-hint">Your text, image, or video is encrypted on this device with the owner’s public key. Only the owner can open it.</p>
      </form>`
        : ""}
    </section>`;
  }
  const cards = mailboxes
    .map(
      (mailbox) => `<li class="usa-mailbox-item" data-mailbox-id="${esc(mailbox.id)}" data-owner-key="${esc(mailbox.ownerKey)}">
        <div class="usa-mailbox-head">
          <strong>${esc(mailbox.name)}</strong>
          ${mailbox.active ? '<span class="usa-badge">Active</span>' : '<span class="usa-badge usa-badge--zk">Expired</span>'}
          <span class="usa-mailbox-mine usa-badge usa-badge--sample" data-usa-mine hidden>Yours</span>
        </div>
        <p class="usa-mailbox-meta">${mailbox.messageCount} ${mailbox.messageCount === 1 ? "message" : "messages"} · ${mailbox.active ? `Active until ${esc(usaWhen(mailbox.expiresAt))}` : `Expired on ${esc(usaWhen(mailbox.expiresAt))}`}</p>
        <p class="usa-mailbox-key">Owner key ${esc(shortKey(mailbox.ownerKey))}</p>
        <div class="usa-mailbox-actions">
          <button class="usa-btn" type="button" data-usa-mailbox-open="${esc(mailbox.id)}">${mailbox.active && inRange ? "Open / leave a message" : "Open messages"}</button>
          <button class="usa-btn usa-mailbox-renew" type="button" data-usa-mailbox-renew="${esc(mailbox.id)}" hidden>Renew — ${esc(price)}</button>
        </div>
      </li>`,
    )
    .join("\n        ");
  return `<section class="usa-board usa-mailboxes" aria-labelledby="usa-mailbox-title" data-mailbox-board="${esc(targetBoardId)}">
      <div class="usa-mailbox-head">
        <h3 id="usa-mailbox-title">Mailboxes on this tile</h3>
        <span class="usa-board-count">${mailboxes.length} ${mailboxes.length === 1 ? "mailbox" : "mailboxes"}</span>
      </div>
      <p class="usa-board-meta">${esc(targetBoardId)} ${targetCenter ? `· ${esc(`center ${targetCenter.lat}, ${targetCenter.lng}`)}` : ""}</p>
      <div class="usa-mailbox-create">
        <label class="usa-field" for="usa-mailbox-name"><span>Create your mailbox on this tile</span>
          <input id="usa-mailbox-name" type="text" maxlength="${mailboxCfg.maxNameLength}" placeholder="e.g. Sam’s kitchen tips" autocomplete="off">
        </label>
        <div class="usa-mailbox-pay" data-usa-mailbox-pay>
          <h4>Pay for your mailbox · ${esc(priceText)}</h4>
          ${walletLine}
          <p class="usa-mailbox-hint">Step 1: add money to your wallet. Step 2: press Create &amp; pay ${esc(price)} to take ${esc(price)} from your wallet.</p>
        </div>
        <button class="usa-btn usa-btn--primary" type="button" data-usa-mailbox-create data-mailbox-board="${esc(targetBoardId)}">Create &amp; pay ${esc(price)}</button>
        <div class="usa-mailbox-keys" data-usa-mailbox-keys>
          <h4>Your mailbox keys</h4>
          <p class="usa-mailbox-hint" data-usa-mailbox-keys-status>Your browser keeps your mailbox private key. Download the key file or save the key to your password manager; the relay never sees the private key.</p>
          <p class="usa-mailbox-key">Public key <code data-usa-mailbox-pubkey>created on your first mailbox</code></p>
          <div class="usa-mailbox-actions">
            <button class="usa-btn" type="button" data-usa-mailbox-export>Download keys</button>
            <button class="usa-btn" type="button" data-usa-mailbox-save-passwords>Save key to Apple Passwords / Google Password Manager</button>
            <button class="usa-btn" type="button" data-usa-mailbox-import>Upload key file</button>
          </div>
          <input type="file" accept="application/json,.json" data-usa-mailbox-keyfile hidden>
          <label class="usa-field" for="usa-mailbox-pubkey-input"><span>Or use your own public key</span>
            <input id="usa-mailbox-pubkey-input" data-usa-mailbox-pubkey-input type="text" placeholder="Paste your 65-byte base64 mailbox public key" autocomplete="off">
          </label>
          <button class="usa-btn" type="button" data-usa-mailbox-use-pubkey>Use public key</button>
        </div>
        <details class="usa-mailbox-howto">
          <summary>How to create and pay for a mailbox</summary>
          <ol>
            <li>Allow location so the map finds your tile.</li>
            <li>Your browser creates your mailbox key pair. Press Save key to Apple Passwords / Google Password Manager, or Download keys and keep the file private, or upload a saved key file, or paste a public key you already own.</li>
            <li>Pay: add money to your wallet with an Add button. With Stripe keys set, the Add button opens Stripe Checkout for a card payment. With Circle keys set, it opens a Circle USDC checkout page; pay the exact USDC amount on BASE and wait for confirmation. With no payment keys, no Add button appears and the relay refuses top-ups; local play money needs USA_PAYMENT_PROVIDER=demo and says “Demo mode — no real charge”.</li>
            <li>Type a mailbox name (unique on this tile) and press Create &amp; pay. ${esc(price)} goes from your wallet for ${mailboxCfg.periodDays} days.</li>
            <li>To renew, open your mailbox and press Renew — ${esc(price)}. Messages open only with the key that matches the mailbox public key; the relay never sees plaintext.</li>
          </ol>
        </details>
        <p class="usa-mailbox-hint">A mailbox costs ${esc(priceText)} (${esc(price)}) from your wallet and must be renewed to stay active. Add funds to your wallet with the Add buttons above. Anyone within ${usaContract.board.radiusMeters} m of this tile can leave an encrypted text, image, or video for its owner.</p>
      </div>
      <p class="usa-post-status" id="usa-mailbox-status" role="status"></p>
      <h4 class="usa-posts-title">All mailboxes for this map tile</h4>
      ${cards ? `<ul class="usa-mailbox-list">${cards}</ul>` : '<p class="usa-mailbox-empty">No mailboxes on this tile yet. Create the first one.</p>'}
    </section>`;
}

function usaSampleBoardHtml(u, board) {
  const posts = Array.isArray(u.viewedPosts) ? u.viewedPosts : [];
  const postCards = posts.map(usaPostHtml).join("\n        ");
  return `<section class="usa-board usa-board--sample" aria-labelledby="usa-board-title">
      <div class="usa-board-head">
        <h3 id="usa-board-title">${esc(board.name)} board <span class="usa-badge usa-badge--sample">Sample</span></h3>
        <span class="usa-board-count">${posts.length} ${posts.length === 1 ? "post" : "posts"}</span>
      </div>
      <p class="usa-board-meta">${esc(board.address)} · ${esc(board.boardId)}</p>
      ${usaGuideHtml(board, u)}
      <h4 class="usa-posts-title">Posts on this board</h4>
      <div class="usa-posts" id="usa-posts">${postCards || `<p class="usa-posts-empty">No posts on this board yet.</p>`}</div>
    </section>`;
}

function usaControlsHtml(m) {
  const u = m.usa;
  const posts = Array.isArray(u.posts) ? u.posts : [];
  const hasLocation = u.userLng !== null && u.userLat !== null;
  const canPost = Boolean(u.canPost && hasLocation && u.boardId);
  const viewed = u.viewBoard && u.viewBoard !== u.boardId ? sampleBoardById(u.viewBoard) : null;
  const crumbs = [
    `<button class="${cls("usa-crumb", u.level === "country" && "is-current")}" type="button" data-usa-reset${u.level === "country" ? ' aria-current="location"' : ""}>USA</button>`,
    u.stateName ? `<span class="usa-crumb-sep" aria-hidden="true">›</span><span class="usa-crumb">${esc(u.stateName)}</span>` : "",
    u.city ? `<span class="usa-crumb-sep" aria-hidden="true">›</span><span class="usa-crumb">${esc(u.city)}</span>` : "",
    u.address
      ? `<span class="usa-crumb-sep" aria-hidden="true">›</span><span class="usa-crumb usa-crumb--address">${esc(truncateLabel(u.address, 70))}</span>`
      : "",
  ].join("");
  const postCards = posts.map(usaPostHtml).join("\n        ");
  // Message-board pins for the map: one per sample board plus the user's board.
  // The count is the number of recent messages the board keeps (newest first).
  const sampleCounts = u.sampleCounts || {};
  const pins = sampleBoards.map((item) => ({
    id: item.id,
    boardId: item.boardId,
    kind: "sample",
    name: item.name,
    center: item.center,
    count: Number.isFinite(Number(sampleCounts[item.id]))
      ? Number(sampleCounts[item.id])
      : sampleBoardPosts(item).length,
  }));
  if (u.boardId && hasLocation) {
    pins.unshift({
      id: "own",
      boardId: u.boardId,
      kind: "location",
      name: "Your location board",
      center: { lng: u.boardLng, lat: u.boardLat },
      count: posts.length,
    });
  }
  const boardData = {
    boardId: u.boardId || "",
    center: hasLocation ? { lng: u.boardLng, lat: u.boardLat } : null,
    posts,
    pins,
  };
  const viewData = viewed
    ? {
        id: viewed.id,
        boardId: viewed.boardId,
        name: viewed.name,
        center: viewed.center,
        posts: Array.isArray(u.viewedPosts) ? u.viewedPosts : [],
      }
    : null;
  // Mailbox tab context: the viewed sample board's tile, or the location tile.
  const mailTargetBoardId = viewed ? viewed.boardId : u.boardId || "";
  const mailCell = mailTargetBoardId ? parseBoardId(mailTargetBoardId) : null;
  const mailTargetCenter = mailCell
    ? boardCenterAtCell(mailCell.x, mailCell.y)
    : hasLocation
      ? { lng: u.boardLng, lat: u.boardLat }
      : null;
  const mailboxInRange = Boolean(
    mailTargetCenter &&
      hasLocation &&
      canPostToBoard({ lng: u.userLng, lat: u.userLat }, mailTargetCenter, usaContract.board.radiusMeters),
  );
  const mailboxes = Array.isArray(u.mailboxes) ? u.mailboxes : [];
  const onMailboxes = u.panelTab === "mailboxes";
  const panelTabs = `<div class="usa-panel-tabs" role="tablist" aria-label="Board panel">
      <button class="${cls("usa-panel-tab", !onMailboxes && "is-active")}" type="button" role="tab" aria-selected="${ariaBool(!onMailboxes)}" data-usa-panel-tab="board">Board</button>
      <button class="${cls("usa-panel-tab", onMailboxes && "is-active")}" type="button" role="tab" aria-selected="${ariaBool(onMailboxes)}" data-usa-panel-tab="mailboxes">Mailboxes <span class="usa-tab-count">${mailboxes.length}</span></button>
    </div>`;
  const rule = canPost
    ? `You are ${u.distanceMeters ?? 0} m from this board’s center. You can post here.`
    : hasLocation
      ? `You are ${u.distanceMeters ?? "?"} m from the board center. Posting needs you within ${usaContract.board.radiusMeters} m.`
      : "Posting is off until your location is known.";
  const userBoardHtml = `<section class="usa-board" aria-labelledby="usa-board-title">
      <div class="usa-board-head">
        <h3 id="usa-board-title">Your location board</h3>
        <span class="usa-board-count">${posts.length} ${posts.length === 1 ? "post" : "posts"}</span>
      </div>
      ${u.boardId
        ? `<p class="usa-board-meta">${esc(u.boardId)} · one board per map cell. You can post only within ${usaContract.board.radiusMeters} m of its center.</p>`
        : `<p class="usa-board-meta">Allow location to find the board where you are.</p>`}
      <p class="${cls("usa-board-rule", canPost ? "is-allowed" : "is-blocked")}" id="usa-board-rule">${esc(rule)}</p>
      ${u.postError ? `<p class="usa-post-error" id="usa-post-error" role="alert">${esc(u.postError)}</p>` : ""}
      <form class="usa-quick" id="usa-quick-form">
        <label class="sr-only" for="usa-quick-note">Leave a message on this board</label>
        <textarea id="usa-quick-note" name="text" rows="1" maxlength="${usaContract.board.maxTextLength}" placeholder="Leave a message on this board…"></textarea>
        <button class="usa-btn usa-btn--primary" type="submit" id="usa-quick-submit"${canPost ? "" : " disabled"}>Send</button>
      </form>
      <p class="usa-post-status" id="usa-quick-status" role="status"></p>
      <p class="usa-board-hint">Write a short public message and press Send. Open More options for a snapshot, video, or a sealed post. Tap a message-board pin on the map to open that board here.</p>
      <details class="usa-more">
        <summary>More options: snapshot, video, or sealed post</summary>
      <form class="usa-post-form" id="usa-post-form">
        <label class="usa-field" for="usa-kind"><span>Post type</span>
          <select id="usa-kind" name="kind">
            <option value="note">Short note</option>
            <option value="snapshot">Snapshot (photo)</option>
            <option value="video">Short video</option>
          </select>
        </label>
        <label class="usa-field" for="usa-note"><span>Note (up to ${usaContract.board.maxTextLength} characters)</span>
          <textarea id="usa-note" name="text" rows="2" maxlength="${usaContract.board.maxTextLength}" placeholder="What should people nearby know?"></textarea>
        </label>
        <label class="usa-field" for="usa-media"><span>Snapshot (up to 5 MB) or video (up to 25 MB)</span>
          <input id="usa-media" name="media" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime">
        </label>
        <fieldset class="usa-visibility">
          <legend>Who can read it?</legend>
          <label><input type="radio" name="visibility" value="public" checked> Public — stored as plaintext on the board</label>
          <label><input type="radio" name="visibility" value="zk"> Zero-knowledge — sealed on your device; only people with the passphrase can open it</label>
        </fieldset>
        <label class="usa-field" for="usa-passphrase"><span>Passphrase for zero-knowledge (8 or more characters)</span>
          <input id="usa-passphrase" name="passphrase" type="password" minlength="8" autocomplete="new-password" placeholder="Share it only with people you trust">
        </label>
        <input type="hidden" id="usa-user-lng" name="lng" value="${u.userLng ?? ""}">
        <input type="hidden" id="usa-user-lat" name="lat" value="${u.userLat ?? ""}">
        <p class="usa-post-status" id="usa-post-status" role="status"></p>
        <button class="usa-btn usa-btn--primary" type="submit" id="usa-post-submit"${canPost ? "" : " disabled"}>Post to my board</button>
      </form>
      </details>
      <h4 class="usa-posts-title">Posts on this board</h4>
      <div class="usa-posts" id="usa-posts">${postCards || `<p class="usa-posts-empty">No posts on this board yet.</p>`}</div>
    </section>`;
  const panelBody = onMailboxes
    ? usaMailboxesHtml(u, {
        targetBoardId: mailTargetBoardId,
        targetCenter: mailTargetCenter,
        inRange: mailboxInRange,
        hasLocation,
      })
    : viewed
      ? usaSampleBoardHtml(u, viewed)
      : userBoardHtml;
  return `<aside class="${cls("usa-controls", viewed && "is-sample")}" id="usa-controls" aria-label="Map and board panel" data-level="${esc(u.level)}" data-state-code="${esc(u.stateCode)}" data-city="${esc(u.city)}" data-address="${esc(u.address)}" data-board="${esc(u.boardId)}" data-can-post="${ariaBool(canPost)}" data-view-board="${esc(viewed ? viewed.id : "")}">
    <nav class="usa-breadcrumb" aria-label="Map location">${crumbs}</nav>
    <form class="usa-search-form" id="usa-search-form" role="search" autocomplete="off">
      <label class="sr-only" for="usa-search-input">Search a restaurant, city, or address in the USA</label>
      <input id="usa-search-input" name="q" type="search" placeholder="Restaurant, city, or street address in the USA" spellcheck="false">
      <button class="usa-btn" type="submit">Search</button>
    </form>
    <p class="usa-search-status" id="usa-search-status" role="status">${esc(u.notice || "")}</p>
    <div class="usa-map-actions" role="group" aria-label="Map controls">
      <button class="usa-btn usa-btn--primary" type="button" data-usa-locate>Use my location</button>
      <button class="usa-btn" type="button" data-usa-zoom="in" aria-label="Zoom in">+</button>
      <button class="usa-btn" type="button" data-usa-zoom="out" aria-label="Zoom out">−</button>
    </div>
    ${panelTabs}
    ${panelBody}
    <script type="application/json" id="usa-board-data">${jsonForScript(boardData)}</script>
    ${viewData ? `<script type="application/json" id="usa-view-board-data">${jsonForScript(viewData)}</script>` : ""}
  </aside>`;
}

/** Compact floating bar over the full-screen map: brand and the app tabs. */
function usaAppbar() {
  const tabs = SECTION_TABS.map((tab) => {
    const current = tab.id === "usa";
    return `<a class="${cls("usa-appbar-link", current && "is-active")}" href="#${tab.id}"${current ? ' aria-current="page"' : ""}>${tab.label}</a>`;
  }).join("");
  return `<nav class="usa-appbar" aria-label="Foodienod sections">
    <a class="usa-appbar-brand" href="#studio" aria-label="Foodienod home"><span class="brand-mark" aria-hidden="true">F</span><span class="brand-word">Foodienod</span></a>
    <div class="usa-appbar-links">${tabs}</div>
  </nav>`;
}

function usaSection(m) {
  return `<section class="section usa-section section-panel" id="usa" role="tabpanel" aria-labelledby="tab-usa" data-section-panel hidden>
  <h2 class="sr-only">USA map and location boards</h2>
  <div class="usa-shell">
    <div class="usa-canvas" id="usa-canvas" role="application" aria-label="Interactive map of the USA with restaurants and message boards"></div>
    ${usaAppbar()}
    ${usaControlsHtml(m)}
  </div>
</section>`;
}

function spatialData(m) {
  const scene = spatialScene(m);
  return {
    nodes: scene.nodes,
    edges: scene.edges,
    view: SPATIAL_VIEW,
    selectedDishIds: m.selectedDishIds,
    focus: m.spatialFocus,
  };
}

function spatialControls() {
  const rotate = [
    { label: "↺", aria: "Rotate left", dyaw: -0.3, dpitch: 0 },
    { label: "↻", aria: "Rotate right", dyaw: 0.3, dpitch: 0 },
    { label: "↑", aria: "Tilt up", dyaw: 0, dpitch: -0.22 },
    { label: "↓", aria: "Tilt down", dyaw: 0, dpitch: 0.22 },
  ];
  const zoom = [
    { label: "+", aria: "Zoom in", direction: "in" },
    { label: "−", aria: "Zoom out", direction: "out" },
    { label: "Fit", aria: "Reset the 3D view", direction: "reset", fit: true },
  ];
  return `<div class="spatial-controls" id="spatial-controls" role="group" aria-label="3D view controls">
    <div class="spatial-pad">
      ${rotate
        .map(
          (item) =>
            `<button class="map-btn spatial-btn" type="button" data-spatial-rotate="${item.dyaw},${item.dpitch}" aria-label="${esc(item.aria)}">${item.label}</button>`,
        )
        .join("")}
    </div>
    <div class="spatial-pad">
      ${zoom
        .map(
          (item) =>
            `<button class="${cls("map-btn", item.fit ? "map-btn--fit" : "spatial-btn")}" type="button" data-spatial-zoom="${item.direction}" aria-label="${esc(item.aria)}">${item.label}</button>`,
        )
        .join("")}
    </div>
  </div>`;
}

function spatialPanel(m) {
  const focus = m.spatialFocus;
  const scene = spatialScene(m);
  if (focus?.kind === "ingredient") {
    const key = focus.id;
    const name = ingredientLabel(m, key);
    const description = getCatalogItem(key, m.dbIngredients)?.description ?? "";
    const dishNodes = new Map(
      scene.nodes.filter((node) => node.type === "dish").map((node) => [node.dishId ?? "", node]),
    );
    const dishIds = [...new Set(scene.edges.filter((edge) => edge.ingredientKey === key).map((edge) => edge.dishId))];
    const dishes = dishIds
      .map((dishId) => ({ dishId, label: dishNodes.get(dishId)?.label ?? dishId }))
      .sort((a, b) => a.label.localeCompare(b.label));
    return `<div class="spatial-panel-head">
      <div>
        <p class="eyebrow">Ingredient sphere</p>
        <h3 class="spatial-panel-title">${esc(name)}</h3>
        ${description ? `<p class="spatial-panel-meta">${esc(description)}</p>` : ""}
      </div>
      <button class="btn btn--ghost btn--small" type="button" data-spatial-clear hx-post="/htmx/spatial-node" hx-vals='${esc(JSON.stringify({ kind: "ingredient", id: key }))}' ${appTarget}>Clear focus</button>
    </div>
    <div class="spatial-panel-col">
      <h4>Used in ${dishes.length} ${dishes.length === 1 ? "dish" : "dishes"}</h4>
      ${
        dishes.length
          ? `<div class="spatial-dish-links">${dishes
              .map(
                (item) =>
                  `<button class="spatial-dish-btn" type="button" data-select-dish="${esc(item.dishId)}" hx-post="/htmx/spatial-node" hx-vals='${esc(JSON.stringify({ kind: "dish", id: item.dishId }))}' ${appTarget}>${esc(item.label)} <span aria-hidden="true">→</span></button>`,
              )
              .join("")}</div>`
          : '<p class="spatial-empty">No dish in this view uses this ingredient.</p>'
      }
    </div>`;
  }
  return `<div class="spatial-panel-head">
    <div>
      <p class="eyebrow">Explore</p>
      <h3 class="spatial-panel-title">Turn the dish cloud.</h3>
      <p class="spatial-panel-copy">Dishes sit on the inner shell as plate models, and ingredients sit on the outer shell as spheres. Drag the scene to rotate it, or use the view pad. Drag a model to move it freely anywhere in the view. Double-click a dish model to add it to Selected dishes and read its recipe in the window over the graph. Double-click an ingredient sphere to see which dishes use it.</p>
    </div>
    <span class="spatial-view-note">${esc(viewNoteText(SPATIAL_VIEW))}</span>
  </div>
  <div class="spatial-panel-grid spatial-panel-grid--tips">
    <div class="spatial-panel-col">
      <h4>How to read it</h4>
      <ul class="spatial-tips">
        <li>A plate is one dish model. A sphere is one ingredient.</li>
        <li>Each line is a link between a dish and an ingredient it uses.</li>
        <li>Nearer shapes are larger and drawn on top; farther shapes are smaller.</li>
      </ul>
    </div>
    <div class="spatial-panel-col">
      <h4>Controls</h4>
      <ul class="spatial-tips">
        <li>Drag a model to move it freely, or drag empty space to turn the cloud.</li>
        <li>Use the pad to rotate, tilt, zoom, and reset the view. Arrow keys on a model turn the view.</li>
        <li>Double-click a dish again, or select Clear all in the window, to see the whole cloud.</li>
      </ul>
    </div>
  </div>`;
}

export function viewNoteText(view) {
  return `Yaw ${Math.round((view.yaw * 180) / Math.PI)}° · Tilt ${Math.round((view.pitch * 180) / Math.PI)}° · Zoom ${view.zoom.toFixed(2)}×`;
}

function spatialSection(m) {
  const scene = spatialScene(m);
  const dishCount = scene.nodes.filter((node) => node.type === "dish").length;
  const ingredientCount = scene.nodes.length - dishCount;
  const data = spatialData(m);
  return `<section class="section spatial-section section-panel" id="3d" role="tabpanel" aria-labelledby="tab-3d" data-section-panel hidden>
  <div class="sr-only">
    <p class="eyebrow">3D dish models</p>
    <h2 id="spatial-title">Dishes and ingredients in three dimensions.</h2>
    <p>Every dish is a plate model and every ingredient is a sphere. The links between them form a 3D graph you can turn, tilt, and zoom. ${dishCount} dishes and ${ingredientCount} ingredients.</p>
  </div>
  <div class="spatial-frame">
    <div class="graph-topline">
      <div class="graph-legend" aria-label="3D graph legend">
        <span class="legend-item"><i class="legend-dot legend-dot--dish" aria-hidden="true"></i>Dish model</span>
        <span class="legend-item"><i class="legend-dot legend-dot--ingredient" aria-hidden="true"></i>Ingredient</span>
        <span class="legend-item"><i class="legend-dot legend-dot--pick" aria-hidden="true"></i>Focused link</span>
      </div>
      <p class="graph-source" id="spatial-source" aria-live="polite">${esc(sourceNote(m))}</p>
    </div>
    <div class="spatial-canvas">
      <div class="spatial-stage" id="spatial-stage" aria-label="3D graph of dish models and ingredients"></div>
      ${spatialControls()}
    </div>
  </div>
  <div class="container spatial-info" id="spatial-info">
    <aside class="spatial-panel" aria-live="polite">
      ${spatialPanel(m)}
    </aside>
  </div>
  <script type="application/json" id="spatial-data">${jsonForScript(data)}</script>
</section>`;
}

// ---------------------------------------------------------------------------
// Community
// ---------------------------------------------------------------------------

function highlightsBlock() {
  return `<div class="highlights" aria-label="Chef highlights">
    <div class="highlights-grid" id="highlights-grid">
      ${highlights
        .map((highlight, index) => {
          const dish = seedDishes.find((item) => item.id === highlight.dishId);
          if (!dish) return "";
          const firstName = highlight.name.replace(/^Chef\s+/i, "").split(" ")[0];
          return `<article class="${cls("highlight-card", index === 0 && "highlight-card--dark", `theme-${highlight.theme}`)}">
        <div class="highlight-art" aria-hidden="true"><span class="highlight-emoji">${esc(highlight.emoji)}</span></div>
        <div class="highlight-body">
          <p class="eyebrow">${esc(highlight.period)}</p>
          <h3>${esc(highlight.name)}</h3>
          <p class="highlight-kitchen">${esc(highlight.kitchen)}</p>
          <p class="highlight-quote">“${esc(highlight.quote)}”</p>
          <button class="highlight-link" type="button" data-select-dish="${esc(dish.id)}" hx-post="/htmx/dish-toggle" hx-vals='${esc(JSON.stringify({ id: dish.id }))}' ${appTarget}>See ${esc(firstName)}’s dish <span aria-hidden="true">→</span></button>
        </div>
      </article>`;
        })
        .join("\n      ")}
    </div>
  </div>`;
}

function feedCard(m, item) {
  const dish = findDish(m, m.searchDishes, item.dishId);
  if (!dish) return "";
  const isChef = item.kind === "chef";
  const supported = m.feedSupport.includes(item.id);
  const count = baseEngagement(item) + (supported ? 1 : 0);
  const badge = item.local
    ? item.recipePost
      ? "New recipe"
      : "Your note"
    : isChef
      ? "Chef’s test"
      : item.isNew
        ? "New"
        : "Tasting note";
  const fresh = Boolean(item.local || item.isNew || isChef);
  const placeLine = isChef
    ? [item.place || dish.cuisine, item.stage].filter(Boolean).join(" · ")
    : [item.place || dish.cuisine, dish.country].filter(Boolean).join(" · ");
  const tags = item.tags ?? [];
  const supportLabel = supported ? (isChef ? "Backed" : "Liked") : isChef ? "Back this dish" : "Like";
  return `<article class="feed-card card" data-feed-id="${esc(item.id)}" tabindex="-1" aria-labelledby="feed-author-${esc(item.id)}">
    <span class="${cls("feed-badge", fresh && "feed-badge--fresh")}">${esc(badge)}</span>
    <header class="feed-head">
      <span class="avatar theme-${esc(item.theme)}" aria-hidden="true">${esc(item.avatar)}</span>
      <div>
        <h3 id="feed-author-${esc(item.id)}">${esc(item.author)}</h3>
        <p>${esc(`${item.role} · ${item.time}`)}</p>
      </div>
    </header>
    <button class="feed-dish" type="button" data-select-dish="${esc(dish.id)}" aria-label="Select ${esc(dish.name)} to view its recipe" hx-post="/htmx/dish-toggle" hx-vals='${esc(JSON.stringify({ id: dish.id }))}' ${appTarget}>
      <span class="feed-dish-emoji theme-${esc(dish.theme)}" aria-hidden="true">${esc(dish.emoji)}</span>
      <span class="feed-dish-copy"><strong>${esc(dish.name)}</strong><small>${esc(placeLine)}</small></span>
      <span class="feed-dish-go" aria-hidden="true">Recipe →</span>
    </button>
    <p class="feed-note">${esc(item.note)}</p>
    ${tags.length ? `<div class="post-tags feed-tags">${tags.map((tag) => `<span class="tag">${esc(tag)}</span>`).join("")}</div>` : ""}
    <footer class="feed-foot">
      <button class="${cls("support-btn", supported && "is-active")}" type="button" data-support-feed="${esc(item.id)}" aria-pressed="${ariaBool(supported)}" hx-post="/htmx/support" hx-vals='${esc(JSON.stringify({ id: item.id }))}' ${appTarget}>
        ${ICON_HEART}<span class="support-label">${esc(supportLabel)}</span><span class="support-count">${count}</span>
      </button>
      <span class="feed-foot-note">${isChef ? "Help shape the dish" : "Tasting note"}</span>
    </footer>
  </article>`;
}

function communitySection(m) {
  const visible = visibleFeed(m);
  const cards = visible.map((item) => feedCard(m, item)).filter(Boolean);
  const dishOptions = [
    ...m.localRecipes,
    ...(m.dbDishes.length ? m.dbDishes : seedDishes),
    ...m.extraDishes,
  ].filter((dish, index, list) => list.findIndex((item) => item.id === dish.id) === index);
  return `<section class="section community section-panel" id="community" role="tabpanel" aria-labelledby="tab-community" data-section-panel hidden>
  <div class="container">
    <div class="section-head">
      <div>
        <p class="eyebrow">Community table</p>
        <h2 id="community-title">What’s new, what’s loved, who’s cooking.</h2>
        <p>Follow honest tasting notes, back a chef’s test dish, and add your own bite to the table.</p>
      </div>
      <span class="section-count" id="feed-count" aria-live="polite">${pluralize(visible.length, "post")}</span>
    </div>
    ${highlightsBlock()}
    <div class="feed-layout">
      <div class="feed-main">
        <div class="feed-toolbar">
          <div class="segmented" id="feed-tabs" role="group" aria-label="Feed view">
            ${["popular", "new"]
              .map((tab) => {
                const active = m.feedTab === tab;
                return `<button class="${cls("segment", active && "is-active")}" type="button" data-feed-tab="${tab}" aria-pressed="${ariaBool(active)}" hx-post="/htmx/feed-tab" hx-vals='${esc(JSON.stringify({ tab }))}' ${appTarget}>${tab === "popular" ? "Popular" : "New"}</button>`;
              })
              .join("")}
          </div>
          <p class="feed-toolbar-note">Tap any dish to open its recipe and steps.</p>
        </div>
        <div class="feed-grid" id="feed-grid">${cards.length ? cards.join("\n") : '<p class="search-empty">No posts yet. Share the first note.</p>'}</div>
      </div>
      <aside class="community-aside">
        <form class="composer card" id="post-form" novalidate hx-post="/htmx/post" ${appTarget}>
          <p class="eyebrow eyebrow--terracotta">Add to the table</p>
          <h3>Share a tasting note</h3>
          <div class="field">
            <label for="post-name">Your name <span>optional</span></label>
            <input id="post-name" name="author" type="text" maxlength="30" placeholder="e.g. Sam" autocomplete="name" value="${esc(m.postAuthor)}">
          </div>
          <div class="field">
            <label for="post-dish">What did you eat?</label>
            <select id="post-dish" name="dish" required aria-invalid="${m.postErrorField === "dish" ? "true" : "false"}">
              <option value="">Choose a dish</option>
              ${dishOptions
                .map(
                  (dish) =>
                    `<option value="${esc(dish.id)}" ${m.postDishId === dish.id ? "selected" : ""}>${esc(`${dish.name} — ${dish.country}`)}</option>`,
                )
                .join("")}
            </select>
          </div>
          <div class="field">
            <label for="post-note">Your note</label>
            <textarea id="post-note" name="note" rows="4" maxlength="240" placeholder="What made it memorable?" required aria-invalid="${m.postErrorField === "note" ? "true" : "false"}">${esc(m.postNote)}</textarea>
          </div>
          <p class="form-hint">One honest bite. Skip the score out of ten.</p>
          <p class="form-error" id="post-error" role="alert" ${hidden(!m.postError)}>${esc(m.postError)}</p>
          <button class="btn btn--primary btn--full" type="submit">Post my note</button>
          <p class="form-alt">Have a full dish to share? <button class="link-btn" type="button" data-open-submit hx-post="/htmx/submit-open" ${appTarget}>Submit a recipe</button></p>
        </form>
        <div class="house-rules card">
          <p class="eyebrow eyebrow--terracotta">House rules</p>
          <ul>
            <li>Say what you tasted, not who you are mad at.</li>
            <li>One honest note beats a score out of ten.</li>
            <li>Keep private details out. This is a public table.</li>
          </ul>
        </div>
      </aside>
    </div>
  </div>
</section>`;
}

// ---------------------------------------------------------------------------
// Local offers
// ---------------------------------------------------------------------------

function offerCard(m, offer) {
  const saved = m.savedOffers.includes(offer.id);
  const copyState = m.copy && m.copy.code === offer.code ? m.copy.status : null;
  const copyText =
    copyState === "copied"
      ? `${ICON_CHECK}<span>Copied</span>`
      : copyState === "error"
        ? "<span>Copy failed</span>"
        : `${ICON_COPY}<span>Copy</span>`;
  return `<article class="offer-card theme-${esc(offer.theme)}" data-offer-id="${esc(offer.id)}">
    <div class="offer-top">
      <span class="offer-emoji" aria-hidden="true">${esc(offer.emoji)}</span>
      <button class="${cls("save-btn", saved && "is-saved")}" type="button" data-save-offer="${esc(offer.id)}" aria-pressed="${ariaBool(saved)}" hx-post="/htmx/offer-save" hx-vals='${esc(JSON.stringify({ id: offer.id }))}' ${appTarget}>${ICON_BOOKMARK}<span class="save-label">${saved ? "Saved" : "Save offer"}</span></button>
    </div>
    <div class="offer-body">
      <p class="offer-restaurant">${esc(offer.restaurant)} <span>· ${esc(offer.kind)} · ${esc(offer.area)}</span></p>
      <h3>${esc(offer.title)}</h3>
      <p class="offer-desc">${esc(offer.description)}</p>
      <p class="offer-terms">${esc(offer.terms)}</p>
    </div>
    <div class="offer-footer">
      <button class="${cls("code-btn", copyState === "copied" && "is-copied", copyState === "error" && "is-copy-error")}" type="button" data-copy-code="${esc(offer.code)}" data-offer-id="${esc(offer.id)}" aria-label="Copy promo code ${esc(offer.code)} from ${esc(offer.restaurant)}">
        <span class="code-text">${esc(offer.code)}</span>
        <span class="copy-text">${copyText}</span>
      </button>
      <span class="offer-stamp">Demo offer</span>
    </div>
  </article>`;
}

function localSection(m) {
  const visible = visibleOffers(m);
  return `<section class="section local section-panel" id="local" role="tabpanel" aria-labelledby="tab-local" data-section-panel hidden>
  <div class="container">
    <div class="section-head">
      <div>
        <p class="eyebrow">Around the corner</p>
        <h2 id="local-title">Local kitchens, little extras.</h2>
        <p>A small taste of what is nearby. Save an offer, copy the code, and show it at the table.</p>
      </div>
      <span class="section-count"><strong id="offer-save-count">${m.savedOffers.length}</strong> saved</span>
    </div>
    <div class="area-row">
      <div class="area-filters" id="area-filters" role="group" aria-label="Filter offers by area">
        ${AREAS.map((area) => {
          const active = m.activeArea === area;
          return `<button class="${cls("area-chip", active && "is-active")}" type="button" data-area="${esc(area)}" aria-pressed="${ariaBool(active)}" hx-post="/htmx/area" hx-vals='${esc(JSON.stringify({ area }))}' ${appTarget}>${area === "all" ? "All areas" : esc(area)}</button>`;
        }).join("")}
      </div>
      <p class="demo-note">Sample offers from fictional kitchens.</p>
    </div>
    <div class="offers-grid" id="offers-grid">${visible.map((offer) => offerCard(m, offer)).join("\n")}</div>
  </div>
</section>`;
}

// ---------------------------------------------------------------------------
// Submit recipe dialog
// ---------------------------------------------------------------------------

function submitDialog(m) {
  const s = m.submit;
  const invalid = (field) => (m.submitErrorField === field ? "true" : "false");
  const field = (id, name, label, opts = {}) => {
    const { type = "text", maxlength = "", placeholder = "", autocomplete = "", required = false, wide = false, rows = 2 } = opts;
    const value = s[name] ?? "";
    const attrs = `id="${id}" name="s_${name}" ${type === "textarea" ? "" : `type="${type}"`} ${maxlength ? `maxlength="${maxlength}"` : ""} placeholder="${esc(placeholder)}" ${autocomplete ? `autocomplete="${autocomplete}"` : ""} ${required ? "required" : ""} aria-invalid="${invalid(name)}"`;
    return `<div class="${cls("field", wide && "field--wide")}">
      <label for="${id}">${label}</label>
      ${
        type === "textarea"
          ? `<textarea ${attrs} rows="${rows}">${esc(value)}</textarea>`
          : `<input ${attrs} value="${esc(value)}">`
      }
    </div>`;
  };
  return `<dialog class="submit-dialog" id="submit-dialog" aria-labelledby="submit-title" data-open="${ariaBool(s.open)}">
    <form class="submit-shell" id="submit-form" novalidate hx-post="/htmx/submit-recipe" ${appTarget}>
      <div class="submit-head">
        <div>
          <p class="eyebrow eyebrow--terracotta">Add to Foodienod</p>
          <h2 id="submit-title">Share a recipe</h2>
          <p>Tell us the dish, where it comes from, and the story behind it. It will be saved in this browser for this prototype.</p>
        </div>
        <button class="dialog-close" type="button" data-close-submit aria-label="Close recipe form" hx-post="/htmx/submit-close" ${appTarget}>${ICON_X}</button>
      </div>
      <div class="submit-grid">
        ${field("submit-name", "name", "Dish name", { maxlength: 60, placeholder: "e.g. Lemon Orzo", required: true })}
        ${field("submit-author", "author", 'Your name <span>optional</span>', { maxlength: 30, placeholder: "e.g. Sam", autocomplete: "name" })}
        ${field("submit-country", "country", "Country", { maxlength: 40, placeholder: "e.g. Greece", required: true })}
        ${field("submit-origin", "origin", 'Origin or region <span>optional</span>', { maxlength: 60, placeholder: "e.g. Crete" })}
        ${field("submit-story", "story", "Story behind the dish", { type: "textarea", rows: 2, maxlength: 360, placeholder: "Where did it come from? Who taught you to make it?", required: true, wide: true })}
        ${field("submit-ingredients", "ingredients", 'Ingredients <span>one per line: Ingredient | amount</span>', { type: "textarea", rows: 5, placeholder: "Orzo | 200 g\nLemon | 1, zested and juiced\nFeta | 100 g, crumbled", required: true, wide: true })}
        ${field("submit-steps", "steps", 'Steps <span>one step per line</span>', { type: "textarea", rows: 5, placeholder: "Boil the orzo until just tender.\nToss with lemon, olive oil, and feta.\nFinish with herbs and black pepper.", required: true, wide: true })}
      </div>
      <p class="form-error" id="submit-error" role="alert" ${hidden(!m.submitError)}>${esc(m.submitError)}</p>
      <div class="submit-actions">
        <p class="form-hint">Minimum 2 ingredients and 3 steps. Saved only on this device for now.</p>
        <div class="submit-buttons">
          <button class="btn btn--ghost" type="button" data-close-submit hx-post="/htmx/submit-close" ${appTarget}>Cancel</button>
          <button class="btn btn--primary" type="submit">Publish recipe</button>
        </div>
      </div>
    </form>
  </dialog>`;
}

// ---------------------------------------------------------------------------
// App fragment and full page
// ---------------------------------------------------------------------------

export function renderApp(m, opts = {}) {
  ensureLayout(m);
  const attrs = [
    `id="app-view"`,
    `class="app"`,
    `data-hydrated="${ariaBool(m.hydrated)}"`,
    opts.focus ? `data-focus="${esc(opts.focus)}"` : "",
    opts.gotoSection ? `data-goto-section="${esc(opts.gotoSection)}"` : "",
    opts.focusCard ? `data-focus-card="${esc(opts.focusCard)}"` : "",
    m.copy ? `data-copy-reset="${esc(m.copy.code)}"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  return `<div ${attrs}>${skipLink()}${header(m)}<main id="main">${studioSection(m, m.layout)}${spatialSection(m)}${communitySection(m)}${localSection(m)}${mapSection(m)}${usaSection(m)}</main>${footer()}${submitDialog(m)}${liveRegion(m)}${persistData(m)}<script type="application/json" id="node-summaries">${jsonForScript(nodeSummaries(m))}</script></div>`;
}

export function renderPage(m, opts = {}, entry = "assets/main.js") {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>Foodienod — Cook, share, and discover</title>
  <meta name="description" content="Foodienod links two or more ingredients into a dish, shares recipes with clear steps, and connects foodies, chefs, and local kitchens.">
  <meta name="theme-color" content="#ffffff">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="Foodienod">
  <link rel="icon" href="./assets/favicon.svg" type="image/svg+xml">
  <link rel="apple-touch-icon" href="./assets/icon-192.png">
  <link rel="manifest" href="./manifest.webmanifest">
  <link rel="stylesheet" href="./assets/styles.css">
  <link rel="stylesheet" href="./assets/sections.css">
  <link rel="stylesheet" href="./assets/maplibre-gl.css">
  <link rel="stylesheet" href="./assets/map.css">
  <link rel="stylesheet" href="./assets/usa-map.css">
</head>
<body id="top">
  <div id="app">${renderApp(m, opts)}</div>
  <noscript>Foodienod needs JavaScript to show the ingredient graph and recipes.</noscript>
  <script type="module" src="./${entry}"></script>
</body>
</html>`;
}

/**
 * Local Circle USDC checkout page: one-time deposit address, exact amount,
 * network warning, and a poller that waits for Circle to confirm the payment.
 */
function circleCheckoutHtml({ payment, address = "", chain = "BASE", expiresOn = "", returnUrl = "/" }) {
  const amount = `$${(Number(payment.amountMicros || 0) / 1_000_000).toFixed(2)}`;
  const paid = payment.status === "paid";
  const failed = payment.status === "failed";
  const statusText = paid ? "Payment confirmed. Your wallet is credited." : failed ? "This payment did not complete. Return to Foodienod and start again." : "Waiting for your USDC payment…";
  const expiry = expiresOn ? `Send before ${esc(expiresOn.replace("T", " ").slice(0, 16))} UTC.` : "Send the exact amount once.";
  const script = `
    (() => {
      const id = ${jsonForScript(payment.paymentId)};
      const statusEl = document.getElementById("pay-status");
      const addressEl = document.getElementById("pay-address");
      const addressBox = document.getElementById("pay-address-box");
      const returnLink = document.getElementById("pay-return");
      const copyBtn = document.getElementById("pay-copy");
      const show = (p) => {
        if (!p) return;
        if (p.address && addressEl) {
          addressEl.textContent = p.address;
          if (addressBox) addressBox.hidden = false;
          if (copyBtn) copyBtn.hidden = false;
        }
        if (p.status === "paid") {
          if (statusEl) statusEl.textContent = "Payment confirmed. Your wallet is credited.";
          if (returnLink) returnLink.hidden = false;
          return true;
        }
        if (p.status === "failed") {
          if (statusEl) statusEl.textContent = p.underpaid ? "The amount received was too low. Return to Foodienod and start again." : "This payment did not complete. Return to Foodienod and start again.";
          return true;
        }
        if (statusEl) statusEl.textContent = "Waiting for your USDC payment… This page checks again every 5 seconds.";
        return false;
      };
      const poll = async () => {
        try {
          const res = await fetch("/api/usa/payments/" + encodeURIComponent(id));
          const data = await res.json();
          if (data && data.payment && show(data.payment)) return;
        } catch {}
        setTimeout(poll, 5000);
      };
      if (copyBtn && addressEl) copyBtn.addEventListener("click", async () => {
        try { await navigator.clipboard.writeText(addressEl.textContent || ""); copyBtn.textContent = "Copied"; } catch { copyBtn.textContent = "Select and copy"; }
      });
      if (${paid ? "true" : "false"}) return;
      if (${failed ? "true" : "false"}) return;
      poll();
    })();
  `;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Pay ${esc(amount)} with USDC · Foodienod</title>
  <style>
    body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #f6fbfa; color: #12302e; }
    main { max-width: 620px; margin: 0 auto; padding: 24px 16px 48px; }
    .card { background: #fff; border: 1px solid #cde7e3; border-radius: 18px; padding: 22px; box-shadow: 0 8px 28px rgba(15, 118, 110, .08); }
    h1 { margin: 0 0 8px; font-size: 26px; }
    p { line-height: 1.5; }
    .amount { font-size: 34px; font-weight: 750; color: #0f766e; margin: 10px 0 4px; }
    .warn { background: #fff8e6; border: 1px solid #f0c36a; border-radius: 10px; padding: 10px 12px; }
    code { display: block; overflow-wrap: anywhere; background: #f0fdfa; border: 1px solid #99e0d8; border-radius: 10px; padding: 12px; font-size: 14px; }
    .row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin: 12px 0; }
    button, .button { font: inherit; font-weight: 650; border-radius: 10px; padding: 10px 14px; cursor: pointer; text-decoration: none; }
    button { border: 1px solid #0f766e; background: #0f766e; color: #fff; }
    .button { display: inline-block; border: 1px solid #0f766e; color: #0f766e; background: #fff; }
    .status { font-weight: 650; margin-top: 14px; }
    [hidden] { display: none !important; }
  </style>
</head>
<body>
<main>
  <div class="card" data-circle-checkout data-payment-id="${esc(payment.paymentId)}" data-chain="${esc(chain)}">
    <h1>Pay with USDC</h1>
    <p>Foodienod mailbox wallet top-up</p>
    <p class="amount">${esc(amount)} USDC</p>
    <p class="warn">Send <strong>USDC on ${esc(chain)} only</strong>. USDC on another network is not credited.</p>
    <div id="pay-address-box" ${address ? "" : "hidden"}>
      <p>Send exactly <strong>${esc(amount)} USDC</strong> to this one-time address:</p>
      <code id="pay-address">${esc(address || "Waiting for Circle to assign the deposit address…")}</code>
      <div class="row">
        <button type="button" id="pay-copy" ${address ? "" : "hidden"}>Copy address</button>
      </div>
    </div>
    <p>${expiry}</p>
    <p class="status" id="pay-status" role="status">${esc(statusText)}</p>
    <div class="row">
      <a class="button" id="pay-return" href="${esc(returnUrl)}" ${paid || failed ? "" : "hidden"}>Return to Foodienod</a>
    </div>
    <p>Keep this page open while you pay. Circle confirms the payment after the transfer settles.</p>
  </div>
</main>
<script>${script}</script>
</body>
</html>`;
}

export { circleCheckoutHtml, SECTION_IDS, mapControlsHtml, mapSection, usaControlsHtml, usaSection };
