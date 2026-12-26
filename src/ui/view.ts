// Root view and ingredient studio views for the Effect UI app.
import { Mount } from "effect/ui";
import { HtmlMount } from "effect/ui/html";
import { cleanText, normalizeIngredient } from "../logic.js";
import { pairings } from "./data";
import {
  ariaBool,
  dishLabelLines,
  dishSearchSubtitle,
  edgeGeometry,
  findDish,
  truncateLabel,
  type Dish,
  type Layout,
  type LayoutNode,
  type Pick,
} from "./data";
import { getMatchState, pickerItemList, popularNow, sourceNote } from "./derive";
import { Msg } from "./model";
import type { AppModel } from "./model";
import { communitySection, footer, localSection, submitDialog, type H } from "./sections";

// ---------------------------------------------------------------------------
// Header and front bar
// ---------------------------------------------------------------------------

const SECTION_TABS: ReadonlyArray<{ id: string; label: string }> = [
  { id: "studio", label: "Graph" },
  { id: "community", label: "Community" },
  { id: "local", label: "Local offers" },
];

function skipLink(h: H) {
  return h.a.class("skip-link").attr("href", "#main").children("Skip to content");
}

function header(h: H, m: AppModel) {
  return h.header.class("site-header").children(
    h.div.class("container", "header-inner").children(
      h.a
        .class("brand")
        .attr("href", "#studio")
        .attr("aria-label", "Foodienod home — open the ingredient graph")
        .children(
          h.span.class("brand-mark").attr("aria-hidden", "true").children("F"),
          h.span.class("brand-word").children("Foodienod"),
        ),
      h.button
        .class("header-cta")
        .attr("type", "button")
        .attr("data-open-submit", "")
        .on("click", () => Msg.SubmitDialogOpened())
        .children("Share a recipe"),
    ),
    h.nav.class("section-tabs-wrap").attr("aria-label", "Sections").children(
      h.div
        .class("container", "section-tabs")
        .attr("id", "section-tabs")
        .attr("role", "tablist")
        .attr("aria-label", "Foodienod sections")
        .on("keydown", ({ key, shift }) => Msg.SectionTabKey({ key, shift }))
        .children(
          SECTION_TABS.map((tab) => {
            const active = m.section === tab.id;
            return h.a
              .class("section-tab", active && "is-active")
              .attr("id", `tab-${tab.id}`)
              .attr("role", "tab")
              .attr("href", `#${tab.id}`)
              .attr("aria-controls", tab.id)
              .attr("aria-selected", ariaBool(active))
              .attr("tabindex", active ? "0" : "-1")
              .attr("data-section-tab", tab.id)
              .on("click", Msg.SectionShown({ section: tab.id }), { preventDefault: true })
              .children(tab.label);
          }),
        ),
    ),
  );
}

function searchArea(h: H, m: AppModel) {
  const queryText = cleanText(m.query, 80) as string;
  const ready = m.search.open && m.search.query === queryText;
  const results = ready ? (m.search.results as Dish[]) : [];
  return h.div.class("front-search").attr("role", "search").attr("aria-label", "Recipe finder").children(
    h.label.class("front-search-label").attr("for", "dish-search").children("Find a dish"),
    h.div.class("search-box").attr("id", "search-box").children(
      h.div.class("search-field").children(
        h.svg.class("icon").attr("viewBox", "0 0 24 24").attr("aria-hidden", "true").children(
          h.circle.attr("cx", "11").attr("cy", "11").attr("r", "7"),
          h.path.attr("d", "m20 20-4-4"),
        ),
        h.label.class("sr-only").attr("for", "dish-search").children("Search for a dish"),
        h.input
          .attr("id", "dish-search")
          .attr("type", "search")
          .attr("placeholder", "Try “miso ramen” or “peach”")
          .attr("autocomplete", "off")
          .attr("aria-controls", "search-results")
          .attr("aria-expanded", ariaBool(ready))
          .value(m.query)
          .on("input", ({ value }) => Msg.SearchChanged({ value }))
          .on("focus", () => Msg.SearchFocused())
          .on("keydown", ({ key }) => {
            if (key === "Escape") return Msg.SearchClosed();
            if (key === "Enter") return Msg.SearchSubmitted();
            if (key === "ArrowDown" && ready && results.length) {
              return Msg.SearchResultsKey({ key: "ArrowDown" });
            }
            return undefined;
          }),
        h.kbd.attr("aria-hidden", "true").children("/"),
      ),
      h.div
        .class("search-results")
        .attr("id", "search-results")
        .attr("aria-label", "Dish search results")
        .attr("hidden", ready ? undefined : "")
        .on("keydown", ({ key }) => Msg.SearchResultsKey({ key }))
        .children(
          ready
            ? results.length === 0
              ? h.p
                  .class("search-empty")
                  .children(`No dish matches “${queryText}”. Try “ramen”, “paella”, or “tomato”.`)
              : results.slice(0, 6).map((dish, index) =>
                  h.button
                    .class("search-result")
                    .attr("type", "button")
                    .attr("id", `search-result-${index}`)
                    .attr("data-select-dish", dish.id)
                    .attr("data-search-dish", dish.id)
                    .on("click", () => Msg.DishClicked({ dishId: dish.id }))
                    .children(
                      h.span
                        .class("search-result-emoji", `theme-${dish.theme}`)
                        .attr("aria-hidden", "true")
                        .children(dish.emoji),
                      h.span.class("search-result-copy").children(
                        h.strong.children(dish.name),
                        h.small.children(dishSearchSubtitle(dish)),
                      ),
                      h.span
                        .class("search-result-go")
                        .attr("aria-hidden", "true")
                        .children(m.selectedDishIds.includes(dish.id) ? "Selected ✓" : "Select dish →"),
                    ),
                )
            : null,
        ),
    ),
    h.div.class("quick-searches").children(
      h.span.children("Try"),
      ["Miso ramen", "Shakshuka", "Mango sticky rice"].map((value) =>
        h.button
          .class("quick-search")
          .attr("type", "button")
          .attr("data-search-suggestion", value)
          .on("click", () => Msg.SearchSuggestion({ value }))
          .children(value),
      ),
    ),
  );
}

// ---------------------------------------------------------------------------
// Graph
// ---------------------------------------------------------------------------

function isDishNode(node: LayoutNode): boolean {
  return node.type === "dish";
}

function graphSvg(h: H, m: AppModel, layout: Layout) {
  const picks = m.picks.map((item) => item.key);
  const pickSet = new Set(picks);
  const selectedDishSet = new Set(m.selectedDishIds);
  const { top } = getMatchState(m);
  const width = layout.width;
  const height = layout.height;
  const bestDishId = top ? top.dish.id : null;
  const hasFocus = picks.length > 0 || selectedDishSet.size > 0;
  const popular = hasFocus ? [] : popularNow(m, 3);
  const popularDishIds = new Set(popular.map((entry) => entry.dish.id));
  const popularIngredientKeys = new Set<string>();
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
  const edges = layout.edges.map((edge, index) => {
    const a = positionById.get(edge.source);
    const b = positionById.get(edge.target);
    if (!a || !b) return null;
    const isBest = Boolean(bestDishId) && edge.dishId === bestDishId;
    const isDishSelected = selectedDishSet.has(edge.dishId);
    const touchesPick = pickSet.has(edge.ingredientKey) && (bestDishId ? edge.dishId === bestDishId : activeDishes.has(edge.dishId));
    const active = (hasFocus && (isBest || touchesPick)) || isDishSelected;
    return h.path
      .class(
        "gedge",
        isBest ? "is-best" : active ? "is-active" : null,
        hasFocus && !active && "is-dim",
        !hasFocus && popularDishIds.has(edge.dishId) && "is-popular",
      )
      .attr("d", edgeGeometry(a, b))
      .attr("data-edge-index", String(index))
      .attr("data-edge-ingredient", edge.ingredientKey)
      .attr("data-edge-dish", edge.dishId);
  });

  const nodeRank = (node: LayoutNode) => {
    if (isDishNode(node)) {
      return node.dishId === bestDishId ? 4 : selectedDishSet.has(node.dishId ?? "") ? 3 : activeDishes.has(node.dishId ?? "") ? 2 : 1;
    }
    return pickSet.has(node.key ?? "") ? 4 : activeIngredients.has(node.key ?? "") ? 2 : 0;
  };
  const ordered = [...layout.nodes].sort((a, b) => nodeRank(a) - nodeRank(b));
  const nodeParts: Array<ReturnType<H["g"]["attr"]>> = [];
  const labelParts: Array<ReturnType<H["g"]["attr"]>> = [];
  for (const node of ordered) {
    const isDish = isDishNode(node);
    const dishId = node.dishId ?? "";
    const key = node.key ?? "";
    const isSelected = isDish ? selectedDishSet.has(dishId) : pickSet.has(key);
    const isBest = isDish && dishId === bestDishId;
    const isActive = isDish ? activeDishes.has(dishId) : activeIngredients.has(key);
    const isPopular = !hasFocus && (isDish ? popularDishIds.has(dishId) : popularIngredientKeys.has(key));
    const aria = isDish
      ? `${node.label}. Dish. ${isSelected ? "Selected. Activate to remove from selected dishes." : "Activate to select."} Drag or use arrow keys to move.`
      : `${node.label}. Ingredient. ${isSelected ? "Selected. Activate to remove." : "Activate to add."} Drag or use arrow keys to move.`;
    const emojiSize = layout.dense ? (isDish ? 30 : 17) : layout.compact ? (isDish ? 19 : 13) : isDish ? 28 : 17;
    nodeParts.push(
      h.g
        .class(
          "gnode",
          isDish ? "gnode--dish" : "gnode--ingredient",
          isDish && `theme-${node.theme ?? "saffron"}`,
          isActive ? "is-active" : hasFocus && !isSelected ? "is-dim" : null,
          isSelected && "is-selected",
          isBest && "is-best",
          isPopular && "is-popular",
        )
        .attr("transform", `translate(${node.x} ${node.y})`)
        .attr("data-graph-node", isDish ? "dish" : "ingredient")
        .attr("data-node-id", node.id)
        .attr("data-select-dish", isDish ? dishId : undefined)
        .attr("data-ingredient", isDish ? undefined : key)
        .attr("role", "button")
        .attr("tabindex", "0")
        .attr("aria-label", aria)
        .attr("aria-pressed", ariaBool(isSelected))
        .on("pointerdown", (p) =>
          Msg.GraphPointerDown({ nodeId: node.id, x: p.x, y: p.y, button: p.button, pointerId: p.pointerId }),
        )
        .on("click", () => Msg.GraphNodeActivated({ kind: isDish ? "dish" : "ingredient", id: isDish ? dishId : key }))
        .on("keydown", ({ key: pressed, shift }) =>
          Msg.GraphNodeKey({ kind: isDish ? "dish" : "ingredient", id: isDish ? dishId : key, key: pressed, shift }),
        )
        .children(
          h.circle.class("gnode-halo").attr("r", String(node.radius + (layout.compact ? 5 : 7))),
          h.circle.class("gnode-disc").attr("r", String(node.radius)),
          h.svgText
            .class("gnode-emoji")
            .attr("x", "0")
            .attr("y", "0")
            .attr("text-anchor", "middle")
            .attr("dominant-baseline", "central")
            .attr("style", `font-size:${emojiSize}px`)
            .children(node.emoji ?? ""),
        ),
    );
    if (!layout.dense || isActive || isSelected || isBest || isPopular) {
      const labelY = node.radius + (layout.compact ? 14 : 17) + (isDish ? 2 : 0);
      const label = isDish
        ? h.svgText.class("gnode-label", "gnode-label--dish").attr("x", "0").attr("y", String(labelY)).attr("text-anchor", "middle").children(
            dishLabelLines(node.label).map((line, index) =>
              h.tspan.attr("x", "0").attr("dy", index === 0 ? "0" : "1.05em").children(line),
            ),
          )
        : h.svgText
            .class("gnode-label")
            .attr("x", "0")
            .attr("y", String(labelY))
            .attr("text-anchor", "middle")
            .children(truncateLabel(node.label, layout.compact ? 12 : 16));
      labelParts.push(
        h.g
          .class(
            "glabel",
            isDish ? "glabel--dish" : "glabel--ingredient",
            isActive ? "is-active" : hasFocus && !isSelected ? "is-dim" : null,
            isSelected && "is-selected",
            isBest && "is-best",
            isPopular && "is-popular",
          )
          .attr("transform", `translate(${node.x} ${node.y})`)
          .attr("data-label-node-id", node.id)
          .attr("aria-hidden", "true")
          .children(label),
      );
    }
  }

  const dishCount = layout.nodes.filter(isDishNode).length;
  const ingredientCount = layout.nodes.length - dishCount;
  const sourceLabel = m.dbGraph ? "the Foodienod database" : "the built-in sample";
  return h.svg
    .class("graph-svg")
    .attr("viewBox", `0 0 ${width} ${height}`)
    .attr("preserveAspectRatio", "xMidYMid meet")
    .attr("role", "group")
    .attr("aria-label", `Graph of ${dishCount} dishes linked to ${ingredientCount} ingredients from ${sourceLabel}`)
    .children(
      h.g
        .class("graph-viewport")
        .attr("transform", `translate(${m.view.tx.toFixed(1)} ${m.view.ty.toFixed(1)}) scale(${m.view.scale.toFixed(3)})`)
        .children(
          h.g.class("graph-edges").attr("aria-hidden", "true").children(edges),
          h.g.class("graph-nodes").children(nodeParts),
          h.g.class("graph-labels").attr("aria-hidden", "true").children(labelParts),
        ),
    );
}

function renderDishDetails(h: H, dish: Dish) {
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
    origin ? h.p.class("recipe-origin").children(origin) : null,
    dish.description ? h.p.class("recipe-desc").children(dish.description) : null,
    chefLine ? h.p.class("recipe-chef").children(chefLine) : null,
    tags.length
      ? h.div.class("post-tags", "recipe-tags").children(tags.map((tag) => h.span.class("tag").children(tag)))
      : null,
    h.div.class("recipe-columns", "selected-dish-columns").children(
      h.section.class("recipe-col").attr("aria-label", "Ingredients").children(
        h.h3.children("Ingredients"),
        ingredients.length
          ? h.ul.class("recipe-ingredients").children(
              ingredients.map((item) =>
                h.li.children(h.span.children(item.label), h.strong.children(item.amount)),
              ),
            )
          : h.p.class("recipe-note").children("This source gives no ingredient list yet."),
        dish.tip
          ? h.div.class("recipe-tip").children(h.span.children("Chef’s note"), h.p.children(dish.tip))
          : null,
      ),
      h.section.class("recipe-col").attr("aria-label", "Method").children(
        h.h3.children("Method"),
        steps.length
          ? h.ol.class("recipe-steps").children(
              steps.map((step, index) =>
                h.li.children(
                  h.span.class("step-number").children(String(index + 1).padStart(2, "0")),
                  h.p.children(step),
                ),
              ),
            )
          : h.p.class("recipe-note").children("This source gives no cooking steps yet."),
      ),
    ),
    dish.story ? h.p.class("recipe-story").children(dish.story) : null,
  ];
}

function selectedDishesPanel(h: H, m: AppModel) {
  const selected = m.selectedDishIds
    .map((id) => findDish(m, m.searchDishes, id))
    .filter((dish): dish is Dish => dish !== null);
  const pos = m.panelPos;
  return h.aside
    .class("selected-dishes", "card")
    .attr("id", "selected-dishes")
    .attr("aria-labelledby", "selected-dishes-title")
    .attr("hidden", selected.length === 0 ? "" : undefined)
    .attr("style", pos ? `left:${pos.left}px;top:${pos.top}px` : undefined)
    .children(
      h.header
        .class("selected-dishes-head", m.panelDrag?.moved && "is-dragging")
        .attr("id", "selected-dishes-handle")
        .attr("tabindex", "0")
        .attr("title", "Drag to move this window")
        .on("pointerdown", (p) =>
          Msg.PanelPointerDown({ x: p.x, y: p.y, button: p.button, pointerId: p.pointerId }),
        )
        .on("keydown", ({ key, shift }) => {
          const arrows: Record<string, readonly [number, number]> = {
            ArrowLeft: [-1, 0],
            ArrowRight: [1, 0],
            ArrowUp: [0, -1],
            ArrowDown: [0, 1],
          };
          const direction = arrows[key];
          if (!direction) return undefined;
          const step = shift ? 48 : 16;
          return Msg.PanelKeyMove({ dx: direction[0] * step, dy: direction[1] * step });
        })
        .children(
          h.div.children(
            h.p.class("eyebrow").children("Your selection"),
            h.h2.attr("id", "selected-dishes-title").children(
              "Selected dishes ",
              h.span.class("count-pill").attr("id", "selected-dishes-count").children(String(selected.length)),
            ),
          ),
          h.button
            .class("btn", "btn--ghost", "selected-dishes-clear")
            .attr("type", "button")
            .attr("data-clear-dishes", "")
            .on("click", () => Msg.ClearSelectedDishes())
            .children("Clear all"),
        ),
      h.div.class("selected-dishes-list").attr("id", "selected-dishes-list").children(
        selected.map((dish) => {
          const expanded = m.expandedDishIds.includes(dish.id);
          const meta = [dish.cuisine, dish.time, dish.difficulty]
            .filter((value) => value && value !== "Not stated")
            .join(" · ");
          return h.article.class("selected-dish").attr("data-selected-dish", dish.id).children(
            h.div.class("selected-dish-head").children(
              h.span
                .class("selected-dish-emoji", `theme-${dish.theme}`)
                .attr("aria-hidden", "true")
                .children(dish.emoji),
              h.div.class("selected-dish-copy").children(h.h3.children(dish.name), h.p.children(meta)),
            ),
            h.div.class("selected-dish-actions").children(
              h.button
                .class("btn", "btn--ghost", "btn--small")
                .attr("type", "button")
                .attr("data-toggle-dish-details", dish.id)
                .attr("aria-expanded", ariaBool(expanded))
                .attr("aria-controls", `selected-dish-details-${dish.id}`)
                .on("click", () => Msg.DishDetailsToggled({ dishId: dish.id }))
                .children(expanded ? "Hide details" : "Show details"),
              h.button
                .class("btn", "btn--ghost", "btn--small")
                .attr("type", "button")
                .attr("data-remove-dish", dish.id)
                .attr("aria-label", `Remove ${dish.name} from selected dishes`)
                .on("click", () => Msg.DishClicked({ dishId: dish.id }))
                .children("Remove"),
            ),
            h.div
              .class("selected-dish-details")
              .attr("id", `selected-dish-details-${dish.id}`)
              .attr("hidden", expanded ? undefined : "")
              .children(renderDishDetails(h, dish)),
          );
        }),
      ),
    );
}

function graphFrame(h: H, m: AppModel) {
  const layout = m.layout;
  return h.div.class("graph-frame").children(
    h.div.class("graph-topline").children(
      h.div.class("graph-legend").attr("aria-label", "Graph legend").children(
        h.span.class("legend-item").children(
          h.i.class("legend-dot", "legend-dot--ingredient").attr("aria-hidden", "true"),
          "Ingredient",
        ),
        h.span.class("legend-item").children(h.i.class("legend-dot", "legend-dot--dish").attr("aria-hidden", "true"), "Dish"),
        h.span.class("legend-item").children(
          h.i.class("legend-dot", "legend-dot--popular").attr("aria-hidden", "true"),
          "Popular now",
        ),
        h.span.class("legend-item").children(h.i.class("legend-dot", "legend-dot--pick").attr("aria-hidden", "true"), "Your pick"),
        h.span.class("legend-item").children(h.i.class("legend-dot", "legend-dot--match").attr("aria-hidden", "true"), "Best match"),
      ),
      h.p.class("graph-source").attr("id", "graph-source").attr("aria-live", "polite").children(sourceNote(m)),
    ),
    h.div.class("graph-canvas").children(
      h.div
        .class("graph-stage", layout?.compact && "is-compact", layout?.dense && "is-dense", m.drag?.moved && "is-dragging")
        .attr("id", "graph-stage")
        .attr("aria-label", "Graph of dishes and ingredients from the Foodienod database")
        .on("pointerdown", (p) =>
          Msg.GraphPointerDown({ nodeId: null, x: p.x, y: p.y, button: p.button, pointerId: p.pointerId }),
        )
        .onMount(Mount.map(HtmlMount.Size(), ({ width, height }) => Msg.StageResized({ width, height })))
        .children(layout ? graphSvg(h, m, layout) : null),
      h.div.class("graph-map-controls").attr("id", "graph-controls").attr("role", "group").attr("aria-label", "Graph view controls").children(
        h.div.class("map-pad").children(
          h.button
            .class("map-btn")
            .attr("type", "button")
            .attr("data-graph-zoom", "in")
            .attr("aria-label", "Zoom in")
            .on("click", () => Msg.ZoomGraph({ direction: "in" }))
            .children("+"),
          h.button
            .class("map-btn")
            .attr("type", "button")
            .attr("data-graph-zoom", "out")
            .attr("aria-label", "Zoom out")
            .on("click", () => Msg.ZoomGraph({ direction: "out" }))
            .children("−"),
          h.button
            .class("map-btn", "map-btn--fit")
            .attr("type", "button")
            .attr("data-graph-reset", "")
            .attr("aria-label", "Fit graph to screen")
            .on("click", () => Msg.ResetGraphView())
            .children("Fit"),
        ),
      ),
      selectedDishesPanel(h, m),
    ),
    h.p
      .class("graph-help")
      .children(
        "The graph opens with 30 popular recipes from the Rust database and their ingredients. Click a dish node or a dish in search, the feed, or the match panel to select it: the dish and its ingredients highlight while the rest of the graph dims in place. Selected dishes appear in the window over the graph; drag that window by its header to move it, and select Show details to view the recipe and Hide details to close it. Pick ingredients to find dishes you can cook from the full database (8,771 dishes, 1,003 ingredients). Drag a node to move it, or drag empty space to pan. Use + and − to zoom and Fit to reset. Press / to search.",
      ),
  );
}

// ---------------------------------------------------------------------------
// Picker, custom ingredient, match panel
// ---------------------------------------------------------------------------

function pickerItems(m: AppModel) {
  const selectedKeys = new Set(m.picks.map((item) => item.key));
  const all = pickerItemList(m);
  const filterText = cleanText(m.pickFilter, 40) as string;
  const query = normalizeIngredient(filterText) as string;
  const matches = (item: Pick) =>
    !query || item.key.includes(query) || (normalizeIngredient(item.name) as string).includes(query);
  const selectedItems = all.filter((item) => selectedKeys.has(item.key));
  const rest = all.filter((item) => !selectedKeys.has(item.key) && matches(item));
  return { items: [...selectedItems, ...rest], filterText, rest, empty: Boolean(filterText) && rest.length === 0 };
}

function studioControls(h: H, m: AppModel) {
  const { items, filterText, empty } = pickerItems(m);
  const count = m.picks.length;
  const selectedKeys = new Set(m.picks.map((item) => item.key));
  return h.div.class("container").children(
    h.div.class("studio-controls").children(
      h.div.class("picker-block").children(
        h.div.class("studio-label-row").children(
          h.span.class("studio-label").attr("id", "picker-label").children("Choose 2 or more ingredients"),
          h.span
            .class("count-pill")
            .attr("id", "ingredient-count")
            .attr("aria-live", "polite")
            .children(count < 2 ? `${count} of 2 min` : `${count} selected`),
        ),
        h.label.class("picker-filter-label").attr("for", "ingredient-filter").children("Find an ingredient"),
        h.input
          .class("picker-filter")
          .attr("id", "ingredient-filter")
          .attr("type", "search")
          .attr("placeholder", "e.g. tomato, feta, lime")
          .attr("autocomplete", "off")
          .value(m.pickFilter)
          .on("input", ({ value }) => Msg.PickerFilterChanged({ value })),
        h.div.class("picker").attr("id", "ingredient-picker").attr("role", "group").attr("aria-labelledby", "picker-label").children(
          items.map((item) => {
            const selected = selectedKeys.has(item.key);
            return h.button
              .class("chip", selected && "is-selected")
              .attr("type", "button")
              .attr("data-ingredient", item.key)
              .attr("aria-pressed", ariaBool(selected))
              .on("click", () => Msg.IngredientToggled({ key: item.key }))
              .children(
                h.span.class("chip-emoji").attr("aria-hidden", "true").children(item.emoji),
                h.span.children(item.name),
                selected ? h.span.class("chip-x").attr("aria-hidden", "true").children("×") : null,
              );
          }),
          empty
            ? h.p
                .class("picker-empty")
                .children(`No ingredient matches “${filterText}”. Use “Or add your own” to add it.`)
            : null,
        ),
        h.p.class("custom-hint").attr("id", "ingredient-limit-note").children(
          "Pick two or more ingredients. A dish must use every pick.",
        ),
      ),
      h.form
        .class("custom-ingredient")
        .attr("id", "custom-ingredient-form")
        .attr("novalidate", "")
        .on("submit", Msg.CustomIngredientSubmitted(), { preventDefault: true })
        .children(
          h.label.attr("for", "custom-ingredient").children("Or add your own"),
          h.div.class("custom-row").children(
            h.input
              .attr("id", "custom-ingredient")
              .attr("type", "text")
              .attr("maxlength", "24")
              .attr("placeholder", "e.g. aubergine, lime, egg")
              .attr("autocomplete", "off")
              .value(m.customIngredient)
              .on("input", ({ value }) => Msg.CustomIngredientChanged({ value })),
            h.button.class("btn-add").attr("id", "add-ingredient-btn").attr("type", "submit").children("Add"),
          ),
        ),
    ),
    h.p
      .class("field-error")
      .attr("id", "ingredient-error")
      .attr("role", "alert")
      .attr("hidden", m.ingredientError ? undefined : "")
      .children(m.ingredientError),
    h.aside.class("studio-side").attr("id", "match-panel").attr("aria-label", "Suggested dish").children(
      matchPanel(h, m),
    ),
  );
}

function pairingButtons(h: H, title: string) {
  return h.div.class("pairings").children(
    h.p.class("pairings-title").children(title),
    h.div.class("pairing-list").children(
      pairings.map((pairing) =>
        h.button
          .class("pairing-btn")
          .attr("type", "button")
          .attr("data-pairing", pairing.keys.join("|"))
          .on("click", () => Msg.PairingApplied({ keys: pairing.keys.join("|") }))
          .children(
            h.span.children(pairing.label),
            h.span.attr("aria-hidden", "true").children("→"),
          ),
      ),
    ),
  );
}

function matchPanel(h: H, m: AppModel) {
  const picks = m.picks;
  const { top, alternatives } = getMatchState(m);
  if (picks.length === 0) {
    const popular = popularNow(m, 3);
    return [
      h.div.class("match-copy-block").children(
        h.p.class("eyebrow").children("Start here"),
        h.h3.class("match-title").children("What are you craving?"),
        h.p
          .class("match-copy")
          .children("Pick two or more ingredients on the graph or below. We will link them to a dish that uses every pick."),
        popular.length
          ? h.div.class("popular-wrap").children(
              h.p.class("pairings-title").children("Popular right now"),
              h.ol.class("popular-list").children(
                popular.map((entry, index) =>
                  h.li.children(
                    h.button
                      .class("popular-item")
                      .attr("type", "button")
                      .attr("data-select-dish", entry.dish.id)
                      .on("click", () => Msg.DishClicked({ dishId: entry.dish.id }))
                      .children(
                        h.span.class("popular-rank").attr("aria-hidden", "true").children(String(index + 1)),
                        h.span
                          .class("alt-emoji", `theme-${entry.dish.theme}`)
                          .attr("aria-hidden", "true")
                          .children(entry.dish.emoji),
                        h.span.class("popular-copy").children(
                          h.strong.children(entry.dish.name),
                          h.small.children(`${entry.dish.cuisine} · ${entry.dish.country}`),
                        ),
                        h.span.class("popular-score").children(`${entry.score} ${entry.score === 1 ? "vote" : "votes"}`),
                      ),
                  ),
                ),
              ),
              h.p
                .class("popular-note")
                .children(
                  "Votes are likes and chef backs in the feed at this moment. Select a dish to add it to your selected dishes, or pick ingredients to find your own match.",
                ),
            )
          : null,
      ),
      h.div.class("match-action-block").children(pairingButtons(h, "Or try a pairing")),
    ];
  }
  if (picks.length === 1) {
    return [
      h.div.class("match-copy-block").children(
        h.p.class("eyebrow").children("One more to go"),
        h.h3.class("match-title").children(`Pair ${picks[0].name} with something.`),
        h.p
          .class("match-copy")
          .children("A dish needs at least two ingredients. Add one or more on the graph or below, and the graph will link them."),
      ),
      h.div.class("match-action-block").children(pairingButtons(h, "Need an idea?")),
    ];
  }
  if (!top) {
    return [
      h.div.class("match-copy-block").children(
        h.p.class("eyebrow").children("No dish yet"),
        h.h3.class("match-title").children("Nothing uses all of those picks yet."),
        h.p.class("match-copy").children("Remove one ingredient, or try a pairing that already has a recipe."),
      ),
      h.div.class("match-action-block").children(pairingButtons(h, "Try a pairing")),
    ];
  }
  const dish = top.dish;
  const dishSelected = m.selectedDishIds.includes(dish.id);
  const alsoNeed = top.missing;
  const alsoText =
    alsoNeed
      .slice(0, 4)
      .map((item) => item.label)
      .join(", ") + (alsoNeed.length > 4 ? ` +${alsoNeed.length - 4} more` : "");
  return [
    h.div.class("match-copy-block").children(
      h.p.class("eyebrow").children("Best match"),
      h.div.class("match-dish-head", `theme-${dish.theme}`).children(
        h.span.class("match-emoji").attr("aria-hidden", "true").children(dish.emoji),
        h.div.children(
          h.h3.class("match-title").children(dish.name),
          h.p.class("match-meta").children(`${dish.cuisine} · ${dish.time} · ${dish.difficulty}`),
        ),
      ),
      h.p.class("match-copy").children(dish.description),
      h.div.class("match-facts").children(
        h.p.children(
          h.span.class("fact-label").children("Your picks"),
          picks.map((item) => item.name).join(" · "),
        ),
        h.p.children(
          h.span.class("fact-label").children("Also needed"),
          alsoText || "Nothing else — just your picks.",
        ),
      ),
    ),
    h.div.class("match-action-block").children(
      h.button
        .class("btn", "btn--primary", "btn--full")
        .attr("type", "button")
        .attr("data-select-dish", dish.id)
        .on("click", () => Msg.DishClicked({ dishId: dish.id }))
        .children(
          dishSelected ? "Selected — in your window" : "Select dish and show recipe",
          " ",
          h.span.attr("aria-hidden", "true").children("→"),
        ),
      alternatives.length
        ? h.div.class("alt-matches").children(
            h.p.class("pairings-title").children("Also matches"),
            alternatives.slice(0, 3).map((match) =>
              h.button
                .class("alt-match")
                .attr("type", "button")
                .attr("data-select-dish", match.dish.id)
                .on("click", () => Msg.DishClicked({ dishId: match.dish.id }))
                .children(
                  h.span.class("alt-emoji").attr("aria-hidden", "true").children(match.dish.emoji),
                  h.span.children(
                    h.strong.children(match.dish.name),
                    h.small.children(`${match.dish.cuisine} · ${match.dish.time}`),
                  ),
                  h.span.class("alt-arrow").attr("aria-hidden", "true").children("→"),
                ),
            ),
          )
        : null,
    ),
  ];
}

// ---------------------------------------------------------------------------
// Studio section
// ---------------------------------------------------------------------------

function studioSection(h: H, m: AppModel) {
  return h.section
    .class("studio-section", "section-panel")
    .attr("id", "studio")
    .attr("role", "tabpanel")
    .attr("aria-labelledby", "tab-studio")
    .attr("data-section-panel", "")
    .attr("hidden", m.section !== "studio" ? "" : undefined)
    .children(
      h.div.class("container").children(
        h.div.class("front-bar").children(
          h.div.class("front-copy").children(
            h.p.class("eyebrow").children("Where foodies, chefs, and kitchens meet"),
            h.h1.attr("id", "hero-title").children("Two or more ingredients. ", h.em.children("One memorable dish.")),
          ),
          searchArea(h, m),
        ),
        h.div.class("studio-head").children(
          h.div.class("studio-intro").children(
            h.p.class("eyebrow").children("Ingredient studio"),
            h.p
              .class("studio-lede")
              .children(
                "Pick 2 or more ingredients on the graph or below to find dishes you can cook. Click a dish to select it. Selected dishes show up in a window with their recipe; open or hide the details there.",
              ),
          ),
          h.dl.class("graph-stats").attr("aria-label", "Visible graph data").children(
            h.div.children(h.dt.children("Dishes"), h.dd.attr("id", "graph-dish-count").children(String(m.layout ? m.layout.nodes.filter(isDishNode).length : "—"))),
            h.div.children(
              h.dt.children("Ingredients"),
              h.dd
                .attr("id", "graph-ingredient-count")
                .children(String(m.layout ? m.layout.nodes.filter((node) => !isDishNode(node)).length : "—")),
            ),
            h.div.children(h.dt.children("Links"), h.dd.attr("id", "graph-edge-count").children(String(m.layout ? m.layout.edges.length : "—"))),
          ),
        ),
      ),
      h.div.class("studio-shell").attr("id", "studio-shell").children(
        graphFrame(h, m),
        studioControls(h, m),
      ),
    );
}

function liveRegion(h: H, m: AppModel) {
  return h.div
    .class("sr-only")
    .attr("id", "live-region")
    .attr("aria-live", "polite")
    .attr("aria-atomic", "true")
    .children(m.announcement);
}

export function view(h: H, rawModel: unknown) {
  const m = rawModel as AppModel;
  return h.div
    .class("app")
    .on("pointermove", (p) => Msg.PointerMoved({ x: p.x, y: p.y, pointerId: p.pointerId }))
    .on("pointerup", (p) => Msg.PointerUp({ pointerId: p.pointerId }))
    .on("pointercancel", (p) => Msg.PointerUp({ pointerId: p.pointerId }))
    .children(
      skipLink(h),
      header(h, m),
      h.main.attr("id", "main").children(studioSection(h, m), communitySection(h, m), localSection(h, m)),
      footer(h),
      submitDialog(h, m),
      liveRegion(h, m),
    );
}

